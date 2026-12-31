import type {
  AnalyticsOverview,
  AppSettings,
  AuthResponse,
  AuthUser,
  CraftSketchPromptResponse,
  DashboardData,
  DrawThingsEssence,
  DrawThingsGenerateResponse,
  DrawThingsStatus,
  ExamPaperCreateRequest,
  ExamPaperRecord,
  Forecast2027GenerateRequest,
  Forecast2027GenerateResponse,
  Forecast2027PatternsResponse,
  GeneratedQuestion,
  GenerateQuestionsRequest,
  GenerateQuestionsResponse,
  HistoricalQuestion,
  LLMConnectionStatus,
  ParsedQuestionDraft,
  PartBTrackInfo,
  PracticeAttempt,
  ProviderType,
  SketchStylePreset,
  TaxonomyData,
  VisualLearningRecord,
  VisualLibraryCatalogue,
  VisualLibraryItemProgress,
  DailyWorkoutItem,
  WeakArea,
} from './types';

const rawEnvUrl = String(import.meta.env.VITE_API_BASE_URL || '').trim();
// Auto-correct any legacy typo where '-lab' was omitted from the Render subdomain
const cleanUrl =
  rawEnvUrl.includes('dat-practice-backend.onrender.com') || !rawEnvUrl
    ? 'https://dat-practice-lab.onrender.com'
    : rawEnvUrl;

export const API_BASE =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ? 'http://127.0.0.1:8000/api'
    : `${cleanUrl.replace(/\/$/, '')}/api`;

export const DEFAULT_PROFILE_CODE = 'ANONYMOUS';
const PROFILE_SESSION_KEY = 'dat_session_profile_code';
const AUTH_TOKEN_KEY = 'dat_auth_token';
const AUTH_USER_KEY = 'dat_auth_user';
const HAD_ACCOUNT_KEY = 'dat_had_account';

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(fn: (() => void) | null): void {
  unauthorizedHandler = fn;
}

export function normalizeProfileCode(raw?: string | null): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
  if (!cleaned || cleaned === 'DEFAULT') return DEFAULT_PROFILE_CODE;
  return cleaned;
}

export function getStoredAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const tok = window.localStorage.getItem(AUTH_TOKEN_KEY);
    return tok && tok.trim() ? tok.trim() : null;
  } catch {
    return null;
  }
}

export function getStoredAuthUser(): AuthUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const tok = getStoredAuthToken();
    const raw = window.localStorage.getItem(AUTH_USER_KEY);
    if (!tok || !raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.username || !parsed.profile_code) return null;
    return {
      id: String(parsed.id || ''),
      username: String(parsed.username),
      display_name: String(parsed.display_name || parsed.username),
      profile_code: normalizeProfileCode(parsed.profile_code),
    };
  } catch {
    return null;
  }
}

export function saveAuthSession(auth: AuthResponse): AuthUser {
  const normalizedUser: AuthUser = {
    id: String(auth.user.id || ''),
    username: String(auth.user.username),
    display_name: String(auth.user.display_name || auth.user.username),
    profile_code: normalizeProfileCode(auth.user.profile_code),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(AUTH_TOKEN_KEY, auth.token);
      window.localStorage.setItem(AUTH_USER_KEY, JSON.stringify(normalizedUser));
      window.localStorage.setItem(HAD_ACCOUNT_KEY, '1');
      window.sessionStorage.setItem(PROFILE_SESSION_KEY, normalizedUser.profile_code);
    } catch {
      // ignore storage errors
    }
  }
  return normalizedUser;
}

export function clearAuthSession(): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
      window.localStorage.removeItem(AUTH_USER_KEY);
      window.sessionStorage.removeItem(PROFILE_SESSION_KEY);
    } catch {
      // ignore
    }
  }
}

export function hadPriorAccount(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(HAD_ACCOUNT_KEY) === '1';
  } catch {
    return false;
  }
}

export function getSessionProfileCode(): string | null {
  const authUser = getStoredAuthUser();
  if (authUser?.profile_code) return authUser.profile_code;
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.sessionStorage.getItem(PROFILE_SESSION_KEY);
    if (!stored || !stored.trim()) return null;
    return normalizeProfileCode(stored);
  } catch {
    return null;
  }
}

export function getActiveProfileCode(): string {
  return getStoredAuthUser()?.profile_code || getSessionProfileCode() || DEFAULT_PROFILE_CODE;
}

