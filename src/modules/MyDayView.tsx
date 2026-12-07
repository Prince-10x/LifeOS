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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#181615] dark:text-[#F7F2E8]">My Day</h1>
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
            className="flex-1 sm:w-72 px-3.5 py-2 text-sm font-medium bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A] rounded-xl text-[#181615] dark:text-[#F7F2E8]"
          />
          <button
            type="submit"
            className="px-4 py-2 text-xs font-bold text-white bg-[#2446F5] hover:bg-[#1B36C7] max-btn rounded-xl flex items-center gap-1.5 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Tasks Column */}
        <section className={`lg:col-span-7 rounded-2xl p-5 ${cardSurface}`}>
          <div className="flex items-center justify-between mb-4 pb-2.5 border-b-2 border-[#181615]/10 dark:border-[#49423A]/60">
            <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">Today's Tasks & Priorities</h2>
            <button
              type="button"
              onClick={() => setActiveModule('tasks')}
              className="text-xs font-bold text-[#2446F5] dark:text-[#93A8FF] hover:underline"
            >
              Manage all tasks
            </button>
          </div>
          {myDayTasks.length === 0 ? (
            <p className="text-xs text-[#575049] dark:text-[#B8AFA3] py-6 text-center">
              Your My Day list is clear. Add a task above or star tasks from the Tasks module.
            </p>
          ) : (
            <ul className="divide-y-2 divide-[#181615]/10 dark:divide-[#49423A]/50">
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
                          t.status === 'Completed' ? 'text-[#0E8A5E]' : 'text-[#575049] dark:text-[#B8AFA3]'
                        }`}
                      />
                    </button>
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-semibold truncate ${
                          t.status === 'Completed'
                            ? 'line-through text-[#575049] dark:text-[#B8AFA3]'
                            : 'text-[#181615] dark:text-[#F7F2E8]'
                        }`}
                      >
                        {t.title}
                      </p>
                      <p className="text-[11px] font-medium text-[#575049] dark:text-[#B8AFA3]">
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
                    className={`p-1.5 rounded-lg border-2 transition-colors ${
                      t.isTopPriority
                        ? 'bg-[#FFF4D6] dark:bg-[#272011] border-[#181615] dark:border-[#49423A] text-[#F4A900]'
                        : 'border-transparent text-[#575049] dark:text-[#B8AFA3] hover:text-[#181615] dark:hover:text-[#F7F2E8]'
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
          <section className={`rounded-2xl p-5 ${cardSurface}`}>
            <div className="flex items-center justify-between mb-3 pb-2.5 border-b-2 border-[#181615]/10 dark:border-[#49423A]/60">
              <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">Habits Due Today</h2>
              <button
                type="button"
                onClick={() => setActiveModule('habits')}
                className="text-xs font-bold text-[#0E8A5E] dark:text-[#5CD6A9] hover:underline"
              >
                All Habits
              </button>
            </div>
            {dueHabits.length === 0 ? (
              <p className="text-xs text-[#575049] dark:text-[#B8AFA3] py-4">No scheduled habits due today.</p>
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
                        className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl border-2 text-left text-xs font-semibold transition-colors ${
                          done
                            ? 'bg-[#E7F8F0] dark:bg-[#12261D] border-[#0E8A5E] text-[#181615] dark:text-[#F7F2E8]'
                            : 'bg-[#FAF5EA] dark:bg-[#141210] border-[#181615]/25 dark:border-[#49423A] text-[#181615] dark:text-[#F7F2E8] hover:border-[#181615]'
                        }`}
                      >
                        <span className={done ? 'line-through opacity-75' : ''}>
                          {h.name}
                        </span>
                        <span className={done ? 'text-[#0E8A5E] dark:text-[#5CD6A9] font-bold' : 'text-[#2446F5] dark:text-[#93A8FF] font-bold'}>
                          {done ? 'Done' : `${h.targetValue} ${h.measurementUnit || ''}`}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className={`rounded-2xl p-5 ${cardSurface}`}>
            <div className="flex items-center justify-between mb-3 pb-2.5 border-b-2 border-[#181615]/10 dark:border-[#49423A]/60">
              <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">Today's Schedule & Routines</h2>
              <button
                type="button"
                onClick={() => setActiveModule('calendar')}
                className="text-xs font-bold text-[#2446F5] dark:text-[#93A8FF] hover:underline"
              >
                Calendar
              </button>
            </div>
            {todayEvents.length === 0 && todayRoutines.length === 0 ? (
              <p className="text-xs text-[#575049] dark:text-[#B8AFA3] py-3">Nothing scheduled on your calendar today.</p>
            ) : (
              <div className="space-y-2.5 text-xs">
                {todayEvents.map((ev) => (
                  <div key={ev.id} className="flex items-center gap-2.5 p-2 rounded-lg bg-[#FAF5EA] dark:bg-[#141210] border border-[#181615]/20 dark:border-[#49423A]">
                    <Clock className="w-3.5 h-3.5 text-[#2446F5] shrink-0" />
                    <span className="font-mono font-bold tabular-nums text-[#575049] dark:text-[#B8AFA3]">
                      {ev.allDay ? 'All day' : `${ev.startTime || ''}${ev.endTime ? `–${ev.endTime}` : ''}`}
                    </span>
                    <span className="font-medium text-[#181615] dark:text-[#F7F2E8] truncate">{ev.title}</span>
                  </div>
                ))}
                {todayRoutines.map((r) => (
                  <div key={r.id} className="flex items-center justify-between pt-2 border-t-2 border-[#181615]/10 dark:border-[#49423A]/60">
                    <span className="text-[#181615] dark:text-[#F7F2E8] font-bold">{r.name}</span>
                    <button
                      type="button"
                      onClick={() => setActiveModule('routines')}
                      className="font-bold text-[#2446F5] dark:text-[#93A8FF] hover:underline"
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
