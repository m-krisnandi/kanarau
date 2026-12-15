package com.kanarau.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.kanarau.common.dto.ApiResponse;
import com.kanarau.common.exception.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * Server-side proxy for the AI tutor so API keys never ship to the browser.
 * The client builds the prompt in Gemini format; this endpoint adds the key, enforces login,
 * limits payload size and rate-limits each user. When Gemini is overloaded or fails and an
 * OpenAI-compatible fallback is configured (AI_FALLBACK_*), the same prompt is sent there and
 * the answer is returned in Gemini's response shape, so the client needs no changes.
 */
@RestController
@RequestMapping("/ai")
public class AiController {

    private static final Pattern MODEL_NAME = Pattern.compile("^gemini-[a-z0-9.\\-]{1,40}$");
    private static final int MAX_TURNS = 30;
    private static final int MAX_PAYLOAD_CHARS = 40_000;
    private static final int RATE_LIMIT = 30;
    private static final long RATE_WINDOW_MS = Duration.ofMinutes(10).toMillis();

    private static final Logger log = LoggerFactory.getLogger(AiController.class);

    private final String apiKey;
    private final String fallbackBaseUrl;
    private final String fallbackApiKey;
    private final String fallbackModel;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    private final Map<Long, Deque<Long>> requestLog = new ConcurrentHashMap<>();

    public AiController(@Value("${kanarau.ai.gemini-api-key:}") String apiKey,
                        @Value("${kanarau.ai.fallback-base-url:}") String fallbackBaseUrl,
                        @Value("${kanarau.ai.fallback-api-key:}") String fallbackApiKey,
                        @Value("${kanarau.ai.fallback-model:}") String fallbackModel,
                        ObjectMapper objectMapper) {
        this.apiKey = trim(apiKey);
        this.fallbackBaseUrl = trim(fallbackBaseUrl).replaceAll("/+$", "");
        this.fallbackApiKey = trim(fallbackApiKey);
        this.fallbackModel = trim(fallbackModel);
        this.objectMapper = objectMapper;
    }

    private static String trim(String v) {
        return v == null ? "" : v.trim();
    }

    private boolean hasFallback() {
        return !fallbackBaseUrl.isEmpty() && !fallbackApiKey.isEmpty() && !fallbackModel.isEmpty();
    }

