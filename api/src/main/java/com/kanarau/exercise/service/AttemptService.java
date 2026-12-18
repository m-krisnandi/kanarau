package com.kanarau.exercise.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.kanarau.common.exception.ApiException;
import com.kanarau.course.entity.CourseDeckProgress;import com.kanarau.course.entity.CourseItem;
import com.kanarau.course.entity.UserTrackStats;
import com.kanarau.course.repository.CourseDeckProgressRepository;
import com.kanarau.course.repository.CourseItemRepository;
import com.kanarau.course.repository.UserTrackStatsRepository;
import com.kanarau.exercise.dto.ExerciseDtos.*;
import com.kanarau.exercise.entity.*;
import com.kanarau.exercise.repository.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class AttemptService {
    private static final long MAX_RESPONSE_TIME_MS = 7_200_000L;
    private static final String DISCLAIMER = "Raw practice score only; not an official score or pass prediction.";

    private final ExerciseAttemptRepository attemptRepository;
    private final AttemptResponseRepository responseRepository;
    private final ExerciseCatalogService catalogService;
    private final ExerciseAccessService accessService;
    private final QuestionRepository questionRepository;
    private final ObjectiveScoringService scoringService;
    private final UserTrackStatsRepository trackStatsRepository;
    private final CourseItemRepository courseItemRepository;
    private final CourseDeckProgressRepository deckProgressRepository;
    private final com.kanarau.auth.repository.UserRepository userRepository;
    private final com.kanarau.progress.service.ProgressService progressService;

    public AttemptService(ExerciseAttemptRepository attemptRepository,
                          AttemptResponseRepository responseRepository,
                          ExerciseCatalogService catalogService,
                          ExerciseAccessService accessService,
                          QuestionRepository questionRepository,
                          ObjectiveScoringService scoringService,
                          UserTrackStatsRepository trackStatsRepository,
                          CourseItemRepository courseItemRepository,
                          CourseDeckProgressRepository deckProgressRepository,
                          com.kanarau.auth.repository.UserRepository userRepository,
                          com.kanarau.progress.service.ProgressService progressService) {
        this.attemptRepository = attemptRepository;
        this.responseRepository = responseRepository;
        this.catalogService = catalogService;
        this.accessService = accessService;
        this.questionRepository = questionRepository;
        this.scoringService = scoringService;
        this.trackStatsRepository = trackStatsRepository;
        this.courseItemRepository = courseItemRepository;
        this.deckProgressRepository = deckProgressRepository;
        this.userRepository = userRepository;
        this.progressService = progressService;
    }

    @Transactional
    public AttemptView start(Long moduleId, String mode, String idempotencyKey) {
        Long userId = accessService.requireUserId();
        userRepository.findByIdForUpdate(userId)
                .orElseThrow(() -> ApiException.unauthorized("Pengguna tidak ditemukan"));
        String key = idempotencyKey.trim();
        Optional<ExerciseAttempt> existing = attemptRepository.findByUserIdAndClientIdempotencyKey(userId, key);
        if (existing.isPresent()) {
            if (!existing.get().getModuleId().equals(moduleId)) throw ApiException.conflict("Idempotency key sudah digunakan untuk modul lain");
            return view(existing.get());
        }
        ExerciseModule module = catalogService.requireModule(moduleId);
        ExerciseRevision revision = catalogService.publishedRevision(module)
                .orElseThrow(() -> ApiException.notFound("Published exercise", moduleId));
        String normalizedMode = mode.trim().toUpperCase(Locale.ROOT);
        if (!Set.of("PRACTICE", "TIMED").contains(normalizedMode)) throw ApiException.badRequest("Mode attempt tidak valid");
        if ("TIMED".equals(normalizedMode) && revision.getTimeLimitSeconds() == null) {
            throw ApiException.badRequest("Modul ini tidak memiliki batas waktu");
        }
        Instant deadline = "TIMED".equals(normalizedMode)
                ? Instant.now().plusSeconds(revision.getTimeLimitSeconds()) : null;
        ExerciseAttempt attempt = attemptRepository.save(new ExerciseAttempt(
                userId, moduleId, revision.getId(), normalizedMode, deadline, key
        ));
        return view(attempt);
    }

    @Transactional
    public AttemptView get(UUID attemptId) {
        ExerciseAttempt attempt = requireOwned(attemptId);
        if (isExpired(attempt)) return submitInternal(attempt, true);
        return view(attempt);
    }

    @Transactional
    public AttemptView saveResponse(UUID attemptId, Long questionId, JsonNode response, Long responseTimeMs) {
        ExerciseAttempt attempt = attemptRepository.findOwnedForUpdate(attemptId, accessService.requireUserId())
                .orElseThrow(() -> ApiException.notFound("Attempt", attemptId));
        ensureActive(attempt);
        Question question = requireQuestion(attempt, questionId);
        if (response.toString().length() > 100_000) throw ApiException.badRequest("Response melebihi batas ukuran");
        if (scoringService.isObjective(question)) scoringService.score(question, response);
        long boundedTime = responseTimeMs == null ? 0 : Math.max(0, Math.min(MAX_RESPONSE_TIME_MS, responseTimeMs));
        AttemptResponse saved = responseRepository.findByAttemptIdAndQuestionId(attemptId, questionId)
                .orElseGet(() -> new AttemptResponse(attemptId, questionId, response, boundedTime));
        saved.setResponse(response);
        saved.setResponseTimeMs(boundedTime);
        saved.setAnsweredAt(Instant.now());
        responseRepository.save(saved);
        return view(attempt);
    }

    @Transactional
    public AttemptView submit(UUID attemptId) {
        ExerciseAttempt attempt = attemptRepository.findOwnedForUpdate(attemptId, accessService.requireUserId())
                .orElseThrow(() -> ApiException.notFound("Attempt", attemptId));
        return submitInternal(attempt, isExpired(attempt));
    }

    public ProgressView progress(String trackCode) {
        Long userId = accessService.requireUserId();
        String track = trackCode.toUpperCase(Locale.ROOT);
        long responses = responseRepository.countSourceItemResponses(userId, track);
        long correct = responseRepository.countCorrectSourceItemResponses(userId, track);
        int accuracy = responses == 0 ? 0 : (int) Math.round(correct * 100.0 / responses);
        return new ProgressView(responseRepository.countDistinctSourceItems(userId, track), responses, correct,
                accuracy, "RAW_PRACTICE");
    }

    private AttemptView submitInternal(ExerciseAttempt attempt, boolean expired) {
        if ("SUBMITTED".equals(attempt.getStatus()) || "EXPIRED".equals(attempt.getStatus())) return view(attempt);
        List<Question> questions = questions(attempt);
        Map<Long, AttemptResponse> responses = responseRepository.findByAttemptId(attempt.getId()).stream()
                .collect(Collectors.toMap(AttemptResponse::getQuestionId, response -> response));
        double raw = 0;
        double max = 0;
        int correctCount = 0;
        for (Question question : questions) {
            if (!scoringService.isObjective(question)) continue;
            max += question.getPoints();
            AttemptResponse response = responses.get(question.getId());
            if (response == null) continue;
            ObjectiveScoringService.Score score = scoringService.score(question, response.getResponse());
            response.setCorrect(score.correct());
            response.setPointsAwarded(score.points());
            responseRepository.save(response);
            raw += score.points();
            if (score.correct()) correctCount++;
        }

        attempt.setRawPoints(raw);
        attempt.setMaxPoints(max);
        attempt.setSubmittedAt(Instant.now());
        attempt.setStatus(expired ? "EXPIRED" : "SUBMITTED");
        attemptRepository.saveAndFlush(attempt);
        int awardedXp = awardXp(attempt, correctCount);
        attempt.setAwardedXp(awardedXp);
        attemptRepository.save(attempt);
        updateDeckProgress(attempt.getUserId(), questions);
        return view(attempt);
    }

    private int awardXp(ExerciseAttempt attempt, int correctCount) {
        com.kanarau.auth.entity.User user = userRepository.findByIdForUpdate(attempt.getUserId())
                .orElseThrow(() -> ApiException.unauthorized("User attempt tidak ditemukan"));
        if (attemptRepository.existsByUserIdAndModuleIdAndStatusInAndIdNot(
                attempt.getUserId(), attempt.getModuleId(), List.of("SUBMITTED", "EXPIRED"), attempt.getId())) {
            return 0;
        }
        int xp = Math.min(1000, correctCount * 10);
        ExerciseModule module = catalogService.requireModule(attempt.getModuleId());
        UserTrackStats stats = trackStatsRepository.findByUserIdAndTrackCode(attempt.getUserId(), module.getTrackCode())
                .orElseGet(() -> new UserTrackStats(attempt.getUserId(), module.getTrackCode()));
        stats.addVerifiedXp(xp);
        int streak = progressService.computeStreak(attempt.getUserId(), module.getTrackCode());
        stats.setStreak(streak);
        stats.setLongestStreak(Math.max(stats.getLongestStreak(), streak));
        stats.setLastStudiedDate(LocalDate.now());
        stats.setUpdatedAt(Instant.now());
        trackStatsRepository.save(stats);
        user.addXp(xp);
        user.setStreak(streak);
        userRepository.save(user);
        return xp;
    }

    private void updateDeckProgress(Long userId, List<Question> questions) {
        List<Long> itemIds = questions.stream().map(Question::getSourceCourseItemId)
                .filter(Objects::nonNull).distinct().toList();
        if (itemIds.isEmpty()) return;
        Map<Long, CourseItem> items = courseItemRepository.findAllById(itemIds).stream()
                .collect(Collectors.toMap(CourseItem::getId, item -> item));
        Set<Long> deckIds = items.values().stream().map(CourseItem::getDeckId).filter(Objects::nonNull)
                .collect(Collectors.toSet());
        for (Long deckId : deckIds) {
            CourseItem sample = items.values().stream().filter(item -> deckId.equals(item.getDeckId())).findFirst().orElseThrow();
            long total = courseItemRepository.countByDeckIdAndActiveTrue(deckId);
            long practiced = responseRepository.countDistinctSourceItemsForDeck(userId, deckId);
            int percent = total == 0 ? 0 : (int) Math.min(100, Math.round(practiced * 100.0 / total));
            CourseDeckProgress progress = deckProgressRepository.findByUserIdAndDeckId(userId, deckId)
                    .orElseGet(() -> new CourseDeckProgress(userId, sample.getTrackCode(), deckId, 0, false));
            progress.setProgressPercent(percent);
            progress.setCompleted(total > 0 && practiced >= total);
            progress.setUpdatedAt(Instant.now());
            deckProgressRepository.save(progress);
        }
    }

    private AttemptView view(ExerciseAttempt attempt) {
        ExerciseModule module = catalogService.requireModule(attempt.getModuleId());
        ExerciseRevision revision = catalogService.requireRevision(attempt.getRevisionId());
        List<Question> questions = questions(attempt);
        List<AttemptResponse> responses = responseRepository.findByAttemptId(attempt.getId());
        boolean finished = "SUBMITTED".equals(attempt.getStatus()) || "EXPIRED".equals(attempt.getStatus());
        Map<Long, JsonNode> saved = responses.stream().collect(Collectors.toMap(
                AttemptResponse::getQuestionId, AttemptResponse::getResponse
        ));
        AttemptResult result = null;
        if (finished) {
            Map<Long, AttemptResponse> responseByQuestion = responses.stream().collect(Collectors.toMap(
                    AttemptResponse::getQuestionId, response -> response));
            List<ResponseView> responseViews = questions.stream().map(question -> {
                AttemptResponse response = responseByQuestion.get(question.getId());
                return new ResponseView(question.getId(), response == null ? null : response.getResponse(),
                        response == null ? null : response.getCorrect(), response == null ? 0.0 : response.getPointsAwarded(),
                        question.getAnswerKey(), question.getExplanation());
            }).toList();
            int accuracy = attempt.getMaxPoints() == null || attempt.getMaxPoints() == 0 ? 0
                    : (int) Math.round(attempt.getRawPoints() * 100.0 / attempt.getMaxPoints());
            result = new AttemptResult(attempt.getRawPoints(), attempt.getMaxPoints(), accuracy,
                    attempt.getAwardedXp(), "RAW_POINTS", DISCLAIMER, responseViews);
        }
        return new AttemptView(attempt.getId(), attempt.getModuleId(), attempt.getRevisionId(), attempt.getMode(),
                attempt.getStatus(), attempt.getStartedAt(), attempt.getDeadlineAt(), attempt.getSubmittedAt(),
                catalogService.detail(module, revision), saved, result);
    }

    private ExerciseAttempt requireOwned(UUID id) {
        return attemptRepository.findOwnedForUpdate(id, accessService.requireUserId())
                .orElseThrow(() -> ApiException.notFound("Attempt", id));
    }

    private void ensureActive(ExerciseAttempt attempt) {
        if (!"IN_PROGRESS".equals(attempt.getStatus())) throw ApiException.conflict("Attempt sudah disubmit");
        if (isExpired(attempt)) throw ApiException.conflict("Batas waktu attempt telah berakhir; submit attempt sekarang");
    }

    private boolean isExpired(ExerciseAttempt attempt) {
        return "IN_PROGRESS".equals(attempt.getStatus()) && attempt.getDeadlineAt() != null
                && !Instant.now().isBefore(attempt.getDeadlineAt());
    }

    private Question requireQuestion(ExerciseAttempt attempt, Long questionId) {
        return questions(attempt).stream().filter(question -> question.getId().equals(questionId)).findFirst()
                .orElseThrow(() -> ApiException.badRequest("Soal bukan bagian dari revisi attempt"));
    }

    private List<Question> questions(ExerciseAttempt attempt) {
        ExerciseRevision revision = catalogService.requireRevision(attempt.getRevisionId());
        return catalogService.revisionIds(revision).stream()
                .flatMap(id -> questionRepository.findByRevisionIdOrderByPositionAsc(id).stream()).toList();
    }
}
