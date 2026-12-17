import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { deckApi, studyApi, courseApi } from '@/services/api';
import type { QuizCard, QuizAnswer, SessionResult, CourseCardDto } from '@/types';
import { rateByTime, shuffle } from '@/utils';
import { playUniversalAudio } from '@/utils/audioPlayer';
import { useCourseStore } from '@/stores/courseStore';
import { TanyaAiModal } from '@/components/TanyaAiModal';
import { KotobaDetailModal } from '@/components/KotobaDetailModal';
import { CourseCardDetailModal, type CourseCardDetailItem } from '@/components/CourseCardDetailModal';
import { KanjiDetailView } from '@/components/KanjiDetailView';
import type { Kotoba } from '@/types';
import { useAuthStore } from '@/stores/authStore';
import { useMistakesStore } from '@/stores/mistakesStore';
import { useTranslation } from '@/stores/languageStore';
import { localizeQuizCard, localizeKotoba } from '@/locales/vocabularyTranslations';
import { getCardHintDetails } from '@/utils/hintHelper';
import {
  ArrowLeft,
  Check,
  X,
  Lightbulb,
  MessageCircleQuestion,
  ChevronRight,
  AlertCircle,
  BookOpen,
  Trophy,
  RotateCcw,
  Volume2,
} from 'lucide-react';
import { LeaderboardModal } from '@/components/LeaderboardModal';
import { calculateUserLevel } from '@/utils/levelHelper';
import {
  recordLocalStudySession,
  getUserKey,
  getActiveStudySession,
  saveActiveStudySession,
  clearActiveStudySession,
  cacheTrackXp,
  getTrackUserXp,
} from '@/utils/userProgressHelper';
import { formatCourseLevel } from '@/utils/courseLevel';

