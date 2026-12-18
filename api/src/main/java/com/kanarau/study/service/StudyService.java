package com.kanarau.study.service;

import com.kanarau.auth.entity.User;
import com.kanarau.auth.repository.UserRepository;
import com.kanarau.common.exception.ApiException;
import com.kanarau.common.model.ReviewResponse;
import com.kanarau.common.model.StudyDirection;
import com.kanarau.common.text.MeaningText;
import com.kanarau.course.entity.CourseDeck;
import com.kanarau.course.entity.CourseDeckProgress;
import com.kanarau.course.entity.CourseItem;
import com.kanarau.course.entity.UserTrackStats;
import com.kanarau.course.repository.CourseDeckProgressRepository;
import com.kanarau.course.repository.CourseDeckRepository;
import com.kanarau.course.repository.CourseItemRepository;
import com.kanarau.course.repository.UserTrackStatsRepository;
import com.kanarau.kotoba.entity.Kotoba;
import com.kanarau.kotoba.repository.KotobaRepository;
import com.kanarau.review.entity.ReviewLog;
import com.kanarau.review.entity.UserProgress;
import com.kanarau.review.repository.ReviewLogRepository;
import com.kanarau.review.repository.UserProgressRepository;
import com.kanarau.review.service.SrsAlgorithm;
import com.kanarau.study.dto.QuizAnswerDto;
import com.kanarau.study.dto.SubmitSessionRequest;
import com.kanarau.study.entity.StudySession;
import com.kanarau.study.repository.StudySessionRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Stream;

@Service
public class StudyService {
    private static final long MAX_DURATION_MS = 7_200_000L;

    private final StudySessionRepository studySessionRepository;
    private final UserProgressRepository userProgressRepository;
    private final ReviewLogRepository reviewLogRepository;
    private final UserRepository userRepository;
    private final SrsAlgorithm srsAlgorithm;
    private final com.kanarau.progress.service.ProgressService progressService;
    private final UserTrackStatsRepository userTrackStatsRepository;
    private final KotobaRepository kotobaRepository;
    private final CourseDeckRepository courseDeckRepository;
    private final CourseDeckProgressRepository courseDeckProgressRepository;
    private final CourseItemRepository courseItemRepository;

    public StudyService(StudySessionRepository studySessionRepository,
                        UserProgressRepository userProgressRepository,
                        ReviewLogRepository reviewLogRepository,
                        UserRepository userRepository,
                        SrsAlgorithm srsAlgorithm,
                        com.kanarau.progress.service.ProgressService progressService,
                        UserTrackStatsRepository userTrackStatsRepository,
                        KotobaRepository kotobaRepository,
                        CourseDeckRepository courseDeckRepository,
                        CourseDeckProgressRepository courseDeckProgressRepository,
                        CourseItemRepository courseItemRepository) {
        this.studySessionRepository = studySessionRepository;
        this.userProgressRepository = userProgressRepository;
        this.reviewLogRepository = reviewLogRepository;
        this.userRepository = userRepository;
        this.srsAlgorithm = srsAlgorithm;
        this.progressService = progressService;
        this.userTrackStatsRepository = userTrackStatsRepository;
        this.kotobaRepository = kotobaRepository;
        this.courseDeckRepository = courseDeckRepository;
        this.courseDeckProgressRepository = courseDeckProgressRepository;
        this.courseItemRepository = courseItemRepository;
    }

