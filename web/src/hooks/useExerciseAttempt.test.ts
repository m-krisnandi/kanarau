import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useExerciseAttempt } from './useExerciseAttempt';
import type { ExerciseAttempt, ExerciseResponse } from '@/types/exercise';

const api = vi.hoisted(() => ({
  attempt: vi.fn(),
  save: vi.fn(),
  submit: vi.fn(),
  submitWriting: vi.fn(),
  submitRecording: vi.fn(),
}));

vi.mock('@/services/exerciseApi', () => ({ exerciseApi: api }));

function makeAttempt(
  savedResponses: Record<string, ExerciseResponse> = {},
  status: ExerciseAttempt['status'] = 'IN_PROGRESS',
): ExerciseAttempt {
  return {
    id: 'attempt-1', moduleId: 10, revisionId: 20, mode: 'PRACTICE', status,
    startedAt: '2026-12-18T08:00:00Z', savedResponses,
    exercise: {
      module: {
        id: 10, moduleKey: 'en-test', trackCode: 'EN', examFamily: 'TOEIC_LR', levelCode: 'TOEIC-1',
        skill: 'GRAMMAR', kind: 'PRACTICE', title: { en: 'Test' }, origin: 'ORIGINAL',
        reviewStatus: 'APPROVED', revisionId: 20, version: 1,
      },
      content: {
        revisionId: 20, version: 1, stimuli: [],
        questions: [{
          id: 1, position: 1, interactionType: 'SINGLE_CHOICE', prompt: { en: 'Choose one' }, points: 1,
          options: [
            { id: 11, key: 'A', text: { en: 'First' } },
            { id: 12, key: 'B', text: { en: 'Second' } },
          ],
        }],
      },
    },
  };
}

describe('useExerciseAttempt', () => {
  let online: boolean;

  beforeEach(() => {
    Object.values(api).forEach((mock) => mock.mockReset());
    online = true;
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online });
    api.attempt.mockImplementation(async () => makeAttempt());
    api.save.mockImplementation(async (_attemptId, questionId, response) => makeAttempt({ [questionId]: response }));
    api.submit.mockImplementation(async () => makeAttempt({ 1: { selected: ['A'] } }, 'SUBMITTED'));
  });

  it('restores a response-only local draft over the older server response', async () => {
    api.attempt.mockResolvedValue(makeAttempt({ 1: { selected: ['A'] } }));
    localStorage.setItem('kanarau-attempt-draft-attempt-1', JSON.stringify({ 1: { selected: ['B'] } }));
    const { result } = renderHook(() => useExerciseAttempt('attempt-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.answers[1]).toEqual({ selected: ['B'] });
    expect(JSON.stringify(result.current.attempt?.exercise.content.questions[0])).not.toContain('answerKey');
  });

  it('keeps the newest answer when an older in-flight save fails', async () => {
    let rejectFirst!: (error: Error) => void;
    api.save.mockImplementationOnce(() => new Promise<ExerciseAttempt>((_resolve, reject) => { rejectFirst = reject; }));
    const { result } = renderHook(() => useExerciseAttempt('attempt-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => result.current.updateResponse(1, { selected: ['A'] }));
    let firstFlush!: Promise<void>;
    act(() => { firstFlush = result.current.flushAll(); });
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    act(() => result.current.updateResponse(1, { selected: ['B'] }));
    await act(async () => {
      rejectFirst(new Error('connection lost'));
      await expect(firstFlush).rejects.toThrow('connection lost');
    });
    expect(result.current.answers[1]).toEqual({ selected: ['B'] });

    await act(async () => { await result.current.flushAll(); });
    expect(api.save.mock.calls.map((call) => call[2])).toEqual([{ selected: ['A'] }, { selected: ['B'] }]);
    expect(result.current.answers[1]).toEqual({ selected: ['B'] });
    expect(result.current.saveError).toBeNull();
    expect(localStorage.getItem('kanarau-attempt-draft-attempt-1')).toBe('{}');
  });

  it('flushes pending answers before idempotent submission and clears the draft', async () => {
    const { result } = renderHook(() => useExerciseAttempt('attempt-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => result.current.updateResponse(1, { selected: ['A'] }));
    await act(async () => { await result.current.submit(); });

    expect(api.save.mock.invocationCallOrder[0]).toBeLessThan(api.submit.mock.invocationCallOrder[0]!);
    expect(api.submit).toHaveBeenCalledWith('attempt-1');
    expect(result.current.attempt?.status).toBe('SUBMITTED');
    expect(localStorage.getItem('kanarau-attempt-draft-attempt-1')).toBeNull();
  });

  it('refuses offline submission instead of claiming local completion', async () => {
    const { result } = renderHook(() => useExerciseAttempt('attempt-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    online = false;
    await act(async () => {
      await expect(result.current.submit()).rejects.toThrow('Reconnect before submitting this attempt.');
    });
    expect(api.submit).not.toHaveBeenCalled();
    expect(result.current.attempt?.status).toBe('IN_PROGRESS');
  });

  it('flushes a cached response and reloads after reconnecting', async () => {
    online = false;
    localStorage.setItem('kanarau-attempt-draft-attempt-1', JSON.stringify({ 1: { selected: ['B'] } }));
    const { result } = renderHook(() => useExerciseAttempt('attempt-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(api.save).not.toHaveBeenCalled();

    api.attempt.mockResolvedValue(makeAttempt({ 1: { selected: ['B'] } }));
    await act(async () => {
      online = true;
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(api.save).toHaveBeenCalledWith('attempt-1', 1, { selected: ['B'] }, expect.any(Number)));
    await waitFor(() => expect(api.attempt).toHaveBeenCalledTimes(2));
    expect(result.current.answers[1]).toEqual({ selected: ['B'] });
  });
});
