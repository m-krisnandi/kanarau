package com.kanarau.review.service;

import com.kanarau.common.exception.ApiException;
import com.kanarau.common.model.StudyDirection;
import com.kanarau.common.text.MeaningText;
import com.kanarau.auth.entity.User;
import com.kanarau.auth.repository.UserRepository;
import com.kanarau.kotoba.dto.KotobaResponse;
import com.kanarau.kotoba.entity.Kotoba;
import com.kanarau.kotoba.repository.KotobaRepository;
import com.kanarau.review.dto.ReviewStatsResponse;
import com.kanarau.review.entity.UserProgress;
import com.kanarau.review.repository.UserProgressRepository;
import com.kanarau.study.dto.QuizAnswerDto;
import com.kanarau.study.dto.QuizCardResponse;
import com.kanarau.study.service.StudyService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;

@Service
public class ReviewService {

    private final UserProgressRepository userProgressRepository;
    private final KotobaRepository kotobaRepository;
    private final StudyService studyService;
    private final UserRepository userRepository;
    private final com.kanarau.study.repository.StudySessionRepository studySessionRepository;
    private final com.kanarau.progress.service.ProgressService progressService;
    private final ZoneId studyZone;

    public ReviewService(
            UserProgressRepository userProgressRepository,
            KotobaRepository kotobaRepository,
            StudyService studyService,
            UserRepository userRepository,
            com.kanarau.study.repository.StudySessionRepository studySessionRepository,
            com.kanarau.progress.service.ProgressService progressService,
            @Value("${kanarau.jlpt.timezone:Asia/Jakarta}") String timezone
    ) {
        this.userProgressRepository = userProgressRepository;
        this.kotobaRepository = kotobaRepository;
        this.studyService = studyService;
        this.userRepository = userRepository;
        this.studySessionRepository = studySessionRepository;
        this.progressService = progressService;
        this.studyZone = ZoneId.of(timezone);
    }

    public ReviewStatsResponse getStats(Long userId) {
        if (userId == null) {
            return new ReviewStatsResponse(0, 0, 0, 0);
        }

        Instant now = Instant.now();
        List<UserProgress> dueList = userProgressRepository.findDueReviews(userId, now);
        long dueCount = dueList.size();

        LocalDate today = LocalDate.now(studyZone);
        Instant todayStart = today.atStartOfDay(studyZone).toInstant();
        Instant tomorrowStart = today.plusDays(1).atStartOfDay(studyZone).toInstant();
        Instant dayAfterTomorrow = today.plusDays(2).atStartOfDay(studyZone).toInstant();
        List<UserProgress> upcoming = userProgressRepository.findDueReviews(userId, dayAfterTomorrow);
        long dueTomorrow = upcoming.stream()
                .filter(item -> item.getNextReview() != null
                        && !item.getNextReview().isBefore(tomorrowStart)
                        && item.getNextReview().isBefore(dayAfterTomorrow))
                .count();
        long overdue = dueList.stream()
                .filter(item -> item.getNextReview() != null && item.getNextReview().isBefore(todayStart))
                .count();

        return new ReviewStatsResponse(dueCount, dueCount, dueTomorrow, overdue);
    }

    public List<QuizCardResponse> getReviewQueue(Long userId) {
        return getReviewQueue(userId, "id");
    }

    public List<QuizCardResponse> getReviewQueue(Long userId, String lang) {
        if (userId == null) {
            return Collections.emptyList();
        }

        Instant now = Instant.now();
        List<UserProgress> dueProgress = userProgressRepository.findDueReviews(userId, now);

        List<Long> kotobaIds = dueProgress.stream().map(UserProgress::getKotobaId).distinct().toList();
        List<Kotoba> kotobas;

        if (kotobaIds.isEmpty()) {
            return Collections.emptyList();
        }
        kotobas = kotobaRepository.findAllById(kotobaIds);

        if (kotobas.isEmpty()) {
            return Collections.emptyList();
        }

        List<QuizCardResponse> cards = new ArrayList<>();
        Random random = new Random();

        Set<String> meaningPool = new LinkedHashSet<>();
        kotobas.stream()
                .map(item -> getMeaningForLang(item, lang))
                .filter(meaning -> meaning != null && !meaning.isBlank())
                .forEach(meaningPool::add);
        kotobas.stream().map(Kotoba::getLevel).filter(Objects::nonNull).distinct().forEach(level ->
                kotobaRepository.findByLevel(level).stream()
                        .map(item -> getMeaningForLang(item, lang))
                        .filter(meaning -> meaning != null && !meaning.isBlank())
                        .forEach(meaningPool::add));
        List<String> allMeaningsPool = List.copyOf(meaningPool);

        for (Kotoba k : kotobas) {
            KotobaResponse kDto = KotobaResponse.from(k, lang);
            String localizedMeaning = getMeaningForLang(k, lang);
            String question = (k.getKanji() != null && !k.getKanji().isBlank())
                    ? k.getKanji().trim()
                    : (k.getHiragana() != null ? k.getHiragana().trim() : "");
            String cleanMeaning = localizedMeaning != null ? localizedMeaning.trim() : "";

            if (question.isBlank() || cleanMeaning.isBlank() || question.equalsIgnoreCase(cleanMeaning)) {
                continue;
            }

            List<String> meaningChoices = generateChoices(
                    cleanMeaning,
                    question,
                    allMeaningsPool,
                    random
            );

            cards.add(new QuizCardResponse(
                    "card_" + k.getId() + "_km",
                    kDto,
                    "kanji_to_meaning",
                    question,
                    cleanMeaning,
                    meaningChoices
            ));
        }

        cards.removeIf(card -> card.question() == null || card.correctAnswer() == null
                || card.question().trim().isBlank() || card.correctAnswer().trim().isBlank()
                || card.question().trim().equalsIgnoreCase(card.correctAnswer().trim()));

        Collections.shuffle(cards);
        return cards;
    }

