import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLifeOS } from '../context/LifeOSContext';
import {
  addDays,
  calculateFinanceSummary,
  calculateHabitCompletionRate,
  computeFitnessPRs,
  formatINR,
  getMonthKey,
  isHabitDueOnDate,
  toDateKey,
} from '../utils/lifeosLogic';
import { getMaxCardSurface, MAX_JEWEL_HEX, MAX_JEWEL_WASHES } from '../utils/themeStyles';

export function AnalyticsView() {
  const {
    preferences,
    habits,
    habitLogs,
    tasks,
    goals,
    focusSessions,
    workouts,
    learningSubjects,
    transactions,
    budgets,
  } = useLifeOS();

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const todayKey = toDateKey();
  const activeHabits = useMemo(() => habits.filter((h) => h.status === 'active'), [habits]);

  const habitTrendData = useMemo(() => {
    const out: { day: string; rate: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const dk = addDays(todayKey, -i);
      const due = activeHabits.filter((h) => isHabitDueOnDate(h, dk));
      const done = due.filter((h) =>
        habitLogs.some((l) => l.habitId === h.id && l.dateKey === dk && l.completed)
      ).length;
      out.push({ day: dk.slice(5), rate: due.length > 0 ? Math.round((done / due.length) * 100) : 0 });
    }
    return out;
  }, [activeHabits, habitLogs, todayKey]);

  const focusAndFitnessData = useMemo(() => {
    const out: { day: string; focusMin: number; workoutMin: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const dk = addDays(todayKey, -i);
      out.push({
        day: dk.slice(5),
        focusMin: focusSessions.filter((f) => f.dateKey === dk).reduce((s, f) => s + f.actualMinutes, 0),
        workoutMin: workouts.filter((w) => w.date === dk).reduce((s, w) => s + w.durationMinutes, 0),
      });
    }
    return out;
  }, [focusSessions, workouts, todayKey]);

  const avgHabit7d = useMemo(() => {
    if (activeHabits.length === 0) return 0;
    const sum = activeHabits.reduce((s, h) => s + calculateHabitCompletionRate(h, habitLogs, 7, todayKey), 0);
    return Math.round(sum / activeHabits.length);
  }, [activeHabits, habitLogs, todayKey]);

  const activeTasks = tasks.filter((t) => !t.archived);
  const completedTasks = activeTasks.filter((t) => t.status === 'Completed').length;
  const taskCompletionPct = activeTasks.length > 0 ? Math.round((completedTasks / activeTasks.length) * 100) : 0;

  const prs = useMemo(() => computeFitnessPRs(workouts, todayKey), [workouts, todayKey]);
  const finance = useMemo(() => calculateFinanceSummary(transactions, budgets, getMonthKey()), [transactions, budgets]);
  const totalStudyHours = Number(
    (learningSubjects.reduce((s, sub) => s + (sub.loggedMinutes || 0), 0) / 60).toFixed(1)
  );

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#181615] dark:text-[#FBF8F1]">
          Cross-Module Analytics
        </h1>
        <p className="text-sm text-[#575049] dark:text-[#C5BEB2] mt-1">
          Real metrics derived strictly from your tracked LifeOS habits, tasks, focus, fitness, learning, and finances.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className={`${cardSurface} ${MAX_JEWEL_WASHES[0]} rounded-2xl p-4`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#2446F5] dark:text-[#93C5FD]">
            7-Day Habit Rate
          </div>
          <div className="font-display text-2xl font-extrabold text-[#181615] dark:text-[#FBF8F1] mt-1 tabular-nums">
            {avgHabit7d}%
          </div>
          <div className="text-xs font-medium text-[#575049] dark:text-[#C5BEB2] mt-1">
            {activeHabits.length} active habits
          </div>
        </div>
        <div className={`${cardSurface} ${MAX_JEWEL_WASHES[1]} rounded-2xl p-4`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#9A6500] dark:text-[#FBBF24]">
            Task Completion
          </div>
          <div className="font-display text-2xl font-extrabold text-[#181615] dark:text-[#FBF8F1] mt-1 tabular-nums">
            {taskCompletionPct}%
          </div>
          <div className="text-xs font-medium text-[#575049] dark:text-[#C5BEB2] mt-1 tabular-nums">
            {completedTasks} / {activeTasks.length} tasks
          </div>
        </div>
        <div className={`${cardSurface} ${MAX_JEWEL_WASHES[2]} rounded-2xl p-4`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#0E8A5E] dark:text-[#34D399]">
            Weekly Fitness
          </div>
          <div className="font-display text-2xl font-extrabold text-[#181615] dark:text-[#FBF8F1] mt-1 tabular-nums">
            {prs.weeklyMinutes}m
          </div>
          <div className="text-xs font-medium text-[#575049] dark:text-[#C5BEB2] mt-1 tabular-nums">
            {prs.totalWorkouts} workouts
          </div>
        </div>
        <div className={`${cardSurface} ${MAX_JEWEL_WASHES[4]} rounded-2xl p-4`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#7C2AE8] dark:text-[#C084FC]">
            Study Logged
          </div>
          <div className="font-display text-2xl font-extrabold text-[#181615] dark:text-[#FBF8F1] mt-1 tabular-nums">
            {totalStudyHours}h
          </div>
          <div className="text-xs font-medium text-[#575049] dark:text-[#C5BEB2] mt-1 tabular-nums">
            {goals.length} goals tracked
          </div>
        </div>
        <div className={`${cardSurface} ${MAX_JEWEL_WASHES[3]} rounded-2xl p-4 col-span-2 lg:col-span-1`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#EA4C2B] dark:text-[#FB923C]">
            Monthly Net
          </div>
          <div className="font-display text-2xl font-extrabold text-[#181615] dark:text-[#FBF8F1] mt-1 tabular-nums">
            {formatINR(finance.netSavings)}
          </div>
          <div className="text-xs font-medium text-[#575049] dark:text-[#C5BEB2] mt-1 tabular-nums">
            Spent {formatINR(finance.totalExpenses)}
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className={`${cardSurface} rounded-2xl p-5`}>
          <h2 className="font-display text-base font-extrabold text-[#181615] dark:text-[#FBF8F1] mb-3">
            14-Day Habit Completion Trend (%)
          </h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={habitTrendData}>
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} width={35} />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="rate"
                  stroke={preferences.accentColor || MAX_JEWEL_HEX[0]}
                  strokeWidth={3}
                  dot={{ r: 3, strokeWidth: 2 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={`${cardSurface} rounded-2xl p-5`}>
          <h2 className="font-display text-base font-extrabold text-[#181615] dark:text-[#FBF8F1] mb-3">
            7-Day Focus vs Fitness Minutes
          </h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={focusAndFitnessData}>
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} width={35} />
                <Tooltip />
                <Bar dataKey="focusMin" name="Focus (min)" fill={MAX_JEWEL_HEX[0]} radius={[4, 4, 0, 0]} />
                <Bar dataKey="workoutMin" name="Workout (min)" fill={MAX_JEWEL_HEX[3]} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
