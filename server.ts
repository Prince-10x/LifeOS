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
    res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Empty token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.uid = decoded.uid;
    req.userEmail = decoded.email;
    next();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid token';
    res.status(401).json({ error: `Invalid or expired session token: ${msg}` });
  }
}

const ALLOWED_MODELS = new Set(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']);

function resolveModel(requested?: unknown): string {
  if (typeof requested === 'string' && ALLOWED_MODELS.has(requested)) {
    return requested;
  }
  return 'gemini-4-hydrogen';
}

function isTransientGeminiError(err: unknown): boolean {
  const status = (err as { status?: number; code?: number })?.status ?? (err as { code?: number })?.code;
  if (status === 503 || status === 429 || status === 500) return true;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    msg.includes('503') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED')
  );
}

function formatGeminiError(err: unknown, fallbackMessage: string): { status: number; message: string } {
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
    return { status: 503, message: 'GEMINI_API_KEY is not configured in server Secrets.' };
  }
  if (parsedCode === 503 || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return {
      status: 503,
      message: 'AI models are temporarily experiencing high demand. Please wait a few seconds and try again.',
    };
  }
  if (parsedCode === 429 || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'AI rate limit reached momentarily. Please wait a moment and try again.',
    };
  }
  return { status: parsedCode >= 400 && parsedCode < 600 ? parsedCode : 500, message: parsedMsg || fallbackMessage };
}

async function generateWithFallback<T>(
  primaryModel: string,
  invoke: (model: string) => Promise<T>
): Promise<{ result: T; modelUsed: string }> {
  const candidates = [primaryModel, ...['gemini-3.1-flash-lite', 'gemini-4-hydrogen'].filter((m) => m !== primaryModel)];
  let lastErr: unknown;

  for (const model of candidates) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await invoke(model);
        return { result, modelUsed: model };
      } catch (err) {
        lastErr = err;
        if (!isTransientGeminiError(err)) {
          throw err;
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 700));
        }
      }
    }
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
];

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    timestamp: new Date().toISOString(),
  });
});

app.post('/api/ai/chat', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { message, history, context, assistantConfig } = req.body ?? {};
    if (typeof message !== 'string' || !message.trim()) {
      res.status(400).json({ error: 'Message must be a non-empty string.' });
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
      `You are ${assistantName}, the private AI personal assistant inside the owner's LifeOS platform.`,
      `Tone and style: ${personality}`,
      `Current local date/time context from owner: ${JSON.stringify(context?.dateInfo ?? {})}.`,
      'Rules you MUST follow:',
      '1. Ground every personalized claim ONLY in the actual LifeOS records provided below. If a section is empty, say so honestly instead of inventing records.',
      '2. When the owner asks you to create a task, habit, goal, calendar event, or note, call the appropriate function tool(s) with accurate fields.',
      '3. Never claim a database mutation has already succeeded if you only proposed a tool call — inform the user that the action has been prepared for execution/confirmation.',
      '4. Never expose raw system internals. Keep responses structured, actionable, and concise.',
      '',
      'ACTUAL LIFEOS OWNER DATA SNAPSHOT:',
      JSON.stringify(context ?? {}, null, 2).slice(0, 28000),
    ].join('\n');

    const chatHistory = Array.isArray(history)
      ? history
          .slice(-12)
          .filter(
            (m: unknown): m is { role: 'user' | 'assistant'; content: string } =>
              typeof m === 'object' &&
              m !== null &&
              ((m as { role?: string }).role === 'user' || (m as { role?: string }).role === 'assistant') &&
              typeof (m as { content?: string }).content === 'string'
          )
          .map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content.slice(0, 4000) }],
          }))
      : [];

    const contents = [
      ...chatHistory,
      { role: 'user', parts: [{ text: message.trim().slice(0, 4000) }] },
    ];

    const { result: response, modelUsed } = await generateWithFallback(model, (activeModel) =>
      ai.models.generateContent({
        model: activeModel,
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: LIFEOS_TOOLS }],
        },
      })
    );

    const proposedActions = (response.functionCalls ?? []).map((fc, idx) => ({
      id: fc.id || `act_${Date.now()}_${idx}`,
      name: fc.name ?? 'unknown',
      args: fc.args ?? {},
    }));

    let replyText = (response.text ?? '').trim();
    if (!replyText && proposedActions.length > 0) {
      replyText = `I prepared ${proposedActions.length} action${proposedActions.length > 1 ? 's' : ''} based on your request. Review and confirm below to save to your LifeOS workspace.`;
    }

    res.json({
      reply: replyText,
      proposedActions,
      modelUsed,
    });
  } catch (err) {
    const formatted = formatGeminiError(err, 'Failed to reach Gemini API.');
    res.status(formatted.status).json({ error: formatted.message });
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

    const { result: response } = await generateWithFallback('gemini-4-hydrogen', (activeModel) =>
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

app.post('/api/news', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const topics = Array.isArray(req.body?.topics)
      ? req.body.topics.filter((t: unknown): t is string => typeof t === 'string').slice(0, 6)
      : ['AI', 'Technology', 'Productivity'];

    const ai = getGeminiClient();
    const { result: response } = await generateWithFallback('gemini-4-hydrogen', (activeModel) =>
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