    @Transactional
    public Map<String, Object> submitSession(Long userId, SubmitSessionRequest req) {
        if (userId == null) throw ApiException.unauthorized("Sesi login tidak valid");
        String track = req.trackCode() == null || req.trackCode().isBlank()
                ? "JA" : req.trackCode().trim().toUpperCase(Locale.ROOT);
        if (!"JA".equals(track)) {
            return submitCourseSession(userId, req, track);
        }
        if (req.answers() == null || req.answers().isEmpty()) {
            throw ApiException.badRequest("Sesi harus memiliki jawaban");
        }
        User user = userRepository.findByIdForUpdate(userId)
                .orElseThrow(() -> ApiException.unauthorized("Pengguna tidak ditemukan"));
        Long deckId = req.deckId() != null ? req.deckId() : 1L;
        Map<String, QuizAnswerDto> firstAnswers = new LinkedHashMap<>();
        for (QuizAnswerDto answer : req.answers()) {
            if (answer == null || answer.cardId() == null) throw ApiException.badRequest("Card ID wajib diisi");
            firstAnswers.putIfAbsent(answer.cardId(), answer);
        }

        Map<QuizAnswerDto, Boolean> correctness = new LinkedHashMap<>();
        int correctCount = 0;
        int xpGained = 0;
        for (QuizAnswerDto answer : firstAnswers.values()) {
            boolean correct = isAnswerCorrect(answer);
            correctness.put(answer, correct);
            if (correct) correctCount++;
            StudyDirection direction = direction(answer.cardId());
            if (correct && userProgressRepository.findByUserIdAndKotobaIdAndDirection(
                    userId, answer.kotobaId(), direction).isEmpty()) {
                xpGained += 10;
            }
        }
        xpGained = Math.min(1000, xpGained);

        StudySession session = new StudySession(userId, deckId, track);
        long fallbackDuration = firstAnswers.size() * 15_000L;
        long durationMs = req.totalTimeMs() > 0 ? req.totalTimeMs() : fallbackDuration;
        durationMs = Math.max(1000, Math.min(MAX_DURATION_MS, durationMs));
        session.setStartedAt(Instant.now().minusMillis(durationMs));
        for (int i = 0; i < firstAnswers.size(); i++) session.incrementStudied();
        for (int i = 0; i < correctCount; i++) session.incrementCorrect();
        session.setFinishedAt(Instant.now());
        studySessionRepository.save(session);

        correctness.forEach((answer, correct) -> recordAnswer(userId, answer, correct));

        UserTrackStats trackStats = userTrackStatsRepository.findByUserIdAndTrackCode(userId, track)
                .orElseGet(() -> new UserTrackStats(userId, track));
        trackStats.addVerifiedXp(xpGained);
        int trackStreak = progressService.computeStreak(userId, track);
        trackStats.setStreak(trackStreak);
        trackStats.setLongestStreak(Math.max(trackStats.getLongestStreak(), trackStreak));
        trackStats.setLastStudiedDate(LocalDate.now());
        trackStats.setUpdatedAt(Instant.now());
        userTrackStatsRepository.save(trackStats);

        user.addXp(xpGained);
        user.setStreak(trackStreak);
        userRepository.save(user);

        return Map.of(
                "xp_gained", xpGained,
                "streak", trackStreak,
                "total_xp", trackStats.getTotalXp(),
                "verified_xp", trackStats.getVerifiedXp(),
                "track_code", track,
                "total_cards", firstAnswers.size(),
                "correct_count", correctCount
        );
    }

