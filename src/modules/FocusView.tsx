import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  Trash2,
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
import { deleteRecord } from '../services/lifeosService';
import { addDays, toDateKey } from '../utils/lifeosLogic';
import { getMaxCardSurface, MAX_JEWEL_WASHES } from '../utils/themeStyles';

export function FocusView() {
  const {
    user,
    preferences,
    timer,
    startTimer,
    pauseTimer,
    resetTimer,
    setTimerLink,
    logDistraction,
    completeFocusEarly,
    focusSessions,
    tasks,
    goals,
    projects,
    learningSubjects,
    notify,
  } = useLifeOS();

  const [customFocusMin, setCustomFocusMin] = useState(timer.focusMinutes);
  const [customBreakMin, setCustomBreakMin] = useState(timer.breakMinutes);

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const mins = Math.floor(timer.remainingSeconds / 60);
  const secs = timer.remainingSeconds % 60;
  const formattedClock = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const totalSec = (timer.isBreak ? timer.breakMinutes : timer.focusMinutes) * 60;
  const progressPct = totalSec > 0 ? Math.round(((totalSec - timer.remainingSeconds) / totalSec) * 100) : 0;

  const todayKey = toDateKey();

  const linkOptions = useMemo(() => {
    if (timer.linkedType === 'task') {
      return tasks.filter((t) => !t.archived && t.status !== 'Completed').map((t) => ({ id: t.id, label: t.title }));
    }
    if (timer.linkedType === 'goal') {
      return goals.filter((g) => g.status === 'active').map((g) => ({ id: g.id, label: g.title }));
    }
    if (timer.linkedType === 'project') {
      return projects.filter((p) => !p.archived).map((p) => ({ id: p.id, label: p.name }));
    }
    if (timer.linkedType === 'study') {
      return learningSubjects.map((s) => ({ id: s.id, label: s.title }));
    }
    return [];
  }, [timer.linkedType, tasks, goals, projects, learningSubjects]);

  const weeklyChartData = useMemo(() => {
    const arr: { day: string; minutes: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const dk = addDays(todayKey, -i);
      const minsDay = focusSessions
        .filter((s) => s.dateKey === dk)
        .reduce((sum, s) => sum + s.actualMinutes, 0);
      arr.push({ day: dk.slice(5), minutes: minsDay });
    }
    return arr;
  }, [focusSessions, todayKey]);

  const totalFocusMinutes = useMemo(
    () => focusSessions.reduce((s, f) => s + f.actualMinutes, 0),
    [focusSessions]
  );
  const todayFocusMinutes = useMemo(
    () => focusSessions.filter((s) => s.dateKey === todayKey).reduce((s, f) => s + f.actualMinutes, 0),
    [focusSessions, todayKey]
  );

  const sortedSessions = useMemo(
    () => [...focusSessions].sort((a, b) => b.dateKey.localeCompare(a.dateKey)).slice(0, 20),
    [focusSessions]
  );

  const handleDeleteSession = async (id: string) => {
    if (!user) return;
    await deleteRecord(user.uid, 'focus_sessions', id);
    notify('Focus session removed.');
  };

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#181615] dark:text-[#F7F2E8]">Focus & Time Tracking</h1>
        <p className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] mt-0.5">
          Persistent Pomodoro and custom deep-work timer linked to your tasks, goals, projects, and study subjects.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Timer Card */}
        <div className={`${cardSurface} rounded-2xl p-6 lg:col-span-2 flex flex-col justify-between gap-6`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] p-1 rounded-xl">
              <button
                onClick={() => {
                  setCustomFocusMin(25);
                  setCustomBreakMin(5);
                  resetTimer(25, 5, 'pomodoro');
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  timer.mode === 'pomodoro'
                    ? 'bg-[#F4A900] text-[#181615] border-2 border-[#181615] shadow-[2px_2px_0px_#181615]'
                    : 'text-[#575049] dark:text-[#B8AFA3]'
                }`}
              >
                Pomodoro (25 / 5)
              </button>
              <button
                onClick={() => resetTimer(customFocusMin, customBreakMin, 'custom')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  timer.mode === 'custom'
                    ? 'bg-[#F4A900] text-[#181615] border-2 border-[#181615] shadow-[2px_2px_0px_#181615]'
                    : 'text-[#575049] dark:text-[#B8AFA3]'
                }`}
              >
                Custom Timer
              </button>
            </div>
            <span className="text-xs font-mono font-bold text-[#2446F5] dark:text-[#93A8FF]">
              {timer.isBreak ? 'Break Interval' : 'Focus Interval'} · Distractions: {timer.distractions}
            </span>
          </div>

          {/* Clock */}
          <div className="text-center py-5 px-4 rounded-2xl bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A]">
            <div className="font-mono text-6xl sm:text-7xl font-extrabold tracking-tight text-[#181615] dark:text-[#F7F2E8] tabular-nums">
              {formattedClock}
            </div>
            {timer.linkedTitle && (
              <p className="mt-2 text-xs font-bold text-[#2446F5] dark:text-[#93A8FF]">
                Linked {timer.linkedType}: {timer.linkedTitle}
              </p>
            )}
            <div className="mx-auto mt-5 h-3 w-full max-w-md rounded-full bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A] overflow-hidden">
              <div
                className="h-full transition-all duration-500"
                style={{
                  width: `${Math.min(100, Math.max(0, progressPct))}%`,
                  backgroundColor: timer.isBreak ? '#0E8A5E' : '#2446F5',
                }}
              />
            </div>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            {!timer.running ? (
              <button
                onClick={startTimer}
                className="inline-flex items-center gap-2 rounded-xl bg-[#2446F5] hover:bg-[#1B36C7] px-6 py-2.5 text-sm font-bold text-white max-btn"
              >
                <Play className="h-4 w-4" />
                Start Focus
              </button>
            ) : (
              <button
                onClick={pauseTimer}
                className="inline-flex items-center gap-2 rounded-xl bg-[#F4A900] hover:bg-[#D99500] px-6 py-2.5 text-sm font-bold text-[#181615] max-btn"
              >
                <Pause className="h-4 w-4" />
                Pause
              </button>
            )}
            <button
              onClick={() => resetTimer()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#FFFDF8] dark:bg-[#1C1917] px-4 py-2.5 text-sm font-bold text-[#181615] dark:text-[#F7F2E8] max-btn"
            >
              <RotateCcw className="h-4 w-4" />
              Reset
            </button>
            <button
              onClick={logDistraction}
              className="inline-flex items-center gap-2 rounded-xl bg-[#FFEBE5] dark:bg-[#2B1713] px-4 py-2.5 text-sm font-bold text-[#EA4C2B] dark:text-[#FF957E] max-btn"
            >
              <AlertCircle className="h-4 w-4" />
              Log Distraction
            </button>
            {!timer.isBreak && timer.remainingSeconds < timer.focusMinutes * 60 && (
              <button
                onClick={completeFocusEarly}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0E8A5E] hover:bg-[#0A6E4A] px-4 py-2.5 text-sm font-bold text-white max-btn"
              >
                <CheckCircle2 className="h-4 w-4" />
                Finish & Save
              </button>
            )}
          </div>

          {/* Custom Config & Linking */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t-2 border-[#181615]/10 dark:border-[#49423A]/60 pt-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#575049] dark:text-[#B8AFA3] mb-1">Focus / Break (min)</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={customFocusMin}
                  onChange={(e) => setCustomFocusMin(Math.max(1, Number(e.target.value)))}
                  className="w-20 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-2.5 py-1.5 text-sm font-mono font-bold tabular-nums"
                />
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={customBreakMin}
                  onChange={(e) => setCustomBreakMin(Math.max(1, Number(e.target.value)))}
                  className="w-20 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-2.5 py-1.5 text-sm font-mono font-bold tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => resetTimer(customFocusMin, customBreakMin, 'custom')}
                  className="rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FFF4D6] dark:bg-[#272011] px-2.5 py-1.5 text-xs font-bold"
                >
                  Apply
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#575049] dark:text-[#B8AFA3] mb-1">Link To</label>
              <select
                value={timer.linkedType}
                onChange={(e) =>
                  setTimerLink(e.target.value as typeof timer.linkedType, undefined, undefined)
                }
                className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-1.5 text-sm font-medium capitalize"
              >
                <option value="general">General Focus</option>
                <option value="task">Task</option>
                <option value="goal">Goal</option>
                <option value="project">Project</option>
                <option value="study">Learning Subject</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#575049] dark:text-[#B8AFA3] mb-1">Linked Item</label>
              <select
                disabled={timer.linkedType === 'general'}
                value={timer.linkedId || ''}
                onChange={(e) => {
                  const found = linkOptions.find((o) => o.id === e.target.value);
                  setTimerLink(timer.linkedType, found?.id, found?.label);
                }}
                className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-1.5 text-sm font-medium disabled:opacity-50"
              >
                <option value="">{timer.linkedType === 'general' ? 'None' : 'Select item...'}</option>
                {linkOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Summary & Weekly Chart */}
        <div className="space-y-4">
          <div className={`${cardSurface} rounded-2xl p-5 space-y-3`}>
            <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">Focus Totals</h2>
            <div className="grid grid-cols-2 gap-3">
              <div className={`p-3 rounded-xl border-2 border-[#181615] dark:border-[#49423A] ${MAX_JEWEL_WASHES[0]}`}>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#2446F5] dark:text-[#93A8FF]">Today</div>
                <div className="font-display text-2xl font-extrabold text-[#181615] dark:text-[#F7F2E8] tabular-nums mt-0.5">{todayFocusMinutes}m</div>
              </div>
              <div className={`p-3 rounded-xl border-2 border-[#181615] dark:border-[#49423A] ${MAX_JEWEL_WASHES[2]}`}>
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#0E8A5E] dark:text-[#5CD6A9]">All-Time</div>
                <div className="font-display text-2xl font-extrabold text-[#181615] dark:text-[#F7F2E8] tabular-nums mt-0.5">
                  {Math.round((totalFocusMinutes / 60) * 10) / 10}h
                </div>
              </div>
            </div>
            <div className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] tabular-nums">
              {focusSessions.length} completed sessions recorded
            </div>
          </div>

          <div className={`${cardSurface} rounded-2xl p-5`}>
            <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8] mb-3">Last 7 Days (minutes)</h2>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weeklyChartData}>
                  <XAxis dataKey="day" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11 }} width={30} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="minutes" fill="#2446F5" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* Session History */}
      <div className={`${cardSurface} rounded-2xl p-5`}>
        <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8] mb-3">Session History</h2>
        {sortedSessions.length === 0 ? (
          <p className="text-sm text-[#575049] dark:text-[#B8AFA3] py-6 text-center">
            No focus sessions logged yet. Start a session above to track your deep work.
          </p>
        ) : (
          <div className="divide-y-2 divide-[#181615]/10 dark:divide-[#49423A]/60">
            {sortedSessions.map((s) => (
              <div key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                <div>
                  <div className="font-bold text-[#181615] dark:text-[#F7F2E8]">
                    {s.linkedTitle ? `${s.linkedType}: ${s.linkedTitle}` : `${s.mode} Focus Session`}
                  </div>
                  <div className="text-xs font-mono font-medium text-[#575049] dark:text-[#B8AFA3] tabular-nums">
                    {s.dateKey} · {s.actualMinutes} / {s.plannedMinutes} min · {s.distractions} distractions
                  </div>
                </div>
                <button
                  onClick={() => handleDeleteSession(s.id)}
                  className="p-1.5 text-[#575049] hover:text-[#EA4C2B]"
                  aria-label="Delete session"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
