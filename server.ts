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

function getConfiguredGeminiKey(): string | null {
  const raw = process.env.GEMINI_API_KEY?.trim();
  if (!raw || raw === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return raw;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = getConfiguredGeminiKey();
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
    const errCode = (err as { code?: string })?.code ?? '';
    const msg = err instanceof Error ? err.message : 'Invalid token';
    const lower = msg.toLowerCase();
    const isExpired = errCode === 'auth/id-token-expired' || lower.includes('expired');
    const isUpstreamOutage =
      errCode === 'auth/internal-error' ||
      lower.includes('etimedout') ||
      lower.includes('econnreset') ||
      lower.includes('enotfound') ||
      lower.includes('eai_again') ||
      lower.includes('fetch failed') ||
      lower.includes('network') ||
      lower.includes('unavailable');

    if (isUpstreamOutage) {
      res.status(503).json({
        error: 'Authentication verification service is temporarily unreachable. Please retry in a moment.',
        code: 'AUTH_SERVICE_UNAVAILABLE',
        retryable: true,
      });
      return;
    }

    res.status(401).json({
      error: isExpired
        ? 'Your session token expired. Retrying with a fresh session token...'
        : 'Session authentication failed. Please sign out and sign back in.',
      code: isExpired ? 'AUTH_EXPIRED' : 'AUTH_INVALID',
      retryable: isExpired,
    });
  }
}

const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
const GEMINI_FALLBACK_ORDER = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite',
] as const;

const ALLOWED_MODELS = new Set<string>([
  ...GEMINI_FALLBACK_ORDER,
  'gemma-4-31b-it',
]);

const LEGACY_MODEL_ALIASES: Record<string, string> = {
  'gemini-3.6-flash': 'gemini-4-hydrogen',
  'gemini-3.5-flash': 'gemini-4-hydrogen',
  'gemini-4-flash': 'gemini-4-hydrogen',
  'gemini-flash': 'gemini-4-hydrogen',
  'gemini-hydrogen': 'gemini-4-hydrogen',
  'gemini-4': 'gemini-4-hydrogen',
  'gemini-3.1-flash-lite': 'gemini-3.5-flash-lite',
  'gemini-lite': 'gemini-3.5-flash-lite',
  'flash-lite': 'gemini-3.5-flash-lite',
  'gemma-4': 'gemma-4-31b-it',
  gemma: 'gemma-4-31b-it',
};

