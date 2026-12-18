import type { DeckProgress, OverallStats, DayStats } from '@/types';

export function getUserKey(user: { id?: number | string | null; email?: string | null } | null | undefined): string {
  if (user?.id) return String(user.id);
  if (user?.email) return user.email.trim().toLowerCase();
  return 'guest';
}

export interface ActiveStudySession {
  deckId: string | number;
  studyMode?: string | null;
  currentIndex: number;
  totalCards: number;
  cards: any[];
  initialCards: any[];
  retryKotobaIds: (number | string)[];
  answers: any[];
  percent: number;
  timestamp: number;
  language?: string;
  trackCode?: string;
}

export function getActiveSessionKey(userKey: string, deckId: string | number, studyMode?: string | null): string {
  const modeKey = studyMode ? `_${studyMode}` : '';
  return `kanarau_active_session_${userKey}_${deckId}${modeKey}`;
}

export function saveActiveStudySession(userKey: string, session: ActiveStudySession) {
  try {
    localStorage.setItem(getActiveSessionKey(userKey, session.deckId, session.studyMode), JSON.stringify(session));
  } catch (err) {
    console.error('Failed to save active study session', err);
  }
}

export function getActiveStudySession(userKey: string, deckId: string | number, studyMode?: string | null): ActiveStudySession | null {
  try {
    const data = localStorage.getItem(getActiveSessionKey(userKey, deckId, studyMode));
    if (!data) return null;
    const parsed: ActiveStudySession = JSON.parse(data);
    if (parsed && Array.isArray(parsed.cards) && parsed.cards.length > 0 &&
      typeof parsed.currentIndex === 'number' && parsed.currentIndex >= 0 && parsed.currentIndex < parsed.cards.length) {
      return parsed;
    }
  } catch {}
  return null;
}

export function clearActiveStudySession(userKey: string, deckId: string | number, studyMode?: string | null) {
  try {
    localStorage.removeItem(getActiveSessionKey(userKey, deckId, studyMode));
  } catch {}
}

function notifyProgressChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('kanarau_progress_updated'));
}

export function recordBunpoCompletion(userKey: string, unitId: string, _questionCount = 6, _durationMinutes = 5, _earnedXp = 0) {
  try {
    const key = `kanarau_bunpo_results_${userKey}`;
    const existing = JSON.parse(localStorage.getItem(key) || '{}');
    existing[unitId] = { completedAt: new Date().toISOString(), deviceOnly: true };
    localStorage.setItem(key, JSON.stringify(existing));
  } catch {}
}

export function recordDokkaiCompletion(userKey: string, passageId: string, seconds: number, correctCount: number, totalCount: number) {
  try {
    const key = `kanarau_dokkai_results_${userKey}`;
    const existing = JSON.parse(localStorage.getItem(key) || '{}');
    existing[passageId] = { correctCount, totalCount, seconds, completedAt: new Date().toISOString(), deviceOnly: true };
    localStorage.setItem(key, JSON.stringify(existing));
  } catch {}
}

export function recordChoukaiCompletion(userKey: string, questionId: string, isCorrect: boolean) {
  try {
    const key = `kanarau_choukai_results_${userKey}`;
    const existing = JSON.parse(localStorage.getItem(key) || '{}');
    existing[questionId] = { isCorrect, completedAt: new Date().toISOString(), deviceOnly: true };
    localStorage.setItem(key, JSON.stringify(existing));
  } catch {}
}

export function recordReviewCompletion(_userKey: string, _cardsReviewed: number, _durationMs = 60000) {
  notifyProgressChanged();
}

export function mergeDeckProgress(decks: DeckProgress[], _userKey?: string): DeckProgress[] {
  return decks;
}

export function mergeTrackDeckProgress<T>(decks: T[], _userKey?: string, _track?: string): T[] {
  return decks;
}

const emptyStats: OverallStats = {
  current_streak: 0,
  longest_streak: 0,
  total_study_days: 0,
  total_study_time_minutes: 0,
  total_cards_learned: 0,
  average_accuracy: 0,
  total_xp: 0,
};

export function mergeOverallStats(stats: OverallStats | null, _userKey?: string): OverallStats {
  return stats || emptyStats;
}

export function mergeTrackOverallStats(stats: OverallStats | null, _userKey?: string, _track?: string): OverallStats {
  return stats || emptyStats;
}

export function mergeCalendarDays(days: DayStats[], _userKey?: string): DayStats[] {
  return days;
}

export function mergeTrackCalendarDays(days: DayStats[], _userKey?: string, _track?: string): DayStats[] {
  return days;
}
