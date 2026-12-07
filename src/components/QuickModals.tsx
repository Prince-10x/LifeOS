import React, { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { Search, X } from 'lucide-react';
import { db } from '../firebase';
import { useLifeOS } from '../context/LifeOSContext';
import { createRecord, makeId } from '../services/lifeosService';
import { toDateKey } from '../utils/lifeosLogic';
import type { ModuleId } from '../types/lifeos';
import type { CustomDatabase, WorkspacePage } from '../types/workspace';

export function GlobalSearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const {
    user,
    tasks,
    habits,
    goals,
    projects,
    notes,
    journalEntries,
    learningSubjects,
    customForms,
    automations,
    setActiveModule,
    openWorkspacePage,
    openDatabase,
  } = useLifeOS();
  const [queryText, setQueryText] = useState('');
  const [wsPages, setWsPages] = useState<WorkspacePage[]>([]);
  const [customDbs, setCustomDbs] = useState<CustomDatabase[]>([]);

  useEffect(() => {
    if (!open || !user) return;
    let cancelled = false;
    Promise.all([
      getDocs(query(collection(db, 'users', user.uid, 'workspace_pages'), where('ownerId', '==', user.uid), limit(200))),
      getDocs(query(collection(db, 'users', user.uid, 'databases'), where('ownerId', '==', user.uid), limit(100))),
    ])
      .then(([pSnap, dSnap]) => {
        if (cancelled) return;
        setWsPages(pSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WorkspacePage, 'id'>) })));
        setCustomDbs(dSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomDatabase, 'id'>) })));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, user]);

  const results = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return [];
    const items: {
      id: string;
      type: string;
      title: string;
      subtitle: string;
      module: ModuleId;
      onOpen?: () => void;
    }[] = [];

    for (const p of wsPages) {
      if (p.isDeleted) continue;
      if (p.title.toLowerCase().includes(q) || (p.plainText || '').toLowerCase().includes(q)) {
        items.push({
          id: p.id,
          type: 'Workspace Page',
          title: p.title,
          subtitle: `${p.wordCount ?? 0} words`,
          module: 'workspace',
          onOpen: () => openWorkspacePage(p.id),
        });
      }
    }
    for (const d of customDbs) {
      if (d.isDeleted) continue;
      if (d.name.toLowerCase().includes(q) || (d.description || '').toLowerCase().includes(q)) {
        items.push({
          id: d.id,
          type: 'Custom Database',
          title: d.name,
          subtitle: d.isInline ? 'Inline DB' : 'Full-page DB',
          module: 'databases',
          onOpen: () => openDatabase(d.id),
        });
      }
    }

    for (const t of tasks) {
      if (t.title.toLowerCase().includes(q)) {
        items.push({ id: t.id, type: 'Task', title: t.title, subtitle: `${t.status} · ${t.priority}`, module: 'tasks' });
      }
    }
    for (const h of habits) {
      if (h.name.toLowerCase().includes(q)) {
        items.push({ id: h.id, type: 'Habit', title: h.name, subtitle: `${h.category} · ${h.frequency}`, module: 'habits' });
      }
    }
    for (const g of goals) {
      if (g.title.toLowerCase().includes(q)) {
        items.push({ id: g.id, type: 'Goal', title: g.title, subtitle: `${g.category} · ${g.progress}%`, module: 'goals' });
      }
    }
    for (const p of projects) {
      if (p.name.toLowerCase().includes(q)) {
        items.push({ id: p.id, type: 'Project', title: p.name, subtitle: p.status, module: 'projects' });
      }
    }
    for (const n of notes) {
      if (n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)) {
        items.push({ id: n.id, type: 'Note', title: n.title, subtitle: n.folder, module: 'notes' });
      }
    }
    for (const j of journalEntries) {
      if ((j.title || '').toLowerCase().includes(q) || j.highlight.toLowerCase().includes(q)) {
        items.push({ id: j.id, type: 'Journal', title: j.title || j.dateKey, subtitle: j.mood, module: 'journal' });
      }
    }
    for (const s of learningSubjects) {
      if (s.title.toLowerCase().includes(q)) {
        items.push({ id: s.id, type: 'Learning', title: s.title, subtitle: s.category, module: 'learning' });
      }
    }
    for (const f of customForms) {
      if (f.title.toLowerCase().includes(q) || (f.description || '').toLowerCase().includes(q)) {
        items.push({ id: f.id, type: 'Form', title: f.title, subtitle: `${f.fields.length} fields`, module: 'forms' });
      }
    }
    for (const a of automations) {
      if (a.name.toLowerCase().includes(q) || (a.description || '').toLowerCase().includes(q)) {
        items.push({ id: a.id, type: 'Automation', title: a.name, subtitle: `${a.triggerType} → ${a.actionType}`, module: 'automations' });
      }
    }
    return items.slice(0, 25);
  }, [
    queryText,
    wsPages,
    customDbs,
    tasks,
    habits,
    goals,
    projects,
    notes,
    journalEntries,
    learningSubjects,
    customForms,
    automations,
    openWorkspacePage,
    openDatabase,
  ]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-[#181615]/60 backdrop-blur-xs flex items-start justify-center pt-20 px-4">
      <div
        role="dialog"
        aria-label="Global Search"
        className="w-full max-w-xl bg-[#FFFDF8] dark:bg-[#1C1917] max-card rounded-2xl overflow-hidden"
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b-2 border-[#181615] dark:border-[#49423A] bg-[#EEF2FF] dark:bg-[#1A2038]">
          <Search className="w-4 h-4 text-[#2446F5] dark:text-[#93A8FF] shrink-0" />
          <input
            type="text"
            autoFocus
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search workspace pages, databases, tasks, habits, goals, notes..."
            aria-label="Search across all LifeOS records"
            className="flex-1 bg-transparent text-sm font-medium text-[#181615] dark:text-[#F7F2E8] placeholder:text-[#575049] dark:placeholder:text-[#B8AFA3] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1.5 rounded-lg bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A] text-[#181615] dark:text-[#F7F2E8] hover:bg-[#FFEBE5] dark:hover:bg-[#2B1713]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto divide-y-2 divide-[#181615]/10 dark:divide-[#49423A]/50">
          {!queryText.trim() ? (
            <p className="p-6 text-center text-xs font-medium text-[#575049] dark:text-[#B8AFA3]">
              Start typing to search your personal LifeOS workspace.
            </p>
          ) : results.length === 0 ? (
            <p className="p-6 text-center text-xs font-medium text-[#575049] dark:text-[#B8AFA3]">
              No matching records found for "{queryText}".
            </p>
          ) : (
            results.map((r) => (
              <button
                key={`${r.type}_${r.id}`}
                type="button"
                onClick={() => {
                  if (r.onOpen) r.onOpen();
                  else setActiveModule(r.module);
                  onClose();
                }}
                className="w-full px-4 py-3 text-left hover:bg-[#FFF4D6] dark:hover:bg-[#272011] flex items-center justify-between gap-3 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#181615] dark:text-[#F7F2E8] truncate">{r.title}</p>
                  <p className="text-xs text-[#575049] dark:text-[#B8AFA3]">{r.type} · {r.subtitle}</p>
                </div>
                <span className="text-xs font-bold text-[#2446F5] dark:text-[#93A8FF] shrink-0">Open</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export function QuickAddModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, notify, preferences } = useLifeOS();
  const [kind, setKind] = useState<'task' | 'habit' | 'note' | 'expense' | 'event'>('task');
  const [title, setTitle] = useState('');
  const [extra, setExtra] = useState('');
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);

  if (!open || !user) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !user) return;
    setSaving(true);
    try {
      const today = toDateKey();
      if (kind === 'task') {
        await createRecord(user.uid, 'tasks', makeId('tsk'), {
          title: title.trim(),
          priority: 'Medium',
          status: 'Not Started',
          dueDate: today,
          category: extra.trim() || 'Personal',
          recurrence: 'none',
          isMyDay: true,
          archived: false,
        });
        notify('Task added to My Day.');
      } else if (kind === 'habit') {
        await createRecord(user.uid, 'habits', makeId('hab'), {
          name: title.trim(),
          category: extra.trim() || 'Personal Development',
          frequency: 'daily',
          trackingType: 'boolean',
          targetValue: 1,
          measurementUnit: 'completed',
          status: 'active',
          startDate: today,
          color: preferences.accentColor || '#2446F5',
        });
        notify('Habit created.');
      } else if (kind === 'note') {
        await createRecord(user.uid, 'notes', makeId('not'), {
          title: title.trim(),
          content: extra.trim() || '',
          folder: 'Quick Notes',
          pinned: false,
          archived: false,
        });
        notify('Note saved.');
      } else if (kind === 'expense') {
        const val = Number(amount);
        if (!Number.isFinite(val) || val <= 0) {
          notify('Please enter a valid positive INR amount.', 'error');
          setSaving(false);
          return;
        }
        await createRecord(user.uid, 'transactions', makeId('tx'), {
          type: 'expense',
          amount: val,
          currency: 'INR',
          category: extra.trim() || 'General',
          description: title.trim(),
          date: today,
          recurring: false,
        });
        notify(`Logged ₹${val} expense.`);
      } else if (kind === 'event') {
        await createRecord(user.uid, 'calendar_events', makeId('evt'), {
          title: title.trim(),
          eventType: 'event',
          date: today,
          startTime: extra.trim() || '10:00',
          endTime: '11:00',
          allDay: false,
          recurrence: 'none',
          color: preferences.accentColor || '#2446F5',
        });
        notify('Event scheduled for today.');
      }
      setTitle('');
      setExtra('');
      setAmount('');
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-[#181615]/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-label="Quick Add to LifeOS"
        className="w-full max-w-md bg-[#FFFDF8] dark:bg-[#1C1917] max-card rounded-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 bg-[#FFF4D6] dark:bg-[#272011] border-b-2 border-[#181615] dark:border-[#49423A]">
          <h3 className="font-display font-bold text-lg text-[#181615] dark:text-[#F7F2E8]">
            Quick Add
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick add"
            className="p-1.5 rounded-lg bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A] text-[#181615] dark:text-[#F7F2E8] hover:bg-[#FFEBE5] dark:hover:bg-[#2B1713]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6">
          <div className="flex flex-wrap gap-1.5 bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] p-1 rounded-xl mb-4">
            {(['task', 'habit', 'note', 'expense', 'event'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={`flex-1 py-1.5 px-2 text-xs font-bold capitalize rounded-lg transition-colors whitespace-nowrap ${
                  kind === k
                    ? 'bg-[#F4A900] text-[#181615] border-2 border-[#181615] shadow-[2px_2px_0px_#181615]'
                    : 'text-[#575049] dark:text-[#B8AFA3] hover:text-[#181615] dark:hover:text-[#F7F2E8]'
                }`}
              >
                {k}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label htmlFor="quick-title" className="block text-xs font-bold uppercase tracking-wider text-[#181615] dark:text-[#F7F2E8] mb-1">
                {kind === 'expense' ? 'Description' : 'Title'}
              </label>
              <input
                id="quick-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  kind === 'task'
                    ? 'e.g. Finish project draft'
                    : kind === 'habit'
                    ? 'e.g. Read 20 minutes'
                    : kind === 'expense'
                    ? 'e.g. Lunch or Metro'
                    : kind === 'event'
                    ? 'e.g. Study session'
                    : 'Note title'
                }
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl text-[#181615] dark:text-[#F7F2E8] focus:outline-none focus:border-[#2446F5]"
              />
            </div>

            {kind === 'expense' && (
              <div>
                <label htmlFor="quick-amount" className="block text-xs font-bold uppercase tracking-wider text-[#181615] dark:text-[#F7F2E8] mb-1">
                  Amount (INR ₹)
                </label>
                <input
                  id="quick-amount"
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="250"
                  className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl text-[#181615] dark:text-[#F7F2E8] focus:outline-none focus:border-[#2446F5]"
                />
              </div>
            )}

            <div>
              <label htmlFor="quick-extra" className="block text-xs font-bold uppercase tracking-wider text-[#181615] dark:text-[#F7F2E8] mb-1">
                {kind === 'note' ? 'Content' : kind === 'event' ? 'Start Time (HH:MM)' : 'Category'}
              </label>
              <input
                id="quick-extra"
                type="text"
                value={extra}
                onChange={(e) => setExtra(e.target.value)}
                placeholder={kind === 'note' ? 'Write quick thoughts...' : kind === 'event' ? '14:00' : 'Personal'}
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl text-[#181615] dark:text-[#F7F2E8] focus:outline-none focus:border-[#2446F5]"
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold text-[#181615] dark:text-[#F7F2E8] bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl hover:bg-[#FFEBE5] dark:hover:bg-[#2B1713]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-bold text-white bg-[#2446F5] hover:bg-[#1B36C7] max-btn rounded-xl disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save Record'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
