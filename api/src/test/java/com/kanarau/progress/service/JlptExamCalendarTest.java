package com.kanarau.progress.service;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

class JlptExamCalendarTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 12, 18);

    @Test
    void returnsConfiguredUpcomingDate() {
        LocalDate examDate = LocalDate.of(2027, 7, 4);
        assertEquals(examDate, JlptExamCalendar.nextExamDate(TODAY, examDate));
    }

    @Test
    void returnsConfiguredDateOnExamDay() {
        assertEquals(TODAY, JlptExamCalendar.nextExamDate(TODAY, TODAY));
    }

    @Test
    void doesNotInventDateWhenConfigurationIsMissing() {
        assertNull(JlptExamCalendar.nextExamDate(TODAY, null));
    }

    @Test
    void doesNotInventFutureDateAfterConfiguredExamPasses() {
        assertNull(JlptExamCalendar.nextExamDate(TODAY, TODAY.minusDays(1)));
    }

    @Test
    void blankConfigurationMeansNoConfiguredDate() {
        assertNull(JlptExamCalendar.parseOrNull("  "));
    }
}
