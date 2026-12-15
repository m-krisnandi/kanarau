package com.kanarau.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.kanarau.common.dto.ApiResponse;
import com.kanarau.common.exception.ApiException;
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
 * Server-side proxy for the AI tutor so the Gemini API key never ships to the browser.
 * The client keeps building the prompt and model fallback; this endpoint only adds the key,
 * enforces login, limits payload size and rate-limits each user.
 */
@RestController
@RequestMapping("/ai")
public class AiController {

    private static final Pattern MODEL_NAME = Pattern.compile("^gemini-[a-z0-9.\\-]{1,40}$");
    private static final int MAX_TURNS = 30;
    private static final int MAX_PAYLOAD_CHARS = 40_000;
    private static final int RATE_LIMIT = 30;
    private static final long RATE_WINDOW_MS = Duration.ofMinutes(10).toMillis();

    private final String apiKey;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    private final Map<Long, Deque<Long>> requestLog = new ConcurrentHashMap<>();

    public AiController(@Value("${kanarau.ai.gemini-api-key:}") String apiKey, ObjectMapper objectMapper) {
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.objectMapper = objectMapper;
    }

    @PostMapping("/generate")
    public ResponseEntity<ApiResponse<JsonNode>> generate(@RequestBody JsonNode body, Authentication auth) throws Exception {
        if (!(auth != null && auth.getPrincipal() instanceof Long userId)) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Sesi login diperlukan");
        }
        if (apiKey.isEmpty()) {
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

        ObjectNode upstream = objectMapper.createObjectNode();
        if (body.hasNonNull("system_instruction")) {
            upstream.set("system_instruction", body.get("system_instruction"));
        }
        upstream.set("contents", contents);

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent"))
                .header("Content-Type", "application/json")
                .header("x-goog-api-key", apiKey)
                .timeout(Duration.ofSeconds(60))
                .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(upstream)))
                .build();
        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());

        JsonNode json = objectMapper.readTree(response.body().isBlank() ? "{}" : response.body());
        if (response.statusCode() >= 200 && response.statusCode() < 300) {
            return ResponseEntity.ok(ApiResponse.ok(json));
        }
        String message = json.path("error").path("message").asText("AI sedang sibuk (" + response.statusCode() + ")");
        // Pass rate-limit/overload codes through so the client can fall back to the next model.
        HttpStatus status = (response.statusCode() == 429 || response.statusCode() == 503)
                ? HttpStatus.valueOf(response.statusCode())
                : HttpStatus.BAD_GATEWAY;
        return ResponseEntity.status(status).body(ApiResponse.<JsonNode>error(message));
    }

    private boolean allow(Long userId) {
        long now = System.currentTimeMillis();
        Deque<Long> log = requestLog.computeIfAbsent(userId, id -> new ArrayDeque<>());
        synchronized (log) {
            while (!log.isEmpty() && now - log.peekFirst() > RATE_WINDOW_MS) {
                log.pollFirst();
            }
            if (log.size() >= RATE_LIMIT) {
                return false;
            }
            log.addLast(now);
            return true;
        }
    }
}
