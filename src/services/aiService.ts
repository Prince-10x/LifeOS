import { auth } from '../firebase';
import type { AiProposedAction } from '../types/lifeos';

async function getAuthHeaders(): Promise<HeadersInit> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to use AI features.');
  }
  const token = await user.getIdToken();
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
    throw new Error(res.ok ? 'Invalid response from server.' : fallbackMsg);
  }
  if (!res.ok) {
    throw new Error((typeof data.error === 'string' && data.error) || fallbackMsg);
  }
  return data as unknown as T;
}

export async function checkServerHealth(): Promise<{ status: string; aiConfigured: boolean; defaultModel?: string }> {
  const res = await fetch('/api/health');
  if (!res.ok) {
    throw new Error('Server health check failed');
  }
  return res.json();
}

export async function sendAiChat(params: {
  message: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  context: Record<string, unknown>;
  assistantConfig: { name: string; personality: string; model: string };
}): Promise<{ reply: string; proposedActions: AiProposedAction[]; modelUsed: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseJsonResponse<{
    reply: string;
    proposedActions: AiProposedAction[];
    modelUsed: string;
  }>(res, 'AI Assistant request failed.');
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
  const headers = await getAuthHeaders();
  const res = await fetch('/api/ai/tutor', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseJsonResponse<{
    answer: string;
    modelUsed: string;
  }>(res, 'AI Study Tutor request failed.');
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
  const headers = await getAuthHeaders();
  const res = await fetch('/api/ai/briefing', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseJsonResponse<{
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
  }>(res, 'Daily briefing generation failed.');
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
  const headers = await getAuthHeaders();
  const res = await fetch('/api/ai/habit-recommendations', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  return parseJsonResponse<{
    recommendations: AiHabitRecommendation[];
  }>(res, 'Habit recommendations failed.');
}

export interface GroundedNewsResponse {
  digestText: string;
  sources: { uri: string; title?: string }[];
  topics: string[];
  fetchedAt: string;
}

export async function fetchGroundedNewsFeed(topics: string[]): Promise<GroundedNewsResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/news', {
    method: 'POST',
    headers,
    body: JSON.stringify({ topics }),
  });
  return parseJsonResponse<GroundedNewsResponse>(res, 'Information feed request failed.');
}
