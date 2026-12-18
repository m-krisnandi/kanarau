package com.kanarau.progress.service;

import com.kanarau.common.model.JlptLevel;
import com.kanarau.exercise.repository.AttemptResponseRepository;
import com.kanarau.exercise.repository.ExerciseAttemptRepository;
import com.kanarau.progress.dto.JlptCountdownResponse;
import com.kanarau.deck.repository.DeckKotobaRepository;
import com.kanarau.deck.repository.DeckRepository;
import com.kanarau.review.repository.UserProgressRepository;
import com.kanarau.study.repository.StudySessionRepository;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ProgressServiceTest {

    private static ProgressService serviceWithExamDate(String examDate) {
        return new ProgressService(
                mock(DeckRepository.class),
                mock(DeckKotobaRepository.class),
                mock(UserProgressRepository.class),
                mock(StudySessionRepository.class),
                mock(ExerciseAttemptRepository.class),
                mock(AttemptResponseRepository.class),
                mock(com.kanarau.course.repository.UserTrackStatsRepository.class),
                examDate,
                "N2",
                "Asia/Jakarta"
        );
    }

    @Test
    void countdownUsesConfiguredExamDateWhileUpcoming() {
        JlptCountdownResponse response = serviceWithExamDate("2027-07-11").getCountdown(LocalDate.of(2027, 7, 1));

        assertEquals("2027-07-11", response.examDate());
        assertEquals(JlptLevel.N2, response.level());
        assertEquals(10, response.daysRemaining());
    }

    @Test
    void countdownDoesNotInventAnotherSittingAfterConfiguredDatePassed() {
        assertNull(serviceWithExamDate("2026-12-06").getCountdown(LocalDate.of(2026, 12, 15)));
    }

    @Test
    void countdownIsUnavailableWhenOfficialDateIsNotConfigured() {
        ProgressService service = serviceWithExamDate("");

        assertNull(service.getCountdown(LocalDate.of(2027, 1, 10)));
        assertNull(service.getCountdown(LocalDate.of(2027, 7, 4)));
        assertNull(service.getCountdown(LocalDate.of(2027, 7, 5)));
    }

    @Test
    void currentStreakMaintainsYesterdayActivity() {
        var sessions = new com.kanarau.study.entity.StudySession(1L, 1L);
        sessions.setStartedAt(ZonedDateTime.now(ZoneId.of("Asia/Jakarta")).minusDays(1).toInstant());

        var repository = mock(StudySessionRepository.class);
        when(repository.findByUserIdOrderByStartedAtDesc(1L)).thenReturn(List.of(sessions));
        when(repository.findByUserIdAndTrackCodeOrderByStartedAtDesc(1L, "JA")).thenReturn(List.of(sessions));
        var service = new ProgressService(
                mock(DeckRepository.class),
                mock(DeckKotobaRepository.class),
                mock(UserProgressRepository.class),
                repository,
                mock(ExerciseAttemptRepository.class),
                mock(AttemptResponseRepository.class),
                mock(com.kanarau.course.repository.UserTrackStatsRepository.class),
                "",
                "N2",
                "Asia/Jakarta"
        );

        assertEquals(1, service.computeStreak(1L));
    }

    @Test
    void nonJapaneseProgressUsesVerifiedAttemptItemsInsteadOfSyntheticDeckSize() {
        var responses = mock(AttemptResponseRepository.class);
        when(responses.countDistinctSourceItems(1L, "EN")).thenReturn(7L);
        var trackStatsRepository = mock(com.kanarau.course.repository.UserTrackStatsRepository.class);
        var trackStats = new com.kanarau.course.entity.UserTrackStats(1L, "EN");
        trackStats.addVerifiedXp(70);
        when(trackStatsRepository.findByUserIdAndTrackCode(1L, "EN")).thenReturn(java.util.Optional.of(trackStats));
        var service = new ProgressService(
                mock(DeckRepository.class),
                mock(DeckKotobaRepository.class),
                mock(UserProgressRepository.class),
                mock(StudySessionRepository.class),
                mock(ExerciseAttemptRepository.class),
                responses,
                trackStatsRepository,
                "",
                "N2",
                "Asia/Jakarta"
        );

        var stats = service.getOverallStats(1L, "EN");

        assertEquals(7L, stats.totalCardsLearned());
        assertEquals(0L, stats.totalReviews());
        assertEquals(70, stats.totalXp());
    }
}