function resolveModel(requested?: unknown): string {
  if (typeof requested === 'string') {
    const trimmed = requested.trim();
    const mapped = LEGACY_MODEL_ALIASES[trimmed] ?? trimmed;
    if (ALLOWED_MODELS.has(mapped)) {
      return mapped;
    }
  }
  return DEFAULT_GEMINI_MODEL;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isFallbackEligibleError(err: unknown): boolean {
  const status = (err as { status?: number; code?: number })?.status ?? (err as { code?: number })?.code;
  if (status === 503 || status === 504 || status === 502 || status === 500 || status === 429 || status === 404 || status === 408) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = msg.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('api key not valid') || lower.includes('gemini_api_key')) {
    return false;
  }
  return (
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('502') ||
    msg.includes('UNAVAILABLE') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    lower.includes('quota') ||
    msg.includes('404') ||
    msg.includes('NOT_FOUND') ||
    lower.includes('no longer available') ||
    lower.includes('not found') ||
    msg.includes('ETIMEDOUT') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ENOTFOUND') ||
    msg.includes('EAI_AGAIN') ||
    lower.includes('timed out') ||
    lower.includes('fetch failed') ||
    lower.includes('network')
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

  const lowerRaw = raw.toLowerCase();
  const lowerParsed = parsedMsg.toLowerCase();

  if (parsedMsg.includes('GEMINI_API_KEY')) {
    return {
      status: 503,
      code: 'AI_KEY_MISSING',
      retryable: false,
      message: 'GEMINI_API_KEY is not configured in the server environment.',
    };
  }
  if ((err as { code?: string })?.code === 'AI_PARSE_ERROR') {
    return {
      status: 502,
      code: 'AI_PARSE_ERROR',
      retryable: true,
      message: 'The AI model returned an unexpectedly formatted response. Please click Retry.',
    };
  }
  if (
    parsedCode === 401 ||
    parsedCode === 403 ||
    raw.includes('API_KEY_INVALID') ||
    lowerRaw.includes('api key not valid') ||
    raw.includes('PERMISSION_DENIED')
  ) {
    return {
      status: 403,
      code: 'AI_KEY_INVALID',
      retryable: false,
      message: 'Gemini API key authentication failed. Verify GEMINI_API_KEY in environment configuration.',
    };
  }
  if (parsedCode === 400) {
    return {
      status: 400,
      code: 'AI_BAD_REQUEST',
      retryable: false,
      message: `AI request could not be processed: ${parsedMsg}`,
    };
  }
  if (parsedCode === 429 || raw.includes('RESOURCE_EXHAUSTED') || lowerParsed.includes('quota')) {
    return {
      status: 429,
      code: 'RATE_LIMITED',
      retryable: true,
      message: 'AI rate limit reached momentarily. Please wait a few seconds and click Retry.',
    };
  }
  if (
    parsedCode === 503 ||
    parsedCode === 502 ||
    parsedCode === 504 ||
    parsedCode === 404 ||
    raw.includes('UNAVAILABLE') ||
    raw.includes('NOT_FOUND') ||
    lowerParsed.includes('high demand') ||
    lowerParsed.includes('overloaded') ||
    lowerRaw.includes('fetch failed') ||
    raw.includes('ETIMEDOUT') ||
    raw.includes('ECONNRESET')
  ) {
    return {
      status: 503,
      code: 'MODEL_UNAVAILABLE',
      retryable: true,
      message: 'AI models are temporarily unavailable or experiencing high demand. Please click Retry in a moment.',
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

function parseStructuredJson<T>(rawText: string): T {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) {
    throw Object.assign(new Error('Model returned empty structured output.'), { code: 'AI_PARSE_ERROR' });
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    throw Object.assign(new Error('Model returned malformed JSON output.'), { code: 'AI_PARSE_ERROR' });
  }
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
  // If trailing turn is still user (e.g., an unanswered previous turn), drop cleanly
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
  const orderedGemini = Array.from(
    new Set([
      ...(primaryModel !== 'gemma-4-31b-it' ? [primaryModel] : []),
      ...GEMINI_FALLBACK_ORDER,
    ])
  );

  let lastErr: unknown;
  const triedModels: string[] = [];

  if (primaryModel === 'gemma-4-31b-it' && options.invokePlainText) {
    triedModels.push('gemma-4-31b-it');
    try {
      const result = await options.invokePlainText('gemma-4-31b-it');
      return { result, modelUsed: 'gemma-4-31b-it', triedModels };
    } catch (err) {
      lastErr = err;
      if (!isFallbackEligibleError(err)) {
        throw Object.assign(err instanceof Error ? err : new Error(String(err)), { triedModels });
      }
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
        await sleep(200);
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
      if (!isFallbackEligibleError(err)) {
        throw Object.assign(err instanceof Error ? err : new Error(String(err)), { triedModels });
      }
    }
  }

  // Final brief backoff retry on default model only if last failure is transient/fallback-eligible
  if (isFallbackEligibleError(lastErr)) {
    await sleep(450);
    triedModels.push(`${DEFAULT_GEMINI_MODEL}:retry`);
    try {
      const result = await invoke(DEFAULT_GEMINI_MODEL);
      return { result, modelUsed: DEFAULT_GEMINI_MODEL, triedModels };
    } catch (retryErr) {
      lastErr = retryErr;
    }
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
  {
    name: 'create_project',
    description: 'Create a new Project in the owner\'s LifeOS Projects module with milestones and tags.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Project name (concise title)' },
        description: { type: Type.STRING, description: 'Project scope and objective' },
        priority: { type: Type.STRING, description: 'One of: Low, Medium, High, Urgent' },
        status: { type: Type.STRING, description: 'One of: Planning, Active, On Hold, Completed' },
        deadline: { type: Type.STRING, description: 'Optional YYYY-MM-DD target completion date' },
        estimatedHours: { type: Type.NUMBER, description: 'Optional total estimated hours' },
        milestones: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Optional list of 2 to 6 project milestones',
        },
        tags: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Optional up to 5 project tags',
        },
      },
      required: ['name'],
    },
  },
  {
    name: 'add_database_record',
    description: 'Add a new row/record into one of the owner\'s existing Custom Databases.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        databaseId: { type: Type.STRING, description: 'Optional exact Custom Database ID from context if known' },
        databaseName: { type: Type.STRING, description: 'Name of the target Custom Database (e.g. Reading Library, Project Tracker, Personal CRM)' },
        title: { type: Type.STRING, description: 'Primary record title / name value' },
        status: { type: Type.STRING, description: 'Optional status label if the database has a Status or Select column' },
        date: { type: Type.STRING, description: 'Optional YYYY-MM-DD date if the database has a Date column' },
        fieldsJson: {
          type: Type.STRING,
          description: 'Optional JSON object string mapping column names to values, e.g. {"Author":"Cal Newport","Rating (1-5)":5}',
        },
        notes: { type: Type.STRING, description: 'Optional plain-text notes for the record body' },
      },
      required: ['databaseName', 'title'],
    },
  },
];

