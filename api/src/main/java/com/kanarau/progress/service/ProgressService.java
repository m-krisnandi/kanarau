package com.kanarau.progress.service;

import com.kanarau.common.model.JlptLevel;
import com.kanarau.common.model.ProgressStatus;
import com.kanarau.course.repository.UserTrackStatsRepository;
import com.kanarau.deck.entity.Deck;
import com.kanarau.deck.entity.DeckKotoba;
import com.kanarau.deck.repository.DeckKotobaRepository;
import com.kanarau.deck.repository.DeckRepository;
import com.kanarau.exercise.entity.ExerciseAttempt;
import com.kanarau.exercise.repository.AttemptResponseRepository;
import com.kanarau.exercise.repository.ExerciseAttemptRepository;
import com.kanarau.progress.dto.DeckProgressResponse;
import com.kanarau.progress.dto.JlptCountdownResponse;
import com.kanarau.progress.dto.MonthlyCalendarResponse;
import com.kanarau.progress.dto.OverallStatsResponse;
import com.kanarau.review.entity.UserProgress;
import com.kanarau.review.repository.UserProgressRepository;
import com.kanarau.study.entity.StudySession;
import com.kanarau.study.repository.StudySessionRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class ProgressService {
    private final DeckRepository deckRepository;
    private final DeckKotobaRepository deckKotobaRepository;
    private final UserProgressRepository userProgressRepository;
    private final StudySessionRepository studySessionRepository;
    private final ExerciseAttemptRepository attemptRepository;
    private final AttemptResponseRepository responseRepository;
    private final UserTrackStatsRepository trackStatsRepository;
    private final LocalDate configuredExamDate;
    private final JlptLevel examLevel;
    private final ZoneId studyZone;

    public ProgressService(
            DeckRepository deckRepository,
            DeckKotobaRepository deckKotobaRepository,
            UserProgressRepository userProgressRepository,
            StudySessionRepository studySessionRepository,
            ExerciseAttemptRepository attemptRepository,
            AttemptResponseRepository responseRepository,
            UserTrackStatsRepository trackStatsRepository,
            @Value("${kanarau.jlpt.exam-date:}") String examDate,
            @Value("${kanarau.jlpt.exam-level:N2}") String examLevel,
            @Value("${kanarau.jlpt.timezone:Asia/Jakarta}") String timezone
    ) {
        this.deckRepository = deckRepository;
        this.deckKotobaRepository = deckKotobaRepository;
        this.userProgressRepository = userProgressRepository;
        this.studySessionRepository = studySessionRepository;
        this.attemptRepository = attemptRepository;
        this.responseRepository = responseRepository;
        this.trackStatsRepository = trackStatsRepository;
        this.configuredExamDate = JlptExamCalendar.parseOrNull(examDate);
        this.examLevel = JlptLevel.valueOf(examLevel.toUpperCase(Locale.ROOT));
        this.studyZone = ZoneId.of(timezone);
    }

    public OverallStatsResponse getOverallStats(Long userId) {
        return getOverallStats(userId, "JA");
    }

    public OverallStatsResponse getOverallStats(Long userId, String trackCode) {
        String track = normalizeTrack(trackCode);
        if (userId == null) return new OverallStatsResponse(0, 0, 0, 0, 0, 0, 0, 0);

        List<Activity> activities = activities(userId, track,
                studySessionRepository.findByUserIdAndTrackCodeOrderByStartedAtDesc(userId, track),
                attemptRepository.findCompletedByUserAndTrack(userId, track));
        long totalCards;
        if ("JA".equals(track)) {
            long distinctKotobas = userProgressRepository.countDistinctKotobaByUser(userId);
            long masteredCount = userProgressRepository.countMasteredByUser(userId);
            long reviewCount = userProgressRepository.countReviewByUser(userId);
            long learningCount = userProgressRepository.countLearningByUser(userId);
            totalCards = distinctKotobas > 0 ? distinctKotobas : masteredCount + reviewCount + learningCount;
        } else {
            totalCards = responseRepository.countDistinctSourceItems(userId, track);
        }
        long totalStudied = activities.stream().mapToLong(Activity::studied).sum();
        long totalCorrect = activities.stream().mapToLong(Activity::correct).sum();
        int accuracy = totalStudied > 0 ? (int) Math.round((double) totalCorrect * 100 / totalStudied) : 0;
        int totalMinutes = saturatedInt(activities.stream().mapToLong(this::durationMinutes).sum());
        int totalStudyDays = activityDates(activities).size();
        int longestStreak = computeLongestStreak(activities);
        int totalXp = trackStatsRepository.findByUserIdAndTrackCode(userId, track)
                .map(com.kanarau.course.entity.UserTrackStats::getTotalXp).orElse(0);

        return new OverallStatsResponse(computeStreak(userId, track), longestStreak, totalStudyDays,
                totalMinutes, totalCards, totalStudied, accuracy, totalXp);
    }

    public MonthlyCalendarResponse getCalendar(Long userId, int year, int month) {
        return getCalendar(userId, year, month, "JA");
    }

    public MonthlyCalendarResponse getCalendar(Long userId, int year, int month, String trackCode) {
        String track = normalizeTrack(trackCode);
        YearMonth ym = YearMonth.of(year, month);
        Instant start = ym.atDay(1).atStartOfDay(studyZone).toInstant();
        Instant end = ym.plusMonths(1).atDay(1).atStartOfDay(studyZone).toInstant();
        List<StudySession> sessions = userId == null ? List.of()
                : studySessionRepository.findByUserIdAndTrackCodeAndDateRange(userId, track, start, end);
        List<ExerciseAttempt> attempts = userId == null ? List.of()
                : attemptRepository.findCompletedByUserAndTrackAndDateRange(userId, track, start, end);
        Map<Integer, List<Activity>> byDay = activities(userId, track, sessions, attempts).stream()
                .filter(activity -> activityInstant(activity) != null)
                .collect(Collectors.groupingBy(activity -> activityInstant(activity).atZone(studyZone).getDayOfMonth()));

        List<MonthlyCalendarResponse.DayStatsDto> days = new ArrayList<>();
        for (int day = 1; day <= ym.lengthOfMonth(); day++) {
            LocalDate date = ym.atDay(day);
            List<Activity> daily = byDay.getOrDefault(day, List.of());
            long studied = daily.stream().mapToLong(Activity::studied).sum();
            long correct = daily.stream().mapToLong(Activity::correct).sum();
            int minutes = saturatedInt(daily.stream().mapToLong(this::durationMinutes).sum());
            int accuracy = studied > 0 ? (int) Math.round((double) correct * 100 / studied) : 0;
            days.add(new MonthlyCalendarResponse.DayStatsDto(date.toString(), !daily.isEmpty(),
                    daily.isEmpty() ? 0 : Math.max(1, minutes), saturatedInt(studied),
                    saturatedInt(correct), accuracy));
        }
        return new MonthlyCalendarResponse(year, month, days);
    }

    public List<DeckProgressResponse> getDeckProgress(Long userId) {
        List<Deck> decks = deckRepository.findAllByOrderByLevelAscDayNumberAsc();
        List<DeckProgressResponse> result = new ArrayList<>();
        for (Deck deck : decks) {
            List<Long> kotobaIds = deckKotobaRepository.findByDeckIdOrderBySortOrder(deck.getId())
                    .stream().map(DeckKotoba::getKotobaId).toList();
            int total = deck.getKotobaCount() != null && deck.getKotobaCount() > 0
                    ? deck.getKotobaCount() : kotobaIds.size();
            int learned = 0;
            int reviewing = 0;
            int mastered = 0;
            int percent = 0;
            if (userId != null && !kotobaIds.isEmpty()) {
                List<UserProgress> progress = userProgressRepository.findByUserIdAndKotobaIds(userId, kotobaIds);
                Map<Long, ProgressStatus> bestStatus = new HashMap<>();
                for (UserProgress item : progress) {
                    ProgressStatus current = bestStatus.get(item.getKotobaId());
                    if (current == null || item.getStatus().ordinal() > current.ordinal()) {
                        bestStatus.put(item.getKotobaId(), item.getStatus());
                    }
                }
                for (ProgressStatus status : bestStatus.values()) {
                    if (status == ProgressStatus.LEARNING) learned++;
                    else if (status == ProgressStatus.REVIEW) reviewing++;
                    else if (status == ProgressStatus.MASTERED) mastered++;
                }
                percent = total > 0 ? (int) Math.min(100, Math.round((double) bestStatus.size() * 100 / total)) : 0;
            }
            result.add(new DeckProgressResponse(deck.getId(), deck.getName(), deck.getLevel(), deck.getDayNumber(),
                    total, learned, reviewing, mastered, percent));
        }
        return result;
    }

    public JlptCountdownResponse getCountdown() {
        return getCountdown(LocalDate.now(studyZone));
    }

    JlptCountdownResponse getCountdown(LocalDate today) {
        LocalDate examDate = JlptExamCalendar.nextExamDate(today, configuredExamDate);
        if (examDate == null) return null;
        int daysRemaining = (int) ChronoUnit.DAYS.between(today, examDate);
        return new JlptCountdownResponse(examLevel, examDate.toString(), daysRemaining);
    }

    public int computeStreak(Long userId) {
        return computeStreak(userId, "JA");
    }

    public int computeStreak(Long userId, String trackCode) {
        if (userId == null) return 0;
        String track = normalizeTrack(trackCode);
        List<Activity> activities = activities(userId, track,
                studySessionRepository.findByUserIdAndTrackCodeOrderByStartedAtDesc(userId, track),
                attemptRepository.findCompletedByUserAndTrack(userId, track));
        Set<LocalDate> dates = activityDates(activities);
        if (dates.isEmpty()) return 0;
        LocalDate checkDate = LocalDate.now(studyZone);
        if (!dates.contains(checkDate)) checkDate = checkDate.minusDays(1);
        int streak = 0;
        while (dates.contains(checkDate)) {
            streak++;
            checkDate = checkDate.minusDays(1);
        }
        return streak;
    }

    private List<Activity> activities(Long userId, String track, List<StudySession> legacySessions,
                                      List<ExerciseAttempt> attempts) {
        List<Activity> result = new ArrayList<>();
        if ("JA".equals(track)) {
            for (StudySession session : nullSafe(legacySessions)) {
                result.add(new Activity(session.getStartedAt(), session.getFinishedAt(),
                        value(session.getCardsStudied()), value(session.getCardsCorrect())));
            }
        }
        List<ExerciseAttempt> completed = nullSafe(attempts);
        if (completed.isEmpty()) return result;
        List<UUID> ids = completed.stream().map(ExerciseAttempt::getId).filter(Objects::nonNull).toList();
        Map<UUID, AttemptResponseRepository.ActivitySummary> summaries = ids.isEmpty() ? Map.of()
                : nullSafe(responseRepository.summarizeObjectiveResponses(ids)).stream().collect(Collectors.toMap(
                        AttemptResponseRepository.ActivitySummary::getAttemptId, Function.identity()));
        for (ExerciseAttempt attempt : completed) {
            AttemptResponseRepository.ActivitySummary summary = summaries.get(attempt.getId());
            result.add(new Activity(attempt.getStartedAt(), attempt.getSubmittedAt(),
                    summary == null ? 0 : summary.getResponseCount(),
                    summary == null ? 0 : summary.getCorrectCount()));
        }
        return result;
    }

    private Set<LocalDate> activityDates(List<Activity> activities) {
        return activities.stream().filter(activity -> activityInstant(activity) != null)
                .map(activity -> activityInstant(activity).atZone(studyZone).toLocalDate())
                .collect(Collectors.toSet());
    }

    private int computeLongestStreak(List<Activity> activities) {
        List<LocalDate> dates = activityDates(activities).stream().sorted().toList();
        if (dates.isEmpty()) return 0;
        int longest = 1;
        int current = 1;
        for (int i = 1; i < dates.size(); i++) {
            if (dates.get(i).equals(dates.get(i - 1).plusDays(1))) {
                current++;
                longest = Math.max(longest, current);
            } else {
                current = 1;
            }
        }
        return longest;
    }

    private Instant activityInstant(Activity activity) {
        return activity.finishedAt() != null ? activity.finishedAt() : activity.startedAt();
    }

    private long durationMinutes(Activity activity) {
        if (activity.startedAt() == null || activity.finishedAt() == null) return 1;
        long milliseconds = Math.max(0, Duration.between(activity.startedAt(), activity.finishedAt()).toMillis());
        return Math.max(1, (milliseconds + 59_999) / 60_000);
    }

    private String normalizeTrack(String trackCode) {
        return trackCode == null || trackCode.isBlank() ? "JA" : trackCode.trim().toUpperCase(Locale.ROOT);
    }

    private int saturatedInt(long value) {
        return (int) Math.min(Integer.MAX_VALUE, Math.max(0, value));
    }

    private long value(Integer value) {
        return value == null ? 0 : Math.max(0, value);
    }

    private <T> List<T> nullSafe(List<T> values) {
        return values == null ? List.of() : values;
    }

    private record Activity(Instant startedAt, Instant finishedAt, long studied, long correct) {}
}
