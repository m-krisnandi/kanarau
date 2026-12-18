package com.kanarau.exercise.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kanarau.common.exception.ApiException;
import com.kanarau.exercise.dto.ExerciseRequests.ProductionSubmissionRequest;
import com.kanarau.exercise.entity.*;
import com.kanarau.exercise.repository.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Locale;
import java.util.UUID;

@Service
public class ProductionSubmissionService {
    private final ExerciseAttemptRepository attemptRepository;
    private final AttemptResponseRepository responseRepository;
    private final ProductionSubmissionRepository productionRepository;
    private final QuestionRepository questionRepository;
    private final ExerciseCatalogService catalogService;
    private final ExerciseAccessService accessService;
    private final AssetService assetService;
    private final ObjectMapper objectMapper;

    public ProductionSubmissionService(ExerciseAttemptRepository attemptRepository,
                                       AttemptResponseRepository responseRepository,
                                       ProductionSubmissionRepository productionRepository,
                                       QuestionRepository questionRepository,
                                       ExerciseCatalogService catalogService,
                                       ExerciseAccessService accessService,
                                       AssetService assetService,
                                       ObjectMapper objectMapper) {
        this.attemptRepository = attemptRepository;
        this.responseRepository = responseRepository;
        this.productionRepository = productionRepository;
        this.questionRepository = questionRepository;
        this.catalogService = catalogService;
        this.accessService = accessService;
        this.assetService = assetService;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public ProductionSubmission submit(UUID attemptId, Long questionId, ProductionSubmissionRequest request) {
        Long userId = accessService.requireUserId();
        ExerciseAttempt attempt = attemptRepository.findByIdAndUserId(attemptId, userId)
                .orElseThrow(() -> ApiException.notFound("Attempt", attemptId));
        if (!"IN_PROGRESS".equals(attempt.getStatus())) throw ApiException.conflict("Attempt sudah disubmit");
        if (attempt.getDeadlineAt() != null && !Instant.now().isBefore(attempt.getDeadlineAt())) {
            throw ApiException.conflict("Batas waktu attempt telah berakhir");
        }
        ExerciseRevision revision = catalogService.requireRevision(attempt.getRevisionId());
        Question question = questionRepository.findById(questionId)
                .filter(candidate -> catalogService.revisionIds(revision).contains(candidate.getRevisionId()))
                .orElseThrow(() -> ApiException.badRequest("Soal bukan bagian dari revisi attempt"));
        String kind = question.getInteractionType();
        if (!java.util.Set.of("WRITING", "SPEAKING").contains(kind)) {
            throw ApiException.badRequest("Soal ini bukan writing/speaking submission");
        }

        JsonNode responseJson;
        String writingText = null;
        Long recordingAssetId = null;
        if ("WRITING".equals(kind)) {
            writingText = request.writingText() == null ? "" : request.writingText().trim();
            if (writingText.isEmpty() || writingText.length() > 50_000) throw ApiException.badRequest("Teks writing kosong atau terlalu panjang");
            responseJson = objectMapper.createObjectNode().put("text", writingText);
        } else {
            recordingAssetId = request.recordingAssetId();
            if (recordingAssetId == null) throw ApiException.badRequest("Rekaman wajib diunggah");
            assetService.requireOwnedRecording(recordingAssetId, userId);
            responseJson = objectMapper.createObjectNode().put("recordingAssetId", recordingAssetId);
        }

        AttemptResponse response = responseRepository.findByAttemptIdAndQuestionId(attemptId, questionId)
                .orElseGet(() -> new AttemptResponse(attemptId, questionId, responseJson, 0L));
        response.setResponse(responseJson);
        response.setCorrect(null);
        response.setPointsAwarded(null);
        response.setAnsweredAt(Instant.now());
        responseRepository.save(response);

        final String submittedWritingText = writingText;
        final Long submittedRecordingAssetId = recordingAssetId;
        ProductionSubmission submission = productionRepository.findByResponseId(response.getId())
                .orElseGet(() -> new ProductionSubmission(response.getId(), kind, submittedWritingText, submittedRecordingAssetId));
        submission.setWritingText(writingText);
        submission.setRecordingAssetId(recordingAssetId);
        submission.setStatus("SUBMITTED");
        return productionRepository.save(submission);
    }

    @Transactional
    public ProductionSubmission review(Long submissionId, JsonNode feedback) {
        ProductionSubmission submission = productionRepository.findById(submissionId)
                .orElseThrow(() -> ApiException.notFound("Production submission", submissionId));
        AttemptResponse response = responseRepository.findById(submission.getResponseId())
                .orElseThrow(() -> ApiException.notFound("Attempt response", submission.getResponseId()));
        ExerciseAttempt attempt = attemptRepository.findById(response.getAttemptId())
                .orElseThrow(() -> ApiException.notFound("Attempt", response.getAttemptId()));
        ExerciseModule module = catalogService.requireModule(attempt.getModuleId());
        Long reviewerId = accessService.requireContentReviewer(module.getTrackCode()).getId();
        if (feedback == null || !feedback.isObject() || feedback.isEmpty()) {
            throw ApiException.badRequest("Feedback rubrik wajib diisi");
        }
        String serialized = feedback.toString().toLowerCase(Locale.ROOT);
        if (serialized.contains("officialscore") || serialized.contains("official_band")
                || serialized.contains("predictedband") || serialized.contains("passprediction")) {
            throw ApiException.badRequest("Feedback tidak boleh berisi prediksi skor resmi/kelulusan");
        }
        submission.setHumanFeedback(feedback);
        submission.setReviewerId(reviewerId);
        submission.setReviewedAt(Instant.now());
        submission.setStatus("REVIEWED");
        return productionRepository.save(submission);
    }
}
