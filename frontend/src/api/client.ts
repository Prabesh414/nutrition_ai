/**
 * Typed API client.
 *
 * Every request carries the bearer token; the server derives the user from it.
 * Previously the frontend put the user's email in the URL or body and the
 * server trusted whatever arrived.
 */
import type {
  ApiActivityHistory,
  ApiActivityInsight,
  ApiActivitySample,
  ApiActivitySummary,
  ApiActivitySync,
  ApiAnalyticsSummary,
  ApiAuthResponse,
  ApiChatResponse,
  ApiDailySummary,
  ApiDevicePreset,
  ApiFood,
  ApiLiveActivity,
  ApiHistoryResponse,
  ApiMeal,
  ApiMealPlanResponse,
  ApiProfile,
  ApiQuickLogResponse,
  ApiRecommendationsResponse,
  ApiSubstitutionResponse,
  ApiUser,
  ApiWaterLog,
  ApiWearableDevice,
  ApiWaterSummary,
  ApiWeightHistory,
  ApiWeightLog,
  CustomFoodInput,
  MealInput,
  MealType,
  ProfileInput,
} from './types';

export const API_BASE_URL: string =
  import.meta.env.VITE_API_URL ||
  `${window.location.protocol}//${window.location.hostname}:8000/api/v1`;

const TOKEN_STORAGE_KEY = 'nutrition_ai_token';

/** An HTTP error carrying the status so callers can branch on 401. */
export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null; // Private browsing or blocked storage.
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Non-fatal: the session simply will not survive a reload.
  }
}

/** Invoked on any 401 so the app can drop to a logged-out state. */
let unauthorizedHandler: (() => void) | null = null;

export function onUnauthorized(handler: () => void): void {
  unauthorizedHandler = handler;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  auth?: boolean;
  signal?: AbortSignal;
}

function extractDetail(payload: unknown, fallback: string): string {
  if (payload && typeof payload === 'object' && 'detail' in payload) {
    const detail = (payload as { detail: unknown }).detail;
    if (typeof detail === 'string') return detail;
    // FastAPI validation errors arrive as a list of objects.
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: unknown; loc?: unknown };
      const field = Array.isArray(first.loc) ? String(first.loc[first.loc.length - 1]) : '';
      const message = typeof first.msg === 'string' ? first.msg : fallback;
      return field ? `${field}: ${message}` : message;
    }
  }
  return fallback;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true, signal } = options;

  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError('Cannot reach the server. Is the backend running?', 0);
  }

  if (response.status === 401 && auth) {
    setToken(null);
    unauthorizedHandler?.();
    throw new ApiError('Your session has expired. Please log in again.', 401);
  }

  if (response.status === 204) return undefined as T;

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiError(extractDetail(payload, `Request failed (${response.status})`), response.status);
  }

  return payload as T;
}

