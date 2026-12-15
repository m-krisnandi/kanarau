import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Flame, Clock, BookOpen, Trophy, ChevronRight } from 'lucide-react';
import { progressApi, courseApi } from '@/services/api';
import type { OverallStats, MonthlyCalendar } from '@/types';
import { StudyCalendar } from '@/components/StudyCalendar';
import { useTranslation } from '@/stores/languageStore';
import { useAuthStore } from '@/stores/authStore';
import { useCourseStore } from '@/stores/courseStore';
import {
  getUserKey,
  mergeTrackDeckProgress,
  mergeTrackOverallStats,
  mergeTrackCalendarDays,
} from '@/utils/userProgressHelper';
import { formatCourseLevel } from '@/utils/courseLevel';

const TRACK_NAMES: Record<string, Record<string, string>> = {
  ID: { id: 'Bahasa Indonesia', en: 'Indonesian', my: 'အင်ဒိုနီးရှားဘာသာ' },
  MY: { id: 'Bahasa Myanmar', en: 'Burmese', my: 'မြန်မာဘာသာ' },
  EN: { id: 'Bahasa Inggris', en: 'English', my: 'အင်္ဂလိပ်ဘာသာ' },
};

const COPY = {
  id: {
    title: 'Progres Belajar',
    streak: 'Hari beruntun',
    time: 'Waktu belajar',
    cards: 'Kartu dipelajari',
    completion: 'Level selesai',
    decks: 'Materi di level ini',
    empty: 'Belum ada materi untuk level ini.',
    items: (n: number) => `${n} kata/frasa`,
  },
  en: {
    title: 'Learning Progress',
    streak: 'Day streak',
    time: 'Study time',
    cards: 'Cards learned',
    completion: 'Level complete',
    decks: 'Decks in this level',
    empty: 'No material for this level yet.',
    items: (n: number) => `${n} words/phrases`,
  },
  my: {
    title: 'သင်ယူမှု တိုးတက်မှု',
    streak: 'ဆက်တိုက်ရက်',
    time: 'လေ့လာချိန်',
    cards: 'လေ့လာပြီး ကတ်',
    completion: 'အဆင့် ပြီးစီးမှု',
    decks: 'ဤအဆင့်ရှိ သင်ခန်းစာများ',
    empty: 'ဤအဆင့်အတွက် သင်ခန်းစာ မရှိသေးပါ။',
    items: (n: number) => `စကားလုံး/စကားစု ${n} ခု`,
  },
} as const;

