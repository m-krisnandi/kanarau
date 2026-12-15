package com.kanarau.progress.service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.Month;
import java.time.temporal.TemporalAdjusters;

/**
 * The JLPT is held twice a year on the first Sunday of July and the first Sunday of December.
 * Official dates are announced late, so the next sitting is derived from that pattern.
 * A configured date (JLPT_EXAM_DATE) wins while it is still upcoming, so an official
 * announcement that breaks the pattern can be applied without a code change; once it
 * has passed, the calendar falls back to the pattern instead of sticking at zero days.
 */
final class JlptExamCalendar {

    private JlptExamCalendar() {
    }

    static LocalDate nextExamDate(LocalDate today, LocalDate configured) {
        if (configured != null && !configured.isBefore(today)) {
            return configured;
        }
        for (int year = today.getYear(); ; year++) {
            for (Month month : new Month[] {Month.JULY, Month.DECEMBER}) {
                LocalDate sitting = firstSunday(year, month);
                if (!sitting.isBefore(today)) {
                    return sitting;
                }
            }
        }
    }

    static LocalDate firstSunday(int year, Month month) {
        return LocalDate.of(year, month, 1).with(TemporalAdjusters.firstInMonth(DayOfWeek.SUNDAY));
    }

    static LocalDate parseOrNull(String value) {
        return (value == null || value.isBlank()) ? null : LocalDate.parse(value.trim());
    }
}
