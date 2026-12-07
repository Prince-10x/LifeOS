import type {
  Budget,
  FitnessWorkout,
  Goal,
  GoalTemplate,
  Habit,
  HabitLog,
  HabitTemplate,
  Project,
  Task,
  TaskRecurrence,
  Transaction,
} from '../types/lifeos';

export function toDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMonthKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(dateKey: string, deltaDays: number): string {
  const dt = parseDateKey(dateKey);
  dt.setDate(dt.getDate() + deltaDays);
  return toDateKey(dt);
}

export function formatINR(amount: number): string {
  const abs = Math.abs(amount);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return amount < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as Partial<T>;
}

/**
 * Determines whether a habit is scheduled on a specific YYYY-MM-DD date.
 * Unscheduled days are rest days and must NOT count as missed habits.
 */
export function isHabitDueOnDate(habit: Pick<Habit, 'frequency' | 'weekdays' | 'startDate' | 'status'>, dateKey: string): boolean {
  if (habit.status === 'archived') return false;
  if (habit.startDate && dateKey < habit.startDate) return false;
  const dayOfWeek = parseDateKey(dateKey).getDay(); // 0=Sun..6=Sat

  if (habit.frequency === 'daily') {
    return true;
  }
  if (habit.frequency === 'weekdays') {
    return dayOfWeek >= 1 && dayOfWeek <= 5;
  }
  if (habit.frequency === 'weekly' || habit.frequency === 'custom') {
    const allowed = habit.weekdays && habit.weekdays.length > 0 ? habit.weekdays : [1];
    return allowed.includes(dayOfWeek);
  }
  return true;
}

/**
 * Calculates current streak and best streak for a habit, respecting scheduled rest days.
 */
export function calculateHabitStreaks(
  habit: Pick<Habit, 'id' | 'frequency' | 'weekdays' | 'startDate' | 'status'>,
  logs: Pick<HabitLog, 'habitId' | 'dateKey' | 'completed'>[],
  referenceDateKey: string = toDateKey(),
  lookbackDays: number = 180
): { currentStreak: number; bestStreak: number } {
  const completedSet = new Set(
    logs.filter((l) => l.habitId === habit.id && l.completed).map((l) => l.dateKey)
  );

  // Determine earliest date to scan
  const earliestAllowed = addDays(referenceDateKey, -lookbackDays);
  const startBoundary =
    habit.startDate && habit.startDate > earliestAllowed ? habit.startDate : earliestAllowed;

  // Walk backwards for currentStreak
  let currentStreak = 0;
  let cursor = referenceDateKey;
  const todayDue = isHabitDueOnDate(habit, referenceDateKey);
  if (todayDue && !completedSet.has(referenceDateKey)) {
    // Today isn't completed yet — start streak check from yesterday so active streak stays intact mid-day
    cursor = addDays(referenceDateKey, -1);
  }

  while (cursor >= startBoundary) {
    if (isHabitDueOnDate(habit, cursor)) {
      if (completedSet.has(cursor)) {
        currentStreak += 1;
      } else {
        break;
      }
    }
    cursor = addDays(cursor, -1);
  }

  // Walk forwards from startBoundary to referenceDateKey for bestStreak
  let bestStreak = 0;
  let running = 0;
  let forwardCursor = startBoundary;
  while (forwardCursor <= referenceDateKey) {
    if (isHabitDueOnDate(habit, forwardCursor)) {
      if (completedSet.has(forwardCursor)) {
        running += 1;
        if (running > bestStreak) bestStreak = running;
      } else {
        running = 0;
      }
    }
    forwardCursor = addDays(forwardCursor, 1);
  }

  return { currentStreak, bestStreak: Math.max(bestStreak, currentStreak) };
}

/**
 * Calculates completion percentage over scheduled days only (ignoring rest days).
 */
export function calculateHabitCompletionRate(
  habit: Pick<Habit, 'id' | 'frequency' | 'weekdays' | 'startDate' | 'status'>,
  logs: Pick<HabitLog, 'habitId' | 'dateKey' | 'completed'>[],
  daysWindow: number = 7,
  referenceDateKey: string = toDateKey()
): number {
  const completedSet = new Set(
    logs.filter((l) => l.habitId === habit.id && l.completed).map((l) => l.dateKey)
  );
  let scheduled = 0;
  let done = 0;
  for (let i = 0; i < daysWindow; i++) {
    const d = addDays(referenceDateKey, -i);
    if (isHabitDueOnDate(habit, d)) {
      scheduled += 1;
      if (completedSet.has(d)) done += 1;
    }
  }
  if (scheduled === 0) return 0;
  return Math.round((done / scheduled) * 100);
}

/**
 * Advances a recurring task's due date without duplicating tasks.
 */
