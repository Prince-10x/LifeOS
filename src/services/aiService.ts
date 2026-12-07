import { auth } from '../firebase';
import type { AiProposedAction } from '../types/lifeos';

export class AiServiceError extends Error {
  status: number;
  code: string;
  retryable: boolean;
  triedModels?: string[];

  constructor(
    message: string,
    options: { status?: number; code?: string; retryable?: boolean; triedModels?: string[] } = {}
  ) {
    super(message);
    this.name = 'AiServiceError';
    this.status = options.status ?? 500;
    this.code = options.code ?? 'AI_ERROR';
    this.retryable = options.retryable ?? false;
    this.triedModels = options.triedModels;
  }
}

async function getAuthHeaders(forceRefresh = false): Promise<HeadersInit> {
  const user = auth.currentUser;
  if (!user) {
    throw new AiServiceError('You must be signed in to use AI features.', {
      status: 401,
      code: 'AUTH_REQUIRED',
      retryable: false,
    });
  }
  if (!user.emailVerified) {
    throw new AiServiceError('Please verify your email address before using AI features.', {
      status: 403,
      code: 'EMAIL_UNVERIFIED',
      retryable: false,
    });
  }
  const token = await user.getIdToken(forceRefresh);
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

async function parseJsonResponse<T>(res: Response, fallbackMsg: string): Promise<T> {
  const raw = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    throw new AiServiceError(
      res.ok ? 'Invalid response from server.' : fallbackMsg,
      { status: res.status, code: 'INVALID_RESPONSE', retryable: res.status >= 500 }
    );
  }
  if (!res.ok) {
    const msg = (typeof data.error === 'string' && data.error) || fallbackMsg;
    const code = typeof data.code === 'string' ? data.code : `HTTP_${res.status}`;
    const retryable =
      typeof data.retryable === 'boolean'
        ? data.retryable
        : res.status === 503 || res.status === 429 || res.status >= 500;
    const triedModels = Array.isArray(data.triedModels) ? data.triedModels.map(String) : undefined;
    throw new AiServiceError(msg, { status: res.status, code, retryable, triedModels });
  }
  return data as unknown as T;
}

async function fetchAiWithAuth<T>(
  url: string,
  payload: unknown,
  fallbackMsg: string,
  timeoutMs = 45000
): Promise<T> {
  const attempt = async (forceRefresh: boolean): Promise<Response> => {
    const headers = await getAuthHeaders(forceRefresh);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new AiServiceError('AI request timed out after 45s. Please click Retry.', {
          status: 504,
          code: 'TIMEOUT',
          retryable: true,
        });
      }
      throw new AiServiceError('Network error while contacting the LifeOS AI server.', {
        status: 503,
        code: 'NETWORK_ERROR',
        retryable: true,
      });
    } finally {
      window.clearTimeout(timer);
    }
  };

  let res = await attempt(false);
  if (res.status === 401) {
    // Force refresh Firebase ID token once and retry
    res = await attempt(true);
  }
  return parseJsonResponse<T>(res, fallbackMsg);
}

export interface AiHealthStatus {
  status: string;
  aiConfigured: boolean;
  defaultModel?: string;
  availableModels?: string[];
  error?: string;
}

export async function checkServerHealth(): Promise<AiHealthStatus> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch('/api/health', { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Health check returned HTTP ${res.status}`);
    }
    return (await res.json()) as AiHealthStatus;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function sendAiChat(params: {
  message: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  context: Record<string, unknown>;
  assistantConfig: { name: string; personality: string; model: string };
}): Promise<{ reply: string; proposedActions: AiProposedAction[]; modelUsed: string }> {
  return fetchAiWithAuth<{
    reply: string;
    proposedActions: AiProposedAction[];
    modelUsed: string;
  }>('/api/ai/chat', params, 'AI Assistant request failed.');
}

export async function askAiTutor(params: {
  subject?: {
    title: string;
    category: string;
    source?: string;
    examDate?: string;
    loggedHours?: number;
    targetHours?: number;
    topics?: { title: string; completed: boolean; revisedCount: number }[];
  } | null;
  mode: 'explain' | 'quiz' | 'study_plan' | 'solve';
  question: string;
  model?: string;
}): Promise<{ answer: string; modelUsed: string }> {
  return fetchAiWithAuth<{
    answer: string;
    modelUsed: string;
  }>('/api/ai/tutor', params, 'AI Study Tutor request failed.');
}

export async function generateDailyBriefing(params: {
  context: Record<string, unknown>;
  model?: string;
}): Promise<{
  briefing: {
    summary: string;
    attentionItems: string[];
    topPriorities: string[];
    schedulingConflicts: string[];
    habitInsight: string;
    goalInsight: string;
    improvements: string[];
  };
  modelUsed: string;
}> {
  return fetchAiWithAuth('/api/ai/briefing', params, 'Daily briefing generation failed.');
}

export interface AiHabitRecommendation {
  templateId: string;
  name: string;
  category: string;
  reason: string;
  suggestedFrequency: string;
}

export async function fetchAiHabitRecommendations(params: {
  goals: { title: string; category: string }[];
  existingHabits: { name: string; category: string; durationMinutes?: number }[];
  availableMinutesPerDay: number;
  preferredDifficulty: string;
  candidateTemplates: { id: string; name: string; category: string; difficulty: string; suggestedDuration: number }[];
}): Promise<{ recommendations: AiHabitRecommendation[] }> {
  return fetchAiWithAuth('/api/ai/habit-recommendations', params, 'Habit recommendations failed.');
}

export interface GroundedNewsResponse {
  digestText: string;
  sources: { uri: string; title?: string }[];
  topics: string[];
  fetchedAt: string;
}

export async function fetchGroundedNewsFeed(topics: string[]): Promise<GroundedNewsResponse> {
  return fetchAiWithAuth('/api/news', { topics }, 'Information feed request failed.');
}
