import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { progressApi, deckApi } from '@/services/api';
import type { OverallStats, DeckProgress, MonthlyCalendar, JLPTCountdown, JLPTLevel, Kotoba } from '@/types';
import { StudyCalendar } from '@/components/StudyCalendar';
import { BookOpen, ChevronRight, Play, X, Volume2 } from 'lucide-react';
import { useTranslation } from '@/stores/languageStore';
import { useAuthStore } from '@/stores/authStore';
import { LeaderboardModal } from '@/components/LeaderboardModal';
import { KotobaDetailModal } from '@/components/KotobaDetailModal';
import { KanjiDetailView } from '@/components/KanjiDetailView';
import { localizeKotoba } from '@/locales/vocabularyTranslations';
import { calculateUserLevel } from '@/utils/levelHelper';
import { useCourseStore } from '@/stores/courseStore';
import { CourseProgressView } from '@/components/CourseProgressView';

const JlptProgressView: React.FC = () => {
  const navigate = useNavigate();
  const { t, language } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const storeLevel = useAuthStore((state) => state.currentLevel);
  const currentLevel = (storeLevel || user?.current_level || 'N2') as JLPTLevel;

  const [selectedLevel, setSelectedLevel] = useState<JLPTLevel>(currentLevel);
  const [stats, setStats] = useState<OverallStats | null>(null);
  const [deckProgress, setDeckProgress] = useState<DeckProgress[]>([]);
  const [countdown, setCountdown] = useState<JLPTCountdown | null>(null);
  const [calendar, setCalendar] = useState<MonthlyCalendar | null>(null);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);

  // Deck Kotobas Detail Modal State
  const [selectedDeckForDetail, setSelectedDeckForDetail] = useState<DeckProgress | null>(null);
  const [deckKotobas, setDeckKotobas] = useState<Kotoba[]>([]);
  const [loadingDeckKotobas, setLoadingDeckKotobas] = useState(false);
  const [activeKotobaForDetail, setActiveKotobaForDetail] = useState<Kotoba | null>(null);
  const [activeKanjiForDetail, setActiveKanjiForDetail] = useState<string | null>(null);

  const effectiveUserXp = stats?.total_xp ?? 0;
  const userLvl = calculateUserLevel(effectiveUserXp, language);
  const initialDate = new Date();
  const [year, setYear] = useState(initialDate.getFullYear());
  const [month, setMonth] = useState(initialDate.getMonth() + 1);
  const [loading, setLoading] = useState(true);

  // Sync selectedLevel if user changes currentLevel in settings/store
  useEffect(() => {
    setSelectedLevel(currentLevel);
  }, [currentLevel]);

  useEffect(() => {
    async function loadData() {
      try {
        try {
          await useAuthStore.getState().fetchUser();
        } catch {}
        const [statsRes, decksRes, countRes, calRes] = await Promise.all([
          progressApi.getOverallStats(),
          progressApi.getDeckProgress(),
          progressApi.getJLPTCountdown(),
          progressApi.getCalendar(year, month),
        ]);

        setStats(statsRes.data || null);
        setDeckProgress(decksRes.data || []);
        setCountdown(countRes.data);
        setCalendar(calRes?.data || null);
      } catch (err) {
        console.error('Error loading progress stats', err);
        setStats(null);
      } finally {
        setLoading(false);
      }
    }
    loadData();

    const handleProgressUpdate = () => void loadData();
    window.addEventListener('kanarau_progress_updated', handleProgressUpdate);
    return () => window.removeEventListener('kanarau_progress_updated', handleProgressUpdate);
  }, [year, month]);

  const handleOpenDeckDetail = async (dp: DeckProgress) => {
    setSelectedDeckForDetail(dp);
    setLoadingDeckKotobas(true);
    try {
      const res = await deckApi.getKotoba(dp.deck_id);
      setDeckKotobas(res.data || []);
    } catch (err) {
      console.error('Error loading deck kotobas in progress', err);
      setDeckKotobas([]);
    } finally {
      setLoadingDeckKotobas(false);
    }
  };

  const totalMinutes = stats?.total_study_time_minutes ?? 0;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;


  const filteredDecks = deckProgress.filter((dp) => dp.jlpt_level === selectedLevel);
  const levels: JLPTLevel[] = ['N5', 'N4', 'N3', 'N2', 'N1'];

  return (
    <div className="space-y-7 pb-24 max-w-md md:max-w-2xl mx-auto">
      <header className="pt-4">
        <p className="eyebrow">JLPT {currentLevel}</p>
        <h1 className="font-display text-[2rem] leading-tight font-medium text-ink dark:text-[#F1ECE2] mt-1">{t.progress.title}</h1>
      </header>

      {/* Ledger of key numbers — a ruled table, not four icon cards */}
      <dl className="grid grid-cols-2 border-t border-ink/80 dark:border-[#F1ECE2]/50">
        {[
          { label: t.progress.streak, value: `${stats?.current_streak ?? 0}`, unit: t.progress.days, note: t.progress.longestStreak(stats?.longest_streak ?? 0) },
          { label: t.progress.totalTime, value: t.progress.formatTotalTime(hours, mins), unit: '', note: t.progress.allSessions },
          { label: t.progress.masteredWords, value: `${stats?.total_cards_learned ?? 0}`, unit: t.progress.words, note: t.progress.accuracy(stats?.average_accuracy ?? 0) },
          ...(countdown ? [{ label: t.progress.jlptTarget, value: `${countdown.days_remaining}`, unit: t.progress.days, note: t.progress.level(countdown.level) }] : []),
        ].map((item, i) => (
          <div key={item.label} className={`py-4 border-b border-[#E4DBCC] dark:border-[#2D2A23] ${i % 2 === 0 ? 'pr-4 border-r' : 'pl-4'}`}>
            <dt className="text-xs font-medium text-muted dark:text-[#A8A091]">{item.label}</dt>
            <dd className="mt-1">
              <span className="font-display text-[1.75rem] leading-none font-medium text-ink dark:text-[#F1ECE2] tabular-nums">{item.value}</span>
              {item.unit && <span className="text-sm text-muted dark:text-[#A8A091] ml-1.5">{item.unit}</span>}
            </dd>
            <dd className="text-xs text-muted dark:text-[#847C6E] mt-1.5">{item.note}</dd>
          </div>
        ))}
      </dl>

      {/* XP level, opens the leaderboard */}
      <button type="button" onClick={() => setLeaderboardOpen(true)} className="w-full text-left group">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm text-ink dark:text-[#F1ECE2]">
            <span className="font-semibold">Lv. {userLvl.level}</span>
            <span className="text-muted dark:text-[#A8A091]"> · {userLvl.title}</span>
          </p>
          <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 flex items-center gap-0.5 shrink-0">
            {t.leaderboard?.title}
            <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
          </span>
        </div>
        <div className="mt-2 h-1.5 rounded-full bg-[#ECE4D6] dark:bg-[#26231D] overflow-hidden">
          <div className="h-full rounded-full bg-amber-400 transition-[width] duration-500" style={{ width: `${userLvl.progressPercent}%` }} />
        </div>
        <p className="text-xs text-muted dark:text-[#847C6E] mt-1.5 tabular-nums">
          {userLvl.totalXp} XP ·{' '}
          {language === 'my'
            ? `အဆင့် ${userLvl.level + 1} သို့ ${userLvl.progressPercent}%`
            : language === 'en'
            ? `${userLvl.progressPercent}% to level ${userLvl.level + 1}`
            : `${userLvl.progressPercent}% menuju level ${userLvl.level + 1}`}
        </p>
      </button>

      <section className="rounded-2xl border border-line bg-surface p-5 dark:bg-[#1B1915]">
        <div className="flex items-start gap-3">
          <BookOpen className="mt-1 h-5 w-5 shrink-0 text-indigo-700 dark:text-indigo-300" />
          <div>
            <p className="eyebrow">Verified learning activity</p>
            <h2 className="mt-1 font-display text-2xl">Practice without a false score prediction</h2>
            <p className="mt-2 text-sm leading-6 text-muted">Vocabulary SRS and completed exercise attempts contribute to these activity totals. Kanarau does not convert them into an official JLPT score, readiness estimate, or passing prediction.</p>
            <button type="button" onClick={() => navigate('/exercises')} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-semibold text-white dark:bg-amber-400 dark:text-ink">Open skill practice<ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      </section>


      {/* Monthly Calendar Section */}
      <div className="space-y-2 pt-1">
        <h2 className="text-xs font-bold text-[#1E1B18] tracking-wider uppercase font-mincho px-1">
          {t.progress.activityCalendar}
        </h2>
        <StudyCalendar
          calendar={calendar}
          currentYear={year}
          currentMonth={month}
          streak={stats?.current_streak ?? 0}
          countdownDays={countdown?.days_remaining}
          onPrevMonth={() => {
            if (month === 1) {
              setMonth(12);
              setYear((y) => y - 1);
            } else {
              setMonth((m) => m - 1);
            }
          }}
          onNextMonth={() => {
            if (month === 12) {
              setMonth(1);
              setYear((y) => y + 1);
            } else {
              setMonth((m) => m + 1);
            }
          }}
        />
      </div>

      {/* Spaced Repetition Mastery per Deck */}
      <div className="space-y-3 pt-1">
        <div className="flex items-center justify-between px-1">
          <div>
            <h2 className="text-xs font-bold text-[#1E1B18] tracking-wider uppercase font-mincho">
              {t.progress.deckMastery}
            </h2>
            <p className="text-xs text-[#78716C] mt-1">
              {t.progress.deckMasterySubtitle(selectedLevel)}
            </p>
          </div>

          {/* Level Filter Pills */}
          <div className="flex items-center bg-[#E4DBCC]/60 p-0.5 rounded-lg border border-[#E5DFD5] dark:bg-slate-800/60">
            {levels.map((lvl) => (
              <button
                key={lvl}
                onClick={() => setSelectedLevel(lvl)}
                className={`px-2 py-0.5 text-[12px] font-bold rounded-md transition-colors cursor-pointer ${
                  selectedLevel === lvl
                    ? 'bg-white text-indigo-700 shadow-2xs dark:bg-[#1B1915] dark:text-indigo-300'
                    : 'text-[#78716C] hover:text-[#1E1B18]'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          {filteredDecks.length === 0 ? (
            <div className="card-washi rounded-xl p-6 text-center text-xs text-[#78716C] border border-[#E4DBCC]">
              {(t.progress as any).noDecks ? (t.progress as any).noDecks(selectedLevel) : `Belum ada dek untuk tingkat ${selectedLevel}.`}
            </div>
          ) : (
            filteredDecks.map((dp) => {
              const total = dp.total_kotoba || 0;
              const mastered = dp.mastered || 0;
              const reviewing = dp.reviewing || 0;
              const learning = dp.learned || 0;
              const masteredPct = total > 0 ? (mastered / total) * 100 : 0;
              const reviewingPct = total > 0 ? (reviewing / total) * 100 : 0;
              const learningPct = total > 0 ? (learning / total) * 100 : 0;

              return (
                <div
                  key={dp.deck_id}
                  onClick={() => handleOpenDeckDetail(dp)}
                  className="card-washi card-washi-hover rounded-xl p-3.5 border border-[#E4DBCC] hover:border-indigo-300 dark:hover:border-indigo-600 transition-all cursor-pointer space-y-2.5 group"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <span className="font-bold text-xs text-[#1E1B18] group-hover:text-indigo-600 transition-colors">{dp.deck_name}</span>
                      <span className="text-[12px] text-[#78716C]">
                        {t.progress.totalWordsTag(total)}
                      </span>
                    </div>
                    <div className="flex items-center space-x-1.5">
                      <span className="text-xs font-bold text-indigo-700 font-mono">
                        {(dp.progress_percent ?? 0).toFixed(0)}%
                      </span>
                      <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-indigo-600 group-hover:translate-x-0.5 transition-all" />
                    </div>
                  </div>

                  {/* Multi-segment SRS Progress Bar */}
                  <div className="w-full bg-[#E4DBCC] h-1.5 rounded-full overflow-hidden flex dark:bg-slate-800/60">
                    <div
                      className="bg-emerald-500 h-full transition-all"
                      style={{ width: `${masteredPct}%` }}
                      title={`${mastered} ${t.progress.masteredTag}`}
                    />
                    <div
                      className="bg-amber-500 h-full transition-all"
                      style={{ width: `${reviewingPct}%` }}
                      title={`${reviewing} ${t.progress.reviewingTag}`}
                    />
                    <div
                      className="bg-indigo-500 h-full transition-all"
                      style={{ width: `${learningPct}%` }}
                      title={`${learning} ${t.progress.learningTag}`}
                    />
                  </div>

                  {/* SRS Breakdown Badges */}
                  <div className="flex items-center space-x-2 text-[12px]">
                    <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-100 font-medium dark:bg-emerald-950/40 dark:border-emerald-800/50 dark:text-emerald-300">
                      {mastered} {t.progress.masteredTag}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-100 font-medium dark:bg-amber-950/40 dark:border-amber-800/50 dark:text-amber-300">
                      {reviewing} {t.progress.reviewingTag}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100 font-medium dark:bg-indigo-950/40 dark:border-indigo-800/50 dark:text-indigo-300">
                      {learning} {t.progress.learningTag}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Deck Words Detail Modal */}
      {selectedDeckForDetail && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedDeckForDetail(null);
          }}
          className="fixed inset-0 z-50 overflow-hidden flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-xs animate-fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#F5F0E7] dark:bg-[#171511] rounded-t-3xl sm:rounded-2xl max-w-md w-full max-h-[85vh] flex flex-col overflow-hidden border border-[#E4DBCC] dark:border-[#2D2A23] shadow-2xl animate-slide-up"
          >
            {/* Header */}
            <div className="p-4 border-b border-[#E4DBCC] dark:border-[#2D2A23] flex items-center justify-between bg-white dark:bg-[#1B1915]">
              <div>
                <h3 className="font-bold text-base font-mincho text-[#1E1B18] dark:text-white">
                  {t.progress.deckWordsDetailTitle
                    ? t.progress.deckWordsDetailTitle(selectedDeckForDetail.deck_name)
                    : `Rincian Kosakata - ${selectedDeckForDetail.deck_name}`}
                </h3>
                <p className="text-xs text-[#78716C] dark:text-slate-400 mt-1">
                  {t.progress.deckWordsDetailSub
                    ? t.progress.deckWordsDetailSub(deckKotobas.length, Math.round(selectedDeckForDetail.progress_percent || 0))
                    : `${deckKotobas.length} Kosakata · ${Math.round(selectedDeckForDetail.progress_percent || 0)}% Selesai`}
                </p>
              </div>

              <div className="flex items-center space-x-2">
                <button
                  onClick={() => {
                    navigate(`/study-session/${selectedDeckForDetail.deck_id}`);
                  }}
                  className="px-3 py-1.5 bg-[#1E1B18] dark:bg-indigo-600 hover:bg-black dark:hover:bg-indigo-700 text-white text-xs font-bold rounded-xl flex items-center space-x-1.5 shadow-sm cursor-pointer active:scale-95 transition-all"
                >
                  <Play className="w-3.5 h-3.5 fill-white" />
                  <span>{t.progress.studyThisDeck || 'Pelajari Deck Ini'}</span>
                </button>
                <button
                  onClick={() => setSelectedDeckForDetail(null)}
                  className="w-8 h-8 rounded-full bg-[#E4DBCC]/70 dark:bg-[#26231D] hover:bg-[#E2DDD5] dark:hover:bg-[#34302A] text-[#57534E] dark:text-slate-300 flex items-center justify-center text-xs font-bold cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Instruction Tip */}
            <div className="px-4 py-2 bg-indigo-50/70 dark:bg-indigo-950/40 border-b border-indigo-100 dark:border-indigo-900/60 text-xs text-indigo-700 dark:text-indigo-300 flex items-center justify-between">
              <span>{t.progress.clickForDetail || 'Klik kosakata untuk melihat detail lengkap & konjugasi'}</span>
            </div>

            {/* Word List */}
            <div className="p-4 overflow-y-auto space-y-2 flex-1">
              {loadingDeckKotobas ? (
                <div className="text-center py-12 text-xs text-[#78716C] dark:text-slate-400">
                  {t.belajar.previewModal.loading}
                </div>
              ) : deckKotobas.length === 0 ? (
                <div className="text-center py-12 text-xs text-[#78716C] dark:text-slate-400">
                  {t.belajar.previewModal.empty}
                </div>
              ) : (
                deckKotobas.map((rawK) => {
                  const k = localizeKotoba(rawK, language);
                  return (
                    <div
                      key={k.id}
                      onClick={() => setActiveKotobaForDetail(k)}
                      className="card-washi rounded-xl p-3 border border-[#E4DBCC] dark:border-[#2D2A23] hover:border-indigo-300 dark:hover:border-indigo-600 cursor-pointer flex items-center justify-between transition-all group active:scale-[0.99]"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="flex items-baseline space-x-2">
                          <span className="font-bold font-jp text-base text-[#1E1B18] dark:text-white group-hover:text-indigo-600 transition-colors">
                            {k.kanji || k.hiragana}
                          </span>
                          {k.kanji && (
                            <span className="text-xs font-jp text-indigo-600 dark:text-indigo-400 font-semibold">
                              {k.hiragana}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#57534E] dark:text-slate-300 line-clamp-1 mt-1">{k.meaning}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#A8A29E] group-hover:text-indigo-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Kotoba Detail & Kanji Breakdown Modals */}
      <KotobaDetailModal
        kotoba={activeKotobaForDetail}
        onClose={() => setActiveKotobaForDetail(null)}
        onViewKanji={(char) => {
          setActiveKotobaForDetail(null);
          setActiveKanjiForDetail(char);
        }}
      />

      {activeKanjiForDetail && (
        <KanjiDetailView
          character={activeKanjiForDetail}
          onClose={() => setActiveKanjiForDetail(null)}
        />
      )}

      {/* Leaderboard Modal */}
      <LeaderboardModal
        isOpen={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
      />
    </div>
  );
};

/** Japanese uses the JLPT view; other courses get a level-based course view. */
export const ProgressPage: React.FC = () => {
  const activeTrack = useCourseStore((state) => state.activeTrack);
  return activeTrack && activeTrack !== 'JA' ? <CourseProgressView /> : <JlptProgressView />;
};
