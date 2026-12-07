import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  calculateFinanceSummary,
  calculateGoalProgress,
  calculateHabitCompletionRate,
  calculateHabitStreaks,
  calculateProjectProgress,
  computeFitnessPRs,
  computeNextRecurrenceDueDate,
  filterGoalTemplates,
  filterHabitTemplates,
  filterTasks,
  formatINR,
  isHabitDueOnDate,
  isTaskOverdue,
} from './lifeosLogic';
import type { Budget, FitnessWorkout, Habit, HabitLog, Task, Transaction } from '../types/lifeos';

test('formatINR formats Indian Rupee currency accurately', () => {
  assert.equal(formatINR(125000), '₹1,25,000');
  assert.equal(formatINR(-450.5), '-₹450.50');
});

test('habit scheduling respects rest days and streaks do not break on unscheduled rest days', () => {
  // Custom habit scheduled Mon(1), Wed(3), Fri(5) starting 2026-11-30 (Monday)
  const habit: Pick<Habit, 'id' | 'frequency' | 'weekdays' | 'startDate' | 'status'> = {
    id: 'h_run',
    frequency: 'custom',
    weekdays: [1, 3, 5],
    startDate: '2026-11-30',
    status: 'active',
  };

  assert.equal(isHabitDueOnDate(habit, '2026-11-30'), true); // Monday
  assert.equal(isHabitDueOnDate(habit, '2026-12-01'), false); // Tuesday rest day
  assert.equal(isHabitDueOnDate(habit, '2026-12-02'), true); // Wednesday

  const logs: Pick<HabitLog, 'habitId' | 'dateKey' | 'completed'>[] = [
    { habitId: 'h_run', dateKey: '2026-11-30', completed: true },
    { habitId: 'h_run', dateKey: '2026-12-02', completed: true },
    { habitId: 'h_run', dateKey: '2026-12-04', completed: true },
  ];

  // Check on Sunday 2026-12-06 (rest day): streak must still be 3!
  const streaksOnSun = calculateHabitStreaks(habit, logs, '2026-12-06');
  assert.equal(streaksOnSun.currentStreak, 3);
  assert.equal(streaksOnSun.bestStreak, 3);

  // Completion rate over 7 days (2026-11-30 to 2026-12-06 has 3 scheduled days, 3 done = 100%)
  const rate = calculateHabitCompletionRate(habit, logs, 7, '2026-12-06');
  assert.equal(rate, 100);
});

test('task recurrence advances dates cleanly including weekday skip and month boundaries', () => {
  assert.equal(computeNextRecurrenceDueDate('2026-12-04', 'daily'), '2026-12-05');
  assert.equal(computeNextRecurrenceDueDate('2026-12-04', 'weekdays'), '2026-12-07'); // Friday -> Monday
  assert.equal(computeNextRecurrenceDueDate('2026-12-04', 'weekly'), '2026-12-11');
  assert.equal(computeNextRecurrenceDueDate('2026-01-31', 'monthly'), '2026-02-28');
});

test('task overdue and filter views work accurately', () => {
  const tasks: Task[] = [
    {
      id: 't1',
      ownerId: 'u1',
      title: 'Overdue report',
      priority: 'High',
      status: 'In Progress',
      dueDate: '2026-12-04',
      recurrence: 'none',
      archived: false,
    },
    {
      id: 't2',
      ownerId: 'u1',
      title: 'Today task',
      priority: 'Medium',
      status: 'Not Started',
      dueDate: '2026-12-06',
      recurrence: 'none',
      archived: false,
      isMyDay: true,
    },
    {
      id: 't3',
      ownerId: 'u1',
      title: 'Completed task',
      priority: 'Low',
      status: 'Completed',
      dueDate: '2026-12-01',
      recurrence: 'none',
      archived: false,
    },
  ];

  assert.equal(isTaskOverdue(tasks[0], '2026-12-06'), true);
  assert.equal(isTaskOverdue(tasks[2], '2026-12-06'), false);
  assert.equal(filterTasks(tasks, 'overdue', '', '2026-12-06').length, 1);
  assert.equal(filterTasks(tasks, 'myday', '', '2026-12-06').map((t) => t.id).join(','), 't2');
});