    private Map<String, Object> submitCourseSession(Long userId, SubmitSessionRequest req, String track) {
        if (!Set.of("EN", "ID", "MY").contains(track)) {
            throw ApiException.badRequest("Track kursus tidak valid");
        }
        userRepository.findByIdForUpdate(userId)
                .orElseThrow(() -> ApiException.unauthorized("Pengguna tidak ditemukan"));
        if (req.answers() == null || req.answers().isEmpty()) {
            throw ApiException.badRequest("Sesi harus memiliki jawaban");
        }

        long deckId = req.deckId() != null ? req.deckId() : 1L;
        if (deckId < 0) throw ApiException.badRequest("Deck tidak valid");
        if (deckId > 0) {
            CourseDeck deck = courseDeckRepository.findById(deckId)
                    .orElseThrow(() -> ApiException.badRequest("Deck kursus tidak ditemukan"));
            if (!track.equals(deck.getTrackCode())) {
                throw ApiException.badRequest("Deck tidak sesuai track kursus");
            }
            if (courseItemRepository.countByDeckIdAndActiveTrue(deckId) == 0) {
                throw ApiException.badRequest("Deck belum memiliki materi aktif");
            }
        }

        Map<Long, QuizAnswerDto> firstAnswers = new LinkedHashMap<>();
        for (QuizAnswerDto answer : req.answers()) {
            if (answer == null || answer.kotobaId() == null || answer.selectedAnswer() == null) {
                throw ApiException.badRequest("Course item dan jawaban wajib diisi");
            }
            if (!String.valueOf(answer.kotobaId()).equals(answer.cardId())) {
                throw ApiException.badRequest("Card ID tidak sesuai course item");
            }
            firstAnswers.putIfAbsent(answer.kotobaId(), answer);
        }

        Map<Long, CourseItem> items = new HashMap<>();
        for (CourseItem item : courseItemRepository.findAllById(firstAnswers.keySet())) {
            items.put(item.getId(), item);
        }
        if (items.size() != firstAnswers.size()) {
            throw ApiException.badRequest("Course item tidak ditemukan");
        }

        int correctCount = 0;
        for (QuizAnswerDto answer : firstAnswers.values()) {
            CourseItem item = items.get(answer.kotobaId());
            if (!item.isActive() || !track.equals(item.getTrackCode())
                    || (deckId > 0 && deckId != item.getDeckId())) {
                throw ApiException.badRequest("Course item tidak sesuai sesi");
            }
            if (isCourseAnswerCorrect(item, answer.selectedAnswer())) correctCount++;
        }

        StudySession session = new StudySession(userId, deckId, track);
        long fallbackDuration = firstAnswers.size() * 15_000L;
        long durationMs = req.totalTimeMs() > 0 ? req.totalTimeMs() : fallbackDuration;
        durationMs = Math.max(1000, Math.min(MAX_DURATION_MS, durationMs));
        session.setStartedAt(Instant.now().minusMillis(durationMs));
        for (int i = 0; i < firstAnswers.size(); i++) session.incrementStudied();
        for (int i = 0; i < correctCount; i++) session.incrementCorrect();
        session.setFinishedAt(Instant.now());
        studySessionRepository.save(session);

        int xpGained = 0;
        if (deckId > 0) {
            long itemCount = courseItemRepository.countByDeckIdAndActiveTrue(deckId);
            int coverage = (int) Math.min(100, Math.round(firstAnswers.size() * 100.0 / itemCount));
            CourseDeckProgress deckProgress = courseDeckProgressRepository.findByUserIdAndDeckId(userId, deckId)
                    .orElseGet(() -> new CourseDeckProgress(userId, track, deckId, 0, false));
            boolean wasCompleted = Boolean.TRUE.equals(deckProgress.getCompleted());
            boolean completed = wasCompleted || coverage == 100;
            deckProgress.setProgressPercent(Math.max(deckProgress.getProgressPercent(), coverage));
            deckProgress.setCompleted(completed);
            deckProgress.setUpdatedAt(Instant.now());
            courseDeckProgressRepository.save(deckProgress);
            if (!wasCompleted && completed) xpGained = Math.min(1000, correctCount * 10);
        }

        UserTrackStats trackStats = userTrackStatsRepository.findByUserIdAndTrackCode(userId, track)
                .orElseGet(() -> new UserTrackStats(userId, track));
        trackStats.addVerifiedXp(xpGained);
        int trackStreak = progressService.computeStreak(userId, track);
        trackStats.setStreak(trackStreak);
        trackStats.setLongestStreak(Math.max(trackStats.getLongestStreak(), trackStreak));
        trackStats.setLastStudiedDate(LocalDate.now());
        trackStats.setUpdatedAt(Instant.now());
        userTrackStatsRepository.save(trackStats);

        return Map.of(
                "xp_gained", xpGained,
                "streak", trackStreak,
                "total_xp", trackStats.getTotalXp(),
                "verified_xp", trackStats.getVerifiedXp(),
                "track_code", track,
                "total_cards", firstAnswers.size(),
                "correct_count", correctCount
        );
    }

    private boolean isCourseAnswerCorrect(CourseItem item, String selectedAnswer) {
        String selected = normalize(MeaningText.dedupe(selectedAnswer));
        return Stream.of(item.getMeaningId(), item.getMeaningEn(), item.getMeaningMy())
                .filter(Objects::nonNull)
                .map(MeaningText::dedupe)
                .map(this::normalize)
                .anyMatch(selected::equals);
    }