    @PostMapping("/generate")
    public ResponseEntity<ApiResponse<JsonNode>> generate(@RequestBody JsonNode body, Authentication auth) {
        if (!(auth != null && auth.getPrincipal() instanceof Long userId)) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Sesi login diperlukan");
        }
        if (apiKey.isEmpty() && !hasFallback()) {
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "AI Tutor belum dikonfigurasi di server");
        }
        String model = body.path("model").asText("");
        JsonNode contents = body.path("contents");
        if (!MODEL_NAME.matcher(model).matches() || !contents.isArray() || contents.isEmpty() || contents.size() > MAX_TURNS) {
            throw ApiException.badRequest("Permintaan AI tidak valid");
        }
        if (body.toString().length() > MAX_PAYLOAD_CHARS) {
            throw ApiException.badRequest("Pertanyaan terlalu panjang");
        }
        if (!allow(userId)) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "Terlalu banyak pertanyaan. Coba lagi beberapa menit lagi.");
        }

        if (apiKey.isEmpty()) {
            return callFallback(body, null);
        }

        ObjectNode upstream = objectMapper.createObjectNode();
        if (body.hasNonNull("system_instruction")) {
            upstream.set("system_instruction", body.get("system_instruction"));
        }
        upstream.set("contents", contents);

        HttpResponse<String> response;
        try {
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent"))
                    .header("Content-Type", "application/json")
                    .header("x-goog-api-key", apiKey)
                    .timeout(Duration.ofSeconds(45))
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(upstream)))
                    .build();
            response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        } catch (Exception e) {
            log.warn("Gemini request failed: {}", e.toString());
            if (hasFallback()) {
                return callFallback(body, null);
            }
            throw new ApiException(HttpStatus.BAD_GATEWAY, "AI sedang tidak dapat dihubungi. Coba lagi sebentar lagi.");
        }

        JsonNode json = readJson(response.body());
        if (response.statusCode() >= 200 && response.statusCode() < 300 && hasText(json)) {
            return ResponseEntity.ok(ApiResponse.ok(json));
        }
        String message = json.path("error").path("message").asText("AI sedang sibuk (" + response.statusCode() + ")");
        // Any Gemini failure (overload, quota, invalid/expired key, empty or blocked answer)
        // goes to the fallback provider; the request itself was already validated above.
        if (hasFallback()) {
            log.info("Gemini {} returned {}; using fallback model", model, response.statusCode());
            return callFallback(body, message);
        }
        if (response.statusCode() >= 200 && response.statusCode() < 300) {
            return ResponseEntity.ok(ApiResponse.ok(json));
        }
        // Pass rate-limit/overload codes through so the client can fall back to the next model.
        HttpStatus status = (response.statusCode() == 429 || response.statusCode() == 503)
                ? HttpStatus.valueOf(response.statusCode())
                : HttpStatus.BAD_GATEWAY;
        return ResponseEntity.status(status).body(ApiResponse.<JsonNode>error(message));
    }

    /**
     * Sends a Gemini-format prompt to an OpenAI-compatible /chat/completions endpoint and wraps
     * the answer as {@code {candidates:[{content:{parts:[{text}]}}]}}.
     */
    private ResponseEntity<ApiResponse<JsonNode>> callFallback(JsonNode body, String geminiError) {
        ArrayNode messages = objectMapper.createArrayNode();
        StringBuilder system = new StringBuilder();
        for (JsonNode part : body.path("system_instruction").path("parts")) {
            system.append(part.path("text").asText(""));
        }
        if (!system.isEmpty()) {
            messages.addObject().put("role", "system").put("content", system.toString());
        }
        for (JsonNode turn : body.path("contents")) {
            StringBuilder text = new StringBuilder();
            for (JsonNode part : turn.path("parts")) {
                text.append(part.path("text").asText(""));
            }
            if (text.isEmpty()) continue;
            String role = "model".equals(turn.path("role").asText()) ? "assistant" : "user";
            messages.addObject().put("role", role).put("content", text.toString());
        }

        ObjectNode payload = objectMapper.createObjectNode();
        payload.put("model", fallbackModel);
        payload.set("messages", messages);
        payload.put("temperature", 0.6);
        payload.put("max_tokens", 2048);

        try {
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(fallbackBaseUrl + "/chat/completions"))
                    .header("Content-Type", "application/json")
                    .header("Authorization", "Bearer " + fallbackApiKey)
                    .timeout(Duration.ofSeconds(60))
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(payload)))
                    .build();
            HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
            JsonNode json = readJson(response.body());
            String text = json.path("choices").path(0).path("message").path("content").asText("");
            if (response.statusCode() >= 200 && response.statusCode() < 300 && !text.isBlank()) {
                ObjectNode wrapped = objectMapper.createObjectNode();
                ObjectNode candidate = wrapped.putArray("candidates").addObject();
                candidate.putObject("content").put("role", "model").putArray("parts").addObject().put("text", text);
                wrapped.put("provider", "fallback");
                return ResponseEntity.ok(ApiResponse.ok(wrapped));
            }
            log.warn("Fallback AI returned {}: {}", response.statusCode(),
                    json.path("error").path("message").asText(response.body().length() > 200 ? response.body().substring(0, 200) : response.body()));
        } catch (Exception e) {
            log.warn("Fallback AI request failed: {}", e.toString());
        }
        String message = geminiError != null
                ? "AI sedang sibuk. Coba lagi sebentar lagi."
                : "AI sedang tidak dapat dihubungi. Coba lagi sebentar lagi.";
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(ApiResponse.<JsonNode>error(message));
    }

    private JsonNode readJson(String raw) {
        try {
            return objectMapper.readTree(raw == null || raw.isBlank() ? "{}" : raw);
        } catch (Exception e) {
            return objectMapper.createObjectNode();
        }
    }

    private static boolean hasText(JsonNode geminiJson) {
        for (JsonNode part : geminiJson.path("candidates").path(0).path("content").path("parts")) {
            if (!part.path("text").asText("").isBlank()) return true;
        }
        return false;
    }

    private boolean allow(Long userId) {
        long now = System.currentTimeMillis();
        Deque<Long> history = requestLog.computeIfAbsent(userId, id -> new ArrayDeque<>());
        synchronized (history) {
            while (!history.isEmpty() && now - history.peekFirst() > RATE_WINDOW_MS) {
                history.pollFirst();
            }
            if (history.size() >= RATE_LIMIT) {
                return false;
            }
            history.addLast(now);
            return true;
        }
    }
}