export function computeNextRecurrenceDueDate(dueDateKey: string | undefined, recurrence: TaskRecurrence): string | undefined {
  const base = dueDateKey || toDateKey();
  if (recurrence === 'none') return dueDateKey;
  if (recurrence === 'daily') return addDays(base, 1);
  if (recurrence === 'weekly') return addDays(base, 7);
  if (recurrence === 'weekdays') {
    let next = addDays(base, 1);
    while (true) {
      const dow = parseDateKey(next).getDay();
      if (dow >= 1 && dow <= 5) return next;
      next = addDays(next, 1);
    }
  }
  if (recurrence === 'monthly') {
    const dt = parseDateKey(base);
    const originalDay = dt.getDate();
    dt.setMonth(dt.getMonth() + 1, 1);
    const daysInNextMonth = new Date(dt.getFullYear(), dt.getMonth() + 1, 0).getDate();
    dt.setDate(Math.min(originalDay, daysInNextMonth));
    return toDateKey(dt);
  }
  return dueDateKey;
}

export function isTaskOverdue(task: Pick<Task, 'status' | 'archived' | 'dueDate'>, todayKey: string = toDateKey()): boolean {
  if (task.archived || task.status === 'Completed' || task.status === 'Cancelled') return false;
  if (!task.dueDate) return false;
  return task.dueDate < todayKey;
}

export type TaskViewFilter = 'all' | 'myday' | 'today' | 'upcoming' | 'overdue' | 'completed' | 'archived';

