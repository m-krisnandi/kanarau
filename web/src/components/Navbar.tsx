import React, { useState, useEffect } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useReviewStore } from '@/stores/reviewStore';
import { Menu, Flame, ChevronDown, Check, ArrowLeftRight } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { useTranslation } from '@/stores/languageStore';
import type { Language } from '@/locales/translations';
import type { JLPTLevel } from '@/types';
import { SettingsDrawer } from './SettingsDrawer';
import { CourseSwitcherModal } from './CourseSwitcherModal';
import { CourseGlyph } from './CourseGlyph';
import { useCourseStore } from '@/stores/courseStore';
import { progressApi } from '@/services/api';
import { getUserKey, computeTrackLocalStreak } from '@/utils/userProgressHelper';
import { formatCourseLevel } from '@/utils/courseLevel';

const JLPT_LEVEL_OPTIONS: { level: JLPTLevel; label: Record<Language, string> }[] = [
  { level: 'N5', label: { id: 'Pemula', en: 'Beginner', my: 'အခြေခံ' } },
  { level: 'N4', label: { id: 'Dasar', en: 'Elementary', my: 'အလယ်အလတ်အကြို' } },
  { level: 'N3', label: { id: 'Menengah', en: 'Intermediate', my: 'အလယ်အလတ်' } },
  { level: 'N2', label: { id: 'Menengah atas', en: 'Upper-intermediate', my: 'အလယ်အလတ်အဆင့်မြင့်' } },
  { level: 'N1', label: { id: 'Mahir', en: 'Advanced', my: 'အဆင့်မြင့်ဆုံး' } },
];

const SWITCH_COURSE_LABEL: Record<Language, string> = {
  id: 'Ganti kursus atau bahasa',
  en: 'Switch course or language',
  my: 'သင်တန်း သို့မဟုတ် ဘာသာစကား ပြောင်းရန်',
};

const STREAK_TITLE: Record<Language, (n: number) => string> = {
  id: (n) => `${n} hari beruntun`,
  en: (n) => `${n}-day streak`,
  my: (n) => `${n} ရက် ဆက်တိုက်`,
};

