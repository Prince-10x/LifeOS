import React, { useMemo, useState } from 'react';
import { Plus, Search, Target, X } from 'lucide-react';
import { GOAL_CATEGORIES, GOAL_TEMPLATES } from '../data/goalTemplates';
import { HABIT_TEMPLATES } from '../data/habitTemplates';
import { useLifeOS } from '../context/LifeOSContext';
import { createRecord, makeId } from '../services/lifeosService';
import type { DifficultyLevel, GoalTemplate } from '../types/lifeos';
import { addDays, filterGoalTemplates, toDateKey } from '../utils/lifeosLogic';
import { MAX_JEWEL_WASHES } from '../utils/themeStyles';

export function GoalDiscoveryView() {
  const { user, preferences, notify, setActiveModule } = useLifeOS();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [difficulty, setDifficulty] = useState('All');
  const [timeframe, setTimeframe] = useState('All');

  const [selected, setSelected] = useState<GoalTemplate | null>(null);
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(toDateKey());
  const [targetDate, setTargetDate] = useState(addDays(toDateKey(), 60));
  const [formDifficulty, setFormDifficulty] = useState<DifficultyLevel>('Beginner');
  const [outcome, setOutcome] = useState('');
  const [milestonesText, setMilestonesText] = useState('');
  const [selectedHabits, setSelectedHabits] = useState<string[]>([]);
  const [selectedTasks, setSelectedTasks] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(
    () => filterGoalTemplates(GOAL_TEMPLATES, { search, category, difficulty, timeframe }),
    [search, category, difficulty, timeframe]
  );

  function openActivate(g: GoalTemplate) {
    setSelected(g);
    setTitle(g.title);
    setStartDate(toDateKey());
    const daysOffset = g.timeframe === 'short' ? 45 : g.timeframe === 'medium' ? 90 : 180;
    setTargetDate(addDays(toDateKey(), daysOffset));
    setFormDifficulty(g.difficulty);
    setOutcome(g.measurableOutcome);
    setMilestonesText(g.suggestedMilestones.join('\n'));
    setSelectedHabits([...g.recommendedHabitNames]);
    setSelectedTasks([...g.recommendedTasks]);
  }

  async function handleActivateGoal(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selected) return;
    setSaving(true);
    try {
      const goalId = makeId('gol');
      const createdHabitIds: string[] = [];

      for (const hName of selectedHabits) {
        const tpl = HABIT_TEMPLATES.find((t) => t.name === hName);
        const hId = makeId('hab');
        createdHabitIds.push(hId);
        await createRecord(user.uid, 'habits', hId, {
          templateId: tpl?.id,
          name: tpl?.name || hName,
          description: tpl?.description || `Supports goal: ${title}`,
          category: tpl?.category || selected.category,
          frequency: tpl?.recommendedFrequency || 'daily',
          weekdays: tpl?.recommendedWeekdays || [],
          trackingType: tpl?.trackingType || 'boolean',
          targetValue: tpl?.targetValue || 1,
          measurementUnit: tpl?.measurementUnit || 'completed',
          durationMinutes: tpl?.suggestedDuration || 20,
          difficulty: tpl?.difficulty || formDifficulty,
          status: 'active',
          startDate,
          linkedGoalId: goalId,
          color: tpl?.color || preferences.accentColor || '#2563eb',
        });
      }

      for (const taskTitle of selectedTasks) {
        await createRecord(user.uid, 'tasks', makeId('tsk'), {
          title: taskTitle,
          priority: 'Medium',
          status: 'Not Started',
          dueDate: addDays(startDate, 3),
          category: selected.category,
          recurrence: 'none',
          linkedGoalId: goalId,
          archived: false,
        });
      }

      const milestones = milestonesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 20)
        .map((m, idx) => ({
          id: `ms_${idx}_${Date.now()}`,
          title: m,
          completed: false,
        }));

      await createRecord(user.uid, 'goals', goalId, {
        templateId: selected.id,
        title: title.trim() || selected.title,
        description: selected.description,
        category: selected.category,
        timeframe: selected.timeframe,
        difficulty: formDifficulty,
        startDate,
        targetDate,
        measurableOutcome: outcome.trim(),
        progress: 0,
        status: 'active',
        milestones,
        linkedHabitIds: createdHabitIds,
      });

      notify(
        `Activated goal "${title}" with ${milestones.length} milestones, ${createdHabitIds.length} habits, and ${selectedTasks.length} tasks.`
      );
      setSelected(null);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#181615] dark:text-[#F7F2E8]">
            Discover Goals
          </h1>
          <p className="text-xs font-bold text-[#7C2AE8] dark:text-[#C59BFF] mt-0.5 font-mono tabular-nums">
            {GOAL_TEMPLATES.length} structured goal templates across {GOAL_CATEGORIES.length} categories · Showing {filtered.length}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActiveModule('goals')}
          className="px-4 py-2 text-xs font-bold bg-[#FFFDF8] dark:bg-[#1C1917] text-[#181615] dark:text-[#F7F2E8] max-btn rounded-xl whitespace-nowrap"
        >
          View My Goals
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 p-4 max-card rounded-2xl bg-[#FFFDF8] dark:bg-[#1C1917]">
        <div className="relative">
          <Search className="w-4 h-4 text-[#575049] absolute left-3 top-2.5" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search goals..."
            aria-label="Search goal templates"
            className="w-full pl-9 pr-3 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl text-[#181615] dark:text-[#F7F2E8]"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filter goals by category"
          className="px-2.5 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl text-[#181615] dark:text-[#F7F2E8]"
        >
          <option value="All">All {GOAL_CATEGORIES.length} Categories</option>
          {GOAL_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={timeframe}
          onChange={(e) => setTimeframe(e.target.value)}
          aria-label="Filter goals by timeframe"
          className="px-2.5 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl text-[#181615] dark:text-[#F7F2E8]"
        >
          <option value="All">Any Timeframe</option>
          <option value="short">Short-Term</option>
          <option value="medium">Medium-Term</option>
          <option value="long">Long-Term</option>
        </select>
        <select
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value)}
          aria-label="Filter goals by difficulty"
          className="px-2.5 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl text-[#181615] dark:text-[#F7F2E8]"
        >
          <option value="All">Any Difficulty</option>
          <option value="Beginner">Beginner</option>
          <option value="Intermediate">Intermediate</option>
          <option value="Advanced">Advanced</option>
        </select>
      </div>

      {/* Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((g, idx) => {
          const wash = MAX_JEWEL_WASHES[(idx + 4) % MAX_JEWEL_WASHES.length];
          return (
            <article
              key={g.id}
              className="max-card max-card-interactive rounded-2xl bg-[#FFFDF8] dark:bg-[#1C1917] flex flex-col justify-between overflow-hidden"
            >
              <div>
                <div className={`${wash} px-4 py-2.5 border-b-2 border-[#181615] dark:border-[#49423A]`}>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#181615] dark:text-[#F7F2E8] truncate">
                    {g.category} · {g.duration} · {g.difficulty}
                  </p>
                </div>
                <div className="p-4 space-y-1.5">
                  <h2 className="font-display font-bold text-base text-[#181615] dark:text-[#F7F2E8] flex items-start gap-1.5">
                    <Target className="w-4 h-4 text-[#7C2AE8] dark:text-[#C59BFF] shrink-0 mt-0.5" />
                    <span>{g.title}</span>
                  </h2>
                  <p className="text-xs text-[#575049] dark:text-[#B8AFA3] line-clamp-2">{g.description}</p>
                  <p className="text-[11px] font-medium text-[#575049] dark:text-[#B8AFA3] pt-1">
                    Outcome: {g.measurableOutcome}
                  </p>
                </div>
              </div>

              <div className="px-4 py-3 border-t-2 border-[#181615]/10 dark:border-[#49423A]/60">
                <button
                  type="button"
                  onClick={() => openActivate(g)}
                  className="w-full py-2 px-3 text-xs font-bold text-white bg-[#7C2AE8] hover:bg-[#661DC7] max-btn rounded-xl flex items-center justify-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Review & Activate Goal
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Activation Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-[#181615]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-label={`Activate ${selected.title}`}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[#FFFDF8] dark:bg-[#1C1917] max-card rounded-2xl"
          >
            <div className="flex items-start justify-between px-6 py-4 bg-[#F3EBFF] dark:bg-[#211730] border-b-2 border-[#181615] dark:border-[#49423A]">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#7C2AE8] dark:text-[#C59BFF]">{selected.category} · {selected.duration}</p>
                <h2 className="font-display text-lg font-extrabold text-[#181615] dark:text-[#F7F2E8] mt-0.5">Customize & Activate Goal</h2>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close goal activation"
                className="p-1.5 rounded-lg bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleActivateGoal} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Goal Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Start Date</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono font-bold bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Target Date</label>
                  <input
                    type="date"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono font-bold bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Difficulty</label>
                  <select
                    value={formDifficulty}
                    onChange={(e) => setFormDifficulty(e.target.value as DifficultyLevel)}
                    className="w-full px-2.5 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  >
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Measurable Outcome</label>
                <input
                  type="text"
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Milestones (one per line)</label>
                <textarea
                  rows={4}
                  value={milestonesText}
                  onChange={(e) => setMilestonesText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-xl bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A]">
                  <p className="text-xs font-bold mb-2">Recommended Habits to Add</p>
                  {selected.recommendedHabitNames.map((hn) => (
                    <label key={hn} className="flex items-center gap-2 text-xs py-1">
                      <input
                        type="checkbox"
                        checked={selectedHabits.includes(hn)}
                        onChange={(e) =>
                          setSelectedHabits((prev) =>
                            e.target.checked ? [...prev, hn] : prev.filter((x) => x !== hn)
                          )
                        }
                      />
                      <span>{hn}</span>
                    </label>
                  ))}
                </div>
                <div className="p-3.5 rounded-xl bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A]">
                  <p className="text-xs font-bold mb-2">Suggested Starter Tasks</p>
                  {selected.recommendedTasks.map((tk) => (
                    <label key={tk} className="flex items-center gap-2 text-xs py-1">
                      <input
                        type="checkbox"
                        checked={selectedTasks.includes(tk)}
                        onChange={(e) =>
                          setSelectedTasks((prev) =>
                            e.target.checked ? [...prev, tk] : prev.filter((x) => x !== tk)
                          )
                        }
                      />
                      <span>{tk}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="px-4 py-2 text-xs font-bold bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-bold text-white bg-[#7C2AE8] hover:bg-[#661DC7] max-btn rounded-xl disabled:opacity-60"
                >
                  {saving ? 'Activating...' : 'Save to My Goals'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
