package com.kanarau.exercise.dto;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

public final class ExerciseRequests {
    private ExerciseRequests() {}

    public record StartAttempt(
            @NotBlank String mode,
            @NotBlank @Size(max = 100) String clientIdempotencyKey
    ) {}

    public record SaveResponse(
            @NotNull JsonNode response,
            Long responseTimeMs
    ) {}

    public record CreateModule(
            @NotBlank String formatVersion,
            @NotBlank @Size(max = 160) String moduleKey,
            @NotBlank String trackCode,
            @NotBlank String examFamily,
            @NotBlank String levelCode,
            @NotBlank String skill,
            String sectionCode,
            @NotBlank String kind,
            @NotNull @Valid RevisionContent content
    ) {}

    public record RevisionContent(
            @NotNull JsonNode title,
            JsonNode instructions,
            Integer timeLimitSeconds,
            String origin,
            String originalityDeclaration,
            JsonNode provenance,
            @Valid List<StimulusInput> stimuli,
            @Valid List<QuestionInput> questions,
            List<Long> childRevisionIds
    ) {}

    public record StimulusInput(
            String clientKey,
            @NotBlank String type,
            String body,
            JsonNode supportingText,
            @Valid List<AssetInput> assets
    ) {}

    public record AssetInput(@NotNull Long assetId, @NotBlank String role, Integer position) {}

    public record QuestionInput(
            String stimulusKey,
            Integer position,
            @NotBlank String interactionType,
            @NotNull JsonNode prompt,
            JsonNode answerKey,
            JsonNode rubric,
            JsonNode explanation,
            Double points,
            Long sourceCourseItemId,
            @Valid List<OptionInput> options
    ) {}

    public record OptionInput(@NotBlank String key, @NotNull JsonNode text,
                              Integer position, Long mediaAssetId) {}

    public record ReviewDecision(@NotBlank String decision, String comments, JsonNode checklist) {}
    public record ProductionSubmissionRequest(String writingText, Long recordingAssetId) {}
    public record ReviewerScopeRequest(@NotBlank String trackCode) {}
    public record AssetReviewRequest(@NotBlank String decision) {}
}
