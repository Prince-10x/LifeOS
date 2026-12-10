import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth, testConnection } from '../firebase';
import { checkServerHealth, DEFAULT_AI_MODEL, normalizeAiModel, type AiHealthStatus } from '../services/aiService';
import {
  createDefaultPreferences,
  createRecord,
  DEFAULT_WIDGETS,
  deleteRecord,
  initializeUserWorkspace,
  makeId,
  saveDashboardLayout,
  saveUserPreferences,
  subscribeUserCollection,
  subscribeUserProfile,
  updateRecord,
  updateUserProfileRecord,
} from '../services/lifeosService';
import {
  createCustomDatabase,
  createDatabaseRecord,
  createWorkspacePage,
  ensureDefaultWorkspace,
  fetchLinkedDatabaseRecords,
} from '../services/workspaceService';
import type {
  AiActionLog,
  AiConversation,
  AiMessage,
  AiProposedAction,
  AppNotification,
  Budget,
  CalendarEvent,
  DailyBriefingData,
  DashboardLayout,
  FitnessWorkout,
  FocusSession,
  Goal,
  Habit,
  HabitLog,
  JournalEntry,
  LearningSession,
  LearningSubject,
  ModuleId,
  Note,
  Project,
  Routine,
  RoutineLog,
  Task,
  Transaction,
  UserPreferences,
  UserProfile,
} from '../types/lifeos';
import type {
  AutomationExecutionLog,
  AutomationRule,
  AutomationTriggerType,
  CustomDatabase,
  CustomForm,
  FormSubmission,
  Workspace,
  WorkspacePage,
} from '../types/workspace';
import { dispatchAutomationTrigger } from '../utils/automationRunner';
import { computeNextRecurrenceDueDate, toDateKey } from '../utils/lifeosLogic';

export interface ActiveTimerState {
  running: boolean;
  isBreak: boolean;
  mode: 'pomodoro' | 'custom';
  focusMinutes: number;
  breakMinutes: number;
  remainingSeconds: number;
  startedAtIso: string | null;
  lastTickMs: number | null;
  distractions: number;
  linkedType: 'general' | 'task' | 'goal' | 'project' | 'study';
  linkedId?: string;
  linkedTitle?: string;
}

export interface ClientAiHealthState extends AiHealthStatus {
  checked: boolean;
}

interface LifeOSContextValue {
  authReady: boolean;
  user: User | null;
  profile: UserProfile | null;
  preferences: UserPreferences;
  layouts: DashboardLayout[];
  activeLayout: DashboardLayout;
  habits: Habit[];
  habitLogs: HabitLog[];
  favouriteHabitIds: Set<string>;
  goals: Goal[];
  tasks: Task[];
  projects: Project[];
  calendarEvents: CalendarEvent[];
  routines: Routine[];
  routineLogs: RoutineLog[];
  focusSessions: FocusSession[];
  workouts: FitnessWorkout[];
  learningSubjects: LearningSubject[];
  learningSessions: LearningSession[];
  transactions: Transaction[];
  budgets: Budget[];
  notes: Note[];
  journalEntries: JournalEntry[];
  notifications: AppNotification[];
  briefings: DailyBriefingData[];
  aiConversations: AiConversation[];
  aiMessages: AiMessage[];
  aiActionLogs: AiActionLog[];
  workspaces: Workspace[];
  workspacePages: WorkspacePage[];
  customDatabases: CustomDatabase[];
  customForms: CustomForm[];
  formSubmissions: FormSubmission[];
  automations: AutomationRule[];
  automationLogs: AutomationExecutionLog[];
  aiHealth: ClientAiHealthState;
  refreshAiHealth: () => Promise<void>;
  activeModule: ModuleId;
  setActiveModule: (mod: ModuleId) => void;
  targetWorkspacePageId: string | null;
  setTargetWorkspacePageId: (id: string | null) => void;
  openWorkspacePage: (pageId: string) => void;
  targetDatabaseId: string | null;
  setTargetDatabaseId: (id: string | null) => void;
  openDatabase: (databaseId: string) => void;
  firestoreConnected: boolean;
  refreshFirestoreConnection: () => Promise<boolean>;
  toast: { message: string; type: 'success' | 'error' } | null;
  notify: (message: string, type?: 'success' | 'error') => void;
  // Timer
  timer: ActiveTimerState;
  startTimer: () => void;
  pauseTimer: () => void;
  resetTimer: (overrideFocusMin?: number, overrideBreakMin?: number, mode?: 'pomodoro' | 'custom') => void;
  setTimerLink: (linkedType: ActiveTimerState['linkedType'], linkedId?: string, linkedTitle?: string) => void;
  logDistraction: () => void;
  completeFocusEarly: () => Promise<void>;
  // Actions
  updatePrefs: (updates: Partial<UserPreferences>) => Promise<void>;
  updateProfile: (updates: Partial<Pick<UserProfile, 'displayName' | 'bio' | 'timezone'>>) => Promise<void>;
  saveLayout: (layout: Omit<DashboardLayout, 'ownerId'>) => Promise<void>;
  toggleHabitCheckIn: (habit: Habit, dateKey: string, value?: number, note?: string) => Promise<void>;
  toggleFavouriteHabit: (templateId: string) => Promise<void>;
  toggleTaskStatus: (task: Task) => Promise<void>;
  executeAiAction: (
    action: AiProposedAction
  ) => Promise<{ ok: boolean; error?: string; createdId?: string; targetModule?: ModuleId }>;
  runAutomationsForTrigger: (params: {
    triggerType: AutomationTriggerType;
    targetScope: AutomationRule['targetScope'];
    targetDatabaseId?: string | null;
    payload: Record<string, unknown>;
    sourceEventId: string;
  }) => Promise<void>;
}