export function filterTasks(
  tasks: Task[],
  view: TaskViewFilter,
  searchQuery: string = '',
  todayKey: string = toDateKey()
): Task[] {
  const q = searchQuery.trim().toLowerCase();
  return tasks.filter((t) => {
    if (q) {
      const hay = `${t.title} ${t.description ?? ''} ${t.category ?? ''} ${(t.tags ?? []).join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    switch (view) {
      case 'archived':
        return t.archived;
      case 'completed':
        return !t.archived && t.status === 'Completed';
      case 'myday':
        return !t.archived && t.status !== 'Completed' && t.status !== 'Cancelled' && (t.isMyDay || t.dueDate === todayKey);
      case 'today':
        return !t.archived && t.status !== 'Cancelled' && t.dueDate === todayKey;
      case 'upcoming':
        return !t.archived && t.status !== 'Completed' && t.status !== 'Cancelled' && Boolean(t.dueDate && t.dueDate > todayKey);
      case 'overdue':
        return isTaskOverdue(t, todayKey);
      case 'all':
      default:
        return !t.archived;
    }
  });
}

export function calculateGoalProgress(goal: Pick<Goal, 'milestones' | 'progress' | 'status'>, linkedTasks: Pick<Task, 'status'>[] = []): number {
  if (goal.status === 'completed') return 100;
  const milestones = goal.milestones ?? [];
  if (milestones.length > 0) {
    const done = milestones.filter((m) => m.completed).length;
    return Math.round((done / milestones.length) * 100);
  }
  if (linkedTasks.length > 0) {
    const done = linkedTasks.filter((t) => t.status === 'Completed').length;
    return Math.round((done / linkedTasks.length) * 100);
  }
  return Math.max(0, Math.min(100, Math.round(goal.progress || 0)));
}

export function calculateProjectProgress(project: Pick<Project, 'milestones' | 'status'>, projectTasks: Pick<Task, 'status' | 'archived'>[]): number {
  if (project.status === 'Completed') return 100;
  const activeTasks = projectTasks.filter((t) => !t.archived && t.status !== 'Cancelled');
  const milestones = project.milestones ?? [];
  const totalUnits = activeTasks.length + milestones.length;
  if (totalUnits === 0) return 0;
  const doneUnits =
    activeTasks.filter((t) => t.status === 'Completed').length +
    milestones.filter((m) => m.completed).length;
  return Math.round((doneUnits / totalUnits) * 100);
}

export interface BudgetStatus {
  budget: Budget;
  spent: number;
  remaining: number;
  percentUsed: number;
  alertState: 'normal' | 'warning' | 'exceeded';
}

export function calculateFinanceSummary(
  transactions: Transaction[],
  budgets: Budget[],
  monthKey: string = getMonthKey()
) {
  const monthTx = transactions.filter((tx) => tx.date.startsWith(monthKey));
  const totalIncome = monthTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const totalExpenses = monthTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const netSavings = totalIncome - totalExpenses;

  const categoryTotals: Record<string, number> = {};
  for (const tx of monthTx) {
    if (tx.type === 'expense') {
      categoryTotals[tx.category] = (categoryTotals[tx.category] ?? 0) + tx.amount;
    }
  }

  const budgetStatuses: BudgetStatus[] = budgets
    .filter((b) => b.monthKey === monthKey)
    .map((b) => {
      const spent = categoryTotals[b.category] ?? 0;
      const percentUsed = b.monthlyLimit > 0 ? Math.round((spent / b.monthlyLimit) * 100) : 0;
      const alertState: BudgetStatus['alertState'] =
        percentUsed >= 100 ? 'exceeded' : percentUsed >= b.alertThresholdPct ? 'warning' : 'normal';
      return {
        budget: b,
        spent,
        remaining: b.monthlyLimit - spent,
        percentUsed,
        alertState,
      };
    });

  return {
    monthKey,
    totalIncome,
    totalExpenses,
    netSavings,
    categoryTotals,
    budgetStatuses,
  };
}

export function computeFitnessPRs(workouts: FitnessWorkout[], referenceDateKey: string = toDateKey()) {
  const weekStart = addDays(referenceDateKey, -6);
  const weeklyWorkouts = workouts.filter((w) => w.date >= weekStart && w.date <= referenceDateKey);
  const weeklyMinutes = weeklyWorkouts.reduce((s, w) => s + w.durationMinutes, 0);
  const weeklyDistanceKm = weeklyWorkouts.reduce((s, w) => s + (w.distanceKm ?? 0), 0);

  let longestRunKm = 0;
  let longestDurationMin = 0;
  let maxWeightKg = 0;
  let bestPaceMinPerKm: number | null = null;

  for (const w of workouts) {
    if (w.durationMinutes > longestDurationMin) longestDurationMin = w.durationMinutes;
    if ((w.weightKg ?? 0) > maxWeightKg) maxWeightKg = w.weightKg ?? 0;
    if (w.activityType === 'running' && (w.distanceKm ?? 0) > 0) {
      if ((w.distanceKm ?? 0) > longestRunKm) longestRunKm = w.distanceKm ?? 0;
      if (w.durationMinutes > 0) {
        const pace = w.durationMinutes / (w.distanceKm ?? 1);
        if (bestPaceMinPerKm === null || pace < bestPaceMinPerKm) {
          bestPaceMinPerKm = pace;
        }
      }
    }
  }

  return {
    totalWorkouts: workouts.length,
    weeklyMinutes,
    weeklyDistanceKm: Number(weeklyDistanceKm.toFixed(2)),
    longestRunKm: Number(longestRunKm.toFixed(2)),
    longestDurationMin,
    maxWeightKg,
    bestPaceMinPerKm: bestPaceMinPerKm !== null ? Number(bestPaceMinPerKm.toFixed(2)) : null,
  };
}

export interface HabitDiscoveryFilters {
  search?: string;
  category?: string;
  difficulty?: string;
  frequency?: string;
  trackingType?: string;
  maxMinutes?: number | null;
  collection?: string;
  favouriteIds?: Set<string>;
  recentIds?: string[];
}

export function filterHabitTemplates(templates: HabitTemplate[], filters: HabitDiscoveryFilters): HabitTemplate[] {
  const q = (filters.search ?? '').trim().toLowerCase();
  return templates.filter((t) => {
    if (q) {
      const hay = `${t.name} ${t.description} ${t.category} ${t.benefits.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filters.category && filters.category !== 'All' && t.category !== filters.category) return false;
    if (filters.difficulty && filters.difficulty !== 'All' && t.difficulty !== filters.difficulty) return false;
    if (filters.frequency && filters.frequency !== 'All' && t.recommendedFrequency !== filters.frequency) return false;
    if (filters.trackingType && filters.trackingType !== 'All' && t.trackingType !== filters.trackingType) return false;
    if (filters.maxMinutes && t.suggestedDuration > filters.maxMinutes) return false;
    if (filters.collection && filters.collection !== 'All') {
      if (filters.collection === 'Favourites') {
        if (!filters.favouriteIds?.has(t.id)) return false;
      } else if (filters.collection === 'Recently Viewed') {
        if (!filters.recentIds?.includes(t.id)) return false;
      } else if (!t.collections.includes(filters.collection)) {
        return false;
      }
    }
    return true;
  });
}

export interface GoalDiscoveryFilters {
  search?: string;
  category?: string;
  difficulty?: string;
  timeframe?: string;
}

export function filterGoalTemplates(templates: GoalTemplate[], filters: GoalDiscoveryFilters): GoalTemplate[] {
  const q = (filters.search ?? '').trim().toLowerCase();
  return templates.filter((g) => {
    if (q) {
      const hay = `${g.title} ${g.description} ${g.category} ${g.measurableOutcome}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filters.category && filters.category !== 'All' && g.category !== filters.category) return false;
    if (filters.difficulty && filters.difficulty !== 'All' && g.difficulty !== filters.difficulty) return false;
    if (filters.timeframe && filters.timeframe !== 'All' && g.timeframe !== filters.timeframe) return false;
    return true;
  });
}
