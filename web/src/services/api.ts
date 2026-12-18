import type {
  AuthResponse,
  Deck,
  Kotoba,
  Kanji,
  ReviewStats,
  SessionResult,
  OverallStats,
  MonthlyCalendar,
  DeckProgress,
  JLPTCountdown,
  SearchResult,
  QuizCard,
  QuizAnswer,
  ApiResponse,
  User,
  AdminOverview,
  AdminUserStats,
  AdminUserDetail,
  UserFeedbackItem,
  SubmitFeedbackPayload,
  LeaderboardData,
  CourseTrackDto,
  CourseLevelDto,
  CourseDeckDto,
  CourseCardDto,
  SwitchCoursePayload,
} from '@/types';

const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');
const BASE_URL = `${API_BASE}/api/v1`;

let inMemoryToken: string | null = null;

export const setAuthToken = (token: string | null) => {
  inMemoryToken = token;
};

export function getToken(): string | null {
  if (inMemoryToken) return inMemoryToken;
  try {
    const stored = localStorage.getItem('kanarau-auth');
    if (stored) {
      const parsed = JSON.parse(stored);
      const t = parsed?.state?.token ?? null;
      if (t) {
        inMemoryToken = t;
        return t;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

/** Authenticated fetch that returns the raw Response (for callers that inspect status codes themselves). */
export async function apiFetch(endpoint: string, options: RequestInit = {}): Promise<Response> {
  const token = getToken();
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return fetch(`${BASE_URL}${endpoint}`, { ...options, headers });
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getToken();
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...((options.headers as Record<string, string>) ?? {}),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throw new Error(
      (errorBody as { error?: string }).error ??
        `Request failed: ${response.status}`
    );
  }

  return response.json() as Promise<T>;
}

// ─── Auth ────────────────────────────────────────────────────────────
export const authApi = {
  login(email: string, password: string) {
    return request<ApiResponse<AuthResponse>>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  register(name: string, email: string, password: string) {
    return request<ApiResponse<AuthResponse>>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
  },

  forgotPassword(email: string, newPassword: string) {
    return request<ApiResponse<string>>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email, newPassword }),
    });
  },

  me() {
    return request<ApiResponse<AuthResponse['user']>>('/auth/me');
  },

  updateLevel(level: string) {
    return request<ApiResponse<User>>('/auth/level', {
      method: 'PUT',
      body: JSON.stringify({ level }),
    });
  },

  changePassword(newPassword: string) {
    return request<ApiResponse<string>>('/auth/password', {
      method: 'PUT',
      body: JSON.stringify({ newPassword }),
    });
  },

  updateDiscord(
    discordUsername?: string | null,
    discordWebhookUrl?: string | null,
    discordNotificationsEnabled?: boolean
  ) {
    return request<ApiResponse<User>>('/auth/discord', {
      method: 'PUT',
      body: JSON.stringify({
        discordUsername,
        discordWebhookUrl,
        discordNotificationsEnabled,
      }),
    });
  },

  testDiscordNotification(discordWebhookUrl?: string | null) {
    return request<ApiResponse<{ sent: boolean; message: string; mode?: string }>>(
      '/auth/discord/test',
      {
        method: 'POST',
        body: JSON.stringify({ discordWebhookUrl }),
      }
    );
  },

  testDiscord(discordWebhookUrl?: string | null) {
    return this.testDiscordNotification(discordWebhookUrl);
  },

  updateLanguage(language: string) {
    return request<ApiResponse<User>>('/auth/language', {
      method: 'PUT',
      body: JSON.stringify({ language }),
    });
  },

  refreshToken(token?: string | null) {
    return request<ApiResponse<AuthResponse>>('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ token: token || undefined }),
    });
  },
};

// ─── Decks ───────────────────────────────────────────────────────────
export const deckApi = {
  list(level?: string) {
    const query = level ? '?level=' + encodeURIComponent(level) : '';
    return request<ApiResponse<Deck[]>>('/decks' + query);
  },

  get(id: string) {
    return request<ApiResponse<Deck>>(`/decks/${id}`);
  },

  getCards(deckId: string | number, lang?: string) {
    const query = lang ? `?lang=${encodeURIComponent(lang)}` : '';
    return request<ApiResponse<QuizCard[]>>(`/decks/${deckId}/cards${query}`);
  },

  getKotoba(deckId: string | number) {
    return request<ApiResponse<Kotoba[]>>(`/decks/${deckId}/kotoba`);
  },
};

// ─── Study ───────────────────────────────────────────────────────────
export const studyApi = {
  submitSession(result: SessionResult) {
    return request<ApiResponse<{
      xp_gained: number;
      correct_count: number;
      total_cards: number;
      total_xp: number;
      streak: number;
    }>>('/study/submit', {
      method: 'POST',
      body: JSON.stringify(result),
    });
  },

  submitAnswer(answer: QuizAnswer) {
    return request<ApiResponse<void>>('/study/answer', {
      method: 'POST',
      body: JSON.stringify(answer),
    });
  },

};

// ─── Review ──────────────────────────────────────────────────────────
export const reviewApi = {
  getStats() {
    return request<ApiResponse<ReviewStats>>('/review/stats');
  },

  getQueue(lang?: string) {
    const query = lang ? `?lang=${encodeURIComponent(lang)}` : '';
    return request<ApiResponse<QuizCard[]>>(`/review/queue${query}`);
  },

  submitReview(answers: QuizAnswer[]) {
    return request<ApiResponse<{
      xp_gained: number;
      correct_count: number;
      total_cards: number;
      streak: number;
      total_xp: number;
    }>>('/review/submit', {
      method: 'POST',
      body: JSON.stringify({ answers }),
    });
  },
};

