package com.kanarau.exercise.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kanarau.common.exception.ApiException;
import com.kanarau.exercise.entity.Question;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class ObjectiveScoringServiceTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final ObjectiveScoringService service = new ObjectiveScoringService();

    @Test
    void choiceUsesOnlySelectedKeysAndIgnoresClientResultFields() {
        Question question = question("SINGLE_CHOICE", "{\"correct\":[\"b\"]}", 2.0);

        var correct = service.score(question, json("{\"selected\":[\"b\"],\"correct\":false,\"points\":999}"));
        var spoofed = service.score(question, json("{\"selected\":[\"a\"],\"correct\":true,\"points\":999}"));

        assertTrue(correct.correct());
        assertEquals(2.0, correct.points());
        assertFalse(spoofed.correct());
        assertEquals(0.0, spoofed.points());
    }

    @Test
    void multipleChoiceRequiresExactSetWithoutDuplicates() {
        Question question = question("MULTIPLE_CHOICE", "{\"correct\":[\"a\",\"c\"]}", 3.0);

        assertTrue(service.score(question, json("{\"selected\":[\"c\",\"a\"]}")).correct());
        assertFalse(service.score(question, json("{\"selected\":[\"a\",\"a\",\"c\"]}")).correct());
        assertFalse(service.score(question, json("{\"selected\":[\"a\"]}")).correct());
    }

    @Test
    void orderingRequiresEveryItemInExactOrder() {
        Question question = question("ORDERING", "{\"correct\":[\"a\",\"b\",\"c\"]}", 1.0);

        assertTrue(service.score(question, json("{\"ordered\":[\"a\",\"b\",\"c\"]}")).correct());
        assertFalse(service.score(question, json("{\"ordered\":[\"a\",\"c\",\"b\"]}")).correct());
        assertFalse(service.score(question, json("{\"ordered\":[\"a\",\"b\",\"b\"]}")).correct());
    }

    @Test
    void starOrderingScoresOnlyTheStarFragmentButRequiresAValidPermutation() {
        Question question = question("ORDERING",
                "{\"correct\":[\"a\",\"b\",\"c\",\"d\"],\"starPosition\":2}", 1.0);

        assertTrue(service.score(question, json("{\"ordered\":[\"d\",\"b\",\"c\",\"a\"]}")).correct());
        assertFalse(service.score(question, json("{\"ordered\":[\"a\",\"b\",\"d\",\"c\"]}")).correct());
        assertFalse(service.score(question, json("{\"ordered\":[\"a\",\"b\",\"c\",\"c\"]}")).correct());
        assertFalse(service.score(question, json("{\"ordered\":[\"a\",\"b\",\"c\",\"unknown\"]}")).correct());
    }

    @Test
    void matchingRequiresExactPairsAndNoExtraFields() {
        Question question = question("MATCHING", "{\"correct\":{\"left-1\":\"a\",\"left-2\":\"b\"}}", 2.0);

        assertTrue(service.score(question, json("{\"matches\":{\"left-2\":\"b\",\"left-1\":\"a\"}}")).correct());
        assertFalse(service.score(question, json("{\"matches\":{\"left-1\":\"a\",\"left-2\":\"a\"}}")).correct());
        assertFalse(service.score(question, json("{\"matches\":{\"left-1\":\"a\",\"left-2\":\"b\",\"extra\":\"a\"}}")).correct());
    }

    @Test
    void textNormalizesUnicodeWhitespaceAndCaseWhenConfigured() {
        Question question = question("SHORT_ANSWER", "{\"accepted\":[\" café   au   lait \"]}", 1.0);

        assertTrue(service.score(question, json("{\"text\":\"  CAFE\\u0301 AU LAIT \"}")).correct());
    }

    @Test
    void textHonoursCaseSensitiveConfiguration() {
        Question question = question("COMPLETION", "{\"accepted\":[\"Myanmar\"],\"caseSensitive\":true}", 1.0);

        assertTrue(service.score(question, json("{\"text\":\"Myanmar\"}")).correct());
        assertFalse(service.score(question, json("{\"text\":\"myanmar\"}")).correct());
    }

    @Test
    void textHonoursWhitespaceConfiguration() {
        Question question = question("COMPLETION", "{\"accepted\":[\"a b\"],\"normalizeWhitespace\":false}", 1.0);

        assertFalse(service.score(question, json("{\"text\":\"a   b\"}")).correct());
    }

    @Test
    void malformedObjectiveResponsesAreRejected() {
        Question question = question("SINGLE_CHOICE", "{\"correct\":[\"a\"]}", 1.0);

        assertThrows(ApiException.class, () -> service.score(question, json("{\"selected\":\"a\"}")));
        assertThrows(ApiException.class, () -> service.score(question, json("{}")));
    }

    @Test
    void productionResponsesCannotReceiveObjectivePoints() {
        Question writing = question("WRITING", null, 10.0);
        Question speaking = question("SPEAKING", null, 10.0);

        assertFalse(service.isObjective(writing));
        assertFalse(service.isObjective(speaking));
        assertThrows(ApiException.class, () -> service.score(writing, json("{\"text\":\"answer\"}")));
        assertThrows(ApiException.class, () -> service.score(speaking, json("{\"recordingAssetId\":1}")));
    }

    private Question question(String type, String answerKey, double points) {
        return new Question(1L, null, 1, type, mapper.createObjectNode().put("en", "Question"),
                answerKey == null ? null : json(answerKey), null, null, points, null);
    }

    private JsonNode json(String value) {
        try {
            return mapper.readTree(value);
        } catch (Exception exception) {
            throw new IllegalArgumentException(exception);
        }
    }
}