export const api = {
  register(input: {
    first_name: string;
    middle_name?: string | null;
    last_name: string;
    email: string;
    password: string;
  }): Promise<ApiAuthResponse> {
    return request<ApiAuthResponse>('/auth/register', { method: 'POST', body: input, auth: false });
  },

  login(email: string, password: string): Promise<ApiAuthResponse> {
    return request<ApiAuthResponse>('/auth/login', {
      method: 'POST',
      body: { email, password },
      auth: false,
    });
  },

  me(): Promise<ApiUser> {
    return request<ApiUser>('/auth/me');
  },

  saveProfile(input: ProfileInput): Promise<ApiProfile> {
    return request<ApiProfile>('/profile', { method: 'PUT', body: input });
  },

  listMeals(logDate?: string): Promise<ApiMeal[]> {
    return request<ApiMeal[]>(`/meals${logDate ? `?log_date=${logDate}` : ''}`);
  },

  dailySummary(logDate?: string): Promise<ApiDailySummary> {
    return request<ApiDailySummary>(`/meals/summary${logDate ? `?log_date=${logDate}` : ''}`);
  },

  addMeal(input: MealInput): Promise<ApiMeal> {
    return request<ApiMeal>('/meals', { method: 'POST', body: input });
  },

  deleteMeal(mealId: number): Promise<void> {
    return request<void>(`/meals/${mealId}`, { method: 'DELETE' });
  },

  searchFoods(
    query: string,
    optionsOrSignal?: { region?: string; category?: string; signal?: AbortSignal } | AbortSignal,
  ): Promise<ApiFood[]> {
    const signal = optionsOrSignal instanceof AbortSignal ? optionsOrSignal : optionsOrSignal?.signal;
    const region = !(optionsOrSignal instanceof AbortSignal) ? optionsOrSignal?.region : undefined;
    const category = !(optionsOrSignal instanceof AbortSignal) ? optionsOrSignal?.category : undefined;

    const params = new URLSearchParams({ query });
    if (region && region !== 'All') params.set('region', region);
    if (category && category !== 'All') params.set('category', category);

    return request<ApiFood[]>(`/foods?${params.toString()}`, { auth: false, signal });
  },

  recommendations(
    arg?: string | { logDate?: string; cuisine?: string; signal?: AbortSignal } | AbortSignal,
    maybeSignal?: AbortSignal,
  ): Promise<ApiRecommendationsResponse> {
    const isOptions = typeof arg === 'object' && !(arg instanceof AbortSignal);
    const logDate = isOptions ? arg.logDate : typeof arg === 'string' ? arg : undefined;
    const cuisine = isOptions ? arg.cuisine : undefined;
    const signal = arg instanceof AbortSignal ? arg : isOptions ? arg.signal : maybeSignal;

    const params = new URLSearchParams();
    if (logDate) params.set('log_date', logDate);
    if (cuisine && cuisine !== 'All') params.set('cuisine', cuisine);
    const query = params.toString() ? `?${params.toString()}` : '';

    return request<ApiRecommendationsResponse>(`/recommendations${query}`, { signal });
  },

  mealHistory(days: number = 7, endDate?: string): Promise<ApiHistoryResponse> {
    const params = new URLSearchParams({ days: String(days) });
    if (endDate) params.set('end_date', endDate);
    return request<ApiHistoryResponse>(`/meals/history?${params.toString()}`);
  },

  addBatchMeals(meals: MealInput[]): Promise<ApiMeal[]> {
    return request<ApiMeal[]>('/meals/batch', { method: 'POST', body: { meals } });
  },

  quickLogAI(text: string, logDate?: string, mealType?: MealType): Promise<ApiQuickLogResponse> {
    return request<ApiQuickLogResponse>('/meals/quick-log-ai', {
      method: 'POST',
      body: { text, log_date: logDate, meal_type: mealType },
    });
  },

  getAnalytics(days: number = 7): Promise<ApiAnalyticsSummary> {
    return request<ApiAnalyticsSummary>(`/meals/analytics?days=${days}`);
  },

  async downloadExport(type: 'csv' | 'json', days: number = 30): Promise<void> {
    const token = getToken();
    const res = await fetch(`${API_BASE_URL}/meals/export/${type}?days=${days}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new ApiError(`Failed to export ${type.toUpperCase()}`, res.status);
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nutrition_export_${days}d.${type}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },

  getWaterSummary(logDate?: string): Promise<ApiWaterSummary> {
    return request<ApiWaterSummary>(`/water/summary${logDate ? `?log_date=${logDate}` : ''}`);
  },

  addWaterLog(amountMl: number = 250, logDate?: string): Promise<ApiWaterLog> {
    return request<ApiWaterLog>('/water', {
      method: 'POST',
      body: { amount_ml: amountMl, log_date: logDate },
    });
  },

  deleteWaterLog(waterId: number): Promise<void> {
    return request<void>(`/water/${waterId}`, { method: 'DELETE' });
  },

  resetWaterDay(logDate?: string): Promise<void> {
    return request<void>(`/water/reset/day${logDate ? `?log_date=${logDate}` : ''}`, {
      method: 'DELETE',
    });
  },

  getWeightHistory(days: number = 30, endDate?: string): Promise<ApiWeightHistory> {
    const params = new URLSearchParams({ days: String(days) });
    if (endDate) params.set('end_date', endDate);
    return request<ApiWeightHistory>(`/weight/history?${params.toString()}`);
  },

  logWeight(weightKg: number, logDate?: string, note?: string): Promise<ApiWeightLog> {
    return request<ApiWeightLog>('/weight', {
      method: 'POST',
      body: { weight_kg: weightKg, log_date: logDate, note },
    });
  },

  deleteWeightLog(weightId: number): Promise<void> {
    return request<void>(`/weight/${weightId}`, { method: 'DELETE' });
  },

  listCustomFoods(): Promise<ApiFood[]> {
    return request<ApiFood[]>('/foods/custom');
  },

  createCustomFood(input: CustomFoodInput): Promise<ApiFood> {
    return request<ApiFood>('/foods/custom', { method: 'POST', body: input });
  },

  deleteCustomFood(foodId: number): Promise<void> {
    return request<void>(`/foods/custom/${foodId}`, { method: 'DELETE' });
  },

  getSubstitutions(foodId: number, limit: number = 5): Promise<ApiSubstitutionResponse> {
    return request<ApiSubstitutionResponse>(`/recommendations/substitutions?food_id=${foodId}&limit=${limit}`);
  },

  getDailyMealPlan(cuisine?: string): Promise<ApiMealPlanResponse> {
    const params = new URLSearchParams();
    if (cuisine && cuisine !== 'All') params.set('cuisine', cuisine);
    const q = params.toString() ? `?${params.toString()}` : '';
    return request<ApiMealPlanResponse>(`/recommendations/daily-plan${q}`);
  },

  /* --- Live activity tracking (smart watch) ---------------------------- */

  availableDevices(): Promise<ApiDevicePreset[]> {
    return request<ApiDevicePreset[]>('/activity/devices/available');
  },

  connectedDevices(): Promise<ApiWearableDevice[]> {
    return request<ApiWearableDevice[]>('/activity/devices');
  },

  connectDevice(presetKey: string, backfillDays: number = 7): Promise<ApiActivitySync> {
    return request<ApiActivitySync>('/activity/devices', {
      method: 'POST',
      body: { preset_key: presetKey, backfill_days: backfillDays },
    });
  },

  disconnectDevice(deviceId: number): Promise<void> {
    return request<void>(`/activity/devices/${deviceId}`, { method: 'DELETE' });
  },

  syncActivity(days: number = 1): Promise<ApiActivitySync> {
    return request<ApiActivitySync>(`/activity/sync?days=${days}`, { method: 'POST' });
  },

  /** Polled on a short interval by the live view; carries its own abort signal. */
  liveActivity(signal?: AbortSignal): Promise<ApiLiveActivity> {
    return request<ApiLiveActivity>('/activity/live', { signal });
  },

  activitySummary(logDate?: string, signal?: AbortSignal): Promise<ApiActivitySummary> {
    return request<ApiActivitySummary>(
      `/activity/summary${logDate ? `?log_date=${logDate}` : ''}`,
      { signal },
    );
  },

  activitySamples(
    logDate?: string,
    resolutionMinutes: number = 5,
    signal?: AbortSignal,
  ): Promise<ApiActivitySample[]> {
    const params = new URLSearchParams({ resolution_minutes: String(resolutionMinutes) });
    if (logDate) params.set('log_date', logDate);
    return request<ApiActivitySample[]>(`/activity/samples?${params.toString()}`, { signal });
  },

  activityHistory(days: number = 7, signal?: AbortSignal): Promise<ApiActivityHistory> {
    return request<ApiActivityHistory>(`/activity/history?days=${days}`, { signal });
  },

  activityInsights(logDate?: string, signal?: AbortSignal): Promise<ApiActivityInsight> {
    return request<ApiActivityInsight>(
      `/activity/insights${logDate ? `?log_date=${logDate}` : ''}`,
      { signal },
    );
  },

  chat(message: string, logDate?: string): Promise<ApiChatResponse> {
    return request<ApiChatResponse>('/chat', {
      method: 'POST',
      body: logDate ? { message, log_date: logDate } : { message },
    });
  },
};

/** Today's date as YYYY-MM-DD in the *browser's* timezone, not UTC. */
export function localDateString(date: Date = new Date()): string {
  const offsetMinutes = date.getTimezoneOffset();
  return new Date(date.getTime() - offsetMinutes * 60_000).toISOString().slice(0, 10);
}