test('goal and project progress compute accurately from milestones and tasks', () => {
  const progressGoal = calculateGoalProgress({
    status: 'active',
    progress: 0,
    milestones: [
      { id: 'm1', title: 'Step 1', completed: true },
      { id: 'm2', title: 'Step 2', completed: true },
      { id: 'm3', title: 'Step 3', completed: false },
      { id: 'm4', title: 'Step 4', completed: false },
    ],
  });
  assert.equal(progressGoal, 50);

  const progressProj = calculateProjectProgress(
    { status: 'Active', milestones: [{ id: 'pm1', title: 'Launch', completed: true }] },
    [
      { status: 'Completed', archived: false },
      { status: 'In Progress', archived: false },
    ]
  );
  assert.equal(progressProj, 67);
});

test('finance summary calculates INR totals and triggers warning/exceeded budget alerts', () => {
  const txs: Transaction[] = [
    {
      id: 'tx1',
      ownerId: 'u1',
      type: 'income',
      amount: 80000,
      currency: 'INR',
      category: 'Salary',
      description: 'Monthly salary',
      date: '2026-12-01',
      recurring: true,
    },
    {
      id: 'tx2',
      ownerId: 'u1',
      type: 'expense',
      amount: 4500,
      currency: 'INR',
      category: 'Food',
      description: 'Groceries',
      date: '2026-12-03',
      recurring: false,
    },
    {
      id: 'tx3',
      ownerId: 'u1',
      type: 'expense',
      amount: 2500,
      currency: 'INR',
      category: 'Transport',
      description: 'Metro & Fuel',
      date: '2026-12-05',
      recurring: false,
    },
  ];
  const budgets: Budget[] = [
    { id: 'b1', ownerId: 'u1', category: 'Food', monthlyLimit: 5000, monthKey: '2026-12', currency: 'INR', alertThresholdPct: 80 },
    { id: 'b2', ownerId: 'u1', category: 'Transport', monthlyLimit: 2000, monthKey: '2026-12', currency: 'INR', alertThresholdPct: 80 },
  ];

  const summary = calculateFinanceSummary(txs, budgets, '2026-12');
  assert.equal(summary.totalIncome, 80000);
  assert.equal(summary.totalExpenses, 7000);
  assert.equal(summary.netSavings, 73000);
  assert.equal(summary.budgetStatuses.find((b) => b.budget.category === 'Food')?.alertState, 'warning');
  assert.equal(summary.budgetStatuses.find((b) => b.budget.category === 'Transport')?.alertState, 'exceeded');
});

test('fitness PRs compute real records from logged workouts', () => {
  const workouts: FitnessWorkout[] = [
    { id: 'w1', ownerId: 'u1', activityType: 'running', title: '5K Tempo', date: '2026-12-05', durationMinutes: 25, distanceKm: 5 },
    { id: 'w2', ownerId: 'u1', activityType: 'strength', title: 'Squats', date: '2026-12-06', durationMinutes: 45, weightKg: 80, sets: 4, reps: 8 },
  ];
  const prs = computeFitnessPRs(workouts, '2026-12-06');
  assert.equal(prs.longestRunKm, 5);
  assert.equal(prs.bestPaceMinPerKm, 5);
  assert.equal(prs.maxWeightKg, 80);
  assert.equal(prs.weeklyMinutes, 70);
});

test('addDays handles month/year rollovers and discovery filters work cleanly', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  const habits = filterHabitTemplates(
    [
      {
        id: 'ht1',
        name: 'Morning Run',
        description: 'Run outdoors',
        category: 'Running and Endurance',
        icon: 'footprints',
        color: '#2563eb',
        difficulty: 'Beginner',
        recommendedFrequency: 'custom',
        suggestedDuration: 25,
        targetValue: 3,
        measurementUnit: 'km',
        trackingType: 'numerical',
        estimatedTimeRequired: '25 min',
        benefits: ['Stamina'],
        beginnerInstructions: 'Jog easy',
        suggestedProgression: 'Add 0.5km weekly',
        recommendedReminders: '06:30',
        collections: ['Fitness Collection', 'Recommended'],
        relatedGoalCategory: 'Running',
      },
    ],
    { search: 'run', difficulty: 'Beginner', collection: 'Fitness Collection' }
  );
  assert.equal(habits.length, 1);

  const goals = filterGoalTemplates(
    [
      {
        id: 'gt1',
        title: 'Complete a 5K Run',
        description: 'Run 5km non-stop',
        category: 'Running',
        duration: '8 weeks',
        timeframe: 'short',
        difficulty: 'Beginner',
        measurableOutcome: '5 km run',
        suggestedMilestones: ['Run 2km'],
        recommendedHabitNames: ['Easy Running'],
        recommendedTasks: ['Buy running shoes'],
        completionCriteria: 'Finish 5km',
      },
    ],
    { category: 'Running', timeframe: 'short' }
  );
  assert.equal(goals.length, 1);
});
