import React, { useMemo, useState } from 'react';
import { Archive, Check, Pause, Play, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { HABIT_CATEGORIES, HABIT_TEMPLATES } from '../data/habitTemplates';
import { useLifeOS } from '../context/LifeOSContext';
import { fetchAiHabitRecommendations, AiServiceError, normalizeAiModel, type AiHabitRecommendation } from '../services/aiService';
import { createRecord, deleteRecord, makeId, updateRecord } from '../services/lifeosService';
import type { DifficultyLevel, Habit, HabitFrequency, HabitTrackingType } from '../types/lifeos';
import {
  addDays,
  calculateHabitCompletionRate,
  calculateHabitStreaks,
  isHabitDueOnDate,
  toDateKey,
} from '../utils/lifeosLogic';
import { getMaxCardSurface, MAX_JEWEL_WASHES } from '../utils/themeStyles';

export function HabitsView() {
  const {
    user,
    habits,
    habitLogs,
    goals,
    preferences,
    toggleHabitCheckIn,
    setActiveModule,
    notify,
  } = useLifeOS();

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const [selectedDate, setSelectedDate] = useState(toDateKey());
  const [statusFilter, setStatusFilter] = useState<'active' | 'paused' | 'archived'>('active');
  const [showCreate, setShowCreate] = useState(false);
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null);

  // Create / edit form
  const [name, setName] = useState('');
  const [category, setCategory] = useState(HABIT_CATEGORIES[0]);
  const [frequency, setFrequency] = useState<HabitFrequency>('daily');
  const [weekdays, setWeekdays] = useState<number[]>([1, 3, 5]);
  const [trackingType, setTrackingType] = useState<HabitTrackingType>('boolean');
  const [targetValue, setTargetValue] = useState(1);
  const [unit, setUnit] = useState('completed');
  const [durationMinutes, setDurationMinutes] = useState(15);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('Beginner');
  const [notes, setNotes] = useState('');

  // AI Recommendations
  const [recs, setRecs] = useState<AiHabitRecommendation[]>([]);
  const [loadingRecs, setLoadingRecs] = useState(false);
  const [recsError, setRecsError] = useState<{ message: string; retryable: boolean } | null>(null);

  const visibleHabits = useMemo(
    () => habits.filter((h) => h.status === statusFilter),
    [habits, statusFilter]
  );

  // 28-day heatmap dates
  const heatmapDays = useMemo(() => {
    const days: string[] = [];
    for (let i = 27; i >= 0; i--) {
      days.push(addDays(toDateKey(), -i));
    }
    return days;
  }, []);

  const monthlyChartData = useMemo(() => {
    const active = habits.filter((h) => h.status === 'active');
    return heatmapDays.slice(-14).map((d) => {
      const due = active.filter((h) => isHabitDueOnDate(h, d));
      const done = due.filter((h) =>
        habitLogs.some((l) => l.habitId === h.id && l.dateKey === d && l.completed)
      ).length;
      return { day: d.slice(5), pct: due.length > 0 ? Math.round((done / due.length) * 100) : 0 };
    });
  }, [habits, habitLogs, heatmapDays]);

  function openForm(h?: Habit) {
    if (h) {
      setEditingHabit(h);
      setName(h.name);
      setCategory(h.category);
      setFrequency(h.frequency);
      setWeekdays(h.weekdays ?? [1, 3, 5]);
      setTrackingType(h.trackingType);
      setTargetValue(h.targetValue);
      setUnit(h.measurementUnit || 'completed');
      setDurationMinutes(h.durationMinutes || 15);
      setDifficulty(h.difficulty || 'Beginner');
      setNotes(h.notes || '');
    } else {
      setEditingHabit(null);
      setName('');
      setCategory(HABIT_CATEGORIES[0]);
      setFrequency('daily');
      setWeekdays([1, 3, 5]);
      setTrackingType('boolean');
      setTargetValue(1);
      setUnit('completed');
      setDurationMinutes(15);
      setDifficulty('Beginner');
      setNotes('');
    }
    setShowCreate(true);
  }

  async function handleSaveHabit(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !name.trim()) return;
    const payload = {
      name: name.trim(),
      category,
      frequency,
      weekdays: frequency === 'custom' || frequency === 'weekly' ? weekdays : [],
      trackingType,
      targetValue: Math.max(1, Number(targetValue) || 1),
      measurementUnit: unit.trim() || 'completed',
      durationMinutes: Math.max(1, Number(durationMinutes) || 15),
      difficulty,
      notes: notes.trim(),
      status: editingHabit ? editingHabit.status : ('active' as const),
      startDate: editingHabit?.startDate || toDateKey(),
      color: preferences.accentColor || '#2563eb',
    };
    if (editingHabit) {
      await updateRecord(user.uid, 'habits', editingHabit.id, payload);
      notify('Habit updated.');
    } else {
      await createRecord(user.uid, 'habits', makeId('hab'), payload);
      notify('Custom habit created.');
    }
    setShowCreate(false);
  }

  async function handleGetAiRecommendations() {
    setLoadingRecs(true);
    setRecsError(null);
    try {
      const existingNames = new Set(habits.map((h) => h.name.toLowerCase()));
      const candidates = HABIT_TEMPLATES.filter((t) => !existingNames.has(t.name.toLowerCase()))
        .slice(0, 60)
        .map((t) => ({
          id: t.id,
          name: t.name,
          category: t.category,
          difficulty: t.difficulty,
          suggestedDuration: t.suggestedDuration,
        }));
      const res = await fetchAiHabitRecommendations({
        goals: goals.filter((g) => g.status === 'active').map((g) => ({ title: g.title, category: g.category })),
        existingHabits: habits.map((h) => ({ name: h.name, category: h.category, durationMinutes: h.durationMinutes })),
        availableMinutesPerDay: 45,
        preferredDifficulty: 'Beginner',
        candidateTemplates: candidates,
        model: normalizeAiModel(preferences.aiModel),
      });
      setRecs(res.recommendations || []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to fetch recommendations.';
      const retryable = err instanceof AiServiceError ? err.retryable : true;
      setRecsError({ message: msg, retryable });
      notify(msg, 'error');
    } finally {
      setLoadingRecs(false);
    }
  }

  async function acceptRecommendation(rec: AiHabitRecommendation) {
    if (!user) return;
    const tpl = HABIT_TEMPLATES.find((t) => t.id === rec.templateId || t.name === rec.name);
    await createRecord(user.uid, 'habits', makeId('hab'), {
      templateId: tpl?.id,
      name: tpl?.name || rec.name,
      description: tpl?.description || rec.reason,
      category: tpl?.category || rec.category,
      frequency: tpl?.recommendedFrequency || 'daily',
      weekdays: tpl?.recommendedWeekdays || [],
      trackingType: tpl?.trackingType || 'boolean',
      targetValue: tpl?.targetValue || 1,
      measurementUnit: tpl?.measurementUnit || 'completed',
      durationMinutes: tpl?.suggestedDuration || 15,
      difficulty: tpl?.difficulty || 'Beginner',
      status: 'active',
      startDate: toDateKey(),
      color: tpl?.color || preferences.accentColor || '#2563eb',
    });
    setRecs((prev) => prev.filter((r) => r.name !== rec.name));
    notify(`Added recommended habit "${rec.name}".`);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#181615] dark:text-[#F7F2E8]">Habits</h1>
          <p className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] mt-0.5">
            Track daily consistency, numerical targets, streaks (rest days respected), and historical logs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleGetAiRecommendations}
            disabled={loadingRecs}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-[#FFF4D6] dark:bg-[#272011] text-[#181615] dark:text-[#F7F2E8] max-btn rounded-xl"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#EA4C2B]" />
            {loadingRecs ? 'Analyzing...' : 'AI Recommend Habits'}
          </button>
          <button
            type="button"
            onClick={() => setActiveModule('discover-habits')}
            className="px-3.5 py-2 text-xs font-bold bg-[#FFFDF8] dark:bg-[#1C1917] text-[#181615] dark:text-[#F7F2E8] max-btn rounded-xl"
          >
            Discover Library ({HABIT_TEMPLATES.length})
          </button>
          <button
            type="button"
            onClick={() => openForm()}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#0E8A5E] hover:bg-[#0A6E4A] max-btn rounded-xl"
          >
            <Plus className="w-3.5 h-3.5" />
            Custom Habit
          </button>
        </div>
      </div>

      {/* AI Recommendations Error */}
      {recsError && (
        <div className={`rounded-xl border-2 border-[#181615] dark:border-[#49423A] ${MAX_JEWEL_WASHES[3]} p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]`}>
          <span>{recsError.message}</span>
          <div className="flex items-center gap-2">
            {recsError.retryable && (
              <button
                type="button"
                disabled={loadingRecs}
                onClick={handleGetAiRecommendations}
                className="max-btn rounded-lg bg-[#FFFDF8] dark:bg-[#1C1917] px-3 py-1 text-xs font-bold text-[#181615] dark:text-[#FBF8F1]"
              >
                Retry
              </button>
            )}
            <button
              type="button"
              onClick={() => setRecsError(null)}
              className="text-xs font-bold underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* AI Recommendations Panel */}
      {recs.length > 0 && (
        <section className="max-card bg-[#EEF2FF] dark:bg-[#1A2038] rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#2446F5] dark:text-[#93A8FF]" />
              AI Personalized Habit Recommendations
            </h2>
            <button type="button" onClick={() => setRecs([])} className="text-xs font-bold text-[#575049] dark:text-[#B8AFA3] hover:text-[#181615]">
              Dismiss
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {recs.map((rec) => (
              <div key={rec.name} className="bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A] rounded-xl p-4 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#2446F5] dark:text-[#93A8FF]">{rec.category} · {rec.suggestedFrequency}</div>
                <p className="font-display font-bold text-sm text-[#181615] dark:text-[#F7F2E8]">{rec.name}</p>
                <p className="text-xs text-[#575049] dark:text-[#B8AFA3]">{rec.reason}</p>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => acceptRecommendation(rec)}
                    className="px-3.5 py-1.5 text-xs font-bold text-white bg-[#0E8A5E] hover:bg-[#0A6E4A] max-btn rounded-lg"
                  >
                    Accept & Add
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecs((prev) => prev.filter((r) => r.name !== rec.name))}
                    className="px-3 py-1.5 text-xs font-bold text-[#181615] dark:text-[#F7F2E8] bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615]/30 dark:border-[#49423A] rounded-lg"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Controls: Date Picker & Status Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A] p-1 rounded-xl">
          {(['active', 'paused', 'archived'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-bold capitalize rounded-lg transition-colors ${
                statusFilter === st
                  ? 'bg-[#F4A900] text-[#181615] border-2 border-[#181615] shadow-[2px_2px_0px_#181615]'
                  : 'text-[#575049] dark:text-[#B8AFA3] hover:text-[#181615] dark:hover:text-[#F7F2E8]'
              }`}
            >
              {st} ({habits.filter((h) => h.status === st).length})
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <label htmlFor="habit-checkin-date" className="font-bold text-[#181615] dark:text-[#F7F2E8]">
            Check-in Date:
          </label>
          <input
            id="habit-checkin-date"
            type="date"
            value={selectedDate}
            max={toDateKey()}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-1.5 font-mono font-semibold bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A] rounded-xl text-[#181615] dark:text-[#F7F2E8]"
          />
        </div>
      </div>

      {/* Habit List */}
      {visibleHabits.length === 0 ? (
        <div className={`${cardSurface} rounded-2xl p-10 text-center space-y-3`}>
          <p className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">
            No {statusFilter} habits yet.
          </p>
          <p className="text-xs text-[#575049] dark:text-[#B8AFA3]">
            Discover from {HABIT_TEMPLATES.length} prepopulated habits or build your own custom habit.
          </p>
          <div className="flex justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setActiveModule('discover-habits')}
              className="px-4 py-2 text-xs font-bold text-white bg-[#0E8A5E] hover:bg-[#0A6E4A] max-btn rounded-xl"
            >
              Browse Discover Habits
            </button>
            <button
              type="button"
              onClick={() => openForm()}
              className="px-4 py-2 text-xs font-bold bg-[#FFFDF8] dark:bg-[#1C1917] text-[#181615] dark:text-[#F7F2E8] max-btn rounded-xl"
            >
              Create Custom Habit
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3.5">
          {visibleHabits.map((h) => {
            const log = habitLogs.find((l) => l.habitId === h.id && l.dateKey === selectedDate);
            const dueOnDate = isHabitDueOnDate(h, selectedDate);
            const streaks = calculateHabitStreaks(h, habitLogs, toDateKey());
            const weeklyRate = calculateHabitCompletionRate(h, habitLogs, 7, toDateKey());
            const monthlyRate = calculateHabitCompletionRate(h, habitLogs, 30, toDateKey());

            return (
              <div
                key={h.id}
                className={`${cardSurface} rounded-2xl p-4 sm:p-5 space-y-3`}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#2446F5] dark:text-[#93A8FF]">
                      {h.category} · {h.frequency} · {h.trackingType} · {dueOnDate ? 'Scheduled' : 'Rest Day'}
                    </div>
                    <h2 className="font-display font-bold text-base text-[#181615] dark:text-[#F7F2E8]">
                      {h.name}
                    </h2>
                    <div className="text-xs text-[#575049] dark:text-[#B8AFA3] font-mono font-semibold tabular-nums flex flex-wrap gap-x-4 gap-y-1">
                      <span>Streak: {streaks.currentStreak}d</span>
                      <span>Best: {streaks.bestStreak}d</span>
                      <span>7d: {weeklyRate}%</span>
                      <span>30d: {monthlyRate}%</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {h.trackingType === 'boolean' ? (
                      <button
                        type="button"
                        onClick={() => toggleHabitCheckIn(h, selectedDate)}
                        className={`px-3.5 py-2 text-xs font-bold rounded-xl flex items-center gap-1.5 max-btn ${
                          log?.completed
                            ? 'bg-[#0E8A5E] text-white'
                            : 'bg-[#FAF5EA] dark:bg-[#141210] text-[#181615] dark:text-[#F7F2E8]'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        {log?.completed ? 'Completed' : 'Mark Done'}
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          value={log?.value ?? 0}
                          onChange={(e) => toggleHabitCheckIn(h, selectedDate, Number(e.target.value))}
                          aria-label={`Progress value for ${h.name}`}
                          className="w-20 px-2.5 py-1.5 text-xs font-mono font-bold bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl text-[#181615] dark:text-[#F7F2E8]"
                        />
                        <span className="text-xs font-mono font-semibold text-[#575049] dark:text-[#B8AFA3]">
                          / {h.targetValue} {h.measurementUnit}
                        </span>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => openForm(h)}
                      className="px-3 py-1.5 text-xs font-bold bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615]/30 dark:border-[#49423A] text-[#181615] dark:text-[#F7F2E8] hover:border-[#181615] rounded-xl"
                    >
                      Edit
                    </button>
                    {h.status !== 'archived' && (
                      <button
                        type="button"
                        onClick={() =>
                          user &&
                          updateRecord(user.uid, 'habits', h.id, {
                            status: h.status === 'active' ? 'paused' : 'active',
                          })
                        }
                        aria-label={h.status === 'active' ? `Pause ${h.name}` : `Resume ${h.name}`}
                        className="p-1.5 text-[#575049] hover:text-[#181615] dark:text-[#B8AFA3] dark:hover:text-[#F7F2E8] rounded-lg"
                      >
                        {h.status === 'active' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        user &&
                        updateRecord(user.uid, 'habits', h.id, {
                          status: h.status === 'archived' ? 'active' : 'archived',
                        })
                      }
                      aria-label={h.status === 'archived' ? `Restore ${h.name}` : `Archive ${h.name}`}
                      className="p-1.5 text-[#575049] hover:text-[#181615] dark:text-[#B8AFA3] dark:hover:text-[#F7F2E8] rounded-lg"
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => user && deleteRecord(user.uid, 'habits', h.id)}
                      aria-label={`Delete ${h.name}`}
                      className="p-1.5 text-[#575049] hover:text-[#EA4C2B] rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* 28-Day Calendar Heatmap Strip */}
                <div className="flex items-center gap-1 pt-1" title="Last 28 days check-in history">
                  {heatmapDays.map((d) => {
                    const dayLog = habitLogs.find((l) => l.habitId === h.id && l.dateKey === d);
                    const isDue = isHabitDueOnDate(h, d);
                    let cellClass = 'bg-[#E5DEC9] dark:bg-[#2A2520]';
                    if (dayLog?.completed) cellClass = 'bg-[#0E8A5E] border border-[#181615]';
                    else if (dayLog && dayLog.value > 0) cellClass = 'bg-[#F4A900] border border-[#181615]';
                    else if (!isDue) cellClass = 'bg-[#FAF5EA] dark:bg-[#141210] border border-[#181615]/20 dark:border-[#49423A]';
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setSelectedDate(d)}
                        title={`${d}: ${dayLog?.completed ? 'Completed' : isDue ? 'Scheduled' : 'Rest Day'}`}
                        className={`h-3.5 flex-1 rounded-xs transition-opacity hover:opacity-80 ${cellClass}`}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 14-Day Habit Analytics Chart */}
      {habits.some((h) => h.status === 'active') && (
        <section className={`${cardSurface} rounded-2xl p-5`}>
          <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8] mb-3">14-Day Habit Completion Trend</h2>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyChartData}>
                <XAxis dataKey="day" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip formatter={(v) => [`${v}%`, 'Adherence']} />
                <Bar dataKey="pct" fill="#0E8A5E" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Create / Edit Habit Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-[#181615]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-label={editingHabit ? 'Edit Habit' : 'Create Custom Habit'}
            className="w-full max-w-lg bg-[#FFFDF8] dark:bg-[#1C1917] max-card rounded-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 bg-[#E7F8F0] dark:bg-[#12261D] border-b-2 border-[#181615] dark:border-[#49423A]">
              <h2 className="font-display text-lg font-bold text-[#181615] dark:text-[#F7F2E8]">
                {editingHabit ? 'Edit Habit' : 'Create Custom Habit'}
              </h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                aria-label="Close habit dialog"
                className="p-1.5 rounded-lg bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveHabit} className="p-6 space-y-3.5">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Habit Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  >
                    {HABIT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Frequency</label>
                  <select
                    value={frequency}
                    onChange={(e) => setFrequency(e.target.value as HabitFrequency)}
                    className="w-full px-2.5 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  >
                    <option value="daily">Daily</option>
                    <option value="weekdays">Weekdays</option>
                    <option value="weekly">Weekly</option>
                    <option value="custom">Custom Days</option>
                  </select>
                </div>
              </div>
              {(frequency === 'custom' || frequency === 'weekly') && (
                <div className="flex flex-wrap gap-1.5">
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, idx) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() =>
                        setWeekdays((prev) =>
                          prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx].sort()
                        )
                      }
                      className={`px-2.5 py-1 text-xs font-bold rounded-lg border-2 ${
                        weekdays.includes(idx)
                          ? 'bg-[#2446F5] text-white border-[#181615]'
                          : 'bg-[#FAF5EA] dark:bg-[#141210] border-[#181615]/30 dark:border-[#49423A]'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Tracking</label>
                  <select
                    value={trackingType}
                    onChange={(e) => setTrackingType(e.target.value as HabitTrackingType)}
                    className="w-full px-2 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  >
                    <option value="boolean">Boolean</option>
                    <option value="numerical">Numerical</option>
                    <option value="duration">Duration</option>
                    <option value="quantity">Quantity</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Target</label>
                  <input
                    type="number"
                    min={1}
                    value={targetValue}
                    onChange={(e) => setTargetValue(Number(e.target.value))}
                    className="w-full px-2 py-2 text-xs font-mono font-bold bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Unit</label>
                  <input
                    type="text"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-2 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Personal Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 text-xs font-bold bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-[#0E8A5E] hover:bg-[#0A6E4A] max-btn rounded-xl"
                >
                  Save Habit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