// ─── Dictionary ──────────────────────────────────────────────────────
export const jishoApi = {
  search(query: string, lang?: string, level?: string) {
    const langParam = lang ? `&lang=${encodeURIComponent(lang)}` : '';
    const levelParam = level && level !== 'all' ? `&level=${encodeURIComponent(level)}` : '';
    return request<ApiResponse<SearchResult[]>>(
      `/jisho/search?q=${encodeURIComponent(query)}${langParam}${levelParam}`
    );
  },

  getKotoba(id: string | number, lang?: string) {
    const query = lang ? `?lang=${encodeURIComponent(lang)}` : '';
    return request<ApiResponse<Kotoba>>(`/jisho/kotoba/${id}${query}`);
  },

  getKanji(id: string | number, lang?: string) {
    const query = lang ? `?lang=${encodeURIComponent(lang)}` : '';
    return request<ApiResponse<Kanji>>(`/jisho/kanji/${id}${query}`);
  },

  getRelatedKotoba(kanjiId: string, lang?: string) {
    const query = lang ? `?lang=${encodeURIComponent(lang)}` : '';
    return request<ApiResponse<Kotoba[]>>(`/jisho/kanji/${kanjiId}/kotoba${query}`);
  },
};

// ─── Progress ────────────────────────────────────────────────────────
export const progressApi = {
  getOverallStats(track?: string) {
    const query = track ? `?track=${encodeURIComponent(track)}` : '';
    return request<ApiResponse<OverallStats>>(`/progress/stats${query}`);
  },

  getCalendar(year?: number, month?: number, track?: string) {
    const params = new URLSearchParams();
    if (year) params.set('year', String(year));
    if (month) params.set('month', String(month));
    if (track) params.set('track', track);
    const query = params.toString() ? `?${params.toString()}` : '';
    return request<ApiResponse<MonthlyCalendar>>(
      `/progress/calendar${query}`
    );
  },

  getDeckProgress() {
    return request<ApiResponse<DeckProgress[]>>('/progress/decks');
  },

  getJLPTCountdown() {
    return request<ApiResponse<JLPTCountdown>>('/progress/jlpt-countdown');
  },
};

// ─── Feedback ────────────────────────────────────────────────────────
export const feedbackApi = {
  submit(payload: SubmitFeedbackPayload) {
    return request<ApiResponse<UserFeedbackItem>>("/feedback", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
};

// ─── Admin ───────────────────────────────────────────────────────────
export const adminApi = {
  getOverview() {
    return request<ApiResponse<AdminOverview>>("/admin/overview");
  },

  getUsers() {
    return request<ApiResponse<AdminUserStats[]>>("/admin/users");
  },

  getUserDetail(userId: number | string) {
    return request<ApiResponse<AdminUserDetail>>("/admin/users/" + userId);
  },

  updateUserRole(userId: number | string, role: 'ADMIN' | 'USER') {
    return request<ApiResponse<AdminUserStats>>("/admin/users/" + userId + "/role", {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
  },

  createOrPromoteAdmin(payload: { email: string; name?: string; password?: string }) {
    return request<ApiResponse<AdminUserStats>>('/admin/users/admin', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getFeedbacks() {
    return request<ApiResponse<UserFeedbackItem[]>>("/admin/feedbacks");
  },

  updateFeedbackStatus(id: number, status: "PENDING" | "REVIEWED" | "RESOLVED") {
    return request<ApiResponse<UserFeedbackItem>>("/admin/feedbacks/" + id + "/status", {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
  },

  deleteFeedback(id: number) {
    return request<ApiResponse<string>>("/admin/feedbacks/" + id, {
      method: "DELETE",
    });
  },
};

// ─── Leaderboard ───────────────────────────────────────────────────────
export const leaderboardApi = {
  getLeaderboard(track?: string) {
    const query = track ? `?track=${encodeURIComponent(track)}` : '';
    return request<ApiResponse<LeaderboardData>>(`/leaderboard${query}`);
  },
};

// ─── Courses & Multi-Language Tracks ──────────────────────────────────
export interface CourseDictionaryEntry {
  id: number;
  deck_id: number;
  level_code: string;
  target_text: string;
  reading?: string | null;
  item_type: string;
  meaning: string;
  notes?: string | null;
  example_sentence?: string | null;
  example_meaning?: string | null;
}

export const courseApi = {
  getTracks(lang: string = 'en') {
    return request<ApiResponse<CourseTrackDto[]>>(`/courses/tracks?lang=${encodeURIComponent(lang)}`);
  },

  getLevels(trackCode: string, lang: string = 'en') {
    return request<ApiResponse<CourseLevelDto[]>>(`/courses/${trackCode}/levels?lang=${encodeURIComponent(lang)}`);
  },

  getDecks(trackCode: string, level?: string, lang: string = 'en') {
    const qLevel = level ? `&level=${encodeURIComponent(level)}` : '';
    return request<ApiResponse<CourseDeckDto[]>>(`/courses/${trackCode}/decks?lang=${encodeURIComponent(lang)}${qLevel}`);
  },

  getCards(trackCode: string, deckId: number | string, lang: string = 'en') {
    return request<ApiResponse<CourseCardDto[]>>(`/courses/${trackCode}/decks/${deckId}/cards?lang=${encodeURIComponent(lang)}`);
  },

  search(trackCode: string, q: string, lang: string = 'en', level?: string, limit = 60) {
    const params = new URLSearchParams({ q, lang, limit: String(limit) });
    if (level) params.set('level', level);
    return request<ApiResponse<CourseDictionaryEntry[]>>(`/courses/${trackCode}/search?${params.toString()}`);
  },

  switchCourse(payload: SwitchCoursePayload) {
    return request<ApiResponse<User>>('/courses/switch', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
};

