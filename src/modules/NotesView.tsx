import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, FileText, Folder, Pin, Plus, Search, Trash2 } from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { createRecord, deleteRecord, makeId, updateRecord } from '../services/lifeosService';
import type { Note } from '../types/lifeos';
import { getMaxCardSurface } from '../utils/themeStyles';

export function NotesView() {
  const { user, preferences, notes, notify } = useLifeOS();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState('All');
  const [showArchived, setShowArchived] = useState(false);

  const [draftTitle, setDraftTitle] = useState('');
  const [draftFolder, setDraftFolder] = useState('Personal');
  const [draftTagsRaw, setDraftTagsRaw] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const saveTimerRef = useRef<number | null>(null);

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const folders = useMemo(() => {
    const set = new Set<string>(['Personal', 'Work', 'Study', 'Ideas']);
    notes.forEach((n) => n.folder && set.add(n.folder));
    return ['All', ...Array.from(set)];
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notes
      .filter((n) => (showArchived ? n.archived : !n.archived))
      .filter((n) => folderFilter === 'All' || n.folder === folderFilter)
      .filter((n) => {
        if (!q) return true;
        return `${n.title} ${n.content} ${n.folder} ${(n.tags || []).join(' ')}`.toLowerCase().includes(q);
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }, [notes, showArchived, folderFilter, search]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === selectedId) || filteredNotes[0] || null,
    [notes, selectedId, filteredNotes]
  );

  // Sync draft editor when activeNote changes
  useEffect(() => {
    if (!activeNote) {
      setDraftTitle('');
      setDraftFolder('Personal');
      setDraftTagsRaw('');
      setDraftContent('');
      setSaveState('idle');
      return;
    }
    setSelectedId(activeNote.id);
    setDraftTitle(activeNote.title);
    setDraftFolder(activeNote.folder || 'Personal');
    setDraftTagsRaw((activeNote.tags || []).join(', '));
    setDraftContent(activeNote.content);
    setSaveState('saved');
  }, [activeNote?.id]);

  const scheduleAutosave = (
    note: Note,
    nextTitle: string,
    nextFolder: string,
    nextTagsRaw: string,
    nextContent: string
  ) => {
    if (!user) return;
    setSaveState('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(async () => {
      const tags = nextTagsRaw
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      await updateRecord(user.uid, 'notes', note.id, {
        title: nextTitle.trim() || 'Untitled Note',
        folder: nextFolder.trim() || 'Personal',
        tags,
        content: nextContent,
      });
      setSaveState('saved');
    }, 1200);
  };

  const handleCreateNote = async () => {
    if (!user) return;
    const id = makeId('not');
    await createRecord(user.uid, 'notes', id, {
      title: 'Untitled Note',
      content: '',
      folder: folderFilter !== 'All' ? folderFilter : 'Personal',
      tags: [],
      pinned: false,
      archived: false,
    });
    setSelectedId(id);
    notify('Note created.');
  };

  const handleTogglePin = async (n: Note) => {
    if (!user) return;
    await updateRecord(user.uid, 'notes', n.id, { pinned: !n.pinned });
  };

  const handleToggleArchive = async (n: Note) => {
    if (!user) return;
    await updateRecord(user.uid, 'notes', n.id, { archived: !n.archived });
    notify(n.archived ? 'Note restored.' : 'Note archived.');
  };

  const handleDelete = async (n: Note) => {
    if (!user) return;
    await deleteRecord(user.uid, 'notes', n.id);
    if (selectedId === n.id) setSelectedId(null);
    notify('Note deleted.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#181615] dark:text-[#F7F2E8]">Notes & Knowledge Base</h1>
          <p className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] mt-0.5">
            Organize structured notes by folder and tags with automatic cloud saving.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setShowArchived((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold max-btn ${
              showArchived
                ? 'bg-[#F4A900] text-[#181615]'
                : 'bg-[#FFFDF8] dark:bg-[#1C1917] text-[#181615] dark:text-[#F7F2E8]'
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            {showArchived ? 'Viewing Archived' : 'Archived'}
          </button>
          <button
            onClick={handleCreateNote}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2446F5] hover:bg-[#1B36C7] px-4 py-2 text-xs font-bold text-white max-btn"
          >
            <Plus className="h-3.5 w-3.5" />
            New Note
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 min-h-[540px]">
        {/* Left List */}
        <div className={`${cardSurface} rounded-2xl p-4 flex flex-col gap-3`}>
          <div className="relative">
            <Search className="h-4 w-4 text-[#575049] dark:text-[#B8AFA3] absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes & tags..."
              className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] pl-9 pr-3 py-1.5 text-sm font-medium"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {folders.map((f) => (
              <button
                key={f}
                onClick={() => setFolderFilter(f)}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold whitespace-nowrap border-2 ${
                  folderFilter === f
                    ? 'bg-[#F4A900] text-[#181615] border-[#181615] shadow-[2px_2px_0px_#181615]'
                    : 'bg-[#FAF5EA] dark:bg-[#141210] border-transparent text-[#575049] dark:text-[#B8AFA3]'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto space-y-1.5">
            {filteredNotes.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#575049] dark:text-[#B8AFA3]">
                No notes match your filter.
              </div>
            ) : (
              filteredNotes.map((n) => (
                <button
                  key={n.id}
                  onClick={() => setSelectedId(n.id)}
                  className={`w-full text-left py-2.5 px-3 rounded-xl border-2 transition-colors ${
                    activeNote?.id === n.id
                      ? 'bg-[#EEF2FF] dark:bg-[#1A2038] border-[#181615] dark:border-[#93A8FF]'
                      : 'border-transparent hover:bg-[#FAF5EA] dark:hover:bg-[#141210]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#181615] dark:text-[#F7F2E8] truncate">
                      {n.title || 'Untitled Note'}
                    </span>
                    {n.pinned && <Pin className="h-3.5 w-3.5 text-[#2446F5] dark:text-[#93A8FF] shrink-0" />}
                  </div>
                  <div className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] mt-0.5 truncate">
                    {n.folder}
                    {n.tags && n.tags.length > 0 ? ` · ${n.tags.join(', ')}` : ''}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Editor */}
        <div className={`${cardSurface} rounded-2xl p-5 lg:col-span-2 flex flex-col`}>
          {!activeNote ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-12">
              <FileText className="h-8 w-8 text-[#575049] dark:text-[#B8AFA3] mb-3" />
              <p className="text-sm font-medium text-[#575049] dark:text-[#B8AFA3] mb-3">Select a note or create a new one to start writing.</p>
              <button
                onClick={handleCreateNote}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#2446F5] hover:bg-[#1B36C7] px-4 py-2 text-xs font-bold text-white max-btn"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Note
              </button>
            </div>
          ) : (
            <div className="flex flex-col h-full gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#181615]/15 dark:border-[#49423A] pb-3">
                <input
                  value={draftTitle}
                  onChange={(e) => {
                    setDraftTitle(e.target.value);
                    scheduleAutosave(activeNote, e.target.value, draftFolder, draftTagsRaw, draftContent);
                  }}
                  placeholder="Note Title"
                  className="font-display text-xl font-extrabold text-[#181615] dark:text-[#F7F2E8] bg-transparent outline-none flex-1 min-w-[200px]"
                />
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold text-[#0E8A5E] dark:text-[#5CD6A9]">
                    {saveState === 'saving' ? 'Saving...' : saveState === 'saved' ? 'Saved' : ''}
                  </span>
                  <button
                    onClick={() => handleTogglePin(activeNote)}
                    className={`p-1.5 rounded-lg border-2 ${
                      activeNote.pinned
                        ? 'text-[#2446F5] bg-[#EEF2FF] dark:bg-[#1A2038] border-[#181615] dark:border-[#49423A]'
                        : 'border-transparent text-[#575049] hover:text-[#181615] dark:text-[#B8AFA3] dark:hover:text-[#F7F2E8]'
                    }`}
                    title={activeNote.pinned ? 'Unpin' : 'Pin'}
                  >
                    <Pin className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleToggleArchive(activeNote)}
                    className="p-1.5 rounded-lg text-[#575049] hover:text-[#181615] dark:text-[#B8AFA3] dark:hover:text-[#F7F2E8]"
                    title={activeNote.archived ? 'Restore' : 'Archive'}
                  >
                    <Archive className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(activeNote)}
                    className="p-1.5 rounded-lg text-[#575049] hover:text-[#EA4C2B]"
                    title="Delete"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex items-center gap-2">
                  <Folder className="h-4 w-4 text-[#575049] dark:text-[#B8AFA3] shrink-0" />
                  <input
                    value={draftFolder}
                    onChange={(e) => {
                      setDraftFolder(e.target.value);
                      scheduleAutosave(activeNote, draftTitle, e.target.value, draftTagsRaw, draftContent);
                    }}
                    placeholder="Folder"
                    className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-2.5 py-1.5 text-xs font-bold"
                  />
                </div>
                <input
                  value={draftTagsRaw}
                  onChange={(e) => {
                    setDraftTagsRaw(e.target.value);
                    scheduleAutosave(activeNote, draftTitle, draftFolder, e.target.value, draftContent);
                  }}
                  placeholder="Tags (comma-separated)"
                  className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-2.5 py-1.5 text-xs font-medium"
                />
              </div>

              <textarea
                value={draftContent}
                onChange={(e) => {
                  setDraftContent(e.target.value);
                  scheduleAutosave(activeNote, draftTitle, draftFolder, draftTagsRaw, e.target.value);
                }}
                placeholder="Write Markdown or structured notes here..."
                className="flex-1 min-h-[340px] w-full resize-none rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] p-4 text-sm leading-relaxed text-[#181615] dark:text-[#F7F2E8] outline-none font-mono"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
