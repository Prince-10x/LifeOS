import React, { useMemo, useState } from 'react';
import { Activity, Edit3, Plus, Trash2, Trophy, X } from 'lucide-react';
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLifeOS } from '../context/LifeOSContext';
import { createRecord, deleteRecord, makeId, updateRecord } from '../services/lifeosService';
import type { FitnessWorkout } from '../types/lifeos';
import { addDays, computeFitnessPRs, toDateKey } from '../utils/lifeosLogic';
import { getMaxCardSurface, MAX_JEWEL_WASHES } from '../utils/themeStyles';

const ACTIVITY_TYPES: FitnessWorkout['activityType'][] = [
  'running',
  'walking',
  'strength',
  'cycling',
  'swimming',
  'mobility',
  'other',
];

export function FitnessView() {
  const { user, preferences, workouts, notify } = useLifeOS();
  const [filterType, setFilterType] = useState<string>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<FitnessWorkout | null>(null);

  const [activityType, setActivityType] = useState<FitnessWorkout['activityType']>('running');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(toDateKey());
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [distanceKm, setDistanceKm] = useState('');
  const [sets, setSets] = useState('');
  const [reps, setReps] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const openCreate = () => {
    setEditing(null);
    setActivityType('running');
    setTitle('');
    setDate(toDateKey());
    setDurationMinutes(30);
    setDistanceKm('');
    setSets('');
    setReps('');
    setWeightKg('');
    setNotes('');
    setModalOpen(true);
  };

  const openEdit = (w: FitnessWorkout) => {
    setEditing(w);
    setActivityType(w.activityType);
    setTitle(w.title);
    setDate(w.date);
    setDurationMinutes(w.durationMinutes);
    setDistanceKm(w.distanceKm !== undefined ? String(w.distanceKm) : '');
    setSets(w.sets !== undefined ? String(w.sets) : '');
    setReps(w.reps !== undefined ? String(w.reps) : '');
    setWeightKg(w.weightKg !== undefined ? String(w.weightKg) : '');
    setNotes(w.notes || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim()) return;
    setSaving(true);
    try {
      const payload: Omit<FitnessWorkout, 'id' | 'ownerId'> = {
        activityType,
        title: title.trim(),
        date,
        durationMinutes: Math.max(1, Number(durationMinutes) || 1),
        distanceKm: distanceKm !== '' ? Number(distanceKm) : undefined,
        sets: sets !== '' ? Number(sets) : undefined,
        reps: reps !== '' ? Number(reps) : undefined,
        weightKg: weightKg !== '' ? Number(weightKg) : undefined,
        notes: notes.trim() || undefined,
      };
      if (editing) {
        await updateRecord(user.uid, 'fitness_workouts', editing.id, payload);
        notify('Workout updated.');
      } else {
        await createRecord(user.uid, 'fitness_workouts', makeId('fit'), payload);
        notify('Workout logged.');
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!user) return;
    await deleteRecord(user.uid, 'fitness_workouts', id);
    notify('Workout deleted.');
  };

  const todayKey = toDateKey();
  const prs = useMemo(() => computeFitnessPRs(workouts, todayKey), [workouts, todayKey]);

  const weeklyChartData = useMemo(() => {
    const out: { day: string; minutes: number; km: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const dk = addDays(todayKey, -i);
      const dayWorkouts = workouts.filter((w) => w.date === dk);
      out.push({
        day: dk.slice(5),
        minutes: dayWorkouts.reduce((s, w) => s + w.durationMinutes, 0),
        km: Number(dayWorkouts.reduce((s, w) => s + (w.distanceKm || 0), 0).toFixed(2)),
      });
    }
    return out;
  }, [workouts, todayKey]);

  const filteredWorkouts = useMemo(
    () =>
      workouts
        .filter((w) => filterType === 'All' || w.activityType === filterType)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [workouts, filterType]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#181615] dark:text-[#F7F2E8]">Fitness & Health</h1>
          <p className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] mt-0.5">
            Log workouts, distances, strength sets, and view real personal records calculated from your logs.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E8A5E] hover:bg-[#0A6E4A] px-4 py-2 text-xs font-bold text-white max-btn"
        >
          <Plus className="h-3.5 w-3.5" />
          Log Workout
        </button>
      </div>

      {/* Real Computed Metrics & PRs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className={`rounded-2xl p-4 border-2 border-[#181615] dark:border-[#49423A] shadow-[3px_3px_0px_#181615] dark:shadow-[3px_3px_0px_#000000] ${MAX_JEWEL_WASHES[2]}`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#0E8A5E] dark:text-[#5CD6A9]">Weekly Active Minutes</div>
          <div className="font-display text-2xl font-extrabold text-[#181615] dark:text-[#F7F2E8] mt-1 tabular-nums">{prs.weeklyMinutes} min</div>
          <div className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] mt-1 tabular-nums">{prs.weeklyDistanceKm} km this week</div>
        </div>
        <div className={`rounded-2xl p-4 border-2 border-[#181615] dark:border-[#49423A] shadow-[3px_3px_0px_#181615] dark:shadow-[3px_3px_0px_#000000] ${MAX_JEWEL_WASHES[1]}`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#9A6500] dark:text-[#F4A900] flex items-center gap-1">
            <Trophy className="h-3.5 w-3.5" /> Longest Run
          </div>
          <div className="font-display text-2xl font-extrabold text-[#181615] dark:text-[#F7F2E8] mt-1 tabular-nums">
            {prs.longestRunKm > 0 ? `${prs.longestRunKm} km` : '—'}
          </div>
          <div className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] mt-1 tabular-nums">
            {prs.bestPaceMinPerKm !== null ? `Best pace: ${prs.bestPaceMinPerKm} min/km` : 'Log a run with distance'}
          </div>
        </div>
        <div className={`rounded-2xl p-4 border-2 border-[#181615] dark:border-[#49423A] shadow-[3px_3px_0px_#181615] dark:shadow-[3px_3px_0px_#000000] ${MAX_JEWEL_WASHES[0]}`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#2446F5] dark:text-[#93A8FF]">Longest Session</div>
          <div className="font-display text-2xl font-extrabold text-[#181615] dark:text-[#F7F2E8] mt-1 tabular-nums">
            {prs.longestDurationMin > 0 ? `${prs.longestDurationMin} min` : '—'}
          </div>
          <div className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] mt-1 tabular-nums">{prs.totalWorkouts} total workouts</div>
        </div>
        <div className={`rounded-2xl p-4 border-2 border-[#181615] dark:border-[#49423A] shadow-[3px_3px_0px_#181615] dark:shadow-[3px_3px_0px_#000000] ${MAX_JEWEL_WASHES[3]}`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#EA4C2B] dark:text-[#FF957E]">Peak Lift Recorded</div>
          <div className="font-display text-2xl font-extrabold text-[#181615] dark:text-[#F7F2E8] mt-1 tabular-nums">
            {prs.maxWeightKg > 0 ? `${prs.maxWeightKg} kg` : '—'}
          </div>
          <div className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] mt-1">From strength logs</div>
        </div>
      </div>

      {/* Chart + History */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className={`${cardSurface} rounded-2xl p-5`}>
          <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8] mb-3">7-Day Workout Volume (min)</h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyChartData}>
                <XAxis dataKey="day" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11 }} width={32} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="minutes" fill="#0E8A5E" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={`${cardSurface} rounded-2xl p-5 lg:col-span-2`}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b-2 border-[#181615]/10 dark:border-[#49423A]/60">
            <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">Workout Log</h2>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-1.5 text-xs font-bold capitalize"
            >
              <option value="All">All Activities</option>
              {ACTIVITY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          {filteredWorkouts.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#575049] dark:text-[#B8AFA3]">
              No workouts logged yet. Click &ldquo;Log Workout&rdquo; to record your first session.
            </div>
          ) : (
            <div className="divide-y-2 divide-[#181615]/10 dark:divide-[#49423A]/60">
              {filteredWorkouts.map((w) => (
                <div key={w.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <Activity className="h-4 w-4 text-[#0E8A5E] mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#181615] dark:text-[#F7F2E8] truncate">{w.title}</div>
                      <div className="text-xs font-mono font-medium text-[#575049] dark:text-[#B8AFA3] tabular-nums capitalize">
                        {w.activityType} · {w.date} · {w.durationMinutes} min
                        {w.distanceKm ? ` · ${w.distanceKm} km` : ''}
                        {w.sets && w.reps ? ` · ${w.sets}×${w.reps}` : ''}
                        {w.weightKg ? ` @ ${w.weightKg} kg` : ''}
                      </div>
                      {w.notes && <p className="text-xs text-[#575049] dark:text-[#B8AFA3] mt-0.5">{w.notes}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button onClick={() => openEdit(w)} className="p-1.5 text-[#575049] hover:text-[#181615] dark:text-[#B8AFA3] dark:hover:text-[#F7F2E8]">
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button onClick={() => handleDelete(w.id)} className="p-1.5 text-[#575049] hover:text-[#EA4C2B]">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#181615]/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-[#FFFDF8] dark:bg-[#1C1917] max-card">
            <div className="flex items-center justify-between px-6 py-4 bg-[#E7F8F0] dark:bg-[#12261D] border-b-2 border-[#181615] dark:border-[#49423A]">
              <h2 className="font-display text-lg font-bold text-[#181615] dark:text-[#F7F2E8]">
                {editing ? 'Edit Workout' : 'Log Workout'}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Activity</label>
                  <select
                    value={activityType}
                    onChange={(e) => setActivityType(e.target.value as FitnessWorkout['activityType'])}
                    className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-medium capitalize"
                  >
                    {ACTIVITY_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Workout Title</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="5K Tempo Run / Upper Body Strength"
                  className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Duration (min)</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-mono font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Distance (km, optional)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={distanceKm}
                    onChange={(e) => setDistanceKm(e.target.value)}
                    className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-mono font-bold tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Sets</label>
                  <input
                    type="number"
                    min={0}
                    value={sets}
                    onChange={(e) => setSets(e.target.value)}
                    className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-mono font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Reps</label>
                  <input
                    type="number"
                    min={0}
                    value={reps}
                    onChange={(e) => setReps(e.target.value)}
                    className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-mono font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Weight (kg)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-mono font-bold tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-medium"
                />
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
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Log Workout'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
