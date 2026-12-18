import React, { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, BookOpen, Check, Play, X } from 'lucide-react';
import { reviewApi } from '@/services/api';
import type { Kotoba, QuizAnswer, QuizCard, ReviewStats } from '@/types';
import { useAuthStore } from '@/stores/authStore';
import { useCourseStore } from '@/stores/courseStore';
import { useTranslation } from '@/stores/languageStore';
import { localizeQuizCard } from '@/locales/vocabularyTranslations';
import { KotobaDetailModal } from '@/components/KotobaDetailModal';
import { KanjiDetailView } from '@/components/KanjiDetailView';
import { calculateUserLevel } from '@/utils/levelHelper';

interface ReviewResult {
  xpGained: number;
  correctCount: number;
  totalCards: number;
  totalXp: number;
}

export const ReviewPage: React.FC = () => {
  const navigate = useNavigate();
  const { t, language } = useTranslation();
  const currentLevel = useAuthStore((state) => state.currentLevel || state.user?.current_level || 'N2');
  const activeTrack = useCourseStore((state) => state.activeTrack) || 'JA';
  const isCourseTrack = activeTrack !== 'JA';
  const [stats, setStats] = useState<ReviewStats | null>(null);
  const [queue, setQueue] = useState<QuizCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [isReviewing, setIsReviewing] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<QuizAnswer[]>([]);
  const answersRef = useRef<QuizAnswer[]>([]);
  const [cardStartTime, setCardStartTime] = useState(Date.now());
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [typedAnswer, setTypedAnswer] = useState('');
  const [isAnswered, setIsAnswered] = useState(false);
  const [revealedIndex, setRevealedIndex] = useState<number | null>(null);
  const [isFinished, setIsFinished] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submissionError, setSubmissionError] = useState(false);
  const [serverResult, setServerResult] = useState<ReviewResult | null>(null);
  const [activeKotoba, setActiveKotoba] = useState<Kotoba | null>(null);
  const [activeKanjiChar, setActiveKanjiChar] = useState<string | null>(null);

  const pick = (id: string, en: string, my: string) => language === 'my' ? my : language === 'en' ? en : id;

  useEffect(() => {
    if (isCourseTrack) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    async function loadData() {
      setLoading(true);
      setLoadError(false);
      try {
        const [statsRes, queueRes] = await Promise.all([
          reviewApi.getStats(),
          reviewApi.getQueue(language),
        ]);
        if (cancelled) return;
        setStats(statsRes?.data || null);
        const sanitizedQueue = (queueRes.data || []).filter((card) => {
          if (!card?.id || !card.question || !card.correct_answer) return false;
          return card.question.trim().toLowerCase() !== card.correct_answer.trim().toLowerCase();
        });
        setQueue(sanitizedQueue);
      } catch (err) {
        if (!cancelled) {
          console.error('Error loading review queue', err);
          setStats(null);
          setQueue([]);
          setLoadError(true);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadData();
    return () => {
      cancelled = true;
    };
  }, [language, isCourseTrack, reloadKey]);

  const startReviewSession = () => {
    if (queue.length === 0) return;
    setIsReviewing(true);
    setCurrentIndex(0);
    setAnswers([]);
    answersRef.current = [];
    setSelectedChoice(null);
    setTypedAnswer('');
    setIsAnswered(false);
    setRevealedIndex(null);
    setIsFinished(false);
    setSubmissionError(false);
    setServerResult(null);
    setCardStartTime(Date.now());
  };

  const rawCurrentCard = queue[currentIndex];
  const currentCard = rawCurrentCard ? localizeQuizCard(rawCurrentCard, language) : null;

  const handleSelectChoice = (choice: string) => {
    if (isAnswered || !currentCard || !choice.trim()) return;
    const answer: QuizAnswer = {
      card_id: currentCard.id,
      kotoba_id: currentCard.kotoba.id,
      selected_answer: choice.trim(),
      response_time_ms: Date.now() - cardStartTime,
    };
    setSelectedChoice(choice.trim());
    setIsAnswered(true);
    answersRef.current.push(answer);
    setAnswers((previous) => [...previous, answer]);
  };

  const submitAnswers = async (finalAnswers: QuizAnswer[]) => {
    if (isSubmitting) return;
    setIsFinished(true);
    setIsSubmitting(true);
    setSubmissionError(false);
    try {
      const res = await reviewApi.submitReview(finalAnswers);
      const data = res?.data;
      if (!data) throw new Error('Review result is missing');
      setServerResult({
        xpGained: Number(data.xp_gained || 0),
        correctCount: Number(data.correct_count || 0),
        totalCards: Number(data.total_cards || 0),
        totalXp: Number(data.total_xp || 0),
      });
      await useAuthStore.getState().fetchUser().catch((err) => {
        console.warn('Review was saved, but the refreshed profile could not be loaded', err);
      });
      window.dispatchEvent(new CustomEvent('kanarau_progress_updated'));
    } catch (err) {
      console.error('Failed to submit reviews', err);
      setServerResult(null);
      setSubmissionError(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleNext = () => {
    if (currentIndex < queue.length - 1) {
      setCurrentIndex((previous) => previous + 1);
      setSelectedChoice(null);
      setTypedAnswer('');
      setIsAnswered(false);
      setRevealedIndex(null);
      setCardStartTime(Date.now());
      return;
    }
    void submitAnswers(answersRef.current.length > 0 ? answersRef.current : answers);
  };

  if (isCourseTrack) return <Navigate to="/exercises" replace />;

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <p className="text-xs text-muted">{t.review.preparing}</p>
      </div>
    );
  }

  if (isReviewing && !isFinished) {
    const progressPercent = queue.length > 0 ? Math.round(((currentIndex + 1) / queue.length) * 100) : 0;
    const availableChoices = currentCard?.choices.filter((choice) =>
      choice === currentCard.correct_answer ||
      choice.trim().toLowerCase() !== currentCard.question.trim().toLowerCase()
    ) || [];
    const typedRecall = availableChoices.length < 2;

    return (
      <div className="mx-auto max-w-md space-y-5 pb-24 animate-fade-in">
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => setIsReviewing(false)}
            className="flex min-h-11 items-center gap-1.5 text-xs font-bold text-[#57534E] hover:text-[#1E1B18] dark:text-[#D9D2C5]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t.review.exitReview}</span>
          </button>
          <span className="text-xs font-bold tabular-nums text-muted">{currentIndex + 1} / {queue.length}</span>
          <span className="rounded-full border border-indigo-100 bg-indigo-50 px-2.5 py-1 text-[12px] font-bold text-indigo-700 dark:border-indigo-800/50 dark:bg-indigo-950/40 dark:text-indigo-300">
            {t.common.spacedReview}
          </span>
        </div>

        <div
          className="h-1.5 overflow-hidden rounded-full bg-[#E4DBCC] dark:bg-slate-800/60"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={queue.length}
          aria-valuenow={currentIndex + 1}
        >
          <div className="h-full rounded-full bg-indigo-600 transition-all duration-300" style={{ width: `${progressPercent}%` }} />
        </div>

        <section className="card-washi flex min-h-[170px] flex-col justify-center space-y-2 rounded-2xl border border-[#E4DBCC] p-8 text-center shadow-xs">
          <p className="text-[12px] font-bold uppercase tracking-wider text-[#A8A29E]">{t.review.whatIsMeaning}</p>
          <h1 lang="ja" className="select-none font-jp text-4xl font-bold tracking-wide text-[#1E1B18] sm:text-5xl">
            {currentCard?.question}
          </h1>
          {currentCard?.kotoba.hiragana && currentCard.kotoba.hiragana !== currentCard.question && (
            isAnswered || revealedIndex === currentIndex || !/[\u4e00-\u9faf]/.test(currentCard.question) ? (
              <p lang="ja" className="font-jp text-sm font-semibold text-indigo-600">{currentCard.kotoba.hiragana}</p>
            ) : (
              <button
                type="button"
                onClick={() => setRevealedIndex(currentIndex)}
                className="mx-auto min-h-11 text-xs font-semibold text-muted underline underline-offset-4 hover:text-ink"
              >
                {pick('Lihat cara baca', 'Show reading', 'ဖတ်နည်း ပြပါ')}
              </button>
            )
          )}
        </section>

        {typedRecall ? (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              handleSelectChoice(typedAnswer);
            }}
          >
            <label htmlFor="review-answer" className="block text-sm font-semibold text-ink dark:text-[#F1ECE2]">
              {pick('Tulis artinya', 'Type the meaning', 'အဓိပ္ပာယ်ကို ရေးပါ')}
            </label>
            <input
              id="review-answer"
              value={typedAnswer}
              onChange={(event) => setTypedAnswer(event.target.value)}
              disabled={isAnswered}
              autoComplete="off"
              className="h-12 w-full rounded-xl border border-line bg-surface px-4 text-ink outline-none focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/20 dark:bg-[#1B1915] dark:text-[#F1ECE2]"
            />
            {isAnswered && (
              <p className={`text-sm font-medium ${selectedChoice === currentCard?.correct_answer ? 'text-emerald-700' : 'text-rose-700'}`}>
                {pick('Jawaban: ', 'Answer: ', 'အဖြေ: ')}{currentCard?.correct_answer}
              </p>
            )}
            {!isAnswered && (
              <button
                type="submit"
                disabled={!typedAnswer.trim()}
                className="h-12 w-full rounded-xl bg-indigo-700 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {pick('Periksa jawaban', 'Check answer', 'အဖြေ စစ်ဆေးရန်')}
              </button>
            )}
          </form>
        ) : (
          <div className="space-y-2.5">
            {availableChoices.map((choice, index) => {
              const isSelected = selectedChoice === choice;
              const isCorrectAnswer = isAnswered && choice === currentCard?.correct_answer;
              const isWrongSelected = isAnswered && isSelected && !isCorrectAnswer;
              return (
                <button
                  type="button"
                  key={`${choice}-${index}`}
                  disabled={isAnswered}
                  onClick={() => handleSelectChoice(choice)}
                  className={`flex min-h-12 w-full items-center justify-between rounded-xl border p-4 text-left text-sm font-medium transition-all ${
                    isCorrectAnswer
                      ? 'border-emerald-400 bg-emerald-50 font-bold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : isWrongSelected
                      ? 'border-rose-400 bg-rose-50 text-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
                      : 'card-washi card-washi-hover text-[#292524] hover:bg-[#F5F0E7]'
                  }`}
                >
                  <span>{choice}</span>
                  {isCorrectAnswer && <Check className="h-4 w-4 shrink-0 text-emerald-600" />}
                  {isWrongSelected && <X className="h-4 w-4 shrink-0 text-rose-500" />}
                </button>
              );
            })}
          </div>
        )}

        {isAnswered && (
          <div className="space-y-2 pt-1 animate-slide-up">
            {currentCard?.kotoba && (
              <button
                type="button"
                onClick={() => setActiveKotoba(currentCard.kotoba)}
                className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-200/80 bg-indigo-50/80 text-xs font-bold text-indigo-800 dark:border-indigo-800/50 dark:bg-indigo-950/40 dark:text-indigo-300"
              >
                <BookOpen className="h-3.5 w-3.5 text-indigo-600" />
                <span>{t.review.openDetail}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleNext}
              className="min-h-12 w-full rounded-xl bg-[#1E1B18] text-xs font-bold text-white shadow-md transition-all hover:bg-black"
            >
              {currentIndex < queue.length - 1 ? t.review.nextQuestion : t.review.finishReview}
            </button>
          </div>
        )}

        <KotobaDetailModal
          kotoba={activeKotoba}
          onClose={() => setActiveKotoba(null)}
          onViewKanji={(character) => {
            setActiveKotoba(null);
            setActiveKanjiChar(character);
          }}
        />
        {activeKanjiChar && (
          <KanjiDetailView
            character={activeKanjiChar}
            onClose={() => setActiveKanjiChar(null)}
            onSelectKotoba={setActiveKotoba}
          />
        )}
      </div>
    );
  }

  if (isFinished) {
    const displayedAnswers = answersRef.current.length > 0 ? answersRef.current : answers;
    const total = serverResult?.totalCards ?? displayedAnswers.length;
    const correct = serverResult?.correctCount ?? 0;
    const accuracy = serverResult && total > 0 ? Math.round((correct / total) * 100) : null;
    const user = useAuthStore.getState().user;
    const userLvl = calculateUserLevel(serverResult?.totalXp ?? user?.total_xp ?? 0, language);

    return (
      <div className="mx-auto max-w-md pb-24 pt-4 animate-fade-in">
        <section className="border-b border-line pb-6 dark:border-[#2D2A23]">
          <p className="eyebrow">{currentLevel}</p>
          <h1 className="mt-1 font-display text-2xl font-semibold text-ink dark:text-[#F1ECE2]">{t.review.completedTitle}</h1>
          <div className="mt-4 flex items-end gap-4">
            <span className="font-display text-6xl font-semibold leading-none tabular-nums text-ink dark:text-[#F1ECE2]">
              {accuracy === null ? '—' : `${accuracy}%`}
            </span>
            <span className="pb-1 text-sm leading-snug text-muted dark:text-[#A8A091]">
              {serverResult
                ? pick(`${correct} dari ${total} benar`, `${correct} of ${total} correct`, `${total} ခုတွင် ${correct} ခု မှန်`)
                : pick(`${displayedAnswers.length} jawaban menunggu konfirmasi`, `${displayedAnswers.length} answers awaiting confirmation`, `အဖြေ ${displayedAnswers.length} ခု အတည်ပြုရန် စောင့်ဆိုင်းနေသည်`)}
            </span>
          </div>
          <p className="mt-3 text-sm text-ink/80 dark:text-[#F1ECE2]/80">
            {serverResult
              ? t.review.completedDesc
              : isSubmitting
              ? pick('Menyimpan jawaban ke server…', 'Saving answers to the server…', 'အဖြေများကို ဆာဗာတွင် သိမ်းဆည်းနေသည်…')
              : pick('Hasil dan XP belum terkonfirmasi. Coba kirim ulang.', 'Result and XP are not confirmed. Try submitting again.', 'ရလဒ်နှင့် XP မအတည်ပြုရသေးပါ။ ထပ်မံတင်သွင်းပါ။')}
          </p>

          {submissionError && (
            <div role="alert" className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-100">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{pick('Koneksi atau penyimpanan gagal. Tidak ada XP yang ditambahkan di tampilan ini.', 'Connection or saving failed. No XP has been added in this view.', 'သိမ်းဆည်းမှု မအောင်မြင်ပါ။ ဤနေရာတွင် XP မထည့်သွင်းပါ။')}</p>
            </div>
          )}

          <div className="mt-5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-semibold text-ink dark:text-[#F1ECE2]">
                Lv. {userLvl.level} <span className="font-normal text-muted dark:text-[#A8A091]">· {userLvl.title}</span>
              </span>
              <span className="font-semibold tabular-nums text-ink dark:text-[#F1ECE2]">
                {isSubmitting
                  ? pick('Menyimpan…', 'Saving…', 'သိမ်းဆည်းနေသည်…')
                  : serverResult
                  ? <span className="marker">+{serverResult.xpGained} {t.common.exp}</span>
                  : pick('XP belum terkonfirmasi', 'XP not confirmed', 'XP မအတည်ပြုရသေးပါ')}
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#ECE4D6] dark:bg-[#26231D]">
              <div className="h-full rounded-full bg-amber-400 transition-[width] duration-700" style={{ width: `${userLvl.progressPercent}%` }} />
            </div>
            <p className="mt-1.5 text-xs tabular-nums text-muted dark:text-[#A8A091]">
              {userLvl.totalXp} {t.common.exp} · {userLvl.progressPercent}% {pick('menuju level berikutnya', 'to the next level', 'နောက်အဆင့်သို့')}
            </p>
          </div>
        </section>

        {submissionError && (
          <button
            type="button"
            onClick={() => void submitAnswers(displayedAnswers)}
            className="mt-6 h-12 w-full rounded-xl border border-indigo-700 font-semibold text-indigo-700 dark:border-indigo-300 dark:text-indigo-300"
          >
            {pick('Kirim ulang jawaban', 'Submit answers again', 'အဖြေများ ထပ်မံတင်သွင်းရန်')}
          </button>
        )}
        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => navigate('/')}
          className="mt-3 h-12 w-full rounded-xl bg-indigo-700 text-[15px] font-semibold text-white transition-colors hover:bg-indigo-800 disabled:opacity-50 dark:bg-indigo-300 dark:text-[#12110E] dark:hover:bg-indigo-200"
        >
          {t.review.backToDashboard}
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-7 pb-24 pt-4 md:max-w-2xl">
      <header>
        <p className="eyebrow">{t.review.subtitle}</p>
        <h1 className="mt-1 font-display text-[2rem] font-medium leading-tight text-ink dark:text-[#F1ECE2]">{t.review.title}</h1>
      </header>

      {loadError ? (
        <section role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-900 dark:bg-rose-950/25">
          <h2 className="font-semibold text-rose-950 dark:text-rose-100">{pick('Antrean belum dapat dimuat', 'The queue could not be loaded', 'စာရင်းကို မဖွင့်နိုင်ပါ')}</h2>
          <p className="mt-2 text-sm leading-6 text-rose-900 dark:text-rose-100">{pick('Periksa koneksi lalu coba lagi. Angka kosong tidak dianggap sebagai antrean selesai.', 'Check your connection and retry. An empty response is not treated as a completed queue.', 'ချိတ်ဆက်မှုကို စစ်ဆေးပြီး ပြန်ကြိုးစားပါ။')}</p>
          <button type="button" onClick={() => setReloadKey((value) => value + 1)} className="mt-4 min-h-11 rounded-xl bg-rose-700 px-4 font-semibold text-white">
            {pick('Coba lagi', 'Try again', 'ထပ်ကြိုးစားရန်')}
          </button>
        </section>
      ) : (
        <section>
          <p className="flex items-baseline gap-3">
            <span className="font-display text-6xl font-medium leading-none tabular-nums text-ink dark:text-[#F1ECE2]">{queue.length}</span>
            <span className="text-sm text-muted dark:text-[#A8A091]">{t.review.dueDesc}</span>
          </p>
          {queue.length === 0 ? (
            <div className="mt-4">
              <p className="text-sm font-semibold text-ink dark:text-[#F1ECE2]">{pick('Tidak ada kartu yang jatuh tempo saat ini.', 'No cards are due right now.', 'လက်ရှိ ပြန်လှည့်ရမည့် ကတ် မရှိပါ။')}</p>
              <p className="mt-2 text-sm leading-6 text-muted dark:text-[#A8A091]">{pick('Pelajari kosakata atau pilih latihan keterampilan. Kartu akan muncul di sini ketika server menentukan jadwal review.', 'Study vocabulary or choose skill practice. Cards appear here when the server schedules them for review.', 'ဝေါဟာရ သို့မဟုတ် ကျွမ်းကျင်မှု လေ့ကျင့်ခန်းကို ရွေးပါ။ ဆာဗာတွင် ပြန်လှည့်ရန် အချိန်ရောက်သောအခါ ကတ်များ ဤနေရာတွင် ပေါ်ပါမည်။')}</p>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <button type="button" onClick={() => navigate('/belajar?tab=goi')} className="min-h-12 rounded-xl bg-indigo-700 px-4 font-semibold text-white dark:bg-indigo-300 dark:text-[#12110E]">
                  {pick('Belajar kosakata', 'Study vocabulary', 'ဝေါဟာရ သင်ရန်')}
                </button>
                <button type="button" onClick={() => navigate('/exercises')} className="min-h-12 rounded-xl border border-ink/70 px-4 font-semibold text-ink dark:border-[#F1ECE2]/60 dark:text-[#F1ECE2]">
                  {pick('Latihan keterampilan', 'Skill practice', 'ကျွမ်းကျင်မှု လေ့ကျင့်ခန်း')}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={startReviewSession}
              className="mt-5 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-indigo-700 text-[15px] font-semibold text-white transition-colors hover:bg-indigo-800 dark:bg-indigo-300 dark:text-[#12110E] dark:hover:bg-indigo-200"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>{t.review.startBtn} ({t.review.dueCards(queue.length)})</span>
            </button>
          )}
        </section>
      )}

      <dl className="grid grid-cols-3 divide-x divide-[#E4DBCC] border-y border-[#E4DBCC] dark:divide-[#2D2A23] dark:border-[#2D2A23]">
        {[
          { label: t.review.today, value: stats?.due_today ?? queue.length, overdue: false },
          { label: t.review.tomorrow, value: stats?.due_tomorrow ?? 0, overdue: false },
          { label: t.review.overdue, value: stats?.overdue ?? 0, overdue: (stats?.overdue ?? 0) > 0 },
        ].map((item) => (
          <div key={item.label} className="px-3 py-3 first:pl-0">
            <dt className="text-xs text-muted dark:text-[#A8A091]">{item.label}</dt>
            <dd className={`mt-1 font-display text-2xl font-medium tabular-nums ${item.overdue ? 'text-rose-700 dark:text-rose-400' : 'text-ink dark:text-[#F1ECE2]'}`}>
              {loadError ? '—' : item.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
};
