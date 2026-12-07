import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Copy,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { createRecord, deleteRecord, makeId, updateRecord } from '../services/lifeosService';
import type { PriorityLevel, Task, TaskRecurrence, TaskStatus, TaskSubtask } from '../types/lifeos';
import { filterTasks, isTaskOverdue, toDateKey, type TaskViewFilter } from '../utils/lifeosLogic';
import { getMaxCardSurface, MAX_JEWEL_WASHES } from '../utils/themeStyles';

export function TasksView() {
  const { user, tasks, goals, projects, preferences, toggleTaskStatus, runAutomationsForTrigger, notify } = useLifeOS();
  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const [viewFilter, setViewFilter] = useState<TaskViewFilter>('all');
  const [layoutMode, setLayoutMode] = useState<'list' | 'kanban' | 'calendar'>('list');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'dueDate' | 'priority' | 'title'>('dueDate');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Task Editor Modal
  const [showEditor, setShowEditor] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<PriorityLevel>('Medium');
  const [status, setStatus] = useState<TaskStatus>('Not Started');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState(toDateKey());
  const [dueTime, setDueTime] = useState('');
  const [category, setCategory] = useState('Personal');
  const [tagsText, setTagsText] = useState('');
  const [recurrence, setRecurrence] = useState<TaskRecurrence>('none');
  const [reminderTime, setReminderTime] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState(30);
  const [actualMinutes, setActualMinutes] = useState(0);
  const [linkedGoalId, setLinkedGoalId] = useState('');
  const [linkedProjectId, setLinkedProjectId] = useState('');
  const [isMyDay, setIsMyDay] = useState(false);
  const [subtasks, setSubtasks] = useState<TaskSubtask[]>([]);
  const [newSubtask, setNewSubtask] = useState('');
  const [notes, setNotes] = useState('');

  const todayKey = toDateKey();

  const filteredTasks = useMemo(() => {
    const list = filterTasks(tasks, viewFilter, search, todayKey);
    const priorityRank: Record<PriorityLevel, number> = { Urgent: 0, High: 1, Medium: 2, Low: 3 };
    return [...list].sort((a, b) => {
      if (sortBy === 'priority') return priorityRank[a.priority] - priorityRank[b.priority];
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
    });
  }, [tasks, viewFilter, search, todayKey, sortBy]);

  function openEditor(t?: Task) {
    if (t) {
      setEditing(t);
      setTitle(t.title);
      setDescription(t.description || '');
      setPriority(t.priority);
      setStatus(t.status);
      setStartDate(t.startDate || '');
      setDueDate(t.dueDate || '');
      setDueTime(t.dueTime || '');
      setCategory(t.category || 'Personal');
      setTagsText((t.tags || []).join(', '));
      setRecurrence(t.recurrence);
      setReminderTime(t.reminderTime || '');
      setEstimatedMinutes(t.estimatedMinutes || 30);
      setActualMinutes(t.actualMinutes || 0);
      setLinkedGoalId(t.linkedGoalId || '');
      setLinkedProjectId(t.linkedProjectId || '');
      setIsMyDay(Boolean(t.isMyDay));
      setSubtasks(t.subtasks || []);
      setNotes(t.notes || '');
    } else {
      setEditing(null);
      setTitle('');
      setDescription('');
      setPriority('Medium');
      setStatus('Not Started');
      setStartDate('');
      setDueDate(todayKey);
      setDueTime('');
      setCategory(preferences.customCategories[0] || 'Personal');
      setTagsText('');
      setRecurrence('none');
      setReminderTime('');
      setEstimatedMinutes(30);
      setActualMinutes(0);
      setLinkedGoalId('');
      setLinkedProjectId('');
      setIsMyDay(viewFilter === 'myday');
      setSubtasks([]);
      setNotes('');
    }
    setShowEditor(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !title.trim()) return;
    const tags = tagsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 15);

    const payload = {
      title: title.trim(),
      description: description.trim(),
      priority,
      status,
      startDate: startDate || undefined,
      dueDate: dueDate || undefined,
      dueTime: dueTime || undefined,
      category,
      tags,
      subtasks,
      recurrence,
      reminderTime: reminderTime || undefined,
      estimatedMinutes: Number(estimatedMinutes) || 0,
      actualMinutes: Number(actualMinutes) || 0,
      linkedGoalId: linkedGoalId || undefined,
      linkedProjectId: linkedProjectId || undefined,
      isMyDay,
      archived: editing?.archived ?? false,
      notes: notes.trim(),
    };

    if (editing) {
      await updateRecord(user.uid, 'tasks', editing.id, payload);
      if (editing.status !== status) {
        runAutomationsForTrigger({
          triggerType: 'status_changed',
          targetScope: 'tasks',
          payload: { recordId: editing.id, title: payload.title, status, priority, category },
          sourceEventId: `tsk_edit_${editing.id}_${status}_${Date.now()}`,
        }).catch((err) => console.error('Task status automation error:', err));
      }
      notify('Task updated.');
    } else {
      const taskId = makeId('tsk');
      await createRecord(user.uid, 'tasks', taskId, payload);
      runAutomationsForTrigger({
        triggerType: 'record_created',
        targetScope: 'tasks',
        payload: { recordId: taskId, title: payload.title, status, priority, category },
        sourceEventId: `tsk_create_${taskId}`,
      }).catch((err) => console.error('Task create automation error:', err));
      notify('Task created.');
    }
    setShowEditor(false);
  }

  async function handleDuplicate(t: Task) {
    if (!user) return;
    await createRecord(user.uid, 'tasks', makeId('tsk'), {
      title: `${t.title} (Copy)`,
      description: t.description,
      priority: t.priority,
      status: 'Not Started',
      dueDate: t.dueDate,
      category: t.category,
      tags: t.tags,
      subtasks: t.subtasks,
      recurrence: t.recurrence,
      estimatedMinutes: t.estimatedMinutes,
      linkedGoalId: t.linkedGoalId,
      linkedProjectId: t.linkedProjectId,
      archived: false,
    });
    notify('Task duplicated.');
  }

  async function handleBulkAction(action: 'complete' | 'archive' | 'delete') {
    if (!user || selectedIds.size === 0) return;
    const ids = Array.from(selectedIds);
    for (const id of ids) {
      if (action === 'complete') await updateRecord(user.uid, 'tasks', id, { status: 'Completed' });
      if (action === 'archive') await updateRecord(user.uid, 'tasks', id, { archived: true });
      if (action === 'delete') await deleteRecord(user.uid, 'tasks', id);
    }
    setSelectedIds(new Set());
    notify(`Applied ${action} to ${ids.length} task(s).`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#181615] dark:text-[#F7F2E8]">Tasks</h1>
          <p className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] mt-0.5">
            List, Kanban Board, and Calendar views with subtasks, recurrence, and project links.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openEditor()}
          className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#2446F5] hover:bg-[#1B36C7] max-btn rounded-xl self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          New Task
        </button>
      </div>

      {/* Filters & Layout Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A] p-1 rounded-xl">
          {(
            [
              ['all', 'All'],
              ['myday', 'My Day'],
              ['today', 'Today'],
              ['upcoming', 'Upcoming'],
              ['overdue', 'Overdue'],
              ['completed', 'Completed'],
              ['archived', 'Archived'],
            ] as [TaskViewFilter, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setViewFilter(id)}
              className={`px-2.5 py-1.5 text-xs font-bold rounded-lg ${
                viewFilter === id
                  ? 'bg-[#F4A900] text-[#181615] border-2 border-[#181615] shadow-[2px_2px_0px_#181615]'
                  : 'text-[#575049] dark:text-[#B8AFA3] hover:text-[#181615] dark:hover:text-[#F7F2E8]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#575049] dark:text-[#B8AFA3] absolute left-3 top-2.5" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks..."
              aria-label="Search tasks"
              className="pl-8 pr-3 py-2 text-xs font-medium bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A] rounded-xl text-[#181615] dark:text-[#F7F2E8]"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'dueDate' | 'priority' | 'title')}
            aria-label="Sort tasks"
            className="px-3 py-2 text-xs font-bold bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A] rounded-xl text-[#181615] dark:text-[#F7F2E8]"
          >
            <option value="dueDate">Sort: Due Date</option>
            <option value="priority">Sort: Priority</option>
            <option value="title">Sort: Title</option>
          </select>
          <div className="flex items-center gap-1 bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A] p-1 rounded-xl">
            {(['list', 'kanban', 'calendar'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setLayoutMode(mode)}
                className={`px-2.5 py-1 text-xs font-bold capitalize rounded-lg ${
                  layoutMode === mode
                    ? 'bg-[#2446F5] text-white border-2 border-[#181615]'
                    : 'text-[#575049] dark:text-[#B8AFA3]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl bg-[#FFF4D6] dark:bg-[#272011] border-2 border-[#181615] dark:border-[#49423A] text-xs">
          <span className="font-mono font-bold tabular-nums text-[#181615] dark:text-[#F7F2E8]">{selectedIds.size} selected</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => handleBulkAction('complete')} className="px-3 py-1.5 font-bold bg-[#0E8A5E] text-white max-btn rounded-lg">
              Complete
            </button>
            <button type="button" onClick={() => handleBulkAction('archive')} className="px-3 py-1.5 font-bold bg-[#181615] text-white max-btn rounded-lg">
              Archive
            </button>
            <button type="button" onClick={() => handleBulkAction('delete')} className="px-3 py-1.5 font-bold bg-[#EA4C2B] text-white max-btn rounded-lg">
              Delete
            </button>
          </div>
        </div>
      )}

      {/* List View */}
      {layoutMode === 'list' && (
        <div className={`${cardSurface} rounded-2xl overflow-hidden`}>
          {filteredTasks.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">No tasks in this view.</p>
              <button
                type="button"
                onClick={() => openEditor()}
                className="px-4 py-2 text-xs font-bold text-white bg-[#2446F5] hover:bg-[#1B36C7] max-btn rounded-xl"
              >
                Create First Task
              </button>
            </div>
          ) : (
            <ul className="divide-y-2 divide-[#181615]/10 dark:divide-[#49423A]/60">
              {filteredTasks.map((t) => {
                const overdue = isTaskOverdue(t, todayKey);
                const doneSubtasks = (t.subtasks || []).filter((s) => s.completed).length;
                return (
                  <li key={t.id} className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[#FAF5EA]/70 dark:hover:bg-[#141210]/60">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(t.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(t.id);
                            else next.delete(t.id);
                            return next;
                          })
                        }
                        aria-label={`Select ${t.title}`}
                        className="h-4 w-4 accent-[#2446F5]"
                      />
                      <button
                        type="button"
                        onClick={() => toggleTaskStatus(t)}
                        aria-label={`Toggle completion for ${t.title}`}
                      >
                        <CheckCircle2
                          className={`w-4 h-4 ${
                            t.status === 'Completed' ? 'text-[#0E8A5E]' : 'text-[#575049] dark:text-[#B8AFA3]'
                          }`}
                        />
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => openEditor(t)}
                          className={`text-sm font-bold text-left truncate block w-full ${
                            t.status === 'Completed' ? 'line-through opacity-55' : 'text-[#181615] dark:text-[#F7F2E8]'
                          }`}
                        >
                          {t.title}
                        </button>
                        <p className={`text-[11px] font-medium ${overdue ? 'text-[#EA4C2B] dark:text-[#FF957E] font-bold' : 'text-[#575049] dark:text-[#B8AFA3]'}`}>
                          {t.priority} · {t.status}
                          {t.dueDate ? ` · Due ${t.dueDate}${overdue ? ' (Overdue)' : ''}` : ''}
                          {t.recurrence !== 'none' ? ` · Repeats ${t.recurrence}` : ''}
                          {(t.subtasks || []).length > 0 ? ` · ${doneSubtasks}/${t.subtasks?.length} subtasks` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleDuplicate(t)}
                        aria-label={`Duplicate ${t.title}`}
                        className="p-1.5 text-[#575049] hover:text-[#181615] dark:text-[#B8AFA3] dark:hover:text-[#F7F2E8]"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          user && updateRecord(user.uid, 'tasks', t.id, { archived: !t.archived })
                        }
                        aria-label={`Archive ${t.title}`}
                        className="p-1.5 text-[#575049] hover:text-[#181615] dark:text-[#B8AFA3] dark:hover:text-[#F7F2E8]"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => user && deleteRecord(user.uid, 'tasks', t.id)}
                        aria-label={`Delete ${t.title}`}
                        className="p-1.5 text-[#575049] hover:text-[#EA4C2B]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* Kanban View */}
      {layoutMode === 'kanban' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(['Not Started', 'In Progress', 'Completed'] as TaskStatus[]).map((col, colIdx) => {
            const colTasks = filteredTasks.filter((t) => t.status === col);
            const colWash = colIdx === 0 ? MAX_JEWEL_WASHES[0] : colIdx === 1 ? MAX_JEWEL_WASHES[1] : MAX_JEWEL_WASHES[2];
            return (
              <div key={col} className={`border-2 border-[#181615] dark:border-[#49423A] rounded-2xl p-4 ${colWash} space-y-3`}>
                <div className="flex items-center justify-between pb-2 border-b-2 border-[#181615]/15 dark:border-[#49423A]">
                  <h2 className="font-display text-sm font-bold text-[#181615] dark:text-[#F7F2E8]">{col}</h2>
                  <span className="text-xs font-mono font-bold tabular-nums px-2 py-0.5 rounded bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A]">
                    {colTasks.length}
                  </span>
                </div>
                <div className="space-y-2.5">
                  {colTasks.map((t) => (
                    <div
                      key={t.id}
                      className="border-2 border-[#181615] dark:border-[#49423A] rounded-xl p-3 bg-[#FFFDF8] dark:bg-[#1C1917] shadow-[2px_2px_0px_#181615] dark:shadow-[2px_2px_0px_#000000] space-y-2"
                    >
                      <button
                        type="button"
                        onClick={() => openEditor(t)}
                        className="text-xs font-bold text-left text-[#181615] dark:text-[#F7F2E8] hover:text-[#2446F5] dark:hover:text-[#93A8FF] block w-full"
                      >
                        {t.title}
                      </button>
                      <p className="text-[11px] font-medium text-[#575049] dark:text-[#B8AFA3]">
                        {t.priority} {t.dueDate ? `· ${t.dueDate}` : ''}
                      </p>
                      <select
                        value={t.status}
                        onChange={async (e) => {
                          if (!user) return;
                          const nextStatus = e.target.value;
                          await updateRecord(user.uid, 'tasks', t.id, { status: nextStatus });
                          runAutomationsForTrigger({
                            triggerType: 'status_changed',
                            targetScope: 'tasks',
                            payload: {
                              recordId: t.id,
                              title: t.title,
                              status: nextStatus,
                              priority: t.priority,
                              category: t.category || '',
                            },
                            sourceEventId: `tsk_kanban_${t.id}_${nextStatus}_${Date.now()}`,
                          }).catch((err) => console.error('Task kanban automation error:', err));
                        }}
                        aria-label={`Change status for ${t.title}`}
                        className="w-full px-2 py-1 text-[11px] font-bold bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615]/30 dark:border-[#49423A] rounded-lg"
                      >
                        <option value="Not Started">Not Started</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Completed">Completed</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Task Calendar Strip View */}
      {layoutMode === 'calendar' && (
        <div className={`${cardSurface} rounded-2xl p-5 space-y-4`}>
          <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">Tasks Grouped by Due Date</h2>
          {filteredTasks.length === 0 ? (
            <p className="text-xs text-[#575049] dark:text-[#B8AFA3]">No tasks with matching filters.</p>
          ) : (
            <div className="space-y-3">
              {Object.entries(
                filteredTasks.reduce<Record<string, Task[]>>((acc, t) => {
                  const key = t.dueDate || 'Unscheduled';
                  acc[key] = acc[key] ? [...acc[key], t] : [t];
                  return acc;
                }, {})
              )
                .sort(([a], [b]) => a.localeCompare(b))
                .map(([dateKey, items]) => (
                  <div key={dateKey} className="border-t-2 border-[#181615]/10 dark:border-[#49423A]/60 pt-3">
                    <p className="text-xs font-mono font-bold text-[#2446F5] dark:text-[#93A8FF] mb-2">
                      {dateKey}
                    </p>
                    <ul className="space-y-1.5">
                      {items.map((t) => (
                        <li key={t.id} className="flex items-center justify-between text-xs p-2 rounded-lg bg-[#FAF5EA] dark:bg-[#141210] border border-[#181615]/20 dark:border-[#49423A]">
                          <button type="button" onClick={() => openEditor(t)} className="font-bold hover:text-[#2446F5] dark:hover:text-[#93A8FF] text-left">
                            {t.title}
                          </button>
                          <span className="text-[#575049] dark:text-[#B8AFA3] font-medium">
                            {t.priority} · {t.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Task Modal */}
      {showEditor && (
        <div className="fixed inset-0 z-50 bg-[#181615]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-label={editing ? 'Edit Task' : 'Create Task'}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[#FFFDF8] dark:bg-[#1C1917] max-card rounded-2xl"
          >
            <div className="flex items-center justify-between px-6 py-4 bg-[#EEF2FF] dark:bg-[#1A2038] border-b-2 border-[#181615] dark:border-[#49423A]">
              <h2 className="font-display text-lg font-bold text-[#181615] dark:text-[#F7F2E8]">{editing ? 'Edit Task' : 'Create Task'}</h2>
              <button
                type="button"
                onClick={() => setShowEditor(false)}
                aria-label="Close task editor"
                className="p-1.5 rounded-lg bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-3.5">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                    className="w-full px-2 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  >
                    <option value="Low">Low</option>
                    <option value="Medium">Medium</option>
                    <option value="High">High</option>
                    <option value="Urgent">Urgent</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as TaskStatus)}
                    className="w-full px-2 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  >
                    <option value="Not Started">Not Started</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Due Date</label>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-2 py-2 text-xs font-mono font-bold bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Recurrence</label>
                  <select
                    value={recurrence}
                    onChange={(e) => setRecurrence(e.target.value as TaskRecurrence)}
                    className="w-full px-2 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  >
                    <option value="none">None</option>
                    <option value="daily">Daily</option>
                    <option value="weekdays">Weekdays</option>
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Category</label>
                  <input
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Tags (comma)</label>
                  <input
                    type="text"
                    value={tagsText}
                    onChange={(e) => setTagsText(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Est. Min</label>
                  <input
                    type="number"
                    min={0}
                    value={estimatedMinutes}
                    onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-xs font-mono font-bold bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Actual Min</label>
                  <input
                    type="number"
                    min={0}
                    value={actualMinutes}
                    onChange={(e) => setActualMinutes(Number(e.target.value))}
                    className="w-full px-2.5 py-2 text-xs font-mono font-bold bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Linked Goal</label>
                  <select
                    value={linkedGoalId}
                    onChange={(e) => setLinkedGoalId(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  >
                    <option value="">None</option>
                    {goals.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Linked Project</label>
                  <select
                    value={linkedProjectId}
                    onChange={(e) => setLinkedProjectId(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  >
                    <option value="">None</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Subtasks */}
              <div className="p-3.5 rounded-xl bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] space-y-2">
                <p className="text-xs font-bold uppercase tracking-wider">Subtasks</p>
                {subtasks.map((st) => (
                  <div key={st.id} className="flex items-center justify-between gap-2 text-xs">
                    <label className="flex items-center gap-2 flex-1 font-medium">
                      <input
                        type="checkbox"
                        checked={st.completed}
                        onChange={() =>
                          setSubtasks((prev) =>
                            prev.map((x) => (x.id === st.id ? { ...x, completed: !x.completed } : x))
                          )
                        }
                        className="accent-[#0E8A5E]"
                      />
                      <span className={st.completed ? 'line-through opacity-55' : ''}>{st.title}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setSubtasks((prev) => prev.filter((x) => x.id !== st.id))}
                      className="text-[#575049] hover:text-[#EA4C2B] font-bold"
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newSubtask}
                    onChange={(e) => setNewSubtask(e.target.value)}
                    placeholder="Add subtask..."
                    className="flex-1 px-2.5 py-1.5 text-xs font-medium bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A] rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newSubtask.trim()) return;
                      setSubtasks((prev) => [
                        ...prev,
                        { id: `st_${Date.now()}`, title: newSubtask.trim(), completed: false },
                      ]);
                      setNewSubtask('');
                    }}
                    className="px-3 py-1.5 text-xs font-bold bg-[#F4A900] text-[#181615] border-2 border-[#181615] rounded-lg"
                  >
                    Add
                  </button>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold">
                <input type="checkbox" checked={isMyDay} onChange={(e) => setIsMyDay(e.target.checked)} className="accent-[#F4A900]" />
                <span>Include in My Day</span>
              </label>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Notes</label>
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
                  onClick={() => setShowEditor(false)}
                  className="px-4 py-2 text-xs font-bold bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-[#2446F5] hover:bg-[#1B36C7] max-btn rounded-xl"
                >
                  Save Task
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
