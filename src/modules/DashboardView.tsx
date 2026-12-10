import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  LayoutGrid,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLifeOS } from '../context/LifeOSContext';
import { createRecord, DEFAULT_WIDGETS, makeId } from '../services/lifeosService';
import { AiServiceError, generateDailyBriefing, normalizeAiModel } from '../services/aiService';
import type { DashboardWidgetConfig } from '../types/lifeos';
import { getMaxCardSurface, MAX_JEWEL_HEX, MAX_JEWEL_WASHES } from '../utils/themeStyles';
import {
  addDays,
  calculateFinanceSummary,
  calculateGoalProgress,
  calculateHabitStreaks,
  formatINR,
  getMonthKey,
  isHabitDueOnDate,
  isTaskOverdue,
  toDateKey,
} from '../utils/lifeosLogic';

export function DashboardView() {
  const {
    user,
    profile,
    preferences,
    layouts,
    activeLayout,
    saveLayout,
    habits,
    habitLogs,
    goals,
    tasks,
    projects,
    calendarEvents,
    focusSessions,
    transactions,
    budgets,
    notes,
    briefings,
    firestoreConnected,
    refreshFirestoreConnection,
    updatePrefs,
    setActiveModule,
    toggleHabitCheckIn,
    toggleTaskStatus,
    notify,
  } = useLifeOS();

  const [customizing, setCustomizing] = useState(false);
  const [newLayoutName, setNewLayoutName] = useState('');
  const [generatingBriefing, setGeneratingBriefing] = useState(false);
  const [briefingError, setBriefingError] = useState<{ message: string; retryable: boolean } | null>(null);
  const [reconnecting, setReconnecting] = useState(false);

  const todayKey = toDateKey();
  const monthKey = getMonthKey();
  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const ownerName = (profile?.displayName || user?.displayName || 'Owner').split(' ')[0];

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const activeTasks = useMemo(() => tasks.filter((t) => !t.archived), [tasks]);
  const completedTasksCount = useMemo(
    () => activeTasks.filter((t) => t.status === 'Completed').length,
    [activeTasks]
  );
  const remainingTasks = useMemo(
    () => activeTasks.filter((t) => t.status !== 'Completed' && t.status !== 'Cancelled'),
    [activeTasks]
  );
  const overdueTasks = useMemo(
    () => activeTasks.filter((t) => isTaskOverdue(t, todayKey)),
    [activeTasks, todayKey]
  );
  const topThreeTasks = useMemo(() => {
    const marked = remainingTasks.filter((t) => t.isTopPriority);
    if (marked.length >= 3) return marked.slice(0, 3);
    const dueToday = remainingTasks.filter((t) => !t.isTopPriority && (t.dueDate === todayKey || t.isMyDay));
    return [...marked, ...dueToday, ...remainingTasks.filter((t) => !marked.includes(t) && !dueToday.includes(t))].slice(0, 3);
  }, [remainingTasks, todayKey]);

  const activeHabits = useMemo(() => habits.filter((h) => h.status === 'active'), [habits]);
  const dueTodayHabits = useMemo(
    () => activeHabits.filter((h) => isHabitDueOnDate(h, todayKey)),
    [activeHabits, todayKey]
  );
  const completedHabitsToday = useMemo(
    () =>
      dueTodayHabits.filter((h) =>
        habitLogs.some((l) => l.habitId === h.id && l.dateKey === todayKey && l.completed)
      ).length,
    [dueTodayHabits, habitLogs, todayKey]
  );

  const habitStreaksSummary = useMemo(() => {
    let best = 0;
    let currentMax = 0;
    for (const h of activeHabits) {
      const s = calculateHabitStreaks(h, habitLogs, todayKey);
      if (s.bestStreak > best) best = s.bestStreak;
      if (s.currentStreak > currentMax) currentMax = s.currentStreak;
    }
    return { best, currentMax };
  }, [activeHabits, habitLogs, todayKey]);

  const weeklyHabitChartData = useMemo(() => {
    const rows: { day: string; rate: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = addDays(todayKey, -i);
      const due = activeHabits.filter((h) => isHabitDueOnDate(h, d));
      const done = due.filter((h) =>
        habitLogs.some((l) => l.habitId === h.id && l.dateKey === d && l.completed)
      ).length;
      const rate = due.length > 0 ? Math.round((done / due.length) * 100) : 0;
      rows.push({ day: d.slice(5), rate });
    }
    return rows;
  }, [activeHabits, habitLogs, todayKey]);

  const todayFocusMinutes = useMemo(
    () => focusSessions.filter((f) => f.dateKey === todayKey).reduce((s, f) => s + f.actualMinutes, 0),
    [focusSessions, todayKey]
  );
  const todayFocusCount = useMemo(
    () => focusSessions.filter((f) => f.dateKey === todayKey).length,
    [focusSessions, todayKey]
  );

  const financeSummary = useMemo(
    () => calculateFinanceSummary(transactions, budgets, monthKey),
    [transactions, budgets, monthKey]
  );

  const todayEvents = useMemo(
    () =>
      calendarEvents
        .filter((e) => e.date === todayKey)
        .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || '')),
    [calendarEvents, todayKey]
  );

  const activeGoals = useMemo(() => goals.filter((g) => g.status === 'active'), [goals]);
  const activeProjects = useMemo(() => projects.filter((p) => !p.archived && p.status !== 'Completed'), [projects]);
  const recentNotes = useMemo(() => notes.filter((n) => !n.archived).slice(0, 4), [notes]);
  const latestBriefing = useMemo(
    () => briefings.find((b) => b.dateKey === todayKey) ?? briefings[0],
    [briefings, todayKey]
  );

  const orderedWidgets = useMemo(
    () => [...activeLayout.widgets].sort((a, b) => a.order - b.order),
    [activeLayout.widgets]
  );

  async function handleReconnectSync() {
    setReconnecting(true);
    try {
      const ok = await refreshFirestoreConnection();
      if (ok) {
        notify('Workspace sync reconnected.');
      } else {
        notify('Still unable to reach cloud sync. Working from local cache.', 'error');
      }
    } finally {
      setReconnecting(false);
    }
  }

  async function handleGenerateQuickBriefing(overrideModel?: string) {
    if (!user) return;
    setGeneratingBriefing(true);
    setBriefingError(null);
    try {
      const res = await generateDailyBriefing({
        model: normalizeAiModel(overrideModel ?? preferences.aiModel),
        context: {
          todayKey,
          tasksRemaining: remainingTasks.slice(0, 20).map((t) => ({ title: t.title, priority: t.priority, dueDate: t.dueDate })),
          overdueTasks: overdueTasks.map((t) => ({ title: t.title, dueDate: t.dueDate })),
          habitsDueToday: dueTodayHabits.map((h) => h.name),
          completedHabitsToday,
          activeGoals: activeGoals.map((g) => ({ title: g.title, progress: calculateGoalProgress(g) })),
          todayEvents: todayEvents.map((e) => ({ title: e.title, startTime: e.startTime, endTime: e.endTime })),
          todayFocusMinutes,
        },
      });
      await createRecord(
        user.uid,
        'daily_briefings',
        makeId('brf'),
        {
          dateKey: todayKey,
          ...res.briefing,
        },
        { hasUpdatedAt: false }
      );
      notify('Daily briefing generated from your LifeOS records.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate briefing.';
      const retryable = err instanceof AiServiceError ? err.retryable : true;
      setBriefingError({ message: msg, retryable });
      notify(msg, 'error');
    } finally {
      setGeneratingBriefing(false);
    }
  }

  async function updateWidgets(nextWidgets: DashboardWidgetConfig[]) {
    const normalized = nextWidgets.map((w, idx) => ({ ...w, order: idx }));
    await saveLayout({
      id: activeLayout.id,
      name: activeLayout.name,
      isDefault: activeLayout.isDefault,
      widgets: normalized,
    });
  }

  async function moveWidget(id: string, dir: -1 | 1) {
    const list = [...orderedWidgets];
    const idx = list.findIndex((w) => w.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= list.length) return;
    const [item] = list.splice(idx, 1);
    list.splice(target, 0, item);
    await updateWidgets(list);
  }

  async function toggleWidgetVisibility(id: string) {
    await updateWidgets(
      orderedWidgets.map((w) => (w.id === id ? { ...w, visible: !w.visible } : w))
    );
  }

  async function cycleWidgetSize(id: string) {
    const nextSize: Record<DashboardWidgetConfig['size'], DashboardWidgetConfig['size']> = {
      small: 'medium',
      medium: 'large',
      large: 'small',
    };
    await updateWidgets(
      orderedWidgets.map((w) => (w.id === id ? { ...w, size: nextSize[w.size] } : w))
    );
  }

  async function handleCreateLayout(e: React.FormEvent) {
    e.preventDefault();
    if (!newLayoutName.trim()) return;
    const id = makeId('lay');
    await saveLayout({
      id,
      name: newLayoutName.trim(),
      isDefault: true,
      widgets: orderedWidgets,
    });
    for (const l of layouts) {
      if (l.id !== id && l.isDefault) {
        await saveLayout({ ...l, isDefault: false });
      }
    }
    setNewLayoutName('');
    notify('Saved new dashboard layout.');
  }

  async function switchLayout(layoutId: string) {
    for (const l of layouts) {
      await saveLayout({ ...l, isDefault: l.id === layoutId });
    }
    notify('Switched dashboard layout.');
  }

  const colSpanClass = (size: DashboardWidgetConfig['size']) => {
    if (size === 'large') return 'lg:col-span-12';
    if (size === 'medium') return 'lg:col-span-6';
    return 'lg:col-span-4';
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--neu-hairline)]">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#2446F5] dark:text-[#93A8FF] font-mono tabular-nums">
            {now.toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            {' · '}
            {now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-[var(--lifeos-ink)] mt-1">
            {greeting}, {ownerName}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {layouts.length > 1 && (
            <select
              value={activeLayout.id}
              onChange={(e) => switchLayout(e.target.value)}
              aria-label="Select dashboard layout"
              className="px-3 py-2 text-xs font-bold neu-inset rounded-xl text-[var(--lifeos-ink)]"
            >
              {layouts.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setCustomizing((c) => !c)}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl whitespace-nowrap max-btn ${
              customizing
                ? 'bg-[#D99300] text-white'
                : 'bg-[var(--neu-surface)] text-[var(--lifeos-ink)]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{customizing ? 'Done Customizing' : 'Customize Dashboard'}</span>
          </button>
        </div>
      </div>

      {/* Offline / Reconnect Warning Banner */}
      {!firestoreConnected && (
        <div
          className={`rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[3]} p-4 flex flex-wrap items-center justify-between gap-3`}
        >
          <div className="flex items-start gap-2.5 text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Cloud sync is temporarily paused or offline. Changes are queued locally until the connection recovers.
            </span>
          </div>
          <button
            type="button"
            disabled={reconnecting}
            onClick={handleReconnectSync}
            className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[var(--neu-surface)] px-3.5 py-1.5 text-xs font-bold text-[var(--lifeos-ink)] disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${reconnecting ? 'animate-spin' : ''}`} />
            {reconnecting ? 'Reconnecting...' : 'Reconnect Sync'}
          </button>
        </div>
      )}

      {/* Dashboard Customization Panel */}
      {customizing && (
        <section className={`rounded-3xl p-5 space-y-4 ${cardSurface}`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--neu-hairline)]">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--lifeos-ink)] flex items-center gap-2">
                <LayoutGrid className="w-4 h-4 text-[#2446F5] dark:text-[#93A8FF]" />
                Widget &amp; Layout Manager
              </h2>
              <p className="text-xs text-[#5C6678] dark:text-[#9AA6B8] mt-0.5">
                Show, hide, reorder, resize widgets, or save multiple custom dashboard layouts.
              </p>
            </div>
            <button
              type="button"
              onClick={() => updateWidgets(DEFAULT_WIDGETS)}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[var(--lifeos-ink)] bg-[var(--neu-surface)] max-btn rounded-xl"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restore Default Layout
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {orderedWidgets.map((w, idx) => (
              <div
                key={w.id}
                className="flex items-center justify-between gap-2 p-3 rounded-2xl max-card-flat"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[var(--lifeos-ink)] truncate">{w.title}</p>
                  <p className="text-[11px] font-medium text-[#5C6678] dark:text-[#9AA6B8] capitalize">{w.size}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => cycleWidgetSize(w.id)}
                    aria-label={`Resize ${w.title}`}
                    className="max-btn px-2 py-1 text-[11px] font-bold rounded-lg bg-[var(--neu-surface)] text-[var(--lifeos-ink)]"
                  >
                    Size
                  </button>
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveWidget(w.id, -1)}
                    aria-label={`Move ${w.title} up`}
                    className="p-1 text-[#5C6678] hover:text-[var(--lifeos-ink)] dark:text-[#9AA6B8] disabled:opacity-30"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === orderedWidgets.length - 1}
                    onClick={() => moveWidget(w.id, 1)}
                    aria-label={`Move ${w.title} down`}
                    className="p-1 text-[#5C6678] hover:text-[var(--lifeos-ink)] dark:text-[#9AA6B8] disabled:opacity-30"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleWidgetVisibility(w.id)}
                    aria-label={w.visible ? `Hide ${w.title}` : `Show ${w.title}`}
                    className="p-1 text-[var(--lifeos-ink)]"
                  >
                    {w.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 opacity-45" />}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <form onSubmit={handleCreateLayout} className="flex flex-wrap items-center gap-2.5 pt-2">
            <input
              type="text"
              value={newLayoutName}
              onChange={(e) => setNewLayoutName(e.target.value)}
              placeholder="New layout name (e.g. Study Mode)"
              aria-label="New layout name"
              className="px-3.5 py-2 text-xs font-medium neu-inset rounded-xl min-w-[220px] text-[var(--lifeos-ink)]"
            />
            <button
              type="submit"
              className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#2446F5] hover:bg-[#1B36C7] max-btn rounded-xl"
            >
              <Plus className="w-3.5 h-3.5" />
              Save as New Layout
            </button>
          </form>
        </section>
      )}

      {/* Customizable 12-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {orderedWidgets
          .filter((w) => w.visible)
          .map((widget) => {
            if (widget.type === 'daily-overview') {
              return (
                <section key={widget.id} className={`${colSpanClass(widget.size)} rounded-2xl p-5 ${cardSurface}`}>
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">
                      Daily Overview
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveModule('my-day')}
                      className="text-xs font-bold text-[#2446F5] dark:text-[#93A8FF] hover:underline"
                    >
                      Open My Day
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                    <div className={`p-3.5 rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[0]}`}>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#2446F5] dark:text-[#93A8FF]">Tasks Remaining</p>
                      <p className="text-2xl font-display font-extrabold tabular-nums mt-1 text-[var(--lifeos-ink)]">{remainingTasks.length}</p>
                      <p className="text-[11px] font-medium text-[#5C6678] dark:text-[#9AA6B8] mt-0.5 tabular-nums">{completedTasksCount} completed</p>
                    </div>
                    <div className={`p-3.5 rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[3]}`}>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#E04628] dark:text-[#FF957E]">Overdue Tasks</p>
                      <p className={`text-2xl font-display font-extrabold tabular-nums mt-1 ${overdueTasks.length > 0 ? 'text-[#E04628] dark:text-[#FF957E]' : 'text-[var(--lifeos-ink)]'}`}>
                        {overdueTasks.length}
                      </p>
                      <p className="text-[11px] font-medium text-[#5C6678] dark:text-[#9AA6B8] mt-0.5">Needs attention</p>
                    </div>
                    <div className={`p-3.5 rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[2]}`}>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#0E8A5E] dark:text-[#5CD6A9]">Habits Today</p>
                      <p className="text-2xl font-display font-extrabold tabular-nums mt-1 text-[var(--lifeos-ink)]">
                        {completedHabitsToday}/{dueTodayHabits.length}
                      </p>
                      <p className="text-[11px] font-medium text-[#5C6678] dark:text-[#9AA6B8] mt-0.5 tabular-nums">Best streak: {habitStreaksSummary.best}d</p>
                    </div>
                    <div className={`p-3.5 rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[1]}`}>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#9A6500] dark:text-[#F4A900]">Focus Today</p>
                      <p className="text-2xl font-display font-extrabold tabular-nums mt-1 text-[var(--lifeos-ink)]">{todayFocusMinutes}m</p>
                      <p className="text-[11px] font-medium text-[#5C6678] dark:text-[#9AA6B8] mt-0.5 tabular-nums">{todayFocusCount} sessions</p>
                    </div>
                  </div>
                </section>
              );
            }

            if (widget.type === 'top-priorities') {
              return (
                <section key={widget.id} className={`${colSpanClass(widget.size)} rounded-2xl p-5 ${cardSurface}`}>
                  <div className="flex items-center justify-between mb-3 pb-2.5 border-b-2 border-[#181615]/10 dark:border-[#49423A]/60">
                    <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">
                      Today's Top 3 Priorities
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveModule('tasks')}
                      className="text-xs font-bold text-[#2446F5] dark:text-[#93A8FF] hover:underline"
                    >
                      All Tasks
                    </button>
                  </div>
                  {topThreeTasks.length === 0 ? (
                    <div className="py-6 text-center">
                      <p className="text-xs text-[#575049] dark:text-[#B8AFA3]">No open priorities yet.</p>
                      <button
                        type="button"
                        onClick={() => setActiveModule('tasks')}
                        className="mt-3 px-4 py-2 text-xs font-bold text-white bg-[#2446F5] hover:bg-[#1B36C7] max-btn rounded-xl"
                      >
                        Add First Task
                      </button>
                    </div>
                  ) : (
                    <ul className="divide-y-2 divide-[#181615]/10 dark:divide-[#49423A]/50">
                      {topThreeTasks.map((t) => (
                        <li key={t.id} className="py-2.5 flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => toggleTaskStatus(t)}
                            className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                          >
                            <CheckCircle2
                              className={`w-4 h-4 shrink-0 ${
                                t.status === 'Completed' ? 'text-[#0E8A5E]' : 'text-[#575049] dark:text-[#B8AFA3]'
                              }`}
                            />
                            <span className="text-sm font-medium text-[#181615] dark:text-[#F7F2E8] truncate">{t.title}</span>
                          </button>
                          <span className="text-xs font-mono font-medium text-[#575049] dark:text-[#B8AFA3] shrink-0">
                            {t.priority} {t.dueDate ? `· ${t.dueDate}` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            }

            if (widget.type === 'habit-overview') {
              return (
                <section key={widget.id} className={`${colSpanClass(widget.size)} rounded-2xl p-5 ${cardSurface}`}>
                  <div className="flex items-center justify-between mb-3 pb-2.5 border-b-2 border-[#181615]/10 dark:border-[#49423A]/60">
                    <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">
                      Habit Consistency (7 Days)
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveModule('discover-habits')}
                      className="text-xs font-bold text-[#0E8A5E] dark:text-[#5CD6A9] hover:underline"
                    >
                      Discover Habits
                    </button>
                  </div>
                  {activeHabits.length === 0 ? (
                    <div className="py-6 text-center">
                      <p className="text-xs text-[#575049] dark:text-[#B8AFA3]">
                        Add habits from the 164-template library to track streaks and daily progress.
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveModule('discover-habits')}
                        className="mt-3 px-4 py-2 text-xs font-bold text-white bg-[#0E8A5E] hover:bg-[#0A6E4A] max-btn rounded-xl"
                      >
                        Browse Habit Library
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="h-32 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={weeklyHabitChartData}>
                            <XAxis dataKey="day" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                            <YAxis domain={[0, 100]} hide />
                            <Tooltip formatter={(v) => [`${v}%`, 'Completion']} />
                            <Bar dataKey="rate" fill="#2446F5" radius={[6, 6, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="space-y-2">
                        {dueTodayHabits.slice(0, 3).map((h) => {
                          const done = habitLogs.some((l) => l.habitId === h.id && l.dateKey === todayKey && l.completed);
                          return (
                            <button
                              key={h.id}
                              type="button"
                              onClick={() => toggleHabitCheckIn(h, todayKey)}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border-2 text-left text-xs font-semibold transition-colors ${
                                done
                                  ? 'bg-[#E7F8F0] dark:bg-[#12261D] border-[#0E8A5E] text-[#181615] dark:text-[#F7F2E8]'
                                  : 'bg-[#FAF5EA] dark:bg-[#141210] border-[#181615]/25 dark:border-[#49423A] text-[#181615] dark:text-[#F7F2E8] hover:border-[#181615]'
                              }`}
                            >
                              <span className={done ? 'line-through opacity-75' : ''}>
                                {h.name}
                              </span>
                              <span className={done ? 'text-[#0E8A5E] dark:text-[#5CD6A9] font-bold' : 'text-[#2446F5] dark:text-[#93A8FF] font-bold'}>
                                {done ? 'Completed' : 'Check in'}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>
              );
            }

            if (widget.type === 'ai-briefing') {
              return (
                <section key={widget.id} className={`${colSpanClass(widget.size)} rounded-2xl p-5 ${cardSurface}`}>
                  <div className="flex items-center justify-between mb-3 pb-2.5 border-b-2 border-[#181615]/10 dark:border-[#49423A]/60">
                    <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8] flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-[#FFF4D6] dark:bg-[#272011] border-2 border-[#181615] dark:border-[#49423A] flex items-center justify-center">
                        <Sparkles className="w-3.5 h-3.5 text-[#EA4C2B]" />
                      </span>
                      AI Daily Briefing
                    </h2>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={generatingBriefing}
                        onClick={() => handleGenerateQuickBriefing()}
                        className="text-xs font-bold text-[#EA4C2B] dark:text-[#FF957E] hover:underline disabled:opacity-50"
                      >
                        {generatingBriefing ? 'Analyzing...' : 'Refresh'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveModule('daily-briefing')}
                        className="text-xs font-semibold text-[#575049] dark:text-[#B8AFA3] hover:text-[#181615] dark:hover:text-[#F7F2E8]"
                      >
                        Full View
                      </button>
                    </div>
                  </div>
                  {briefingError && (
                    <div
                      className={`mb-3 rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[3]} p-3 space-y-2`}
                    >
                      <div className="flex items-start gap-2 text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{briefingError.message}</span>
                      </div>
                      {briefingError.retryable && (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={generatingBriefing}
                            onClick={() => handleGenerateQuickBriefing()}
                            className="max-btn inline-flex items-center gap-1 rounded-xl bg-[var(--neu-surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--lifeos-ink)]"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Retry
                          </button>
                          {normalizeAiModel(preferences.aiModel) !== 'gemini-3.5-flash-lite' && (
                            <button
                              type="button"
                              disabled={generatingBriefing}
                              onClick={async () => {
                                await updatePrefs({ aiModel: 'gemini-3.5-flash-lite' });
                                await handleGenerateQuickBriefing('gemini-3.5-flash-lite');
                              }}
                              className="max-btn inline-flex items-center gap-1 rounded-xl bg-[#2446F5] px-2.5 py-1 text-[11px] font-bold text-white"
                            >
                              Try Flash Lite
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  {latestBriefing ? (
                    <div className="space-y-2.5 text-xs">
                      <p className="text-[var(--lifeos-ink)] leading-relaxed font-medium">{latestBriefing.summary}</p>
                      {latestBriefing.topPriorities?.length > 0 && (
                        <div className={`p-3 rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[1]}`}>
                          <p className="font-bold text-[var(--lifeos-ink)] mb-1">Recommended Priorities</p>
                          <ul className="space-y-1 text-[#5C6678] dark:text-[#CBD5E1] list-disc pl-4">
                            {latestBriefing.topPriorities.slice(0, 3).map((p, i) => (
                              <li key={i}>{p}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="py-5 text-center">
                      <p className="text-xs text-[#575049] dark:text-[#B8AFA3]">
                        Generate a personalized briefing grounded in your tasks, habits, goals, and schedule.
                      </p>
                      <button
                        type="button"
                        disabled={generatingBriefing}
                        onClick={() => handleGenerateQuickBriefing()}
                        className="mt-3 px-4 py-2 text-xs font-bold text-white bg-[#EA4C2B] hover:bg-[#D43D1D] max-btn rounded-xl disabled:opacity-60"
                      >
                        {generatingBriefing ? 'Generating...' : 'Generate Today’s Briefing'}
                      </button>
                    </div>
                  )}
                </section>
              );
            }

            if (widget.type === 'goals-projects') {
              return (
                <section key={widget.id} className={`${colSpanClass(widget.size)} rounded-2xl p-5 ${cardSurface}`}>
                  <div className="flex items-center justify-between mb-3 pb-2.5 border-b-2 border-[#181615]/10 dark:border-[#49423A]/60">
                    <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">
                      Goals & Projects
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveModule('discover-goals')}
                      className="text-xs font-bold text-[#7C2AE8] dark:text-[#C59BFF] hover:underline"
                    >
                      Discover Goals
                    </button>
                  </div>
                  {activeGoals.length === 0 && activeProjects.length === 0 ? (
                    <div className="py-5 text-center">
                      <p className="text-xs text-[#575049] dark:text-[#B8AFA3]">
                        No active goals or projects yet.
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveModule('discover-goals')}
                        className="mt-3 px-4 py-2 text-xs font-bold text-white bg-[#7C2AE8] hover:bg-[#661DC7] max-btn rounded-xl"
                      >
                        Explore 65 Goal Templates
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {activeGoals.slice(0, 3).map((g, idx) => {
                        const pct = calculateGoalProgress(g);
                        return (
                          <div key={g.id} className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-[#181615] dark:text-[#F7F2E8] truncate">{g.title}</span>
                              <span className="font-mono font-bold tabular-nums text-[#181615] dark:text-[#F7F2E8]">{pct}%</span>
                            </div>
                            <div className="h-2.5 bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-full overflow-hidden">
                              <div
                                className="h-full"
                                style={{ width: `${pct}%`, backgroundColor: MAX_JEWEL_HEX[idx % MAX_JEWEL_HEX.length] }}
                              />
                            </div>
                          </div>
                        );
                      })}
                      {activeProjects.length > 0 && (
                        <p className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] pt-1">
                          {activeProjects.length} active project{activeProjects.length > 1 ? 's' : ''}
                        </p>
                      )}
                    </div>
                  )}
                </section>
              );
            }

            if (widget.type === 'focus-productivity') {
              return (
                <section key={widget.id} className={`${colSpanClass(widget.size)} rounded-2xl p-5 ${cardSurface}`}>
                  <div className="flex items-center justify-between mb-3 pb-2.5 border-b-2 border-[#181615]/10 dark:border-[#49423A]/60">
                    <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">
                      Focus & Time
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveModule('focus')}
                      className="text-xs font-bold text-[#2446F5] dark:text-[#93A8FF] hover:underline"
                    >
                      Open Timer
                    </button>
                  </div>
                  <div className={`p-3.5 rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[0]}`}>
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl font-display font-extrabold tabular-nums text-[var(--lifeos-ink)]">{todayFocusMinutes}</span>
                      <span className="text-xs font-bold text-[#2446F5] dark:text-[#93A8FF]">minutes focused today</span>
                    </div>
                    <p className="text-xs font-medium text-[#5C6678] dark:text-[#9AA6B8] mt-1.5">
                      Total completed sessions: <span className="font-mono font-bold tabular-nums text-[var(--lifeos-ink)]">{focusSessions.length}</span>
                    </p>
                  </div>
                </section>
              );
            }

            if (widget.type === 'today-schedule') {
              return (
                <section key={widget.id} className={`${colSpanClass(widget.size)} rounded-2xl p-5 ${cardSurface}`}>
                  <div className="flex items-center justify-between mb-3 pb-2.5 border-b-2 border-[#181615]/10 dark:border-[#49423A]/60">
                    <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">
                      Today's Schedule
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveModule('calendar')}
                      className="text-xs font-bold text-[#2446F5] dark:text-[#93A8FF] hover:underline"
                    >
                      Calendar
                    </button>
                  </div>
                  {todayEvents.length === 0 ? (
                    <p className="text-xs text-[#575049] dark:text-[#B8AFA3] py-4">
                      No events scheduled for today.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {todayEvents.slice(0, 4).map((ev) => (
                        <li key={ev.id} className="flex items-center gap-2.5 text-xs p-2 rounded-lg bg-[#FAF5EA] dark:bg-[#141210] border border-[#181615]/20 dark:border-[#49423A]">
                          <Clock className="w-3.5 h-3.5 text-[#2446F5] shrink-0" />
                          <span className="font-mono font-bold tabular-nums text-[#575049] dark:text-[#B8AFA3]">
                            {ev.allDay ? 'All day' : ev.startTime || '—'}
                          </span>
                          <span className="font-medium text-[#181615] dark:text-[#F7F2E8] truncate">{ev.title}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            }

            if (widget.type === 'finance-summary') {
              return (
                <section key={widget.id} className={`${colSpanClass(widget.size)} rounded-2xl p-5 ${cardSurface}`}>
                  <div className="flex items-center justify-between mb-3 pb-2.5 border-b-2 border-[#181615]/10 dark:border-[#49423A]/60">
                    <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">
                      Finance ({monthKey})
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveModule('finance')}
                      className="text-xs font-bold text-[#0E8A5E] dark:text-[#5CD6A9] hover:underline"
                    >
                      Manage
                    </button>
                  </div>
                  <div className="space-y-2.5 text-xs">
                    <div className="flex justify-between">
                      <span className="font-medium text-[#575049] dark:text-[#B8AFA3]">Income</span>
                      <span className="font-mono tabular-nums font-bold text-[#0E8A5E] dark:text-[#5CD6A9]">
                        {formatINR(financeSummary.totalIncome)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-medium text-[#575049] dark:text-[#B8AFA3]">Expenses</span>
                      <span className="font-mono tabular-nums font-bold text-[#EA4C2B] dark:text-[#FF957E]">
                        {formatINR(financeSummary.totalExpenses)}
                      </span>
                    </div>
                    <div className="flex justify-between pt-2 border-t-2 border-[#181615]/15 dark:border-[#49423A]">
                      <span className="text-[#181615] dark:text-[#F7F2E8] font-bold">Net Savings</span>
                      <span className="font-mono tabular-nums font-extrabold text-[#181615] dark:text-[#F7F2E8]">
                        {formatINR(financeSummary.netSavings)}
                      </span>
                    </div>
                  </div>
                </section>
              );
            }

            if (widget.type === 'recent-notes') {
              return (
                <section key={widget.id} className={`${colSpanClass(widget.size)} rounded-2xl p-5 ${cardSurface}`}>
                  <div className="flex items-center justify-between mb-3 pb-2.5 border-b-2 border-[#181615]/10 dark:border-[#49423A]/60">
                    <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">
                      Recent Notes
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveModule('notes')}
                      className="text-xs font-bold text-[#2446F5] dark:text-[#93A8FF] hover:underline"
                    >
                      All Notes
                    </button>
                  </div>
                  {recentNotes.length === 0 ? (
                    <p className="text-xs text-[#575049] dark:text-[#B8AFA3] py-4">
                      No notes created yet.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {recentNotes.map((n) => (
                        <li key={n.id} className="text-xs p-2 rounded-lg bg-[#FAF5EA] dark:bg-[#141210] border border-[#181615]/20 dark:border-[#49423A]">
                          <button
                            type="button"
                            onClick={() => setActiveModule('notes')}
                            className="text-left w-full hover:text-[#2446F5] dark:hover:text-[#93A8FF] truncate font-bold text-[#181615] dark:text-[#F7F2E8]"
                          >
                            {n.title}
                          </button>
                          <p className="text-[11px] font-medium text-[#575049] dark:text-[#B8AFA3] truncate">{n.folder}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            }

            return null;
          })}
      </div>
    </div>
  );
}
