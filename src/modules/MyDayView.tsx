import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Plus, Star } from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { createRecord, makeId, updateRecord } from '../services/lifeosService';
import { isHabitDueOnDate, toDateKey } from '../utils/lifeosLogic';
import { getMaxCardSurface } from '../utils/themeStyles';

export function MyDayView() {
  const {
    user,
    preferences,
    tasks,
    habits,
    habitLogs,
    routines,
    calendarEvents,
    toggleTaskStatus,
    toggleHabitCheckIn,
    setActiveModule,
    notify,
  } = useLifeOS();

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const [quickTask, setQuickTask] = useState('');
  const todayKey = toDateKey();

  const myDayTasks = useMemo(
    () =>
      tasks.filter(
        (t) =>
          !t.archived &&
          t.status !== 'Cancelled' &&
          (t.isMyDay || t.dueDate === todayKey || t.isTopPriority)
      ),
    [tasks, todayKey]
  );

  const dueHabits = useMemo(
    () => habits.filter((h) => h.status === 'active' && isHabitDueOnDate(h, todayKey)),
    [habits, todayKey]
  );

  const todayDow = new Date().getDay();
  const todayRoutines = useMemo(
    () =>
      routines.filter(
        (r) => !r.scheduleDays || r.scheduleDays.length === 0 || r.scheduleDays.includes(todayDow)
      ),
    [routines, todayDow]
  );

  const todayEvents = useMemo(
    () =>
      calendarEvents
        .filter((e) => e.date === todayKey)
        .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || '')),
    [calendarEvents, todayKey]
  );

  async function handleAddMyDayTask(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !quickTask.trim()) return;
    await createRecord(user.uid, 'tasks', makeId('tsk'), {
      title: quickTask.trim(),
      priority: 'Medium',
      status: 'Not Started',
      dueDate: todayKey,
      isMyDay: true,
      recurrence: 'none',
      archived: false,
      category: 'Personal',
    });
    setQuickTask('');
    notify('Added to My Day.');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--neu-hairline)]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--lifeos-ink)]">My Day</h1>
          <p className="text-xs font-bold text-[#2446F5] dark:text-[#93A8FF] mt-0.5 font-mono tabular-nums">
            {todayKey} · Focused execution view
          </p>
        </div>
        <form onSubmit={handleAddMyDayTask} className="flex gap-2.5 w-full sm:w-auto">
          <input
            type="text"
            value={quickTask}
            onChange={(e) => setQuickTask(e.target.value)}
            placeholder="Add a task for today..."
            aria-label="Add task for today"
            className="flex-1 sm:w-72 px-3.5 py-2 text-sm font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] placeholder:text-[var(--lifeos-muted)] outline-none"
          />
          <button
            type="submit"
            className="px-4 py-2 text-xs font-bold text-white bg-[#2446F5] hover:bg-[#1B36C7] max-btn rounded-xl flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Tasks Column */}
        <section className={`lg:col-span-7 rounded-3xl p-5 ${cardSurface}`}>
          <div className="flex items-center justify-between mb-4 pb-2.5 border-b border-[var(--neu-hairline)]">
            <h2 className="font-display text-base font-bold text-[var(--lifeos-ink)]">Today's Tasks & Priorities</h2>
            <button
              type="button"
              onClick={() => setActiveModule('tasks')}
              className="text-xs font-bold text-[#2446F5] dark:text-[#93A8FF] hover:underline whitespace-nowrap shrink-0"
            >
              Manage all tasks
            </button>
          </div>
          {myDayTasks.length === 0 ? (
            <p className="text-xs text-[var(--lifeos-muted)] py-6 text-center">
              Your My Day list is clear. Add a task above or star tasks from the Tasks module.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--neu-hairline)]">
              {myDayTasks.map((t) => (
                <li key={t.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => toggleTaskStatus(t)}
                      aria-label={`Toggle ${t.title}`}
                      className="shrink-0"
                    >
                      <CheckCircle2
                        className={`w-4 h-4 ${
                          t.status === 'Completed' ? 'text-[#0E8A5E]' : 'text-[var(--lifeos-muted)]'
                        }`}
                      />
                    </button>
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-semibold truncate ${
                          t.status === 'Completed'
                            ? 'line-through text-[var(--lifeos-muted)]'
                            : 'text-[var(--lifeos-ink)]'
                        }`}
                      >
                        {t.title}
                      </p>
                      <p className="text-[11px] font-medium text-[var(--lifeos-muted)]">
                        {t.priority} {t.category ? `· ${t.category}` : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      user &&
                      updateRecord(user.uid, 'tasks', t.id, { isTopPriority: !t.isTopPriority })
                    }
                    aria-label={`Mark ${t.title} top priority`}
                    className={`p-1.5 rounded-xl transition-all ${
                      t.isTopPriority
                        ? 'max-card-flat bg-[#FFF4D6] dark:bg-[#272011] text-[#D99300] dark:text-[#F4A900]'
                        : 'text-[var(--lifeos-muted)] hover:text-[var(--lifeos-ink)]'
                    }`}
                  >
                    <Star className="w-4 h-4" fill={t.isTopPriority ? 'currentColor' : 'none'} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Habits, Routines & Schedule Column */}
        <div className="lg:col-span-5 space-y-6">
          <section className={`rounded-3xl p-5 ${cardSurface}`}>
            <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-[var(--neu-hairline)]">
              <h2 className="font-display text-base font-bold text-[var(--lifeos-ink)]">Habits Due Today</h2>
              <button
                type="button"
                onClick={() => setActiveModule('habits')}
                className="text-xs font-bold text-[#0E8A5E] dark:text-[#5CD6A9] hover:underline whitespace-nowrap shrink-0"
              >
                All Habits
              </button>
            </div>
            {dueHabits.length === 0 ? (
              <p className="text-xs text-[var(--lifeos-muted)] py-4">No scheduled habits due today.</p>
            ) : (
              <ul className="space-y-2">
                {dueHabits.map((h) => {
                  const done = habitLogs.some(
                    (l) => l.habitId === h.id && l.dateKey === todayKey && l.completed
                  );
                  return (
                    <li key={h.id}>
                      <button
                        type="button"
                        onClick={() => toggleHabitCheckIn(h, todayKey)}
                        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-2xl text-left text-xs font-semibold transition-all ${
                          done
                            ? 'max-card-flat bg-[#E7F8F0] dark:bg-[#12261D] text-[var(--lifeos-ink)]'
                            : 'neu-inset text-[var(--lifeos-ink)] hover:opacity-90'
                        }`}
                      >
                        <span className={done ? 'line-through opacity-75' : ''}>
                          {h.name}
                        </span>
                        <span className={`tabular-nums ${done ? 'text-[#0E8A5E] dark:text-[#5CD6A9] font-bold' : 'text-[#2446F5] dark:text-[#93A8FF] font-bold'}`}>
                          {done ? 'Done' : `${h.targetValue} ${h.measurementUnit || ''}`}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className={`rounded-3xl p-5 ${cardSurface}`}>
            <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-[var(--neu-hairline)]">
              <h2 className="font-display text-base font-bold text-[var(--lifeos-ink)]">Today's Schedule & Routines</h2>
              <button
                type="button"
                onClick={() => setActiveModule('calendar')}
                className="text-xs font-bold text-[#2446F5] dark:text-[#93A8FF] hover:underline whitespace-nowrap shrink-0"
              >
                Calendar
              </button>
            </div>
            {todayEvents.length === 0 && todayRoutines.length === 0 ? (
              <p className="text-xs text-[var(--lifeos-muted)] py-3">Nothing scheduled on your calendar today.</p>
            ) : (
              <div className="space-y-2.5 text-xs">
                {todayEvents.map((ev) => (
                  <div key={ev.id} className="flex items-center gap-2.5 p-2.5 rounded-xl neu-inset">
                    <Clock className="w-3.5 h-3.5 text-[#2446F5] shrink-0" />
                    <span className="font-mono font-bold tabular-nums text-[var(--lifeos-muted)]">
                      {ev.allDay ? 'All day' : `${ev.startTime || ''}${ev.endTime ? `–${ev.endTime}` : ''}`}
                    </span>
                    <span className="font-medium text-[var(--lifeos-ink)] truncate">{ev.title}</span>
                  </div>
                ))}
                {todayRoutines.map((r) => (
                  <div key={r.id} className="flex items-center justify-between pt-2 border-t border-[var(--neu-hairline)]">
                    <span className="text-[var(--lifeos-ink)] font-bold">{r.name}</span>
                    <button
                      type="button"
                      onClick={() => setActiveModule('routines')}
                      className="font-bold text-[#2446F5] dark:text-[#93A8FF] hover:underline whitespace-nowrap shrink-0"
                    >
                      Run ({r.steps.length} steps)
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