const app = express();
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  const aiConfigured = Boolean(getConfiguredGeminiKey());
  res.json({
    status: aiConfigured ? 'ok' : 'degraded',
    aiConfigured,
    defaultModel: DEFAULT_GEMINI_MODEL,
    availableModels: Array.from(ALLOWED_MODELS),
    ...(aiConfigured ? {} : { error: 'GEMINI_API_KEY is not configured in the server environment.' }),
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
      '1. Ground every personalized claim ONLY in the actual LifeOS records, Workspace pages, Knowledge links, Projects, and Custom Databases provided below. If a section is empty, say so honestly instead of inventing records.',
      '2. When the owner asks you to create a task, habit, goal, calendar event, note, workspace page, project, or custom database record, call the appropriate function tool(s) with accurate fields.',
      '3. Never claim a database mutation has already succeeded if you only proposed a tool call — inform the user that the action has been prepared for execution/confirmation.',
      '4. When referencing workspace pages, custom databases, or projects, cite their exact titles. Keep responses structured, actionable, and concise.',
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
    console.error(`[AI Chat Error] code=${formatted.code} status=${formatted.status} msg=${formatted.message}`);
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

    const answerText = safeExtractResponseText(response);
    if (!answerText) {
      res.status(502).json({
        error: 'AI Study Tutor returned an empty response. Please rephrase your question or retry.',
        code: 'EMPTY_RESPONSE',
        retryable: true,
      });
      return;
    }

    res.json({
      answer: answerText,
      modelUsed,
    });
  } catch (err) {
    const formatted = formatGeminiError(err, 'Failed to get AI Study Tutor response.');
    const triedModels = (err as { triedModels?: string[] })?.triedModels;
    console.error(`[AI Tutor Error] code=${formatted.code} status=${formatted.status} msg=${formatted.message}`);
    res.status(formatted.status).json({
      error: formatted.message,
      code: formatted.code,
      retryable: formatted.retryable,
      triedModels,
    });
  }
});

