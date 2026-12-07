import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, FunctionDeclaration, Type } from '@google/genai';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
  projectId: string;
};

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface AuthenticatedRequest extends Request {
  uid?: string;
  userEmail?: string;
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Authentication required. Please sign in again.',
      code: 'AUTH_MISSING',
      retryable: false,
    });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({
      error: 'Authentication required. Session token is empty.',
      code: 'AUTH_MISSING',
      retryable: false,
    });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.uid = decoded.uid;
    req.userEmail = decoded.email;
    next();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid token';
    const isExpired = msg.toLowerCase().includes('expired');
    res.status(401).json({
      error: isExpired
        ? 'Your session token expired. Retrying with a fresh session token...'
        : `Session authentication failed: ${msg}`,
      code: isExpired ? 'AUTH_EXPIRED' : 'AUTH_INVALID',
      retryable: isExpired,
    });
  }
}

const DEFAULT_GEMINI_MODEL = 'gemini-3.6-flash';
const GEMINI_FALLBACK_ORDER = [
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
] as const;

const ALLOWED_MODELS = new Set<string>([
  ...GEMINI_FALLBACK_ORDER,
  'gemma-4-31b-it',
]);

function resolveModel(requested?: unknown): string {
  if (typeof requested === 'string' && ALLOWED_MODELS.has(requested)) {
    return requested;
  }
  return DEFAULT_GEMINI_MODEL;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isFallbackEligibleError(err: unknown): boolean {
  const status = (err as { status?: number; code?: number })?.status ?? (err as { code?: number })?.code;
  if (status === 503 || status === 429 || status === 500 || status === 404 || status === 504) return true;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('404') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('no longer available') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('ECONNRESET') ||
    msg.includes('fetch failed')
  );
}

function formatGeminiError(
  err: unknown,
  fallbackMessage: string
): { status: number; message: string; code: string; retryable: boolean } {
  const raw = err instanceof Error ? err.message : String(err ?? fallbackMessage);
  let parsedMsg = raw;
  let parsedCode = (err as { status?: number; code?: number })?.status ?? 500;

  try {
    const jsonStart = raw.indexOf('{');
    if (jsonStart !== -1) {
      const obj = JSON.parse(raw.slice(jsonStart)) as { error?: { code?: number; message?: string; status?: string } };
      if (obj?.error?.message) parsedMsg = obj.error.message;
      if (typeof obj?.error?.code === 'number') parsedCode = obj.error.code;
    }
  } catch {
    // keep raw message
  }

  if (parsedMsg.includes('GEMINI_API_KEY')) {
    return {
      status: 503,
      code: 'AI_KEY_MISSING',
      retryable: false,
      message: 'GEMINI_API_KEY is not configured in the server environment.',
    };
  }
  if (parsedCode === 400 || parsedCode === 401 || parsedCode === 403 || raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED')) {
    return {
      status: parsedCode === 400 ? 400 : 403,
      code: parsedCode === 400 ? 'AI_BAD_REQUEST' : 'AI_KEY_INVALID',
      retryable: false,
      message:
        parsedCode === 400 && !raw.includes('API_KEY_INVALID')
          ? `AI request could not be processed: ${parsedMsg}`
          : 'Gemini API key authentication failed. Verify GEMINI_API_KEY in environment configuration.',
    };
  }
  if (parsedCode === 503 || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return {
      status: 503,
      code: 'MODEL_UNAVAILABLE',
      retryable: true,
      message: 'All configured AI models are temporarily experiencing high demand. Please click Retry in a moment.',
    };
  }
  if (parsedCode === 429 || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      retryable: true,
      message: 'AI rate limit reached momentarily. Please wait a few seconds and click Retry.',
    };
  }
  return {
    status: parsedCode >= 400 && parsedCode < 600 ? parsedCode : 500,
    code: 'AI_REQUEST_FAILED',
    retryable: parsedCode >= 500,
    message: parsedMsg || fallbackMessage,
  };
}

function safeExtractResponseText(response: { text?: string; candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }): string {
  try {
    if (typeof response.text === 'string' && response.text.trim()) {
      return response.text.trim();
    }
  } catch {
    // fallback to candidates inspection
  }
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  return parts
    .map((p) => (typeof p.text === 'string' ? p.text : ''))
    .join('')
    .trim();
}