export const Navbar: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const pendingCount = useReviewStore((state) => state.pendingCount);
  const user = useAuthStore((state) => state.user);
  const currentLevel = (useAuthStore((state) => state.currentLevel) || user?.current_level || 'N2') as JLPTLevel;
  const setLevel = useAuthStore((state) => state.setLevel);
  const { language, t } = useTranslation();
  const { activeTrack, activeLevel, setModalOpen } = useCourseStore();
  const levelLabel = activeTrack === 'JA' ? `JLPT ${currentLevel}` : formatCourseLevel(activeTrack, activeLevel, language);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [levelMenuOpen, setLevelMenuOpen] = useState(false);
  const [levelToast, setLevelToast] = useState<string | null>(null);
  const userKey = getUserKey(user);
  const [streak, setStreak] = useState<number>(() => computeTrackLocalStreak(userKey, activeTrack, user?.streak));

  useEffect(() => {
    async function loadRealStreak() {
      try {
        const res = await progressApi.getOverallStats(activeTrack);
        setStreak(computeTrackLocalStreak(userKey, activeTrack, res?.data?.current_streak));
      } catch {
        setStreak(computeTrackLocalStreak(userKey, activeTrack));
      }
    }
    loadRealStreak();

    const handleProgressUpdate = () => void loadRealStreak();
    window.addEventListener('kanarau_progress_updated', handleProgressUpdate);
    return () => window.removeEventListener('kanarau_progress_updated', handleProgressUpdate);
  }, [user, userKey, activeTrack]);

  const handleSelectLevel = (lvl: JLPTLevel) => {
    setLevel(lvl);
    useCourseStore.setState({ activeLevel: lvl });
    setLevelToast(t.common.levelToast(lvl));
    setLevelMenuOpen(false);
    setTimeout(() => setLevelToast(null), 2500);
  };

  const openCourseControl = () => {
    if (activeTrack === 'JA') {
      setLevelMenuOpen((open) => !open);
    } else {
      setModalOpen(true);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-30 glass-nav border-b border-[#E4DBCC] dark:border-[#2D2A23] pt-[env(safe-area-inset-top,0px)]">
        <div className="max-w-md md:max-w-2xl lg:max-w-5xl mx-auto px-3 sm:px-4 lg:px-8 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/')}
              title={t.common.homeTooltip}
              className="font-display text-[1.375rem] font-semibold tracking-tight text-ink dark:text-[#F1ECE2] leading-none shrink-0"
            >
              kanarau<span className="text-amber-500">.</span>
            </button>

            <div className="relative min-w-0">
              <button
                type="button"
                onClick={openCourseControl}
                aria-expanded={levelMenuOpen}
                className={`flex items-center gap-1.5 h-8 pl-1 pr-2 rounded-lg border text-xs font-semibold transition-colors min-w-0 ${
                  levelMenuOpen
                    ? 'border-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 dark:border-indigo-800'
                    : 'border-[#E4DBCC] dark:border-[#2D2A23] hover:border-[#CFC3AF] dark:hover:border-[#4A443A]'
                } text-ink dark:text-[#F1ECE2]`}
              >
                <CourseGlyph track={activeTrack} />
                <span className="truncate">{levelLabel}</span>
                <ChevronDown className={`w-3.5 h-3.5 text-muted shrink-0 transition-transform ${levelMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {activeTrack === 'JA' && levelMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setLevelMenuOpen(false)} />
                  <div className="absolute left-0 mt-2 w-60 py-1 bg-surface dark:bg-[#1B1915] rounded-xl shadow-[0_12px_32px_-12px_rgba(31,28,23,0.35)] border border-[#E4DBCC] dark:border-[#2D2A23] z-50 animate-fade-in">
                    <p className="eyebrow px-3 pt-2 pb-1">{t.settings.selectLevelPrompt}</p>
                    {JLPT_LEVEL_OPTIONS.map((item) => {
                      const isSelected = currentLevel === item.level;
                      return (
                        <button
                          key={item.level}
                          type="button"
                          onClick={() => handleSelectLevel(item.level)}
                          className={`w-full px-3 py-2 flex items-center gap-3 text-left text-sm transition-colors ${
                            isSelected ? 'text-indigo-700 dark:text-indigo-300 font-semibold' : 'text-ink dark:text-[#F1ECE2] hover:bg-[#F5F0E7] dark:hover:bg-[#26231D]'
                          }`}
                        >
                          <span className="font-display font-semibold w-7">{item.level}</span>
                          <span className="flex-1 text-[13px]">{item.label[language] || item.label.id}</span>
                          {isSelected && <Check className="w-4 h-4 shrink-0" />}
                        </button>
                      );
                    })}
                    <div className="border-t border-[#E4DBCC] dark:border-[#2D2A23] mt-1 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setLevelMenuOpen(false);
                          setModalOpen(true);
                        }}
                        className="w-full px-3 py-2 text-left text-[13px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-[#F5F0E7] dark:hover:bg-[#26231D] flex items-center gap-2"
                      >
                        <ArrowLeftRight className="w-4 h-4" />
                        <span>{SWITCH_COURSE_LABEL[language]}</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Desktop: primary navigation lives in the header instead of a bottom tab bar */}
          <nav className="hidden lg:flex items-center gap-1 mx-auto" aria-label="Main">
            {[
              { to: '/', label: t.nav.belajar, active: location.pathname === '/' || location.pathname.startsWith('/belajar') },
              { to: '/review', label: t.nav.review, active: location.pathname.startsWith('/review'), badge: pendingCount },
              { to: '/jisho', label: t.nav.jisho, active: location.pathname.startsWith('/jisho') },
              { to: '/progress', label: t.nav.statistik, active: location.pathname.startsWith('/progress') },
            ].map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                aria-current={item.active ? 'page' : undefined}
                className={`relative px-3 h-14 flex items-center gap-1.5 text-sm transition-colors ${
                  item.active ? 'text-ink dark:text-[#F1ECE2] font-semibold' : 'text-muted dark:text-[#A8A091] hover:text-ink dark:hover:text-[#F1ECE2] font-medium'
                }`}
              >
                {item.label}
                {item.badge ? (
                  <span className="bg-rose-600 text-white text-[12px] font-bold px-1.5 rounded-full tabular-nums">{item.badge}</span>
                ) : null}
                <span className={`absolute bottom-0 left-3 right-3 h-[3px] rounded-t-full bg-amber-400 ${item.active ? 'opacity-100' : 'opacity-0'}`} />
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-1 shrink-0">
            <span
              title={STREAK_TITLE[language](streak)}
              className={`flex items-center gap-1 px-2 h-8 text-sm font-semibold tabular-nums ${
                streak > 0 ? 'text-ink dark:text-[#F1ECE2]' : 'text-muted dark:text-[#847C6E]'
              }`}
            >
              <Flame className={`w-4 h-4 ${streak > 0 ? 'text-amber-500 fill-amber-400' : ''}`} />
              {streak}
            </span>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              title={t.common.menuSettings}
              aria-label={t.common.menuSettings}
              className="w-9 h-9 rounded-lg flex items-center justify-center text-ink dark:text-[#F1ECE2] hover:bg-[#ECE4D6] dark:hover:bg-[#26231D] transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>

        {levelToast && (
          <div className="bg-ink text-[#FFFDF9] dark:bg-[#F1ECE2] dark:text-[#12110E] text-xs font-semibold py-1.5 px-4 text-center animate-slide-down">
            {levelToast}
          </div>
        )}
      </header>

      <SettingsDrawer isOpen={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <CourseSwitcherModal />
    </>
  );
};
