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

export async function checkServerHealth(): Promise<{ status: string; aiConfigured: boolean }> {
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
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'AI Assistant request failed.');
  }
  return data;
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
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Daily briefing generation failed.');
  }
  return data;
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
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Habit recommendations failed.');
  }
  return data;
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
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Information feed request failed.');
  }
  return data;
}
