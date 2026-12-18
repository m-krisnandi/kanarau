package com.kanarau.review.service;

import com.kanarau.auth.entity.User;
import com.kanarau.auth.repository.UserRepository;
import com.kanarau.common.model.JlptLevel;
import com.kanarau.common.model.ProgressStatus;
import com.kanarau.common.model.StudyDirection;
import com.kanarau.kotoba.entity.Kotoba;
import com.kanarau.kotoba.repository.KotobaRepository;
import com.kanarau.progress.service.ProgressService;
import com.kanarau.review.entity.UserProgress;
import com.kanarau.review.repository.UserProgressRepository;
import com.kanarau.study.dto.QuizAnswerDto;
import com.kanarau.study.repository.StudySessionRepository;
import com.kanarau.study.service.StudyService;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ReviewServiceTest {
    private static final Long USER_ID = 1L;

    private final UserProgressRepository progressRepository = mock(UserProgressRepository.class);
    private final KotobaRepository kotobaRepository = mock(KotobaRepository.class);
    private final StudyService studyService = mock(StudyService.class);
    private final UserRepository userRepository = mock(UserRepository.class);
    private final StudySessionRepository sessionRepository = mock(StudySessionRepository.class);
    private final ProgressService progressService = mock(ProgressService.class);
    private final User user = new User("learner@example.com", "hash", "Learner");
    private final ReviewService service = new ReviewService(
            progressRepository,
            kotobaRepository,
            studyService,
            userRepository,
            sessionRepository,
            progressService,
            "Asia/Jakarta"
    );

    @Test
    void submitUsesServerCorrectnessInsteadOfClientFlag() {
        UserProgress due = dueProgress(10L, Instant.now().minusSeconds(60));
        when(userRepository.findByIdForUpdate(USER_ID)).thenReturn(Optional.of(user));
        when(progressRepository.findDueReviews(eq(USER_ID), any())).thenReturn(List.of(due));
        when(studyService.recordSingleAnswer(eq(USER_ID), any())).thenReturn(Map.of("is_correct", false));
        when(progressService.computeStreak(USER_ID)).thenReturn(4);

        Map<String, Object> result = service.submitReview(USER_ID, List.of(
                answer("card_10_km", 10L, "wrong", true),
                answer("card_10_km", 10L, "wrong", true)
        ));

        assertEquals(0, result.get("xp_gained"));
        assertEquals(0, result.get("correct_count"));
        assertEquals(1, result.get("total_cards"));
        assertEquals(4, result.get("streak"));
        assertEquals(0, user.getTotalXp());
        verify(studyService).recordSingleAnswer(eq(USER_ID), any());
    }

    @Test
    void submitAwardsOnlyOneDueCardAndUsesConfirmedAnswer() {
        UserProgress due = dueProgress(10L, Instant.now().minusSeconds(60));
        user.setTotalXp(20);
        when(userRepository.findByIdForUpdate(USER_ID)).thenReturn(Optional.of(user));
        when(progressRepository.findDueReviews(eq(USER_ID), any())).thenReturn(List.of(due));
        when(studyService.recordSingleAnswer(eq(USER_ID), any())).thenReturn(Map.of("is_correct", true));
        when(progressService.computeStreak(USER_ID)).thenReturn(2);

        Map<String, Object> result = service.submitReview(USER_ID, List.of(
                answer("card_10_km", 10L, "answer", false),
                answer("card_10_km", 10L, "answer", false),
                answer("card_11_km", 11L, "answer", true)
        ));

        assertEquals(15, result.get("xp_gained"));
        assertEquals(1, result.get("correct_count"));
        assertEquals(1, result.get("total_cards"));
        assertEquals(35, result.get("total_xp"));
        verify(studyService).recordSingleAnswer(eq(USER_ID), any());
        verify(sessionRepository).save(any());
    }

    @Test
    void submitWithoutDueAnswersDoesNotCreateActivity() {
        when(userRepository.findByIdForUpdate(USER_ID)).thenReturn(Optional.of(user));
        when(progressRepository.findDueReviews(eq(USER_ID), any())).thenReturn(List.of());

        Map<String, Object> result = service.submitReview(USER_ID,
                List.of(answer("card_10_km", 10L, "answer", true)));

        assertEquals(0, result.get("xp_gained"));
        assertEquals(0, result.get("total_cards"));
        verify(studyService, never()).recordSingleAnswer(any(), any());
        verify(sessionRepository, never()).save(any());
    }

    @Test
    void queueUsesStudyCardIdsAndGenuineDistractors() {
        UserProgress due = dueProgress(10L, Instant.now().minusSeconds(60));
        Kotoba target = kotoba(10L, "犬", "いぬ", "anjing");
        when(progressRepository.findDueReviews(eq(USER_ID), any())).thenReturn(List.of(due));
        when(kotobaRepository.findAllById(anyList())).thenReturn(List.of(target));
        when(kotobaRepository.findByLevel(JlptLevel.N2)).thenReturn(List.of(
                target,
                kotoba(11L, "猫", "ねこ", "kucing"),
                kotoba(12L, "鳥", "とり", "burung"),
                kotoba(13L, "馬", "うま", "kuda")
        ));

        var queue = service.getReviewQueue(USER_ID, "id");

        assertEquals(1, queue.size());
        assertEquals("card_10_km", queue.getFirst().id());
        assertEquals(4, queue.getFirst().choices().size());
        assertTrue(queue.getFirst().choices().contains("anjing"));
        assertTrue(queue.getFirst().choices().contains("kucing"));
        assertFalse(queue.getFirst().choices().stream().anyMatch(choice -> choice.startsWith("Pilihan ")));
    }

    @Test
    void statsIncludeOverdueAndCalendarTomorrow() {
        ZoneId zone = ZoneId.of("Asia/Jakarta");
        Instant overdueAt = LocalDate.now(zone).minusDays(1).atTime(12, 0).atZone(zone).toInstant();
        Instant dueAt = Instant.now().minusSeconds(60);
        Instant tomorrowAt = LocalDate.now(zone).plusDays(1).atTime(12, 0).atZone(zone).toInstant();
        List<UserProgress> all = List.of(
                dueProgress(10L, overdueAt),
                dueProgress(11L, dueAt),
                dueProgress(12L, tomorrowAt)
        );
        when(progressRepository.findDueReviews(eq(USER_ID), any())).thenAnswer(invocation -> {
            Instant cutoff = invocation.getArgument(1);
            return all.stream().filter(item -> !item.getNextReview().isAfter(cutoff)).toList();
        });

        var stats = service.getStats(USER_ID);

        assertEquals(2, stats.pendingCount());
        assertEquals(2, stats.dueToday());
        assertEquals(1, stats.dueTomorrow());
        assertEquals(1, stats.overdue());
    }

    private UserProgress dueProgress(Long kotobaId, Instant nextReview) {
        UserProgress progress = new UserProgress(USER_ID, kotobaId, StudyDirection.KANJI_TO_MEANING);
        progress.setStatus(ProgressStatus.REVIEW);
        progress.setNextReview(nextReview);
        return progress;
    }

    private QuizAnswerDto answer(String cardId, Long kotobaId, String selected, boolean clientCorrect) {
        return new QuizAnswerDto(cardId, kotobaId, selected, "client supplied", clientCorrect, 1500L, "good");
    }

    private Kotoba kotoba(Long id, String kanji, String hiragana, String meaning) {
        return new Kotoba(id, kanji, hiragana, meaning, meaning, meaning, JlptLevel.N2);
    }
}
