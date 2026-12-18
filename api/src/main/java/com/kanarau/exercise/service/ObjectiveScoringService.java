package com.kanarau.exercise.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.kanarau.common.exception.ApiException;
import com.kanarau.exercise.entity.Question;
import org.springframework.stereotype.Service;

import java.text.Normalizer;
import java.util.*;

@Service
public class ObjectiveScoringService {
    public record Score(boolean correct, double points) {}

    public Score score(Question question, JsonNode response) {
        boolean correct = switch (question.getInteractionType()) {
            case "SINGLE_CHOICE", "MULTIPLE_CHOICE" -> scoreChoice(question.getAnswerKey(), response);
            case "ORDERING" -> scoreOrdering(question.getAnswerKey(), response);
            case "MATCHING" -> scoreMatching(question.getAnswerKey(), response);
            case "COMPLETION", "SHORT_ANSWER" -> scoreText(question.getAnswerKey(), response);
            case "WRITING", "SPEAKING" -> throw ApiException.badRequest("Production response tidak dinilai sebagai soal objektif");
            default -> throw ApiException.badRequest("Tipe soal tidak didukung");
        };
        return new Score(correct, correct ? question.getPoints() : 0.0);
    }

    public boolean isObjective(Question question) {
        return !Set.of("WRITING", "SPEAKING").contains(question.getInteractionType());
    }

    private boolean scoreChoice(JsonNode key, JsonNode response) {
        Set<String> expected = stringSet(key.path("correct"));
        JsonNode selectedNode = response == null ? null : response.get("selected");
        if (expected.isEmpty() || selectedNode == null || !selectedNode.isArray()) {
            throw ApiException.badRequest("Response selected harus berupa array option keys");
        }
        Set<String> selected = stringSet(selectedNode);
        return selected.size() == selectedNode.size() && expected.equals(selected);
    }

    private boolean scoreOrdering(JsonNode key, JsonNode response) {
        JsonNode expected = key.path("correct");
        JsonNode ordered = response == null ? null : response.get("ordered");
        if (!expected.isArray() || ordered == null || !ordered.isArray()) {
            throw ApiException.badRequest("Response ordered harus berupa array option keys");
        }
        if (expected.size() != ordered.size()) return false;
        Set<String> expectedKeys = stringSet(expected);
        Set<String> orderedKeys = stringSet(ordered);
        if (expectedKeys.size() != expected.size() || orderedKeys.size() != ordered.size()
                || !expectedKeys.equals(orderedKeys)) return false;
        JsonNode starPosition = key.path("starPosition");
        if (starPosition.isIntegralNumber() && starPosition.canConvertToInt()) {
            int position = starPosition.intValue();
            return position >= 0 && position < expected.size()
                    && expected.get(position).asText().equals(ordered.get(position).asText());
        }
        for (int i = 0; i < expected.size(); i++) {
            if (!expected.get(i).asText().equals(ordered.get(i).asText())) return false;
        }
        return true;
    }

    private boolean scoreMatching(JsonNode key, JsonNode response) {
        JsonNode expected = key.path("correct");
        JsonNode matches = response == null ? null : response.get("matches");
        if (!expected.isObject() || matches == null || !matches.isObject()) {
            throw ApiException.badRequest("Response matches harus berupa object pasangan");
        }
        if (expected.size() != matches.size()) return false;
        Iterator<Map.Entry<String, JsonNode>> fields = expected.fields();
        while (fields.hasNext()) {
            Map.Entry<String, JsonNode> field = fields.next();
            if (!matches.has(field.getKey()) || !field.getValue().asText().equals(matches.get(field.getKey()).asText())) {
                return false;
            }
        }
        return true;
    }

    private boolean scoreText(JsonNode key, JsonNode response) {
        JsonNode accepted = key.path("accepted");
        JsonNode text = response == null ? null : response.get("text");
        if (!accepted.isArray() || accepted.isEmpty() || text == null || !text.isTextual()) {
            throw ApiException.badRequest("Response text harus berupa string");
        }
        boolean caseSensitive = key.path("caseSensitive").asBoolean(false);
        boolean normalizeWhitespace = key.path("normalizeWhitespace").asBoolean(true);
        String actual = normalize(text.asText(), caseSensitive, normalizeWhitespace);
        for (JsonNode candidate : accepted) {
            if (candidate.isTextual() && actual.equals(normalize(candidate.asText(), caseSensitive, normalizeWhitespace))) {
                return true;
            }
        }
        return false;
    }

    private Set<String> stringSet(JsonNode array) {
        if (array == null || !array.isArray()) return Set.of();
        Set<String> values = new LinkedHashSet<>();
        array.forEach(node -> {
            if (!node.isTextual()) throw ApiException.badRequest("Option key harus berupa string");
            values.add(node.asText());
        });
        return values;
    }

    private String normalize(String value, boolean caseSensitive, boolean normalizeWhitespace) {
        String normalized = Normalizer.normalize(value, Normalizer.Form.NFC).trim();
        if (normalizeWhitespace) normalized = normalized.replaceAll("\\s+", " ");
        return caseSensitive ? normalized : normalized.toLowerCase(Locale.ROOT);
    }
}
