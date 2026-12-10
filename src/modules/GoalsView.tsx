import React, { useMemo, useState } from 'react';
import { Archive, CheckCircle2, Pause, Play, Plus, Trash2, X } from 'lucide-react';
import { GOAL_CATEGORIES } from '../data/goalTemplates';
import { useLifeOS } from '../context/LifeOSContext';
import { createRecord, deleteRecord, makeId, updateRecord } from '../services/lifeosService';
import type { Goal } from '../types/lifeos';
import { addDays, calculateGoalProgress, toDateKey } from '../utils/lifeosLogic';
import { getMaxCardSurface, MAX_JEWEL_HEX } from '../utils/themeStyles';

export function GoalsView() {
  const { user, preferences, goals, habits, tasks, setActiveModule, runAutomationsForTrigger, notify } = useLifeOS();
  const cardSurface = getMaxCardSurface(preferences.cardStyle);
  const [timeframeFilter, setTimeframeFilter] = useState<'all' | 'short' | 'medium' | 'long'>('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'paused' | 'completed' | 'archived'>('active');

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Goal | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(GOAL_CATEGORIES[0]);
  const [timeframe, setTimeframe] = useState<'short' | 'medium' | 'long'>('medium');
  const [targetDate, setTargetDate] = useState(addDays(toDateKey(), 90));
  const [outcome, setOutcome] = useState('');
  const [milestonesText, setMilestonesText] = useState('');
  const [notes, setNotes] = useState('');

  const filtered = useMemo(
    () =>
      goals.filter(
        (g) =>
          g.status === statusFilter &&
          (timeframeFilter === 'all' || g.timeframe === timeframeFilter)
      ),
    [goals, statusFilter, timeframeFilter]
  );

  function openForm(g?: Goal) {
    if (g) {
      setEditing(g);
      setTitle(g.title);
      setDescription(g.description || '');
      setCategory(g.category);
      setTimeframe(g.timeframe);
      setTargetDate(g.targetDate || '');
      setOutcome(g.measurableOutcome || '');
      setMilestonesText((g.milestones || []).map((m) => m.title).join('\n'));
      setNotes(g.notes || '');
    } else {
      setEditing(null);
      setTitle('');
      setDescription('');
      setCategory(GOAL_CATEGORIES[0]);
      setTimeframe('medium');
      setTargetDate(addDays(toDateKey(), 90));
      setOutcome('');
      setMilestonesText('');
      setNotes('');
    }
    setShowForm(true);
  }

  async function handleSaveGoal(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !title.trim()) return;
    const existingMap = new Map((editing?.milestones || []).map((m) => [m.title, m.completed]));
    const milestones = milestonesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 25)
      .map((m, idx) => ({
        id: `ms_${idx}_${Date.now()}`,
        title: m,
        completed: existingMap.get(m) ?? false,
      }));

    const linkedTasks = editing ? tasks.filter((t) => t.linkedGoalId === editing.id) : [];
    const progress = calculateGoalProgress(
      { milestones, progress: editing?.progress || 0, status: editing?.status || 'active' },
      linkedTasks
    );

    if (editing) {
      await updateRecord(user.uid, 'goals', editing.id, {
        title: title.trim(),
        description: description.trim(),
        category,
        timeframe,
        targetDate,
        measurableOutcome: outcome.trim(),
        milestones,
        progress,
        notes: notes.trim(),
      });
      notify('Goal updated.');
    } else {
      const goalId = makeId('gol');
      await createRecord(user.uid, 'goals', goalId, {
        title: title.trim(),
        description: description.trim(),
        category,
        timeframe,
        difficulty: 'Beginner',
        startDate: toDateKey(),
        targetDate,
        measurableOutcome: outcome.trim(),
        progress,
        status: 'active',
        milestones,
        notes: notes.trim(),
      });
      runAutomationsForTrigger({
        triggerType: 'record_created',
        targetScope: 'goals',
        payload: { recordId: goalId, title: title.trim(), category, status: 'active' },
        sourceEventId: `gol_create_${goalId}`,
      }).catch((err) => console.error('Goal creation automation error:', err));
      notify('Goal created.');
    }
    setShowForm(false);
  }

  async function toggleMilestone(goal: Goal, msId: string) {
    if (!user) return;
    const toggledMs = (goal.milestones || []).find((m) => m.id === msId);
    const becomingCompleted = Boolean(toggledMs && !toggledMs.completed);
    const nextMilestones = (goal.milestones || []).map((m) =>
      m.id === msId ? { ...m, completed: !m.completed } : m
    );
    const linkedTasks = tasks.filter((t) => t.linkedGoalId === goal.id);
    const nextProgress = calculateGoalProgress(
      { milestones: nextMilestones, progress: goal.progress, status: goal.status },
      linkedTasks
    );
    await updateRecord(user.uid, 'goals', goal.id, {
      milestones: nextMilestones,
      progress: nextProgress,
      status: nextProgress === 100 ? 'completed' : goal.status,
    });
    if (becomingCompleted && toggledMs) {
      runAutomationsForTrigger({
        triggerType: 'milestone_completed',
        targetScope: 'goals',
        payload: {
          recordId: goal.id,
          title: toggledMs.title,
          goalTitle: goal.title,
          progress: nextProgress,
        },
        sourceEventId: `gol_ms_${goal.id}_${msId}_${Date.now()}`,
      }).catch((err) => console.error('Milestone automation error:', err));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--neu-hairline)]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--lifeos-ink)]">Goals</h1>
          <p className="text-xs font-medium text-[var(--lifeos-muted)] mt-0.5">
            Track short, medium, and long-term outcomes with milestones, linked habits, and tasks.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => setActiveModule('discover-goals')}
            className="px-4 py-2 text-xs font-bold bg-[var(--neu-surface)] text-[var(--lifeos-ink)] max-btn rounded-xl whitespace-nowrap shrink-0"
          >
            Discover Goals (65)
          </button>
          <button
            type="button"
            onClick={() => openForm()}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#7C2AE8] hover:bg-[#661DC7] max-btn rounded-xl whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            New Goal
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 neu-inset p-1 rounded-2xl">
          {(['active', 'paused', 'completed', 'archived'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-bold capitalize rounded-xl transition-all whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-[#7C2AE8] text-white shadow-xs'
                  : 'text-[var(--lifeos-muted)] hover:text-[var(--lifeos-ink)]'
              }`}
            >
              {st} ({goals.filter((g) => g.status === st).length})
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 neu-inset p-1 rounded-2xl">
          {(['all', 'short', 'medium', 'long'] as const).map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => setTimeframeFilter(tf)}
              className={`px-2.5 py-1.5 text-xs font-bold capitalize rounded-xl transition-all whitespace-nowrap shrink-0 ${
                timeframeFilter === tf
                  ? 'bg-[#2446F5] text-white shadow-xs'
                  : 'text-[var(--lifeos-muted)] hover:text-[var(--lifeos-ink)]'
              }`}
            >
              {tf === 'all' ? 'All Horizons' : `${tf}-term`}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className={`${cardSurface} rounded-3xl p-10 text-center space-y-3`}>
          <p className="font-display text-base font-bold text-[var(--lifeos-ink)]">No {statusFilter} goals found.</p>
          <div className="flex justify-center gap-3">
            <button
              type="button"
              onClick={() => setActiveModule('discover-goals')}
              className="px-4 py-2 text-xs font-bold text-white bg-[#7C2AE8] hover:bg-[#661DC7] max-btn rounded-xl whitespace-nowrap shrink-0"
            >
              Explore Goal Library
            </button>
            <button
              type="button"
              onClick={() => openForm()}
              className="px-4 py-2 text-xs font-bold bg-[var(--neu-surface)] text-[var(--lifeos-ink)] max-btn rounded-xl whitespace-nowrap shrink-0"
            >
              Create Custom Goal
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filtered.map((g, idx) => {
            const linkedTasks = tasks.filter((t) => t.linkedGoalId === g.id && !t.archived);
            const linkedHabits = habits.filter(
              (h) => h.linkedGoalId === g.id || g.linkedHabitIds?.includes(h.id)
            );
            const progress = calculateGoalProgress(g, linkedTasks);
            const barColor = MAX_JEWEL_HEX[idx % MAX_JEWEL_HEX.length];

            return (
              <article
                key={g.id}
                className={`${cardSurface} rounded-3xl p-5 space-y-4`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#7C2AE8] dark:text-[#C59BFF]">
                      {g.category} · {g.timeframe}-term {g.targetDate ? `· Due ${g.targetDate}` : ''}
                    </p>
                    <h2 className="font-display font-bold text-lg text-[var(--lifeos-ink)] mt-0.5">
                      {g.title}
                    </h2>
                    {g.measurableOutcome && (
                      <p className="text-xs text-[var(--lifeos-muted)] mt-1">
                        Outcome: {g.measurableOutcome}
                      </p>
                    )}
                  </div>
                  <span className="font-mono tabular-nums text-sm font-extrabold px-2.5 py-1 rounded-xl neu-inset text-[var(--lifeos-ink)]">
                    {progress}%
                  </span>
                </div>

                <div className="h-3 neu-inset rounded-full overflow-hidden p-0.5">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${progress}%`, backgroundColor: barColor }}
                  />
                </div>

                {(g.milestones || []).length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-[var(--lifeos-ink)]">Milestones</p>
                    <ul className="space-y-1.5">
                      {(g.milestones || []).map((m) => (
                        <li key={m.id}>
                          <button
                            type="button"
                            onClick={() => toggleMilestone(g, m.id)}
                            className="flex items-center gap-2 text-xs text-left text-[var(--lifeos-ink)] hover:text-[#2446F5] dark:hover:text-[#93A8FF]"
                          >
                            <CheckCircle2
                              className={`w-4 h-4 shrink-0 ${
                                m.completed ? 'text-[#0E8A5E]' : 'text-[var(--lifeos-muted)]'
                              }`}
                            />
                            <span className={m.completed ? 'line-through opacity-60' : 'font-medium'}>{m.title}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {(linkedHabits.length > 0 || linkedTasks.length > 0) && (
                  <p className="text-[11px] font-bold text-[var(--lifeos-muted)] border-t border-[var(--neu-hairline)] pt-2">
                    Linked: {linkedHabits.length} habit{linkedHabits.length !== 1 ? 's' : ''} · {linkedTasks.length} task{linkedTasks.length !== 1 ? 's' : ''}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[var(--neu-hairline)]">
                  <button
                    type="button"
                    onClick={() => openForm(g)}
                    className="px-3 py-1.5 text-xs font-bold bg-[var(--neu-surface)] text-[var(--lifeos-ink)] max-btn rounded-xl whitespace-nowrap shrink-0"
                  >
                    Edit
                  </button>
                  {g.status !== 'completed' && (
                    <button
                      type="button"
                      onClick={() =>
                        user &&
                        updateRecord(user.uid, 'goals', g.id, {
                          status: g.status === 'active' ? 'paused' : 'active',
                        })
                      }
                      aria-label={g.status === 'active' ? `Pause ${g.title}` : `Resume ${g.title}`}
                      className="p-1.5 text-[var(--lifeos-muted)] hover:text-[var(--lifeos-ink)] rounded-lg"
                    >
                      {g.status === 'active' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      user &&
                      updateRecord(user.uid, 'goals', g.id, {
                        status: g.status === 'archived' ? 'active' : 'archived',
                      })
                    }
                    aria-label={`Archive ${g.title}`}
                    className="p-1.5 text-[var(--lifeos-muted)] hover:text-[var(--lifeos-ink)] rounded-lg"
                  >
                    <Archive className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => user && deleteRecord(user.uid, 'goals', g.id)}
                    aria-label={`Delete ${g.title}`}
                    className="p-1.5 text-[var(--lifeos-muted)] hover:text-[#EA4C2B] rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Goal Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-label={editing ? 'Edit Goal' : 'Create Goal'}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-[var(--neu-surface)] max-card rounded-3xl"
          >
            <div className="flex items-center justify-between px-6 py-4 bg-[#F3EBFF] dark:bg-[#211730] border-b border-[var(--neu-hairline)]">
              <h2 className="font-display text-lg font-bold text-[var(--lifeos-ink)]">{editing ? 'Edit Goal' : 'Create Goal'}</h2>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                aria-label="Close goal modal"
                className="p-1.5 rounded-xl bg-[var(--neu-surface)] text-[var(--lifeos-ink)] max-btn"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveGoal} className="p-6 space-y-3.5">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Goal Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
                />
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-2 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
                  >
                    {GOAL_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Horizon</label>
                  <select
                    value={timeframe}
                    onChange={(e) => setTimeframe(e.target.value as 'short' | 'medium' | 'long')}
                    className="w-full px-2 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
                  >
                    <option value="short">Short</option>
                    <option value="medium">Medium</option>
                    <option value="long">Long</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Target Date</label>
                  <input
                    type="date"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="w-full px-2 py-2 text-xs font-mono tabular-nums font-bold neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Measurable Outcome</label>
                <input
                  type="text"
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Milestones (one per line)</label>
                <textarea
                  rows={3}
                  value={milestonesText}
                  onChange={(e) => setMilestonesText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Goal Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 text-xs font-bold bg-[var(--neu-surface)] text-[var(--lifeos-ink)] max-btn rounded-xl whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-[#7C2AE8] hover:bg-[#661DC7] max-btn rounded-xl whitespace-nowrap shrink-0"
                >
                  Save Goal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