function normalizeChatContents(
  history: unknown,
  currentMessage: string
): { role: 'user' | 'model'; parts: { text: string }[] }[] {
  const cleanMsg = currentMessage.trim().slice(0, 6000);
  const rawList = Array.isArray(history)
    ? history
        .slice(-14)
        .filter(
          (m: unknown): m is { role: 'user' | 'assistant'; content: string } =>
            typeof m === 'object' &&
            m !== null &&
            ((m as { role?: string }).role === 'user' || (m as { role?: string }).role === 'assistant') &&
            typeof (m as { content?: string }).content === 'string' &&
            (m as { content: string }).content.trim().length > 0
        )
    : [];

  // Ensure strictly alternating user -> model turns starting with user
  const merged: { role: 'user' | 'model'; text: string }[] = [];
  for (const item of rawList) {
    const role: 'user' | 'model' = item.role === 'assistant' ? 'model' : 'user';
    const snippet = item.content.trim().slice(0, 4000);
    if (merged.length === 0 && role === 'model') {
      continue;
    }
    const last = merged[merged.length - 1];
    if (last && last.role === role) {
      last.text = `${last.text}\n\n${snippet}`.slice(0, 4500);
    } else {
      merged.push({ role, text: snippet });
    }
  }

  // Avoid duplicating the current prompt if it was already persisted at the end of history
  const lastTurn = merged[merged.length - 1];
  if (lastTurn && lastTurn.role === 'user' && lastTurn.text.trim() === cleanMsg) {
    merged.pop();
  }
  // If trailing turn is still user (e.g., an unanswered previous turn), drop or merge cleanly
  if (merged.length > 0 && merged[merged.length - 1].role === 'user') {
    merged.pop();
  }

  const contents = merged.map((t) => ({ role: t.role, parts: [{ text: t.text }] }));
  contents.push({ role: 'user', parts: [{ text: cleanMsg }] });
  return contents;
}

async function generateWithFallback<T>(
  primaryModel: string,
  invoke: (model: string) => Promise<T>,
  options: { allowGemmaTextFallback?: boolean; invokePlainText?: (model: string) => Promise<T> } = {}
): Promise<{ result: T; modelUsed: string; triedModels: string[] }> {
  const orderedGemini = [
    ...(primaryModel !== 'gemma-4-31b-it' ? [primaryModel] : []),
    ...GEMINI_FALLBACK_ORDER.filter((m) => m !== primaryModel),
  ];

  let lastErr: unknown;
  const triedModels: string[] = [];

  if (primaryModel === 'gemma-4-31b-it' && options.invokePlainText) {
    triedModels.push('gemma-4-31b-it');
    try {
      const result = await options.invokePlainText('gemma-4-31b-it');
      return { result, modelUsed: 'gemma-4-31b-it', triedModels };
    } catch (err) {
      lastErr = err;
      if (!isFallbackEligibleError(err)) throw Object.assign(err instanceof Error ? err : new Error(String(err)), { triedModels });
    }
  }

  for (let i = 0; i < orderedGemini.length; i++) {
    const model = orderedGemini[i];
    triedModels.push(model);
    try {
      const result = await invoke(model);
      return { result, modelUsed: model, triedModels };
    } catch (err) {
      lastErr = err;
      if (!isFallbackEligibleError(err)) {
        throw Object.assign(err instanceof Error ? err : new Error(String(err)), { triedModels });
      }
      if (i < orderedGemini.length - 1) {
        await sleep(180);
      }
    }
  }

  if (options.allowGemmaTextFallback && options.invokePlainText && primaryModel !== 'gemma-4-31b-it') {
    triedModels.push('gemma-4-31b-it');
    try {
      const result = await options.invokePlainText('gemma-4-31b-it');
      return { result, modelUsed: 'gemma-4-31b-it', triedModels };
    } catch (err) {
      lastErr = err;
    }
  }

  // Final brief backoff retry on default flash model in case of momentary 503 spike
  await sleep(450);
  triedModels.push(`${DEFAULT_GEMINI_MODEL}:retry`);
  try {
    const result = await invoke(DEFAULT_GEMINI_MODEL);
    return { result, modelUsed: DEFAULT_GEMINI_MODEL, triedModels };
  } catch (retryErr) {
    lastErr = retryErr;
  }

  if (lastErr instanceof Error) {
    (lastErr as Error & { triedModels?: string[] }).triedModels = triedModels;
  }
  throw lastErr;
}

