package com.kanarau.progress.service;

import com.kanarau.common.model.JlptLevel;
import com.kanarau.course.repository.CourseDeckProgressRepository;
import com.kanarau.course.repository.UserTrackStatsRepository;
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
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ProgressServiceTest {

    private static ProgressService serviceWithExamDate(String examDate) {
        return new ProgressService(
                mock(DeckRepository.class),
                mock(DeckKotobaRepository.class),
                mock(UserProgressRepository.class),
                mock(StudySessionRepository.class),
                mock(CourseDeckProgressRepository.class),
                mock(UserTrackStatsRepository.class),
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
    void countdownRollsOverToNextSittingAfterConfiguredDatePassed() {
        JlptCountdownResponse response = serviceWithExamDate("2026-12-06").getCountdown(LocalDate.of(2026, 12, 15));

        assertEquals("2027-07-04", response.examDate());
        assertEquals(201, response.daysRemaining());
    }

    @Test
    void countdownDerivesFirstSundayOfJulyAndDecemberWhenUnset() {
        ProgressService service = serviceWithExamDate("");

        assertEquals("2027-07-04", service.getCountdown(LocalDate.of(2027, 1, 10)).examDate());
        assertEquals("2027-07-04", service.getCountdown(LocalDate.of(2027, 7, 4)).examDate());
        assertEquals(0, service.getCountdown(LocalDate.of(2027, 7, 4)).daysRemaining());
        assertEquals("2027-12-05", service.getCountdown(LocalDate.of(2027, 7, 5)).examDate());
        assertEquals("2028-07-02", service.getCountdown(LocalDate.of(2027, 12, 6)).examDate());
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
                mock(CourseDeckProgressRepository.class),
                mock(UserTrackStatsRepository.class),
                "",
                "N2",
                "Asia/Jakarta"
        );

        assertEquals(1, service.computeStreak(1L));
    }
}