export function setActiveProfileCode(code: string): string {
  const normalized = normalizeProfileCode(code);
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(PROFILE_SESSION_KEY, normalized);
    } catch {
      // ignore storage quota errors
    }
  }
  return normalized;
}

export function clearActiveProfileCode(): void {
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(PROFILE_SESSION_KEY);
    } catch {
      // ignore
    }
  }
}

export interface LocalProfileCache {
  progressItems: import('./types').PartAQuestionProgressItem[];
  attempts: import('./types').PartAAttemptRecord[];
}

export function loadLocalProfileCache(code: string): LocalProfileCache {
  if (typeof window === 'undefined') return { progressItems: [], attempts: [] };
  try {
    const raw = window.localStorage.getItem(`dat_progress_cache:${normalizeProfileCode(code)}`);
    if (!raw) return { progressItems: [], attempts: [] };
    const parsed = JSON.parse(raw);
    return {
      progressItems: Array.isArray(parsed?.progressItems) ? parsed.progressItems : [],
      attempts: Array.isArray(parsed?.attempts) ? parsed.attempts : [],
    };
  } catch {
    return { progressItems: [], attempts: [] };
  }
}

export function saveLocalProfileCache(
  code: string,
  progressItems: import('./types').PartAQuestionProgressItem[],
  attempts: import('./types').PartAAttemptRecord[]
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `dat_progress_cache:${normalizeProfileCode(code)}`,
      JSON.stringify({ progressItems, attempts })
    );
  } catch {
    // ignore storage quota errors
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token = getStoredAuthToken();
  const resp = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options?.headers || {}),
    },
    ...options,
  });

  if (!resp.ok) {
    if (resp.status === 401 && token && !path.startsWith('/auth/login') && !path.startsWith('/auth/register')) {
      clearAuthSession();
      unauthorizedHandler?.();
    }
    let message = `Request failed (${resp.status})`;
    try {
      const data = await resp.json();
      if (typeof data?.detail === 'string') {
        message = data.detail;
      } else if (Array.isArray(data?.detail)) {
        message = data.detail.map((e: { msg?: string }) => e.msg || JSON.stringify(e)).join('; ');
      }
    } catch {
      const txt = await resp.text();
      if (txt) message = txt.slice(0, 300);
    }
    throw new Error(message);
  }
  return (await resp.json()) as T;
}