const DEFAULT_TIMER: ActiveTimerState = {
  running: false,
  isBreak: false,
  mode: 'pomodoro',
  focusMinutes: 25,
  breakMinutes: 5,
  remainingSeconds: 25 * 60,
  startedAtIso: null,
  lastTickMs: null,
  distractions: 0,
  linkedType: 'general',
};

function extractTimestampMs(item: { id: string; createdAt?: unknown; submittedAtIso?: string; executedAtIso?: string }): number {
  const raw = item.createdAt;
  if (raw && typeof raw === 'object') {
    const obj = raw as { toMillis?: () => number; seconds?: number };
    if (typeof obj.toMillis === 'function') return obj.toMillis();
    if (typeof obj.seconds === 'number') return obj.seconds * 1000;
  }
  if (typeof raw === 'string') {
    const parsed = Date.parse(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  const iso = item.submittedAtIso || item.executedAtIso;
  if (typeof iso === 'string') {
    const parsed = Date.parse(iso);
    if (Number.isFinite(parsed)) return parsed;
  }
  // Parse base-36 millisecond prefix encoded by makeId(): `${prefix}_${Date.now().toString(36)}_${rand}`
  const parts = item.id.split('_');
  if (parts.length >= 2) {
    const ms = parseInt(parts[1], 36);
    if (Number.isFinite(ms) && ms > 1_600_000_000_000) return ms;
  }
  return 0;
}

function sortChronological<T extends { id: string; createdAt?: unknown; submittedAtIso?: string; executedAtIso?: string }>(
  items: T[],
  direction: 'asc' | 'desc' = 'asc'
): T[] {
  return [...items].sort((a, b) => {
    const diff = extractTimestampMs(a) - extractTimestampMs(b);
    if (diff !== 0) return direction === 'asc' ? diff : -diff;
    return direction === 'asc' ? a.id.localeCompare(b.id) : b.id.localeCompare(a.id);
  });
}

const LifeOSContext = createContext<LifeOSContextValue | null>(null);

export function LifeOSProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [firestoreConnected, setFirestoreConnected] = useState(true);
  const [aiHealth, setAiHealth] = useState<ClientAiHealthState>({
    checked: false,
    status: 'checking',
    aiConfigured: true,
    defaultModel: DEFAULT_AI_MODEL,
  });
  const [activeModule, setActiveModuleState] = useState<ModuleId>('dashboard');
  const [targetWorkspacePageId, setTargetWorkspacePageId] = useState<string | null>(null);
  const [targetDatabaseId, setTargetDatabaseId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const refreshAiHealth = useCallback(async () => {
    try {
      const status = await checkServerHealth();
      setAiHealth({ ...status, checked: true, error: status.aiConfigured ? undefined : status.error || 'Gemini API key is missing on server.' });
    } catch (err) {
      setAiHealth({
        checked: true,
        status: 'degraded',
        aiConfigured: false,
        error: err instanceof Error ? err.message : 'Unable to reach AI health endpoint.',
      });
    }
  }, []);

  const refreshFirestoreConnection = useCallback(async () => {
    const ok = await testConnection();
    setFirestoreConnected(ok);
    return ok;
  }, []);

  const openWorkspacePage = useCallback((pageId: string) => {
    setTargetWorkspacePageId(pageId);
    setActiveModuleState('workspace');
  }, []);

  const openDatabase = useCallback((databaseId: string) => {
    setTargetDatabaseId(databaseId);
    setActiveModuleState('databases');
  }, []);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [prefsList, setPrefsList] = useState<UserPreferences[]>([]);
  const [layouts, setLayouts] = useState<DashboardLayout[]>([]);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [habitLogs, setHabitLogs] = useState<HabitLog[]>([]);
  const [favHabits, setFavHabits] = useState<{ id: string; templateId: string }[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>([]);
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [routineLogs, setRoutineLogs] = useState<RoutineLog[]>([]);
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>([]);
  const [workouts, setWorkouts] = useState<FitnessWorkout[]>([]);
  const [learningSubjects, setLearningSubjects] = useState<LearningSubject[]>([]);
  const [learningSessions, setLearningSessions] = useState<LearningSession[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [briefings, setBriefings] = useState<DailyBriefingData[]>([]);
  const [rawAiConversations, setRawAiConversations] = useState<AiConversation[]>([]);
  const [rawAiMessages, setRawAiMessages] = useState<AiMessage[]>([]);
  const [rawAiActionLogs, setRawAiActionLogs] = useState<AiActionLog[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [workspacePages, setWorkspacePages] = useState<WorkspacePage[]>([]);
  const [customDatabases, setCustomDatabases] = useState<CustomDatabase[]>([]);
  const [customForms, setCustomForms] = useState<CustomForm[]>([]);
  const [rawFormSubmissions, setRawFormSubmissions] = useState<FormSubmission[]>([]);
  const [automations, setAutomations] = useState<AutomationRule[]>([]);
  const [rawAutomationLogs, setRawAutomationLogs] = useState<AutomationExecutionLog[]>([]);

  const [timer, setTimer] = useState<ActiveTimerState>(DEFAULT_TIMER);
  const defaultAppliedRef = useRef(false);

  const notify = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4000);
  }, []);

  useEffect(() => {
    testConnection().then(setFirestoreConnected);
    refreshAiHealth();
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        refreshAiHealth();
      } else {
        defaultAppliedRef.current = false;
      }
    });
    return unsub;
  }, [refreshAiHealth]);

  // Load persisted timer for authenticated user
  useEffect(() => {
    if (!user) return;
    try {
      const saved = localStorage.getItem(`lifeos_timer_${user.uid}`);
      if (saved) {
        const parsed = JSON.parse(saved) as ActiveTimerState;
        if (parsed.running && parsed.lastTickMs) {
          const elapsed = Math.floor((Date.now() - parsed.lastTickMs) / 1000);
          parsed.remainingSeconds = Math.max(0, parsed.remainingSeconds - elapsed);
          parsed.lastTickMs = Date.now();
        }
        setTimer(parsed);
      }
    } catch {
      // ignore invalid storage
    }
  }, [user?.uid]);

  useEffect(() => {
    if (!user) return;
    try {
      localStorage.setItem(`lifeos_timer_${user.uid}`, JSON.stringify(timer));
    } catch {
      // ignore quota
    }
  }, [timer, user]);

  // Timer tick & auto-save completed focus session
  useEffect(() => {
    if (!timer.running) return;
    const id = window.setInterval(() => {
      setTimer((prev) => {
        if (!prev.running) return prev;
        if (prev.remainingSeconds <= 1) {
          if (!prev.isBreak && user && user.emailVerified) {
            const nowIso = new Date().toISOString();
            createRecord(
              user.uid,
              'focus_sessions',
              makeId('foc'),
              {
                mode: prev.mode,
                plannedMinutes: prev.focusMinutes,
                actualMinutes: prev.focusMinutes,
                startTimeIso: prev.startedAtIso || nowIso,
                endTimeIso: nowIso,
                dateKey: toDateKey(),
                completed: true,
                distractions: prev.distractions,
                linkedType: prev.linkedType,
                linkedId: prev.linkedId,
                linkedTitle: prev.linkedTitle,
              },
              { hasUpdatedAt: false }
            ).catch((err) => console.error('Failed saving focus session', err));
          }
          const nextIsBreak = !prev.isBreak;
          return {
            ...prev,
            running: false,
            isBreak: nextIsBreak,
            remainingSeconds: (nextIsBreak ? prev.breakMinutes : prev.focusMinutes) * 60,
            startedAtIso: null,
            lastTickMs: null,
            distractions: 0,
          };
        }
        return {
          ...prev,
          remainingSeconds: prev.remainingSeconds - 1,
          lastTickMs: Date.now(),
        };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timer.running, user]);

  // Subscribe to all user collections when verified
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;
    const uid = user.uid;
    let active = true;
    const unsubs: (() => void)[] = [];

    initializeUserWorkspace(uid, user.email || '', user.displayName || 'LifeOS Owner').then(() => {
      if (!active) return;
      unsubs.push(subscribeUserProfile(uid, setProfile));
      unsubs.push(subscribeUserCollection<UserPreferences & { id: string }>(uid, 'preferences', 5, setPrefsList));
      unsubs.push(subscribeUserCollection<DashboardLayout>(uid, 'dashboard_layouts', 15, setLayouts));
      unsubs.push(subscribeUserCollection<Habit>(uid, 'habits', 200, setHabits));
      unsubs.push(subscribeUserCollection<HabitLog>(uid, 'habit_logs', 500, setHabitLogs));
      unsubs.push(subscribeUserCollection<{ id: string; templateId: string }>(uid, 'favourite_habits', 200, setFavHabits));
      unsubs.push(subscribeUserCollection<Goal>(uid, 'goals', 150, setGoals));
      unsubs.push(subscribeUserCollection<Task>(uid, 'tasks', 300, setTasks));
      unsubs.push(subscribeUserCollection<Project>(uid, 'projects', 100, setProjects));
      unsubs.push(subscribeUserCollection<CalendarEvent>(uid, 'calendar_events', 300, setCalendarEvents));
      unsubs.push(subscribeUserCollection<Routine>(uid, 'routines', 50, setRoutines));
      unsubs.push(subscribeUserCollection<RoutineLog>(uid, 'routine_logs', 200, setRoutineLogs));
      unsubs.push(subscribeUserCollection<FocusSession>(uid, 'focus_sessions', 200, setFocusSessions));
      unsubs.push(subscribeUserCollection<FitnessWorkout>(uid, 'fitness_workouts', 200, setWorkouts));
      unsubs.push(subscribeUserCollection<LearningSubject>(uid, 'learning_subjects', 100, setLearningSubjects));
      unsubs.push(subscribeUserCollection<LearningSession>(uid, 'learning_sessions', 250, setLearningSessions));
      unsubs.push(subscribeUserCollection<Transaction>(uid, 'transactions', 400, setTransactions));
      unsubs.push(subscribeUserCollection<Budget>(uid, 'budgets', 100, setBudgets));
      unsubs.push(subscribeUserCollection<Note>(uid, 'notes', 300, setNotes));
      unsubs.push(subscribeUserCollection<JournalEntry>(uid, 'journal_entries', 300, setJournalEntries));
      unsubs.push(subscribeUserCollection<AppNotification>(uid, 'notifications', 100, setNotifications));
      unsubs.push(subscribeUserCollection<DailyBriefingData>(uid, 'daily_briefings', 30, setBriefings));
      unsubs.push(subscribeUserCollection<AiConversation>(uid, 'ai_conversations', 30, setRawAiConversations));
      unsubs.push(subscribeUserCollection<AiMessage>(uid, 'ai_messages', 300, setRawAiMessages));
      unsubs.push(subscribeUserCollection<AiActionLog>(uid, 'ai_action_logs', 100, setRawAiActionLogs));
      unsubs.push(subscribeUserCollection<Workspace>(uid, 'workspaces', 30, setWorkspaces));
      unsubs.push(subscribeUserCollection<WorkspacePage>(uid, 'workspace_pages', 350, setWorkspacePages));
      unsubs.push(subscribeUserCollection<CustomDatabase>(uid, 'databases', 150, setCustomDatabases));
      unsubs.push(subscribeUserCollection<CustomForm>(uid, 'custom_forms', 80, setCustomForms));
      unsubs.push(subscribeUserCollection<FormSubmission>(uid, 'form_submissions', 300, setRawFormSubmissions));
      unsubs.push(subscribeUserCollection<AutomationRule>(uid, 'automations', 80, setAutomations));
      unsubs.push(subscribeUserCollection<AutomationExecutionLog>(uid, 'automation_logs', 200, setRawAutomationLogs));
    });

    return () => {
      active = false;
      unsubs.forEach((u) => u());
    };
  }, [authReady, user]);

  const aiConversations = useMemo(() => sortChronological(rawAiConversations, 'desc'), [rawAiConversations]);
  const aiMessages = useMemo(() => sortChronological(rawAiMessages, 'asc'), [rawAiMessages]);
  const aiActionLogs = useMemo(() => sortChronological(rawAiActionLogs, 'desc'), [rawAiActionLogs]);
  const formSubmissions = useMemo(() => sortChronological(rawFormSubmissions, 'desc'), [rawFormSubmissions]);
  const automationLogs = useMemo(() => sortChronological(rawAutomationLogs, 'desc'), [rawAutomationLogs]);

  const preferences = useMemo<UserPreferences>(() => {
    const uid = user?.uid || '';
    const base = prefsList[0] ?? createDefaultPreferences(uid);
    return {
      ...base,
      aiModel: normalizeAiModel(base.aiModel),
    };
  }, [prefsList, user?.uid]);

  useEffect(() => {
    if (!defaultAppliedRef.current && prefsList[0]?.defaultView) {
      setActiveModuleState(prefsList[0].defaultView);
      defaultAppliedRef.current = true;
    }
  }, [prefsList]);

  // Apply Theme, Accent Color, and Font Scale globally
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => {
      if (!user || !user.emailVerified) {
        let gateTheme: string | null = null;
        try {
          gateTheme = localStorage.getItem('lifeos_gate_theme');
        } catch {
          gateTheme = null;
        }
        root.classList.toggle('dark', gateTheme === 'dark');
        return;
      }
      const useDark =
        preferences.theme === 'dark' || (preferences.theme === 'system' && media.matches);
      root.classList.toggle('dark', useDark);
    };
    applyTheme();
    media.addEventListener('change', applyTheme);

    root.style.setProperty('--lifeos-accent', preferences.accentColor || '#2563eb');
    const scale =
      preferences.fontSize === 'small' ? '0.92' : preferences.fontSize === 'large' ? '1.08' : '1';
    root.style.setProperty('--lifeos-font-scale', scale);

    return () => media.removeEventListener('change', applyTheme);
  }, [user, preferences.theme, preferences.accentColor, preferences.fontSize]);

  const activeLayout = useMemo<DashboardLayout>(() => {
    const uid = user?.uid || '';
    const found = layouts.find((l) => l.isDefault) ?? layouts[0];
    return (
      found ?? {
        id: 'default',
        ownerId: uid,
        name: 'Default Command Center',
        isDefault: true,
        widgets: DEFAULT_WIDGETS,
      }
    );
  }, [layouts, user?.uid]);

  const favouriteHabitIds = useMemo(() => new Set(favHabits.map((f) => f.templateId)), [favHabits]);

  const setActiveModule = useCallback((mod: ModuleId) => {
    setActiveModuleState(mod);
  }, []);

  const runAutomationsForTrigger = useCallback(
    async (params: {
      triggerType: AutomationTriggerType;
      targetScope: AutomationRule['targetScope'];
      targetDatabaseId?: string | null;
      payload: Record<string, unknown>;
      sourceEventId: string;
    }) => {
      if (!user || automations.length === 0) return;
      await dispatchAutomationTrigger({
        uid: user.uid,
        rules: automations,
        triggerType: params.triggerType,
        targetScope: params.targetScope,
        targetDatabaseId: params.targetDatabaseId ?? null,
        payload: params.payload,
        sourceEventId: params.sourceEventId,
        depth: 0,
      });
    },
    [user, automations]
  );

  const updatePrefs = useCallback(
    async (updates: Partial<UserPreferences>) => {
      if (!user) return;
      await saveUserPreferences(user.uid, updates);
    },
    [user]
  );

  const updateProfile = useCallback(
    async (updates: Partial<Pick<UserProfile, 'displayName' | 'bio' | 'timezone'>>) => {
      if (!user) return;
      await updateUserProfileRecord(user.uid, updates);
    },
    [user]
  );

  const saveLayout = useCallback(
    async (layout: Omit<DashboardLayout, 'ownerId'>) => {
      if (!user) return;
      await saveDashboardLayout(user.uid, layout);
    },
    [user]
  );

  const toggleHabitCheckIn = useCallback(
    async (habit: Habit, dateKey: string, value?: number, note?: string) => {
      if (!user) return;
      const logId = `${habit.id}_${dateKey}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
      const existing = habitLogs.find((l) => l.habitId === habit.id && l.dateKey === dateKey);
      const target = habit.targetValue || 1;
      let completedNow = false;

      if (existing) {
        const nextVal = value !== undefined ? value : existing.completed ? 0 : target;
        const nextCompleted = nextVal >= target;
        completedNow = !existing.completed && nextCompleted;
        await updateRecord(user.uid, 'habit_logs', existing.id, {
          value: nextVal,
          completed: nextCompleted,
          note: note ?? existing.note,
        });
      } else {
        const nextVal = value !== undefined ? value : target;
        completedNow = nextVal >= target;
        await createRecord(user.uid, 'habit_logs', logId, {
          habitId: habit.id,
          dateKey,
          value: nextVal,
          completed: completedNow,
          note: note || '',
        });
      }

      if (completedNow) {
        runAutomationsForTrigger({
          triggerType: 'habit_completed',
          targetScope: 'habits',
          payload: { name: habit.name, title: habit.name, category: habit.category, dateKey },
          sourceEventId: `hab_${habit.id}_${dateKey}_${Date.now()}`,
        }).catch((err) => console.error('Habit automation trigger error:', err));
      }
    },
    [user, habitLogs, runAutomationsForTrigger]
  );

  const toggleFavouriteHabit = useCallback(
    async (templateId: string) => {
      if (!user) return;
      if (favouriteHabitIds.has(templateId)) {
        await deleteRecord(user.uid, 'favourite_habits', templateId);
      } else {
        await createRecord(
          user.uid,
          'favourite_habits',
          templateId,
          { templateId },
          { hasUpdatedAt: false }
        );
      }
    },
    [user, favouriteHabitIds]
  );

  const toggleTaskStatus = useCallback(
    async (task: Task) => {
      if (!user) return;
      const isCompleting = task.status !== 'Completed';
      const nextStatus = isCompleting ? 'Completed' : 'Not Started';

      if (isCompleting && task.recurrence !== 'none') {
        const nextDue = computeNextRecurrenceDueDate(task.dueDate, task.recurrence);
        await updateRecord(user.uid, 'tasks', task.id, {
          dueDate: nextDue,
          status: 'Not Started',
        });
        notify(`Completed recurring task. Next occurrence scheduled for ${nextDue}.`);
      } else {
        await updateRecord(user.uid, 'tasks', task.id, {
          status: nextStatus,
        });
      }

      runAutomationsForTrigger({
        triggerType: 'status_changed',
        targetScope: 'tasks',
        payload: {
          recordId: task.id,
          title: task.title,
          status: nextStatus,
          priority: task.priority,
          category: task.category || '',
        },
        sourceEventId: `tsk_${task.id}_${nextStatus}_${Date.now()}`,
      }).catch((err) => console.error('Task automation trigger error:', err));
    },
    [user, notify, runAutomationsForTrigger]
  );

  const startTimer = useCallback(() => {
    setTimer((prev) => ({
      ...prev,
      running: true,
      startedAtIso: prev.startedAtIso || new Date().toISOString(),
      lastTickMs: Date.now(),
    }));
  }, []);

  const pauseTimer = useCallback(() => {
    setTimer((prev) => ({
      ...prev,
      running: false,
      lastTickMs: null,
    }));
  }, []);

  const resetTimer = useCallback(
    (overrideFocusMin?: number, overrideBreakMin?: number, mode?: 'pomodoro' | 'custom') => {
      setTimer((prev) => {
        const focusMin = overrideFocusMin ?? prev.focusMinutes;
        const breakMin = overrideBreakMin ?? prev.breakMinutes;
        return {
          ...prev,
          running: false,
          isBreak: false,
          mode: mode ?? prev.mode,
          focusMinutes: focusMin,
          breakMinutes: breakMin,
          remainingSeconds: focusMin * 60,
          startedAtIso: null,
          lastTickMs: null,
          distractions: 0,
        };
      });
    },
    []
  );

  const setTimerLink = useCallback(
    (linkedType: ActiveTimerState['linkedType'], linkedId?: string, linkedTitle?: string) => {
      setTimer((prev) => ({ ...prev, linkedType, linkedId, linkedTitle }));
    },
    []
  );

  const logDistraction = useCallback(() => {
    setTimer((prev) => ({ ...prev, distractions: prev.distractions + 1 }));
  }, []);

  const completeFocusEarly = useCallback(async () => {
    if (!user || timer.isBreak) return;
    const totalSec = timer.focusMinutes * 60;
    const elapsedMin = Math.max(1, Math.round((totalSec - timer.remainingSeconds) / 60));
    const nowIso = new Date().toISOString();
    await createRecord(
      user.uid,
      'focus_sessions',
      makeId('foc'),
      {
        mode: timer.mode,
        plannedMinutes: timer.focusMinutes,
        actualMinutes: elapsedMin,
        startTimeIso: timer.startedAtIso || nowIso,
        endTimeIso: nowIso,
        dateKey: toDateKey(),
        completed: true,
        distractions: timer.distractions,
        linkedType: timer.linkedType,
        linkedId: timer.linkedId,
        linkedTitle: timer.linkedTitle,
      },
      { hasUpdatedAt: false }
    );
    resetTimer();
    notify(`Logged ${elapsedMin} min focus session.`);
  }, [user, timer, resetTimer, notify]);

  const executeAiAction = useCallback(
    async (
      action: AiProposedAction
    ): Promise<{ ok: boolean; error?: string; createdId?: string; targetModule?: ModuleId }> => {
      if (!user) return { ok: false, error: 'Not authenticated' };
      const uid = user.uid;
      try {
        const args = action.args || {};
        let summary = `${action.name}`;
        let createdId: string | undefined;
        let targetModule: ModuleId | undefined;

        if (action.name === 'create_task') {
          const title = String(args.title || 'Untitled Task').slice(0, 200);
          createdId = makeId('tsk');
          targetModule = 'tasks';
          await createRecord(uid, 'tasks', createdId, {
            title,
            description: String(args.description || '').slice(0, 1500),
            priority: ['Low', 'Medium', 'High', 'Urgent'].includes(String(args.priority))
              ? args.priority
              : 'Medium',
            status: 'Not Started',
            dueDate: typeof args.dueDate === 'string' && args.dueDate.length >= 10 ? args.dueDate.slice(0, 10) : toDateKey(),
            category: String(args.category || 'Personal').slice(0, 80),
            estimatedMinutes: Number(args.estimatedMinutes) || 30,
            recurrence: 'none',
            archived: false,
            isMyDay: true,
          });
          summary = `Created task: ${title}`;
        } else if (action.name === 'create_habit') {
          const name = String(args.name || 'New Habit').slice(0, 140);
          const freq = ['daily', 'weekdays', 'weekly', 'custom'].includes(String(args.frequency))
            ? args.frequency
            : 'daily';
          const tracking = ['boolean', 'numerical', 'duration', 'quantity'].includes(String(args.trackingType))
            ? args.trackingType
            : 'boolean';
          createdId = makeId('hab');
          targetModule = 'habits';
          await createRecord(uid, 'habits', createdId, {
            name,
            description: String(args.description || '').slice(0, 800),
            category: String(args.category || 'Personal Development').slice(0, 80),
            difficulty: ['Beginner', 'Intermediate', 'Advanced'].includes(String(args.difficulty))
              ? args.difficulty
              : 'Beginner',
            frequency: freq,
            weekdays: Array.isArray(args.weekdays) ? args.weekdays.slice(0, 7).map(Number) : [1, 3, 5],
            trackingType: tracking,
            targetValue: Math.max(1, Number(args.targetValue) || 1),
            measurementUnit: String(args.measurementUnit || 'session').slice(0, 40),
            durationMinutes: Number(args.durationMinutes) || 20,
            startDate: toDateKey(),
            status: 'active',
            color: preferences.accentColor || '#2563eb',
          });
          summary = `Created habit: ${name}`;
        } else if (action.name === 'create_goal') {
          const title = String(args.title || 'New Goal').slice(0, 160);
          const milestones = Array.isArray(args.milestones)
            ? args.milestones.slice(0, 15).map((m, idx) => ({
                id: `ms_${idx}_${Date.now()}`,
                title: String(m).slice(0, 160),
                completed: false,
              }))
            : [];
          createdId = makeId('gol');
          targetModule = 'goals';
          await createRecord(uid, 'goals', createdId, {
            title,
            description: String(args.description || '').slice(0, 1200),
            category: String(args.category || 'Personal development').slice(0, 80),
            timeframe: ['short', 'medium', 'long'].includes(String(args.timeframe)) ? args.timeframe : 'medium',
            difficulty: 'Beginner',
            startDate: toDateKey(),
            targetDate: typeof args.targetDate === 'string' ? args.targetDate.slice(0, 10) : '',
            measurableOutcome: String(args.measurableOutcome || '').slice(0, 300),
            progress: 0,
            status: 'active',
            milestones,
          });
          summary = `Created goal: ${title}`;
        } else if (action.name === 'create_calendar_event') {
          const title = String(args.title || 'Scheduled Event').slice(0, 160);
          const allowedTypes = ['event', 'deadline', 'reminder', 'study', 'workout', 'appointment', 'timeblock', 'routine'];
          createdId = makeId('evt');
          targetModule = 'calendar';
          await createRecord(uid, 'calendar_events', createdId, {
            title,
            eventType: allowedTypes.includes(String(args.eventType)) ? args.eventType : 'event',
            date: typeof args.date === 'string' && args.date.length === 10 ? args.date : toDateKey(),
            startTime: typeof args.startTime === 'string' ? args.startTime.slice(0, 10) : '09:00',
            endTime: typeof args.endTime === 'string' ? args.endTime.slice(0, 10) : '10:00',
            allDay: false,
            recurrence: 'none',
            description: String(args.description || '').slice(0, 1000),
            color: preferences.accentColor || '#2563eb',
          });
          summary = `Scheduled event: ${title}`;
        } else if (action.name === 'create_note') {
          const title = String(args.title || 'AI Note').slice(0, 200);
          createdId = makeId('not');
          targetModule = 'notes';
          await createRecord(uid, 'notes', createdId, {
            title,
            content: String(args.content || '').slice(0, 20000),
            folder: String(args.folder || 'Personal').slice(0, 80),
            tags: Array.isArray(args.tags) ? args.tags.slice(0, 10).map(String) : ['ai-generated'],
            pinned: false,
            archived: false,
          });
          summary = `Saved note: ${title}`;
        } else if (action.name === 'create_workspace_page') {
          const title = String(args.title || 'AI Workspace Page').slice(0, 240);
          const rawBody =
            typeof args.content === 'string' && args.content.trim()
              ? args.content
              : typeof args.body === 'string'
              ? args.body
              : '';
          const bodyParagraphs = rawBody
            .split(/\n+/)
            .map((line) => line.trim())
            .filter(Boolean)
            .slice(0, 40)
            .map((line) => ({
              type: 'paragraph',
              content: [{ type: 'text', text: line.slice(0, 2000) }],
            }));
          const tags = Array.isArray(args.tags)
            ? args.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 10)
            : [];

          const wsId =
            workspaces[0]?.id || (await ensureDefaultWorkspace(uid, workspaces)) || makeId('ws');
          const contentJson = JSON.stringify({
            type: 'doc',
            content: [
              { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: title }] },
              ...(bodyParagraphs.length > 0 ? bodyParagraphs : [{ type: 'paragraph' }]),
            ],
          });

          createdId = await createWorkspacePage(uid, {
            workspaceId: wsId,
            title,
            icon: String(args.icon || 'file').slice(0, 40),
            contentJson,
            order: workspacePages.length,
            tags,
          });
          targetModule = 'workspace';
          summary = `Created workspace page: ${title}`;
        } else if (action.name === 'create_project') {
          const name = String(args.name || args.title || 'New Project').trim().slice(0, 160) || 'New Project';
          const milestones = Array.isArray(args.milestones)
            ? args.milestones
                .map((m) => String(m).trim())
                .filter(Boolean)
                .slice(0, 15)
                .map((m, idx) => ({
                  id: `pms_${idx}_${Date.now()}`,
                  title: m.slice(0, 160),
                  completed: false,
                }))
            : [];
          const tags = Array.isArray(args.tags)
            ? args.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 12)
            : [];
          const estHours = Number(args.estimatedHours);
          createdId = makeId('prj');
          targetModule = 'projects';
          await createRecord(uid, 'projects', createdId, {
            name,
            description: String(args.description || '').slice(0, 1500),
            startDate: toDateKey(),
            deadline: typeof args.deadline === 'string' && args.deadline.length >= 10 ? args.deadline.slice(0, 10) : '',
            priority: ['Low', 'Medium', 'High', 'Urgent'].includes(String(args.priority))
              ? args.priority
              : 'Medium',
            status: ['Planning', 'Active', 'On Hold', 'Completed', 'Archived'].includes(String(args.status))
              ? args.status
              : 'Active',
            milestones,
            ...(Number.isFinite(estHours) && estHours > 0 ? { estimatedHours: estHours } : {}),
            actualHours: 0,
            tags,
            notes: '',
            archived: false,
          });
          summary = `Created project: ${name}`;
        } else if (action.name === 'add_database_record') {
          const activeDbs = customDatabases.filter((d) => !d.isDeleted && !d.isArchived);
          const dbIdArg = typeof args.databaseId === 'string' ? args.databaseId.trim() : '';
          const dbNameArg = typeof args.databaseName === 'string' ? args.databaseName.trim().toLowerCase() : '';

          let targetDb =
            (dbIdArg ? activeDbs.find((d) => d.id === dbIdArg) : undefined) ??
            (dbNameArg ? activeDbs.find((d) => d.name.toLowerCase() === dbNameArg) : undefined) ??
            (dbNameArg ? activeDbs.find((d) => d.name.toLowerCase().includes(dbNameArg)) : undefined);

          if (!targetDb) {
            const wsId =
              workspaces[0]?.id || (await ensureDefaultWorkspace(uid, workspaces)) || makeId('ws');
            const newDbName =
              (typeof args.databaseName === 'string' && args.databaseName.trim().slice(0, 120)) ||
              'AI Records Database';
            const autoDbId = await createCustomDatabase(uid, {
              workspaceId: wsId,
              name: newDbName,
              description: 'Created automatically by LifeOS Assistant',
            });
            targetDb = {
              id: autoDbId,
              ownerId: uid,
              workspaceId: wsId,
              name: newDbName,
              icon: 'database',
              isInline: false,
              isFavorite: false,
              isArchived: false,
              isDeleted: false,
            };
          }

          const { properties, records } = await fetchLinkedDatabaseRecords(uid, targetDb.id);
          const sortedProps = [...properties].sort((a, b) => a.order - b.order);
          const values: Record<string, string | number | boolean | string[] | null> = {};

          const titleText = String(args.title || args.name || 'Untitled Record').trim().slice(0, 200);
          const titleProp = sortedProps.find((p) => p.type === 'title') ?? sortedProps[0];
          if (titleProp) {
            values[titleProp.id] = titleText;
          }

          let parsedExtra: Record<string, unknown> = {};
          if (typeof args.fieldsJson === 'string' && args.fieldsJson.trim()) {
            try {
              const obj = JSON.parse(args.fieldsJson);
              if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
                parsedExtra = obj as Record<string, unknown>;
              }
            } catch {
              // ignore malformed optional JSON
            }
          } else if (args.fields && typeof args.fields === 'object' && !Array.isArray(args.fields)) {
            parsedExtra = args.fields as Record<string, unknown>;
          }

          if (typeof args.status === 'string' && args.status.trim()) {
            const statusProp = sortedProps.find((p) => p.type === 'status' || p.type === 'select');
            if (statusProp) {
              const wanted = args.status.trim().toLowerCase();
              const matchedOpt = statusProp.config?.options?.find(
                (o) => o.label.toLowerCase() === wanted || o.id.toLowerCase() === wanted
              );
              values[statusProp.id] = matchedOpt ? matchedOpt.label : args.status.trim().slice(0, 80);
            }
          }

          if (typeof args.date === 'string' && args.date.trim()) {
            const dateProp = sortedProps.find((p) => p.type === 'date');
            if (dateProp) {
              values[dateProp.id] = args.date.trim().slice(0, 20);
            }
          }

          for (const [key, rawVal] of Object.entries(parsedExtra)) {
            const prop = sortedProps.find((p) => p.name.trim().toLowerCase() === key.trim().toLowerCase());
            if (!prop || rawVal === undefined || rawVal === null) continue;
            if (prop.type === 'checkbox') {
              values[prop.id] = Boolean(rawVal);
            } else if (prop.type === 'number') {
              const num = Number(rawVal);
              if (Number.isFinite(num)) values[prop.id] = num;
            } else if (prop.type === 'multi_select') {
              values[prop.id] = Array.isArray(rawVal)
                ? rawVal.map((x) => String(x).trim()).filter(Boolean).slice(0, 15)
                : String(rawVal)
                    .split(',')
                    .map((x) => x.trim())
                    .filter(Boolean)
                    .slice(0, 15);
            } else {
              values[prop.id] = String(rawVal).slice(0, 500);
            }
          }

          const notesStr = typeof args.notes === 'string' && args.notes.trim() ? args.notes.trim() : '';
          const notesJson = notesStr
            ? JSON.stringify({
                type: 'doc',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: notesStr.slice(0, 4000) }] }],
              })
            : undefined;

          await createDatabaseRecord(uid, targetDb.id, values, records.length, notesJson);
          createdId = targetDb.id;
          targetModule = 'databases';
          summary = `Added "${titleText}" to database "${targetDb.name}"`;
        } else {
          return { ok: false, error: `Unsupported action: ${action.name}` };
        }

        await createRecord(
          uid,
          'ai_action_logs',
          makeId('ail'),
          { actionType: action.name, summary, status: 'executed' },
          { hasUpdatedAt: false }
        );
        notify(summary, 'success');
        return { ok: true, createdId, targetModule };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Database write failed';
        try {
          await createRecord(
            uid,
            'ai_action_logs',
            makeId('ail'),
            { actionType: action.name, summary: `Failed: ${action.name}`, status: 'failed' },
            { hasUpdatedAt: false }
          );
        } catch {
          // ignore log failure
        }
        notify(`Action failed: ${msg}`, 'error');
        return { ok: false, error: msg };
      }
    },
    [user, preferences.accentColor, notify, workspaces, workspacePages.length, customDatabases]
  );

  const value: LifeOSContextValue = {
    authReady,
    user,
    profile,
    preferences,
    layouts,
    activeLayout,
    habits,
    habitLogs,
    favouriteHabitIds,
    goals,
    tasks,
    projects,
    calendarEvents,
    routines,
    routineLogs,
    focusSessions,
    workouts,
    learningSubjects,
    learningSessions,
    transactions,
    budgets,
    notes,
    journalEntries,
    notifications,
    briefings,
    aiConversations,
    aiMessages,
    aiActionLogs,
    workspaces,
    workspacePages,
    customDatabases,
    customForms,
    formSubmissions,
    automations,
    automationLogs,
    aiHealth,
    refreshAiHealth,
    activeModule,
    setActiveModule,
    targetWorkspacePageId,
    setTargetWorkspacePageId,
    openWorkspacePage,
    targetDatabaseId,
    setTargetDatabaseId,
    openDatabase,
    firestoreConnected,
    refreshFirestoreConnection,
    toast,
    notify,
    timer,
    startTimer,
    pauseTimer,
    resetTimer,
    setTimerLink,
    logDistraction,
    completeFocusEarly,
    updatePrefs,
    updateProfile,
    saveLayout,
    toggleHabitCheckIn,
    toggleFavouriteHabit,
    toggleTaskStatus,
    executeAiAction,
    runAutomationsForTrigger,
  };

  return <LifeOSContext.Provider value={value}>{children}</LifeOSContext.Provider>;
}

export function useLifeOS() {
  const ctx = useContext(LifeOSContext);
  if (!ctx) {
    throw new Error('useLifeOS must be used inside LifeOSProvider');
  }
  return ctx;
}
