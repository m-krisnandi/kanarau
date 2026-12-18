import { useCallback, useEffect, useRef, useState } from 'react';
import { exerciseApi } from '@/services/exerciseApi';
import type { ExerciseAttempt, ExerciseResponse } from '@/types/exercise';

type PendingResponse = { response: ExerciseResponse; startedAt: number };

export function useExerciseAttempt(attemptId: string) {
  const [attempt, setAttempt] = useState<ExerciseAttempt | null>(null);
  const [answers, setAnswers] = useState<Record<number, ExerciseResponse>>({});
  const [loading, setLoading] = useState(true);
  const [savingCount, setSavingCount] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const attemptRef = useRef<ExerciseAttempt | null>(null);
  const answersRef = useRef<Record<number, ExerciseResponse>>({});
  const pending = useRef(new Map<number, PendingResponse>());
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const inFlight = useRef(new Map<number, Promise<void>>());
  const questionStarted = useRef(new Map<number, number>());

  const applyAttempt = useCallback((value: ExerciseAttempt) => {
    attemptRef.current = value;
    setAttempt(value);
    const restored = Object.fromEntries(Object.entries(value.savedResponses || {})
      .map(([key, response]) => [Number(key), response])) as Record<number, ExerciseResponse>;
    answersRef.current = restored;
    setAnswers(restored);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const value = await exerciseApi.attempt(attemptId);
      applyAttempt(value);
      if (value.status === 'IN_PROGRESS') {
        try {
          const cached = JSON.parse(localStorage.getItem(`kanarau-attempt-draft-${attemptId}`) || '{}') as Record<number, ExerciseResponse>;
          const merged = { ...answersRef.current, ...cached };
          answersRef.current = merged;
          setAnswers(merged);
          Object.entries(cached).forEach(([key, response]) => {
            const questionId = Number(key);
            if (JSON.stringify(value.savedResponses?.[key]) !== JSON.stringify(response)) {
              pending.current.set(questionId, { response, startedAt: Date.now() });
            }
          });
        } catch {
          localStorage.removeItem(`kanarau-attempt-draft-${attemptId}`);
        }
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Attempt could not be loaded');
    } finally {
      setLoading(false);
    }
  }, [attemptId, applyAttempt]);

  useEffect(() => { void load(); }, [load]);

  const flushQuestion = useCallback(async (questionId: number) => {
    const timer = timers.current.get(questionId);
    if (timer) clearTimeout(timer);
    timers.current.delete(questionId);
    const previous = inFlight.current.get(questionId);
    if (previous) await previous.catch(() => {});
    const item = pending.current.get(questionId);
    if (!item || !attemptRef.current || attemptRef.current.status !== 'IN_PROGRESS') return;

    const operation = (async () => {
      pending.current.delete(questionId);
      setSavingCount((count) => count + 1);
      try {
        const elapsed = Math.max(0, Date.now() - item.startedAt);
        const saved = await exerciseApi.save(attemptId, questionId, item.response, elapsed);
        attemptRef.current = saved;
        setAttempt(saved);
        setSaveError(null);
        if (!pending.current.has(questionId)) {
          try {
            const cacheKey = `kanarau-attempt-draft-${attemptId}`;
            const cached = JSON.parse(localStorage.getItem(cacheKey) || '{}') as Record<number, ExerciseResponse>;
            if (JSON.stringify(cached[questionId]) === JSON.stringify(item.response)) {
              delete cached[questionId];
              localStorage.setItem(cacheKey, JSON.stringify(cached));
            }
          } catch {
            // A response already confirmed by the server does not depend on device storage.
          }
        }
      } catch (cause) {
        if (!pending.current.has(questionId)) pending.current.set(questionId, item);
        setSaveError(cause instanceof Error ? cause.message : 'Response was not saved');
        throw cause;
      } finally {
        setSavingCount((count) => Math.max(0, count - 1));
        inFlight.current.delete(questionId);
      }
    })();
    inFlight.current.set(questionId, operation);
    return operation;
  }, [attemptId]);

  const flushAll = useCallback(async () => {
    const ids = new Set([...pending.current.keys(), ...inFlight.current.keys()]);
    await Promise.all([...ids].map((id) => flushQuestion(id)));
  }, [flushQuestion]);

  const updateResponse = useCallback((questionId: number, response: ExerciseResponse) => {
    if (!questionStarted.current.has(questionId)) questionStarted.current.set(questionId, Date.now());
    const next = { ...answersRef.current, [questionId]: response };
    answersRef.current = next;
    setAnswers(next);
    try {
      localStorage.setItem(`kanarau-attempt-draft-${attemptId}`, JSON.stringify(next));
    } catch {
      // The in-memory response remains usable when device storage is unavailable.
    }
    pending.current.set(questionId, {
      response,
      startedAt: questionStarted.current.get(questionId) || Date.now(),
    });
    setSaveError(null);
    const existing = timers.current.get(questionId);
    if (existing) clearTimeout(existing);
    timers.current.set(questionId, setTimeout(() => {
      void flushQuestion(questionId).catch(() => {});
    }, 500));
  }, [flushQuestion]);

  const noteQuestion = useCallback((questionId: number) => {
    if (!questionStarted.current.has(questionId)) questionStarted.current.set(questionId, Date.now());
  }, []);

  const submit = useCallback(async (skipProduction = false) => {
    if (!attemptRef.current || attemptRef.current.status !== 'IN_PROGRESS') return attemptRef.current;
    if (!navigator.onLine) throw new Error('Reconnect before submitting this attempt.');
    setSubmitting(true);
    setError(null);
    try {
      await flushAll();
      const current = attemptRef.current;
      if (!skipProduction) {
        for (const question of current.exercise.content.questions) {
          const response = answersRef.current[question.id];
          if (question.interactionType === 'WRITING' && response?.text?.trim()) {
            await exerciseApi.submitWriting(attemptId, question.id, response.text);
          } else if (question.interactionType === 'SPEAKING' && response?.recordingAssetId) {
            await exerciseApi.submitRecording(attemptId, question.id, response.recordingAssetId);
          }
        }
      }
      const submitted = await exerciseApi.submit(attemptId);
      localStorage.removeItem(`kanarau-attempt-draft-${attemptId}`);
      applyAttempt(submitted);
      return submitted;
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Attempt could not be submitted';
      setError(message);
      throw cause;
    } finally {
      setSubmitting(false);
    }
  }, [attemptId, applyAttempt, flushAll]);

  useEffect(() => {
    if (!loading && online && pending.current.size > 0) void flushAll().catch(() => {});
  }, [loading, online, flushAll]);

  useEffect(() => {
    const handleOnline = () => {
      setOnline(true);
      void flushAll().then(load).catch(() => {});
    };
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [flushAll, load]);

  useEffect(() => () => {
    timers.current.forEach(clearTimeout);
    void flushAll().catch(() => {});
  }, [flushAll]);

  useEffect(() => {
    if (!attempt?.deadlineAt || attempt.status !== 'IN_PROGRESS') {
      setRemainingSeconds(null);
      return;
    }
    const update = () => setRemainingSeconds(Math.max(0,
      Math.ceil((new Date(attempt.deadlineAt as string).getTime() - Date.now()) / 1000)));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [attempt?.deadlineAt, attempt?.status]);

  return {
    attempt,
    answers,
    loading,
    saving: savingCount > 0 || pending.current.size > 0,
    submitting,
    error,
    saveError,
    online,
    remainingSeconds,
    updateResponse,
    noteQuestion,
    flushAll,
    submit,
    reload: load,
  };
}
