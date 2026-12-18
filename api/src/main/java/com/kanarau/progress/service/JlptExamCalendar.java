package com.kanarau.progress.service;

import java.time.LocalDate;

final class JlptExamCalendar {

    private JlptExamCalendar() {
    }

    static LocalDate nextExamDate(LocalDate today, LocalDate configured) {
        return configured != null && !configured.isBefore(today) ? configured : null;
    }

    static LocalDate parseOrNull(String value) {
        return (value == null || value.isBlank()) ? null : LocalDate.parse(value.trim());
    }
}
