import React, { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { Command, CornerDownLeft, Search, X } from 'lucide-react';
import { db } from '../firebase';
import { useLifeOS } from '../context/LifeOSContext';
import { createRecord, makeId } from '../services/lifeosService';
import { toDateKey } from '../utils/lifeosLogic';
import { filterPaletteCommands, type PaletteCommand } from '../utils/keyboardLogic';
import type { ModuleId } from '../types/lifeos';
import type { CustomDatabase, WorkspacePage } from '../types/workspace';

interface SearchResultRow {
  key: string;
  badge: string;
  title: string;
  subtitle: string;
  shortcut?: string[];
  run: () => void;
}

export function GlobalSearchModal({
  open,
  onClose,
  onOpenQuickAdd,
  onToggleSidebar,
  onOpenShortcuts,
}: {
  open: boolean;
  onClose: () => void;
  onOpenQuickAdd?: () => void;
  onToggleSidebar?: () => void;
  onOpenShortcuts?: () => void;
}) {
  const {
    user,
    preferences,
    updatePrefs,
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
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [wsPages, setWsPages] = useState<WorkspacePage[]>([]);
  const [customDbs, setCustomDbs] = useState<CustomDatabase[]>([]);

  useEffect(() => {
    if (!open) {
      setQueryText('');
      setSelectedIndex(0);
      return;
    }
    if (!user) return;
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

  const rows: SearchResultRow[] = useMemo(() => {
    const runCommand = (cmd: PaletteCommand) => {
      if (cmd.moduleId) {
        setActiveModule(cmd.moduleId);
      } else if (cmd.actionId === 'quick_add') {
        onOpenQuickAdd?.();
      } else if (cmd.actionId === 'toggle_theme') {
        updatePrefs({ theme: preferences.theme === 'dark' ? 'light' : 'dark' });
      } else if (cmd.actionId === 'toggle_sidebar') {
        onToggleSidebar?.();
      } else if (cmd.actionId === 'open_shortcuts') {
        onOpenShortcuts?.();
      }
      onClose();
    };

    const trimmed = queryText.trim();
    const isCommandOnly = trimmed.startsWith('>');
    const matchedCommands = filterPaletteCommands(trimmed).map<SearchResultRow>((cmd) => ({
      key: `cmd_${cmd.id}`,
      badge: cmd.category,
      title: cmd.label,
      subtitle: cmd.subtitle,
      shortcut: cmd.shortcut,
      run: () => runCommand(cmd),
    }));

    if (!trimmed) {
      return matchedCommands;
    }
    if (isCommandOnly) {
      return matchedCommands;
    }

    const q = trimmed.toLowerCase();
    const items: SearchResultRow[] = [];

    for (const p of wsPages) {
      if (p.isDeleted) continue;
      if (p.title.toLowerCase().includes(q) || (p.plainText || '').toLowerCase().includes(q)) {
        items.push({
          key: `pg_${p.id}`,
          badge: 'Workspace Page',
          title: p.title,
          subtitle: `${p.wordCount ?? 0} words`,
          run: () => {
            openWorkspacePage(p.id);
            onClose();
          },
        });
      }
    }
    for (const d of customDbs) {
      if (d.isDeleted) continue;
      if (d.name.toLowerCase().includes(q) || (d.description || '').toLowerCase().includes(q)) {
        items.push({
          key: `db_${d.id}`,
          badge: 'Database',
          title: d.name,
          subtitle: d.isInline ? 'Inline DB' : 'Full-page DB',
          run: () => {
            openDatabase(d.id);
            onClose();
          },
        });
      }
    }

    const pushModuleItem = (id: string, badge: string, title: string, subtitle: string, module: ModuleId) => {
      items.push({
        key: `${badge}_${id}`,
        badge,
        title,
        subtitle,
        run: () => {
          setActiveModule(module);
          onClose();
        },
      });
    };

    for (const t of tasks) {
      if (t.title.toLowerCase().includes(q)) {
        pushModuleItem(t.id, 'Task', t.title, `${t.status} · ${t.priority}`, 'tasks');
      }
    }
    for (const h of habits) {
      if (h.name.toLowerCase().includes(q)) {
        pushModuleItem(h.id, 'Habit', h.name, `${h.category} · ${h.frequency}`, 'habits');
      }
    }
    for (const g of goals) {
      if (g.title.toLowerCase().includes(q)) {
        pushModuleItem(g.id, 'Goal', g.title, `${g.category} · ${g.progress}%`, 'goals');
      }
    }
    for (const p of projects) {
      if (p.name.toLowerCase().includes(q)) {
        pushModuleItem(p.id, 'Project', p.name, p.status, 'projects');
      }
    }
    for (const n of notes) {
      if (n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)) {
        pushModuleItem(n.id, 'Note', n.title, n.folder, 'notes');
      }
    }
    for (const j of journalEntries) {
      if ((j.title || '').toLowerCase().includes(q) || j.highlight.toLowerCase().includes(q)) {
        pushModuleItem(j.id, 'Journal', j.title || j.dateKey, j.mood, 'journal');
      }
    }
    for (const s of learningSubjects) {
      if (s.title.toLowerCase().includes(q)) {
        pushModuleItem(s.id, 'Learning', s.title, s.category, 'learning');
      }
    }
    for (const f of customForms) {
      if (f.title.toLowerCase().includes(q) || (f.description || '').toLowerCase().includes(q)) {
        pushModuleItem(f.id, 'Form', f.title, `${f.fields.length} fields`, 'forms');
      }
    }
    for (const a of automations) {
      if (a.name.toLowerCase().includes(q) || (a.description || '').toLowerCase().includes(q)) {
        pushModuleItem(a.id, 'Automation', a.name, `${a.triggerType} → ${a.actionType}`, 'automations');
      }
    }

    return [...items.slice(0, 20), ...matchedCommands.slice(0, 6)];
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
    preferences.theme,
    updatePrefs,
    setActiveModule,
    openWorkspacePage,
    openDatabase,
    onOpenQuickAdd,
    onToggleSidebar,
    onOpenShortcuts,
    onClose,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [queryText, rows.length]);

  if (!open) return null;

  const activeRow = rows[selectedIndex] ?? rows[0];

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (rows.length > 0) setSelectedIndex((i) => (i + 1) % rows.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (rows.length > 0) setSelectedIndex((i) => (i - 1 + rows.length) % rows.length);
    } else if (e.key === 'Enter') {
      if (activeRow) {
        e.preventDefault();
        activeRow.run();
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1A2130]/50 backdrop-blur-xs flex items-start justify-center pt-16 sm:pt-20 px-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="Command Palette and Global Search"
        className="w-full max-w-2xl max-card rounded-3xl overflow-hidden"
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[#CBD5E1]/40 dark:border-white/10">
          <span className="w-8 h-8 rounded-xl neu-inset flex items-center justify-center shrink-0">
            {queryText.trim().startsWith('>') ? (
              <Command className="w-4 h-4 text-[#2446F5] dark:text-[#8FA8FF]" />
            ) : (
              <Search className="w-4 h-4 text-[#2446F5] dark:text-[#8FA8FF]" />
            )}
          </span>
          <input
            type="text"
            autoFocus
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search pages, databases, tasks, or type '>' for commands..."
            aria-label="Search or run command across LifeOS"
            className="flex-1 bg-transparent text-sm font-medium text-[#1A2130] dark:text-[#EEF2F7] placeholder:text-[#64748B] dark:placeholder:text-[#94A3B8] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="p-1.5 rounded-xl max-btn bg-[#ECF0F7] dark:bg-[#232832] text-[#1A2130] dark:text-[#EEF2F7]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2 space-y-1">
          {rows.length === 0 ? (
            <p className="p-8 text-center text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
              No matching commands or records found for "{queryText}".
            </p>
          ) : (
            rows.map((r, idx) => {
              const selected = idx === selectedIndex;
              return (
                <button
                  key={r.key}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={r.run}
                  className={`w-full px-3.5 py-2.5 rounded-2xl text-left flex items-center justify-between gap-3 transition-all ${
                    selected
                      ? 'neu-inset text-[#2446F5] dark:text-[#8FA8FF]'
                      : 'hover:bg-[#E3E9F2]/60 dark:hover:bg-[#282E3A]/60 text-[#1A2130] dark:text-[#EEF2F7]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{r.title}</p>
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8] truncate">
                      {r.badge} · {r.subtitle}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {r.shortcut ? (
                      r.shortcut.map((k) => (
                        <kbd key={k} className="neu-kbd">
                          {k}
                        </kbd>
                      ))
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#2446F5] dark:text-[#8FA8FF]">
                        Open <CornerDownLeft className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-[#CBD5E1]/40 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="neu-kbd">↑↓</kbd> Navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="neu-kbd">↵</kbd> Execute
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="neu-kbd">Esc</kbd> Close
            </span>
          </div>
          <span className="inline-flex items-center gap-1">
            Type <kbd className="neu-kbd">&gt;</kbd> for commands · <kbd className="neu-kbd">?</kbd> all shortcuts
          </span>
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
    <div
      className="fixed inset-0 z-50 bg-[#1A2130]/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="Quick Add to LifeOS"
        className="w-full max-w-md max-card rounded-3xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#CBD5E1]/40 dark:border-white/10">
          <h3 className="font-display font-bold text-lg text-[#1A2130] dark:text-[#EEF2F7]">
            Quick Add
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick add"
            className="p-1.5 rounded-xl max-btn bg-[#ECF0F7] dark:bg-[#232832] text-[#1A2130] dark:text-[#EEF2F7]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6">
          <div className="flex flex-wrap gap-1.5 neu-inset p-1.5 rounded-2xl mb-4">
            {(['task', 'habit', 'note', 'expense', 'event'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                className={`flex-1 py-1.5 px-2 text-xs font-bold capitalize rounded-xl transition-all whitespace-nowrap ${
                  kind === k
                    ? 'max-btn bg-[#2446F5] text-white'
                    : 'text-[#475569] dark:text-[#CBD5E1] hover:text-[#1A2130] dark:hover:text-[#EEF2F7]'
                }`}
              >
                {k}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="quick-title" className="block text-xs font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8] mb-1.5">
                {kind === 'expense' ? 'Description' : 'Title'}
              </label>
              <input
                id="quick-title"
                type="text"
                autoFocus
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
                className="w-full px-3.5 py-2.5 text-sm neu-inset rounded-2xl text-[#1A2130] dark:text-[#EEF2F7] focus:outline-none"
              />
            </div>

            {kind === 'expense' && (
              <div>
                <label htmlFor="quick-amount" className="block text-xs font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8] mb-1.5">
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
                  className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums neu-inset rounded-2xl text-[#1A2130] dark:text-[#EEF2F7] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label htmlFor="quick-extra" className="block text-xs font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8] mb-1.5">
                {kind === 'note' ? 'Content' : kind === 'event' ? 'Start Time (HH:MM)' : 'Category'}
              </label>
              <input
                id="quick-extra"
                type="text"
                value={extra}
                onChange={(e) => setExtra(e.target.value)}
                placeholder={kind === 'note' ? 'Write quick thoughts...' : kind === 'event' ? '14:00' : 'Personal'}
                className="w-full px-3.5 py-2.5 text-sm neu-inset rounded-2xl text-[#1A2130] dark:text-[#EEF2F7] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-bold text-[#1A2130] dark:text-[#EEF2F7] bg-[#ECF0F7] dark:bg-[#232832] max-btn rounded-2xl"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-bold text-white bg-[#2446F5] hover:bg-[#1B36C7] max-btn rounded-2xl disabled:opacity-60"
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