/** Progress page for non-Japanese courses (Indonesian, Burmese, ...). No JLPT content. */
export const CourseProgressView: React.FC = () => {
  const navigate = useNavigate();
  const { language } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const { activeTrack, activeLevel } = useCourseStore();

  const userKey = getUserKey(user);
  const copy = COPY[(language as keyof typeof COPY) in COPY ? (language as keyof typeof COPY) : 'en'];
  const trackName = TRACK_NAMES[activeTrack]?.[language] ?? activeTrack;

  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [stats, setStats] = useState<OverallStats | null>(null);
  const [calendar, setCalendar] = useState<MonthlyCalendar | null>(null);
  const [decks, setDecks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      const [statsRes, calRes, decksRes] = await Promise.allSettled([
        progressApi.getOverallStats(activeTrack),
        progressApi.getCalendar(year, month, activeTrack),
        courseApi.getDecks(activeTrack, activeLevel, language),
      ]);

      const rawStats = statsRes.status === 'fulfilled' ? statsRes.value?.data ?? null : null;
      setStats(mergeTrackOverallStats(rawStats, userKey, activeTrack));

      const calData = calRes.status === 'fulfilled' ? calRes.value?.data : null;
      setCalendar(
        calData
          ? { ...calData, days: mergeTrackCalendarDays(calData.days || [], userKey, activeTrack) }
          : null
      );

      const rawDecks = (decksRes.status === 'fulfilled' ? decksRes.value?.data || [] : []).map((cd: any) => ({
        id: cd.id,
        deck_id: cd.id,
        deck_name: cd.title || cd.title_target,
        day_number: cd.day_number,
        jlpt_level: activeLevel,
        total_kotoba: cd.item_count,
        progress_percent: cd.progress_percent || 0,
      }));
      setDecks(mergeTrackDeckProgress(rawDecks, userKey, activeTrack));
      setLoading(false);
    }
    void loadData();

    const handleProgressUpdate = () => void loadData();
    window.addEventListener('kanarau_progress_updated', handleProgressUpdate);
    return () => window.removeEventListener('kanarau_progress_updated', handleProgressUpdate);
  }, [year, month, userKey, activeTrack, activeLevel, language]);

  const totalMinutes = stats?.total_study_time_minutes ?? 0;
  const totalItems = decks.reduce((sum, d) => sum + (d.total_kotoba || 0), 0);
  const weightedDone = decks.reduce(
    (sum, d) => sum + ((d.total_kotoba || 0) * Math.min(100, d.progress_percent || 0)) / 100,
    0
  );
  const completion = totalItems > 0 ? Math.round((weightedDone / totalItems) * 100) : 0;

  const badges = [
    { icon: <Flame className="w-5 h-5 text-amber-500" />, label: copy.streak, value: String(stats?.current_streak ?? 0) },
    { icon: <Clock className="w-5 h-5 text-indigo-500" />, label: copy.time, value: `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m` },
    { icon: <BookOpen className="w-5 h-5 text-emerald-600" />, label: copy.cards, value: String(stats?.total_cards_learned ?? 0) },
    { icon: <Trophy className="w-5 h-5 text-rose-500" />, label: copy.completion, value: `${completion}%` },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#1E1B18] dark:text-slate-100">{copy.title}</h1>
        <p className="text-sm text-[#78716C] dark:text-slate-400 mt-1">
          {trackName} · {formatCourseLevel(activeTrack, activeLevel, language)}
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {badges.map((b) => (
          <div
            key={b.label}
            className="card-washi rounded-2xl p-4 border border-[#EFEAE2] dark:border-[#232F46] dark:bg-[#151D2E] flex items-center gap-3"
          >
            {b.icon}
            <div className="min-w-0">
              <div className="text-lg font-bold text-[#1E1B18] dark:text-slate-100">{b.value}</div>
              <div className="text-xs text-[#78716C] dark:text-slate-400 truncate">{b.label}</div>
            </div>
          </div>
        ))}
      </div>

      <StudyCalendar
        calendar={calendar}
        currentYear={year}
        currentMonth={month}
        streak={stats?.current_streak ?? 0}
        onPrevMonth={() => {
          if (month === 1) {
            setMonth(12);
            setYear((y) => y - 1);
          } else setMonth((m) => m - 1);
        }}
        onNextMonth={() => {
          if (month === 12) {
            setMonth(1);
            setYear((y) => y + 1);
          } else setMonth((m) => m + 1);
        }}
      />

      <div className="card-washi rounded-2xl border border-[#EFEAE2] dark:border-[#232F46] dark:bg-[#151D2E] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#EFEAE2] dark:border-[#232F46] font-semibold text-[#1E1B18] dark:text-slate-100">
          {copy.decks}
        </div>
        {!loading && decks.length === 0 ? (
          <p className="px-5 py-6 text-sm text-[#78716C] dark:text-slate-400">{copy.empty}</p>
        ) : (
          <ul className="divide-y divide-[#EFEAE2] dark:divide-[#232F46]">
            {decks.map((d) => {
              const pct = Math.min(100, Math.round(d.progress_percent || 0));
              return (
                <li key={d.id}>
                  <button
                    type="button"
                    onClick={() => navigate(`/study-session/${d.id}`)}
                    className="w-full text-left px-5 py-3 flex items-center gap-4 hover:bg-[#FAF8F5] dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-[#1E1B18] dark:text-slate-100 truncate">{d.deck_name}</div>
                      <div className="text-xs text-[#78716C] dark:text-slate-400">{copy.items(d.total_kotoba || 0)}</div>
                      <div className="mt-2 h-1.5 rounded-full bg-[#EFEAE2] dark:bg-slate-700 overflow-hidden">
                        <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-[#57534E] dark:text-slate-300 w-10 text-right">{pct}%</span>
                    <ChevronRight className="w-4 h-4 text-[#A8A29E]" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};