const LIFEOS_TOOLS: FunctionDeclaration[] = [
  {
    name: 'create_task',
    description: 'Create a new personal task in the owner\'s LifeOS Tasks module.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Clear task title' },
        description: { type: Type.STRING, description: 'Optional task notes or details' },
        priority: { type: Type.STRING, description: 'One of: Low, Medium, High, Urgent' },
        dueDate: { type: Type.STRING, description: 'YYYY-MM-DD date string' },
        category: { type: Type.STRING, description: 'Category such as Work, Study, Fitness, Personal' },
        estimatedMinutes: { type: Type.NUMBER, description: 'Estimated duration in minutes' },
      },
      required: ['title', 'priority'],
    },
  },
  {
    name: 'create_habit',
    description: 'Create a new recurring habit in the owner\'s LifeOS Habits module.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Habit name' },
        description: { type: Type.STRING, description: 'What the habit involves' },
        category: { type: Type.STRING, description: 'Habit category' },
        frequency: { type: Type.STRING, description: 'daily, weekdays, or custom' },
        weekdays: {
          type: Type.ARRAY,
          items: { type: Type.NUMBER },
          description: 'Array of weekday numbers 0 (Sun) through 6 (Sat) if custom',
        },
        trackingType: { type: Type.STRING, description: 'boolean, numerical, duration, or quantity' },
        targetValue: { type: Type.NUMBER, description: 'Numeric target (e.g. 30 for minutes, 1 for boolean)' },
        measurementUnit: { type: Type.STRING, description: 'e.g. min, km, pages, glasses, session' },
        difficulty: { type: Type.STRING, description: 'Beginner, Intermediate, or Advanced' },
      },
      required: ['name', 'category', 'frequency', 'trackingType', 'targetValue', 'measurementUnit'],
    },
  },
  {
    name: 'create_goal',
    description: 'Create a new personal goal with milestones in LifeOS.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Goal title' },
        description: { type: Type.STRING, description: 'Goal description' },
        category: { type: Type.STRING, description: 'Goal category' },
        timeframe: { type: Type.STRING, description: 'short, medium, or long' },
        targetDate: { type: Type.STRING, description: 'YYYY-MM-DD target date' },
        measurableOutcome: { type: Type.STRING, description: 'How success is measured' },
        milestones: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'List of 2 to 6 concrete milestone titles',
        },
      },
      required: ['title', 'category', 'timeframe', 'measurableOutcome'],
    },
  },
  {
    name: 'create_calendar_event',
    description: 'Schedule a calendar event, study session, workout, or time block.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Event title' },
        eventType: { type: Type.STRING, description: 'event, study, workout, deadline, reminder, timeblock' },
        date: { type: Type.STRING, description: 'YYYY-MM-DD date string' },
        startTime: { type: Type.STRING, description: 'HH:MM 24-hour start time' },
        endTime: { type: Type.STRING, description: 'HH:MM 24-hour end time' },
        description: { type: Type.STRING, description: 'Optional event notes' },
      },
      required: ['title', 'eventType', 'date', 'startTime', 'endTime'],
    },
  },
  {
    name: 'create_note',
    description: 'Save a structured note in the owner\'s Notes module.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Note title' },
        content: { type: Type.STRING, description: 'Markdown or structured plain text content' },
        folder: { type: Type.STRING, description: 'Folder name like Study, Plans, Personal, Ideas' },
        tags: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Up to 5 short tags' },
      },
      required: ['title', 'content', 'folder'],
    },
  },
  {
    name: 'create_workspace_page',
    description: 'Create a new Notion-style Workspace / Knowledge Wiki page with structured text content.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Workspace page title' },
        content: { type: Type.STRING, description: 'Plain text paragraphs (separated by double newlines) for the page body' },
        tags: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Up to 5 short knowledge tags' },
      },
      required: ['title', 'content'],
    },
  },
];

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    defaultModel: DEFAULT_GEMINI_MODEL,
    availableModels: Array.from(ALLOWED_MODELS),
    timestamp: new Date().toISOString(),
  });
});

