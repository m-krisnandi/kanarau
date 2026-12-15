import React from 'react';
import type { MonthlyCalendar } from '@/types';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from '@/stores/languageStore';
import { useAuthStore } from '@/stores/authStore';

interface Props {
  calendar: MonthlyCalendar | null;
  currentYear: number;
  currentMonth: number;
  streak?: number;
  countdownDays?: number;
  onPrevMonth: () => void;
  onNextMonth: () => void;
}

export const StudyCalendar: React.FC<Props> = ({
  calendar,
  currentYear,
  currentMonth,
  streak,
  countdownDays,
  onPrevMonth,
  onNextMonth,
}) => {
  const { t, language } = useTranslation();
  // Days before the account existed are not "missed" — a new learner should not open the app to a wall of failures.
  const createdAt = useAuthStore((state) => state.user?.created_at);
  const startYMD = (() => {
    const d = createdAt ? new Date(createdAt) : null;
    if (!d || Number.isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();
  const monthNames = t.calendar.monthNames;

  const studiedDays = calendar?.days.filter((d) => d.studied).length || 0;
  const totalMinutes = calendar?.days.reduce((sum, d) => sum + (d.study_time_minutes || 0), 0) || 0;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;

  // Day of week alignment for 1st of the month
  const firstDay = new Date(currentYear, currentMonth - 1, 1).getDay(); // 0 = Sun
  const emptyDays = Array.from({ length: firstDay });

  const now = new Date();
  const todayYear = now.getFullYear();
  const todayMonth = now.getMonth() + 1;
  const todayDate = now.getDate();
  const navBtn =
    'w-9 h-9 rounded-full text-muted dark:text-[#A8A091] hover:text-ink dark:hover:text-[#F1ECE2] hover:bg-line/50 dark:hover:bg-[#2D2A23] flex items-center justify-center transition-colors cursor-pointer';

  return (
    <section className="rounded-2xl border border-line dark:border-[#2D2A23] bg-surface dark:bg-[#1B1915] p-4 sm:p-5">
      {/* Month header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-display text-xl font-semibold text-ink dark:text-[#F1ECE2] leading-tight">
            {monthNames[currentMonth - 1]} {currentYear}
          </h3>
          <p className="text-xs text-muted dark:text-[#A8A091] mt-0.5 tabular-nums">
            {t.calendar.activeDaysChip(studiedDays)} · {t.calendar.totalTimeChip(hours, mins)}
            {streak !== undefined && streak > 0 && <> · {t.calendar.streakChip(streak)}</>}
            {countdownDays !== undefined && <> · {t.calendar.jlptCountdownChip(countdownDays)}</>}
          </p>
        </div>
        <div className="flex items-center -mr-2">
          <button type="button" onClick={onPrevMonth} aria-label="Previous month" className={navBtn}>
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button type="button" onClick={onNextMonth} aria-label="Next month" className={navBtn}>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Weekday labels */}
      <div className="grid grid-cols-7 mt-4 text-center text-[11px] font-semibold text-muted dark:text-[#847C6E] uppercase tracking-wide">
        {t.calendar.daysShort.map((dayName, idx) => (
          <div key={idx} className="py-1">{dayName}</div>
        ))}
      </div>

      {/* Days */}
      <div className="grid grid-cols-7 gap-y-1 mt-1">
        {emptyDays.map((_, i) => (
          <div key={`empty-${i}`} className="h-12" />
        ))}

        {calendar?.days.map((day) => {
          const parts = day.date.split('-');
          const dayYear = parseInt(parts[0] || '0', 10);
          const dayMonth = parseInt(parts[1] || '0', 10);
          const dayNum = parseInt(parts[2] || '0', 10);

          const isToday = dayNum === todayDate && dayMonth === todayMonth && dayYear === todayYear;
          const isPast =
            dayYear < todayYear ||
            (dayYear === todayYear && dayMonth < todayMonth) ||
            (dayYear === todayYear && dayMonth === todayMonth && dayNum < todayDate);
          const isMissed = !day.studied && isPast && (!startYMD || day.date >= startYMD);
          const long = day.studied && day.study_time_minutes >= 30;

          const title = day.studied
            ? `${day.date} · ${t.calendar.minuteBadge(day.study_time_minutes || 0)}`
            : day.date;

          return (
            <div key={day.date} className="h-12 flex flex-col items-center justify-start gap-0.5" title={title}>
              <span
                className={`w-8 h-8 rounded-full flex items-center justify-center text-[13px] tabular-nums ${
                  long
                    ? 'bg-indigo-700 text-white font-semibold dark:bg-indigo-400 dark:text-[#12110E]'
                    : day.studied
                    ? 'bg-indigo-100 text-indigo-900 font-semibold dark:bg-indigo-950 dark:text-indigo-200'
                    : isToday
                    ? 'text-ink dark:text-[#F1ECE2] font-semibold'
                    : isMissed
                    ? 'text-muted/80 dark:text-[#847C6E]'
                    : 'text-ink/70 dark:text-[#F1ECE2]/70'
                } ${isToday ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-surface dark:ring-offset-[#1B1915]' : ''}`}
              >
                {dayNum}
              </span>
              {day.studied && day.study_time_minutes > 0 ? (
                <span className="text-[10px] leading-none font-medium text-indigo-700 dark:text-indigo-300 tabular-nums">
                  {t.calendar.minuteBadge(day.study_time_minutes)}
                </span>
              ) : isMissed ? (
                <span className="w-1 h-1 rounded-full bg-rose-300 dark:bg-rose-800 mt-1" aria-hidden="true" />
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
};
