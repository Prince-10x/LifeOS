import React, { useMemo, useState } from 'react';
import { Archive, CheckCircle2, Plus, Trash2, X } from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { createRecord, deleteRecord, makeId, updateRecord } from '../services/lifeosService';
import type { PriorityLevel, Project } from '../types/lifeos';
import { calculateProjectProgress, toDateKey } from '../utils/lifeosLogic';
import { getMaxCardSurface, MAX_JEWEL_HEX } from '../utils/themeStyles';

export function ProjectsView() {
  const { user, preferences, projects, tasks, goals, toggleTaskStatus, notify } = useLifeOS();
  const cardSurface = getMaxCardSurface(preferences.cardStyle);
  const [showArchived, setShowArchived] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [deadline, setDeadline] = useState('');
  const [priority, setPriority] = useState<PriorityLevel>('Medium');
  const [status, setStatus] = useState<Project['status']>('Active');
  const [linkedGoalId, setLinkedGoalId] = useState('');
  const [milestonesText, setMilestonesText] = useState('');
  const [notes, setNotes] = useState('');
  const [newTaskInputs, setNewTaskInputs] = useState<Record<string, string>>({});

  const visibleProjects = useMemo(
    () => projects.filter((p) => p.archived === showArchived),
    [projects, showArchived]
  );

  function openModal(p?: Project) {
    if (p) {
      setEditing(p);
      setName(p.name);
      setDescription(p.description || '');
      setDeadline(p.deadline || '');
      setPriority(p.priority);
      setStatus(p.status);
      setLinkedGoalId(p.linkedGoalId || '');
      setMilestonesText((p.milestones || []).map((m) => m.title).join('\n'));
      setNotes(p.notes || '');
    } else {
      setEditing(null);
      setName('');
      setDescription('');
      setDeadline('');
      setPriority('Medium');
      setStatus('Active');
      setLinkedGoalId('');
      setMilestonesText('');
      setNotes('');
    }
    setShowModal(true);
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

    const payload = {
      name: name.trim(),
      description: description.trim(),
      startDate: editing?.startDate || toDateKey(),
      deadline: deadline || undefined,
      priority,
      status,
      milestones,
      linkedGoalId: linkedGoalId || undefined,
      notes: notes.trim(),
      archived: editing?.archived ?? false,
    };
    if (editing) {
      await updateRecord(user.uid, 'projects', editing.id, payload);
      notify('Project updated.');
    } else {
      await createRecord(user.uid, 'projects', makeId('prj'), payload);
      notify('Project created.');
    }
    setShowModal(false);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#181615] dark:text-[#F7F2E8]">Projects</h1>
          <p className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] mt-0.5">
            Coordinate multi-step deliverables, milestones, linked tasks, and goals.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => setShowArchived((a) => !a)}
            className="px-4 py-2 text-xs font-bold bg-[#FFFDF8] dark:bg-[#1C1917] text-[#181615] dark:text-[#F7F2E8] max-btn rounded-xl"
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
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {visibleProjects.map((p, idx) => {
            const projTasks = tasks.filter((t) => t.linkedProjectId === p.id && !t.archived);
            const pct = calculateProjectProgress(p, projTasks);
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
                  </div>
                  <span className="font-mono tabular-nums text-sm font-extrabold px-2.5 py-1 rounded-lg bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A]">
                    {pct}%
                  </span>
                </div>

                <div className="h-3 bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-full overflow-hidden">
                  <div className="h-full transition-all" style={{ width: `${pct}%`, backgroundColor: barColor }} />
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

                <div className="space-y-2 pt-2.5 border-t-2 border-[#181615]/10 dark:border-[#49423A]/60">
                  <p className="text-xs font-bold text-[#181615] dark:text-[#F7F2E8]">Tasks ({projTasks.length})</p>
                  {projTasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleTaskStatus(t)}
                      className="flex items-center gap-2 text-xs w-full text-left hover:text-[#2446F5] dark:hover:text-[#93A8FF]"
                    >
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${t.status === 'Completed' ? 'text-[#0E8A5E]' : 'text-[#575049] dark:text-[#B8AFA3]'}`}
                      />
                      <span className={t.status === 'Completed' ? 'line-through opacity-60' : 'font-medium'}>{t.title}</span>
                    </button>
                  ))}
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

                <div className="flex justify-end gap-2 pt-2.5 border-t-2 border-[#181615]/10 dark:border-[#49423A]/60">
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
              <h2 className="font-display text-lg font-bold text-[#181615] dark:text-[#F7F2E8]">{editing ? 'Edit Project' : 'Create Project'}</h2>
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
              <div className="grid grid-cols-3 gap-2.5">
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
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Deadline</label>
                  <input
                    type="date"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full px-2 py-2 text-xs font-mono font-bold bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl"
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
