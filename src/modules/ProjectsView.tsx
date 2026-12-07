import React, { useMemo, useState } from 'react';
import {
  Archive,
  CalendarRange,
  CheckCircle2,
  Clock,
  FileText,
  Kanban,
  LayoutGrid,
  Link2,
  Lock,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { createRecord, deleteRecord, makeId, updateRecord } from '../services/lifeosService';
import { createWorkspacePage, ensureDefaultWorkspace } from '../services/workspaceService';
import type { PriorityLevel, Project, Task } from '../types/lifeos';
import { toDateKey } from '../utils/lifeosLogic';
import { computeProjectEffortSummary, isTaskBlocked } from '../utils/workspaceLogic';
import { getMaxCardSurface, MAX_JEWEL_HEX, MAX_JEWEL_WASHES } from '../utils/themeStyles';

const PROJECT_TEMPLATES = [
  {
    id: 'tpl_launch',
    label: 'Software / Product Launch',
    priority: 'High' as PriorityLevel,
    estimatedHours: 40,
    tags: ['product', 'engineering'],
    milestones: ['Architecture & Specs', 'Core Implementation', 'QA & Security Audit', 'Production Launch'],
  },
  {
    id: 'tpl_study',
    label: 'Study & Exam Sprint',
    priority: 'High' as PriorityLevel,
    estimatedHours: 30,
    tags: ['learning', 'exam'],
    milestones: ['Syllabus Mapping', 'Core Concepts', 'Practice Problems', 'Final Mock Review'],
  },
  {
    id: 'tpl_content',
    label: 'Content / Writing Series',
    priority: 'Medium' as PriorityLevel,
    estimatedHours: 16,
    tags: ['writing', 'creative'],
    milestones: ['Topic Research', 'Outline Drafts', 'Edit & Polish', 'Publish Series'],
  },
];

const KANBAN_STATUSES: Project['status'][] = ['Planning', 'Active', 'On Hold', 'Completed'];

export function ProjectsView() {
  const {
    user,
    preferences,
    projects,
    tasks,
    goals,
    workspaces,
    workspacePages,
    toggleTaskStatus,
    openWorkspacePage,
    runAutomationsForTrigger,
    notify,
  } = useLifeOS();
  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const [viewMode, setViewMode] = useState<'cards' | 'board' | 'timeline'>('cards');
  const [showArchived, setShowArchived] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState(toDateKey());
  const [deadline, setDeadline] = useState('');
  const [priority, setPriority] = useState<PriorityLevel>('Medium');
  const [status, setStatus] = useState<Project['status']>('Active');
  const [linkedGoalId, setLinkedGoalId] = useState('');
  const [estimatedHours, setEstimatedHours] = useState('');
  const [actualHours, setActualHours] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [milestonesText, setMilestonesText] = useState('');
  const [notes, setNotes] = useState('');

  const [newTaskInputs, setNewTaskInputs] = useState<Record<string, string>>({});
  const [depEditorTaskId, setDepEditorTaskId] = useState<string | null>(null);
  const [subtaskDrafts, setSubtaskDrafts] = useState<Record<string, string>>({});

  const visibleProjects = useMemo(
    () => projects.filter((p) => p.archived === showArchived),
    [projects, showArchived]
  );

  function openModal(p?: Project) {
    if (p) {
      setEditing(p);
      setName(p.name);
      setDescription(p.description || '');
      setStartDate(p.startDate || toDateKey());
      setDeadline(p.deadline || '');
      setPriority(p.priority);
      setStatus(p.status);
      setLinkedGoalId(p.linkedGoalId || '');
      setEstimatedHours(p.estimatedHours !== undefined ? String(p.estimatedHours) : '');
      setActualHours(p.actualHours !== undefined ? String(p.actualHours) : '');
      setTagsText((p.tags || []).join(', '));
      setMilestonesText((p.milestones || []).map((m) => m.title).join('\n'));
      setNotes(p.notes || '');
    } else {
      setEditing(null);
      setName('');
      setDescription('');
      setStartDate(toDateKey());
      setDeadline('');
      setPriority('Medium');
      setStatus('Active');
      setLinkedGoalId('');
      setEstimatedHours('');
      setActualHours('');
      setTagsText('');
      setMilestonesText('');
      setNotes('');
    }
    setShowModal(true);
  }

  function applyTemplate(tplId: string) {
    const tpl = PROJECT_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    if (!name.trim()) setName(tpl.label);
    setPriority(tpl.priority);
    setEstimatedHours(String(tpl.estimatedHours));
    setTagsText(tpl.tags.join(', '));
    setMilestonesText(tpl.milestones.join('\n'));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !name.trim()) return;
    const prevMap = new Map((editing?.milestones || []).map((m) => [m.title, m.completed]));
    const milestones = milestonesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 25)
      .map((m, idx) => ({ id: `pm_${idx}_${Date.now()}`, title: m, completed: prevMap.get(m) ?? false }));

    const parsedTags = tagsText
      .split(',')
      .map((s) => s.trim().replace(/^#/, ''))
      .filter(Boolean)
      .slice(0, 15);

    const payload: Record<string, unknown> = {
      name: name.trim().slice(0, 160),
      description: description.trim().slice(0, 1500),
      startDate: startDate || toDateKey(),
      deadline: deadline || undefined,
      priority,
      status,
      milestones,
      linkedGoalId: linkedGoalId || undefined,
      tags: parsedTags,
      notes: notes.trim().slice(0, 2000),
      archived: editing?.archived ?? false,
      ...(editing?.workspacePageId ? { workspacePageId: editing.workspacePageId } : {}),
    };
    const est = Number(estimatedHours);
    if (estimatedHours.trim() && Number.isFinite(est) && est >= 0) payload.estimatedHours = est;
    const act = Number(actualHours);
    if (actualHours.trim() && Number.isFinite(act) && act >= 0) payload.actualHours = act;

    if (editing) {
      await updateRecord(user.uid, 'projects', editing.id, payload);
      if (editing.status !== status) {
        runAutomationsForTrigger({
          triggerType: 'status_changed',
          targetScope: 'projects',
          payload: { recordId: editing.id, title: payload.name, status, priority },
          sourceEventId: `prj_edit_${editing.id}_${status}_${Date.now()}`,
        }).catch((err) => console.error('Project status automation error:', err));
      }
      notify('Project updated.');
    } else {
      const projId = makeId('prj');
      await createRecord(user.uid, 'projects', projId, payload);
      runAutomationsForTrigger({
        triggerType: 'record_created',
        targetScope: 'projects',
        payload: { recordId: projId, title: payload.name, status, priority },
        sourceEventId: `prj_create_${projId}`,
      }).catch((err) => console.error('Project create automation error:', err));
      notify('Project created.');
    }
    setShowModal(false);
  }

  async function handleOpenProjectWorkspace(p: Project) {
    if (!user) return;
    if (p.workspacePageId && workspacePages.some((pg) => pg.id === p.workspacePageId && !pg.isDeleted)) {
      openWorkspacePage(p.workspacePageId);
      return;
    }
    const wsId =
      workspaces[0]?.id || (await ensureDefaultWorkspace(user.uid, workspaces)) || '';
    if (!wsId) return;

    const projTasks = tasks.filter((t) => t.linkedProjectId === p.id && !t.archived);
    const contentJson = JSON.stringify({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: p.name }] },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: p.description || `Project workspace for ${p.name}. Status: ${p.status} · Priority: ${p.priority}.`,
            },
          ],
        },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Milestones' }] },
        {
          type: 'taskList',
          content:
            (p.milestones || []).length > 0
              ? (p.milestones || []).map((m) => ({
                  type: 'taskItem',
                  attrs: { checked: m.completed },
                  content: [{ type: 'paragraph', content: [{ type: 'text', text: m.title }] }],
                }))
              : [
                  {
                    type: 'taskItem',
                    attrs: { checked: false },
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Define initial project deliverables' }] }],
                  },
                ],
        },
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Linked Tasks & Notes' }] },
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text:
                projTasks.length > 0
                  ? `Active tasks: ${projTasks.map((t) => t.title).join(', ')}`
                  : p.notes || 'Document research, decisions, and deliverables here.',
            },
          ],
        },
      ],
    });

    const pageId = await createWorkspacePage(user.uid, {
      workspaceId: wsId,
      title: `Project: ${p.name}`.slice(0, 240),
      icon: 'folder',
      contentJson,
      order: workspacePages.length,
    });

    await updateRecord(user.uid, 'projects', p.id, {
      workspacePageId: pageId,
    });
    notify(`Created dedicated workspace page for "${p.name}".`);
    openWorkspacePage(pageId);
  }

  async function handleQuickAddProjectTask(projectId: string) {
    const title = (newTaskInputs[projectId] || '').trim();
    if (!user || !title) return;
    await createRecord(user.uid, 'tasks', makeId('tsk'), {
      title,
      priority: 'Medium',
      status: 'Not Started',
      linkedProjectId: projectId,
      recurrence: 'none',
      archived: false,
    });
    setNewTaskInputs((prev) => ({ ...prev, [projectId]: '' }));
    notify('Added task to project.');
  }

  async function handleToggleDependency(task: Task, blockerId: string) {
    if (!user) return;
    const current = task.dependsOnIds ?? [];
    const next = current.includes(blockerId)
      ? current.filter((id) => id !== blockerId)
      : [...current, blockerId].slice(0, 20);
    await updateRecord(user.uid, 'tasks', task.id, { dependsOnIds: next });
  }

  async function handleAddSubtask(task: Task) {
    const txt = (subtaskDrafts[task.id] || '').trim();
    if (!user || !txt) return;
    const next = [...(task.subtasks ?? []), { id: `sub_${Date.now()}`, title: txt, completed: false }].slice(0, 30);
    await updateRecord(user.uid, 'tasks', task.id, { subtasks: next });
    setSubtaskDrafts((p) => ({ ...p, [task.id]: '' }));
  }

  async function handleToggleSubtask(task: Task, subId: string) {
    if (!user) return;
    const next = (task.subtasks ?? []).map((s) =>
      s.id === subId ? { ...s, completed: !s.completed } : s
    );
    await updateRecord(user.uid, 'tasks', task.id, { subtasks: next });
  }

  // Timeline bounds calculation
  const timelineMeta = useMemo(() => {
    const today = toDateKey();
    const dates = visibleProjects.flatMap((p) => [p.startDate || today, p.deadline || p.startDate || today]);
    const minDate = dates.length > 0 ? [...dates].sort()[0] : today;
    const maxDate = dates.length > 0 ? [...dates].sort().reverse()[0] : today;
    const minMs = Date.parse(minDate);
    const maxMs = Math.max(minMs + 7 * 86400000, Date.parse(maxDate));
    return { minDate, maxDate, minMs, spanMs: Math.max(1, maxMs - minMs) };
  }, [visibleProjects]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#181615] dark:text-[#F7F2E8]">
            Projects &amp; Delivery
          </h1>
          <p className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] mt-0.5">
            Cards, Kanban boards, timelines, dependencies, effort tracking, and dedicated workspace docs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] p-1">
            {[
              { id: 'cards' as const, label: 'Cards', icon: LayoutGrid },
              { id: 'board' as const, label: 'Board', icon: Kanban },
              { id: 'timeline' as const, label: 'Timeline', icon: CalendarRange },
            ].map((v) => {
              const Icon = v.icon;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setViewMode(v.id)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                    viewMode === v.id
                      ? 'bg-[#F4A900] text-[#181615] border-2 border-[#181615] shadow-[2px_2px_0px_#181615]'
                      : 'text-[#575049] dark:text-[#B8AFA3] border-2 border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {v.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowArchived((a) => !a)}
            className="px-3.5 py-2 text-xs font-bold bg-[#FFFDF8] dark:bg-[#1C1917] text-[#181615] dark:text-[#F7F2E8] max-btn rounded-xl"
          >
            {showArchived ? 'View Active' : 'View Archived'}
          </button>
          <button
            type="button"
            onClick={() => openModal()}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#EA4C2B] hover:bg-[#D43D1D] max-btn rounded-xl"
          >
            <Plus className="w-3.5 h-3.5" />
            New Project
          </button>
        </div>
      </div>

      {visibleProjects.length === 0 ? (
        <div className={`${cardSurface} rounded-2xl p-10 text-center space-y-3`}>
          <p className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">
            No {showArchived ? 'archived' : 'active'} projects yet.
          </p>
          {!showArchived && (
            <button
              type="button"
              onClick={() => openModal()}
              className="px-4 py-2 text-xs font-bold text-white bg-[#EA4C2B] hover:bg-[#D43D1D] max-btn rounded-xl"
            >
              Create First Project
            </button>
          )}
        </div>
      ) : viewMode === 'board' ? (
        /* KANBAN BOARD VIEW */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {KANBAN_STATUSES.map((colStatus, colIdx) => {
            const colProjects = visibleProjects.filter((p) => p.status === colStatus);
            return (
              <div key={colStatus} className={`${cardSurface} rounded-2xl overflow-hidden flex flex-col`}>
                <div className={`${MAX_JEWEL_WASHES[colIdx % MAX_JEWEL_WASHES.length]} px-4 py-3 border-b-2 border-[#181615] dark:border-[#49423A] flex items-center justify-between`}>
                  <span className="font-display font-extrabold text-sm">{colStatus}</span>
                  <span className="text-xs font-mono font-bold px-2 py-0.5 rounded bg-[#FFFDF8] dark:bg-[#1C1917] border border-[#181615]">
                    {colProjects.length}
                  </span>
                </div>
                <div className="p-3 space-y-3 flex-1">
                  {colProjects.map((p) => {
                    const projTasks = tasks.filter((t) => t.linkedProjectId === p.id && !t.archived);
                    const effort = computeProjectEffortSummary(p, projTasks);
                    return (
                      <div
                        key={p.id}
                        className="rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-display font-bold text-sm">{p.name}</h3>
                          <span className="text-[11px] font-mono font-extrabold">{effort.progressPct}%</span>
                        </div>
                        <div className="text-[11px] font-mono text-[#575049] dark:text-[#C5BEB2]">
                          {p.priority} {p.deadline ? `· Due ${p.deadline}` : ''}
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          <select
                            value={p.status}
                            aria-label={`Move ${p.name} status`}
                            onChange={async (e) => {
                              if (!user) return;
                              const nextStatus = e.target.value as Project['status'];
                              await updateRecord(user.uid, 'projects', p.id, {
                                status: nextStatus,
                              });
                              runAutomationsForTrigger({
                                triggerType: 'status_changed',
                                targetScope: 'projects',
                                payload: {
                                  recordId: p.id,
                                  title: p.name,
                                  status: nextStatus,
                                  priority: p.priority,
                                },
                                sourceEventId: `prj_kanban_${p.id}_${nextStatus}_${Date.now()}`,
                              }).catch((err) => console.error('Project kanban automation error:', err));
                            }}
                            className="flex-1 px-2 py-1 text-[11px] font-bold rounded-lg border border-[#181615] bg-[#FFFDF8] dark:bg-[#1C1917]"
                          >
                            {KANBAN_STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => handleOpenProjectWorkspace(p)}
                            className="px-2 py-1 text-[11px] font-bold rounded-lg bg-[#2446F5] text-white"
                          >
                            Doc
                          </button>
                          <button
                            type="button"
                            onClick={() => openModal(p)}
                            className="px-2 py-1 text-[11px] font-bold rounded-lg border border-[#181615]/40 bg-[#FFFDF8] dark:bg-[#1C1917]"
                          >
                            Edit
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {colProjects.length === 0 && (
                    <p className="text-xs text-[#575049] dark:text-[#B8AFA3] text-center py-4">Empty</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : viewMode === 'timeline' ? (
        /* TIMELINE VIEW */
        <div className={`${cardSurface} rounded-2xl p-5 space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#575049] dark:text-[#C5BEB2]">
            <span>Timeline Window: {timelineMeta.minDate} → {timelineMeta.maxDate}</span>
            <span>{visibleProjects.length} projects scheduled</span>
          </div>
          <div className="space-y-3">
            {visibleProjects.map((p, idx) => {
              const s = p.startDate || timelineMeta.minDate;
              const e = p.deadline && p.deadline >= s ? p.deadline : s;
              const leftPct = Math.max(
                0,
                Math.min(92, ((Date.parse(s) - timelineMeta.minMs) / timelineMeta.spanMs) * 100)
              );
              const widthPct = Math.max(
                8,
                Math.min(100 - leftPct, ((Date.parse(e) - Date.parse(s) + 86400000) / timelineMeta.spanMs) * 100)
              );
              const projTasks = tasks.filter((t) => t.linkedProjectId === p.id && !t.archived);
              const effort = computeProjectEffortSummary(p, projTasks);

              return (
                <div key={p.id} className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="font-bold flex items-center gap-2">
                      <span>{p.name}</span>
                      <span className="text-[11px] font-mono opacity-75">
                        ({effort.completedTasks}/{effort.totalTasks} tasks · {effort.progressPct}%)
                      </span>
                    </div>
                    <span className="font-mono text-[11px] opacity-80">
                      {s} → {p.deadline || 'No deadline'}
                    </span>
                  </div>
                  <div className="relative h-7 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] overflow-hidden">
                    <div
                      className="absolute top-0 bottom-0 rounded-lg border-r-2 border-[#181615] flex items-center px-2.5 text-[11px] font-bold text-white truncate"
                      style={{
                        left: `${leftPct}%`,
                        width: `${widthPct}%`,
                        backgroundColor: MAX_JEWEL_HEX[idx % MAX_JEWEL_HEX.length],
                      }}
                    >
                      {p.status}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* CARDS VIEW */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {visibleProjects.map((p, idx) => {
            const projTasks = tasks.filter((t) => t.linkedProjectId === p.id && !t.archived);
            const effort = computeProjectEffortSummary(p, projTasks);
            const barColor = MAX_JEWEL_HEX[idx % MAX_JEWEL_HEX.length];
            return (
              <article
                key={p.id}
                className={`${cardSurface} rounded-2xl p-5 space-y-4`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#EA4C2B] dark:text-[#FF957E]">
                      {p.status} · {p.priority} {p.deadline ? `· Due ${p.deadline}` : ''}
                    </p>
                    <h2 className="font-display font-bold text-lg text-[#181615] dark:text-[#F7F2E8] mt-0.5">
                      {p.name}
                    </h2>
                    {p.description && <p className="text-xs text-[#575049] dark:text-[#B8AFA3] mt-1">{p.description}</p>}
                    <div className="flex flex-wrap items-center gap-2 mt-2 text-[11px] font-mono text-[#575049] dark:text-[#B8AFA3]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {effort.actualHours}h / {effort.estimatedHours}h est
                      </span>
                      {effort.blockedTasks > 0 && (
                        <span className="inline-flex items-center gap-1 text-[#EA4C2B] font-bold">
                          <Lock className="w-3 h-3" /> {effort.blockedTasks} blocked
                        </span>
                      )}
                      {(p.tags ?? []).map((t) => (
                        <span key={t} className="px-1.5 py-0.5 rounded bg-[#FAF5EA] dark:bg-[#141210] border border-[#181615]/25">
                          #{t}
                        </span>
                      ))}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-sm font-extrabold px-2.5 py-1 rounded-lg bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A]">
                    {effort.progressPct}%
                  </span>
                </div>

                <div className="h-3 bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-full overflow-hidden">
                  <div className="h-full transition-all" style={{ width: `${effort.progressPct}%`, backgroundColor: barColor }} />
                </div>

                {(p.milestones || []).length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-[#181615] dark:text-[#F7F2E8]">Milestones</p>
                    {(p.milestones || []).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          user &&
                          updateRecord(user.uid, 'projects', p.id, {
                            milestones: (p.milestones || []).map((x) =>
                              x.id === m.id ? { ...x, completed: !x.completed } : x
                            ),
                          })
                        }
                        className="flex items-center gap-2 text-xs text-left hover:text-[#2446F5] dark:hover:text-[#93A8FF]"
                      >
                        <CheckCircle2 className={`w-4 h-4 shrink-0 ${m.completed ? 'text-[#0E8A5E]' : 'text-[#575049] dark:text-[#B8AFA3]'}`} />
                        <span className={m.completed ? 'line-through opacity-60' : 'font-medium'}>{m.title}</span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="space-y-2.5 pt-2.5 border-t-2 border-[#181615]/10 dark:border-[#49423A]/60">
                  <p className="text-xs font-bold text-[#181615] dark:text-[#F7F2E8]">
                    Tasks &amp; Dependencies ({projTasks.length})
                  </p>
                  {projTasks.map((t) => {
                    const blockState = isTaskBlocked(t, projTasks);
                    const isDepOpen = depEditorTaskId === t.id;
                    return (
                      <div key={t.id} className="space-y-1.5 rounded-xl bg-[#FAF5EA]/70 dark:bg-[#141210]/70 p-2 border border-[#181615]/15 dark:border-[#49423A]">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => toggleTaskStatus(t)}
                            className="flex items-center gap-2 text-xs text-left hover:text-[#2446F5] dark:hover:text-[#93A8FF]"
                          >
                            <CheckCircle2
                              className={`w-4 h-4 shrink-0 ${t.status === 'Completed' ? 'text-[#0E8A5E]' : 'text-[#575049] dark:text-[#B8AFA3]'}`}
                            />
                            <span className={t.status === 'Completed' ? 'line-through opacity-60' : 'font-semibold'}>
                              {t.title}
                            </span>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {blockState.blocked && (
                              <span
                                title={`Waiting on: ${blockState.blockers.map((b) => b.title).join(', ')}`}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#FFEBE5] dark:bg-[#3A1B14] text-[#B91C1C] dark:text-[#FCA5A5] border border-[#181615]/30 text-[10px] font-bold"
                              >
                                <Lock className="w-2.5 h-2.5" />
                                Blocked ({blockState.blockers.length})
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => setDepEditorTaskId(isDepOpen ? null : t.id)}
                              title="Configure task dependencies & subtasks"
                              className="p-1 rounded hover:bg-[#FFFDF8] dark:hover:bg-[#1C1917] text-[#575049]"
                            >
                              <Link2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Subtasks list */}
                        {(t.subtasks ?? []).length > 0 && (
                          <div className="pl-6 space-y-1">
                            {(t.subtasks ?? []).map((sub) => (
                              <button
                                key={sub.id}
                                type="button"
                                onClick={() => handleToggleSubtask(t, sub.id)}
                                className="flex items-center gap-1.5 text-[11px] text-left"
                              >
                                <input type="checkbox" readOnly checked={sub.completed} className="accent-[#0E8A5E]" />
                                <span className={sub.completed ? 'line-through opacity-60' : ''}>{sub.title}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        {isDepOpen && (
                          <div className="pl-6 pt-1.5 space-y-2 border-t border-[#181615]/10 dark:border-[#49423A]">
                            <div className="text-[10px] font-bold uppercase text-[#575049]">Depends on (Blockers):</div>
                            <div className="flex flex-wrap gap-1.5">
                              {projTasks
                                .filter((other) => other.id !== t.id)
                                .map((other) => {
                                  const selected = (t.dependsOnIds ?? []).includes(other.id);
                                  return (
                                    <button
                                      key={other.id}
                                      type="button"
                                      onClick={() => handleToggleDependency(t, other.id)}
                                      className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                        selected
                                          ? 'bg-[#EA4C2B] text-white border-[#181615]'
                                          : 'bg-[#FFFDF8] dark:bg-[#1C1917] border-[#181615]/30'
                                      }`}
                                    >
                                      {selected ? '✓ ' : '+ '}
                                      {other.title}
                                    </button>
                                  );
                                })}
                            </div>
                            <div className="flex gap-1.5">
                              <input
                                value={subtaskDrafts[t.id] || ''}
                                onChange={(e) => setSubtaskDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))}
                                placeholder="Add subtask..."
                                className="flex-1 px-2 py-1 text-[11px] rounded-lg border border-[#181615]/30 bg-[#FFFDF8] dark:bg-[#1C1917]"
                              />
                              <button
                                type="button"
                                onClick={() => handleAddSubtask(t)}
                                className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-[#2446F5] text-white"
                              >
                                + Subtask
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={newTaskInputs[p.id] || ''}
                      onChange={(e) => setNewTaskInputs((prev) => ({ ...prev, [p.id]: e.target.value }))}
                      placeholder="Add task to project..."
                      className="flex-1 px-2.5 py-1.5 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                    />
                    <button
                      type="button"
                      onClick={() => handleQuickAddProjectTask(p.id)}
                      className="px-3 py-1.5 text-xs font-bold bg-[#F4A900] text-[#181615] border-2 border-[#181615] rounded-xl"
                    >
                      Add
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t-2 border-[#181615]/10 dark:border-[#49423A]/60">
                  <button
                    type="button"
                    onClick={() => handleOpenProjectWorkspace(p)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-[#2446F5] text-white rounded-xl max-btn"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    {p.workspacePageId ? 'Open Workspace Page' : 'Create Workspace Page'}
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openModal(p)}
                      className="px-3 py-1.5 text-xs font-bold bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615]/30 dark:border-[#49423A] rounded-xl"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => user && updateRecord(user.uid, 'projects', p.id, { archived: !p.archived })}
                      aria-label={`Archive ${p.name}`}
                      className="p-1.5 text-[#575049] hover:text-[#181615] dark:text-[#B8AFA3] dark:hover:text-[#F7F2E8]"
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => user && deleteRecord(user.uid, 'projects', p.id)}
                      aria-label={`Delete ${p.name}`}
                      className="p-1.5 text-[#575049] hover:text-[#EA4C2B]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 bg-[#181615]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-label={editing ? 'Edit Project' : 'Create Project'}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-[#FFFDF8] dark:bg-[#1C1917] max-card rounded-2xl"
          >
            <div className="flex items-center justify-between px-6 py-4 bg-[#FFEBE5] dark:bg-[#2B1713] border-b-2 border-[#181615] dark:border-[#49423A]">
              <h2 className="font-display text-lg font-bold text-[#181615] dark:text-[#F7F2E8]">
                {editing ? 'Edit Project' : 'Create Project'}
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Close project modal"
                className="p-1.5 rounded-lg bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-3.5">
              {!editing && (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Apply Starter Template</label>
                  <select
                    defaultValue=""
                    onChange={(e) => applyTemplate(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  >
                    <option value="">Blank Project</option>
                    {PROJECT_TEMPLATES.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Project Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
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
                    onChange={(e) => setStatus(e.target.value as Project['status'])}
                    className="w-full px-2 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  >
                    <option value="Planning">Planning</option>
                    <option value="Active">Active</option>
                    <option value="On Hold">On Hold</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Start Date</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-2 py-2 text-xs font-mono font-bold bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Deadline</label>
                  <input
                    type="date"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full px-2 py-2 text-xs font-mono font-bold bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Est. Hours</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={estimatedHours}
                    onChange={(e) => setEstimatedHours(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Actual Hours</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={actualHours}
                    onChange={(e) => setActualHours(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Tags (comma)</label>
                  <input
                    type="text"
                    value={tagsText}
                    onChange={(e) => setTagsText(e.target.value)}
                    placeholder="work, launch"
                    className="w-full px-2.5 py-2 text-xs bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                  />
                </div>
              </div>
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
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Milestones (one per line)</label>
                <textarea
                  rows={3}
                  value={milestonesText}
                  onChange={(e) => setMilestonesText(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-xs font-bold bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-[#EA4C2B] hover:bg-[#D43D1D] max-btn rounded-xl"
                >
                  Save Project
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
