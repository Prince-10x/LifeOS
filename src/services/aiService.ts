import { auth } from '../firebase';
import type { AiProposedAction } from '../types/lifeos';

export const DEFAULT_AI_MODEL = 'gemini-4-hydrogen';

export const AI_MODEL_OPTIONS = [
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Recommended — Free & Fast)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite (Lightweight)' },
  { id: 'gemma-4-31b-it', label: 'Gemma 4 31B IT (Open Source Text)' },
] as const;

const LEGACY_MODEL_MAP: Record<string, string> = {
  'gemini-3.6-flash': 'gemini-4-hydrogen',
  'gemini-3.5-flash': 'gemini-4-hydrogen',
  'gemini-4-flash': 'gemini-4-hydrogen',
  'gemini-3.1-flash-lite': 'gemini-3.5-flash-lite',
};

export function normalizeAiModel(model?: string | null): string {
  if (!model) return DEFAULT_AI_MODEL;
  const trimmed = model.trim();
  const mapped = LEGACY_MODEL_MAP[trimmed] ?? trimmed;
  if (AI_MODEL_OPTIONS.some((opt) => opt.id === mapped)) {
    return mapped;
  }
  return DEFAULT_AI_MODEL;
}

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
  try {
    const token = await user.getIdToken(forceRefresh);
    if (!token) {
      throw new Error('Empty Firebase ID token');
    }
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
  } catch {
    throw new AiServiceError('Unable to verify or refresh your login session. Please retry or sign in again.', {
      status: 503,
      code: 'AUTH_REFRESH_FAILED',
      retryable: true,
    });
  }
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
    return await parseJsonResponse<AiHealthStatus>(res, `Health check returned HTTP ${res.status}`);
  } catch (err) {
    if (err instanceof AiServiceError) throw err;
    throw new AiServiceError(
      err instanceof DOMException && err.name === 'AbortError'
        ? 'AI health check timed out.'
        : 'Unable to reach AI health endpoint.',
      { status: 503, code: 'HEALTH_UNREACHABLE', retryable: true }
    );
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
  }>(
    '/api/ai/chat',
    {
      ...params,
      assistantConfig: {
        ...params.assistantConfig,
        model: normalizeAiModel(params.assistantConfig.model),
      },
    },
    'AI Assistant request failed.'
  );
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
  }>(
    '/api/ai/tutor',
    {
      ...params,
      model: normalizeAiModel(params.model),
    },
    'AI Study Tutor request failed.'
  );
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
  return fetchAiWithAuth(
    '/api/ai/briefing',
    {
      ...params,
      model: normalizeAiModel(params.model),
    },
    'Daily briefing generation failed.'
  );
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
  model?: string;
}): Promise<{ recommendations: AiHabitRecommendation[] }> {
  return fetchAiWithAuth(
    '/api/ai/habit-recommendations',
    {
      ...params,
      model: normalizeAiModel(params.model),
    },
    'Habit recommendations failed.'
  );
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

export type WorkspaceCopilotMode =
  | 'summarize'
  | 'expand'
  | 'rewrite'
  | 'draft_article'
  | 'proofread'
  | 'extract_tasks'
  | 'suggest_tags'
  | 'custom';

export type WorkspaceCopilotTone = 'editorial' | 'concise' | 'technical' | 'friendly';

export interface WorkspaceCopilotExtractedTask {
  title: string;
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
  estimatedMinutes: number;
}

export interface WorkspaceCopilotResult {
  summary: string;
  draftText: string;
  extractedTasks: WorkspaceCopilotExtractedTask[];
  suggestedTags: string[];
  modelUsed: string;
}

export async function runWorkspaceCopilot(params: {
  mode: WorkspaceCopilotMode;
  tone?: WorkspaceCopilotTone;
  pageTitle: string;
  pageContent: string;
  instruction?: string;
  model?: string;
}): Promise<WorkspaceCopilotResult> {
  return fetchAiWithAuth<WorkspaceCopilotResult>(
    '/api/ai/workspace-copilot',
    {
      ...params,
      model: normalizeAiModel(params.model),
    },
    'Workspace AI Copilot request failed.'
  );
}

