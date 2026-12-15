import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { useTranslation } from '@/stores/languageStore';
import { localizeKotoba } from '@/locales/vocabularyTranslations';
import { deckApi, progressApi, courseApi } from '@/services/api';
import { useCourseStore } from '@/stores/courseStore';
import type { Deck, Kotoba, JLPTLevel } from '@/types';
import { KotobaDetailModal } from '@/components/KotobaDetailModal';
import { CourseCardDetailModal, type CourseCardDetailItem } from '@/components/CourseCardDetailModal';
import { KanjiDetailView } from '@/components/KanjiDetailView';
import { BunpoPracticeView } from '@/components/bunpo/BunpoPracticeView';
import { DokkaiPracticeView } from '@/components/dokkai/DokkaiPracticeView';
import { ChoukaiPracticeView } from '@/components/choukai/ChoukaiPracticeView';
import { TanyaAiModal } from '@/components/TanyaAiModal';
import { getUserKey, mergeTrackDeckProgress } from '@/utils/userProgressHelper';
import { ChevronDown, ChevronRight, Lock, Play, List, ArrowUpDown, AlertCircle, Check } from 'lucide-react';
import { formatCourseLevel } from '@/utils/courseLevel';

export const BelajarPage: React.FC = () => {
  const navigate = useNavigate();
  const { t, language } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const storeLevel = useAuthStore((state) => state.currentLevel);
  const currentLevel = (storeLevel || user?.current_level || 'N2') as JLPTLevel;
  const { activeTrack, activeLevel, targetLanguage } = useCourseStore();
  const levelLabel = formatCourseLevel(activeTrack, activeLevel, language);

  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = searchParams.get('tab') as 'goi' | 'bunpo' | 'dokkai' | 'choukai' | null;
  const [activeTab, setActiveTab] = useState<'goi' | 'bunpo' | 'dokkai' | 'choukai'>(urlTab || 'goi');

  const handleTabChange = (tab: 'goi' | 'bunpo' | 'dokkai' | 'choukai') => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  useEffect(() => {
    if (urlTab && ['goi', 'bunpo', 'dokkai', 'choukai'].includes(urlTab)) {
      setActiveTab(urlTab);
    }
  }, [urlTab]);

  const [decks, setDecks] = useState<Deck[]>([]);
  const [loading, setLoading] = useState(true);
  const [openWeeks, setOpenWeeks] = useState<Record<number, boolean>>({});

  const toggleWeek = (weekNum: number) => {
    setOpenWeeks((prev) => ({ ...prev, [weekNum]: !prev[weekNum] }));
  };
  const [sortAsc, setSortAsc] = useState(true);
  const [lockedAlert, setLockedAlert] = useState<string | null>(null);

  // For viewing words in a deck
  const [activeDeckModal, setActiveDeckModal] = useState<Deck | null>(null);
  const [deckKotobas, setDeckKotobas] = useState<Kotoba[]>([]);
  const [loadingCards, setLoadingCards] = useState(false);
  const [activeKotoba, setActiveKotoba] = useState<Kotoba | null>(null);
  const [activeCourseItem, setActiveCourseItem] = useState<CourseCardDetailItem | null>(null);
  const [activeKanjiChar, setActiveKanjiChar] = useState<string | null>(null);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiDisplayText, setAiDisplayText] = useState('');

  const [currentTodayDay, setCurrentTodayDay] = useState<number>(1);
  const [maxUnlockedDay, setMaxUnlockedDay] = useState<number>(1);

  useEffect(() => {
    async function loadCurriculum() {
      setLoading(true);
      try {
        if (activeTrack !== 'JA') {
          const res = await courseApi.getDecks(activeTrack, activeLevel, language);
          if (res?.data && res.data.length > 0) {
            const userKey = getUserKey(user);
            const courseDecks: Deck[] = res.data.map((cd) => ({
              id: cd.id,
              name: cd.title || cd.title_target,
              jlpt_level: activeLevel as any,
              day_number: cd.day_number,
              kotoba_count: cd.item_count,
              total_cards: cd.item_count,
              progress_percent: cd.progress_percent || 0,
            }));
            const mergedDecks = mergeTrackDeckProgress(courseDecks, userKey, activeTrack);
            setDecks(mergedDecks);
            setMaxUnlockedDay(999);
            const weeksMap: Record<number, boolean> = { 1: true };
            courseDecks.forEach((d) => {
              const w = Math.ceil(d.day_number / 7);
              weeksMap[w] = true;
            });
            setOpenWeeks(weeksMap);
          } else {
            setDecks([]);
          }
          setLoading(false);
          return;
        }

        const [decksRes, progressRes, countdownRes] = await Promise.allSettled([
          deckApi.list(currentLevel),
          progressApi.getDeckProgress(),
          progressApi.getJLPTCountdown(),
        ]);

        const progressMap = new Map<string, number>();
        if (progressRes.status === 'fulfilled' && progressRes.value?.data && Array.isArray(progressRes.value.data)) {
          progressRes.value.data.forEach((dp) => {
            progressMap.set(String(dp.deck_id), dp.progress_percent ?? 0);
          });
        }

        const rawDecks: Deck[] = (decksRes.status === 'fulfilled' && decksRes.value?.data) ? decksRes.value.data : [];
        const userKey = getUserKey(user);
        let localSaved: Record<string, any> = {};
        try {
          const direct = localStorage.getItem(`kanarau_local_progress_${userKey}`);
          if (direct && direct !== '{}') {
            localSaved = JSON.parse(direct);
          } else {
            for (let i = 0; i < localStorage.length; i++) {
              const k = localStorage.key(i);
              if (k && k.startsWith('kanarau_local_progress')) {
                const val = localStorage.getItem(k);
                if (val && val !== '{}') {
                  localSaved = JSON.parse(val);
                  break;
                }
              }
            }
          }
        } catch {}

        const enriched = rawDecks.map((d) => {
          let prog = progressMap.has(String(d.id))
            ? progressMap.get(String(d.id))!
            : (d.progress_percent ?? 0);
          const local = localSaved[d.id];
          if (local && local.percent > prog) {
            prog = local.percent;
          }
          return {
            ...d,
            progress_percent: prog,
          };
        });

        setDecks(enriched);

        // Only unlock sequential days:
        // Day 1 is always unlocked.
        // Day N is unlocked ONLY if Day N-1 is completed (100%).
        const highestCompleted = enriched
          .filter((d) => (d.progress_percent || 0) >= 100)
          .reduce((max, d) => Math.max(max, d.day_number), 0);

        const unlockedDayLimit = Math.max(1, highestCompleted + 1);
        setMaxUnlockedDay(unlockedDayLimit);

        // Find active day: the first incomplete day
        const sorted = [...enriched].sort((a, b) => a.day_number - b.day_number);
        const firstIncomplete = sorted.find((d) => (d.progress_percent || 0) < 100);
        const activeDay = firstIncomplete ? firstIncomplete.day_number : (highestCompleted || 1);
        setCurrentTodayDay(activeDay);

        const activeWeek = Math.max(1, Math.ceil(activeDay / 7));
        setOpenWeeks({ [activeWeek]: true });
      } catch (err) {
        console.error('Error loading decks', err);
      } finally {
        setLoading(false);
      }
    }

    loadCurriculum();

    const handleProgressUpdate = () => void loadCurriculum();
    window.addEventListener('kanarau_progress_updated', handleProgressUpdate);
    return () => window.removeEventListener('kanarau_progress_updated', handleProgressUpdate);
  }, [currentLevel, activeTrack, activeLevel, language, user]);

  const handleOpenDeck = (deck: Deck) => {
    if (activeTrack === 'JA' && deck.day_number > maxUnlockedDay && deck.day_number < 90) {
      setLockedAlert(
        t.belajar.lockedDeckJump(deck.name, maxUnlockedDay, currentLevel)
      );
      return;
    }
    navigate(`/study-session/${deck.id}?track=${activeTrack}`);
  };

  const handlePreviewDeck = async (e: React.MouseEvent, deck: Deck) => {
    e.stopPropagation();
    if (activeTrack === 'JA' && deck.day_number > maxUnlockedDay && deck.day_number < 90) {
      setLockedAlert(
        t.belajar.lockedDeckPreview(deck.name, maxUnlockedDay, currentLevel)
      );
      return;
    }

    setActiveDeckModal(deck);
    setLoadingCards(true);
    try {
      if (activeTrack === 'JA') {
        const res = await deckApi.getKotoba(deck.id);
        setDeckKotobas(res.data);
      } else {
        const res = await courseApi.getCards(activeTrack, String(deck.id), language);
        if (res?.data) {
          const mapped: Kotoba[] = res.data.map((c) => ({
            id: c.id,
            kanji: c.target_text,
            hiragana: c.reading || '',
            meaning: c.meaning,
            meaning_id: c.meaning,
            meaning_my: c.meaning,
            meaning_en: c.meaning,
            jlpt_level: activeLevel as any,
            part_of_speech: c.item_type || 'vocab',
            notes: c.notes,
            example_sentence: c.example_sentence,
            example_sentence_meaning: c.example_meaning,
            isCourseItem: true,
            track_code: activeTrack,
            target_text: c.target_text,
            romanization: c.reading || '',
            item_type: c.item_type,
          } as any));
          setDeckKotobas(mapped);
        }
      }
    } catch (err) {
      console.error('Error loading deck cards', err);
    } finally {
      setLoadingCards(false);
    }
  };

  // Group decks dynamically into weeks of 7 days each
  const standardDecks = activeTrack === 'JA'
    ? decks.filter((d) => d.day_number < 90 && d.jlpt_level === currentLevel)
    : decks;
  const foundationDecks = activeTrack === 'JA'
    ? decks.filter((d) => d.day_number >= 90 && d.jlpt_level === currentLevel)
    : [];

  const maxDay = standardDecks.length > 0 ? Math.max(...standardDecks.map((d) => d.day_number)) : 7;
  const totalWeeks = Math.max(1, Math.ceil(maxDay / 7));

  const weekGroups = Array.from({ length: totalWeeks }, (_, idx) => {
    const weekNum = idx + 1;
    const startDay = (weekNum - 1) * 7 + 1;
    const endDay = weekNum * 7;
    const weekDecks = standardDecks.filter(
      (d) => d.day_number >= startDay && d.day_number <= endDay
    );
    const totalWords = weekDecks.reduce((acc, d) => acc + (d.kotoba_count || 0), 0);
    const learnedWords = weekDecks.reduce(
      (acc, d) => acc + Math.round(((d.progress_percent || 0) / 100) * (d.kotoba_count || 0)),
      0
    );
    const percent = totalWords > 0 ? (learnedWords / totalWords) * 100 : 0;
    const isCompleted = weekDecks.length > 0 && weekDecks.every((d) => (d.progress_percent || 0) >= 100);
    const isActive = currentTodayDay >= startDay && currentTodayDay <= endDay;
    const minDay = weekDecks.length > 0 ? Math.min(...weekDecks.map((d) => d.day_number)) : startDay;
    const actualMaxDay = weekDecks.length > 0 ? Math.max(...weekDecks.map((d) => d.day_number)) : endDay;

    return {
      weekNum,
      startDay: minDay,
      endDay: actualMaxDay,
      decks: weekDecks,
      totalWords,
      learnedWords,
      percent,
      isCompleted,
      isActive,
    };
  }).filter((w) => w.decks.length > 0);

  const sortDecks = (items: Deck[]) => {
    return [...items].sort((a, b) =>
      sortAsc ? a.day_number - b.day_number : b.day_number - a.day_number
    );
  };

  const pickL = (id: string, en: string, my: string) => (language === 'my' ? my : language === 'en' ? en : id);
  const trackTitle =
    activeTrack === 'ID'
      ? pickL('Bahasa Indonesia', 'Indonesian', 'အင်ဒိုနီးရှားဘာသာ')
      : activeTrack === 'MY'
      ? pickL('Bahasa Myanmar', 'Burmese', 'မြန်မာဘာသာ')
      : activeTrack === 'EN'
      ? pickL('Bahasa Inggris', 'English', 'အင်္ဂလိပ်ဘာသာ')
      : pickL('Bahasa Jepang', 'Japanese', 'ဂျပန်ဘာသာ');
  const deckCountLabel = pickL(`${decks.length} pelajaran`, `${decks.length} lessons`, `သင်ခန်းစာ ${decks.length} ခု`);
  const trackQuery = activeTrack === 'JA' ? '' : `&track=${activeTrack}`;

  const renderDeckCard = (deck: Deck) => {
    const isLocked = deck.day_number > maxUnlockedDay && deck.day_number < 90;
    const isToday = deck.day_number === currentTodayDay;
    const progress = Math.min(100, deck.progress_percent || 0);
    const isDone = progress >= 100;

    return (
      <li key={deck.id}>
        <div
          role="button"
          tabIndex={0}
          onClick={() => handleOpenDeck(deck)}
          onKeyDown={(e) => e.key === 'Enter' && handleOpenDeck(deck)}
          className={`flex items-center gap-3 py-3 pr-1 transition-colors cursor-pointer ${isLocked ? 'opacity-55' : 'hover:bg-[#F5F0E7]/70 dark:hover:bg-[#26231D]/60'}`}
        >
          <span
            className={`w-9 text-center font-display text-xl leading-none tabular-nums shrink-0 ${
              isToday ? 'text-indigo-700 dark:text-indigo-300 font-semibold' : 'text-muted dark:text-[#847C6E]'
            }`}
          >
            {String(deck.day_number).padStart(2, '0')}
          </span>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h3 className={`text-[15px] truncate ${isToday ? 'font-semibold' : 'font-medium'} text-ink dark:text-[#F1ECE2]`}>{deck.name}</h3>
              {isToday && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-200 text-ink dark:bg-amber-400/80 shrink-0">
                  {t.belajar.todayBadge}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 mt-1">
              <div className="h-1 flex-1 max-w-28 rounded-full bg-[#ECE4D6] dark:bg-[#26231D] overflow-hidden">
                <div className={`h-full rounded-full ${isDone ? 'bg-emerald-500' : 'bg-amber-400'}`} style={{ width: `${progress}%` }} />
              </div>
              <span className="text-[11px] text-muted dark:text-[#A8A091] tabular-nums">
                {pickL(`${deck.kotoba_count || 0} kata`, `${deck.kotoba_count || 0} words`, `${deck.kotoba_count || 0} လုံး`)} · {progress.toFixed(0)}%
              </span>
            </div>
          </div>
          {isLocked ? (
            <Lock className="w-4 h-4 text-muted shrink-0" />
          ) : (
            <>
              <button
                type="button"
                onClick={(e) => handlePreviewDeck(e, deck)}
                title={t.belajar.viewWordList}
                aria-label={t.belajar.viewWordList}
                className="w-8 h-8 rounded-lg text-muted hover:text-ink hover:bg-[#ECE4D6] dark:hover:bg-[#2D2A23] dark:hover:text-[#F1ECE2] flex items-center justify-center shrink-0"
              >
                <List className="w-4 h-4" />
              </button>
              {isDone ? <Check className="w-4 h-4 text-emerald-600 shrink-0" /> : <ChevronRight className="w-4 h-4 text-[#CFC3AF] dark:text-[#4A443A] shrink-0" />}
            </>
          )}
        </div>
      </li>
    );
  };

  const JA_TABS: { key: 'goi' | 'bunpo' | 'dokkai' | 'choukai'; label: string; jp: string }[] = [
    { key: 'goi', label: pickL('Kosakata', 'Vocabulary', 'ဝေါဟာရ'), jp: '語彙' },
    { key: 'bunpo', label: pickL('Tata bahasa', 'Grammar', 'သဒ္ဒါ'), jp: '文法' },
    { key: 'dokkai', label: pickL('Membaca', 'Reading', 'ဖတ်ခြင်း'), jp: '読解' },
    { key: 'choukai', label: pickL('Mendengar', 'Listening', 'နားထောင်'), jp: '聴解' },
  ];

  return (
    <div className="space-y-6 pt-4 pb-24 max-w-md md:max-w-2xl mx-auto">
      <header>
        <p className="eyebrow">{activeTrack === 'JA' ? 'JLPT' : trackTitle}</p>
        <div className="flex items-baseline justify-between gap-3 mt-1">
          <h1 className="font-display text-[2rem] leading-tight font-medium text-ink dark:text-[#F1ECE2]">
            {activeTrack === 'JA' ? `${trackTitle} ${currentLevel}` : levelLabel}
          </h1>
          {activeTrack !== 'JA' && <span className="text-sm text-muted dark:text-[#A8A091] shrink-0">{deckCountLabel}</span>}
        </div>
      </header>

      {activeTrack === 'JA' && (
        <nav className="grid grid-cols-4 border-b border-[#E4DBCC] dark:border-[#2D2A23] -mt-2" aria-label="Sections">
          {JA_TABS.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => handleTabChange(tab.key)}
                aria-current={active ? 'page' : undefined}
                className={`relative pb-2.5 pt-1 flex flex-col items-center gap-0.5 transition-colors ${
                  active ? 'text-ink dark:text-[#F1ECE2]' : 'text-muted dark:text-[#847C6E] hover:text-ink dark:hover:text-[#F1ECE2]'
                }`}
              >
                <span className="font-jp text-xs">{tab.jp}</span>
                <span className={`text-[13px] ${active ? 'font-semibold' : 'font-medium'}`}>{tab.label}</span>
                <span className={`absolute -bottom-px left-2 right-2 h-[3px] rounded-t-full bg-amber-400 transition-opacity ${active ? 'opacity-100' : 'opacity-0'}`} />
              </button>
            );
          })}
        </nav>
      )}

      {/* Locked Alert Banner */}
      {lockedAlert && (
        <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900 flex items-start space-x-2 animate-fade-in shadow-2xs dark:bg-amber-950/40 dark:border-amber-800/50 dark:text-amber-300">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">{lockedAlert}</p>
          </div>
          <button
            onClick={() => setLockedAlert(null)}
            className="text-amber-500 hover:text-amber-800 text-xs font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* TAB CONTENT 2: BUNPO */}
      {activeTab === 'bunpo' && (
        <BunpoPracticeView currentLevel={currentLevel} />
      )}

      {/* TAB CONTENT 3: DOKKAI */}
      {activeTab === 'dokkai' && (
        <DokkaiPracticeView currentLevel={currentLevel} />
      )}

      {/* TAB CONTENT 4: CHOUKAI */}
      {activeTab === 'choukai' && (
        <ChoukaiPracticeView currentLevel={currentLevel} />
      )}

      {/* TAB CONTENT 1: GOI */}
      {activeTab === 'goi' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <h2 className="eyebrow">{activeTrack === 'JA' ? t.belajar.curriculumTitle(currentLevel) : pickL('Pelajaran harian', 'Daily lessons', 'နေ့စဉ် သင်ခန်းစာ')}</h2>
            <div className="flex items-center gap-1 text-xs font-semibold">
              {standardDecks.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const firstDeck = standardDecks.find((d) => d.day_number === currentTodayDay) || standardDecks[0];
                      if (firstDeck) navigate(`/study-session/${firstDeck.id}?mode=diagnostic${trackQuery}`);
                    }}
                    className="px-2 py-1 rounded-md text-indigo-700 dark:text-indigo-300 hover:bg-[#ECE4D6] dark:hover:bg-[#26231D]"
                  >
                    {t.studySession.diagnosticMode}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const firstDeck = standardDecks.find((d) => d.day_number === currentTodayDay) || standardDecks[0];
                      if (firstDeck) navigate(`/study-session/${firstDeck.id}?mode=exam${trackQuery}`);
                    }}
                    className="px-2 py-1 rounded-md text-indigo-700 dark:text-indigo-300 hover:bg-[#ECE4D6] dark:hover:bg-[#26231D]"
                  >
                    {t.studySession.examMode}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setSortAsc(!sortAsc)}
                title={sortAsc ? t.belajar.sortOldest : t.belajar.sortNewest}
                aria-label={sortAsc ? t.belajar.sortOldest : t.belajar.sortNewest}
                className="w-7 h-7 rounded-md flex items-center justify-center text-muted hover:text-ink hover:bg-[#ECE4D6] dark:hover:bg-[#26231D] dark:hover:text-[#F1ECE2]"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {loading ? (
            <div className="space-y-3" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-14 rounded-lg bg-[#ECE4D6]/70 dark:bg-[#1B1915] animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="space-y-1">
              {(sortAsc ? weekGroups : [...weekGroups].reverse()).map((wg) => {
                const isOpen = !!openWeeks[wg.weekNum];
                return (
                  <section key={wg.weekNum} className="border-t border-[#E4DBCC] dark:border-[#2D2A23]">
                    <button
                      type="button"
                      onClick={() => toggleWeek(wg.weekNum)}
                      aria-expanded={isOpen}
                      className="w-full flex items-center gap-3 py-3 text-left"
                    >
                      <ChevronDown className={`w-4 h-4 text-muted shrink-0 transition-transform ${isOpen ? '' : '-rotate-90'}`} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-[15px] font-semibold text-ink dark:text-[#F1ECE2]">
                          {`${t.common.week} ${wg.weekNum}`}
                          <span className="font-normal text-muted dark:text-[#A8A091]"> · {pickL('hari', 'days', 'နေ့')} {wg.startDay}–{wg.endDay}</span>
                        </span>
                        <span className="block text-xs text-muted dark:text-[#A8A091] mt-0.5 tabular-nums">
                          {activeTrack === 'JA' ? t.belajar.wordsMastered(wg.totalWords, wg.percent.toFixed(0)) : pickL(`${wg.totalWords} kata · ${wg.percent.toFixed(0)}% dikuasai`, `${wg.totalWords} words · ${wg.percent.toFixed(0)}% learned`, `စကားလုံး ${wg.totalWords} · ${wg.percent.toFixed(0)}%`)}
                        </span>
                      </span>
                      <span
                        className={`text-[11px] font-semibold shrink-0 ${
                          wg.isCompleted ? 'text-emerald-700 dark:text-emerald-400' : wg.isActive ? 'text-ink dark:text-[#F1ECE2]' : 'text-muted dark:text-[#847C6E]'
                        }`}
                      >
                        {wg.isCompleted ? pickL('Selesai', 'Done', 'ပြီးပြီ') : wg.isActive ? pickL('Sekarang', 'Current', 'ယခု') : pickL('Nanti', 'Upcoming', 'နောက်တွင်')}
                      </span>
                    </button>

                    {isOpen && (
                      <ul className="divide-y divide-[#E4DBCC]/70 dark:divide-[#2D2A23]/70 pb-2 animate-fade-in">
                        {sortDecks(wg.decks).map((deck) => renderDeckCard(deck))}
                      </ul>
                    )}
                  </section>
                );
              })}

              {foundationDecks.length > 0 && (
                <section className="border-t border-[#E4DBCC] dark:border-[#2D2A23] pt-3">
                  <h2 className="eyebrow">{pickL('Fondasi & materi tambahan', 'Foundations & extras', 'အခြေခံနှင့် အပိုသင်ခန်းစာ')}</h2>
                  <ul className="divide-y divide-[#E4DBCC]/70 dark:divide-[#2D2A23]/70 mt-1">{foundationDecks.map((deck) => renderDeckCard(deck))}</ul>
                </section>
              )}
            </div>
          )}
        </div>
      )}

      {/* Preview Kotoba Modal for a Deck */}
      {activeDeckModal && (
        <div onClick={(e) => { if (e.target === e.currentTarget) setActiveDeckModal(null); }} className="fixed inset-0 z-50 overflow-hidden flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/40 backdrop-blur-[2px]">
          <div onClick={(e) => e.stopPropagation()} className="bg-[#F5F0E7] rounded-t-3xl sm:rounded-2xl max-w-md w-full max-h-[85vh] flex flex-col overflow-hidden border border-[#E4DBCC] shadow-2xl animate-slide-up dark:bg-slate-800/60">
            <div className="p-4 border-b border-[#E4DBCC] flex items-center justify-between bg-white dark:bg-[#1B1915] dark:border-[#2D2A23]">
              <div>
                <h3 className="font-bold text-base font-mincho text-[#1E1B18]">
                  {activeDeckModal.name}
                </h3>
                <p className="text-xs text-[#78716C]">
                  {t.belajar.previewModal.wordsCount(deckKotobas.length)}
                </p>
              </div>

              <div className="flex items-center space-x-2">
                <button
                  onClick={() => {
                    navigate(`/study-session/${activeDeckModal.id}${activeTrack === 'JA' ? '' : `?track=${activeTrack}`}`);
                  }}
                  className="px-3 h-9 bg-indigo-700 hover:bg-indigo-800 text-white dark:bg-indigo-300 dark:text-[#12110E] text-xs font-semibold rounded-lg flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{t.belajar.previewModal.start}</span>
                </button>
                <button
                  onClick={() => setActiveDeckModal(null)}
                  className="w-8 h-8 rounded-full bg-[#E4DBCC]/60 hover:bg-[#E2DDD5] text-[#57534E] flex items-center justify-center text-xs font-bold cursor-pointer dark:bg-slate-800/60"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto space-y-2 flex-1">
              {loadingCards ? (
                <div className="text-center py-10 text-xs text-[#78716C]">
                  {t.belajar.previewModal.loading}
                </div>
              ) : deckKotobas.length === 0 ? (
                <div className="text-center py-10 text-xs text-[#78716C]">
                  {t.belajar.previewModal.empty}
                </div>
              ) : (
                deckKotobas.map((rawK) => {
                  const k = activeTrack === 'JA' ? localizeKotoba(rawK, language) : rawK;
                  return (
                    <div
                      key={k.id}
                      onClick={() => {
                        if (activeTrack === 'JA') {
                          setActiveKotoba(k);
                        } else {
                          setActiveCourseItem({
                            id: k.id,
                            target_text: (k as any).target_text || k.kanji,
                            romanization: (k as any).romanization || k.hiragana,
                            meaning: k.meaning,
                            notes: k.notes,
                            example_target: k.example_sentence,
                            example_meaning: k.example_sentence_meaning,
                            item_type: (k as any).item_type || k.part_of_speech,
                            track_code: activeTrack,
                            level_code: activeLevel,
                          });
                        }
                      }}
                      className="card-washi rounded-xl p-3 border border-[#E4DBCC] hover:border-indigo-300 cursor-pointer flex items-center justify-between"
                    >
                      <div>
                        <div className="flex items-baseline space-x-2">
                          <span className={`font-bold ${activeTrack === 'JA' ? 'font-jp' : ''} text-base text-[#1E1B18]`}>
                            {k.kanji || k.hiragana}
                          </span>
                          {k.hiragana && (
                            <span className={`text-xs ${activeTrack === 'JA' ? 'font-jp' : 'font-mono'} text-indigo-600 font-semibold`}>
                              {k.hiragana}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#57534E] line-clamp-1">{k.meaning}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-[#A8A29E]" />
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Kotoba & Course Modals */}
      {activeTrack === 'JA' ? (
        <KotobaDetailModal
          kotoba={activeKotoba}
          onClose={() => setActiveKotoba(null)}
          onViewKanji={(char) => {
            setActiveKotoba(null);
            setActiveKanjiChar(char);
          }}
        />
      ) : (
        <CourseCardDetailModal
          item={activeCourseItem}
          onClose={() => setActiveCourseItem(null)}
          targetLanguage={targetLanguage}
          myLanguage={language}
          onAskAi={(prompt, display) => {
            setAiPrompt(prompt);
            setAiDisplayText(display);
            setIsAiModalOpen(true);
          }}
        />
      )}

      {activeKanjiChar && (
        <KanjiDetailView
          character={activeKanjiChar}
          onClose={() => setActiveKanjiChar(null)}
          onSelectKotoba={(k) => setActiveKotoba(k)}
        />
      )}

      {/* Tanya AI Modal */}
      <TanyaAiModal
        isOpen={isAiModalOpen}
        onClose={() => setIsAiModalOpen(false)}
        initialPrompt={aiPrompt}
        initialDisplayText={aiDisplayText}
      />
    </div>
  );
};
