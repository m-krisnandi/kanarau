import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, MessageCircleQuestion, RotateCcw, Trophy, Check, ArrowRight } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { useReviewStore } from '@/stores/reviewStore';
import { useMistakesStore } from '@/stores/mistakesStore';
import { useTranslation } from '@/stores/languageStore';
import { reviewApi, progressApi, courseApi, leaderboardApi } from '@/services/api';
import type { OverallStats, DayStats } from '@/types';
import { useCourseStore } from '@/stores/courseStore';
import { TanyaAiModal } from '@/components/TanyaAiModal';
import { LeaderboardModal } from '@/components/LeaderboardModal';
import { calculateUserLevel } from '@/utils/levelHelper';
import { BUNPO_UNITS } from '@/data/bunpoData';
import { DOKKAI_PASSAGES } from '@/data/dokkaiData';
import { CHOUKAI_QUESTIONS } from '@/data/choukaiData';
import { formatLocalYMD } from '@/utils';
import {
  getUserKey,
  computeTrackLocalStreak,
  getLocalDailyActivity,
  getTrackUserXp,
  cacheTrackXp,
  mergeTrackDeckProgress,
  mergeTrackOverallStats,
  mergeTrackCalendarDays,
} from '@/utils/userProgressHelper';
import { formatCourseLevel, levelBelongsToTrack } from '@/utils/courseLevel';

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const currentLevel = useAuthStore((state) => state.currentLevel) || user?.current_level || 'N2';
  const { pendingCount, setPendingCount } = useReviewStore();
  const courseMistakes = useMistakesStore((state) => state.mistakes);
  const { t, language } = useTranslation();
  const { activeTrack, activeLevel, targetLanguage, setModalOpen } = useCourseStore();
  const levelLabel = formatCourseLevel(activeTrack, activeLevel, language);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [overallStats, setOverallStats] = useState<OverallStats | null>(null);
  const [calendarDays, setCalendarDays] = useState<DayStats[]>([]);
  const [countdownDays, setCountdownDays] = useState<number>(49);

  // Raw decks and module records loaded from progress API / localStorage
  const [mergedDecks, setMergedDecks] = useState<any[]>([]);
  const [bunpoResults, setBunpoResults] = useState<Record<string, any>>({});
  const [dokkaiResults, setDokkaiResults] = useState<Record<string, any>>({});
  const [choukaiResults, setChoukaiResults] = useState<Record<string, any>>({});
  const [advanceDayTrigger, setAdvanceDayTrigger] = useState(0);

  const level = currentLevel;
  // Day-cycle storage key: unchanged for Japanese, separate per course level for other tracks
  const cycleLevel = activeTrack === 'JA' ? level : `${activeTrack}-${activeLevel}`;
  const effectiveUserXp = getTrackUserXp(user, activeTrack, overallStats);
  const userLvl = calculateUserLevel(effectiveUserXp, language);
  const userKey = getUserKey(user);

  useEffect(() => {
    async function loadCountdown() {
      try {
        const res = await progressApi.getJLPTCountdown();
        if (res?.data?.days_remaining !== undefined) {
          setCountdownDays(res.data.days_remaining);
        }
      } catch {
        const today = new Date();
        const nextExam = new Date(2026, 11, 6);
        const diff = Math.max(0, Math.ceil((nextExam.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)));
        setCountdownDays(diff);
      }
    }
    loadCountdown();
  }, []);

  useEffect(() => {
    async function loadDeckProgress() {
      try {
        if (activeTrack !== 'JA') {
          const res = await courseApi.getDecks(activeTrack, activeLevel, language);
          const rawDecks = (res?.data || []).map((cd: any) => ({
            id: cd.id,
            deck_id: cd.id,
            deck_name: cd.title || cd.title_target,
            name: cd.title || cd.title_target,
            title_target: cd.title_target,
            day_number: cd.day_number,
            jlpt_level: activeLevel,
            total_kotoba: cd.item_count,
            kotoba_count: cd.item_count,
            progress_percent: cd.progress_percent || 0,
          }));
          const merged = mergeTrackDeckProgress(rawDecks, userKey, activeTrack);
          setMergedDecks(merged);
          return;
        }
        const res = await progressApi.getDeckProgress();
        const rawDecks = res?.data || [];
        const merged = mergeTrackDeckProgress(rawDecks, userKey, 'JA');
        setMergedDecks(merged);
      } catch {
        setMergedDecks(mergeTrackDeckProgress([], userKey, activeTrack));
      }
    }
    loadDeckProgress();

    const handleProgressUpdate = () => void loadDeckProgress();
    window.addEventListener('kanarau_progress_updated', handleProgressUpdate);
    return () => window.removeEventListener('kanarau_progress_updated', handleProgressUpdate);
  }, [user, userKey, activeTrack, activeLevel, language]);

  useEffect(() => {
    function loadModuleResults() {
      try {
        const bSaved = localStorage.getItem(`kanarau_bunpo_results_${userKey}`);
        setBunpoResults(bSaved ? JSON.parse(bSaved) : {});
      } catch {
        setBunpoResults({});
      }
      try {
        const dSaved = localStorage.getItem(`kanarau_dokkai_results_${userKey}`);
        setDokkaiResults(dSaved ? JSON.parse(dSaved) : {});
      } catch {
        setDokkaiResults({});
      }
      try {
        const cSaved = localStorage.getItem(`kanarau_choukai_results_${userKey}`);
        setChoukaiResults(cSaved ? JSON.parse(cSaved) : {});
      } catch {
        setChoukaiResults({});
      }
    }
    loadModuleResults();

    const handleProgressUpdate = () => loadModuleResults();
    window.addEventListener('kanarau_progress_updated', handleProgressUpdate);
    return () => window.removeEventListener('kanarau_progress_updated', handleProgressUpdate);
  }, [userKey]);

  useEffect(() => {
    async function loadStatsData() {
      try {
        try {
          await useAuthStore.getState().fetchUser();
        } catch {}
        const [statsRes, calRes] = await Promise.all([
          progressApi.getOverallStats(activeTrack),
          progressApi.getCalendar(undefined, undefined, activeTrack),
        ]);
        if (activeTrack !== 'JA') {
          // Course XP lives in per-track stats; the leaderboard entry is the cheapest read of it.
          try {
            const lb = await leaderboardApi.getLeaderboard(activeTrack);
            const xp = Number(lb?.data?.current_user_entry?.total_xp || 0);
            if (xp > 0) cacheTrackXp(userKey, activeTrack, xp);
          } catch {}
        }
        const mergedStats = mergeTrackOverallStats(statsRes?.data || null, userKey, activeTrack);
        setOverallStats(mergedStats);

        const rawCalDays = calRes?.data?.days || [];
        const mergedCalDays = mergeTrackCalendarDays(rawCalDays, userKey, activeTrack);
        setCalendarDays(mergedCalDays);
      } catch (err) {
        console.warn('Could not load weekly stats:', err);
        const fallbackStats = mergeTrackOverallStats(null, userKey, activeTrack);
        setOverallStats(fallbackStats);
        const fallbackCalDays = mergeTrackCalendarDays([], userKey, activeTrack);
        setCalendarDays(fallbackCalDays);
      }
    }
    loadStatsData();

    const handleProgressUpdate = () => void loadStatsData();
    window.addEventListener('kanarau_progress_updated', handleProgressUpdate);
    return () => window.removeEventListener('kanarau_progress_updated', handleProgressUpdate);
  }, [user, userKey, activeTrack]);

  const todayStr = formatLocalYMD();
  const dailyActivities = getLocalDailyActivity(userKey, activeTrack);
  const currentStreak = computeTrackLocalStreak(userKey, activeTrack, overallStats?.current_streak);

  // Cycle Mastery: Calculate active target day and module completion status across the level
  const cycleInfo = useMemo(() => {
    const isJapanese = activeTrack === 'JA';
    const levelDecks = mergedDecks
      .filter((d) => d.jlpt_level === (isJapanese ? level : activeLevel))
      .sort((a, b) => (a.day_number || 1) - (b.day_number || 1));

    // Bunpo / Dokkai / Choukai modules only exist for Japanese
    const levelBunpo = isJapanese ? BUNPO_UNITS.filter((u) => u.level === level) : [];
    const levelDokkai = isJapanese ? DOKKAI_PASSAGES.filter((p) => p.level === level) : [];
    const levelChoukai = isJapanese ? CHOUKAI_QUESTIONS.filter((q) => q.level === level) : [];

    const maxDays = Math.max(
      isJapanese ? 30 : 1,
      ...levelDecks.map((d) => d.day_number || 1),
      ...levelBunpo.map((u) => u.dayNumber || 1),
      ...levelDokkai.map((p) => p.dayNumber || 1),
      ...levelChoukai.map((q) => q.dayNumber || 1)
    );

    // Find the first day where lesson content (Goi, Bunpo, Dokkai/Choukai) is not 100% completed
    const completedDaysKey = `kanarau_cycle_completed_days_${userKey}_${cycleLevel}`;
    let savedCompleted: Record<number, any> = {};
    try {
      const raw = localStorage.getItem(completedDaysKey);
      if (raw) savedCompleted = JSON.parse(raw);
    } catch {}

    const isAlreadyAdvanced = (d: number): boolean => {
      const val = savedCompleted[d];
      if (!val) return false;
      if (val === true) return true;
      if (typeof val === 'object') {
        if (val.advanced) return true;
        if (val.completedAt && val.completedAt < todayStr) return true;
      }
      return false;
    };

    const newlyCompletedDays: number[] = [];

    // Find the first day where the 4-pillar package is not yet fully completed
    let activeDay = 1;
    let foundActive = false;

    for (let d = 1; d <= maxDays; d++) {
      if (isAlreadyAdvanced(d)) {
        continue;
      }

      const goiDeck = levelDecks.find((deck) => deck.day_number === d);
      const isGoiDone = Boolean(goiDeck && (goiDeck.progress_percent || 0) >= 100);

      const bunpoUnit = levelBunpo.find((u) => (u.dayNumber || 1) === d);
      const isBunpoDone = bunpoUnit ? Boolean(bunpoResults && bunpoResults[bunpoUnit.id]) : true;

      const dokkaiPassage = levelDokkai.find((p) => (p.dayNumber || 1) === d);
      const choukaiQuestion = levelChoukai.find((q) => (q.dayNumber || 1) === d);
      const hasReadingOrListening = Boolean(dokkaiPassage || choukaiQuestion);
      const isDokkaiDone = Boolean(dokkaiPassage && dokkaiResults && dokkaiResults[dokkaiPassage.id]);
      const isChoukaiDone = Boolean(choukaiQuestion && choukaiResults && choukaiResults[choukaiQuestion.id]);
      const isDokkaiChoukaiDone = hasReadingOrListening ? (isDokkaiDone || isChoukaiDone) : true;

      const isLessonContentDone = isGoiDone && isBunpoDone && isDokkaiChoukaiDone;
      const isReviewDone = pendingCount === 0 || Boolean(
        dailyActivities[todayStr]?.reviewCompleted || (dailyActivities[todayStr]?.cardsReviewed || 0) > 0
      );

      // If all 4 pillars are done for day d:
      if (isLessonContentDone && isReviewDone) {
        newlyCompletedDays.push(d);
        const existingRec = savedCompleted[d];
        const completedDate = typeof existingRec === 'object' && existingRec?.completedAt ? existingRec.completedAt : todayStr;
        // If it was completed in a past calendar day, automatically roll forward
        if (completedDate < todayStr && d < maxDays) {
          continue;
        }
      }

      activeDay = d;
      foundActive = true;
      break;
    }

    if (!foundActive) {
      activeDay = maxDays;
    }

    // Evaluate the 4 pillars for activeDay
    const activeGoiDeck = levelDecks.find((d) => d.day_number === activeDay);
    const activeDeckId = activeGoiDeck?.deck_id || activeDay;
    const targetWordsCount = activeGoiDeck?.total_kotoba || (isJapanese ? 30 : 0);
    const isGoiDoneInCycle = Boolean(activeGoiDeck && (activeGoiDeck.progress_percent || 0) >= 100);

    const activeBunpoUnit = levelBunpo.find((u) => (u.dayNumber || 1) === activeDay);
    const isBunpoDoneInCycle = activeBunpoUnit ? Boolean(bunpoResults && bunpoResults[activeBunpoUnit.id]) : true;

    const activeDokkaiPassage = levelDokkai.find((p) => (p.dayNumber || 1) === activeDay);
    const activeChoukaiQuestion = levelChoukai.find((q) => (q.dayNumber || 1) === activeDay);
    const isDokkaiDoneInCycle = Boolean(activeDokkaiPassage && dokkaiResults && dokkaiResults[activeDokkaiPassage.id]);
    const isChoukaiDoneInCycle = Boolean(activeChoukaiQuestion && choukaiResults && choukaiResults[activeChoukaiQuestion.id]);
    const hasReadingOrListening = Boolean(activeDokkaiPassage || activeChoukaiQuestion);
    const isDokkaiChoukaiDoneInCycle = hasReadingOrListening ? (isDokkaiDoneInCycle || isChoukaiDoneInCycle) : true;

    // Review is complete if 0 cards pending or user completed a review session today
    const isReviewDoneInCycle = pendingCount === 0 || Boolean(
      dailyActivities[todayStr]?.reviewCompleted || (dailyActivities[todayStr]?.cardsReviewed || 0) > 0
    );

    const completedCount =
      (isGoiDoneInCycle ? 1 : 0) +
      (isBunpoDoneInCycle ? 1 : 0) +
      (isDokkaiChoukaiDoneInCycle ? 1 : 0) +
      (isReviewDoneInCycle ? 1 : 0);

    const isDayFullyComplete = completedCount === 4;

    const prevDay = activeDay > 1 ? activeDay - 1 : null;
    const isPrevDayCompleted = Boolean(
      prevDay && (
        savedCompleted[prevDay] ||
        dailyActivities[todayStr]?.hasRealStudySession ||
        dailyActivities[todayStr]?.dokkaiCompleted ||
        dailyActivities[todayStr]?.bunpoCompleted ||
        dailyActivities[todayStr]?.goiCompleted ||
        dailyActivities[todayStr]?.reviewCompleted
      )
    );

    return {
      activeDay,
      maxDays,
      activeDeckId,
      targetWordsCount,
      isGoiDoneInCycle,
      isBunpoDoneInCycle,
      isDokkaiChoukaiDoneInCycle,
      isDokkaiDoneInCycle,
      isChoukaiDoneInCycle,
      isReviewDoneInCycle,
      completedCount,
      isDayFullyComplete,
      prevDay,
      isPrevDayCompleted,
      newlyCompletedDays,
    };
  }, [mergedDecks, level, activeTrack, activeLevel, cycleLevel, bunpoResults, dokkaiResults, choukaiResults, pendingCount, dailyActivities, todayStr, userKey, advanceDayTrigger]);

  useEffect(() => {
    if (cycleInfo.newlyCompletedDays && cycleInfo.newlyCompletedDays.length > 0) {
      try {
        const key = `kanarau_cycle_completed_days_${userKey}_${cycleLevel}`;
        const existing = JSON.parse(localStorage.getItem(key) || '{}');
        let changed = false;
        cycleInfo.newlyCompletedDays.forEach((d) => {
          if (!existing[d]) {
            existing[d] = { completedAt: todayStr, advanced: false };
            changed = true;
          }
        });
        if (changed) {
          localStorage.setItem(key, JSON.stringify(existing));
        }
      } catch {}
    }
  }, [cycleInfo.newlyCompletedDays, userKey, cycleLevel, todayStr]);

  const advanceToNextDay = (day: number) => {
    try {
      const key = `kanarau_cycle_completed_days_${userKey}_${cycleLevel}`;
      const existing = JSON.parse(localStorage.getItem(key) || '{}');
      existing[day] = { completedAt: todayStr, advanced: true };
      localStorage.setItem(key, JSON.stringify(existing));
      setAdvanceDayTrigger((prev) => prev + 1);
    } catch {}
  };

  const handleQuickLaunch = () => {
    if (activeTrack !== 'JA') {
      if (cycleInfo.isDayFullyComplete && cycleInfo.activeDay < cycleInfo.maxDays) {
        advanceToNextDay(cycleInfo.activeDay);
        return;
      }
      const hasCourseDeck = cycleInfo.targetWordsCount > 0 && !cycleInfo.isGoiDoneInCycle;
      navigate(hasCourseDeck ? `/study-session/${cycleInfo.activeDeckId}?track=${activeTrack}` : '/belajar');
      return;
    }
    if (cycleInfo.isDayFullyComplete && cycleInfo.activeDay < cycleInfo.maxDays) {
      advanceToNextDay(cycleInfo.activeDay);
      return;
    }
    if (!cycleInfo.isGoiDoneInCycle) {
      navigate(cycleInfo.activeDeckId ? `/study-session/${cycleInfo.activeDeckId}` : '/belajar?tab=goi');
    } else if (!cycleInfo.isBunpoDoneInCycle) {
      navigate('/belajar?tab=bunpo');
    } else if (!cycleInfo.isDokkaiChoukaiDoneInCycle) {
      if (!cycleInfo.isDokkaiDoneInCycle) {
        navigate('/belajar?tab=dokkai');
      } else {
        navigate('/belajar?tab=choukai');
      }
    } else if (pendingCount > 0) {
      navigate('/review');
    } else {
      navigate('/belajar');
    }
  };

  const pick = (id: string, en: string, my: string) => (language === 'my' ? my : language === 'en' ? en : id);
  const isJapanese = activeTrack === 'JA';
  const day = cycleInfo.activeDay;
  const isLastDay = day >= cycleInfo.maxDays;

  const activeDeck = useMemo(
    () => mergedDecks.find((d) => d.jlpt_level === (isJapanese ? level : activeLevel) && d.day_number === day),
    [mergedDecks, isJapanese, level, activeLevel, day]
  );
  const deckProgress = Math.min(100, Math.round(activeDeck?.progress_percent || 0));
  const dayProgress = isJapanese ? Math.round((cycleInfo.completedCount / 4) * 100) : cycleInfo.isDayFullyComplete ? 100 : deckProgress;
  const deckTitle: string = activeDeck?.deck_name || activeDeck?.name || '';
  // Lesson title written in the language being learned (seed data appends a gloss in brackets)
  const rawTargetTitle: string = (activeDeck?.title_target || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
  const targetTitle = !isJapanese && rawTargetTitle && rawTargetTitle !== deckTitle ? rawTargetTitle : '';
  const minutes = Math.max(5, Math.round((cycleInfo.targetWordsCount || 10) * 0.6));

  const quickLaunchLabel = useMemo(() => {
    if (cycleInfo.isDayFullyComplete) {
      return isLastDay
        ? pick('Kurikulum selesai — lihat materi', 'Curriculum complete — browse lessons', 'သင်ရိုး ပြီးဆုံးပါပြီ')
        : pick(`Lanjut ke hari ${day + 1}`, `Continue to day ${day + 1}`, `နေ့ ${day + 1} သို့ ဆက်သွားရန်`);
    }
    if (!isJapanese) {
      return deckProgress > 0
        ? pick('Lanjutkan pelajaran', 'Continue lesson', 'သင်ခန်းစာ ဆက်လေ့လာရန်')
        : pick('Mulai pelajaran', 'Start lesson', 'သင်ခန်းစာ စတင်ရန်');
    }
    if (!cycleInfo.isGoiDoneInCycle) return pick('Mulai kosakata', 'Start vocabulary', 'ဝေါဟာရ စတင်ရန်');
    if (!cycleInfo.isBunpoDoneInCycle) return pick('Lanjut tata bahasa', 'Continue grammar', 'သဒ္ဒါ ဆက်လေ့လာရန်');
    if (!cycleInfo.isDokkaiChoukaiDoneInCycle) return pick('Lanjut membaca / mendengar', 'Continue reading / listening', 'ဖတ်ခြင်း / နားထောင်ခြင်း');
    return pick(`Ulang ${pendingCount} kartu`, `Review ${pendingCount} cards`, `ကတ် ${pendingCount} ခု ပြန်နွှေးရန်`);
  }, [isJapanese, language, cycleInfo, pendingCount, deckProgress, isLastDay, day]);

  const handlePrimary = () => {
    if (cycleInfo.isDayFullyComplete && isLastDay) {
      navigate('/belajar');
      return;
    }
    handleQuickLaunch();
  };

  const weekDays = useMemo(() => {
    const today = new Date();
    const todayYMD = formatLocalYMD(today);
    const dayOfWeek = today.getDay(); // 0 is Sunday
    const mondayDiff = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(today);
    monday.setDate(today.getDate() + mondayDiff);
    const labels = t.dashboard.weekDaysShort;

    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const dateYMD = formatLocalYMD(d);
      const isFuture = dateYMD > todayYMD;
      const statDay = calendarDays.find((cd) => cd.date === dateYMD);
      return {
        label: labels[i] || '',
        dayNum: d.getDate(),
        dateYMD,
        isToday: dateYMD === todayYMD,
        isFuture,
        hasStudied: !isFuture && Boolean(statDay?.studied),
      };
    });
  }, [calendarDays, t.dashboard.weekDaysShort]);

  const studiedThisWeek = weekDays.filter((d) => d.hasStudied).length;
  const firstName = ((user?.name || (user?.email ? user.email.split('@')[0] : '')) || '').trim().split(/\s+/)[0] || pick('Pelajar', 'Learner', 'ကျောင်းသား');
  const hour = new Date().getHours();
  const greetingWord =
    language === 'my'
      ? 'မင်္ဂလာပါ'
      : language === 'en'
      ? hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
      : hour < 11 ? 'Selamat pagi' : hour < 15 ? 'Selamat siang' : hour < 18 ? 'Selamat sore' : 'Selamat malam';
  // Browsers ship no Burmese date names, so format that one by hand
  const now = new Date();
  const dateLabel =
    language === 'my'
      ? `${['တနင်္ဂနွေ', 'တနင်္လာ', 'အင်္ဂါ', 'ဗုဒ္ဓဟူး', 'ကြာသပတေး', 'သောကြာ', 'စနေ'][now.getDay()]}၊ ${
          ['ဇန်နဝါရီ', 'ဖေဖော်ဝါရီ', 'မတ်', 'ဧပြီ', 'မေ', 'ဇွန်', 'ဇူလိုင်', 'ဩဂုတ်', 'စက်တင်ဘာ', 'အောက်တိုဘာ', 'နိုဝင်ဘာ', 'ဒီဇင်ဘာ'][now.getMonth()]
        } ${now.getDate()}`
      : new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'id-ID', { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
  const courseLabel = isJapanese ? `JLPT ${level}` : levelLabel;

  // Japanese days bundle four parts; show them as a checklist inside the "today" block
  const jaSteps = [
    {
      key: 'goi',
      label: pick('Kosakata', 'Vocabulary', 'ဝေါဟာရ'),
      hint: t.dashboard.goiDescShort(cycleInfo.targetWordsCount),
      done: cycleInfo.isGoiDoneInCycle,
      go: () => navigate(cycleInfo.isGoiDoneInCycle ? '/belajar?tab=goi' : `/study-session/${cycleInfo.activeDeckId}`),
    },
    {
      key: 'bunpo',
      label: pick('Tata bahasa', 'Grammar', 'သဒ္ဒါ'),
      hint: t.dashboard.bunpoDescShort(level),
      done: cycleInfo.isBunpoDoneInCycle,
      go: () => navigate('/belajar?tab=bunpo'),
    },
    {
      key: 'dokkai',
      label: pick('Membaca / mendengar', 'Reading / listening', 'ဖတ်ခြင်း / နားထောင်ခြင်း'),
      hint: t.dashboard.practicePendingShort(level),
      done: cycleInfo.isDokkaiChoukaiDoneInCycle,
      go: () => navigate(cycleInfo.isDokkaiDoneInCycle ? '/belajar?tab=choukai' : '/belajar?tab=dokkai'),
    },
    {
      key: 'review',
      label: pick('Ulang kartu', 'Review cards', 'ကတ်များ ပြန်နွှေး'),
      hint: pendingCount > 0 ? t.dashboard.srsPendingShort(pendingCount) : t.dashboard.srsUpToDateShort,
      done: cycleInfo.isReviewDoneInCycle,
      go: () => navigate('/review'),
    },
  ];
  const currentStepIndex = jaSteps.findIndex((s) => !s.done);

  // Courses have no server SRS queue; their review list is the words missed in this course.
  const courseDueCount = isJapanese
    ? pendingCount
    : courseMistakes.filter((m) => levelBelongsToTrack(m.level, activeTrack)).length;

  const secondaryRows = [
    {
      key: 'review',
      icon: RotateCcw,
      title: pick('Ulang kartu', 'Review cards', 'ကတ်များ ပြန်နွှေး'),
      meta:
        courseDueCount > 0
          ? pick(`${courseDueCount} kata perlu diulang`, `${courseDueCount} words to review`, `ပြန်လေ့ကျင့်ရန် စကားလုံး ${courseDueCount} လုံး`)
          : pick('Semua sudah diulang', 'All caught up', 'အားလုံး ပြီးပါပြီ'),
      emphasis: courseDueCount > 0,
      onClick: () => navigate('/review'),
      hidden: isJapanese,
    },
    {
      key: 'tutor',
      icon: MessageCircleQuestion,
      title: pick('Tanya tutor', 'Ask the tutor', 'ဆရာကို မေးရန်'),
      meta: pick('Minta penjelasan kata atau kalimat', 'Get a word or sentence explained', 'စကားလုံး သို့မဟုတ် စာကြောင်း ရှင်းပြချက်'),
      emphasis: false,
      onClick: () => setAiModalOpen(true),
      hidden: false,
    },
    {
      key: 'rank',
      icon: Trophy,
      title: pick('Peringkat', 'Leaderboard', 'အဆင့်စာရင်း'),
      meta: `Lv. ${userLvl.level} · ${userLvl.totalXp} XP`,
      emphasis: false,
      onClick: () => setLeaderboardOpen(true),
      hidden: false,
    },
  ].filter((r) => !r.hidden);

  return (
    <>
      <div className="pt-5 pb-[calc(5rem+env(safe-area-inset-bottom,0px))] lg:pb-16 max-w-md md:max-w-2xl lg:max-w-none mx-auto w-full space-y-8 lg:space-y-0 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-x-12 lg:gap-y-10 lg:items-start lg:pt-10">
        {/* Greeting */}
        <header className="animate-rise lg:col-span-2">
          <p className="eyebrow">{dateLabel}</p>
          <h1 className="font-display text-[2rem] lg:text-[2.75rem] leading-[1.1] font-medium text-ink dark:text-[#F1ECE2] mt-1.5">
            {greetingWord}, <span className="marker">{firstName}</span>.
          </h1>
          <p className="text-sm text-muted dark:text-[#A8A091] mt-2">
            {courseLabel}
            {' · '}
            {currentStreak > 0
              ? pick(`${currentStreak} hari beruntun`, `${currentStreak}-day streak`, `${currentStreak} ရက် ဆက်တိုက်`)
              : pick('Mulai streak hari ini', 'Start a streak today', 'ယနေ့ စတင်လိုက်ပါ')}
            {isJapanese && (
              <>
                {' · '}
                {pick(`JLPT ${countdownDays} hari lagi`, `JLPT in ${countdownDays} days`, `JLPT ${countdownDays} ရက်အလို`)}
              </>
            )}
          </p>
        </header>

        {/* Today: the one thing to do */}
        <section
          className="rounded-2xl bg-surface dark:bg-[#1B1915] border border-[#E4DBCC] dark:border-[#2D2A23] p-5 animate-rise [animation-delay:60ms]"
          aria-labelledby="today-title"
        >
          <div className="flex items-baseline justify-between gap-3">
            <p className="eyebrow">
              {pick('Hari ini', 'Today', 'ယနေ့')} · {pick('Hari', 'Day', 'နေ့')} {day}
              <span className="font-normal normal-case tracking-normal"> / {cycleInfo.maxDays}</span>
            </p>
            <span className="text-xs font-semibold tabular-nums text-muted dark:text-[#A8A091]">{dayProgress}%</span>
          </div>

          {targetTitle && !cycleInfo.isDayFullyComplete && (
            <p lang={targetLanguage} className="font-display text-[1.875rem] leading-snug font-medium text-ink dark:text-[#F1ECE2] mt-2">
              {targetTitle}
            </p>
          )}
          <h2
            id="today-title"
            className={
              targetTitle && !cycleInfo.isDayFullyComplete
                ? 'text-[15px] font-semibold text-ink/80 dark:text-[#D9D2C5] mt-1'
                : 'font-display text-[1.625rem] leading-tight font-medium text-ink dark:text-[#F1ECE2] mt-2'
            }
          >
            {cycleInfo.isDayFullyComplete
              ? pick(`Hari ${day} selesai.`, `Day ${day} done.`, `နေ့ ${day} ပြီးပါပြီ။`)
              : isJapanese
              ? pick('Empat langkah hari ini', 'Four steps for today', 'ယနေ့အတွက် အဆင့် ၄ ဆင့်')
              : deckTitle || pick(`Pelajaran hari ${day}`, `Day ${day} lesson`, `နေ့ ${day} သင်ခန်းစာ`)}
          </h2>
          <p className="text-sm text-muted dark:text-[#A8A091] mt-1">
            {cycleInfo.isDayFullyComplete
              ? pick('Bagus. Istirahat, atau lanjut kalau masih semangat.', 'Nice work. Rest, or keep going while you have the energy.', 'ကောင်းပါတယ်။ အနားယူပါ သို့မဟုတ် ဆက်လေ့လာပါ။')
              : isJapanese
              ? pick(`4 bagian · sekitar 30 menit`, `4 parts · about 30 minutes`, `အပိုင်း ၄ ပိုင်း · မိနစ် ၃၀ ခန့်`)
              : pick(
                  `${cycleInfo.targetWordsCount} kata & kalimat · sekitar ${minutes} menit`,
                  `${cycleInfo.targetWordsCount} words & phrases · about ${minutes} min`,
                  `စကားလုံး ${cycleInfo.targetWordsCount} လုံး · မိနစ် ${minutes} ခန့်`
                )}
          </p>

          <div className="mt-4 h-1.5 rounded-full bg-[#ECE4D6] dark:bg-[#26231D] overflow-hidden" role="progressbar" aria-valuenow={dayProgress} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-amber-400 transition-[width] duration-700 ease-out" style={{ width: `${dayProgress}%` }} />
          </div>

          {isJapanese && (
            <ol className="mt-4 -mx-1">
              {jaSteps.map((step, i) => {
                const isCurrent = i === currentStepIndex;
                return (
                  <li key={step.key}>
                    <button
                      type="button"
                      onClick={step.go}
                      className="w-full flex items-center gap-3 px-1 py-2 rounded-lg text-left hover:bg-[#F5F0E7] dark:hover:bg-[#26231D] transition-colors"
                    >
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                          step.done
                            ? 'bg-emerald-600 text-white'
                            : isCurrent
                            ? 'border-2 border-indigo-700 text-indigo-700 dark:border-indigo-300 dark:text-indigo-300'
                            : 'border border-[#CFC3AF] dark:border-[#4A443A] text-muted'
                        }`}
                      >
                        {step.done ? <Check className="w-3.5 h-3.5" strokeWidth={3} /> : i + 1}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className={`block text-sm ${step.done ? 'text-muted line-through decoration-[#CFC3AF]' : 'text-ink dark:text-[#F1ECE2]'} ${isCurrent ? 'font-semibold' : 'font-medium'}`}>
                          {step.label}
                        </span>
                        {isCurrent && <span className="block text-xs text-muted dark:text-[#A8A091] truncate">{step.hint}</span>}
                      </span>
                      <ChevronRight className="w-4 h-4 text-[#CFC3AF] dark:text-[#4A443A] shrink-0" />
                    </button>
                  </li>
                );
              })}
            </ol>
          )}

          <button
            type="button"
            onClick={handlePrimary}
            className="mt-5 w-full h-12 rounded-xl bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-300 dark:hover:bg-indigo-200 text-white dark:text-[#12110E] font-semibold text-[15px] flex items-center justify-center gap-2 transition-colors"
          >
            <span>{quickLaunchLabel}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </section>

        <div className="space-y-8">
        {/* Secondary actions as a quiet list */}
        <section className="animate-rise [animation-delay:120ms]">
          <ul className="border-y border-[#E4DBCC] dark:border-[#2D2A23] divide-y divide-[#E4DBCC] dark:divide-[#2D2A23]">
            {secondaryRows.map((row) => {
              const Icon = row.icon;
              return (
                <li key={row.key}>
                  <button type="button" onClick={row.onClick} className="w-full flex items-center gap-3 py-3.5 text-left group">
                    <Icon className={`w-5 h-5 shrink-0 ${row.emphasis ? 'text-rose-600' : 'text-muted dark:text-[#A8A091]'}`} strokeWidth={1.75} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[15px] font-medium text-ink dark:text-[#F1ECE2]">{row.title}</span>
                      <span className={`block text-xs truncate ${row.emphasis ? 'text-rose-700 dark:text-rose-400 font-medium' : 'text-muted dark:text-[#A8A091]'}`}>{row.meta}</span>
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#CFC3AF] dark:text-[#4A443A] group-hover:translate-x-0.5 transition-transform shrink-0" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {/* This week */}
        <section className="animate-rise [animation-delay:180ms]">
          <div className="flex items-baseline justify-between">
            <h3 className="eyebrow">{pick('Minggu ini', 'This week', 'ဤအပတ်')}</h3>
            <button type="button" onClick={() => navigate('/progress')} className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:underline underline-offset-4">
              {pick('Lihat progres', 'See progress', 'တိုးတက်မှု ကြည့်ရန်')} →
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1.5 mt-3">
            {weekDays.map((d) => (
              <div key={d.dateYMD} className="flex flex-col items-center gap-1.5">
                <span className={`text-[12px] font-semibold ${d.isToday ? 'text-ink dark:text-[#F1ECE2]' : 'text-muted dark:text-[#847C6E]'}`}>{d.label}</span>
                <span
                  className={`w-full aspect-square max-w-10 rounded-lg flex items-center justify-center text-xs font-semibold tabular-nums ${
                    d.hasStudied
                      ? 'bg-amber-300 text-ink dark:bg-amber-400/80'
                      : d.isToday
                      ? 'border-2 border-ink dark:border-[#F1ECE2] text-ink dark:text-[#F1ECE2]'
                      : d.isFuture
                      ? 'border border-dashed border-[#DCD2C1] dark:border-[#34302A] text-[#B5AA98] dark:text-[#5F584C]'
                      : 'bg-[#ECE4D6] dark:bg-[#26231D] text-muted dark:text-[#847C6E]'
                  }`}
                >
                  {d.dayNum}
                </span>
              </div>
            ))}
          </div>

          <p className="mt-4 text-sm text-muted dark:text-[#A8A091] leading-relaxed">
            <strong className="font-display text-lg font-semibold text-ink dark:text-[#F1ECE2] tabular-nums">{studiedThisWeek}</strong>{' '}
            {pick('hari belajar', 'study days', 'ရက် လေ့လာခဲ့')}
            <span className="mx-2 text-[#CFC3AF]">/</span>
            <strong className="font-display text-lg font-semibold text-ink dark:text-[#F1ECE2] tabular-nums">{overallStats?.total_cards_learned ?? 0}</strong>{' '}
            {pick('kata dikuasai', 'words learned', 'စကားလုံး')}
            <span className="mx-2 text-[#CFC3AF]">/</span>
            <strong className="font-display text-lg font-semibold text-ink dark:text-[#F1ECE2] tabular-nums">{Math.round(overallStats?.average_accuracy ?? 0)}%</strong>{' '}
            {pick('akurasi', 'accuracy', 'တိကျမှု')}
          </p>
        </section>
      </div>
      </div>

      <TanyaAiModal isOpen={aiModalOpen} onClose={() => setAiModalOpen(false)} />
      <LeaderboardModal isOpen={leaderboardOpen} onClose={() => setLeaderboardOpen(false)} />
    </>
  );
};