app.post('/api/ai/chat', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { message, history, context, assistantConfig } = req.body ?? {};
    if (typeof message !== 'string' || !message.trim()) {
      res.status(400).json({ error: 'Message must be a non-empty string.', code: 'BAD_INPUT', retryable: false });
      return;
    }

    const ai = getGeminiClient();
    const model = resolveModel(assistantConfig?.model);
    const assistantName =
      typeof assistantConfig?.name === 'string' && assistantConfig.name.trim()
        ? assistantConfig.name.trim().slice(0, 60)
        : 'LifeOS Assistant';
    const personality =
      typeof assistantConfig?.personality === 'string' && assistantConfig.personality.trim()
        ? assistantConfig.personality.trim().slice(0, 200)
        : 'Calm, analytical, practical, and encouraging.';

    const systemInstruction = [
      `You are ${assistantName}, the private AI personal assistant and knowledge/life coach inside the owner's LifeOS 2.0 platform.`,
      `Tone and style: ${personality}`,
      `Current local date/time context from owner: ${JSON.stringify(context?.dateInfo ?? {})}.`,
      'Rules you MUST follow:',
      '1. Ground every personalized claim ONLY in the actual LifeOS records, Workspace pages, Knowledge links, and Custom Database records provided below. If a section is empty, say so honestly instead of inventing records.',
      '2. When the owner asks you to create a task, habit, goal, calendar event, note, or workspace page, call the appropriate function tool(s) with accurate fields.',
      '3. Never claim a database mutation has already succeeded if you only proposed a tool call — inform the user that the action has been prepared for execution/confirmation.',
      '4. When referencing workspace pages or knowledge notes, cite their exact titles. Keep responses structured, actionable, and concise.',
      '',
      'ACTUAL LIFEOS OWNER DATA SNAPSHOT:',
      JSON.stringify(context ?? {}, null, 2).slice(0, 32000),
    ].join('\n');

    const contents = normalizeChatContents(history, message);

    const { result: response, modelUsed } = await generateWithFallback(
      model,
      (activeModel) =>
        ai.models.generateContent({
          model: activeModel,
          contents,
          config: {
            systemInstruction,
            tools: [{ functionDeclarations: LIFEOS_TOOLS }],
          },
        }),
      {
        allowGemmaTextFallback: true,
        invokePlainText: (plainModel) =>
          ai.models.generateContent({
            model: plainModel,
            contents,
            config: {
              systemInstruction,
            },
          }),
      }
    );

    const proposedActions = (response.functionCalls ?? []).map((fc, idx) => ({
      id: fc.id || `act_${Date.now()}_${idx}`,
      name: fc.name ?? 'unknown',
      args: fc.args ?? {},
    }));

    let replyText = safeExtractResponseText(response);
    if (!replyText && proposedActions.length > 0) {
      replyText = `I prepared ${proposedActions.length} action${proposedActions.length > 1 ? 's' : ''} based on your request. Review and confirm below to save to your LifeOS workspace.`;
    }
    if (!replyText) {
      replyText = 'I processed your request, but the model returned an empty reply. Please try rephrasing or switching models.';
    }

    res.json({
      reply: replyText,
      proposedActions,
      modelUsed,
    });
  } catch (err) {
    const formatted = formatGeminiError(err, 'Failed to reach Gemini API.');
    const triedModels = (err as { triedModels?: string[] })?.triedModels;
    res.status(formatted.status).json({
      error: formatted.message,
      code: formatted.code,
      retryable: formatted.retryable,
      triedModels,
    });
  }
});

app.post('/api/ai/tutor', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { subject, mode, question, model: requestedModel } = req.body ?? {};
    if (typeof question !== 'string' || !question.trim()) {
      res.status(400).json({ error: 'Please enter a topic or question for the AI Study Tutor.', code: 'BAD_INPUT', retryable: false });
      return;
    }

    const ai = getGeminiClient();
    const model = resolveModel(requestedModel);
    const tutorMode =
      mode === 'quiz' || mode === 'study_plan' || mode === 'solve' ? mode : 'explain';

    const modeInstructions: Record<string, string> = {
      explain:
        'Explain the concept clearly from fundamentals to intuition, include a concrete worked example, common pitfalls, and a quick summary takeaway.',
      quiz:
        'Create 3 targeted practice questions (varying from conceptual to applied) with answers and brief explanations clearly separated at the end under an Answer Key heading.',
      study_plan:
        'Design a realistic, time-boxed study and spaced-repetition revision plan tailored to the subject topics, hours logged, and exam date (if any).',
      solve:
        'Walk step-by-step through solving or debugging the problem, showing the reasoning behind each step and how to verify the result.',
    };

    const systemInstruction = [
      'You are the LifeOS AI Study Tutor — an encouraging, crystal-clear personal academic tutor.',
      `Tutoring mode: ${tutorMode.toUpperCase()} — ${modeInstructions[tutorMode]}`,
      'Ground your guidance in the owner\'s subject context if provided. Use clean structured headings and bullet points.',
      subject
        ? `SUBJECT CONTEXT:\n${JSON.stringify(subject, null, 2).slice(0, 8000)}`
        : 'No specific subject record selected; tutor on the topic directly.',
    ].join('\n\n');

    const prompt = question.trim().slice(0, 4000);

    const { result: response, modelUsed } = await generateWithFallback(
      model,
      (activeModel) =>
        ai.models.generateContent({
          model: activeModel,
          contents: prompt,
          config: { systemInstruction },
        }),
      {
        allowGemmaTextFallback: true,
        invokePlainText: (plainModel) =>
          ai.models.generateContent({
            model: plainModel,
            contents: prompt,
            config: { systemInstruction },
          }),
      }
    );

    res.json({
      answer: safeExtractResponseText(response),
      modelUsed,
    });
  } catch (err) {
    const formatted = formatGeminiError(err, 'Failed to get AI Study Tutor response.');
    res.status(formatted.status).json({
      error: formatted.message,
      code: formatted.code,
      retryable: formatted.retryable,
    });
  }
});

