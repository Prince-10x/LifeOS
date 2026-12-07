import React, { useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { createRecord, deleteRecord, makeId, updateRecord } from '../services/lifeosService';
import type { CalendarEvent } from '../types/lifeos';
import { addDays, parseDateKey, toDateKey } from '../utils/lifeosLogic';
import { getMaxCardSurface } from '../utils/themeStyles';

type CalViewMode = 'month' | 'week' | 'day' | 'agenda';

const EVENT_TYPES: CalendarEvent['eventType'][] = [
  'event',
  'timeblock',
  'meeting' as never,
  'deadline',
  'reminder',
  'study',
  'workout',
  'appointment',
  'routine',
].filter((x) => x !== 'meeting') as CalendarEvent['eventType'][];

const EVENT_TYPE_COLORS: Record<CalendarEvent['eventType'], string> = {
  event: '#2446F5',
  deadline: '#EA4C2B',
  reminder: '#F4A900',
  study: '#4F46E5',
  workout: '#0E8A5E',
  appointment: '#0284C7',
  timeblock: '#7C2AE8',
  routine: '#0D9488',
};

export function CalendarView() {
  const { user, preferences, calendarEvents, tasks, toggleTaskStatus, notify } = useLifeOS();
  const [viewMode, setViewMode] = useState<CalViewMode>('month');
  const [focusDateKey, setFocusDateKey] = useState<string>(toDateKey());
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CalendarEvent | null>(null);

  const [title, setTitle] = useState('');
  const [eventType, setEventType] = useState<CalendarEvent['eventType']>('event');
  const [date, setDate] = useState(toDateKey());
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [allDay, setAllDay] = useState(false);
  const [recurrence, setRecurrence] = useState<CalendarEvent['recurrence']>('none');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const openCreateModal = (defaultDate?: string) => {
    setEditing(null);
    setTitle('');
    setEventType('event');
    setDate(defaultDate || focusDateKey);
    setStartTime('09:00');
    setEndTime('10:00');
    setAllDay(false);
    setRecurrence('none');
    setDescription('');
    setModalOpen(true);
  };

  const openEditModal = (ev: CalendarEvent) => {
    setEditing(ev);
    setTitle(ev.title);
    setEventType(ev.eventType);
    setDate(ev.date);
    setStartTime(ev.startTime || '09:00');
    setEndTime(ev.endTime || '10:00');
    setAllDay(ev.allDay);
    setRecurrence(ev.recurrence || 'none');
    setDescription(ev.description || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !title.trim()) return;
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        eventType,
        date,
        startTime: allDay ? '' : startTime,
        endTime: allDay ? '' : endTime,
        allDay,
        recurrence,
        description: description.trim(),
        color: EVENT_TYPE_COLORS[eventType] || preferences.accentColor || '#2563eb',
      };
      if (editing) {
        await updateRecord(user.uid, 'calendar_events', editing.id, payload);
        notify('Event updated.');
      } else {
        await createRecord(user.uid, 'calendar_events', makeId('evt'), payload);
        notify('Event scheduled.');
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (ev: CalendarEvent) => {
    if (!user) return;
    await deleteRecord(user.uid, 'calendar_events', ev.id);
    notify('Event deleted.');
  };

  const moveEventDate = async (ev: CalendarEvent, deltaDays: number) => {
    if (!user) return;
    const nextDate = addDays(ev.date, deltaDays);
    await updateRecord(user.uid, 'calendar_events', ev.id, { date: nextDate });
    notify(`Rescheduled "${ev.title}" to ${nextDate}.`);
  };

  const datedTasks = useMemo(
    () => tasks.filter((t) => !t.archived && t.dueDate),
    [tasks]
  );

  // Month grid cells (Sunday-Saturday, 42 cells)
  const monthCells = useMemo(() => {
    const dt = parseDateKey(focusDateKey);
    const firstOfMonth = new Date(dt.getFullYear(), dt.getMonth(), 1);
    const startOffset = firstOfMonth.getDay();
    const gridStart = addDays(toDateKey(firstOfMonth), -startOffset);
    const cells: { dateKey: string; inMonth: boolean }[] = [];
    const targetMonth = dt.getMonth();
    for (let i = 0; i < 42; i++) {
      const dk = addDays(gridStart, i);
      const cellDt = parseDateKey(dk);
      cells.push({ dateKey: dk, inMonth: cellDt.getMonth() === targetMonth });
    }
    return cells;
  }, [focusDateKey]);

  const weekDays = useMemo(() => {
    const dt = parseDateKey(focusDateKey);
    const sunKey = addDays(focusDateKey, -dt.getDay());
    return Array.from({ length: 7 }, (_, i) => addDays(sunKey, i));
  }, [focusDateKey]);

  const agendaItems = useMemo(() => {
    const start = focusDateKey;
    const end = addDays(focusDateKey, 30);
    const rows: {
      id: string;
      kind: 'event' | 'task';
      date: string;
      time?: string;
      title: string;
      subtitle: string;
      color: string;
      rawEvent?: CalendarEvent;
      completed?: boolean;
    }[] = [];

    for (const ev of calendarEvents) {
      if (ev.date >= start && ev.date <= end) {
        rows.push({
          id: ev.id,
          kind: 'event',
          date: ev.date,
          time: ev.allDay ? 'All day' : ev.startTime || '',
          title: ev.title,
          subtitle: `${ev.eventType}${ev.recurrence !== 'none' ? ` · ${ev.recurrence}` : ''}`,
          color: ev.color || EVENT_TYPE_COLORS[ev.eventType] || '#2563eb',
          rawEvent: ev,
        });
      }
    }
    for (const t of datedTasks) {
      if (t.dueDate && t.dueDate >= start && t.dueDate <= end) {
        rows.push({
          id: t.id,
          kind: 'task',
          date: t.dueDate,
          time: t.dueTime || 'Due',
          title: t.title,
          subtitle: `Task · ${t.priority} · ${t.status}`,
          color: t.status === 'Completed' ? '#64748b' : '#2563eb',
          completed: t.status === 'Completed',
        });
      }
    }
    rows.sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
    return rows;
  }, [calendarEvents, datedTasks, focusDateKey]);

  const stepPeriod = (dir: -1 | 1) => {
    if (viewMode === 'month') {
      const dt = parseDateKey(focusDateKey);
      dt.setMonth(dt.getMonth() + dir, 1);
      setFocusDateKey(toDateKey(dt));
    } else if (viewMode === 'week') {
      setFocusDateKey(addDays(focusDateKey, dir * 7));
    } else {
      setFocusDateKey(addDays(focusDateKey, dir));
    }
  };

  const focusDateObj = parseDateKey(focusDateKey);
  const periodLabel =
    viewMode === 'month'
      ? focusDateObj.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
      : viewMode === 'week'
      ? `Week of ${parseDateKey(weekDays[0]).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
      : viewMode === 'day'
      ? focusDateObj.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })
      : `Next 30 days from ${focusDateKey}`;

  const todayKey = toDateKey();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#181615] dark:text-[#F7F2E8]">Calendar & Schedule</h1>
          <p className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] mt-0.5">
            Unified view of scheduled events, time blocks, and task due dates.
          </p>
        </div>
        <button
          onClick={() => openCreateModal()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#2446F5] hover:bg-[#1B36C7] px-4 py-2 text-xs font-bold text-white max-btn"
        >
          <Plus className="h-3.5 w-3.5" />
          New Event
        </button>
      </div>

      {/* Toolbar */}
      <div className={`${cardSurface} rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex items-center gap-2">
          <button
            onClick={() => stepPeriod(-1)}
            className="rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] p-1.5 text-[#181615] dark:text-[#F7F2E8]"
            aria-label="Previous period"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            onClick={() => setFocusDateKey(todayKey)}
            className="rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-1.5 text-xs font-bold text-[#181615] dark:text-[#F7F2E8]"
          >
            Today
          </button>
          <button
            onClick={() => stepPeriod(1)}
            className="rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] p-1.5 text-[#181615] dark:text-[#F7F2E8]"
            aria-label="Next period"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <span className="ml-2 font-display text-sm sm:text-base font-bold text-[#181615] dark:text-[#F7F2E8]">{periodLabel}</span>
        </div>

        <div className="flex items-center gap-1 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] p-1">
          {(['month', 'week', 'day', 'agenda'] as CalViewMode[]).map((m) => (
            <button
              key={m}
              onClick={() => setViewMode(m)}
              className={`rounded-lg px-3 py-1 text-xs font-bold capitalize transition-colors ${
                viewMode === m
                  ? 'bg-[#F4A900] text-[#181615] border-2 border-[#181615] shadow-[2px_2px_0px_#181615]'
                  : 'text-[#575049] dark:text-[#B8AFA3] hover:text-[#181615] dark:hover:text-[#F7F2E8]'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {/* Month View */}
      {viewMode === 'month' && (
        <div className={`${cardSurface} rounded-2xl overflow-hidden`}>
          <div className="grid grid-cols-7 border-b-2 border-[#181615] dark:border-[#49423A] bg-[#FFF4D6] dark:bg-[#272011]">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="px-2 py-2 text-center text-xs font-bold uppercase tracking-wider text-[#181615] dark:text-[#F7F2E8]">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {monthCells.map((cell) => {
              const dayEvents = calendarEvents.filter((e) => e.date === cell.dateKey);
              const dayTasks = datedTasks.filter((t) => t.dueDate === cell.dateKey);
              const isToday = cell.dateKey === todayKey;
              const isSelected = cell.dateKey === focusDateKey;

              return (
                <div
                  key={cell.dateKey}
                  onClick={() => setFocusDateKey(cell.dateKey)}
                  onDoubleClick={() => openCreateModal(cell.dateKey)}
                  className={`min-h-[96px] border-b border-r border-[#181615]/15 dark:border-[#49423A]/60 p-1.5 cursor-pointer transition-colors ${
                    !cell.inMonth ? 'bg-[#FAF5EA]/60 dark:bg-[#141210]/60 opacity-60' : ''
                  } ${isSelected ? 'bg-[#FFF4D6] dark:bg-[#272011]' : ''}`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-lg text-xs font-mono font-bold tabular-nums ${
                        isToday ? 'bg-[#2446F5] text-white border-2 border-[#181615]' : 'text-[#181615] dark:text-[#F7F2E8]'
                      }`}
                    >
                      {Number(cell.dateKey.slice(8))}
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openCreateModal(cell.dateKey);
                      }}
                      className="opacity-0 hover:opacity-100 focus:opacity-100 text-[#575049] hover:text-[#2446F5] p-0.5"
                      title="Add event on this day"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="space-y-1">
                    {dayEvents.slice(0, 2).map((ev) => (
                      <button
                        key={ev.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditModal(ev);
                        }}
                        className="block w-full truncate rounded-md border border-[#181615] px-1.5 py-0.5 text-left text-[11px] font-bold text-white"
                        style={{ backgroundColor: ev.color || EVENT_TYPE_COLORS[ev.eventType] || '#2446F5' }}
                      >
                        {ev.allDay ? '' : `${ev.startTime || ''} `}
                        {ev.title}
                      </button>
                    ))}
                    {dayTasks.slice(0, 2).map((t) => (
                      <div
                        key={t.id}
                        className={`truncate rounded-md border border-[#181615]/40 dark:border-[#49423A] px-1.5 py-0.5 text-[11px] font-medium ${
                          t.status === 'Completed'
                            ? 'line-through opacity-55'
                            : 'text-[#181615] dark:text-[#F7F2E8] bg-[#FAF5EA] dark:bg-[#141210]'
                        }`}
                      >
                        Task: {t.title}
                      </div>
                    ))}
                    {dayEvents.length + dayTasks.length > 4 && (
                      <div className="text-[10px] font-bold text-[#575049] dark:text-[#B8AFA3] pl-1">
                        +{dayEvents.length + dayTasks.length - 4} more
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Week View */}
      {viewMode === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
          {weekDays.map((dk) => {
            const dt = parseDateKey(dk);
            const dayEvents = calendarEvents
              .filter((e) => e.date === dk)
              .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
            const dayTasks = datedTasks.filter((t) => t.dueDate === dk);
            const isToday = dk === todayKey;

            return (
              <div key={dk} className={`${cardSurface} rounded-2xl p-3 flex flex-col min-h-[260px]`}>
                <div className="flex items-center justify-between border-b-2 border-[#181615]/15 dark:border-[#49423A] pb-2 mb-2">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#575049] dark:text-[#B8AFA3]">
                      {dt.toLocaleDateString('en-US', { weekday: 'short' })}
                    </div>
                    <div
                      className={`text-sm font-display font-bold tabular-nums ${
                        isToday ? 'text-[#2446F5] dark:text-[#93A8FF]' : 'text-[#181615] dark:text-[#F7F2E8]'
                      }`}
                    >
                      {dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </div>
                  </div>
                  <button
                    onClick={() => openCreateModal(dk)}
                    className="rounded-lg p-1 text-[#575049] hover:bg-[#FAF5EA] dark:hover:bg-[#141210] hover:text-[#2446F5]"
                    aria-label={`Add event on ${dk}`}
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-2 flex-1">
                  {dayEvents.length === 0 && dayTasks.length === 0 && (
                    <p className="text-xs text-[#575049] dark:text-[#B8AFA3] py-4 text-center">No items</p>
                  )}
                  {dayEvents.map((ev) => (
                    <div
                      key={ev.id}
                      onClick={() => openEditModal(ev)}
                      className="cursor-pointer rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] p-2 hover:bg-[#FFF4D6] dark:hover:bg-[#272011]"
                    >
                      <div className="text-xs font-bold text-[#181615] dark:text-[#F7F2E8] truncate">{ev.title}</div>
                      <div className="text-[11px] font-medium text-[#575049] dark:text-[#B8AFA3] mt-0.5 tabular-nums">
                        {ev.allDay ? 'All day' : `${ev.startTime || ''}${ev.endTime ? ` – ${ev.endTime}` : ''}`} · {ev.eventType}
                      </div>
                    </div>
                  ))}
                  {dayTasks.map((t) => (
                    <div
                      key={t.id}
                      onClick={() => toggleTaskStatus(t)}
                      className="cursor-pointer rounded-xl border-2 border-dashed border-[#181615]/30 dark:border-[#49423A] p-2 text-xs hover:bg-[#FAF5EA] dark:hover:bg-[#141210]"
                    >
                      <div className={t.status === 'Completed' ? 'line-through opacity-55' : 'font-semibold text-[#181615] dark:text-[#F7F2E8]'}>
                        {t.title}
                      </div>
                      <div className="text-[11px] text-[#575049] dark:text-[#B8AFA3] mt-0.5">Task · {t.priority}</div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Day View */}
      {viewMode === 'day' && (
        <div className={`${cardSurface} rounded-2xl p-5 space-y-4`}>
          <div className="flex items-center justify-between pb-3 border-b-2 border-[#181615]/10 dark:border-[#49423A]/60">
            <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">
              Schedule for {focusDateKey}
            </h2>
            <button
              onClick={() => openCreateModal(focusDateKey)}
              className="text-xs font-bold text-[#2446F5] dark:text-[#93A8FF] hover:underline"
            >
              + Add event on {focusDateKey}
            </button>
          </div>
          {calendarEvents.filter((e) => e.date === focusDateKey).length === 0 &&
          datedTasks.filter((t) => t.dueDate === focusDateKey).length === 0 ? (
            <div className="py-10 text-center text-sm text-[#575049] dark:text-[#B8AFA3]">
              No scheduled events or due tasks on {focusDateKey}.
            </div>
          ) : (
            <div className="divide-y-2 divide-[#181615]/10 dark:divide-[#49423A]/60">
              {calendarEvents
                .filter((e) => e.date === focusDateKey)
                .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''))
                .map((ev) => (
                  <div key={ev.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-bold text-[#181615] dark:text-[#F7F2E8]">{ev.title}</div>
                      <div className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] mt-0.5 tabular-nums">
                        {ev.allDay ? 'All day' : `${ev.startTime || '--:--'} – ${ev.endTime || '--:--'}`} · {ev.eventType}
                        {ev.description ? ` · ${ev.description}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => moveEventDate(ev, 1)}
                        className="rounded-lg border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-2.5 py-1 text-xs font-bold text-[#181615] dark:text-[#F7F2E8]"
                        title="Move to next day"
                      >
                        +1 Day
                      </button>
                      <button
                        onClick={() => openEditModal(ev)}
                        className="rounded-lg p-1.5 text-[#575049] hover:text-[#181615] dark:text-[#B8AFA3] dark:hover:text-[#F7F2E8]"
                        aria-label="Edit event"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(ev)}
                        className="rounded-lg p-1.5 text-[#575049] hover:text-[#EA4C2B]"
                        aria-label="Delete event"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}

              {datedTasks
                .filter((t) => t.dueDate === focusDateKey)
                .map((t) => (
                  <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={t.status === 'Completed'}
                        onChange={() => toggleTaskStatus(t)}
                        className="h-4 w-4 accent-[#0E8A5E]"
                      />
                      <div>
                        <div className={`text-sm font-bold ${t.status === 'Completed' ? 'line-through opacity-55' : 'text-[#181615] dark:text-[#F7F2E8]'}`}>
                          {t.title}
                        </div>
                        <div className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3]">Task due · {t.priority}</div>
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Agenda View */}
      {viewMode === 'agenda' && (
        <div className={`${cardSurface} rounded-2xl p-5`}>
          {agendaItems.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#575049] dark:text-[#B8AFA3]">
              No upcoming events or task deadlines in the next 30 days.
            </div>
          ) : (
            <div className="divide-y-2 divide-[#181615]/10 dark:divide-[#49423A]/60">
              {agendaItems.map((item) => (
                <div key={`${item.kind}_${item.id}`} className="py-3 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <CalendarIcon className="h-4 w-4 shrink-0" style={{ color: item.color }} />
                    <div className="min-w-0">
                      <div className={`text-sm font-bold truncate ${item.completed ? 'line-through opacity-55' : 'text-[#181615] dark:text-[#F7F2E8]'}`}>
                        {item.title}
                      </div>
                      <div className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] tabular-nums">
                        {item.date} · {item.time} · {item.subtitle}
                      </div>
                    </div>
                  </div>
                  {item.rawEvent && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => openEditModal(item.rawEvent!)}
                        className="rounded-lg p-1.5 text-[#575049] hover:text-[#181615] dark:text-[#B8AFA3] dark:hover:text-[#F7F2E8]"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(item.rawEvent!)}
                        className="rounded-lg p-1.5 text-[#575049] hover:text-[#EA4C2B]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Event Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#181615]/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#FFFDF8] dark:bg-[#1C1917] max-card overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#EEF2FF] dark:bg-[#1A2038] border-b-2 border-[#181615] dark:border-[#49423A]">
              <h2 className="font-display text-lg font-bold text-[#181615] dark:text-[#F7F2E8]">
                {editing ? 'Edit Calendar Event' : 'Schedule Event'}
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
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Title</label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Deep Work Block / Study Session / Appointment"
                  className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-medium text-[#181615] dark:text-[#F7F2E8]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Type</label>
                  <select
                    value={eventType}
                    onChange={(e) => setEventType(e.target.value as CalendarEvent['eventType'])}
                    className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-medium text-[#181615] dark:text-[#F7F2E8] capitalize"
                  >
                    {EVENT_TYPES.map((t) => (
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
                    className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-mono font-bold text-[#181615] dark:text-[#F7F2E8]"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-bold text-[#181615] dark:text-[#F7F2E8]">
                <input
                  type="checkbox"
                  checked={allDay}
                  onChange={(e) => setAllDay(e.target.checked)}
                  className="h-4 w-4 accent-[#2446F5]"
                />
                All-day event
              </label>
              {!allDay && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider mb-1">Start Time</label>
                    <div className="relative">
                      <Clock className="h-3.5 w-3.5 text-[#575049] absolute left-3 top-2.5" />
                      <input
                        type="time"
                        value={startTime}
                        onChange={(e) => setStartTime(e.target.value)}
                        className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] pl-8 pr-3 py-2 text-sm font-mono font-bold text-[#181615] dark:text-[#F7F2E8]"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider mb-1">End Time</label>
                    <input
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-mono font-bold text-[#181615] dark:text-[#F7F2E8]"
                    />
                  </div>
                </div>
              )}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Recurrence</label>
                <select
                  value={recurrence}
                  onChange={(e) => setRecurrence(e.target.value as CalendarEvent['recurrence'])}
                  className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-medium text-[#181615] dark:text-[#F7F2E8] capitalize"
                >
                  <option value="none">None</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-medium text-[#181615] dark:text-[#F7F2E8]"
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
                  className="rounded-xl bg-[#2446F5] hover:bg-[#1B36C7] px-5 py-2 text-xs font-bold text-white max-btn disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Event'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
