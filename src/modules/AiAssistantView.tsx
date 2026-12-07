import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  Database,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { AiServiceError, sendAiChat } from '../services/aiService';
import { createRecord, deleteRecord, makeId } from '../services/lifeosService';
import type { AiProposedAction } from '../types/lifeos';
import { calculateFinanceSummary, getMonthKey, isTaskOverdue, toDateKey } from '../utils/lifeosLogic';
import { getMaxCardSurface, MAX_JEWEL_WASHES } from '../utils/themeStyles';

const AI_MODEL_OPTIONS = [
  { id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash (Recommended)' },
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite' },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen' },
  { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite' },
  { id: 'gemma-4-31b-it', label: 'Gemma 4 31B IT' },
];

const SUGGESTED_PROMPTS = [
  'Analyze my overdue tasks and recommend what to tackle first.',
  'Summarize my workspace pages, knowledge notes, and active projects.',
  'Create a Morning Hydration habit and a workspace page for my weekly review.',
  'Plan a 2-hour deep work block on my calendar for tomorrow at 09:00.',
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
    notify,
  } = useLifeOS();

  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [tab, setTab] = useState<'chat' | 'logs'>('chat');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorState, setErrorState] = useState<{ message: string; retryable: boolean } | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [includeWorkspaceContext, setIncludeWorkspaceContext] = useState(true);
  const [handledActionIds, setHandledActionIds] = useState<Record<string, 'executed' | 'rejected' | 'failed'>>({});

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  // Restore handled action statuses per owner across reloads
  useEffect(() => {
    if (!user) return;
    try {
      const raw = localStorage.getItem(`lifeos_handled_ai_actions_${user.uid}`);
      if (raw) {
        setHandledActionIds(JSON.parse(raw) as Record<string, 'executed' | 'rejected' | 'failed'>);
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

  const handleSend = async (promptText?: string, isRetry = false) => {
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
          model: preferences.aiModel || 'gemini-3.6-flash',
        },
      });

      const proposedActions = res.proposedActions || [];

      if (!preferences.aiConfirmActions && proposedActions.length > 0) {
        for (const act of proposedActions) {
          const outcome = await executeAiAction(act);
          persistActionStatus(act.id, outcome.ok ? 'executed' : 'failed');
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
        summary: `Rejected action: ${act.name}`,
        status: 'rejected',
      },
      { hasUpdatedAt: false }
    );
    notify('Proposed action dismissed.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#181615] dark:text-[#FBF8F1]">
            {preferences.assistantName || 'LifeOS Assistant'}
          </h1>
          <p className="text-sm text-[#575049] dark:text-[#C5BEB2] mt-1">
            Personal Q&amp;A across tasks, workspace pages, databases, projects, habits, goals, and finances.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={preferences.aiModel || 'gemini-3.6-flash'}
            onChange={(e) => updatePrefs({ aiModel: e.target.value })}
            aria-label="Select Gemini Model"
            className="rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-1.5 text-xs font-bold text-[#181615] dark:text-[#FBF8F1]"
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
            className={`rounded-xl border-2 border-[#181615] dark:border-[#49423A] px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
              includeWorkspaceContext
                ? 'bg-[#0E8A5E] text-white'
                : 'bg-[#FAF5EA] dark:bg-[#141210] text-[#575049] dark:text-[#C5BEB2]'
            }`}
          >
            <Database className="h-3.5 w-3.5" />
            Workspace Context: {includeWorkspaceContext ? 'ON' : 'OFF'}
          </button>

          <div className="flex items-center gap-1 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] p-1">
            <button
              onClick={() => setTab('chat')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors ${
                tab === 'chat'
                  ? 'bg-[#F4A900] text-[#181615] border-2 border-[#181615] shadow-[2px_2px_0px_#181615]'
                  : 'text-[#575049] dark:text-[#C5BEB2] border-2 border-transparent hover:text-[#181615] dark:hover:text-[#FBF8F1]'
              }`}
            >
              Assistant Chat
            </button>
            <button
              onClick={() => setTab('logs')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold whitespace-nowrap transition-colors tabular-nums ${
                tab === 'logs'
                  ? 'bg-[#F4A900] text-[#181615] border-2 border-[#181615] shadow-[2px_2px_0px_#181615]'
                  : 'text-[#575049] dark:text-[#C5BEB2] border-2 border-transparent hover:text-[#181615] dark:hover:text-[#FBF8F1]'
              }`}
            >
              Action Logs ({aiActionLogs.length})
            </button>
          </div>
          <button
            onClick={handleNewConversation}
            className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[#2446F5] px-4 py-2 text-xs font-bold text-white whitespace-nowrap"
          >
            <MessageSquarePlus className="h-4 w-4" />
            New Chat
          </button>
        </div>
      </div>

      {aiHealth.checked && (!aiHealth.aiConfigured || aiHealth.error) && (
        <div className={`rounded-2xl border-2 border-[#181615] dark:border-[#49423A] ${MAX_JEWEL_WASHES[3]} p-4 flex flex-wrap items-center justify-between gap-3`}>
          <div className="flex items-center gap-2.5 text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              {aiHealth.error || 'AI service is currently unavailable. Check GEMINI_API_KEY configuration in server environment.'}
            </span>
          </div>
          <button
            type="button"
            onClick={refreshAiHealth}
            className="max-btn inline-flex items-center gap-1.5 rounded-lg bg-[#FFFDF8] dark:bg-[#1C1917] px-3 py-1.5 text-xs font-bold text-[#181615] dark:text-[#FBF8F1]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Re-check Health
          </button>
        </div>
      )}

      {tab === 'logs' ? (
        <div className={`${cardSurface} rounded-2xl p-5`}>
          <h2 className="font-display text-base font-extrabold text-[#181615] dark:text-[#FBF8F1] mb-3">
            AI Action Audit Log
          </h2>
          {aiActionLogs.length === 0 ? (
            <p className="text-sm text-[#575049] dark:text-[#C5BEB2] py-8 text-center">
              No AI actions executed or rejected yet.
            </p>
          ) : (
            <div className="divide-y-2 divide-[#181615]/10 dark:divide-[#49423A]/50">
              {aiActionLogs.map((log) => (
                <div key={log.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                  <div>
                    <div className="font-bold text-[#181615] dark:text-[#FBF8F1]">{log.summary}</div>
                    <div className="text-xs font-mono text-[#575049] dark:text-[#C5BEB2] mt-0.5">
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
          <div className={`${cardSurface} rounded-2xl p-3.5 space-y-2.5`}>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#575049] dark:text-[#C5BEB2] px-2 py-1 border-b border-[#181615]/15 dark:border-[#49423A]">
              Conversations
            </div>
            {aiConversations.length === 0 ? (
              <p className="text-xs text-[#575049] dark:text-[#C5BEB2] px-2 py-4">Start a conversation below.</p>
            ) : (
              <div className="space-y-1.5">
                {aiConversations.map((c) => {
                  const isActive = activeConv?.id === c.id;
                  return (
                    <div
                      key={c.id}
                      className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs transition-colors ${
                        isActive
                          ? `${MAX_JEWEL_WASHES[0]} border-2 border-[#181615] dark:border-[#49423A] text-[#181615] dark:text-[#FBF8F1] font-bold`
                          : 'border-2 border-transparent text-[#575049] dark:text-[#C5BEB2] hover:bg-[#FAF5EA] dark:hover:bg-[#141210]'
                      }`}
                    >
                      <button onClick={() => setSelectedConvId(c.id)} className="flex-1 text-left truncate">
                        {c.title}
                      </button>
                      <button
                        onClick={() => user && deleteRecord(user.uid, 'ai_conversations', c.id)}
                        className="text-[#575049] dark:text-[#C5BEB2] hover:text-[#EA4C2B] ml-2"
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
          <div className={`${cardSurface} rounded-2xl p-5 lg:col-span-3 flex flex-col justify-between gap-4`}>
            <div className="flex-1 overflow-y-auto space-y-4 max-h-[460px] pr-1">
              {convMessages.length === 0 && (
                <div className="py-8 text-center space-y-4">
                  <div className={`mx-auto h-12 w-12 rounded-xl border-2 border-[#181615] dark:border-[#49423A] ${MAX_JEWEL_WASHES[4]} flex items-center justify-center`}>
                    <Bot className="h-6 w-6 text-[#7C2AE8] dark:text-[#C084FC]" />
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-extrabold text-[#181615] dark:text-[#FBF8F1]">
                      Ask {preferences.assistantName || 'LifeOS Assistant'}
                    </h2>
                    <p className="text-xs text-[#575049] dark:text-[#C5BEB2] mt-1 max-w-md mx-auto">
                      Your assistant reads your live workspace pages, custom databases, tasks, habits, goals, events, and finances to give grounded answers or propose LifeOS actions.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-xl mx-auto">
                    {SUGGESTED_PROMPTS.map((p, idx) => (
                      <button
                        key={p}
                        onClick={() => handleSend(p)}
                        className={`rounded-xl border-2 border-[#181615] dark:border-[#49423A] ${MAX_JEWEL_WASHES[idx % MAX_JEWEL_WASHES.length]} px-3.5 py-2.5 text-xs font-semibold text-[#181615] dark:text-[#FBF8F1] hover:translate-y-[-1px] transition-transform text-left`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {convMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed border-2 border-[#181615] dark:border-[#49423A] ${
                      msg.role === 'user'
                        ? 'bg-[#2446F5] text-white shadow-[3px_3px_0px_#181615]'
                        : 'bg-[#FAF5EA] dark:bg-[#141210] text-[#181615] dark:text-[#FBF8F1]'
                    }`}
                  >
                    {msg.content}
                  </div>

                  {msg.proposedActions && msg.proposedActions.length > 0 && (
                    <div className="mt-2.5 space-y-2 w-full max-w-[85%]">
                      {msg.proposedActions.map((act) => {
                        const status: string = handledActionIds[act.id] ?? act.status ?? 'pending';
                        return (
                          <div
                            key={act.id}
                            className={`rounded-xl border-2 border-[#181615] dark:border-[#49423A] ${MAX_JEWEL_WASHES[1]} p-3.5 flex flex-wrap items-center justify-between gap-3`}
                          >
                            <div className="text-xs min-w-0">
                              <div className="font-bold text-[#181615] dark:text-[#FBF8F1]">
                                Proposed Action: {act.name}
                              </div>
                              <div className="text-[#575049] dark:text-[#C5BEB2] mt-0.5 font-mono text-[11px] break-all">
                                {JSON.stringify(act.args)}
                              </div>
                            </div>
                            {status === 'pending' ? (
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  onClick={() => handleConfirmAction(act)}
                                  className="max-btn inline-flex items-center gap-1 rounded-lg bg-[#0E8A5E] px-3 py-1.5 text-xs font-bold text-white"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  Confirm
                                </button>
                                <button
                                  onClick={() => handleRejectAction(act)}
                                  className="max-btn inline-flex items-center gap-1 rounded-lg bg-[#FFFDF8] dark:bg-[#1C1917] px-3 py-1.5 text-xs font-bold text-[#181615] dark:text-[#FBF8F1]"
                                >
                                  <X className="h-3.5 w-3.5" />
                                  Dismiss
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs font-mono font-bold uppercase text-[#575049] dark:text-[#C5BEB2]">
                                {status}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}

              {sending && (
                <div className="text-xs font-mono font-semibold text-[#575049] dark:text-[#C5BEB2]">
                  Thinking with LifeOS context...
                </div>
              )}
              {errorState && (
                <div className={`rounded-xl border-2 border-[#181615] dark:border-[#49423A] ${MAX_JEWEL_WASHES[3]} p-3.5 flex flex-wrap items-center justify-between gap-3`}>
                  <div className="text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">
                    {errorState.message}
                  </div>
                  {errorState.retryable && lastFailedPrompt && (
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => handleSend(lastFailedPrompt, true)}
                      className="max-btn inline-flex items-center gap-1.5 rounded-lg bg-[#FFFDF8] dark:bg-[#1C1917] px-3 py-1.5 text-xs font-bold text-[#181615] dark:text-[#FBF8F1]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Retry Request
                    </button>
                  )}
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex items-center gap-2.5 border-t-2 border-[#181615]/15 dark:border-[#49423A] pt-3.5"
            >
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about your workspace, notes, schedule, habits, goals, finances, or create items..."
                className="flex-1 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-4 py-2.5 text-sm text-[#181615] dark:text-[#FBF8F1] outline-none focus:border-[#2446F5]"
              />
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="max-btn inline-flex items-center gap-2 rounded-xl bg-[#2446F5] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50 whitespace-nowrap"
              >
                <Send className="h-4 w-4" />
                Send
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
