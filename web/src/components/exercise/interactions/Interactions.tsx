import React, { useEffect } from 'react';
import { ArrowDown, ArrowUp, Check } from 'lucide-react';
import type { ExerciseResponse, QuestionView } from '@/types/exercise';
import { localize, matchingItems } from '../text';

interface Props {
  question: QuestionView;
  response?: ExerciseResponse;
  language: string;
  disabled?: boolean;
  onChange: (response: ExerciseResponse) => void;
}

export function ChoiceInteraction({ question, response, language, disabled, onChange }: Props) {
  const multiple = question.interactionType === 'MULTIPLE_CHOICE';
  const selected = response?.selected || [];
  const toggle = (key: string) => {
    const next = multiple
      ? selected.includes(key) ? selected.filter((value) => value !== key) : [...selected, key]
      : [key];
    onChange({ selected: next });
  };
  return (
    <fieldset className="space-y-2.5" disabled={disabled}>
      <legend className="sr-only">Answer choices</legend>
      {question.options.map((option) => {
        const checked = selected.includes(option.key);
        return (
          <label key={option.key} className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
            checked ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/25' : 'border-line bg-surface hover:border-stone-400 dark:bg-[#1B1915]'
          }`}>
            <input type={multiple ? 'checkbox' : 'radio'} name={`question-${question.id}`}
              checked={checked} onChange={() => toggle(option.key)}
              className="mt-1 h-4 w-4 shrink-0 accent-amber-600" />
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-warm-50 text-xs font-bold dark:bg-[#2D2A23]">
              {checked ? <Check className="h-4 w-4" aria-hidden="true" /> : option.key}
            </span>
            <span className="min-w-0 flex-1 whitespace-pre-line break-words text-[15px] leading-7 [overflow-wrap:anywhere]">
              {localize(option.text, language)}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

export function OrderingInteraction({ question, response, language, disabled, onChange }: Props) {
  const valid = response?.ordered?.length === question.options.length &&
    new Set(response.ordered).size === question.options.length;
  const ordered: string[] = valid && response?.ordered ? response.ordered : question.options.map((option) => option.key);
  useEffect(() => {
    if (!valid) onChange({ ordered: question.options.map((option) => option.key) });
  }, [question, valid, onChange]);
  const byKey = new Map(question.options.map((option) => [option.key, option]));
  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= ordered.length) return;
    const next = [...ordered];
    const current = next[index];
    const targetItem = next[target];
    if (current === undefined || targetItem === undefined) return;
    next[index] = targetItem;
    next[target] = current;
    onChange({ ordered: next });
  };
  const starPosition = question.interactionConfig?.starPosition;
  return (
    <div className="space-y-3">
      {starPosition !== undefined && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950/25 dark:text-amber-100">
          Arrange all fragments. Only the fragment at ★ is scored.
        </p>
      )}
      <ol className="space-y-2" aria-label="Ordering answer">
        {ordered.map((key, index) => {
          const option = byKey.get(key);
          if (!option) return null;
          return (
            <li key={key} className="flex min-h-14 items-center gap-2 rounded-xl border border-line bg-surface p-2 pl-3 dark:bg-[#1B1915]">
              <span className="flex w-8 shrink-0 items-center justify-center gap-0.5 font-display text-lg text-muted">
                {index + 1}
                {index === starPosition && <span className="text-amber-600" aria-label="Star-scored position">★</span>}
              </span>
              <span className="min-w-0 flex-1 break-words text-[15px] [overflow-wrap:anywhere]">{localize(option.text, language)}</span>
              <button type="button" disabled={disabled || index === 0} onClick={() => move(index, -1)}
                aria-label={`Move item ${index + 1} up`} className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-warm-50 disabled:opacity-30 dark:hover:bg-[#2D2A23]">
                <ArrowUp className="h-4 w-4" />
              </button>
              <button type="button" disabled={disabled || index === ordered.length - 1} onClick={() => move(index, 1)}
                aria-label={`Move item ${index + 1} down`} className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-warm-50 disabled:opacity-30 dark:hover:bg-[#2D2A23]">
                <ArrowDown className="h-4 w-4" />
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function MatchingInteraction({ question, response, language, disabled, onChange }: Props) {
  const items = matchingItems(question);
  const matches = response?.matches || {};
  if (!items.length) return <p role="alert" className="text-sm text-red-700">Matching prompts are not configured.</p>;
  return (
    <div className="space-y-3">
      {items.map((item) => (
        <label key={item.key} className="grid gap-2 rounded-xl border border-line bg-surface p-3 dark:bg-[#1B1915] sm:grid-cols-[1fr_minmax(180px,0.8fr)] sm:items-center">
          <span className="break-words text-[15px] [overflow-wrap:anywhere]">{localize(item.label, language)}</span>
          <select value={matches[item.key] || ''} disabled={disabled}
            onChange={(event) => onChange({ matches: { ...matches, [item.key]: event.target.value } })}
            className="min-h-11 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-amber-500 dark:bg-[#12110E] dark:text-slate-100">
            <option value="">Choose a match</option>
            {question.options.map((option) => <option key={option.key} value={option.key}>
              {option.key}. {localize(option.text, language)}
            </option>)}
          </select>
        </label>
      ))}
    </div>
  );
}

export function TextInteraction({ question, response, disabled, onChange }: Omit<Props, 'language'>) {
  return (
    <label className="block">
      <span className="sr-only">Your answer</span>
      {question.interactionType === 'SHORT_ANSWER' ? (
        <textarea value={response?.text || ''} disabled={disabled} maxLength={10000} rows={3}
          onChange={(event) => onChange({ text: event.target.value })}
          placeholder="Type your answer"
          className="w-full resize-y rounded-xl border border-line bg-surface p-3 text-base leading-7 text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-amber-500 dark:bg-[#1B1915] dark:text-slate-100" />
      ) : (
        <input value={response?.text || ''} disabled={disabled} maxLength={2000} autoComplete="off"
          onChange={(event) => onChange({ text: event.target.value })} placeholder="Type the missing text"
          className="min-h-12 w-full rounded-xl border border-line bg-surface px-3 text-base text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-amber-500 dark:bg-[#1B1915] dark:text-slate-100" />
      )}
    </label>
  );
}

export function WritingInteraction({ response, disabled, onChange }: Omit<Props, 'language' | 'question'>) {
  const text = response?.text || '';
  return (
    <div>
      <textarea value={text} disabled={disabled} maxLength={50000} rows={12}
        onChange={(event) => onChange({ text: event.target.value })}
        aria-label="Writing response" placeholder="Write your response here. Your draft is autosaved."
        className="min-h-64 w-full resize-y rounded-xl border border-line bg-surface p-4 text-base leading-7 text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-amber-500 dark:bg-[#1B1915] dark:text-slate-100" />
      <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-muted">
        <span>{text.trim() ? text.trim().split(/\s+/).length : 0} words · {text.length}/50,000 characters</span>
        <span>Reviewer feedback is not an official band or score.</span>
      </div>
    </div>
  );
}
