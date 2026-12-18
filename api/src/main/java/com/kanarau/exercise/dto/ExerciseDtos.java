package com.kanarau.exercise.dto;

import com.fasterxml.jackson.databind.JsonNode;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class ExerciseDtos {
    private ExerciseDtos() {}

    public record ModuleSummary(
            Long id, String moduleKey, String trackCode, String examFamily, String levelCode,
            String skill, String sectionCode, String kind, JsonNode title, JsonNode instructions,
            Integer timeLimitSeconds, String origin, String reviewStatus, Long revisionId, Integer version
    ) {}

    public record AssetView(Long id, String role, String mimeType, String source, String reviewStatus, String contentUrl) {}
    public record StimulusView(Long id, Integer position, String type, String body,
                               JsonNode supportingText, List<AssetView> assets) {}
    public record OptionView(Long id, String key, JsonNode text, Long mediaAssetId) {}
    public record QuestionView(Long id, Long stimulusId, Integer position, String interactionType,
                               JsonNode prompt, JsonNode interactionConfig, Double points, List<OptionView> options) {}
    public record ExerciseContent(Long revisionId, Integer version, List<StimulusView> stimuli,
                                  List<QuestionView> questions) {}
    public record ExerciseDetail(ModuleSummary module, ExerciseContent content) {}

    public record ResponseView(Long questionId, JsonNode response, Boolean correct, Double pointsAwarded,
                               JsonNode correctAnswer, JsonNode explanation) {}
    public record AttemptResult(Double rawPoints, Double maxPoints, Integer accuracyPercent,
                                Integer awardedXp, String scoreType, String disclaimer,
                                List<ResponseView> responses) {}
    public record AttemptView(UUID id, Long moduleId, Long revisionId, String mode, String status,
                              Instant startedAt, Instant deadlineAt, Instant submittedAt,
                              ExerciseDetail exercise, Map<Long, JsonNode> savedResponses,
                              AttemptResult result) {}

    public record ProgressView(long itemsPracticed, long objectiveResponses, long correctResponses,
                               Integer accuracyPercent, String scoreType) {}
    public record AssetMetadata(Long id, String mimeType, Long byteSize, Double durationSeconds,
                                String source, String locale, String visibility, String reviewStatus,
                                String contentUrl) {}

    public record AdminQuestion(Long id, Long stimulusId, Integer position, String interactionType,
                                JsonNode prompt, JsonNode answerKey, JsonNode rubric, JsonNode explanation,
                                Double points, Long sourceCourseItemId, List<OptionView> options) {}
    public record AdminRevisionSummary(Long id, Long moduleId, String moduleKey, String trackCode,
                                       String examFamily, String levelCode, String skill, String kind,
                                       Integer version, String publicationStatus, String reviewStatus,
                                       String origin, JsonNode title, Long authorId, Long approverId,
                                       Instant updatedAt) {}

    public record AdminRevision(Long id, Long moduleId, String moduleKey, String trackCode,
                                String examFamily, String levelCode, String skill, String kind,
                                Integer version, String publicationStatus,
                                String reviewStatus, String origin, JsonNode title, JsonNode instructions,
                                Integer timeLimitSeconds, String originalityDeclaration, JsonNode provenance, Long authorId,
                                Long approverId, List<StimulusView> stimuli, List<AdminQuestion> questions,
                                List<com.kanarau.exercise.entity.ContentReviewEvent> reviewEvents,
                                List<Long> childRevisionIds) {}
}
