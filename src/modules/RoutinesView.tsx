import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Edit3,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { createRecord, deleteRecord, makeId, updateRecord } from '../services/lifeosService';
import type { Routine, RoutineStep } from '../types/lifeos';
import { toDateKey } from '../utils/lifeosLogic';
import { getMaxCardSurface } from '../utils/themeStyles';

const ROUTINE_TYPES: Routine['routineType'][] = [
  'morning',
  'study',
  'work',
  'workout',
  'evening',
  'sleep',
  'custom',
];

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function RoutinesView() {
  const { user, preferences, routines, routineLogs, habits, notify } = useLifeOS();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Routine | null>(null);
  const [name, setName] = useState('');
  const [routineType, setRoutineType] = useState<Routine['routineType']>('morning');
  const [scheduleDays, setScheduleDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [reminderTime, setReminderTime] = useState('07:00');
  const [steps, setSteps] = useState<RoutineStep[]>([
    { id: makeId('stp'), title: 'Hydrate & stretch', durationMinutes: 10 },
  ]);
  const [saving, setSaving] = useState(false);

  // Guided runner state
  const [runningRoutine, setRunningRoutine] = useState<Routine | null>(null);
  const [completedStepIds, setCompletedStepIds] = useState<Set<string>>(new Set());

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setRoutineType('morning');
    setScheduleDays([1, 2, 3, 4, 5]);
    setReminderTime('07:00');
    setSteps([{ id: makeId('stp'), title: '', durationMinutes: 10 }]);
    setModalOpen(true);
  };

  const openEdit = (r: Routine) => {
    setEditing(r);
    setName(r.name);
    setRoutineType(r.routineType);
    setScheduleDays(r.scheduleDays || []);
    setReminderTime(r.reminderTime || '07:00');
    setSteps(r.steps.length > 0 ? r.steps : [{ id: makeId('stp'), title: '', durationMinutes: 10 }]);
    setModalOpen(true);
  };

  const addStepField = () => {
    setSteps((prev) => [...prev, { id: makeId('stp'), title: '', durationMinutes: 10 }]);
  };

  const updateStepField = (idx: number, patch: Partial<RoutineStep>) => {
    setSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const removeStepField = (idx: number) => {
    setSteps((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const moveStepField = (idx: number, dir: -1 | 1) => {
    setSteps((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !name.trim()) return;
    const validSteps = steps
      .filter((s) => s.title.trim())
      .map((s) => ({
        id: s.id,
        title: s.title.trim(),
        durationMinutes: Math.max(1, Number(s.durationMinutes) || 5),
        linkedHabitId: s.linkedHabitId || undefined,
      }));
    if (validSteps.length === 0) {
      notify('Add at least one routine step.', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        routineType,
        scheduleDays,
        reminderTime,
        steps: validSteps,
      };
      if (editing) {
        await updateRecord(user.uid, 'routines', editing.id, payload);
        notify('Routine updated.');
      } else {
        await createRecord(user.uid, 'routines', makeId('rtn'), {
          ...payload,
          totalCompletions: 0,
        });
        notify('Routine created.');
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (r: Routine) => {
    if (!user) return;
    await deleteRecord(user.uid, 'routines', r.id);
    notify('Routine deleted.');
  };

  const startRunner = (r: Routine) => {
    setRunningRoutine(r);
    setCompletedStepIds(new Set());
  };

  const finishRunner = async () => {
    if (!user || !runningRoutine) return;
    const todayKey = toDateKey();
    const doneSteps = runningRoutine.steps.filter((s) => completedStepIds.has(s.id));
    const totalMin = doneSteps.reduce((sum, s) => sum + s.durationMinutes, 0);

    await createRecord(
      user.uid,
      'routine_logs',
      makeId('rlg'),
      {
        routineId: runningRoutine.id,
        routineName: runningRoutine.name,
        dateKey: todayKey,
        durationMinutes: Math.max(1, totalMin),
        completedSteps: doneSteps.length,
      },
      { hasUpdatedAt: false }
    );

    await updateRecord(user.uid, 'routines', runningRoutine.id, {
      lastCompletedDate: todayKey,
      totalCompletions: (runningRoutine.totalCompletions || 0) + 1,
    });

    notify(`Completed routine "${runningRoutine.name}".`);
    setRunningRoutine(null);
  };

  const sortedLogs = useMemo(
    () => [...routineLogs].sort((a, b) => b.dateKey.localeCompare(a.dateKey)).slice(0, 15),
    [routineLogs]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#181615] dark:text-[#F7F2E8]">Routines</h1>
          <p className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] mt-0.5">
            Structured multi-step sequences with durations, weekday schedules, and guided execution.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E8A5E] hover:bg-[#0A6E4A] px-4 py-2 text-xs font-bold text-white max-btn"
        >
          <Plus className="h-3.5 w-3.5" />
          New Routine
        </button>
      </div>

      {/* Active Runner */}
      {runningRoutine && (
        <div className={`${cardSurface} rounded-2xl overflow-hidden`}>
          <div className="flex items-center justify-between px-5 py-4 bg-[#EEF2FF] dark:bg-[#1A2038] border-b-2 border-[#181615] dark:border-[#49423A]">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#2446F5] dark:text-[#93A8FF]">
                Guided Routine Runner
              </div>
              <h2 className="font-display text-lg font-extrabold text-[#181615] dark:text-[#F7F2E8]">{runningRoutine.name}</h2>
            </div>
            <button
              onClick={() => setRunningRoutine(null)}
              className="px-3 py-1.5 text-xs font-bold bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
            >
              Cancel
            </button>
          </div>
          <div className="p-5 space-y-4">
            <div className="space-y-2">
              {runningRoutine.steps.map((step, i) => {
                const checked = completedStepIds.has(step.id);
                return (
                  <label
                    key={step.id}
                    className={`flex items-center justify-between rounded-xl border-2 p-3 cursor-pointer transition-colors ${
                      checked
                        ? 'border-[#0E8A5E] bg-[#E7F8F0] dark:bg-[#12261D]'
                        : 'border-[#181615]/25 dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setCompletedStepIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(step.id)) next.delete(step.id);
                            else next.add(step.id);
                            return next;
                          });
                        }}
                        className="h-4 w-4 accent-[#0E8A5E]"
                      />
                      <span className={`text-sm font-bold ${checked ? 'line-through opacity-60' : 'text-[#181615] dark:text-[#F7F2E8]'}`}>
                        {i + 1}. {step.title}
                      </span>
                    </div>
                    <span className="text-xs font-mono font-bold text-[#575049] dark:text-[#B8AFA3] tabular-nums">{step.durationMinutes} min</span>
                  </label>
                );
              })}
            </div>
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs font-mono font-bold text-[#575049] dark:text-[#B8AFA3] tabular-nums">
                {completedStepIds.size} of {runningRoutine.steps.length} steps checked
              </span>
              <button
                onClick={finishRunner}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0E8A5E] hover:bg-[#0A6E4A] px-4 py-2 text-xs font-bold text-white max-btn"
              >
                <CheckCircle2 className="h-4 w-4" />
                Complete & Log Routine
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Routines Grid */}
      {routines.length === 0 ? (
        <div className={`${cardSurface} rounded-2xl p-10 text-center space-y-3`}>
          <p className="text-sm font-medium text-[#575049] dark:text-[#B8AFA3]">
            No routines created yet. Build a morning, study, workout, or evening wind-down sequence.
          </p>
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E8A5E] hover:bg-[#0A6E4A] px-4 py-2 text-xs font-bold text-white max-btn"
          >
            <Plus className="h-3.5 w-3.5" />
            Create Your First Routine
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {routines.map((r) => {
            const totalMin = r.steps.reduce((s, st) => s + st.durationMinutes, 0);
            const daysText =
              r.scheduleDays && r.scheduleDays.length > 0
                ? r.scheduleDays.map((d) => WEEKDAY_LABELS[d]).join(', ')
                : 'Flexible';
            return (
              <div key={r.id} className={`${cardSurface} rounded-2xl p-5 flex flex-col justify-between gap-4`}>
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#0E8A5E] dark:text-[#5CD6A9] capitalize tabular-nums">
                        {r.routineType} · {r.steps.length} steps · {totalMin} min
                      </p>
                      <h3 className="font-display text-lg font-bold text-[#181615] dark:text-[#F7F2E8] mt-0.5">{r.name}</h3>
                      <p className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] mt-0.5">{daysText}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => openEdit(r)}
                        className="rounded-lg p-1.5 text-[#575049] hover:text-[#181615] dark:text-[#B8AFA3] dark:hover:text-[#F7F2E8]"
                        aria-label="Edit routine"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(r)}
                        className="rounded-lg p-1.5 text-[#575049] hover:text-[#EA4C2B]"
                        aria-label="Delete routine"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <ol className="mt-3 space-y-1.5 border-t-2 border-[#181615]/10 dark:border-[#49423A]/60 pt-3">
                    {r.steps.map((st, idx) => (
                      <li key={st.id} className="flex items-center justify-between text-xs text-[#181615] dark:text-[#F7F2E8]">
                        <span className="truncate font-medium">
                          {idx + 1}. {st.title}
                        </span>
                        <span className="text-[#575049] dark:text-[#B8AFA3] font-mono font-bold tabular-nums shrink-0 ml-2">{st.durationMinutes}m</span>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="flex items-center justify-between border-t-2 border-[#181615]/10 dark:border-[#49423A]/60 pt-3">
                  <span className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] tabular-nums">
                    Completed {r.totalCompletions || 0}×{r.lastCompletedDate ? ` · Last: ${r.lastCompletedDate}` : ''}
                  </span>
                  <button
                    onClick={() => startRunner(r)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#2446F5] hover:bg-[#1B36C7] px-3.5 py-1.5 text-xs font-bold text-white max-btn"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Start Routine
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Recent Routine Logs */}
      {sortedLogs.length > 0 && (
        <div className={`${cardSurface} rounded-2xl p-5`}>
          <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8] mb-3">Recent Routine Completions</h2>
          <div className="divide-y-2 divide-[#181615]/10 dark:divide-[#49423A]/60">
            {sortedLogs.map((log) => (
              <div key={log.id} className="py-2.5 flex items-center justify-between text-xs">
                <span className="font-bold text-[#181615] dark:text-[#F7F2E8]">
                  {log.routineName || 'Routine'}
                </span>
                <span className="font-mono font-medium text-[#575049] dark:text-[#B8AFA3] tabular-nums">
                  {log.dateKey} · {log.completedSteps} steps · {log.durationMinutes} min
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#181615]/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-[#FFFDF8] dark:bg-[#1C1917] max-card overflow-hidden my-8">
            <div className="flex items-center justify-between px-6 py-4 bg-[#E7F8F0] dark:bg-[#12261D] border-b-2 border-[#181615] dark:border-[#49423A]">
              <h2 className="font-display text-lg font-bold text-[#181615] dark:text-[#F7F2E8]">
                {editing ? 'Edit Routine' : 'Create Routine'}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Routine Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Morning Clarity Routine"
                  className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-medium text-[#181615] dark:text-[#F7F2E8]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Type</label>
                  <select
                    value={routineType}
                    onChange={(e) => setRoutineType(e.target.value as Routine['routineType'])}
                    className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-medium text-[#181615] dark:text-[#F7F2E8] capitalize"
                  >
                    {ROUTINE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Reminder Time</label>
                  <div className="relative">
                    <Clock className="h-3.5 w-3.5 text-[#575049] absolute left-3 top-2.5" />
                    <input
                      type="time"
                      value={reminderTime}
                      onChange={(e) => setReminderTime(e.target.value)}
                      className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] pl-8 pr-3 py-2 text-sm font-mono font-bold text-[#181615] dark:text-[#F7F2E8]"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1.5">Scheduled Days</label>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAY_LABELS.map((lbl, idx) => {
                    const active = scheduleDays.includes(idx);
                    return (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() =>
                          setScheduleDays((prev) =>
                            prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx].sort()
                          )
                        }
                        className={`rounded-lg px-2.5 py-1 text-xs font-bold border-2 ${
                          active
                            ? 'border-[#181615] bg-[#F4A900] text-[#181615] shadow-[2px_2px_0px_#181615]'
                            : 'border-[#181615]/30 dark:border-[#49423A] text-[#575049] dark:text-[#B8AFA3]'
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold uppercase tracking-wider">Ordered Steps</label>
                  <button
                    type="button"
                    onClick={addStepField}
                    className="text-xs font-bold text-[#0E8A5E] dark:text-[#5CD6A9] hover:underline"
                  >
                    + Add Step
                  </button>
                </div>
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {steps.map((st, idx) => (
                    <div key={st.id} className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-[#575049] w-4 tabular-nums">{idx + 1}.</span>
                      <input
                        value={st.title}
                        onChange={(e) => updateStepField(idx, { title: e.target.value })}
                        placeholder="Step description"
                        className="flex-1 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-2.5 py-1.5 text-xs font-medium text-[#181615] dark:text-[#F7F2E8]"
                      />
                      <input
                        type="number"
                        min={1}
                        max={240}
                        value={st.durationMinutes}
                        onChange={(e) => updateStepField(idx, { durationMinutes: Number(e.target.value) })}
                        className="w-16 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-2 py-1.5 text-xs font-mono font-bold text-[#181615] dark:text-[#F7F2E8] tabular-nums"
                        title="Duration in minutes"
                      />
                      {habits.length > 0 && (
                        <select
                          value={st.linkedHabitId || ''}
                          onChange={(e) => updateStepField(idx, { linkedHabitId: e.target.value || undefined })}
                          className="w-28 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-2 py-1.5 text-xs font-medium text-[#181615] dark:text-[#F7F2E8]"
                        >
                          <option value="">No habit link</option>
                          {habits.map((h) => (
                            <option key={h.id} value={h.id}>
                              {h.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        type="button"
                        onClick={() => moveStepField(idx, -1)}
                        className="p-1 text-[#575049] hover:text-[#181615]"
                        aria-label="Move up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveStepField(idx, 1)}
                        className="p-1 text-[#575049] hover:text-[#181615]"
                        aria-label="Move down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeStepField(idx)}
                        className="p-1 text-[#575049] hover:text-[#EA4C2B]"
                        aria-label="Remove step"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-4 py-2 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#0E8A5E] hover:bg-[#0A6E4A] px-5 py-2 text-xs font-bold text-white max-btn disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editing ? 'Save Routine' : 'Create Routine'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
