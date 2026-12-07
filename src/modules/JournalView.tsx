import React, { useMemo, useState } from 'react';
import { BookHeart, Edit3, Plus, Search, Trash2, X } from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { createRecord, deleteRecord, makeId, updateRecord } from '../services/lifeosService';
import type { JournalEntry } from '../types/lifeos';
import { toDateKey } from '../utils/lifeosLogic';
import { getMaxCardSurface, MAX_JEWEL_WASHES } from '../utils/themeStyles';

const REFLECTION_PROMPTS = [
  'What gave me the most energy and clarity today?',
  'What small win am I grateful for right now?',
  'What distracted me today and how can I adjust tomorrow?',
  'What is one thing I learned or practiced deeply today?',
  'If tomorrow could only accomplish one meaningful outcome, what should it be?',
];

const MOODS: JournalEntry['mood'][] = ['great', 'good', 'neutral', 'low', 'stressed'];

export function JournalView() {
  const { user, preferences, journalEntries, notify } = useLifeOS();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<JournalEntry | null>(null);

  const [dateKey, setDateKey] = useState(toDateKey());
  const [title, setTitle] = useState('');
  const [promptUsed, setPromptUsed] = useState(REFLECTION_PROMPTS[0]);
  const [highlight, setHighlight] = useState('');
  const [challenge, setChallenge] = useState('');
  const [lesson, setLesson] = useState('');
  const [mood, setMood] = useState<JournalEntry['mood']>('good');
  const [freeform, setFreeform] = useState('');
  const [saving, setSaving] = useState(false);

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const openCreate = () => {
    setEditing(null);
    setDateKey(toDateKey());
    setTitle('');
    setPromptUsed(REFLECTION_PROMPTS[0]);
    setHighlight('');
    setChallenge('');
    setLesson('');
    setMood('good');
    setFreeform('');
    setModalOpen(true);
  };

  const openEdit = (entry: JournalEntry) => {
    setEditing(entry);
    setDateKey(entry.dateKey);
    setTitle(entry.title || '');
    setPromptUsed(entry.promptUsed || REFLECTION_PROMPTS[0]);
    setHighlight(entry.highlight);
    setChallenge(entry.challenge || '');
    setLesson(entry.lesson || '');
    setMood(entry.mood);
    setFreeform(entry.freeform || '');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !highlight.trim()) return;
    setSaving(true);
    try {
      const payload = {
        dateKey,
        title: title.trim() || undefined,
        promptUsed,
        highlight: highlight.trim(),
        challenge: challenge.trim() || undefined,
        lesson: lesson.trim() || undefined,
        mood,
        freeform: freeform.trim() || undefined,
      };
      if (editing) {
        await updateRecord(user.uid, 'journal_entries', editing.id, payload);
        notify('Journal entry updated.');
      } else {
        await createRecord(user.uid, 'journal_entries', makeId('jrn'), payload);
        notify('Journal entry saved.');
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...journalEntries]
      .filter((e) => {
        if (!q) return true;
        return `${e.title || ''} ${e.highlight} ${e.challenge || ''} ${e.lesson || ''} ${e.freeform || ''} ${e.dateKey}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
  }, [journalEntries, search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#181615] dark:text-[#F7F2E8]">Daily Journal</h1>
          <p className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] mt-0.5">
            Structured daily reflections, highlights, challenges, lessons learned, and mood history.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#7C2AE8] hover:bg-[#661DC7] px-4 py-2 text-xs font-bold text-white max-btn"
        >
          <Plus className="h-3.5 w-3.5" />
          Write Entry
        </button>
      </div>

      <div className={`${cardSurface} rounded-2xl p-3`}>
        <div className="relative">
          <Search className="h-4 w-4 text-[#575049] dark:text-[#B8AFA3] absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search journal reflections, highlights, or dates..."
            className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] pl-9 pr-3 py-2 text-sm font-medium"
          />
        </div>
      </div>

      {filteredEntries.length === 0 ? (
        <div className={`${cardSurface} rounded-2xl p-10 text-center space-y-3`}>
          <BookHeart className="h-8 w-8 text-[#7C2AE8] dark:text-[#C59BFF] mx-auto" />
          <p className="text-sm font-medium text-[#575049] dark:text-[#B8AFA3]">
            No journal entries yet. Record your first daily reflection.
          </p>
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#7C2AE8] hover:bg-[#661DC7] px-4 py-2 text-xs font-bold text-white max-btn"
          >
            <Plus className="h-3.5 w-3.5" />
            New Reflection
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {filteredEntries.map((entry) => (
            <div key={entry.id} className={`${cardSurface} rounded-2xl p-5 space-y-4`}>
              <div className="flex items-start justify-between gap-3 pb-3 border-b-2 border-[#181615]/10 dark:border-[#49423A]/60">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#181615] dark:text-[#F7F2E8]">
                    {entry.title || `Reflection · ${entry.dateKey}`}
                  </h3>
                  <div className="text-xs font-mono font-bold text-[#7C2AE8] dark:text-[#C59BFF] capitalize tabular-nums mt-0.5">
                    {entry.dateKey} · Mood: {entry.mood}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => openEdit(entry)} className="p-1.5 text-[#575049] hover:text-[#181615] dark:text-[#B8AFA3] dark:hover:text-[#F7F2E8]">
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => user && deleteRecord(user.uid, 'journal_entries', entry.id).then(() => notify('Entry deleted.'))}
                    className="p-1.5 text-[#575049] hover:text-[#EA4C2B]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                <div className={`p-3 rounded-xl border-2 border-[#181615] dark:border-[#49423A] ${MAX_JEWEL_WASHES[1]}`}>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#9A6500] dark:text-[#F4A900] mb-1">Daily Highlight</div>
                  <p className="text-[#181615] dark:text-[#F7F2E8] font-medium">{entry.highlight}</p>
                </div>
                {entry.challenge && (
                  <div className={`p-3 rounded-xl border-2 border-[#181615] dark:border-[#49423A] ${MAX_JEWEL_WASHES[3]}`}>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#EA4C2B] dark:text-[#FF957E] mb-1">Challenge</div>
                    <p className="text-[#181615] dark:text-[#F7F2E8] font-medium">{entry.challenge}</p>
                  </div>
                )}
                {entry.lesson && (
                  <div className={`p-3 rounded-xl border-2 border-[#181615] dark:border-[#49423A] ${MAX_JEWEL_WASHES[2]}`}>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#0E8A5E] dark:text-[#5CD6A9] mb-1">Lesson Learned</div>
                    <p className="text-[#181615] dark:text-[#F7F2E8] font-medium">{entry.lesson}</p>
                  </div>
                )}
              </div>

              {entry.freeform && (
                <div className="border-t-2 border-[#181615]/10 dark:border-[#49423A]/60 pt-3 text-sm text-[#181615] dark:text-[#F7F2E8] whitespace-pre-wrap leading-relaxed">
                  {entry.freeform}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#181615]/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl bg-[#FFFDF8] dark:bg-[#1C1917] max-card overflow-hidden my-8">
            <div className="flex items-center justify-between px-6 py-4 bg-[#F3EBFF] dark:bg-[#211730] border-b-2 border-[#181615] dark:border-[#49423A]">
              <h2 className="font-display text-lg font-bold text-[#181615] dark:text-[#F7F2E8]">
                {editing ? 'Edit Journal Entry' : 'New Daily Reflection'}
              </h2>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={dateKey}
                    onChange={(e) => setDateKey(e.target.value)}
                    className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Mood</label>
                  <select
                    value={mood}
                    onChange={(e) => setMood(e.target.value as JournalEntry['mood'])}
                    className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-medium capitalize"
                  >
                    {MOODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Title (optional)</label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="End of day clarity"
                  className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Reflection Prompt</label>
                <select
                  value={promptUsed}
                  onChange={(e) => setPromptUsed(e.target.value)}
                  className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-xs font-medium"
                >
                  {REFLECTION_PROMPTS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Daily Highlight *</label>
                <input
                  required
                  value={highlight}
                  onChange={(e) => setHighlight(e.target.value)}
                  placeholder="Best moment or accomplishment today"
                  className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-medium"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Challenge</label>
                  <input
                    value={challenge}
                    onChange={(e) => setChallenge(e.target.value)}
                    className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-medium"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Lesson Learned</label>
                  <input
                    value={lesson}
                    onChange={(e) => setLesson(e.target.value)}
                    className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-medium"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Freeform Thoughts</label>
                <textarea
                  rows={4}
                  value={freeform}
                  onChange={(e) => setFreeform(e.target.value)}
                  placeholder="Write freely..."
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
                  className="rounded-xl bg-[#7C2AE8] hover:bg-[#661DC7] px-5 py-2 text-xs font-bold text-white max-btn disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