app.post('/api/ai/briefing', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { context, model: requestedModel } = req.body ?? {};
    const ai = getGeminiClient();
    const model = resolveModel(requestedModel);

    const { result: response, modelUsed } = await generateWithFallback(model, (activeModel) =>
      ai.models.generateContent({
        model: activeModel,
        contents: `Generate a personalized Daily Briefing strictly from these actual LifeOS records:\n${JSON.stringify(context ?? {}, null, 2).slice(0, 28000)}`,
        config: {
          systemInstruction:
            'You are the LifeOS Daily Briefing engine. Analyze the owner\'s real tasks, habits, goals, calendar events, focus history, and finance summary. Never invent records that are not present. If lists are empty, advise the owner on getting started.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING, description: '2-3 sentence executive summary of the day' },
              attentionItems: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Up to 4 things needing attention today (overdue tasks, deadlines, broken streaks)',
              },
              topPriorities: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Up to 3 concrete recommended priorities for today',
              },
              schedulingConflicts: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Any overlapping events or tight schedule gaps detected, or empty array',
              },
              habitInsight: { type: Type.STRING, description: 'Observation on current habit consistency' },
              goalInsight: { type: Type.STRING, description: 'Observation on goal progress and milestones' },
              improvements: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Up to 3 practical workflow improvements',
              },
            },
            required: [
              'summary',
              'attentionItems',
              'topPriorities',
              'schedulingConflicts',
              'habitInsight',
              'goalInsight',
              'improvements',
            ],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim() || '{}');
    res.json({ briefing: parsed, modelUsed });
  } catch (err) {
    const formatted = formatGeminiError(err, 'Failed to generate daily briefing.');
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/ai/habit-recommendations', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { goals, existingHabits, availableMinutesPerDay, preferredDifficulty, candidateTemplates } =
      req.body ?? {};
    const ai = getGeminiClient();

    const { result: response } = await generateWithFallback(DEFAULT_GEMINI_MODEL, (activeModel) =>
      ai.models.generateContent({
        model: activeModel,
        contents: JSON.stringify({
          goals: goals ?? [],
          existingHabits: existingHabits ?? [],
          availableMinutesPerDay: availableMinutesPerDay ?? 45,
          preferredDifficulty: preferredDifficulty ?? 'Beginner',
          candidateTemplates: Array.isArray(candidateTemplates) ? candidateTemplates.slice(0, 60) : [],
        }),
        config: {
          systemInstruction:
            'You are the LifeOS Habit Recommendation engine. Recommend 4 distinct habits from candidateTemplates that best complement the owner\'s goals without duplicating existingHabits or exceeding availableMinutesPerDay. Explain specifically why each recommendation fits.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                templateId: { type: Type.STRING },
                name: { type: Type.STRING },
                category: { type: Type.STRING },
                reason: { type: Type.STRING },
                suggestedFrequency: { type: Type.STRING },
              },
              required: ['templateId', 'name', 'category', 'reason', 'suggestedFrequency'],
            },
          },
        },
      })
    );

    const recommendations = JSON.parse((response.text ?? '[]').trim() || '[]');
    res.json({ recommendations });
  } catch (err) {
    const formatted = formatGeminiError(err, 'Failed to generate habit recommendations.');
    res.status(formatted.status).json({ error: formatted.message });
  }
});

