import React from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, Clock3, MessageSquareText, RotateCcw, XCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from '@/stores/languageStore';
import type { ExerciseAttempt, QuestionView, ResponseView } from '@/types/exercise';
import { hasResponse, localize, matchingItems } from './text';

function optionLabel(question: QuestionView, key: string, language: string) {
  const option = question.options.find((item) => item.key === key);
  return option ? `${key}. ${localize(option.text, language)}` : key;
}

function CorrectAnswer({ question, result, language }: { question: QuestionView; result?: ResponseView; language: string }) {
  const key = result?.correctAnswer;
  if (!key) return null;
  if (Array.isArray(key.correct)) {
    const values = key.correct.map((value) => optionLabel(question, value, language));
    return <div className="text-sm leading-6"><span className="font-semibold">Correct answer{question.interactionType === 'MULTIPLE_CHOICE' || question.interactionType === 'ORDERING' ? 's' : ''}: </span>{values.join(question.interactionType === 'ORDERING' ? ' → ' : ' · ')}</div>;
  }
  if (key.correct && typeof key.correct === 'object') {
    const items = matchingItems(question);
    return <ul className="space-y-1 text-sm leading-6">{Object.entries(key.correct).map(([left, right]) => {
      const item = items.find((candidate) => candidate.key === left);
      return <li key={left}><span className="font-semibold">{item ? localize(item.label, language) : left}:</span> {optionLabel(question, right, language)}</li>;
    })}</ul>;
  }
  if (Array.isArray(key.accepted)) return <p className="text-sm leading-6"><span className="font-semibold">Accepted answers: </span>{key.accepted.join(' / ')}</p>;
  return null;
}

export const ExerciseResultView: React.FC<{ attempt: ExerciseAttempt }> = ({ attempt }) => {
  const { language } = useTranslation();
  const result = attempt.result;
  if (!result) return <p role="alert">The result is not available yet.</p>;
  const responseByQuestion = new Map(result.responses.map((response) => [response.questionId, response]));
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-3 py-5 sm:px-5">
      <Link to="/exercises" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-muted hover:text-ink dark:hover:text-white"><ArrowLeft className="h-4 w-4" />Skill practice</Link>
      <header className="rounded-2xl border border-line bg-surface p-5 dark:bg-[#1B1915] sm:p-7">
        <p className="eyebrow">Attempt result · {attempt.status === 'EXPIRED' ? 'Time expired' : 'Submitted'}</p>
        <h1 className="mt-2 font-display text-3xl leading-tight sm:text-4xl">{localize(attempt.exercise.module.title, language)}</h1>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl bg-warm-50 p-3 dark:bg-[#12110E]"><p className="text-xs text-muted">Raw points</p><p className="mt-1 font-display text-3xl">{result.rawPoints}<span className="text-lg text-muted">/{result.maxPoints}</span></p></div>
          <div className="rounded-xl bg-warm-50 p-3 dark:bg-[#12110E]"><p className="text-xs text-muted">Raw accuracy</p><p className="mt-1 font-display text-3xl">{result.accuracyPercent}%</p></div>
          <div className="rounded-xl bg-warm-50 p-3 dark:bg-[#12110E]"><p className="text-xs text-muted">Verified XP</p><p className="mt-1 font-display text-3xl">+{result.awardedXp}</p></div>
          <div className="rounded-xl bg-warm-50 p-3 dark:bg-[#12110E]"><p className="text-xs text-muted">Questions</p><p className="mt-1 font-display text-3xl">{attempt.exercise.content.questions.length}</p></div>
        </div>
        <div className="mt-5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-950 dark:border-amber-900 dark:bg-amber-950/25 dark:text-amber-100"><AlertCircle className="mt-1 h-4 w-4 shrink-0" /><p><strong>Practice result only.</strong> Raw points are not an official JLPT, TOEIC, IELTS, UKBI, or MLT score, band, readiness estimate, or pass prediction. Repeat attempts do not award additional module XP.</p></div>
        <Link to={`/exercises/${attempt.moduleId}`} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm font-semibold"><RotateCcw className="h-4 w-4" />Practice again</Link>
      </header>

      <section aria-label="Question review" className="space-y-3">
        <h2 className="font-display text-2xl">Question review</h2>
        {attempt.exercise.content.questions.map((question, index) => {
          const response = responseByQuestion.get(question.id);
          const production = question.interactionType === 'WRITING' || question.interactionType === 'SPEAKING';
          return <article key={question.id} className="rounded-2xl border border-line bg-surface p-4 dark:bg-[#1B1915] sm:p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-warm-50 font-display text-lg dark:bg-[#12110E]">{index + 1}</span>
              <div className="min-w-0 flex-1"><h3 className="whitespace-pre-line break-words font-medium leading-7 [overflow-wrap:anywhere]">{localize(question.prompt, language)}</h3>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                  {production ? <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200"><MessageSquareText className="h-3.5 w-3.5" />{hasResponse(response?.response) ? 'Submitted for reviewer feedback · no official score' : 'Not submitted'}</span>
                    : response?.correct === true ? <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300"><CheckCircle2 className="h-4 w-4" />Correct · {response.pointsAwarded} points</span>
                      : response?.correct === false ? <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-300"><XCircle className="h-4 w-4" />Incorrect · 0 points</span>
                        : <span className="inline-flex items-center gap-1 text-muted"><Clock3 className="h-4 w-4" />Not answered · 0 points</span>}
                </div>
              </div>
            </div>
            {!production && response && <div className="ml-0 mt-4 space-y-3 border-t border-line pt-4 sm:ml-11"><CorrectAnswer question={question} result={response} language={language} />{response.explanation && <p className="whitespace-pre-line break-words text-sm leading-7 text-warm-800 [overflow-wrap:anywhere] dark:text-slate-200">{localize(response.explanation, language)}</p>}</div>}
          </article>;
        })}
      </section>
    </div>
  );
};
