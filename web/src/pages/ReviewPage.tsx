import React, { useEffect, useMemo, useRef, useState } from 'react';
import { reviewApi, deckApi, progressApi, courseApi, studyApi } from '@/services/api';
import type { QuizCard, QuizAnswer, ReviewStats, Kotoba } from '@/types';
import { rateByTime } from '@/utils';
import { Play, Check, X, ArrowLeft, BookOpen, Zap, ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '@/stores/languageStore';
import { localizeQuizCard, localizeKotoba } from '@/locales/vocabularyTranslations';
import { KotobaDetailModal } from '@/components/KotobaDetailModal';
import { KanjiDetailView } from '@/components/KanjiDetailView';
import { useMistakesStore } from '@/stores/mistakesStore';
import { useAuthStore } from '@/stores/authStore';
import { recordReviewCompletion, getUserKey, mergeDeckProgress, mergeTrackDeckProgress, cacheTrackXp, getTrackUserXp } from '@/utils/userProgressHelper';
import { useCourseStore } from '@/stores/courseStore';
import { formatCourseLevel, levelBelongsToTrack } from '@/utils/courseLevel';
import { calculateUserLevel } from '@/utils/levelHelper';


function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

export const ReviewPage: React.FC = () => {
  const navigate = useNavigate();
  const { t, language } = useTranslation();
  const jlptLevel = useAuthStore((state) => state.currentLevel || state.user?.current_level || 'N2');
  const activeTrack = useCourseStore((state) => state.activeTrack) || 'JA';
  const activeLevel = useCourseStore((state) => state.activeLevel);
  const isCourseTrack = activeTrack !== 'JA';
  const currentLevel = isCourseTrack ? formatCourseLevel(activeTrack, activeLevel, language) || activeTrack : jlptLevel;
  const [stats, setStats] = useState<ReviewStats | null>(null);
  const [queue, setQueue] = useState<QuizCard[]>([]);
  const [isReviewing, setIsReviewing] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<QuizAnswer[]>([]);
  const answersRef = useRef<QuizAnswer[]>([]);
  const reviewSessionStartTimeRef = useRef<number>(Date.now());
  const [cardStartTime, setCardStartTime] = useState<number>(Date.now());
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  // Reading is hidden while recalling a kanji word; one tap reveals it for the current card only.
  const [revealedIndex, setRevealedIndex] = useState<number | null>(null);
  const [isFinished, setIsFinished] = useState(false);
  const [earnedXp, setEarnedXp] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  // Detail Modal State
  const [activeKotoba, setActiveKotoba] = useState<Kotoba | null>(null);
  const [activeKanjiChar, setActiveKanjiChar] = useState<string | null>(null);
  const mistakes = useMistakesStore((state) => state.mistakes);
  const weakWords = useMemo(
    () =>
      mistakes
        .filter((m) => levelBelongsToTrack(m.level, activeTrack))
        .sort((a, b) => b.count - a.count || b.timestamp - a.timestamp)
        .slice(0, 5),
    [mistakes, activeTrack]
  );

  useEffect(() => {
    async function loadData() {
      // The server SRS queue only holds Japanese kotoba; other courses review from their own decks.
      if (isCourseTrack) {
        setStats(null);
        setQueue([]);
        setLoading(false);
        return;
      }
      try {
        const [statsRes, queueRes] = await Promise.all([
          reviewApi.getStats(),
          reviewApi.getQueue(language),
        ]);
        if (statsRes?.data) {
          setStats(statsRes.data);
        }
        const rawQueue = queueRes.data || [];
        const sanitizedQueue = rawQueue.filter((card) => {
          if (!card || !card.question || !card.correct_answer) return false;
          return card.question.trim().toLowerCase() !== card.correct_answer.trim().toLowerCase();
        });
        setQueue(sanitizedQueue);
      } catch (err) {
        console.error('Error loading review queue', err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [language, isCourseTrack]);

  const [loadingRecent, setLoadingRecent] = useState(false);

  const startRecentPractice = async () => {
    setLoadingRecent(true);
    try {
      if (isCourseTrack) {
        const decksRes = await courseApi.getDecks(activeTrack, activeLevel, language);
        const userKey = getUserKey(useAuthStore.getState().user);
        const decks = mergeTrackDeckProgress(
          (decksRes?.data || []).map((cd: any) => ({ id: cd.id, deck_id: cd.id, progress_percent: cd.progress_percent || 0 })),
          userKey,
          activeTrack
        );
        const started = decks.filter((d) => (d.progress_percent || 0) > 0);
        const pickedDecks = (started.length > 0 ? started : decks).slice(0, 3);
        const cardResults = await Promise.allSettled(
          pickedDecks.map((d) => courseApi.getCards(activeTrack, d.id, language))
        );
        const courseCards: QuizCard[] = cardResults
          .flatMap((r) => (r.status === 'fulfilled' ? r.value?.data || [] : []))
          .filter((c) => c.meaning && c.meaning.trim().toLowerCase() !== c.target_text.trim().toLowerCase())
          .map((c) => ({
            id: `course_${c.id}`,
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
              jlpt_level: (activeLevel || activeTrack) as any,
              part_of_speech: c.item_type || 'vocab',
              example_sentence: c.example_sentence,
              example_sentence_meaning: c.example_meaning,
              notes: c.notes,
              isCourseItem: true,
              track_code: activeTrack,
            } as any,
          }));
        const practiceCards = shuffle(courseCards).slice(0, 20);
        if (practiceCards.length > 0) {
          setQueue(practiceCards);
          setIsReviewing(true);
          setCurrentIndex(0);
          setAnswers([]);
          answersRef.current = [];
          setSelectedChoice(null);
          setIsAnswered(false);
          setIsFinished(false);
          setCardStartTime(Date.now());
          reviewSessionStartTimeRef.current = Date.now();
        }
        return;
      }
      const res = await progressApi.getDeckProgress();
      const rawDecks = res?.data || [];
      const userKey = getUserKey(useAuthStore.getState().user);
      const merged = mergeDeckProgress(rawDecks, userKey);
      const levelDecks = merged.filter((d) => d.jlpt_level === currentLevel);
      const targetDeck = levelDecks.find((d) => (d.progress_percent || 0) > 0) || levelDecks[0];
      const targetDeckId = targetDeck ? targetDeck.deck_id : 1;

      const cardsRes = await deckApi.getCards(targetDeckId, language);
      const practiceCards = (cardsRes?.data || []).slice(0, 20);
      if (practiceCards.length > 0) {
        setQueue(practiceCards);
        setIsReviewing(true);
        setCurrentIndex(0);
        setAnswers([]);
        answersRef.current = [];
        setSelectedChoice(null);
        setIsAnswered(false);
        setIsFinished(false);
        setCardStartTime(Date.now());
        reviewSessionStartTimeRef.current = Date.now();
      }
    } catch (err) {
      console.error('Failed to load recent deck cards for review', err);
    } finally {
      setLoadingRecent(false);
    }
  };

  const startReviewSession = () => {
    if (queue.length > 0) {
      setIsReviewing(true);
      setCurrentIndex(0);
      setAnswers([]);
      answersRef.current = [];
      setSelectedChoice(null);
      setIsAnswered(false);
      setIsFinished(false);
      setCardStartTime(Date.now());
      reviewSessionStartTimeRef.current = Date.now();
      return;
    }
    if (weakWords.length > 0) {
      startWeaknessReview();
      return;
    }
    void startRecentPractice();
  };

  const startWeaknessReview = () => {
    if (weakWords.length === 0) return;

    const poolMeanings = [
      'pembedaan ; pemisahan',
      'merebus lama hingga meresap',
      'kewalahan, menguasai secara mutlak',
      'memberitahukan, mengabarkan',
      'tenggelam, terbengkalai',
      'seperti biasa, sama saja',
      'merasakan, menikmati',
      'tidak jelas, ambigu',
    ];
    const poolReadings = ['にこむ', 'くべつ', 'あっとう', 'つげる', 'しずむ', 'あいかわらず', 'あじわう', 'あいまい'];

    if (isCourseTrack) {
      const answerPool = weakWords.map((w) => w.correctAnswer);
      const courseWeakCards: QuizCard[] = weakWords.map((m, idx) => {
        const distractors = answerPool.filter(
          (a) => a !== m.correctAnswer && a.trim().toLowerCase() !== m.kanji.trim().toLowerCase()
        );
        const choices = shuffle(
          Array.from(new Set([m.correctAnswer, m.wrongAnswer, ...distractors]))
            .filter((c) => c && c.trim().toLowerCase() !== m.kanji.trim().toLowerCase())
            .slice(0, 4)
        );
        return {
          id: `weak_${m.id}_${idx}`,
          kotoba_id: m.kotobaId as any,
          question: m.kanji,
          correct_answer: m.correctAnswer,
          choices: choices.includes(m.correctAnswer) ? choices : [m.correctAnswer, ...choices].slice(0, 4),
          direction: 'vocab',
          kotoba: {
            id: m.kotobaId || idx + 9100,
            kanji: m.kanji,
            hiragana: m.hiragana,
            meaning: m.meaning,
            jlpt_level: m.level as any,
            part_of_speech: '',
            isCourseItem: true,
            track_code: activeTrack,
          } as any,
        };
      });
      setQueue(courseWeakCards);
      setIsReviewing(true);
      setCurrentIndex(0);
      setAnswers([]);
      answersRef.current = [];
      setSelectedChoice(null);
      setIsAnswered(false);
      setIsFinished(false);
      setCardStartTime(Date.now());
      reviewSessionStartTimeRef.current = Date.now();
      return;
    }

    const weakCards: QuizCard[] = weakWords.map((m, idx) => {
      const kotobaObj: Kotoba = {
        id: m.kotobaId || (idx + 9100),
        kanji: m.kanji,
        hiragana: m.hiragana,
        meaning: m.meaning,
        jlpt_level: (m.level as any) || 'N2',
        part_of_speech: '',
      };
      const localized = localizeKotoba(kotobaObj, language);
      const isReading = m.correctAnswer === m.hiragana;
      const question = m.kanji || m.hiragana;
      const correctAnswer = isReading ? m.hiragana : localized.meaning;

      const distractorPool = isReading ? poolReadings : poolMeanings;
      const randomDistractors = distractorPool.filter((d) => d !== correctAnswer).slice(0, 3);
      const choices = Array.from(
        new Set([correctAnswer, m.wrongAnswer || randomDistractors[0] || '', ...randomDistractors])
      ).filter(Boolean).slice(0, 4);

      for (let i = choices.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [choices[i], choices[j]] = [choices[j]!, choices[i]!];
      }

      return {
        id: `weak_${m.id}_${idx}`,
        kotoba: localized,
        direction: isReading ? 'kanji_to_hiragana' : 'kanji_to_meaning',
        question,
        correct_answer: correctAnswer,
        choices,
      };
    });

    setQueue(weakCards);
    setIsReviewing(true);
    setCurrentIndex(0);
    setAnswers([]);
    answersRef.current = [];
    setSelectedChoice(null);
    setIsAnswered(false);
    setIsFinished(false);
    setCardStartTime(Date.now());
    reviewSessionStartTimeRef.current = Date.now();
  };

  const rawCurrentCard = queue[currentIndex];
  // Course cards arrive already localized from the server; only Japanese kotoba need client-side localization.
  const currentCard = rawCurrentCard
    ? (rawCurrentCard.kotoba as any)?.isCourseItem
      ? rawCurrentCard
      : localizeQuizCard(rawCurrentCard, language)
    : null;

  const handleSelectChoice = (choice: string) => {
    if (isAnswered || !currentCard) return;

    const responseTimeMs = Date.now() - cardStartTime;
    const isCorrect = choice === currentCard.correct_answer;
    const rating = rateByTime(responseTimeMs, isCorrect);

    if (isCorrect) {
      useMistakesStore.getState().resolveMistake(currentCard.kotoba.kanji || currentCard.kotoba.hiragana);
    } else if (isCourseTrack) {
      // Courses have no server-side SRS: the weak-word list is what brings a miss back.
      useMistakesStore.getState().recordMistake({
        kotobaId: currentCard.kotoba.id,
        kanji: currentCard.kotoba.kanji || currentCard.question,
        hiragana: currentCard.kotoba.hiragana,
        meaning: currentCard.kotoba.meaning,
        level: activeLevel,
        wrongAnswer: choice,
        correctAnswer: currentCard.correct_answer,
      });
    }

    const answer: QuizAnswer = {
      card_id: currentCard.id,
      kotoba_id: currentCard.kotoba.id,
      selected_answer: choice,
      correct_answer: currentCard.correct_answer,
      is_correct: isCorrect,
      response_time_ms: responseTimeMs,
      rating,
    };

    setSelectedChoice(choice);
    setIsAnswered(true);
    answersRef.current.push(answer);
    setAnswers((prev) => [...prev, answer]);
  };

  const handleNext = async () => {
    if (currentIndex < queue.length - 1) {
      setCurrentIndex((prev) => prev + 1);
      setSelectedChoice(null);
      setIsAnswered(false);
      setCardStartTime(Date.now());
    } else {
      const finalAnswers = answersRef.current.length > 0 ? answersRef.current : answers;
      const initialCalculatedXp = finalAnswers.filter((a) => a.is_correct).length * 15;
      setEarnedXp(initialCalculatedXp);
      setIsFinished(true);
      try {
        const user = useAuthStore.getState().user;
        const userKey = getUserKey(user);
        recordReviewCompletion(userKey, finalAnswers.length, Date.now() - reviewSessionStartTimeRef.current);
      } catch {}
      if (isCourseTrack) {
        // Course item ids are not Japanese kotoba ids, so they must not reach the JLPT SRS
        // endpoint. Record the review as a deck-less session (deck_id 0) so the XP and streak
        // land on this course's own stats instead of the Japanese total.
        const correct = finalAnswers.filter((a) => a.is_correct).length;
        try {
          const res = await studyApi.submitSession({
            deck_id: 0,
            track_code: activeTrack,
            total_cards: finalAnswers.length,
            correct_count: correct,
            accuracy_percent: finalAnswers.length ? Math.round((correct / finalAnswers.length) * 100) : 0,
            total_time_ms: Date.now() - reviewSessionStartTimeRef.current,
            xp_gained: initialCalculatedXp,
            answers: [],
          });
          const totalAfter = Number((res?.data as { total_xp?: number } | undefined)?.total_xp || 0);
          if (totalAfter > 0) cacheTrackXp(getUserKey(useAuthStore.getState().user), activeTrack, totalAfter);
        } catch (err) {
          console.error('Failed to record course review', err);
        }
        return;
      }
      try {
        const res = await reviewApi.submitReview(finalAnswers);
        const serverXp = Number(res?.data?.xp_gained || 0);
        const addedXp = serverXp > 0 ? serverXp : initialCalculatedXp;
        setEarnedXp(addedXp);
        useAuthStore.setState((state) => {
          if (!state.user) return state;
          return {
            ...state,
            user: {
              ...state.user,
              total_xp: (state.user.total_xp || 0) + addedXp,
            },
          };
        });
        await useAuthStore.getState().fetchUser();
      } catch (err) {
        console.error('Failed to submit reviews', err);
        setEarnedXp(initialCalculatedXp);
        useAuthStore.setState((state) => {
          if (!state.user) return state;
          return {
            ...state,
            user: {
              ...state.user,
              total_xp: (state.user.total_xp || 0) + initialCalculatedXp,
            },
          };
        });
      }
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center text-[#78716C] text-xs">{t.review.preparing}</div>
      </div>
    );
  }

  // --- REVIEW ACTIVE QUIZ ---
  if (isReviewing && !isFinished) {
    const progressPercent = queue.length > 0 ? Math.round(((currentIndex + 1) / queue.length) * 100) : 0;

    return (
      <div className="space-y-5 pb-24 max-w-md mx-auto animate-fade-in">
        <div className="flex items-center justify-between pt-1">
          <button
            onClick={() => setIsReviewing(false)}
            className="flex items-center space-x-1.5 text-xs font-bold text-[#57534E] hover:text-[#1E1B18] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t.review.exitReview}</span>
          </button>
          <span className="text-xs font-bold text-[#78716C]">
            {currentIndex + 1} / {queue.length}
          </span>
          <span className="text-[12px] font-bold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-full border border-indigo-100 dark:bg-indigo-950/40 dark:border-indigo-800/50 dark:text-indigo-300">
             {t.common.spacedReview}
          </span>
        </div>

        <div className="w-full bg-[#E4DBCC] h-1.5 rounded-full overflow-hidden dark:bg-slate-800/60">
          <div
            className="bg-indigo-600 h-full transition-all duration-300 rounded-full"
            style={{ width: `${progressPercent}%` }}
          />
        </div>

        <div className="card-washi rounded-2xl p-8 text-center space-y-2 min-h-[170px] flex flex-col justify-center border border-[#E4DBCC] shadow-xs">
          <span className="text-[12px] font-bold text-[#A8A29E] uppercase tracking-wider">
            {t.review.whatIsMeaning}
          </span>
          <h1 className="text-4xl sm:text-5xl font-bold font-jp text-[#1E1B18] tracking-wide select-none">
            {currentCard?.question}
          </h1>
          {currentCard?.kotoba.hiragana && currentCard.kotoba.hiragana !== currentCard.question && (
            isAnswered || revealedIndex === currentIndex || !/[\u4e00-\u9faf]/.test(currentCard.question) ? (
              <p className="text-sm font-jp text-indigo-600 font-semibold">
                {currentCard.kotoba.hiragana}
              </p>
            ) : (
              <button
                type="button"
                onClick={() => setRevealedIndex(currentIndex)}
                className="mx-auto text-xs font-semibold text-muted underline underline-offset-2 hover:text-ink cursor-pointer py-1"
              >
                {language === 'my' ? 'ဖတ်နည်း ပြပါ' : language === 'en' ? 'Show reading' : 'Lihat cara baca'}
              </button>
            )
          )}
        </div>

        <div className="space-y-2.5">
          {currentCard?.choices
            .filter((choice) => {
              if (choice === currentCard.correct_answer) return true;
              return choice.trim().toLowerCase() !== currentCard.question.trim().toLowerCase();
            })
            .map((choice, i) => {
            const isSelected = selectedChoice === choice;
            const isCorrectAnswer = isAnswered && choice === currentCard.correct_answer;
            const isWrongSelected = isAnswered && isSelected && !isCorrectAnswer;

            return (
              <button
                key={choice + i}
                disabled={isAnswered}
                onClick={() => handleSelectChoice(choice)}
                className={`w-full p-4 rounded-xl text-left font-medium text-xs sm:text-sm transition-all border flex items-center justify-between cursor-pointer ${
                  isCorrectAnswer
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-900 font-bold shadow-xs dark:bg-emerald-950/40 dark:text-emerald-300'
                    : isWrongSelected
                    ? 'bg-rose-50 border-rose-400 text-rose-900 shadow-xs dark:bg-rose-950/40 dark:text-rose-300'
                    : 'card-washi card-washi-hover text-[#292524] hover:bg-[#F5F0E7]'
                }`}
              >
                <span className="font-jp text-sm sm:text-base">{choice}</span>
                {isCorrectAnswer && <Check className="w-4 h-4 text-emerald-600 shrink-0" />}
                {isWrongSelected && <X className="w-4 h-4 text-rose-500 shrink-0" />}
              </button>
            );
          })}
        </div>

        {isAnswered && (
          <div className="space-y-2 pt-1 animate-slide-up">
            {/* View Word Detail Button */}
            {currentCard?.kotoba && (
              <button
                onClick={() => setActiveKotoba(currentCard.kotoba)}
                className="w-full py-2.5 bg-indigo-50/80 hover:bg-indigo-100/80 text-indigo-800 font-bold rounded-xl border border-indigo-200/80 transition-colors text-xs flex items-center justify-center space-x-1.5 cursor-pointer shadow-2xs dark:bg-indigo-950/40 dark:border-indigo-800/50 dark:text-indigo-300"
              >
                <BookOpen className="w-3.5 h-3.5 text-indigo-600" />
                <span>{t.review.openDetail}</span>
              </button>
            )}

            <button
              onClick={handleNext}
              className="w-full py-3.5 bg-[#1E1B18] hover:bg-black text-white font-bold rounded-xl shadow-md transition-all text-xs cursor-pointer active:scale-98"
            >
              {currentIndex < queue.length - 1 ? t.review.nextQuestion : t.review.finishReview}
            </button>
          </div>
        )}

        {/* Kotoba & Kanji Detail Modals */}
        <KotobaDetailModal
          kotoba={activeKotoba}
          onClose={() => setActiveKotoba(null)}
          onViewKanji={(char) => {
            setActiveKotoba(null);
            setActiveKanjiChar(char);
          }}
        />

        {activeKanjiChar && (
          <KanjiDetailView
            character={activeKanjiChar}
            onClose={() => setActiveKanjiChar(null)}
            onSelectKotoba={(k) => setActiveKotoba(k)}
          />
        )}
      </div>
    );
  }

  // --- REVIEW FINISHED ---
  if (isFinished) {
    const displayedAnswers = answersRef.current.length > 0 ? answersRef.current : answers;
    const total = queue.length > 0 ? queue.length : displayedAnswers.length;
    const correct = displayedAnswers.filter((a) => a.is_correct).length;
    const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;
    const user = useAuthStore.getState().user;
    // Course reviews earn XP on the course's own track, so show that track's level.
    const trackXp = isCourseTrack ? getTrackUserXp(user, activeTrack) : user?.total_xp ?? 0;
    const userLvl = calculateUserLevel(trackXp, language);
    const pick = (id: string, en: string, my: string) => (language === 'my' ? my : language === 'en' ? en : id);
    const scoreTone =
      accuracy >= 80
        ? 'text-emerald-700 dark:text-emerald-400'
        : accuracy >= 50
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-rose-700 dark:text-rose-400';
    const summary = isCourseTrack
      ? correct === total
        ? pick('Semua benar. Kata-kata ini sudah melekat.', 'All correct. These words are sticking.', 'အားလုံးမှန်ပါသည်။ စကားလုံးများ မှတ်မိနေပြီ။')
        : pick(
            `${total - correct} kata yang salah tetap ada di daftar ulang sampai kamu menjawabnya dengan benar.`,
            `${total - correct} missed word${total - correct > 1 ? 's stay' : ' stays'} on your review list until you get ${total - correct > 1 ? 'them' : 'it'} right.`,
            `မှားခဲ့သော စကားလုံး ${total - correct} လုံးကို မှန်အောင်ဖြေနိုင်သည်အထိ ပြန်လေ့ကျင့်စာရင်းတွင် ထားပါမည်။`
          )
      : t.review.completedDesc;

    return (
      <div className="max-w-md mx-auto pb-24 pt-4 animate-fade-in">
        <section className="pb-6 border-b border-line dark:border-[#2D2A23]">
          <p className="eyebrow">{currentLevel}</p>
          <h1 className="mt-1 font-display text-2xl font-semibold text-ink dark:text-[#F1ECE2]">{t.review.completedTitle}</h1>
          <div className="mt-4 flex items-end gap-4">
            <span className={`font-display text-6xl font-semibold leading-none tabular-nums ${scoreTone}`}>{accuracy}%</span>
            <span className="pb-1 text-sm text-muted dark:text-[#A8A091] leading-snug">
              {pick(`${correct} dari ${total} benar`, `${correct} of ${total} correct`, `${total} ခုတွင် ${correct} ခု မှန်`)}
            </span>
          </div>
          <p className="mt-3 text-sm text-ink/80 dark:text-[#F1ECE2]/80">{summary}</p>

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
              <div className="h-full rounded-full bg-amber-400 transition-[width] duration-700" style={{ width: `${userLvl.progressPercent}%` }} />
            </div>
            <p className="mt-1.5 text-xs text-muted dark:text-[#A8A091] tabular-nums">
              {userLvl.totalXp} {t.common.exp} · {userLvl.progressPercent}% {pick('menuju level berikutnya', 'to the next level', 'နောက်အဆင့်သို့')}
            </p>
          </div>
        </section>

        <button
          onClick={() => {
            setIsReviewing(false);
            setIsFinished(false);
            navigate('/');
          }}
          className="mt-6 w-full h-12 rounded-xl font-semibold text-[15px] text-white bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-300 dark:text-[#12110E] dark:hover:bg-indigo-200 transition-colors"
        >
          {t.review.backToDashboard}
        </button>
      </div>
    );
  }

  // --- OVERVIEW SCREEN ---
  return (
    <div className="space-y-7 pt-4 pb-24 max-w-md md:max-w-2xl mx-auto">
      <header>
        <p className="eyebrow">{t.review.subtitle}</p>
        <h1 className="font-display text-[2rem] leading-tight font-medium text-ink dark:text-[#F1ECE2] mt-1">{t.review.title}</h1>
      </header>

      <section>
        <p className="flex items-baseline gap-3">
          <span className="font-display text-6xl leading-none font-medium text-ink dark:text-[#F1ECE2] tabular-nums">{queue.length}</span>
          <span className="text-sm text-muted dark:text-[#A8A091]">{t.review.dueDesc}</span>
        </p>

        {queue.length === 0 && (
          <p className="mt-4 text-sm text-muted dark:text-[#A8A091] leading-relaxed">
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
              {language === 'id' ? 'Semua beres untuk hari ini. ' : language === 'en' ? 'All done for today. ' : 'ယနေ့အတွက် အားလုံး ပြီးပါပြီ။ '}
            </span>
            {language === 'id'
              ? 'Kata yang baru kamu pelajari akan muncul di sini mulai besok, saat waktunya diulang.'
              : language === 'en'
              ? 'Words you learned today will show up here from tomorrow, when they are due.'
              : 'ယနေ့ လေ့လာထားသော စကားလုံးများကို မနက်ဖြန်မှစ၍ ဤနေရာတွင် ပြန်နွှေးရပါမည်။'}
          </p>
        )}

        {queue.length > 0 ? (
          <button
            type="button"
            onClick={startReviewSession}
            className="mt-5 w-full h-12 bg-indigo-700 hover:bg-indigo-800 text-white dark:bg-indigo-300 dark:text-[#12110E] dark:hover:bg-indigo-200 font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 text-[15px]"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{t.review.startBtn} ({t.review.dueCards(queue.length)})</span>
          </button>
        ) : weakWords.length > 0 ? (
          <button
            type="button"
            onClick={startWeaknessReview}
            className="mt-5 w-full h-12 bg-indigo-700 hover:bg-indigo-800 text-white dark:bg-indigo-300 dark:text-[#12110E] dark:hover:bg-indigo-200 font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 text-[15px]"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{t.review.reviewWeakBtn(weakWords.length)}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={startRecentPractice}
            disabled={loadingRecent}
            className="mt-5 w-full h-12 border border-ink/80 dark:border-[#F1ECE2]/60 text-ink dark:text-[#F1ECE2] hover:bg-[#ECE4D6] dark:hover:bg-[#26231D] font-semibold rounded-xl transition-colors flex items-center justify-center gap-2 text-[15px]"
          >
            <Play className="w-4 h-4" />
            <span>
              {loadingRecent
                ? language === 'en'
                  ? 'Preparing cards…'
                  : language === 'my'
                  ? 'ကတ်များ ပြင်ဆင်နေသည်…'
                  : 'Menyiapkan kartu…'
                : language === 'en'
                ? 'Practise recent words'
                : language === 'my'
                ? 'လတ်တလော စကားလုံးများ လေ့ကျင့်ရန်'
                : 'Latih kata-kata terakhir'}
            </span>
          </button>
        )}
      </section>

      <dl className="grid grid-cols-3 border-y border-[#E4DBCC] dark:border-[#2D2A23] divide-x divide-[#E4DBCC] dark:divide-[#2D2A23]">
        {[
          { label: t.review.today, value: stats?.due_today ?? queue.length, tone: 'text-ink dark:text-[#F1ECE2]' },
          { label: t.review.tomorrow, value: stats?.due_tomorrow ?? 0, tone: 'text-ink dark:text-[#F1ECE2]' },
          { label: t.review.overdue, value: stats?.overdue ?? 0, tone: (stats?.overdue ?? 0) > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-ink dark:text-[#F1ECE2]' },
        ].map((item) => (
          <div key={item.label} className="py-3 px-3 first:pl-0">
            <dt className="text-xs text-muted dark:text-[#A8A091]">{item.label}</dt>
            <dd className={`font-display text-2xl font-medium tabular-nums mt-1 ${item.tone}`}>{item.value}</dd>
          </div>
        ))}
      </dl>

      {weakWords.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-[15px] font-semibold text-ink dark:text-[#F1ECE2]">{t.ai.weakLabel(currentLevel)}</h2>
              <p className="text-xs text-muted dark:text-[#A8A091]">{t.ai.weakDesc}</p>
            </div>
            <span className="text-[12px] font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full dark:bg-rose-950/40 dark:text-rose-300">{weakWords.length}</span>
          </div>

          <button
            onClick={startWeaknessReview}
            className="w-full h-11 px-4 border border-ink/80 dark:border-[#F1ECE2]/60 text-ink dark:text-[#F1ECE2] hover:bg-[#ECE4D6] dark:hover:bg-[#26231D] font-semibold rounded-xl text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <Zap className="w-4 h-4" />
            <span>{t.review.practiceWeaknessBtn(weakWords.length)}</span>
          </button>

          <div className="divide-y divide-[#E4DBCC] dark:divide-[#2D2A23] border-y border-[#E4DBCC] dark:border-[#2D2A23]">
            {weakWords.map((mistake) => (
              <div
                key={mistake.id}
                onClick={() =>
                  setActiveKotoba(
                    localizeKotoba(
                      {
                        id: mistake.id,
                        kanji: mistake.kanji,
                        hiragana: mistake.hiragana,
                        meaning: mistake.meaning,
                        jlpt_level: mistake.level as any,
                        part_of_speech: '',
                      },
                      language
                    )
                  )
                }
                className="flex items-center justify-between py-2.5 cursor-pointer group"
                title={t.studySession.detailAndConjugation}
              >
                <div className="min-w-0 pr-2">
                  <div className="flex items-center space-x-2">
                    <span className="font-jp font-bold text-sm text-stone-900 dark:text-white">{mistake.kanji}</span>
                    <span className="text-[12px] text-indigo-600 dark:text-indigo-400 font-jp">{mistake.hiragana}</span>
                  </div>
                  <p className="text-[12px] text-stone-500 dark:text-slate-400 truncate">
                    {
                      localizeKotoba(
                        {
                          id: mistake.id,
                          kanji: mistake.kanji,
                          hiragana: mistake.hiragana,
                          meaning: mistake.meaning,
                          jlpt_level: mistake.level as any,
                          part_of_speech: '',
                        },
                        language
                      ).meaning
                    }
                  </p>
                </div>
                <div className="flex items-center space-x-2 shrink-0">
                  <span className="text-[12px] font-bold text-rose-700 bg-rose-50 dark:bg-rose-950/60 px-1.5 py-0.5 rounded">×{mistake.count}</span>
                  <ChevronRight className="w-3.5 h-3.5 text-stone-300 group-hover:text-rose-600 transition-colors" />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Kotoba Detail & Conjugation Modal */}
      <KotobaDetailModal
        kotoba={activeKotoba}
        onClose={() => setActiveKotoba(null)}
        onViewKanji={(char) => setActiveKanjiChar(char)}
      />

      {/* Kanji Detail Modal */}
      {activeKanjiChar && (
        <KanjiDetailView
          character={activeKanjiChar}
          onClose={() => setActiveKanjiChar(null)}
        />
      )}
    </div>
  );
};
