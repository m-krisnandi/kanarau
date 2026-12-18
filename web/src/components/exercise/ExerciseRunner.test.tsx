import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ExerciseRunner } from './ExerciseRunner';
import type { ExerciseAttempt } from '@/types/exercise';

const mocks = vi.hoisted(() => ({
  updateResponse: vi.fn(),
  noteQuestion: vi.fn(),
  submit: vi.fn(),
  reload: vi.fn(),
}));
const state = vi.hoisted(() => ({ current: null as any }));

vi.mock('@/hooks/useExerciseAttempt', () => ({ useExerciseAttempt: () => state.current }));
vi.mock('@/stores/languageStore', () => ({ useTranslation: () => ({ language: 'en' }) }));

function makeAttempt(status: ExerciseAttempt['status'] = 'IN_PROGRESS'): ExerciseAttempt {
  const questions = [
    {
      id: 1, position: 1, interactionType: 'SINGLE_CHOICE' as const, prompt: { en: 'First question' }, points: 1,
      options: [{ id: 11, key: 'A', text: { en: 'First answer' } }, { id: 12, key: 'B', text: { en: 'Second answer' } }],
      answerKey: { correct: ['SECRET_CORRECT_ANSWER'] },
    },
    {
      id: 2, position: 2, interactionType: 'SINGLE_CHOICE' as const, prompt: { en: 'Second question' }, points: 1,
      options: [{ id: 21, key: 'A', text: { en: 'Third answer' } }, { id: 22, key: 'B', text: { en: 'Fourth answer' } }],
    },
  ];
  return {
    id: 'attempt-1', moduleId: 10, revisionId: 20, mode: 'PRACTICE', status,
    startedAt: '2026-12-18T08:00:00Z', savedResponses: {},
    exercise: {
      module: {
        id: 10, moduleKey: 'en-test', trackCode: 'EN', examFamily: 'TOEIC_LR', levelCode: 'TOEIC-1',
        skill: 'GRAMMAR', kind: 'PRACTICE', title: { en: 'Runner test' }, origin: 'ORIGINAL',
        reviewStatus: 'APPROVED', revisionId: 20, version: 1,
      },
      content: { revisionId: 20, version: 1, stimuli: [], questions },
    },
  } as unknown as ExerciseAttempt;
}

function renderRunner() {
  return render(
    <MemoryRouter initialEntries={['/attempts/attempt-1']}>
      <Routes>
        <Route path="/attempts/:attemptId" element={<ExerciseRunner attemptId="attempt-1" />} />
        <Route path="/attempts/:attemptId/result" element={<p>Result screen</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ExerciseRunner', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
    mocks.submit.mockResolvedValue(makeAttempt('SUBMITTED'));
    state.current = {
      attempt: makeAttempt(), answers: {}, loading: false, saving: false, submitting: false,
      error: null, saveError: null, online: true, remainingSeconds: null,
      updateResponse: mocks.updateResponse, noteQuestion: mocks.noteQuestion,
      submit: mocks.submit, reload: mocks.reload,
    };
  });

  it('supports answering, keyboard-safe confirmation, and submission navigation without exposing keys', async () => {
    const user = userEvent.setup();
    renderRunner();
    await user.click(screen.getByRole('radio', { name: /First answer/ }));
    expect(mocks.updateResponse).toHaveBeenCalledWith(1, { selected: ['A'] });
    expect(screen.queryByText(/SECRET_CORRECT_ANSWER/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { name: 'Second question' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Finish' }));
    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('2 questions are unanswered');
    await waitFor(() => expect(dialog).toHaveFocus());
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Finish' }));
    await user.click(screen.getByRole('button', { name: 'Submit now' }));
    expect(mocks.submit).toHaveBeenCalledOnce();
    expect(await screen.findByText('Result screen')).toBeInTheDocument();
  });

  it('shows server-derived remaining time and disables offline submission', () => {
    const attempt = { ...makeAttempt(), mode: 'TIMED' as const, deadlineAt: '2026-12-18T08:10:00Z' };
    state.current = { ...state.current, attempt, remainingSeconds: 45, online: false };
    renderRunner();
    expect(screen.getByRole('timer')).toHaveTextContent('00:45');
    expect(screen.getByText(/Offline · keep this page open/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Finish attempt' })).toBeDisabled();
  });

  it('redirects a completed attempt to its result instead of reopening answers', async () => {
    state.current = { ...state.current, attempt: makeAttempt('SUBMITTED') };
    renderRunner();
    expect(await screen.findByText('Result screen')).toBeInTheDocument();
  });

  it('marks the star-scored ordering position without exposing the answer key', async () => {
    const attempt = makeAttempt();
    attempt.exercise.content.questions = [{
      id: 3, position: 1, interactionType: 'ORDERING', prompt: { en: 'Arrange the sentence' },
      interactionConfig: { starPosition: 2 }, points: 1,
      options: ['A', 'B', 'C', 'D'].map((key, index) => ({
        id: 30 + index, key, text: { en: `Fragment ${key}` },
      })),
    }];
    state.current = { ...state.current, attempt };
    renderRunner();

    expect(screen.getByText('Only the fragment at ★ is scored.', { exact: false })).toBeInTheDocument();
    expect(screen.getByLabelText('Star-scored position')).toBeInTheDocument();
    await waitFor(() => expect(mocks.updateResponse).toHaveBeenCalledWith(3, { ordered: ['A', 'B', 'C', 'D'] }));
  });
});
