import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCheck,
  Database,
  MessageSquarePlus,
  RefreshCw,
  RotateCw,
  Send,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import {
  AI_MODEL_OPTIONS,
  AiServiceError,
  normalizeAiModel,
  sendAiChat,
} from '../services/aiService';
import { createRecord, deleteRecord, makeId } from '../services/lifeosService';
import type { AiProposedAction } from '../types/lifeos';
import { calculateFinanceSummary, getMonthKey, isTaskOverdue, toDateKey } from '../utils/lifeosLogic';
import { getMaxCardSurface, MAX_JEWEL_WASHES } from '../utils/themeStyles';

const SUGGESTED_PROMPTS = [
  'Analyze my overdue tasks and recommend what to tackle first.',
  'Summarize my workspace pages, knowledge notes, and active projects.',
  'Create a Morning Hydration habit and a workspace page for my weekly review.',
  'Create a new High priority Project with 4 milestones and add a record to my Custom Database.',
];

export function AiAssistantView() {
  const {
    user,
    preferences,
    updatePrefs,
    aiConversations,
    aiMessages,
    aiActionLogs,
    tasks,
    habits,
    goals,
    projects,
    calendarEvents,
    focusSessions,
    learningSubjects,
    transactions,
    budgets,
    workspacePages,
    customDatabases,
    notes,
    aiHealth,
    refreshAiHealth,
    executeAiAction,
    setActiveModule,
    openWorkspacePage,
    openDatabase,
    notify,
  } = useLifeOS();

  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [tab, setTab] = useState<'chat' | 'logs'>('chat');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [batchExecutingMsgId, setBatchExecutingMsgId] = useState<string | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [errorState, setErrorState] = useState<{ message: string; retryable: boolean } | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [includeWorkspaceContext, setIncludeWorkspaceContext] = useState(true);
  const [handledActionIds, setHandledActionIds] = useState<Record<string, 'executed' | 'rejected' | 'failed'>>({});
  const [actionNavTargets, setActionNavTargets] = useState<Record<string, { module: string; id?: string }>>({});
  const [messageFeedback, setMessageFeedback] = useState<Record<string, 'up' | 'down'>>({});

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  // Restore handled action statuses and AI feedback ratings per owner across reloads
  useEffect(() => {
    if (!user) return;
    try {
      const raw = localStorage.getItem(`lifeos_handled_ai_actions_${user.uid}`);
      if (raw) {
        setHandledActionIds(JSON.parse(raw) as Record<string, 'executed' | 'rejected' | 'failed'>);
      }
      const rawFb = localStorage.getItem(`lifeos_ai_msg_feedback_${user.uid}`);
      if (rawFb) {
        setMessageFeedback(JSON.parse(rawFb) as Record<string, 'up' | 'down'>);
      }
    } catch {
      // ignore invalid storage
    }
  }, [user?.uid]);

  const persistActionStatus = (actionId: string, status: 'executed' | 'rejected' | 'failed') => {
    setHandledActionIds((prev) => {
      const next = { ...prev, [actionId]: status };
      if (user) {
        try {
          localStorage.setItem(`lifeos_handled_ai_actions_${user.uid}`, JSON.stringify(next));
        } catch {
          // ignore quota
        }
      }
      return next;
    });
  };

  const handleMessageFeedback = async (msgId: string, contentExcerpt: string, helpful: boolean) => {
    if (!user || messageFeedback[msgId]) return;
    const rating: 'up' | 'down' = helpful ? 'up' : 'down';
    setMessageFeedback((prev) => {
      const next = { ...prev, [msgId]: rating };
      try {
        localStorage.setItem(`lifeos_ai_msg_feedback_${user.uid}`, JSON.stringify(next));
      } catch {
        // ignore quota
      }
      return next;
    });
    const cleanSummary = `${helpful ? 'Helpful' : 'Needs revision'} (${activeModel}): ${contentExcerpt.replace(/\s+/g, ' ').slice(0, 180)}`;
    await createRecord(
      user.uid,
      'ai_action_logs',
      makeId('ail'),
      {
        actionType: 'ai_feedback',
        summary: cleanSummary.slice(0, 295),
        status: helpful ? 'executed' : 'rejected',
      },
      { hasUpdatedAt: false }
    );
    notify(helpful ? 'Feedback saved — thanks!' : 'Feedback logged — we will tune future replies.');
  };

  const activeConv = useMemo(
    () => aiConversations.find((c) => c.id === selectedConvId) || aiConversations[0] || null,
    [aiConversations, selectedConvId]
  );

  const convMessages = useMemo(
    () =>
      activeConv
        ? aiMessages.filter((m) => m.conversationId === activeConv.id)
        : [],
    [aiMessages, activeConv]
  );

  const buildSnapshot = () => {
    const todayKey = toDateKey();
    const finance = calculateFinanceSummary(transactions, budgets, getMonthKey());
    const base: Record<string, unknown> = {
      todayKey,
      dateInfo: {
        todayKey,
        localTime: new Date().toLocaleTimeString(),
        weekday: new Date().toLocaleDateString('en-US', { weekday: 'long' }),
      },
      activeTasks: tasks
        .filter((t) => !t.archived && t.status !== 'Completed')
        .slice(0, 20)
        .map((t) => ({
          title: t.title,
          priority: t.priority,
          dueDate: t.dueDate,
          overdue: isTaskOverdue(t, todayKey),
        })),
      activeHabits: habits
        .filter((h) => h.status === 'active')
        .slice(0, 20)
        .map((h) => ({ name: h.name, frequency: h.frequency, category: h.category })),
      goals: goals.slice(0, 15).map((g) => ({ title: g.title, timeframe: g.timeframe, progress: g.progress, status: g.status })),
      projects: projects.filter((p) => !p.archived).slice(0, 12).map((p) => ({
        name: p.name,
        status: p.status,
        priority: p.priority,
        deadline: p.deadline,
        estimatedHours: p.estimatedHours,
        actualHours: p.actualHours,
      })),
      learningSubjects: learningSubjects.slice(0, 10).map((s) => ({
        title: s.title,
        status: s.status,
        loggedHours: Number(((s.loggedMinutes || 0) / 60).toFixed(1)),
        targetHours: s.targetHours,
        examDate: s.examDate,
      })),
      upcomingEvents: calendarEvents.filter((e) => e.date >= todayKey).slice(0, 15).map((e) => ({ title: e.title, date: e.date, startTime: e.startTime })),
      focusMinutesLast7: focusSessions.reduce((s, f) => s + f.actualMinutes, 0),
      financeMonthSummaryINR: {
        income: finance.totalIncome,
        expenses: finance.totalExpenses,
        net: finance.netSavings,
      },
    };

    if (includeWorkspaceContext) {
      base.workspacePages = workspacePages
        .filter((p) => !p.isDeleted && !p.isArchived)
        .slice(0, 20)
        .map((p) => ({
          title: p.title,
          tags: p.tags ?? [],
          wordCount: p.wordCount ?? 0,
          excerpt: (p.plainText || '').slice(0, 240),
        }));
      base.customDatabases = customDatabases
        .filter((d) => !d.isDeleted && !d.isArchived)
        .slice(0, 15)
        .map((d) => ({
          id: d.id,
          name: d.name,
          description: d.description || '',
        }));
      base.quickNotes = notes
        .filter((n) => !n.archived)
        .slice(0, 10)
        .map((n) => ({
          title: n.title,
          folder: n.folder,
          tags: n.tags ?? [],
          excerpt: n.content.slice(0, 200),
        }));
    }

    return base;
  };

  const handleNewConversation = async () => {
    if (!user) return;
    const id = makeId('conv');
    await createRecord(user.uid, 'ai_conversations', id, {
      title: `Session ${toDateKey()}`,
    });
    setSelectedConvId(id);
    setErrorState(null);
    setLastFailedPrompt(null);
  };

  const activeModel = normalizeAiModel(preferences.aiModel);

  const handleSend = async (promptText?: string, isRetry = false, overrideModel?: string) => {
    if (!user) return;
    const text = (promptText ?? input).trim();
    if (!text || sending) return;

    setErrorState(null);
    setSending(true);
    try {
      let convId = activeConv?.id;
      if (!convId) {
        convId = makeId('conv');
        await createRecord(user.uid, 'ai_conversations', convId, {
          title: text.slice(0, 48),
        });
        setSelectedConvId(convId);
      }

      if (!promptText && !isRetry) setInput('');

      // Save user message only on initial send (avoid duplicate rows on retry)
      if (!isRetry) {
        await createRecord(
          user.uid,
          'ai_messages',
          makeId('msg'),
          {
            conversationId: convId,
            role: 'user',
            content: text.slice(0, 14800),
          },
          { hasUpdatedAt: false }
        );
      }

      const history = convMessages.slice(-12).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const res = await sendAiChat({
        message: text,
        history,
        context: buildSnapshot(),
        assistantConfig: {
          name: preferences.assistantName || 'LifeOS Assistant',
          personality: preferences.assistantPersonality || 'Calm, structured, practical.',
          model: overrideModel || activeModel,
        },
      });

      const proposedActions = res.proposedActions || [];

      if (!preferences.aiConfirmActions && proposedActions.length > 0) {
        for (const act of proposedActions) {
          const outcome = await executeAiAction(act);
          persistActionStatus(act.id, outcome.ok ? 'executed' : 'failed');
          if (outcome.ok && outcome.targetModule) {
            setActionNavTargets((prev) => ({
              ...prev,
              [act.id]: { module: outcome.targetModule!, id: outcome.createdId },
            }));
          }
        }
      }

      await createRecord(
        user.uid,
        'ai_messages',
        makeId('msg'),
        {
          conversationId: convId,
          role: 'assistant',
          content: res.reply.slice(0, 14800),
          proposedActions: proposedActions.length > 0 ? proposedActions : undefined,
        },
        { hasUpdatedAt: false }
      );
      setLastFailedPrompt(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach AI Assistant.';
      const retryable = err instanceof AiServiceError ? err.retryable : true;
      setErrorState({ message: msg, retryable });
      setLastFailedPrompt(text);
      notify(msg, 'error');
    } finally {
      setSending(false);
    }
  };

  const handleConfirmAction = async (act: AiProposedAction) => {
    const res = await executeAiAction(act);
    persistActionStatus(act.id, res.ok ? 'executed' : 'failed');
    if (res.ok && res.targetModule) {
      setActionNavTargets((prev) => ({
        ...prev,
        [act.id]: { module: res.targetModule!, id: res.createdId },
      }));
    }
  };

  const handleApproveAllPending = async (msgId: string, pendingActions: AiProposedAction[]) => {
    if (batchExecutingMsgId) return;
    setBatchExecutingMsgId(msgId);
    let succeeded = 0;
    try {
      for (const act of pendingActions) {
        const res = await executeAiAction(act);
        persistActionStatus(act.id, res.ok ? 'executed' : 'failed');
        if (res.ok) {
          succeeded++;
          if (res.targetModule) {
            setActionNavTargets((prev) => ({
              ...prev,
              [act.id]: { module: res.targetModule!, id: res.createdId },
            }));
          }
        }
      }
      if (succeeded > 0) {
        notify(`Executed ${succeeded} of ${pendingActions.length} proposed actions.`);
      }
    } finally {
      setBatchExecutingMsgId(null);
    }
  };

  const handleRejectAction = async (act: AiProposedAction) => {
    if (!user) return;
    persistActionStatus(act.id, 'rejected');
    await createRecord(
      user.uid,
      'ai_action_logs',
      makeId('ail'),
      {
        actionType: act.name,
        summary: `Rejected action: ${act.name}`.slice(0, 295),
        status: 'rejected',
      },
      { hasUpdatedAt: false }
    );
    notify('Proposed action dismissed.');
  };

  const handleManualHealthCheck = async () => {
    setCheckingHealth(true);
    try {
      await refreshAiHealth();
      notify('AI connection status refreshed.');
    } finally {
      setCheckingHealth(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--neu-hairline)]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--lifeos-ink)]">
            {preferences.assistantName || 'LifeOS Assistant'}
          </h1>
          <p className="text-sm text-[#5C6678] dark:text-[#9AA6B8] mt-1">
            Personal Q&amp;A across tasks, workspace pages, databases, projects, habits, goals, and finances.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={activeModel}
            onChange={(e) => updatePrefs({ aiModel: e.target.value })}
            aria-label="Select Gemini Model"
            className="rounded-xl neu-inset px-3 py-2 text-xs font-bold text-[var(--lifeos-ink)]"
          >
            {AI_MODEL_OPTIONS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setIncludeWorkspaceContext((v) => !v)}
            className={`max-btn rounded-xl px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
              includeWorkspaceContext
                ? 'bg-[#0E8A5E] text-white'
                : 'bg-[var(--neu-surface)] text-[#5C6678] dark:text-[#9AA6B8]'
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            Workspace Context: {includeWorkspaceContext ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={handleManualHealthCheck}
            disabled={checkingHealth}
            title="Verify Gemini API connectivity"
            className="max-btn rounded-xl px-3 py-2 text-xs font-bold bg-[var(--neu-surface)] text-[var(--lifeos-ink)] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
            {aiHealth.checked
              ? aiHealth.aiConfigured && !aiHealth.error
                ? 'AI Ready'
                : 'Check AI'
              : 'Check Health'}
          </button>

          <div className="flex items-center gap-1 rounded-2xl neu-inset p-1">
            <button
              type="button"
              onClick={() => setTab('chat')}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-all ${
                tab === 'chat'
                  ? 'bg-[#2446F5] text-white shadow-sm'
                  : 'text-[#5C6678] dark:text-[#9AA6B8] hover:text-[var(--lifeos-ink)]'
              }`}
            >
              Assistant Chat
            </button>
            <button
              type="button"
              onClick={() => setTab('logs')}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-all tabular-nums ${
                tab === 'logs'
                  ? 'bg-[#2446F5] text-white shadow-sm'
                  : 'text-[#5C6678] dark:text-[#9AA6B8] hover:text-[var(--lifeos-ink)]'
              }`}
            >
              Action Logs ({aiActionLogs.length})
            </button>
          </div>
          <button
            type="button"
            onClick={handleNewConversation}
            className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[#2446F5] px-4 py-2 text-xs font-bold text-white whitespace-nowrap"
          >
            <MessageSquarePlus className="h-4 w-4" />
            New Chat
          </button>
        </div>
      </div>

      {aiHealth.checked && (!aiHealth.aiConfigured || aiHealth.error) && (
        <div className={`rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[3]} p-4 flex flex-wrap items-center justify-between gap-3`}>
          <div className="flex items-center gap-2.5 text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              {aiHealth.error || 'AI service is currently unavailable. Check GEMINI_API_KEY configuration in server environment.'}
            </span>
          </div>
          <button
            type="button"
            onClick={handleManualHealthCheck}
            disabled={checkingHealth}
            className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[var(--neu-surface)] px-3 py-1.5 text-xs font-bold text-[var(--lifeos-ink)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
            Re-check Health
          </button>
        </div>
      )}

      {tab === 'logs' ? (
        <div className={`${cardSurface} rounded-3xl p-5`}>
          <h2 className="font-display text-base font-extrabold text-[var(--lifeos-ink)] mb-3">
            AI Action &amp; Feedback Audit Log
          </h2>
          {aiActionLogs.length === 0 ? (
            <p className="text-sm text-[#5C6678] dark:text-[#9AA6B8] py-8 text-center">
              No AI actions or feedback logged yet.
            </p>
          ) : (
            <div className="divide-y divide-[var(--neu-hairline)]">
              {aiActionLogs.map((log) => (
                <div key={log.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                  <div>
                    <div className="font-bold text-[var(--lifeos-ink)]">{log.summary}</div>
                    <div className="text-xs font-mono text-[#5C6678] dark:text-[#9AA6B8] mt-0.5">
                      {log.actionType} · Status: {log.status}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-5 min-h-[540px]">
          {/* Conversations Sidebar */}
          <div className={`${cardSurface} rounded-3xl p-4 space-y-3`}>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#5C6678] dark:text-[#9AA6B8] px-1 pb-2 border-b border-[var(--neu-hairline)]">
              Conversations
            </div>
            {aiConversations.length === 0 ? (
              <p className="text-xs text-[#5C6678] dark:text-[#9AA6B8] px-1 py-4">Start a conversation below.</p>
            ) : (
              <div className="space-y-2">
                {aiConversations.map((c) => {
                  const isActive = activeConv?.id === c.id;
                  return (
                    <div
                      key={c.id}
                      className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs transition-all ${
                        isActive
                          ? `${MAX_JEWEL_WASHES[0]} max-card-flat text-[var(--lifeos-ink)] font-bold`
                          : 'text-[#5C6678] dark:text-[#9AA6B8] hover:bg-[var(--neu-surface-alt)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedConvId(c.id)}
                        className="flex-1 text-left truncate"
                      >
                        {c.title}
                      </button>
                      <button
                        type="button"
                        onClick={() => user && deleteRecord(user.uid, 'ai_conversations', c.id)}
                        className="text-[#5C6678] dark:text-[#9AA6B8] hover:text-[#E04628] ml-2"
                        aria-label="Delete conversation"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Chat Area */}
          <div className={`${cardSurface} rounded-3xl p-5 lg:col-span-3 flex flex-col justify-between gap-4`}>
            <div className="flex-1 overflow-y-auto space-y-4 max-h-[480px] pr-1">
              {convMessages.length === 0 && (
                <div className="py-8 text-center space-y-4">
                  <div className={`mx-auto h-12 w-12 rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[4]} flex items-center justify-center`}>
                    <Bot className="h-6 w-6 text-[#7C2AE8] dark:text-[#C084FC]" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-extrabold text-[var(--lifeos-ink)]">
                      Ask {preferences.assistantName || 'LifeOS Assistant'}
                    </h2>
                    <p className="text-xs text-[#5C6678] dark:text-[#9AA6B8] mt-1 max-w-md mx-auto">
                      Your assistant reads your live workspace pages, custom databases, tasks, habits, goals, events, and finances to give grounded answers or propose LifeOS actions.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl mx-auto">
                    {SUGGESTED_PROMPTS.map((p, idx) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => handleSend(p)}
                        className={`max-btn rounded-2xl ${MAX_JEWEL_WASHES[idx % MAX_JEWEL_WASHES.length]} px-4 py-3 text-xs font-semibold text-[var(--lifeos-ink)] text-left`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {convMessages.map((msg) => {
                const pendingActionsForMsg = (msg.proposedActions ?? []).filter((act) => {
                  const st: string = handledActionIds[act.id] ?? act.status ?? 'pending';
                  return st === 'pending';
                });
                const fb = messageFeedback[msg.id];
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-[#2446F5] text-white shadow-md'
                          : 'neu-inset text-[var(--lifeos-ink)]'
                      }`}
                    >
                      {msg.content}
                    </div>

                    {msg.role === 'assistant' && (
                      <div className="mt-1.5 flex items-center gap-2 text-[11px] text-[#5C6678] dark:text-[#9AA6B8]">
                        <button
                          type="button"
                          disabled={Boolean(fb)}
                          onClick={() => handleMessageFeedback(msg.id, msg.content, true)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg transition-colors ${
                            fb === 'up'
                              ? 'bg-[#0E8A5E] text-white font-bold'
                              : 'hover:text-[var(--lifeos-ink)]'
                          } disabled:opacity-80`}
                        >
                          <ThumbsUp className="w-3 h-3" />
                          {fb === 'up' ? 'Marked Helpful' : 'Helpful'}
                        </button>
                        <button
                          type="button"
                          disabled={Boolean(fb)}
                          onClick={() => handleMessageFeedback(msg.id, msg.content, false)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg transition-colors ${
                            fb === 'down'
                              ? 'bg-[#E04628] text-white font-bold'
                              : 'hover:text-[var(--lifeos-ink)]'
                          } disabled:opacity-80`}
                        >
                          <ThumbsDown className="w-3 h-3" />
                          {fb === 'down' ? 'Flagged' : 'Needs Revision'}
                        </button>
                      </div>
                    )}

                    {msg.proposedActions && msg.proposedActions.length > 0 && (
                      <div className="mt-2.5 space-y-2 w-full max-w-[85%]">
                        {pendingActionsForMsg.length > 1 && (
                          <div className="flex items-center justify-between px-3 py-2 rounded-xl neu-inset text-xs">
                            <span className="font-bold text-[var(--lifeos-ink)] tabular-nums">
                              {pendingActionsForMsg.length} pending actions proposed
                            </span>
                            <button
                              type="button"
                              disabled={batchExecutingMsgId === msg.id}
                              onClick={() => handleApproveAllPending(msg.id, pendingActionsForMsg)}
                              className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[#0E8A5E] px-3 py-1 text-xs font-bold text-white disabled:opacity-50"
                            >
                              <CheckCheck className="w-3.5 h-3.5" />
                              {batchExecutingMsgId === msg.id ? 'Executing...' : 'Approve All'}
                            </button>
                          </div>
                        )}
                        {msg.proposedActions.map((act) => {
                          const status: string = handledActionIds[act.id] ?? act.status ?? 'pending';
                          const navTarget = actionNavTargets[act.id];
                          const actionLabel = act.name.replace(/_/g, ' ');
                          return (
                            <div
                              key={act.id}
                              className={`rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[1]} p-3.5 flex flex-wrap items-center justify-between gap-3`}
                            >
                              <div className="text-xs min-w-0">
                                <div className="font-bold capitalize text-[var(--lifeos-ink)]">
                                  Proposed Action: {actionLabel}
                                </div>
                                <div className="text-[#5C6678] dark:text-[#9AA6B8] mt-0.5 font-mono text-[11px] break-all">
                                  {JSON.stringify(act.args)}
                                </div>
                              </div>
                              {status === 'pending' ? (
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleConfirmAction(act)}
                                    className="max-btn inline-flex items-center gap-1 rounded-xl bg-[#0E8A5E] px-3 py-1.5 text-xs font-bold text-white"
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRejectAction(act)}
                                    className="max-btn inline-flex items-center gap-1 rounded-xl bg-[var(--neu-surface)] px-3 py-1.5 text-xs font-bold text-[var(--lifeos-ink)]"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                    Dismiss
                                  </button>
                                </div>
                              ) : (
                                <div className="flex items-center gap-2 shrink-0">
                                  <span
                                    className={`text-xs font-mono font-bold uppercase ${
                                      status === 'failed'
                                        ? 'text-[#B91C1C] dark:text-[#FCA5A5]'
                                        : 'text-[#5C6678] dark:text-[#9AA6B8]'
                                    }`}
                                  >
                                    {status}
                                  </span>
                                  {status === 'failed' && (
                                    <button
                                      type="button"
                                      onClick={() => handleConfirmAction(act)}
                                      className="max-btn inline-flex items-center gap-1 rounded-xl bg-[#2446F5] px-2.5 py-1 text-[11px] font-bold text-white"
                                    >
                                      <RotateCw className="h-3 w-3" />
                                      Retry Action
                                    </button>
                                  )}
                                  {status === 'executed' && navTarget && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (navTarget.module === 'workspace' && navTarget.id) {
                                          openWorkspacePage(navTarget.id);
                                        } else if (navTarget.module === 'databases' && navTarget.id) {
                                          openDatabase(navTarget.id);
                                        } else {
                                          setActiveModule(navTarget.module as Parameters<typeof setActiveModule>[0]);
                                        }
                                      }}
                                      className="max-btn rounded-xl bg-[var(--neu-surface)] px-2.5 py-1 text-[11px] font-bold text-[#2446F5] dark:text-[#93A8FF] hover:underline"
                                    >
                                      Open
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {sending && (
                <div className="text-xs font-mono font-semibold text-[#5C6678] dark:text-[#9AA6B8]">
                  Thinking with LifeOS context...
                </div>
              )}
              {errorState && (
                <div className={`rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[3]} p-3.5 flex flex-wrap items-center justify-between gap-3`}>
                  <div className="text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">
                    {errorState.message}
                  </div>
                  {errorState.retryable && lastFailedPrompt && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={sending}
                        onClick={() => handleSend(lastFailedPrompt, true)}
                        className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[var(--neu-surface)] px-3 py-1.5 text-xs font-bold text-[var(--lifeos-ink)]"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Retry Request
                      </button>
                      {activeModel !== 'gemini-3.5-flash-lite' && (
                        <button
                          type="button"
                          disabled={sending}
                          onClick={() => {
                            updatePrefs({ aiModel: 'gemini-3.5-flash-lite' });
                            handleSend(lastFailedPrompt, true, 'gemini-3.5-flash-lite');
                          }}
                          className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[#2446F5] px-3 py-1.5 text-xs font-bold text-white"
                        >
                          Try Flash Lite
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5 border-t border-[var(--neu-hairline)] pt-3.5"
            >
              <div className="flex-1 space-y-1">
                <textarea
                  rows={2}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && input.trim() && !sending) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  placeholder="Ask about your workspace, notes, schedule, habits, goals, finances, or propose actions... (⌘↵ to send)"
                  className="w-full rounded-2xl neu-inset px-4 py-2.5 text-sm text-[var(--lifeos-ink)] outline-none resize-none"
                />
              </div>
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="max-btn inline-flex items-center justify-center gap-2 rounded-2xl bg-[#2446F5] px-4 py-3 text-sm font-bold text-white disabled:opacity-50 whitespace-nowrap"
              >
                <Send className="h-4 w-4" />
                <span>Send</span>
                <kbd className="neu-kbd bg-white/15! text-white! border-white/25! shadow-none! hidden sm:inline-flex">
                  ⌘↵
                </kbd>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
