import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Clock3, Cloud, CloudOff, LoaderCircle, Send, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from '@/stores/languageStore';
import { useExerciseAttempt } from '@/hooks/useExerciseAttempt';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import type { QuestionView } from '@/types/exercise';
import { ChoiceInteraction, MatchingInteraction, OrderingInteraction, TextInteraction, WritingInteraction } from './interactions/Interactions';
import { SpeakingRecorder } from './SpeakingRecorder';
import { StimulusPanel } from './StimulusPanel';
import { hasResponse, localize, readingOf } from './text';

function formatTime(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export const ExerciseRunner: React.FC<{ attemptId: string }> = ({ attemptId }) => {
  const navigate = useNavigate();
  const { language } = useTranslation();
  const { attempt, answers, loading, saving, submitting, error, saveError, online, remainingSeconds,
    updateResponse, noteQuestion, submit, reload } = useExerciseAttempt(attemptId);
  const [index, setIndex] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const confirmDialogRef = useDialogFocus<HTMLDivElement>(confirming, () => setConfirming(false));
  const expiryStarted = useRef(false);
  const questions = useMemo(() => attempt?.exercise.content.questions || [], [attempt]);
  const current = questions[index];
  const stimulus = current && attempt?.exercise.content.stimuli.find((item) => item.id === current.stimulusId);

  useEffect(() => { if (current) noteQuestion(current.id); }, [current, noteQuestion]);
  useEffect(() => {
    if (attempt && attempt.status !== 'IN_PROGRESS') navigate(`/attempts/${attemptId}/result`, { replace: true });
  }, [attempt, attemptId, navigate]);
  useEffect(() => {
    if (remainingSeconds !== 0 || expiryStarted.current || !attempt || attempt.status !== 'IN_PROGRESS') return;
    expiryStarted.current = true;
    void submit(true).then(() => navigate(`/attempts/${attemptId}/result`, { replace: true })).catch(() => {
      expiryStarted.current = false;
    });
  }, [remainingSeconds, attempt, submit, navigate, attemptId]);

  const change = useCallback((question: QuestionView) => (response: Parameters<typeof updateResponse>[1]) => {
    updateResponse(question.id, response);
  }, [updateResponse]);

  if (loading) return <div className="flex min-h-[60vh] items-center justify-center gap-2 text-sm text-muted"><LoaderCircle className="h-5 w-5 animate-spin" />Loading your attempt…</div>;
  if (!attempt || !current) return <div role="alert" className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">{error || 'This attempt has no available questions.'}</div>;

  const answered = questions.filter((question) => hasResponse(answers[question.id])).length;
  const unanswered = questions.length - answered;
  const finish = async () => {
    setConfirming(false);
    try {
      await submit();
      navigate(`/attempts/${attemptId}/result`, { replace: true });
    } catch {}
  };

  return (
    <div className="mx-auto max-w-6xl px-3 pb-12 pt-3 sm:px-5">
      <header className="sticky top-0 z-20 -mx-3 mb-4 border-b border-line bg-paper/95 px-3 py-3 backdrop-blur sm:-mx-5 sm:px-5 dark:bg-[#12110E]/95">
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={() => navigate('/exercises')} className="flex min-h-11 items-center gap-2 rounded-lg pr-3 text-sm text-muted hover:text-ink dark:hover:text-white">
            <ArrowLeft className="h-4 w-4" />Exit
          </button>
          <div className="min-w-0 text-center">
            <p className="truncate text-sm font-semibold">{localize(attempt.exercise.module.title, language)}</p>
            <p className="text-xs text-muted">{answered}/{questions.length} answered</p>
          </div>
          {attempt.mode === 'TIMED' && remainingSeconds !== null ? (
            <div role="timer" aria-live={remainingSeconds <= 60 ? 'assertive' : 'off'} className={`flex min-h-11 items-center gap-1.5 rounded-lg px-2 font-mono text-sm font-semibold tabular-nums ${remainingSeconds <= 60 ? 'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-200' : remainingSeconds <= 300 ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200' : 'text-ink dark:text-white'}`}>
              <Clock3 className="h-4 w-4" />{formatTime(remainingSeconds)}
            </div>
          ) : <span className="w-16" />}
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-warm-200 dark:bg-[#2D2A23]"><div className="h-full bg-amber-400 transition-[width]" style={{ width: `${questions.length ? answered * 100 / questions.length : 0}%` }} /></div>
        <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted">
          <span>{online ? <><Cloud className="mr-1 inline h-3.5 w-3.5" />{saving ? 'Saving…' : 'Answers saved / cached on this device'}</> : <><CloudOff className="mr-1 inline h-3.5 w-3.5" />Offline · keep this page open and reconnect to submit</>}</span>
          <span>Question {index + 1} of {questions.length}</span>
        </div>
      </header>

      {(error || saveError) && <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span className="flex-1">{error || saveError}</span><button type="button" onClick={() => void reload()} className="min-h-11 px-2 font-semibold underline">Reload</button>
      </div>}

      <div className={`grid gap-4 ${stimulus ? 'lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:items-start' : 'mx-auto max-w-3xl'}`}>
        {stimulus && <div className="lg:sticky lg:top-32"><StimulusPanel stimulus={stimulus} language={language} /></div>}
        <section aria-labelledby="question-heading" className="rounded-2xl border border-line bg-surface p-4 dark:bg-[#1B1915] sm:p-6">
          <div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted"><span>{current.interactionType.replace(/_/g, ' ')}</span><span>·</span><span>{current.points} raw {current.points === 1 ? 'point' : 'points'}</span></div>
          <h1 id="question-heading" className="whitespace-pre-line break-words font-display text-2xl leading-8 text-ink [overflow-wrap:anywhere] dark:text-slate-100">{localize(current.prompt, language)}</h1>
          {readingOf(current.prompt) && <p className="mt-1 text-sm leading-6 text-muted">{readingOf(current.prompt)}</p>}
          <div className="mt-6">
            {(current.interactionType === 'SINGLE_CHOICE' || current.interactionType === 'MULTIPLE_CHOICE') && <ChoiceInteraction question={current} response={answers[current.id]} language={language} onChange={change(current)} />}
            {current.interactionType === 'ORDERING' && <OrderingInteraction question={current} response={answers[current.id]} language={language} onChange={change(current)} />}
            {current.interactionType === 'MATCHING' && <MatchingInteraction question={current} response={answers[current.id]} language={language} onChange={change(current)} />}
            {(current.interactionType === 'COMPLETION' || current.interactionType === 'SHORT_ANSWER') && <TextInteraction question={current} response={answers[current.id]} onChange={change(current)} />}
            {current.interactionType === 'WRITING' && <WritingInteraction response={answers[current.id]} onChange={change(current)} />}
            {current.interactionType === 'SPEAKING' && <SpeakingRecorder response={answers[current.id]} locale={attempt.exercise.module.trackCode.toLowerCase()} onChange={change(current)} />}
          </div>
        </section>
      </div>

      <nav aria-label="Question navigation" className="mx-auto mt-5 max-w-3xl">
        <div className="flex items-center justify-between gap-2">
          <button type="button" disabled={index === 0} onClick={() => setIndex((value) => value - 1)} className="flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm font-semibold disabled:opacity-30"><ArrowLeft className="h-4 w-4" />Previous</button>
          {index < questions.length - 1 ? <button type="button" onClick={() => setIndex((value) => value + 1)} className="flex min-h-11 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-semibold text-white dark:bg-amber-400 dark:text-ink">Next<ArrowRight className="h-4 w-4" /></button>
            : <button type="button" disabled={submitting || saving || !online} onClick={() => setConfirming(true)} className="flex min-h-11 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-semibold text-white disabled:opacity-40 dark:bg-amber-400 dark:text-ink"><Send className="h-4 w-4" />Finish</button>}
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-1.5" aria-label="Jump to question">
          {questions.map((question, questionIndex) => <button key={question.id} type="button" onClick={() => setIndex(questionIndex)} aria-label={`Question ${questionIndex + 1}${hasResponse(answers[question.id]) ? ', answered' : ', unanswered'}`} aria-current={questionIndex === index ? 'step' : undefined}
            className={`flex h-11 w-11 items-center justify-center rounded-lg border text-xs font-semibold ${questionIndex === index ? 'border-ink bg-ink text-white dark:border-amber-400 dark:bg-amber-400 dark:text-ink' : hasResponse(answers[question.id]) ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200' : 'border-line bg-surface text-muted dark:bg-[#1B1915]'}`}>{questionIndex + 1}</button>)}
        </div>
        {index < questions.length - 1 && <button type="button" onClick={() => setConfirming(true)} disabled={submitting || saving || !online} className="mx-auto mt-4 flex min-h-11 items-center gap-2 px-4 text-sm font-semibold text-muted underline decoration-stone-300 underline-offset-4 disabled:opacity-40"><CheckCircle2 className="h-4 w-4" />Finish attempt</button>}
      </nav>

      {confirming && <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center" role="presentation">
        <div ref={confirmDialogRef} role="alertdialog" aria-modal="true" aria-labelledby="submit-title" tabIndex={-1} className="w-full max-w-md rounded-2xl bg-surface p-5 shadow-xl outline-none dark:bg-[#1B1915]">
          <div className="flex items-start justify-between gap-3"><div><h2 id="submit-title" className="font-display text-2xl">Submit this attempt?</h2><p className="mt-2 text-sm leading-6 text-muted">{unanswered ? `${unanswered} question${unanswered === 1 ? ' is' : 's are'} unanswered. ` : ''}Answers cannot be changed after submission. Writing and speaking receive feedback separately from raw objective points.</p></div><button type="button" onClick={() => setConfirming(false)} aria-label="Close" className="flex h-11 w-11 shrink-0 items-center justify-center"><X className="h-5 w-5" /></button></div>
          <div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => setConfirming(false)} className="min-h-11 rounded-xl border border-line px-4 text-sm font-semibold">Keep working</button><button type="button" onClick={() => void finish()} className="min-h-11 rounded-xl bg-ink px-4 text-sm font-semibold text-white dark:bg-amber-400 dark:text-ink">Submit now</button></div>
        </div>
      </div>}
    </div>
  );
};