    @Transactional
    public Map<String, Object> submitReview(Long userId, List<QuizAnswerDto> answers) {
        if (userId == null) throw ApiException.unauthorized("Sesi login tidak valid");
        User user = userRepository.findByIdForUpdate(userId)
                .orElseThrow(() -> ApiException.unauthorized("Pengguna tidak ditemukan"));
        if (answers == null || answers.isEmpty()) {
            return reviewResult(0, 0, 0, user.getStreak(), user.getTotalXp());
        }

        Instant now = Instant.now();
        Set<String> dueCardIds = userProgressRepository.findDueReviews(userId, now).stream()
                .map(progress -> cardId(progress.getKotobaId(), progress.getDirection()))
                .collect(java.util.stream.Collectors.toSet());
        Map<String, QuizAnswerDto> firstAnswers = new LinkedHashMap<>();
        for (QuizAnswerDto answer : answers) {
            if (answer != null && answer.cardId() != null && dueCardIds.contains(answer.cardId())) {
                firstAnswers.putIfAbsent(answer.cardId(), answer);
            }
        }
        if (firstAnswers.isEmpty()) {
            return reviewResult(0, 0, 0, user.getStreak(), user.getTotalXp());
        }

        int correctCount = 0;
        long totalMs = 0;
        for (QuizAnswerDto answer : firstAnswers.values()) {
            Map<String, Object> recorded = studyService.recordSingleAnswer(userId, answer);
            if (Boolean.TRUE.equals(recorded.get("is_correct"))) correctCount++;
            totalMs = Math.min(3_600_000L,
                    totalMs + Math.max(0L, Math.min(120_000L, answer.responseTimeMs())));
        }
        int xpGained = Math.min(1000, correctCount * 15);

        com.kanarau.study.entity.StudySession session = new com.kanarau.study.entity.StudySession(userId, 999L);
        session.setStartedAt(now.minusMillis(Math.max(1000L, totalMs)));
        for (int i = 0; i < firstAnswers.size(); i++) session.incrementStudied();
        for (int i = 0; i < correctCount; i++) session.incrementCorrect();
        session.setFinishedAt(now);
        studySessionRepository.save(session);

        int updatedStreak = progressService.computeStreak(userId);
        user.addXp(xpGained);
        user.setStreak(updatedStreak);
        userRepository.save(user);

        return reviewResult(xpGained, correctCount, firstAnswers.size(), updatedStreak, user.getTotalXp());
    }

    private Map<String, Object> reviewResult(int xpGained, int correctCount, int totalCards,
                                             int streak, int totalXp) {
        return Map.of(
                "xp_gained", xpGained,
                "correct_count", correctCount,
                "total_cards", totalCards,
                "streak", streak,
                "total_xp", totalXp
        );
    }

    private String cardId(Long kotobaId, StudyDirection direction) {
        String suffix = switch (direction) {
            case KANJI_TO_HIRAGANA -> "_kh";
            case MEANING_TO_KANJI -> "_mk";
            default -> "_km";
        };
        return "card_" + kotobaId + suffix;
    }

    private String getMeaningForLang(Kotoba k, String lang) {
        if (k == null) return "";
        if ("en".equalsIgnoreCase(lang)) {
            if (k.getMeaningEn() != null && !k.getMeaningEn().isBlank()) {
                return MeaningText.dedupe(k.getMeaningEn());
            }
        } else if ("my".equalsIgnoreCase(lang)) {
            if (k.getMeaningMy() != null && !k.getMeaningMy().isBlank()) {
                return MeaningText.dedupe(k.getMeaningMy());
            }
            if (k.getMeaningEn() != null && !k.getMeaningEn().isBlank()) {
                return MeaningText.dedupe(k.getMeaningEn());
            }
        }
        return k.getMeaningId() != null ? MeaningText.dedupe(k.getMeaningId()) : "";
    }

    private List<String> generateChoices(String correct, String questionToExclude, List<String> allPool, Random random) {
        Set<String> choices = new LinkedHashSet<>();
        if (correct != null && !correct.isBlank()) {
            choices.add(correct.trim());
        }

        List<String> pool = new ArrayList<>(allPool);
        pool.removeIf(item -> item == null || item.isBlank()
                || item.trim().equalsIgnoreCase(correct.trim())
                || (questionToExclude != null && item.trim().equalsIgnoreCase(questionToExclude.trim())));
        Collections.shuffle(pool, random);

        for (String item : pool) {
            String trimmed = item.trim();
            if (!choices.contains(trimmed)) {
                choices.add(trimmed);
                if (choices.size() >= 4) break;
            }
        }

        List<String> result = new ArrayList<>(choices);
        Collections.shuffle(result, random);
        return result;
    }
}