app.post('/api/ai/workspace-copilot', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { mode, tone, pageTitle, pageContent, instruction, model: requestedModel } = req.body ?? {};
    const titleStr = typeof pageTitle === 'string' ? pageTitle.trim().slice(0, 240) : 'Untitled Page';
    const contentStr = typeof pageContent === 'string' ? pageContent.trim().slice(0, 24000) : '';
    const customInstruction = typeof instruction === 'string' ? instruction.trim().slice(0, 2000) : '';

    const allowedModes = new Set([
      'summarize',
      'expand',
      'rewrite',
      'draft_article',
      'proofread',
      'extract_tasks',
      'suggest_tags',
      'custom',
    ]);
    const copilotMode = typeof mode === 'string' && allowedModes.has(mode) ? mode : 'summarize';

    const allowedTones = new Set(['editorial', 'concise', 'technical', 'friendly']);
    const copilotTone = typeof tone === 'string' && allowedTones.has(tone) ? tone : 'editorial';

    if (!contentStr && !customInstruction) {
      res.status(400).json({
        error: 'Add some page content or enter an instruction before running Workspace Copilot.',
        code: 'BAD_INPUT',
        retryable: false,
      });
      return;
    }

    const ai = getGeminiClient();
    const model = resolveModel(requestedModel);

    const toneGuidance: Record<string, string> = {
      editorial: 'Use a thoughtful, publication-ready editorial voice with vivid clarity and smooth transitions.',
      concise: 'Be crisp, direct, and high-signal—cut filler words and favor scannable bullets and short paragraphs.',
      technical: 'Use precise engineering/analytical terminology, concrete specifics, and structured sections.',
      friendly: 'Use an approachable, warm, conversational voice that stays clear and practical.',
    };

    const modeGuidance: Record<string, string> = {
      summarize:
        'Provide a concise executive summary of the page in `summary`, a clean structured recap section in `draftText`, up to 4 actionable next steps if evident in `extractedTasks`, and 2-5 concise lowercase topic tags in `suggestedTags`.',
      expand:
        'Expand the existing notes into clear, well-structured paragraphs and subheadings in `draftText` that naturally continue or enrich the document, plus a 1-sentence `summary` and relevant `suggestedTags`.',
      rewrite:
        'Rewrite and polish the page content in `draftText` for crystal clarity, crisp structure, and scannable readability without inventing facts. Include a brief `summary` of improvements.',
      draft_article:
        'Write a complete, well-structured long-form article in `draftText` formatted cleanly with `#` / `##` headings, an opening hook, a `>` blockquote pull-quote, scannable lists or checklists where appropriate, and a closing takeaway. Provide a 1-2 sentence `summary`, 3-5 `suggestedTags`, and up to 3 concrete editorial next steps in `extractedTasks`.',
      proofread:
        'Carefully proofread and copyedit the page content in `draftText`, fixing grammar, spelling, punctuation, awkward phrasing, and repetition while preserving the author\'s voice and factual meaning. Summarize the key edits made in `summary`.',
      extract_tasks:
        'Analyze the page carefully and extract concrete, actionable tasks into `extractedTasks` (each with concise `title`, `priority` Low/Medium/High/Urgent, and `estimatedMinutes`), plus a concise `summary` and a compact checklist in `draftText`.',
      suggest_tags:
        'Identify 3 to 6 concise single-word or hyphenated lowercase topic tags in `suggestedTags` and briefly explain why in `summary`. Leave `draftText` empty unless a summary block is helpful.',
      custom:
        'Follow the owner\'s custom instruction precisely using the page context. Put the main generated prose/outline in `draftText`, a 1-sentence `summary`, plus any tasks/tags if relevant.',
    };

    const userPrompt = [
      `Page Title: ${titleStr}`,
      `Copilot Mode: ${copilotMode}`,
      `Writing Tone: ${copilotTone} — ${toneGuidance[copilotTone]}`,
      `Mode Instructions: ${modeGuidance[copilotMode]}`,
      customInstruction ? `Owner Instruction: ${customInstruction}` : '',
      `Page Content:\n${contentStr || '(Blank page — draft from the page title and instruction.)'}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const systemInstruction =
      'You are the LifeOS Workspace AI Writing Copilot inside a Notion-inspired personal knowledge editor. Respond ONLY with a valid JSON object matching the requested schema. Do not wrap JSON in commentary. Never invent personal records not grounded in the page text or instruction.';

    const { result: response, modelUsed } = await generateWithFallback(
      model,
      (activeModel) =>
        ai.models.generateContent({
          model: activeModel,
          contents: userPrompt,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING, description: '1-3 sentence concise takeaway' },
                draftText: { type: Type.STRING, description: 'Generated paragraphs/headings separated by double newlines (plain text / simple markdown headings/bullets)' },
                extractedTasks: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      priority: { type: Type.STRING, description: 'Low, Medium, High, or Urgent' },
                      estimatedMinutes: { type: Type.NUMBER },
                    },
                    required: ['title', 'priority', 'estimatedMinutes'],
                  },
                },
                suggestedTags: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['summary', 'draftText', 'extractedTasks', 'suggestedTags'],
            },
          },
        }),
      {
        allowGemmaTextFallback: true,
        invokePlainText: (plainModel) =>
          ai.models.generateContent({
            model: plainModel,
            contents: `${userPrompt}\n\nReturn strictly valid JSON with keys: summary (string), draftText (string), extractedTasks (array of {title, priority, estimatedMinutes}), suggestedTags (string array).`,
            config: { systemInstruction },
          }),
      }
    );

    const parsed = parseStructuredJson<{
      summary?: string;
      draftText?: string;
      extractedTasks?: Array<{ title?: string; priority?: string; estimatedMinutes?: number }>;
      suggestedTags?: string[];
    }>(safeExtractResponseText(response));

    res.json({
      summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '',
      draftText: typeof parsed.draftText === 'string' ? parsed.draftText.trim() : '',
      extractedTasks: Array.isArray(parsed.extractedTasks)
        ? parsed.extractedTasks
            .filter((t) => t && typeof t.title === 'string' && t.title.trim())
            .slice(0, 12)
            .map((t) => ({
              title: String(t.title).trim().slice(0, 180),
              priority: ['Low', 'Medium', 'High', 'Urgent'].includes(String(t.priority))
                ? String(t.priority)
                : 'Medium',
              estimatedMinutes: Math.max(5, Math.min(480, Number(t.estimatedMinutes) || 30)),
            }))
        : [],
      suggestedTags: Array.isArray(parsed.suggestedTags)
        ? parsed.suggestedTags
            .map((tg) => String(tg).trim().toLowerCase().replace(/^#/, '').replace(/\s+/g, '-').slice(0, 32))
            .filter(Boolean)
            .slice(0, 10)
        : [],
      modelUsed,
    });
  } catch (err) {
    const formatted = formatGeminiError(err, 'Workspace AI Copilot failed.');
    const triedModels = (err as { triedModels?: string[] })?.triedModels;
    console.error(`[Workspace Copilot Error] code=${formatted.code} status=${formatted.status} msg=${formatted.message}`);
    res.status(formatted.status).json({
      error: formatted.message,
      code: formatted.code,
      retryable: formatted.retryable,
      triedModels,
    });
  }
});

app.post('/api/ai/briefing', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { context, model: requestedModel } = req.body ?? {};
    const ai = getGeminiClient();
    const model = resolveModel(requestedModel);
    const briefingContents = `Generate a personalized Daily Briefing strictly from these actual LifeOS records:\n${JSON.stringify(context ?? {}, null, 2).slice(0, 28000)}`;
    const briefingInstruction =
      'You are the LifeOS Daily Briefing engine. Analyze the owner\'s real tasks, habits, goals, calendar events, focus history, and finance summary. Never invent records that are not present. If lists are empty, advise the owner on getting started.';

    const { result: response, modelUsed } = await generateWithFallback(
      model,
      (activeModel) =>
        ai.models.generateContent({
          model: activeModel,
          contents: briefingContents,
          config: {
            systemInstruction: briefingInstruction,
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
        }),
      {
        allowGemmaTextFallback: true,
        invokePlainText: (plainModel) =>
          ai.models.generateContent({
            model: plainModel,
            contents: `${briefingContents}\n\nRespond ONLY with valid JSON containing keys: summary (string), attentionItems (string[]), topPriorities (string[]), schedulingConflicts (string[]), habitInsight (string), goalInsight (string), improvements (string[]).`,
            config: { systemInstruction: briefingInstruction },
          }),
      }
    );

    const parsed = parseStructuredJson<Record<string, unknown>>(safeExtractResponseText(response));
    res.json({ briefing: parsed, modelUsed });
  } catch (err) {
    const formatted = formatGeminiError(err, 'Failed to generate daily briefing.');
    const triedModels = (err as { triedModels?: string[] })?.triedModels;
    console.error(`[AI Briefing Error] code=${formatted.code} status=${formatted.status} msg=${formatted.message}`);
    res.status(formatted.status).json({
      error: formatted.message,
      code: formatted.code,
      retryable: formatted.retryable,
      triedModels,
    });
  }
});

app.post('/api/ai/habit-recommendations', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { goals, existingHabits, availableMinutesPerDay, preferredDifficulty, candidateTemplates, model: requestedModel } =
      req.body ?? {};
    const ai = getGeminiClient();
    const model = resolveModel(requestedModel);
    const habitContents = JSON.stringify({
      goals: goals ?? [],
      existingHabits: existingHabits ?? [],
      availableMinutesPerDay: availableMinutesPerDay ?? 45,
      preferredDifficulty: preferredDifficulty ?? 'Beginner',
      candidateTemplates: Array.isArray(candidateTemplates) ? candidateTemplates.slice(0, 60) : [],
    });
    const habitInstruction =
      'You are the LifeOS Habit Recommendation engine. Recommend 4 distinct habits from candidateTemplates that best complement the owner\'s goals without duplicating existingHabits or exceeding availableMinutesPerDay. Explain specifically why each recommendation fits.';

    const { result: response } = await generateWithFallback(
      model,
      (activeModel) =>
        ai.models.generateContent({
          model: activeModel,
          contents: habitContents,
          config: {
            systemInstruction: habitInstruction,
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
        }),
      {
        allowGemmaTextFallback: true,
        invokePlainText: (plainModel) =>
          ai.models.generateContent({
            model: plainModel,
            contents: `${habitContents}\n\nRespond ONLY with a valid JSON array of up to 4 objects each with keys: templateId, name, category, reason, suggestedFrequency.`,
            config: { systemInstruction: habitInstruction },
          }),
      }
    );

    const recommendations = parseStructuredJson<unknown[]>(safeExtractResponseText(response));
    res.json({ recommendations: Array.isArray(recommendations) ? recommendations : [] });
  } catch (err) {
    const formatted = formatGeminiError(err, 'Failed to generate habit recommendations.');
    const triedModels = (err as { triedModels?: string[] })?.triedModels;
    console.error(`[AI Habit Recs Error] code=${formatted.code} status=${formatted.status} msg=${formatted.message}`);
    res.status(formatted.status).json({
      error: formatted.message,
      code: formatted.code,
      retryable: formatted.retryable,
      triedModels,
    });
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
        digestText: safeExtractResponseText(response),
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
        digestText: safeExtractResponseText(summaryResp),
        sources: liveArticles.map((a) => ({ uri: a.url, title: `${a.source}: ${a.title}` })),
        topics,
        fetchedAt: new Date().toISOString(),
      });
    }
  } catch (err) {
    const formatted = formatGeminiError(err, 'Failed to fetch grounded information feed.');
    const triedModels = (err as { triedModels?: string[] })?.triedModels;
    console.error(`[AI News Error] code=${formatted.code} status=${formatted.status} msg=${formatted.message}`);
    res.status(formatted.status).json({
      error: formatted.message,
      code: formatted.code,
      retryable: formatted.retryable,
      triedModels,
    });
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