export const StudySessionPage: React.FC = () => {
  const { deckId } = useParams<{ deckId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t, language } = useTranslation();
  const user = useAuthStore((state) => state.user);
  const storeLevel = useAuthStore((state) => state.currentLevel);
  const currentLevel = storeLevel || user?.current_level || 'N2';
  const studyMode = searchParams.get('mode');
  const trackParam = searchParams.get('track');
  const { activeTrack: storeTrack, targetLanguage, activeLevel } = useCourseStore();
  const track = trackParam || storeTrack || 'JA';
  const isExamMode = studyMode === 'exam' || studyMode === 'diagnostic';

  const [cards, setCards] = useState<QuizCard[]>([]);
  const [initialCards, setInitialCards] = useState<QuizCard[]>([]);
  const [retryKotobaIds, setRetryKotobaIds] = useState<Set<number | string>>(new Set());
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<QuizAnswer[]>([]);
  const answersRef = useRef<QuizAnswer[]>([]);
  const [cardStartTime, setCardStartTime] = useState<number>(Date.now());
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const [isFinished, setIsFinished] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [loading, setLoading] = useState(true);
  const [resumedToast, setResumedToast] = useState<string | null>(null);

  // Tanya AI modal state
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiInitialPrompt, setAiInitialPrompt] = useState('');
  const [aiInitialDisplay, setAiInitialDisplay] = useState('');
  const [selectedKotobaForDetail, setSelectedKotobaForDetail] = useState<Kotoba | null>(null);
  const [selectedCourseItemForDetail, setSelectedCourseItemForDetail] = useState<CourseCardDetailItem | null>(null);
  const [selectedKanjiChar, setSelectedKanjiChar] = useState<string | null>(null);
  const [deckTitle, setDeckTitle] = useState<string>("");
  const [deckTotalCards, setDeckTotalCards] = useState<number>(0);
  const [earnedXp, setEarnedXp] = useState<number>(0);
  const [sessionAccuracy, setSessionAccuracy] = useState<number>(0);
  const [totalXpAfterSession, setTotalXpAfterSession] = useState<number | null>(null);
  const [leaderboardOpen, setLeaderboardOpen] = useState<boolean>(false);

  useEffect(() => {
    if (resumedToast) {
      const timer = setTimeout(() => setResumedToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [resumedToast]);

  useEffect(() => {
    async function loadCards() {
      try {
        const id = deckId || '1';
        const userKey = getUserKey(user);

        // 1. Check if there is an in-progress session to resume
        const activeSession = getActiveStudySession(userKey, id, studyMode);
        // Cards are stored already translated, so only resume a session built for the same
        // explanation language and course (older sessions without this info: Japanese only).
        const sessionMatchesCourse = activeSession
          ? activeSession.language
            ? activeSession.language === language && (activeSession.trackCode || 'JA') === track
            : track === 'JA'
          : false;
        if (
          activeSession &&
          sessionMatchesCourse &&
          activeSession.cards &&
          activeSession.cards.length > 0 &&
          activeSession.currentIndex < activeSession.cards.length
        ) {
          setCards(activeSession.cards);
          setInitialCards(activeSession.initialCards || activeSession.cards);
          setCurrentIndex(activeSession.currentIndex);
          setAnswers(activeSession.answers || []);
          answersRef.current = activeSession.answers || [];
          setRetryKotobaIds(new Set(activeSession.retryKotobaIds || []));
          setDeckTotalCards(activeSession.totalCards);
          setCardStartTime(Date.now());
          setResumedToast(
            t.studySession.resumedSessionToast(activeSession.currentIndex + 1, activeSession.cards.length)
          );

          try {
            if (track !== 'JA') {
              // Course decks live under /courses; /decks/:id is the Japanese catalogue.
              if (isExamMode) {
                setDeckTitle(formatCourseLevel(track, activeLevel, language) || String(activeLevel));
              } else {
                const decks = await courseApi.getDecks(track, activeLevel, language);
                const found = decks?.data?.find((d) => String(d.id) === String(id));
                setDeckTitle(found ? found.title || found.title_target : formatCourseLevel(track, activeLevel, language));
              }
            } else {
              const deckRes = await deckApi.get(id);
              setDeckTitle(deckRes?.data?.name || `DAY ${id} ${currentLevel}`);
            }
          } catch {
            setDeckTitle(track !== 'JA' ? formatCourseLevel(track, activeLevel, language) : `DAY ${id} ${currentLevel}`);
          }
          setLoading(false);
          return;
        }

        if (track !== 'JA') {
          const [cardsRes, decksRes] = await Promise.allSettled([
            courseApi.getCards(track, id, language),
            courseApi.getDecks(track, activeLevel, language),
          ]);
          const usable = (list: CourseCardDto[]) =>
            list.filter((c) => c.meaning && c.meaning.trim().toLowerCase() !== c.target_text.trim().toLowerCase());
          let courseCards = cardsRes.status === 'fulfilled' && cardsRes.value?.data ? usable(cardsRes.value.data) : [];
          // Diagnostic and exam modes test the whole level, not just today's deck: sample
          // evenly across every deck so each topic is represented.
          const levelDecks = decksRes.status === 'fulfilled' ? decksRes.value?.data || [] : [];
          if (isExamMode && levelDecks.length > 1) {
            const perDeck = studyMode === 'exam' ? 3 : 2;
            const all = await Promise.allSettled(levelDecks.map((d) => courseApi.getCards(track, d.id, language)));
            const sampled: CourseCardDto[] = [];
            for (const r of all) {
              if (r.status !== 'fulfilled' || !r.value?.data) continue;
              sampled.push(...shuffle(usable(r.value.data)).slice(0, perDeck));
            }
            if (sampled.length > 0) courseCards = shuffle(sampled);
          }
          if (courseCards.length > 0) {
            const mappedCards: QuizCard[] = courseCards.map((c) => ({
              id: c.id,
              kotoba_id: c.id,
              question: c.target_text,
              correct_answer: c.meaning,
              choices: c.choices && c.choices.length > 0 ? c.choices : [c.meaning],
              direction: c.item_type || 'vocab',
              kotoba: {
                id: c.id,
                kanji: c.target_text,
                hiragana: c.reading || '',
                meaning: c.meaning,
                jlpt_level: (activeLevel || track) as any,
                part_of_speech: c.item_type || 'vocab',
                example_sentence: c.example_sentence,
                example_sentence_meaning: c.example_meaning,
                notes: c.notes,
                isCourseItem: true,
                track_code: track,
                target_text: c.target_text,
                romanization: c.reading || '',
                item_type: c.item_type,
              } as any,
            }));
            setCards(mappedCards);
            setInitialCards(mappedCards);
            setDeckTotalCards(mappedCards.length);

            if (isExamMode && levelDecks.length > 1) {
              setDeckTitle(formatCourseLevel(track, activeLevel, language) || String(activeLevel));
            } else if (decksRes.status === 'fulfilled' && decksRes.value?.data) {
              const foundDeck = decksRes.value.data.find((d) => String(d.id) === String(id));
              if (foundDeck) {
                setDeckTitle(foundDeck.title || foundDeck.title_target);
              } else {
                setDeckTitle(`Deck ${id}`);
              }
            } else {
              setDeckTitle(`Deck ${id}`);
            }
            setLoading(false);
            return;
          }
          // Never fall back to Japanese decks for another course: show the empty state instead.
          setCards([]);
          setInitialCards([]);
          setLoading(false);
          return;
        }

        const [cardsRes, deckRes] = await Promise.allSettled([
          deckApi.getCards(id, language),
          deckApi.get(id),
        ]);
        if (cardsRes.status === 'fulfilled' && cardsRes.value.data && cardsRes.value.data.length > 0) {
          const sanitizedCards = cardsRes.value.data.filter((card) => {
            if (!card || !card.question || !card.correct_answer) return false;
            const q = card.question.trim().toLowerCase();
            const a = card.correct_answer.trim().toLowerCase();
            if (q === a) return false;
            if (card.direction === 'kanji_to_hiragana' && !/[\u4e00-\u9faf]/.test(card.question)) {
              return false;
            }
            return true;
          });

           const deckWordCount = (deckRes.status === 'fulfilled' && deckRes.value.data?.kotoba_count)
             ? deckRes.value.data.kotoba_count
             : 30;
           setDeckTotalCards(deckWordCount);
          const maxCards = studyMode === 'exam' ? 30 : studyMode === 'diagnostic' ? 20 : deckWordCount;

          // Pick 1 card per unique kotoba first to ensure complete deck coverage
          const uniqueKotobaCards: typeof sanitizedCards = [];
          const seenKotobaIds = new Set<string | number>();
          for (const c of sanitizedCards) {
            const kId = c.kotoba.id;
            if (kId && !seenKotobaIds.has(kId)) {
              seenKotobaIds.add(kId);
              uniqueKotobaCards.push(c);
              if (uniqueKotobaCards.length >= maxCards) break;
            }
          }

          const sessionCards = uniqueKotobaCards.length > 0 ? uniqueKotobaCards : sanitizedCards.slice(0, maxCards);
          setCards(sessionCards);
          setInitialCards(sessionCards);
          setRetryKotobaIds(new Set());
          answersRef.current = [];
          setCardStartTime(Date.now());
        }
        if (deckRes.status === 'fulfilled' && deckRes.value.data?.name) {
          setDeckTitle(deckRes.value.data.name);
        } else {
          setDeckTitle(`DAY ${id} ${currentLevel}`);
        }
      } catch (err) {
        console.error('Error loading cards', err);
      } finally {
        setLoading(false);
      }
    }
    loadCards();
  }, [deckId, language, studyMode]);

  const rawCurrentCard = cards[currentIndex];
  const currentCard = rawCurrentCard ? localizeQuizCard(rawCurrentCard, language) : null;
  const lastAnswer = answers[answers.length - 1];
  const isLastAnswerCorrect = lastAnswer?.is_correct;

  const handleSelectChoice = (choice: string) => {
    if (isAnswered || !currentCard) return;

    const responseTimeMs = Date.now() - cardStartTime;
    const isCorrect = choice === currentCard.correct_answer;
    const rating = rateByTime(responseTimeMs, isCorrect);
    const kotobaId = currentCard.kotoba.id;

    const answer: QuizAnswer = {
      card_id: currentCard.id,
      kotoba_id: kotobaId,
      selected_answer: choice,
      correct_answer: currentCard.correct_answer,
      is_correct: isCorrect,
      response_time_ms: responseTimeMs,
      rating,
    };

    let updatedCards = cards;
    let updatedRetries = retryKotobaIds;

    // If answer is incorrect, record mistake and queue card for repetition until mastered
    if (!isCorrect) {
      updatedRetries = new Set(retryKotobaIds).add(kotobaId);
      setRetryKotobaIds(updatedRetries);

      useMistakesStore.getState().recordMistake({
        kotobaId: currentCard.kotoba.id,
        kanji: currentCard.kotoba.kanji || currentCard.kotoba.hiragana,
        hiragana: currentCard.kotoba.hiragana,
        meaning: currentCard.kotoba.meaning,
        level: currentCard.kotoba.jlpt_level || currentLevel,
        wrongAnswer: choice,
        correctAnswer: currentCard.correct_answer,
      });

      // Append retry card to queue so user must get it right before finishing. Tests
      // (diagnostic/exam) ask each question once so the score reflects the level.
      if (rawCurrentCard && !isExamMode) {
        const retryCard: QuizCard = {
          ...rawCurrentCard,
          id: `${rawCurrentCard.id}_retry_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        };
        updatedCards = [...cards, retryCard];
        setCards(updatedCards);
      }
    }

    setSelectedChoice(choice);
    setIsAnswered(true);
    answersRef.current.push(answer);
    setAnswers((prev) => [...prev, answer]);

    const userKey = getUserKey(user);
    const pct = Math.round(((currentIndex + 1) / updatedCards.length) * 100);
    saveActiveStudySession(userKey, {
      deckId: String(deckId || 1),
      studyMode,
      language,
      trackCode: track,
      currentIndex,
      totalCards: updatedCards.length,
      cards: updatedCards,
      initialCards,
      retryKotobaIds: Array.from(updatedRetries),
      answers: answersRef.current,
      percent: pct,
      timestamp: Date.now(),
    });
  };

  const finishSession = useCallback(async (sessionAnswers: QuizAnswer[] = answers) => {
    setIsFinished(true);
    const totalUniqueCards = initialCards.length > 0 ? initialCards.length : (cards.length > 0 ? cards.length : 15);
    const effectiveAnswers = answersRef.current.length > 0
      ? answersRef.current
      : (sessionAnswers.length > 0 ? sessionAnswers : answers);

    // Score each word by its FIRST attempt. Retries exist so the learner ends on a
    // correct answer, but a word missed once is not "known" and must be reviewed sooner.
    const firstAttempts: QuizAnswer[] = [];
    const seenKotobas = new Set<number | string>();
    for (const ans of effectiveAnswers) {
      if (ans.kotoba_id == null || seenKotobas.has(ans.kotoba_id)) continue;
      seenKotobas.add(ans.kotoba_id);
      firstAttempts.push(ans);
    }
    const scoredCount = firstAttempts.length || totalUniqueCards;
    const correctFirstTry = firstAttempts.length > 0
      ? firstAttempts.filter((a) => a.is_correct).length
      : totalUniqueCards;
    const accuracy = Math.round((correctFirstTry / Math.max(1, scoredCount)) * 100);
    // Completion bonus + full points for first-try answers, half for words fixed on retry.
    const xpGained = correctFirstTry * 10 + (scoredCount - correctFirstTry) * 5 + 20;
    setSessionAccuracy(accuracy);
    setEarnedXp(xpGained);

    // Clear in-progress active session now that session is completed
    const userKey = getUserKey(useAuthStore.getState().user);
    clearActiveStudySession(userKey, String(deckId || 1), studyMode);

    // Optimistically update total_xp in authStore if Japanese track
    if (track === 'JA') {
      useAuthStore.setState((state) => {
        if (!state.user) return state;
        return {
          ...state,
          user: {
            ...state.user,
            total_xp: (state.user.total_xp || 0) + xpGained,
          },
        };
      });
    }

    const totalTimeMs = effectiveAnswers.reduce((sum, a) => sum + (a.response_time_ms || 3000), 0);
    // A course diagnostic/exam mixes every deck of the level, so it must not mark the deck it
    // was launched from as completed: deck_id 0 records XP and streak only.
    const numericDeckId = track !== 'JA' && isExamMode
      ? 0
      : (deckId && !isNaN(Number(deckId))) ? Number(deckId) : 1;

    const finalAnswers = firstAttempts.length > 0 ? firstAttempts : effectiveAnswers;

    const result: SessionResult = {
      deck_id: numericDeckId,
      track_code: track,
      total_cards: totalUniqueCards,
      correct_count: correctFirstTry,
      accuracy_percent: accuracy,
      total_time_ms: totalTimeMs,
      xp_gained: xpGained,
      answers: finalAnswers,
    };

    // Save immediate local progress & daily activity so streak & stats never show 0%
    try {
      const localUser = useAuthStore.getState().user;
      const uKey = getUserKey(localUser);
      recordLocalStudySession(
        uKey,
        numericDeckId,
        totalUniqueCards,
        correctFirstTry,
        totalTimeMs,
        deckTotalCards || totalUniqueCards,
        track
      );
    } catch {}

    try {
      const submitRes = await studyApi.submitSession(result);
      await useAuthStore.getState().fetchUser();
      const resTotalXp = (submitRes?.data as any)?.total_xp;
      if (typeof resTotalXp === 'number') {
        setTotalXpAfterSession(resTotalXp);
        if (track !== 'JA') cacheTrackXp(getUserKey(useAuthStore.getState().user), track, resTotalXp);
      } else {
        setTotalXpAfterSession(xpGained);
      }
    } catch (err) {
      console.error('Failed to submit session to backend', err);
      setTotalXpAfterSession(xpGained);
    }
  }, [answers, initialCards.length, cards.length, deckId, studyMode, track, isExamMode]);

  const handleNext = useCallback(() => {
    if (currentIndex < cards.length - 1) {
      const nextIdx = currentIndex + 1;
      setCurrentIndex(nextIdx);
      setSelectedChoice(null);
      setIsAnswered(false);
      setShowHint(false);
      setCardStartTime(Date.now());

      const userKey = getUserKey(user);
      const pct = Math.round((nextIdx / cards.length) * 100);
      saveActiveStudySession(userKey, {
        deckId: String(deckId || 1),
        studyMode,
        language,
        trackCode: track,
        currentIndex: nextIdx,
        totalCards: cards.length,
        cards,
        initialCards,
        retryKotobaIds: Array.from(retryKotobaIds),
        answers: answersRef.current,
        percent: pct,
        timestamp: Date.now(),
      });
    } else {
      void finishSession();
    }
  }, [currentIndex, cards, initialCards, retryKotobaIds, deckId, studyMode, user, finishSession]);

  const handleBack = () => {
    if (currentIndex > 0 && !isFinished && cards.length > 0) {
      const userKey = getUserKey(user);
      const nextUnanswered = isAnswered ? Math.min(cards.length - 1, currentIndex + 1) : currentIndex;
      const pct = Math.round((nextUnanswered / cards.length) * 100);
      saveActiveStudySession(userKey, {
        deckId: String(deckId || 1),
        studyMode,
        language,
        trackCode: track,
        currentIndex: nextUnanswered,
        totalCards: cards.length,
        cards,
        initialCards,
        retryKotobaIds: Array.from(retryKotobaIds),
        answers: answersRef.current,
        percent: pct,
        timestamp: Date.now(),
      });
    }
    navigate('/belajar');
  };

  const handleRestartSession = () => {
    if (window.confirm(t.studySession.confirmRestart)) {
      const userKey = getUserKey(user);
      clearActiveStudySession(userKey, String(deckId || 1), studyMode);
      setCurrentIndex(0);
      setSelectedChoice(null);
      setIsAnswered(false);
      setShowHint(false);
      setAnswers([]);
      answersRef.current = [];
      setRetryKotobaIds(new Set());
      setCards(initialCards);
      setCardStartTime(Date.now());
      setResumedToast(null);
    }
  };

  // Keyboard shortcut: Press Enter or Space to go Next when answered
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isAnswered && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAnswered, handleNext]);

  const handleAskAiAboutCurrent = () => {
    if (!currentCard) return;
    const word = currentCard.kotoba.kanji || currentCard.kotoba.hiragana || currentCard.question;
    const reading = currentCard.kotoba.hiragana || (currentCard.kotoba as any).romanization || '';
    const cardLevel = currentCard.kotoba.jlpt_level || activeLevel || currentLevel;

    let prompt = '';
    let display = '';

    if (targetLanguage === 'id') {
      prompt = language === 'my'
        ? `အင်ဒိုနီးရှားဘာသာ (${formatCourseLevel(track, activeLevel, language)}) ဝေါဟာရ "${word}" အကြောင်းကို ရှင်းပြပေးပါ။\n၁။ အဓိပ္ပာယ်နှင့် သုံးစွဲပုံ (ဖော်မလ်/အလွတ်သဘော)\n၂။ ဝါကျဖွဲ့စည်းပုံ (S-V-O vs S-O-V): အင်ဒိုနီးရှားတွင် ကြိယာသည် ကံရှေ့တွင်လာပြီး မြန်မာစကားနှင့် အစီအစဉ် ပြောင်းပြန်ဖြစ်ပုံ\n၃။ လက်တွေ့ကျသော ဥပမာစာကြောင်း ၁ ကြောင်းနှင့် မြန်မာဘာသာပြန်\nကျေးဇူးပြု၍ JLPT သို့မဟုတ် ဂျပန်စာနှင့် ပတ်သက်သောအရာများ လုံးဝမထည့်ပါနှင့်။`
        : language === 'en'
        ? `Explain the Indonesian (${formatCourseLevel(track, activeLevel, language)}) word "${word}". Provide meaning, sentence structure breakdown (SVO order vs SOV), and 1 practical example with translation. Do not mention JLPT or Japanese.`
        : `Jelaskan secara ringkas kosakata Bahasa Indonesia (${formatCourseLevel(track, activeLevel, language)}) "${word}". Berikan nuansa pemakaian, analisis pola kalimat (SPO), dan 1 contoh praktis kalimat.`;
      display = language === 'my'
        ? `"${word}" ဝါကျဖွဲ့စည်းပုံ (S-V-O) နှင့် အဓိပ္ပာယ်`
        : language === 'en'
        ? `"${word}" Meaning & SVO Sentence Structure`
        : `Arti & Pola SPO "${word}"`;
    } else if (targetLanguage === 'my') {
      prompt = language === 'id'
        ? `Jelaskan kosakata / huruf Myanmar (${formatCourseLevel(track, activeLevel, language)}) "${word}". Berikan cara baca fonetik latin untuk orang Indonesia, arti, dan pola kalimat dasar Burma (S-O-V). Jangan sebutkan JLPT.`
        : language === 'en'
        ? `Explain the Burmese (${formatCourseLevel(track, activeLevel, language)}) word/letter "${word}". Provide romanized pronunciation, meaning, and SOV sentence pattern. Do not mention JLPT.`
        : `မြန်မာစကားလုံး "${word}" ၏ အဓိပ္ပာယ်၊ အသံထွက်နှင့် သုံးစွဲပုံကို ရှင်းပြပါ။`;
      display = language === 'id' ? `Tanya bahasa Myanmar: ${word}` : `Ask Burmese: ${word}`;
    } else if (targetLanguage === 'en') {
      const lvl = formatCourseLevel(track, activeLevel, language);
      prompt = language === 'my'
        ? `${lvl} အင်္ဂလိပ် "${word}" ကို မြန်မာဘာသာဖြင့် ရှင်းပြပါ- အဓိပ္ပာယ်၊ အသုံးများသော စကားတွဲ၊ စာမေးပွဲတွင် မေးလေ့ရှိပုံနှင့် ဥပမာဝါကျ ၂ ကြောင်း (ဘာသာပြန်နှင့်)။`
        : language === 'en'
        ? `Explain the English "${word}" for ${lvl}: meaning, common collocations, how it is tested in this exam, and 2 example sentences.`
        : `Jelaskan "${word}" untuk ${lvl} dalam bahasa Indonesia: arti, kolokasi umum, cara biasanya diuji di ujian ini, dan 2 contoh kalimat beserta terjemahannya.`;
      display = language === 'my' ? `${lvl} - "${word}" ကို မေးရန်` : language === 'en' ? `Ask about "${word}" (${lvl})` : `Tanya "${word}" (${lvl})`;
    } else {
      prompt = language === 'my'
        ? `JLPT ${cardLevel} ဝေါဟာရ "${word}" (${reading}) အကြောင်းကို အကျဉ်းချုပ်ရှင်းပြပါ။ သုံးစွဲပုံ အဓိပ္ပာယ်၊ JLPT အဓိကအချက်များ၊ လက်တွေ့ကျသော ဥပမာစာကြောင်း ၁ ကြောင်းနှင့် စာမေးပွဲလှည့်ကွက်များကို ရှင်းပြပါ။`
        : language === 'en'
        ? `Briefly explain the JLPT ${cardLevel} vocabulary "${word}" (${reading}). Provide usage nuances, JLPT key collocations, 1 practical example sentence with translation, and exam tips.`
        : `Jelaskan secara ringkas kosakata "${word}" (bacaan hiragana baku: "${reading}") untuk JLPT ${cardLevel}. Berikan nuansa pemakaian, kunci JLPT (pasangan kata / lawan kata), 1 contoh kalimat praktis beserta terjemahannya, dan trik ujian.`;
      display = language === 'my' ? `ဝေါဟာရ မေးမြန်းရန် (${cardLevel}) - ${word} (${reading})` : language === 'en' ? `Ask Vocabulary (${cardLevel}): ${word} (${reading})` : `Tanya kosakata ${cardLevel}: ${word} (${reading})`;
    }

    setAiInitialPrompt(prompt);
    setAiInitialDisplay(display);
    setAiModalOpen(true);
  };

  const handleAskAiWhyWrong = () => {
    if (!currentCard || !selectedChoice) return;
    const word = currentCard.question;
    const reading = currentCard.kotoba.hiragana || (currentCard.kotoba as any).romanization || '';
    const meaning = currentCard.kotoba.meaning;
    const cardLevel = currentCard.kotoba.jlpt_level || activeLevel || currentLevel;

    let prompt = '';
    let display = '';

    if (targetLanguage === 'id') {
      prompt = language === 'my'
        ? `ကျွန်ုပ်သည် အင်ဒိုနီးရှားဘာသာ (${formatCourseLevel(track, activeLevel, language)}) မေးခွန်း "${word}" (အဓိပ္ပာယ်: "${meaning}") ကို ဖြေဆိုခဲ့သည်။ ကျွန်ုပ်၏ ရွေးချယ်မှုမှာ "${selectedChoice}" ဖြစ်ပြီး မှန်ကန်သောအဖြေမှာ "${currentCard.correct_answer}" ဖြစ်သည်။ ကျွန်ုပ်ရွေးချယ်မှု အဘယ်ကြောင့် မှားယွင်းရသနည်း၊ အဓိပ္ပာယ်နှင့် ဝါကျဖွဲ့စည်းပုံ (S-V-O) ကွာခြားချက်ကို မြန်မာဘာသာဖြင့် တိုတိုရှင်းရှင်း ရှင်းပြပေးပါ။ (JLPT သို့မဟုတ် ဂျပန်စာနှင့် ပတ်သက်သောအရာများ လုံးဝမထည့်ပါနှင့်)`
        : language === 'en'
        ? `I answered an Indonesian (${formatCourseLevel(track, activeLevel, language)}) question about "${word}". I chose "${selectedChoice}", but the correct answer is "${currentCard.correct_answer}". Briefly explain why my choice was wrong and the usage/SPO word order difference.`
        : `Saya menjawab soal Bahasa Indonesia (${formatCourseLevel(track, activeLevel, language)}) tentang "${word}". Pilihan saya "${selectedChoice}", jawaban benar "${currentCard.correct_answer}". Jelaskan singkat mengapa pilihan saya keliru dan apa perbedaannya.`;
      display = language === 'my'
        ? `အဘယ်ကြောင့် မှားယွင်းသနည်း "${selectedChoice}"? အဖြေမှန် - "${currentCard.correct_answer}"`
        : language === 'en'
        ? `Why is "${selectedChoice}" wrong? Correct answer: "${currentCard.correct_answer}"`
        : `Kenapa keliru "${selectedChoice}"? Jawaban benar: "${currentCard.correct_answer}"`;
    } else if (targetLanguage === 'my') {
      prompt = language === 'id'
        ? `Saya menjawab soal bahasa Myanmar (${formatCourseLevel(track, activeLevel, language)}) "${word}". Pilihan saya "${selectedChoice}", jawaban benar "${currentCard.correct_answer}". Jelaskan singkat letak kekeliruan dan cara mengingatnya.`
        : `I answered a Burmese (${formatCourseLevel(track, activeLevel, language)}) question about "${word}". I chose "${selectedChoice}", correct answer is "${currentCard.correct_answer}". Explain why it is wrong.`;
      display = language === 'id'
        ? `Kenapa keliru "${selectedChoice}"? Jawaban benar: "${currentCard.correct_answer}"`
        : `Why is "${selectedChoice}" wrong? Correct answer: "${currentCard.correct_answer}"`;
    } else if (targetLanguage === 'en') {
      const lvl = formatCourseLevel(track, activeLevel, language);
      prompt = language === 'my'
        ? `${lvl} မေးခွန်း "${word}" တွင် ကျွန်ုပ်က "${selectedChoice}" ကို ရွေးခဲ့သော်လည်း အဖြေမှန်မှာ "${currentCard.correct_answer}" ဖြစ်သည်။ ဘာကြောင့် မှားသလဲ၊ ကွာခြားချက်နှင့် မှတ်သားနည်းကို မြန်မာဘာသာဖြင့် တိုတိုရှင်းပြပါ။`
        : language === 'en'
        ? `In a ${lvl} question about "${word}" I chose "${selectedChoice}", but the correct answer is "${currentCard.correct_answer}". Briefly explain why my choice is wrong, the difference, and a tip to remember it for the exam.`
        : `Di soal ${lvl} tentang "${word}", saya memilih "${selectedChoice}", padahal jawaban benarnya "${currentCard.correct_answer}". Jelaskan singkat kenapa pilihan saya salah, perbedaannya, dan trik mengingatnya untuk ujian.`;
      display = language === 'my'
        ? `အဘယ်ကြောင့် မှားယွင်းသနည်း "${selectedChoice}"? အဖြေမှန် - "${currentCard.correct_answer}"`
        : language === 'en'
        ? `Why is "${selectedChoice}" wrong? Correct answer: "${currentCard.correct_answer}"`
        : `Kenapa keliru "${selectedChoice}"? Jawaban benar: "${currentCard.correct_answer}"`;
    } else {
      prompt = language === 'my'
        ? `ကျွန်ုပ်သည် JLPT ${cardLevel} မေးခွန်း "${word}" (အသံထွက်: ${reading}, အဓိပ္ပာယ်: "${meaning}") ကို ဖြေဆိုခဲ့သည်။ ကျွန်ုပ်၏ ရွေးချယ်မှုမှာ "${selectedChoice}" ဖြစ်ပြီး မှန်ကန်သောအဖြေမှာ "${currentCard.correct_answer}" ဖြစ်သည်။ ကျွန်ုပ်ရွေးချယ်မှု အဘယ်ကြောင့် မှားယွင်းရသနည်း၊ အဓိပ္ပာယ်ကွဲပြားပုံနှင့် စာမေးပွဲအတွက် မှတ်သားနည်းကို တိုတိုရှင်းရှင်း ရှင်းပြပါ။ (ကျေးဇူးပြု၍ furigana/hiragana မှန်ကန်မှုရှိစေရန် သတိပြုပါ)`
        : language === 'en'
        ? `I answered a JLPT ${cardLevel} question about "${word}" (reading: ${reading}, meaning: "${meaning}"). I chose "${selectedChoice}", but the correct answer is "${currentCard.correct_answer}". Briefly explain why my choice was incorrect, the nuance difference, and memory tips for the exam. Ensure all Japanese furigana/hiragana readings are strictly accurate.`
        : `Saya menjawab soal JLPT ${cardLevel} tentang "${word}" (bacaan hiragana baku: "${reading}", arti: "${meaning}"). Pilihan saya "${selectedChoice}", jawaban yang benar adalah "${currentCard.correct_answer}". Jelaskan secara singkat to-the-point mengapa pilihan saya keliru, apa perbedaan nuansanya, dan trik mengingatnya untuk ujian. Pastikan furigana / hiragana kanji 100% akurat sesuai kamus baku (misal: 憧れる dibaca あこがれる, bukan あがれる).`;
      display = language === 'my' ? `အဘယ်ကြောင့် မှားယွင်းသနည်း "${selectedChoice}"? အဖြေမှန် - "${currentCard.correct_answer}"` : language === 'en' ? `Why is "${selectedChoice}" wrong? Correct answer: "${currentCard.correct_answer}"` : `Kenapa keliru "${selectedChoice}"? Jawaban benar: "${currentCard.correct_answer}"`;
    }

    setAiInitialPrompt(prompt);
    setAiInitialDisplay(display);
    setAiModalOpen(true);
  };

  // Learning a course through its own language turns every quiz into "X → X".
  if (track !== 'JA' && language === targetLanguage) {
    return (
      <div className="text-center py-16 space-y-4 max-w-sm mx-auto px-4">
        <p className="text-sm text-[#78716C] dark:text-slate-400">
          {language === 'my'
            ? 'မိခင်ဘာသာစကားနှင့် သင်ယူနေသော ဘာသာစကား တူနေပါသည်။ ရှင်းလင်းချက်ဘာသာစကားကို ပြောင်းပါ။'
            : language === 'en'
            ? 'Your explanation language is the same as the language you are learning. Please choose a different explanation language.'
            : 'Bahasa pengantar sama dengan bahasa yang sedang dipelajari. Silakan pilih bahasa pengantar lain.'}
        </p>
        <button
          onClick={() => useCourseStore.getState().setModalOpen(true)}
          className="px-5 py-2.5 bg-indigo-600 text-white rounded-xl text-xs font-bold cursor-pointer"
        >
          {language === 'my' ? 'သင်ယူမှုအစီအစဉ် ပြောင်းရန်' : language === 'en' ? 'Change course settings' : 'Ubah pengaturan kursus'}
        </button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center text-[#78716C] text-xs">{t.studySession.loading}</div>
      </div>
    );
  }

  if (cards.length === 0) {
    return (
      <div className="text-center py-16 space-y-4 max-w-sm mx-auto">
        <p className="text-sm text-[#78716C]">{t.studySession.empty}</p>
        <button
          onClick={() => navigate('/belajar')}
          className="px-5 py-2.5 bg-[#1E1B18] text-white rounded-xl text-xs font-bold cursor-pointer"
        >
          {t.studySession.backToBelajar}
        </button>
      </div>
    );
  }

  // --- RESULTS SCREEN ---
  if (isFinished) {
    const displayCards = initialCards.length > 0 ? initialCards : cards.slice(0, 15);
    // Same source as the dashboard and leaderboard, so the number matches everywhere.
    const effectiveXp = Math.max(getTrackUserXp(user, track), totalXpAfterSession ?? 0, earnedXp);

    return (
      <>
        <div className="pb-24 max-w-md md:max-w-2xl mx-auto animate-fade-in pt-1">
          {/* Header */}
          <div className="flex items-center justify-between h-10">
            <button
              onClick={() => navigate('/belajar')}
              className="flex items-center gap-1.5 text-sm font-semibold text-muted dark:text-[#A8A091] hover:text-ink dark:hover:text-[#F1ECE2] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t.common.back}</span>
            </button>
            <span className="eyebrow">{t.studySession.resultsTitle}</span>
            <div className="w-12" />
          </div>

          {/* Score */}
          {(() => {
            const userLvl = calculateUserLevel(effectiveXp, language);
            const missed = retryKotobaIds.size;
            const scoreTone =
              sessionAccuracy >= 80
                ? 'text-emerald-700 dark:text-emerald-400'
                : sessionAccuracy >= 50
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-rose-700 dark:text-rose-400';
            const firstTryLabel =
              language === 'my'
                ? 'ပထမအကြိမ်တွင် မှန်ကန်မှု'
                : language === 'en'
                ? 'correct on the first try'
                : 'benar di percobaan pertama';
            const missedLabel =
              missed === 0
                ? language === 'my'
                  ? 'အမှားမရှိပါ။ ကောင်းလိုက်တာ!'
                  : language === 'en'
                  ? 'No mistakes. Nicely done.'
                  : 'Tanpa salah. Mantap.'
                : language === 'my'
                ? `စကားလုံး ${missed} လုံးကို ပြန်လည်လေ့ကျင့်ခန်းတွင် အရင်ပြပါမည်။`
                : language === 'en'
                ? `${missed} word${missed > 1 ? 's' : ''} you missed will come back sooner in review.`
                : `${missed} kata yang sempat salah akan muncul lebih cepat di sesi ulang.`;
            // A diagnostic answers "is this level right for me?", so say it plainly.
            const levelName = track === 'JA' ? `JLPT ${currentLevel}` : formatCourseLevel(track, activeLevel, language);
            const verdict =
              studyMode !== 'diagnostic'
                ? null
                : sessionAccuracy >= 85
                ? language === 'my'
                  ? `${levelName} ကို ကောင်းကောင်း ကျွမ်းကျင်နေပြီ။ နောက်အဆင့်သို့ တက်ရန် စဉ်းစားပါ။`
                  : language === 'en'
                  ? `You already know most of ${levelName}. Consider moving up a level.`
                  : `Kamu sudah menguasai sebagian besar ${levelName}. Pertimbangkan naik ke level berikutnya.`
                : sessionAccuracy >= 50
                ? language === 'my'
                  ? `${levelName} သည် သင့်အတွက် သင့်တော်သော အဆင့် ဖြစ်သည်။ နေ့စဉ်သင်ခန်းစာများကို ဆက်လုပ်ပါ။`
                  : language === 'en'
                  ? `${levelName} is the right level for you. Keep going with the daily lessons.`
                  : `${levelName} pas untukmu. Lanjutkan pelajaran harian.`
                : language === 'my'
                ? `${levelName} သည် ယခုအချိန်တွင် ခက်နေနိုင်သည်။ အောက်အဆင့်မှ စတင်ရန် စဉ်းစားပါ။`
                : language === 'en'
                ? `${levelName} may be too hard for now. Consider starting one level lower.`
                : `${levelName} mungkin masih terlalu sulit. Pertimbangkan mulai dari satu level di bawahnya.`;
            return (
              <section className="pt-6 pb-6 border-b border-line dark:border-[#2D2A23]">
                <h1 className="font-display text-2xl font-semibold text-ink dark:text-[#F1ECE2]">
                  {studyMode === 'diagnostic'
                    ? t.studySession.diagnosticMode
                    : studyMode === 'exam'
                    ? t.studySession.examMode
                    : t.studySession.sessionFinished}
                </h1>
                <div className="mt-4 flex items-end gap-4">
                  <span className={`font-display text-6xl font-semibold leading-none tabular-nums ${scoreTone}`}>
                    {sessionAccuracy}%
                  </span>
                  <span className="pb-1 text-sm text-muted dark:text-[#A8A091] leading-snug">{firstTryLabel}</span>
                </div>
                {verdict && <p className="mt-3 text-[15px] font-semibold text-ink dark:text-[#F1ECE2]">{verdict}</p>}
                <p className="mt-3 text-sm text-ink/80 dark:text-[#F1ECE2]/80">{missedLabel}</p>

                <div className="mt-5">
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-semibold text-ink dark:text-[#F1ECE2]">
                      Lv. {userLvl.level} <span className="font-normal text-muted dark:text-[#A8A091]">· {userLvl.title}</span>
                    </span>
                    <span className="font-semibold text-ink dark:text-[#F1ECE2] tabular-nums">
                      <span className="marker">+{earnedXp} {t.common.exp}</span>
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 rounded-full bg-[#ECE4D6] dark:bg-[#26231D] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-amber-400 transition-[width] duration-700"
                      style={{ width: `${userLvl.progressPercent}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex justify-between text-xs text-muted dark:text-[#847C6E] tabular-nums">
                    <span>{userLvl.totalXp} {t.common.exp}</span>
                    <span>
                      {userLvl.xpInCurrentLevel} / {userLvl.xpNeededForNext} · {t.leaderboard.levelProgress}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setLeaderboardOpen(true)}
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink dark:text-[#F1ECE2] underline underline-offset-4 decoration-line dark:decoration-[#2D2A23] hover:decoration-amber-500 cursor-pointer"
                >
                  <Trophy className="w-4 h-4 text-amber-600" />
                  {t.studySession.viewLeaderboard}
                </button>
              </section>
            );
          })()}

          {/* Breakdown */}
          <section className="pt-6">
            <p className="eyebrow mb-1">{t.studySession.answerBreakdown(displayCards.length)}</p>
            <ul>
              {displayCards.map((card, idx) => {
                const rawKotoba = card.kotoba;
                const kotoba = rawKotoba ? localizeKotoba(rawKotoba, language) : null;
                const hadMistake = retryKotobaIds.has(card.kotoba.id);
                const matchedAnswers = answers.filter((a) => a.kotoba_id === card.kotoba.id);
                const lastAnswerForCard = matchedAnswers[matchedAnswers.length - 1];
                const seconds = ((lastAnswerForCard?.response_time_ms || 3500) / 1000).toFixed(1);

                return (
                  <li key={card.id || idx} className="border-b border-line dark:border-[#2D2A23] last:border-b-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (!kotoba) return;
                        if (track !== 'JA' || (kotoba as any)?.isCourseItem) {
                          setSelectedCourseItemForDetail({
                            id: kotoba.id,
                            target_text: (kotoba as any).target_text || kotoba.kanji,
                            romanization: (kotoba as any).romanization || kotoba.hiragana,
                            meaning: kotoba.meaning,
                            notes: kotoba.notes,
                            example_target: kotoba.example_sentence,
                            example_meaning: kotoba.example_sentence_meaning,
                            item_type: (kotoba as any).item_type || kotoba.part_of_speech,
                            track_code: track,
                            level_code: activeLevel,
                          });
                        } else {
                          setSelectedKotobaForDetail(kotoba);
                        }
                      }}
                      className="w-full flex items-center gap-3 py-3 text-left group cursor-pointer"
                      title={t.studySession.detailAndConjugation}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${hadMistake ? 'bg-amber-500' : 'bg-emerald-500'}`}
                      />
                      <span className="flex-1 min-w-0">
                        <span className="flex flex-wrap items-baseline gap-x-2 leading-relaxed">
                          <span className="font-jp font-semibold text-base text-ink dark:text-[#F1ECE2]">
                            {kotoba?.kanji || kotoba?.hiragana || card.correct_answer}
                          </span>
                          {kotoba?.kanji && (
                            <span className="text-xs text-muted dark:text-[#A8A091] font-jp truncate">{kotoba.hiragana}</span>
                          )}
                        </span>
                        <span className="block mt-1 text-xs text-muted dark:text-[#A8A091] truncate">
                          {kotoba?.meaning || card.correct_answer}
                        </span>
                      </span>
                      <span
                        className={`text-xs font-semibold shrink-0 tabular-nums ${
                          hadMistake ? 'text-amber-700 dark:text-amber-400' : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {hadMistake ? t.studySession.masteredAfterRetry(seconds) : t.studySession.correctWithTime(seconds)}
                      </span>
                      <ChevronRight className="w-4 h-4 text-muted/60 group-hover:text-ink dark:group-hover:text-[#F1ECE2] transition-colors shrink-0" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <div className="pt-6">
            <button
              onClick={() => navigate('/belajar')}
              className="w-full py-3.5 rounded-xl bg-ink text-paper dark:bg-[#F1ECE2] dark:text-[#12110E] font-semibold text-sm hover:opacity-90 transition-opacity cursor-pointer"
            >
              {t.studySession.backToDeckList}
            </button>
          </div>
        </div>

        {/* Kotoba & Course Detail Modals */}
        {track === 'JA' ? (
          <KotobaDetailModal
            kotoba={selectedKotobaForDetail}
            onClose={() => setSelectedKotobaForDetail(null)}
            onViewKanji={(char) => setSelectedKanjiChar(char)}
          />
        ) : (
          <CourseCardDetailModal
            item={selectedCourseItemForDetail}
            onClose={() => setSelectedCourseItemForDetail(null)}
            targetLanguage={targetLanguage}
            myLanguage={language}
            onAskAi={(prompt, display) => {
              setAiInitialPrompt(prompt);
              setAiInitialDisplay(display);
              setAiModalOpen(true);
            }}
          />
        )}

        {/* Kanji Detail Modal */}
        {selectedKanjiChar && (
          <KanjiDetailView
            character={selectedKanjiChar}
            onClose={() => setSelectedKanjiChar(null)}
          />
        )}

        {/* Tanya AI Modal */}
        <TanyaAiModal
          isOpen={aiModalOpen}
          onClose={() => setAiModalOpen(false)}
          initialPrompt={aiInitialPrompt}
          initialDisplayText={aiInitialDisplay}
        />

        {/* Leaderboard Modal */}
        <LeaderboardModal
          isOpen={leaderboardOpen}
          onClose={() => setLeaderboardOpen(false)}
        />
      </>
    );
  }

  // --- ACTIVE QUIZ SCREEN ---
  const currentPercent = Math.round((currentIndex / cards.length) * 100);
  const activeDeckTitle = deckTitle || `DAY ${deckId || '1'} ${currentLevel}`;

  const hintDetails = currentCard
    ? getCardHintDetails(currentCard, language, {
        hintMeaning: t.studySession.hintMeaning,
        hintReading: t.studySession.hintReading,
      })
    : null;

  const isAlphabetItem =
    currentCard?.direction === 'ALPHABET' ||
    (currentCard?.kotoba as any)?.item_type === 'ALPHABET';

  const hasKanji = (text?: string) => !!text && /[\u4e00-\u9faf]/.test(text);
  // On the Japanese course a question without kana/kanji is a meaning (shown smaller). Other courses always show the target word large.
  const questionIsJapanese = track !== 'JA' || /[\u3040-\u30ff\u4e00-\u9faf]/.test(currentCard?.question || '');

  const directionLabel = isAlphabetItem
    ? language === 'my'
      ? 'မှန်ကန်သော ဗျည်းအသံထွက်ကို ရွေးပါ'
      : language === 'en'
      ? 'Identify the Correct Consonant Sound'
      : 'Pilih Nama / Bunyi Konsonan yang Tepat'
    : currentCard?.direction === 'kanji_to_hiragana'
    ? t.studySession.pickHiragana
    : currentCard?.direction === 'kanji_to_meaning'
    ? t.studySession.pickMeaning
    : hasKanji(currentCard?.correct_answer)
    ? t.studySession.pickKanji
    : t.studySession.pickWord;

  return (
    <>
      <div className="space-y-4 pb-28 max-w-md mx-auto">
        {/* Top Bar */}
        <div className="flex items-center justify-between pt-1 px-1">
          <button
            onClick={handleBack}
            className="flex items-center space-x-1.5 text-xs font-bold text-[#44403C] hover:text-[#1E1B18] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="font-mincho text-sm">{t.common.back}</span>
          </button>

           <span className="text-base font-bold font-mincho text-[#1E1B18]">
             {studyMode === 'exam' ? t.studySession.examMode : studyMode === 'diagnostic' ? t.studySession.diagnosticMode : t.studySession.pageTitle}
          </span>

          {/* Progress percent & deck tag */}
          <div className="text-right flex flex-col items-end">
            <div className="w-20 bg-[#E4DBCC] h-1.5 rounded-full overflow-hidden mb-1 dark:bg-slate-800/60">
              <div
                className="bg-amber-500 h-full rounded-full transition-all duration-300"
                style={{ width: `${currentPercent}%` }}
              />
            </div>
            <div className="flex items-center space-x-1.5">
              {currentIndex > 0 && (
                <button
                  onClick={handleRestartSession}
                  title={t.studySession.restart}
                  className="text-[12px] text-[#A8A29E] hover:text-stone-700 underline cursor-pointer"
                >
                  {t.studySession.restart}
                </button>
              )}
              <span className="text-[12px] font-bold text-[#1E1B18] leading-none">
                {currentPercent}%
              </span>
            </div>
            <span className="text-[12px] text-[#A8A29E] uppercase leading-tight font-medium">
              {activeDeckTitle}
            </span>
          </div>
        </div>

        {/* Resumed session toast banner */}
        {resumedToast && (
          <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium px-3 py-1.5 rounded-xl flex items-center justify-between animate-fade-in shadow-2xs dark:bg-amber-950/40 dark:border-amber-800/50 dark:text-amber-300">
            <div className="flex items-center space-x-1.5">
              <RotateCcw className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>{resumedToast}</span>
            </div>
            <button
              onClick={() => setResumedToast(null)}
              className="text-amber-500 hover:text-amber-800 ml-2 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Main Question Container Card */}
        <div className="rounded-2xl p-6 sm:p-7 text-center relative border border-line shadow-xs space-y-3 bg-surface dark:bg-[#1B1915] dark:border-[#2D2A23]">
          {/* Top Tag / Pill */}
          <div className="flex items-center justify-between">
            <span className="eyebrow">
              {track !== 'JA' ? t.studySession.newItemBadge : t.studySession.newKotobaBadge}
            </span>

            <span className="text-xs font-semibold text-muted dark:text-[#A8A091] tabular-nums">
              {currentIndex + 1} / {cards.length}
            </span>
          </div>

          {/* Center Huge Question Word */}
          <div className="py-2">
            {/* Japanese words are shown large; a meaning used as the question is a phrase, so it is
                set smaller (and shrinks further when long) instead of filling the card. */}
            <h1
              className={`font-bold text-[#1E1B18] select-none ${
                questionIsJapanese
                  ? 'text-4xl sm:text-5xl font-jp tracking-wide leading-[1.35]'
                  : (currentCard?.question?.length || 0) > 36
                  ? 'text-xl sm:text-2xl leading-snug'
                  : 'text-2xl sm:text-3xl leading-snug'
              }`}
            >
              {currentCard?.question}
            </h1>
            {currentCard?.kotoba?.hiragana &&
              currentCard.kotoba.hiragana !== currentCard.question &&
              currentCard.direction !== 'kanji_to_hiragana' &&
              questionIsJapanese &&
              !isAlphabetItem && (
              <p className="text-sm font-medium text-muted dark:text-[#A8A091] font-jp mt-2">
                {currentCard.kotoba.hiragana}
              </p>
            )}
            {/* The audio must be the Japanese word. When the question is a meaning, playing it with a
                Japanese voice is garbled (and would give the answer away), so it appears after answering. */}
            {(questionIsJapanese || isAnswered) && (
            <div className="flex items-center justify-center space-x-2 mt-2.5">
              <button
                type="button"
                onClick={() =>
                  playUniversalAudio(
                    (questionIsJapanese ? currentCard?.question : currentCard?.correct_answer) || '',
                    targetLanguage
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-line dark:border-[#2D2A23] text-xs font-semibold text-ink dark:text-[#F1ECE2] hover:bg-paper dark:hover:bg-[#12110E] transition-colors cursor-pointer active:scale-95"
                title="Dengarkan Pengucapan / Listen"
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>Audio</span>
              </button>
            </div>
            )}
            <p className="text-xs text-[#78716C] mt-2 font-medium">
              {directionLabel}
            </p>
          </div>

          {/* Hint & Tanya AI Action Buttons */}
           {!isExamMode && <div className="flex items-center justify-center space-x-2">
            <button
              onClick={() => setShowHint(!showHint)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-line dark:border-[#2D2A23] text-xs font-semibold text-ink dark:text-[#F1ECE2] hover:bg-paper dark:hover:bg-[#12110E] transition-colors cursor-pointer active:scale-95" aria-expanded={showHint}
            >
              <Lightbulb className="w-3.5 h-3.5 text-amber-600" />
              <span>{t.studySession.hint}</span>
            </button>

            <button
              onClick={handleAskAiAboutCurrent}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-line dark:border-[#2D2A23] text-xs font-semibold text-ink dark:text-[#F1ECE2] hover:bg-paper dark:hover:bg-[#12110E] transition-colors cursor-pointer active:scale-95"
            >
              <MessageCircleQuestion className="w-3.5 h-3.5" />
              <span>{t.studySession.askAi}</span>
            </button>
           </div>}

          {/* Expanded Rich Amber Hint Box */}
          {(showHint || isAnswered) && !isExamMode && hintDetails && (
            <div className="mt-3 pt-4 border-t border-line dark:border-[#2D2A23] text-left text-xs animate-fade-in space-y-3">
              {/* Hint Title Header */}
              <div className="eyebrow flex items-center gap-1.5">
                <Lightbulb className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>{t.studySession.hintTitle}</span>
              </div>

              {/* Primary Clue: Meaning for reading quiz, or Reading for meaning quiz */}
              {hintDetails.primaryClue?.value && (
                <div className="rounded-lg bg-amber-100/60 dark:bg-amber-950/30 px-3 py-2">
                  <span className="text-xs font-semibold text-amber-800 dark:text-amber-300 block mb-0.5">
                    {hintDetails.primaryClue.label}
                  </span>
                  <span className="font-semibold text-ink dark:text-[#F1ECE2] text-base leading-snug block">
                    {hintDetails.primaryClue.value}
                  </span>
                </div>
              )}

              {/* Context: Example Sentence & Translation */}
              {hintDetails.exampleSentence && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-muted dark:text-[#A8A091] flex items-center justify-between">
                    <div className="flex items-center space-x-1">
                      <BookOpen className="w-3 h-3 text-amber-600 shrink-0" />
                      <span>{t.studySession.hintExample}</span>
                    </div>
                    {/* Natural Audio Button for Example Sentence */}
                    <button
                      type="button"
                      onClick={() => playUniversalAudio(hintDetails.exampleSentence || '', targetLanguage, 1.0)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-line dark:border-[#2D2A23] text-ink dark:text-[#F1ECE2] text-xs font-semibold hover:bg-paper dark:hover:bg-[#12110E] transition-colors cursor-pointer"
                      title="Dengarkan Contoh Kalimat / Listen Natural Audio"
                    >
                      <Volume2 className="w-3 h-3 shrink-0" />
                      <span>Audio</span>
                    </button>
                  </div>
                  <p className="font-jp text-lg sm:text-xl text-[#1E1B18] dark:text-stone-100 font-medium leading-loose">
                    {hintDetails.exampleSentence}
                  </p>
                  {hintDetails.exampleTranslation && (
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm text-[#57534E] dark:text-stone-300 leading-normal italic">
                        "{hintDetails.exampleTranslation}"
                      </p>
                      <button
                        type="button"
                        onClick={() => playUniversalAudio(hintDetails.exampleTranslation || '', language, 1.0)}
                        className="p-1 rounded-full text-amber-700 hover:bg-amber-100/80 dark:hover:bg-amber-950/50 transition-colors shrink-0 cursor-pointer"
                        title="Dengarkan Terjemahan / Listen Translation"
                      >
                        <Volume2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Tags: Part of speech and Kanji clues */}
              {(hintDetails.partOfSpeech || (hintDetails.kanjiClues && hintDetails.kanjiClues.length > 0)) && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-sm">
                  {hintDetails.partOfSpeech && (
                    <div className="flex items-center space-x-1 text-amber-900 bg-amber-100/70 px-2 py-0.5 rounded-md border border-amber-200/70 dark:bg-amber-950/40 dark:border-amber-800/50 dark:text-amber-300">
                      <span className="font-bold text-amber-800">{t.studySession.hintPartOfSpeech}:</span>
                      <span>{hintDetails.partOfSpeech}</span>
                    </div>
                  )}
                  {hintDetails.kanjiClues && hintDetails.kanjiClues.length > 0 && (
                    <div className="flex items-center space-x-1 text-amber-900 bg-amber-100/70 px-2 py-0.5 rounded-md border border-amber-200/70 dark:bg-amber-950/40 dark:border-amber-800/50 dark:text-amber-300">
                      <span className="font-bold text-amber-800">{t.studySession.hintKanjiClue}:</span>
                      <span>
                        {hintDetails.kanjiClues.map((kc) => `${kc.char}${kc.meaning ? ` (${kc.meaning})` : ''}`).join(', ')}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Extra Notes if any */}
              {hintDetails.notes && (
                <p className="text-xs text-[#78716C] italic pt-1 border-t border-amber-200/40">
                  {hintDetails.notes}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Numbered Choices List 1, 2, 3, 4 */}
        <div className="space-y-2.5">
          {currentCard?.choices
            .filter((choice) => {
              if (choice === currentCard.correct_answer) return true;
              return choice.trim().toLowerCase() !== currentCard.question.trim().toLowerCase();
            })
            .map((choice, i) => {
            const choiceNumber = i + 1;
            const isSelected = selectedChoice === choice;
            const isCorrectAnswer = choice === currentCard.correct_answer;
            const isWrongSelected = isAnswered && isSelected && !isCorrectAnswer;
            const isHighlightedCorrect = isAnswered && isCorrectAnswer;

             return (
              <button
                key={choice + i}
                disabled={isAnswered}
                onClick={() => handleSelectChoice(choice)}
                className={`w-full py-3.5 px-4 rounded-2xl text-left font-medium text-sm transition-all border flex items-center justify-between active:scale-[0.99] cursor-pointer ${
                  isHighlightedCorrect
                    ? 'border-2 border-emerald-500 bg-emerald-50 text-emerald-900 font-bold shadow-xs dark:bg-emerald-950/40 dark:text-emerald-300'
                    : isWrongSelected
                    ? 'border-2 border-rose-500 bg-rose-50 text-rose-900 font-bold shadow-xs dark:bg-rose-950/40 dark:text-rose-300'
                    : isAnswered
                    ? 'bg-white/60 border-[#E4DBCC] text-[#A8A29E] opacity-60 dark:bg-[#1B1915] dark:border-[#2D2A23]'
                    : 'bg-white hover:bg-[#F5F0E7] border-[#E4DBCC] text-[#1E1B18] shadow-2xs dark:bg-[#1B1915] dark:border-[#2D2A23] dark:text-slate-100'
                }`}
              >
                <div className="flex items-center space-x-3.5">
                  <span
                    className={`w-5 text-center text-xs font-bold ${
                      isHighlightedCorrect
                        ? 'text-emerald-700'
                        : isWrongSelected
                        ? 'text-rose-700'
                        : 'text-[#A8A29E]'
                    }`}
                  >
                    {choiceNumber}
                  </span>
                  <span
                    className={`font-jp text-sm sm:text-base ${
                      isHighlightedCorrect
                        ? 'text-emerald-800'
                        : isWrongSelected
                        ? 'text-rose-800'
                        : 'text-[#1E1B18]'
                    }`}
                  >
                    {choice}
                  </span>
                </div>

                {/* Right Badge Icon */}
                {isHighlightedCorrect && (
                  <div className="flex items-center space-x-1.5 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-xs font-bold dark:bg-emerald-950/40 dark:text-emerald-300">
                    <Check className="w-3.5 h-3.5" />
                    <span className="text-[12px]">{t.studySession.correctBadge}</span>
                  </div>
                )}
                {isWrongSelected && (
                  <div className="flex items-center space-x-1.5 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-xs font-bold dark:bg-rose-950/40 dark:text-rose-300">
                    <X className="w-3.5 h-3.5" />
                    <span className="text-[12px]">{t.studySession.yourPickBadge}</span>
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Detailed Correction Callout when Wrong */}
        {isAnswered && !isLastAnswerCorrect && currentCard && (
          <div className="p-3.5 bg-rose-50/80 border border-rose-200/90 rounded-2xl space-y-2 animate-fade-in shadow-2xs dark:bg-rose-950/40 dark:border-rose-800/50">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2 text-rose-800">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span className="text-xs font-bold">{t.studySession.correctionTitle}</span>
              </div>
              <div className="flex items-center space-x-1.5">
                <button
                  onClick={() => {
                    if (!currentCard?.kotoba) return;
                    const k = currentCard.kotoba;
                    if (track !== 'JA' || (k as any)?.isCourseItem) {
                      setSelectedCourseItemForDetail({
                        id: k.id,
                        target_text: (k as any).target_text || k.kanji,
                        romanization: (k as any).romanization || k.hiragana,
                        meaning: k.meaning,
                        notes: k.notes,
                        example_target: k.example_sentence,
                        example_meaning: k.example_sentence_meaning,
                        item_type: (k as any).item_type || k.part_of_speech,
                        track_code: track,
                        level_code: activeLevel,
                      });
                    } else {
                      setSelectedKotobaForDetail(k);
                    }
                  }}
                  className="inline-flex items-center space-x-1 text-[12px] font-bold text-stone-700 bg-white hover:bg-stone-50 px-2 py-0.5 rounded-full border border-stone-200 shadow-2xs transition-colors cursor-pointer dark:bg-[#1B1915] dark:border-slate-700 dark:text-slate-200"
                >
                  <BookOpen className="w-3 h-3 text-stone-600" />
                  <span>{t.studySession.detailAndConjugation}</span>
                </button>
                <button
                  onClick={handleAskAiWhyWrong}
                  className="inline-flex items-center space-x-1 text-[12px] font-bold text-indigo-700 bg-white hover:bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-200 shadow-2xs transition-colors cursor-pointer dark:bg-[#1B1915] dark:border-indigo-800/50 dark:text-indigo-300"
                >
                  <MessageCircleQuestion className="w-3 h-3 text-indigo-600" />
                  <span>{t.studySession.askAi}</span>
                </button>
              </div>
            </div>

            <div className="text-xs text-rose-950 space-y-1">
              <p>
                {t.studySession.correctAnswerLabel}{' '}
                <span className="font-bold font-jp text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded-md border border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-800/50 dark:text-emerald-300">
                  {currentCard.correct_answer}
                </span>
              </p>
              <p className="text-xs text-[#57534E] leading-relaxed">
                {t.studySession.meaningLabel} <span className="font-semibold">{currentCard.kotoba.meaning}</span>
              </p>
               {hintDetails?.partOfSpeech && (
                 <p className="text-xs text-[#78716C] bg-white/70 p-2 rounded-xl border border-rose-100 flex items-center space-x-1 dark:bg-[#1B1915] dark:border-rose-800/50">
                   <span className="font-bold text-[#57534E]">{t.studySession.hintPartOfSpeech}:</span>
                   <span>{hintDetails.partOfSpeech}</span>
                 </p>
               )}
            </div>
          </div>
        )}
      </div>

      {/* Sticky Bottom Feedback Bar */}
      {isAnswered && (
        <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E4DBCC] shadow-lg animate-slide-up dark:bg-[#1B1915] dark:border-[#2D2A23]">
          <div className="max-w-md mx-auto px-4 py-3 flex items-center justify-between">
            <div>
              {isLastAnswerCorrect ? (
                <div className="flex items-center space-x-1.5 text-sm font-bold text-emerald-700">
                  <Check className="w-4 h-4" />
                  <span>{t.studySession.bottomCorrect}</span>
                </div>
              ) : (
                <div className="flex items-center space-x-1.5 text-sm font-bold text-rose-700">
                  <X className="w-4 h-4" />
                  <span>{t.studySession.bottomWrong}</span>
                </div>
              )}
            </div>

            <button
              onClick={handleNext}
              className="py-2.5 px-6 bg-[#1E1B18] hover:bg-black active:scale-95 text-white font-bold rounded-xl text-xs sm:text-sm flex items-center space-x-1 shadow-md transition-all cursor-pointer"
            >
              <span>{t.studySession.nextBtn}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Kotoba & Course Detail Modals */}
      {track === 'JA' ? (
        <KotobaDetailModal
          kotoba={selectedKotobaForDetail}
          onClose={() => setSelectedKotobaForDetail(null)}
          onViewKanji={(char) => setSelectedKanjiChar(char)}
        />
      ) : (
        <CourseCardDetailModal
          item={selectedCourseItemForDetail}
          onClose={() => setSelectedCourseItemForDetail(null)}
          targetLanguage={targetLanguage}
          myLanguage={language}
          onAskAi={(prompt, display) => {
            setAiInitialPrompt(prompt);
            setAiInitialDisplay(display);
            setAiModalOpen(true);
          }}
        />
      )}

      {/* Kanji Detail Modal */}
      {selectedKanjiChar && (
        <KanjiDetailView
          character={selectedKanjiChar}
          onClose={() => setSelectedKanjiChar(null)}
        />
      )}

      {/* Tanya AI Modal */}
      <TanyaAiModal
        isOpen={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        initialPrompt={aiInitialPrompt}
        initialDisplayText={aiInitialDisplay}
      />

      {/* Leaderboard Modal */}
      <LeaderboardModal
        isOpen={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
      />
    </>
  );
};