    public Map<String, Object> awardModuleXp(Long userId, com.kanarau.study.dto.ModuleXpRequest req) {
        throw new ApiException(HttpStatus.GONE, "Gunakan exercise attempts; XP dari client tidak lagi diterima");
    }

    @Transactional
    public Map<String, Object> recordSingleAnswer(Long userId, QuizAnswerDto answer) {
        if (userId == null) throw ApiException.unauthorized("Sesi login tidak valid");
        boolean correct = isAnswerCorrect(answer);
        recordAnswer(userId, answer, correct);
        return Map.of("is_correct", correct, "card_id", answer.cardId());
    }

    private void recordAnswer(Long userId, QuizAnswerDto answer, boolean correct) {
        StudyDirection direction = direction(answer.cardId());
        UserProgress progress = userProgressRepository
                .findByUserIdAndKotobaIdAndDirection(userId, answer.kotobaId(), direction)
                .orElseGet(() -> new UserProgress(userId, answer.kotobaId(), direction));
        long responseTime = Math.max(0, Math.min(MAX_DURATION_MS, answer.responseTimeMs()));
        ReviewResponse response = srsAlgorithm.autoRate(correct, responseTime);
        SrsAlgorithm.CalculationResult calc = srsAlgorithm.calculateNext(progress, response);
        progress.setEaseFactor(calc.newEaseFactor());
        progress.setIntervalDays(calc.newIntervalDays());
        progress.setNextReview(calc.nextReview());
        progress.setStatus(calc.newStatus());
        progress.setReviewCount(progress.getReviewCount() + 1);
        progress.setLastReviewed(Instant.now());
        progress = userProgressRepository.save(progress);
        reviewLogRepository.save(new ReviewLog(progress.getId(), response, responseTime));
    }

    private boolean isAnswerCorrect(QuizAnswerDto answer) {
        if (answer.kotobaId() == null || answer.selectedAnswer() == null) {
            throw ApiException.badRequest("Kotoba ID dan jawaban wajib diisi");
        }
        Kotoba kotoba = kotobaRepository.findById(answer.kotobaId())
                .orElseThrow(() -> ApiException.badRequest("Kotoba tidak ditemukan"));
        StudyDirection direction = direction(answer.cardId());
        String expectedCard = "card_" + answer.kotobaId() + switch (direction) {
            case KANJI_TO_HIRAGANA -> "_kh";
            case MEANING_TO_KANJI -> "_mk";
            default -> "_km";
        };
        if (!expectedCard.equals(answer.cardId())) throw ApiException.badRequest("Card ID tidak sesuai kotoba");
        List<String> accepted = switch (direction) {
            case KANJI_TO_HIRAGANA -> List.of(kotoba.getHiragana());
            case MEANING_TO_KANJI -> List.of(kotoba.getKanji() == null || kotoba.getKanji().isBlank()
                    ? kotoba.getHiragana() : kotoba.getKanji());
            default -> {
                List<String> meanings = new ArrayList<>();
                meanings.add(MeaningText.dedupe(kotoba.getMeaningId()));
                if (kotoba.getMeaningEn() != null) meanings.add(MeaningText.dedupe(kotoba.getMeaningEn()));
                if (!"QUARANTINED".equals(kotoba.getMeaningMyReviewStatus()) && kotoba.getMeaningMy() != null) {
                    meanings.add(MeaningText.dedupe(kotoba.getMeaningMy()));
                }
                yield meanings;
            }
        };
        return accepted.stream().filter(Objects::nonNull)
                .anyMatch(candidate -> normalize(candidate).equals(normalize(answer.selectedAnswer())));
    }

    private StudyDirection direction(String cardId) {
        if (cardId != null && cardId.endsWith("_kh")) return StudyDirection.KANJI_TO_HIRAGANA;
        if (cardId != null && cardId.endsWith("_mk")) return StudyDirection.MEANING_TO_KANJI;
        return StudyDirection.KANJI_TO_MEANING;
    }

    private String normalize(String value) {
        return Normalizer.normalize(value == null ? "" : value, Normalizer.Form.NFC)
                .trim().toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");
    }
}