async function fetchOpenWebHeadlines(topics: string[]): Promise<{ title: string; url: string; source: string; date?: string }[]> {
  const articles: { title: string; url: string; source: string; date?: string }[] = [];
  const seen = new Set<string>();

  await Promise.all(
    topics.slice(0, 3).map(async (topic) => {
      try {
        const hnResp = await fetch(
          `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(topic)}&tags=story&hitsPerPage=3`
        );
        if (hnResp.ok) {
          const hnData = (await hnResp.json()) as {
            hits?: { title?: string; url?: string; story_url?: string; created_at?: string }[];
          };
          for (const hit of hnData.hits ?? []) {
            const url = hit.url || hit.story_url;
            if (hit.title && url && !seen.has(url)) {
              seen.add(url);
              articles.push({
                title: hit.title,
                url,
                source: 'Hacker News',
                date: hit.created_at?.slice(0, 10),
              });
            }
          }
        }
      } catch {
        // ignore single source failure
      }

      try {
        const tag = topic.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (tag) {
          const devResp = await fetch(
            `https://dev.to/api/articles?tag=${encodeURIComponent(tag)}&per_page=2`
          );
          if (devResp.ok) {
            const devData = (await devResp.json()) as {
              title?: string;
              url?: string;
              readable_publish_date?: string;
            }[];
            for (const post of devData) {
              if (post.title && post.url && !seen.has(post.url)) {
                seen.add(post.url);
                articles.push({
                  title: post.title,
                  url: post.url,
                  source: 'DEV Community',
                  date: post.readable_publish_date,
                });
              }
            }
          }
        }
      } catch {
        // ignore single source failure
      }
    })
  );

  return articles.slice(0, 8);
}

app.post('/api/news', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const topics = Array.isArray(req.body?.topics)
      ? req.body.topics.filter((t: unknown): t is string => typeof t === 'string').slice(0, 6)
      : ['AI', 'Technology', 'Productivity'];

    const ai = getGeminiClient();

    try {
      const { result: response } = await generateWithFallback(DEFAULT_GEMINI_MODEL, (activeModel) =>
        ai.models.generateContent({
          model: activeModel,
          contents: `Find 5 notable recent developments or articles across these topics: ${topics.join(', ')}. For each item, provide a concise headline, 1-2 sentence summary, source publication name, and publication date formatted clearly as bullet points.`,
          config: {
            tools: [{ googleSearch: {} }],
          },
        })
      );

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const sources = chunks
        .map((c: { web?: { uri?: string; title?: string } }) => c.web)
        .filter((w): w is { uri: string; title?: string } => Boolean(w?.uri))
        .slice(0, 8);

      res.json({
        digestText: (response.text ?? '').trim(),
        sources,
        topics,
        fetchedAt: new Date().toISOString(),
      });
      return;
    } catch (searchErr) {
      // On free-tier keys where Google Search grounding quota is 0 (429/403/503),
      // fetch real live public headlines & summarize them with Gemini/Gemma.
      if (!isFallbackEligibleError(searchErr)) {
        throw searchErr;
      }

      const liveArticles = await fetchOpenWebHeadlines(topics);
      if (liveArticles.length === 0) {
        throw searchErr;
      }

      const summaryPrompt = `Summarize these real fetched articles for the topics (${topics.join(', ')}) into 5 concise bullet points with headline, source, date, and why it matters:\n${JSON.stringify(liveArticles, null, 2)}`;

      const { result: summaryResp } = await generateWithFallback(
        DEFAULT_GEMINI_MODEL,
        (activeModel) =>
          ai.models.generateContent({
            model: activeModel,
            contents: summaryPrompt,
          }),
        {
          allowGemmaTextFallback: true,
          invokePlainText: (plainModel) =>
            ai.models.generateContent({
              model: plainModel,
              contents: summaryPrompt,
            }),
        }
      );

      res.json({
        digestText: (summaryResp.text ?? '').trim(),
        sources: liveArticles.map((a) => ({ uri: a.url, title: `${a.source}: ${a.title}` })),
        topics,
        fetchedAt: new Date().toISOString(),
      });
    }
  } catch (err) {
    const formatted = formatGeminiError(err, 'Failed to fetch grounded information feed.');
    res.status(formatted.status).json({ error: formatted.message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`LifeOS server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start LifeOS server:', err);
  process.exit(1);
});