export const api = {
  register: (payload: {
    username: string;
    password: string;
    display_name?: string;
    legacy_code?: string;
  }) =>
    request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { username: string; password: string }) =>
    request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getMe: () => request<{ user: AuthUser }>('/auth/me'),

  getTaxonomy: () => request<TaxonomyData>('/taxonomy'),
  getDashboard: () => request<DashboardData>('/dashboard'),
  getSettings: () => request<AppSettings>('/settings'),
  updateSettings: (settings: AppSettings) =>
    request<AppSettings>('/settings', { method: 'PUT', body: JSON.stringify(settings) }),

  getLLMStatus: () => request<LLMConnectionStatus>('/llm/status'),
  testLLM: (payload: {
    provider?: ProviderType;
    base_url?: string;
    api_key?: string;
    model?: string;
  }) => request<LLMConnectionStatus>('/llm/test', { method: 'POST', body: JSON.stringify(payload) }),

  getDrawThingsStatus: () => request<DrawThingsStatus>('/drawthings/status'),
  getDrawThingsEssence: () => request<DrawThingsEssence>('/drawthings/essence'),
  craftSketchPrompt: (payload: {
    title: string;
    scenario: string;
    category: string;
    subquestions?: string[];
    constraints?: string[];
    sketching_requirements?: string[];
    time_minutes?: number;
    style_preset: SketchStylePreset;
  }) =>
    request<CraftSketchPromptResponse>('/drawthings/craft-prompt', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  testDrawThings: (base_url?: string) =>
    request<DrawThingsStatus>('/drawthings/test', {
      method: 'POST',
      body: JSON.stringify({ base_url }),
    }),
  generateReferenceSketch: (payload: {
    question_id?: string;
    question_title?: string;
    category?: string;
    prompt: string;
    negative_prompt?: string;
    style_preset: SketchStylePreset;
    width?: number;
    height?: number;
    steps?: number;
    cfg_scale?: number;
    seed?: number;
    init_image_base64?: string | null;
    denoising_strength?: number;
    older_image_url?: string;
    older_prompt?: string;
  }) =>
    request<DrawThingsGenerateResponse>('/drawthings/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listLearnedRules: (category?: string) => {
    const q = category ? `?category=${encodeURIComponent(category)}` : '';
    return request<VisualLearningRecord[]>(`/drawthings/learned-rules${q}`);
  },
  deleteLearnedRule: (ruleId: string) =>
    request<{ deleted: boolean }>(`/drawthings/learned-rules/${ruleId}`, { method: 'DELETE' }),

  generateQuestions: (payload: GenerateQuestionsRequest, signal?: AbortSignal) =>
    request<GenerateQuestionsResponse>('/questions/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),
  getTrackInfo: () => request<PartBTrackInfo>('/questions/track-info'),
  listGeneratedQuestions: (params?: { saved_only?: boolean; category?: string; limit?: number }) => {
    const sp = new URLSearchParams();
    if (params?.saved_only) sp.set('saved_only', 'true');
    if (params?.category) sp.set('category', params.category);
    if (params?.limit) sp.set('limit', String(params.limit));
    const q = sp.toString();
    return request<GeneratedQuestion[]>(`/questions${q ? `?${q}` : ''}`);
  },
  toggleSaveQuestion: (id: string, saved: boolean, question?: GeneratedQuestion) =>
    request<GeneratedQuestion>(`/questions/${id}/save`, {
      method: 'PATCH',
      body: JSON.stringify(question ? { saved, question } : { saved }),
    }),
  deleteGeneratedQuestion: (id: string) =>
    request<{ deleted: boolean }>(`/questions/${id}`, { method: 'DELETE' }),

  getForecast2027Patterns: () => request<Forecast2027PatternsResponse>('/forecast-2027/patterns'),
  listForecast2027Questions: (limit = 100) =>
    request<GeneratedQuestion[]>(`/forecast-2027/questions?limit=${limit}`),
  generateForecast2027Questions: (payload: Forecast2027GenerateRequest, signal?: AbortSignal) =>
    request<Forecast2027GenerateResponse>('/forecast-2027/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    }),
  deleteForecast2027Question: (id: string) =>
    request<{ deleted: boolean }>(`/forecast-2027/questions/${id}`, { method: 'DELETE' }),

  getExamYearCatalog: () =>
    request<import('./types').ExamYearCatalogResponse>('/exams/year-catalog'),
  openYearExamPaper: (exam: 'CEED' | 'NIFT', year: number) =>
    request<ExamPaperRecord>('/exams/open-year-paper', {
      method: 'POST',
      body: JSON.stringify({ exam, year }),
    }),
  generateExamPaper: (payload: ExamPaperCreateRequest) =>
    request<ExamPaperRecord>('/exams/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listExamPapers: () => request<ExamPaperRecord[]>('/exams'),
  updateExamPaperState: (id: string, patch: { status?: string; elapsed_seconds?: number }) =>
    request<ExamPaperRecord>(`/exams/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteExamPaper: (id: string) =>
    request<{ deleted: boolean }>(`/exams/${id}`, { method: 'DELETE' }),

  listHistorical: (params?: { category?: string; programme?: string; year?: string; search?: string }) => {
    const sp = new URLSearchParams();
    if (params?.category) sp.set('category', params.category);
    if (params?.programme) sp.set('programme', params.programme);
    if (params?.year) sp.set('year', params.year);
    if (params?.search) sp.set('search', params.search);
    const q = sp.toString();
    return request<HistoricalQuestion[]>(`/historical${q ? `?${q}` : ''}`);
  },
  createHistorical: (payload: Partial<HistoricalQuestion> & { prompt_text: string }) =>
    request<HistoricalQuestion>('/historical', { method: 'POST', body: JSON.stringify(payload) }),
  updateHistorical: (id: string, patch: Partial<HistoricalQuestion>) =>
    request<HistoricalQuestion>(`/historical/${id}`, { method: 'PUT', body: JSON.stringify(patch) }),
  deleteHistorical: (id: string) =>
    request<{ deleted: boolean }>(`/historical/${id}`, { method: 'DELETE' }),
  parseHistoricalBulk: (payload: { format: 'text' | 'csv' | 'json'; content: string; default_source?: string }) =>
    request<{ drafts: ParsedQuestionDraft[]; errors: string[] }>('/historical/parse', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  importHistoricalDrafts: (questions: ParsedQuestionDraft[]) =>
    request<HistoricalQuestion[]>('/historical/import', {
      method: 'POST',
      body: JSON.stringify({ questions }),
    }),
  exportHistoricalCsv: async (): Promise<void> => {
    const token = getStoredAuthToken();
    const resp = await fetch(`${API_BASE}/historical/export?format=csv`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!resp.ok) {
      if (resp.status === 401 && token) {
        clearAuthSession();
        unauthorizedHandler?.();
      }
      throw new Error(`Export failed (${resp.status})`);
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nid_historical_questions.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  getAnalyticsOverview: () => request<AnalyticsOverview>('/analytics/overview'),

  listAttempts: (params?: { category?: string; status?: string }) => {
    const sp = new URLSearchParams();
    if (params?.category) sp.set('category', params.category);
    if (params?.status) sp.set('status', params.status);
    const q = sp.toString();
    return request<PracticeAttempt[]>(`/attempts${q ? `?${q}` : ''}`);
  },
  createAttempt: (payload: Omit<PracticeAttempt, 'id' | 'attempted_at'>) =>
    request<PracticeAttempt>('/attempts', { method: 'POST', body: JSON.stringify(payload) }),
  updateAttempt: (
    id: string,
    patch: Partial<Pick<PracticeAttempt, 'time_spent_seconds' | 'self_difficulty' | 'status' | 'notes' | 'rubric_revealed'>>
  ) => request<PracticeAttempt>(`/attempts/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  deleteAttempt: (id: string) =>
    request<{ deleted: boolean }>(`/attempts/${id}`, { method: 'DELETE' }),

  listWeakAreas: () => request<WeakArea[]>('/weak-areas'),
  createWeakArea: (payload: Omit<WeakArea, 'id' | 'created_at'>) =>
    request<WeakArea>('/weak-areas', { method: 'POST', body: JSON.stringify(payload) }),
  deleteWeakArea: (id: string) =>
    request<{ deleted: boolean }>(`/weak-areas/${id}`, { method: 'DELETE' }),

  getStudyPlanToday: (dateStr?: string) => {
    const q = dateStr ? `?date=${encodeURIComponent(dateStr)}` : '';
    return request<import('./types').StudyPlanTodayResponse>(`/study-plan/today${q}`);
  },
  getDailyReceipt: (dateStr?: string, tzOffsetMinutes?: number) => {
    const qs = new URLSearchParams();
    if (dateStr) qs.set('date', dateStr);
    const offset =
      typeof tzOffsetMinutes === 'number' ? tzOffsetMinutes : new Date().getTimezoneOffset();
    qs.set('tz_offset', String(offset));
    return request<import('./types').DailyReceiptResponse>(
      `/study-plan/daily-receipt?${qs.toString()}`
    );
  },
  getCalendarMonth: (year: number, month1Based: number, tzOffsetMinutes?: number) => {
    const qs = new URLSearchParams();
    qs.set('year', String(year));
    qs.set('month', String(month1Based));
    const offset =
      typeof tzOffsetMinutes === 'number' ? tzOffsetMinutes : new Date().getTimezoneOffset();
    qs.set('tz_offset', String(offset));
    return request<import('./types').CalendarMonthResponse>(
      `/study-plan/calendar-month?${qs.toString()}`
    );
  },
  updateStudyPlanProfile: (
    patch: Partial<Pick<import('./types').StudyPlanProfile, 'daily_hours' | 'target_exams' | 'ceed_date' | 'nift_date'>>
  ) =>
    request<import('./types').StudyPlanProfile>('/study-plan/profile', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
  regenerateStudyPlan: (payload?: { plan_date?: string; keep_completed?: boolean; keep_manual?: boolean }) =>
    request<import('./types').StudyPlanTodayResponse>('/study-plan/regenerate', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),
  createStudyPlanTask: (payload: {
    plan_date?: string;
    title: string;
    track?: 'part_a' | 'part_b' | 'cbt' | 'gk' | 'custom';
    exam?: string;
    category?: string;
    target_minutes?: number;
    target_questions?: number;
    action_type?: 'part_a_drill' | 'part_b_sketch' | 'part_a_cbt' | 'part_b_mock' | 'current_gk' | 'custom';
    notes?: string;
  }) =>
    request<import('./types').StudyPlanTask>('/study-plan/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateStudyPlanTask: (
    taskId: string,
    patch: Partial<Pick<import('./types').StudyPlanTask, 'title' | 'track' | 'exam' | 'category' | 'target_minutes' | 'target_questions' | 'action_type' | 'status' | 'sort_order' | 'notes'>>
  ) =>
    request<import('./types').StudyPlanTask>(`/study-plan/tasks/${taskId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteStudyPlanTask: (taskId: string) =>
    request<{ deleted: boolean }>(`/study-plan/tasks/${taskId}`, { method: 'DELETE' }),
  syncStudyPlan: (payload: {
    plan_date?: string;
    profile?: import('./types').StudyPlanProfile;
    tasks?: import('./types').StudyPlanTask[];
  }) =>
    request<import('./types').StudyPlanTodayResponse>('/study-plan/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSavedItems: () => request<import('./types').SavedItemsResponse>('/saved-items'),
  toggleSavedItem: (payload: {
    item_type: import('./types').SavedItemType;
    item_id: string;
    saved: boolean;
  }) =>
    request<import('./types').SavedItemsResponse>('/saved-items', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  syncSavedItems: (payload: {
    part_a_ids: string[];
    historical_ids: string[];
    dna_ids: string[];
  }) =>
    request<import('./types').SavedItemsResponse>('/saved-items/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getVisualLibraryCatalogue: () => request<VisualLibraryCatalogue>('/visual-library/catalogue'),
  updateVisualLibraryProgress: (payload: {
    subject_name: string;
    category_id: string;
    level_1_studied?: boolean;
    level_2_reproduced?: boolean;
    level_3_adapted?: boolean;
    drill_time_seconds?: number;
    notes?: string;
  }) =>
    request<VisualLibraryItemProgress>('/visual-library/progress', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getVisualLibraryDailyWorkout: () => request<DailyWorkoutItem[]>('/visual-library/daily-workout'),
  resetVisualLibraryProgress: () =>
    request<{ reset: boolean }>('/visual-library/reset-progress', { method: 'POST' }),

  pingPresence: (clientId?: string) =>
    request<{
      live_count: number;
      real_connected: number;
      cohort: string;
      active_cities: string[];
      timestamp: number;
    }>('/presence/ping', {
      method: 'POST',
      body: JSON.stringify({ client_id: clientId }),
    }),
  getPresence: () =>
    request<{
      live_count: number;
      real_connected: number;
      cohort: string;
      active_cities: string[];
      timestamp: number;
    }>('/presence'),

  getPartAQuestions: (params?: {
    exam?: string;
    section?: string;
    question_type?: string;
    year?: number;
    category?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params?.exam) qs.set('exam', params.exam);
    if (params?.section) qs.set('section', params.section);
    if (params?.question_type) qs.set('question_type', params.question_type);
    if (params?.year) qs.set('year', String(params.year));
    if (params?.category) qs.set('category', params.category);
    const q = qs.toString();
    return request<import('./types').PartAQuestion[]>(`/part-a/questions${q ? `?${q}` : ''}`);
  },
  getPartACategories: () => request<import('./types').PartACategorySummary[]>('/part-a/categories'),
  generatePartAQuestions: (payload: { category?: string; exam?: string; count?: number }) =>
    request<import('./types').PartAQuestion[]>('/part-a/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getPredictedPartAMock: (exam: 'CEED' | 'NIFT') =>
    request<import('./types').PartACBTPaper>(`/part-a/predicted-mock?exam=${exam}`),
  generatePredictedPartASprint: (exam: 'CEED' | 'NIFT') =>
    request<import('./types').PartACBTPaper>('/part-a/predicted-mock/generate', {
      method: 'POST',
      body: JSON.stringify({ exam }),
    }),
  getPartAPapers: () => request<import('./types').PartACBTPaper[]>('/part-a/papers'),
  getPartAStudyNotes: () => request<import('./types').PartAStudyNote[]>('/part-a/study-notes'),
  getPartAAttempts: () => request<import('./types').PartAAttemptRecord[]>('/part-a/attempts'),
  savePartAAttempt: (payload: Omit<import('./types').PartAAttemptRecord, 'id' | 'created_at'>) =>
    request<import('./types').PartAAttemptRecord>('/part-a/attempts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getPartAProgress: () => request<import('./types').PartAProgressResponse>('/part-a/progress'),
  getPresentGkOverview: () => request<import('./types').PresentGkOverview>('/part-a/present-gk'),
  getReadinessInsights: (dateStr?: string) => {
    const q = dateStr ? `?date=${encodeURIComponent(dateStr)}` : '';
    return request<import('./types').ReadinessInsightsResponse>(`/insights/readiness${q}`);
  },
  savePartAProgress: (items: import('./types').PartAQuestionProgressItem[]) =>
    request<import('./types').PartAProgressResponse>('/part-a/progress', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),
  syncPartAProgress: (
    progressItems: import('./types').PartAQuestionProgressItem[],
    attempts: import('./types').PartAAttemptRecord[]
  ) =>
    request<{
      profile_code: string;
      progress: import('./types').PartAProgressResponse;
      attempts: import('./types').PartAAttemptRecord[];
    }>('/part-a/progress/sync', {
      method: 'POST',
      body: JSON.stringify({ progress_items: progressItems, attempts }),
    }),
};

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getSavedPromptsCacheKey(): string {
  return `dat_saved_prompts:${getActiveProfileCode()}`;
}

export function loadLocalSavedPrompts(): GeneratedQuestion[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getSavedPromptsCacheKey());
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalSavedPrompts(items: GeneratedQuestion[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getSavedPromptsCacheKey(), JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function syncLocalSavedPrompt(updated: GeneratedQuestion): void {
  const existing = loadLocalSavedPrompts();
  const next = updated.is_saved
    ? [updated, ...existing.filter((q) => q.id !== updated.id)]
    : existing.filter((q) => q.id !== updated.id);
  saveLocalSavedPrompts(next);
}

export function removeLocalSavedPrompt(id: string): void {
  const next = loadLocalSavedPrompts().filter((q) => q.id !== id);
  saveLocalSavedPrompts(next);
}

export function loadLocalStudyPlan(profileCode?: string): import('./types').StudyPlanTodayResponse | null {
  if (typeof window === 'undefined') return null;
  try {
    const key = `dat_study_plan_cache:${normalizeProfileCode(profileCode || getActiveProfileCode())}`;
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as import('./types').StudyPlanTodayResponse) : null;
  } catch {
    return null;
  }
}

export function saveLocalStudyPlan(
  data: import('./types').StudyPlanTodayResponse,
  profileCode?: string
): void {
  if (typeof window === 'undefined') return;
  try {
    const key = `dat_study_plan_cache:${normalizeProfileCode(profileCode || data.profile?.profile_code || getActiveProfileCode())}`;
    window.localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export function loadLocalSavedItems(profileCode?: string): import('./types').SavedItemsResponse {
  const code = normalizeProfileCode(profileCode || getActiveProfileCode());
  const empty: import('./types').SavedItemsResponse = {
    profile_code: code,
    part_a_ids: [],
    historical_ids: [],
    dna_ids: [],
  };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = window.localStorage.getItem(`dat_saved_items_v1:${code}`);
    if (!raw) return empty;
    const parsed = JSON.parse(raw);
    return {
      profile_code: code,
      part_a_ids: Array.isArray(parsed?.part_a_ids) ? parsed.part_a_ids : [],
      historical_ids: Array.isArray(parsed?.historical_ids) ? parsed.historical_ids : [],
      dna_ids: Array.isArray(parsed?.dna_ids) ? parsed.dna_ids : [],
    };
  } catch {
    return empty;
  }
}

export function saveLocalSavedItems(
  data: import('./types').SavedItemsResponse,
  profileCode?: string
): void {
  if (typeof window === 'undefined') return;
  try {
    const code = normalizeProfileCode(profileCode || data.profile_code || getActiveProfileCode());
    window.localStorage.setItem(`dat_saved_items_v1:${code}`, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export function toggleLocalSavedItem(
  itemType: import('./types').SavedItemType,
  itemId: string,
  saved: boolean,
  profileCode?: string
): import('./types').SavedItemsResponse {
  const cur = loadLocalSavedItems(profileCode);
  const key =
    itemType === 'part_a' ? 'part_a_ids' : itemType === 'historical' ? 'historical_ids' : 'dna_ids';
  const prevList = cur[key];
  const nextList = saved
    ? [itemId, ...prevList.filter((x) => x !== itemId)]
    : prevList.filter((x) => x !== itemId);
  const next = { ...cur, [key]: nextList };
  saveLocalSavedItems(next, profileCode);
  return next;
}
