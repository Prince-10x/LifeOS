import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowUpRight,
  FileText,
  Folder,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Tag,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import {
  AiServiceError,
  normalizeAiModel,
  runWorkspaceCopilot,
  type WorkspaceCopilotResult,
} from '../services/aiService';
import { createRecord, deleteRecord, makeId, updateRecord } from '../services/lifeosService';
import { createWorkspacePage, ensureDefaultWorkspace } from '../services/workspaceService';
import type { Note } from '../types/lifeos';
import { getMaxCardSurface, MAX_JEWEL_WASHES } from '../utils/themeStyles';
import {
  buildNoteMarkdownForWorkspace,
  buildTipTapDocFromMarkdown,
  countWordsFromText,
} from '../utils/workspaceLogic';

export function NotesView() {
  const {
    user,
    preferences,
    updatePrefs,
    notes,
    workspaces,
    workspacePages,
    openWorkspacePage,
    notify,
  } = useLifeOS();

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

  // Phase 12/13 AI writing & promotion states
  const [aiBusy, setAiBusy] = useState<'proofread' | 'summarize' | 'promote' | null>(null);
  const [aiError, setAiError] = useState<{ message: string; retryable: boolean; action: 'proofread' | 'summarize' } | null>(null);
  const [aiSummaryResult, setAiSummaryResult] = useState<WorkspaceCopilotResult | null>(null);
  const [summaryFeedback, setSummaryFeedback] = useState<'up' | 'down' | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<string | null>(null);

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

  useEffect(() => {
    if (!activeNote) {
      setDraftTitle('');
      setDraftFolder('Personal');
      setDraftTagsRaw('');
      setDraftContent('');
      setSaveState('idle');
      setAiSummaryResult(null);
      setAiError(null);
      setUndoSnapshot(null);
      return;
    }
    setSelectedId(activeNote.id);
    setDraftTitle(activeNote.title);
    setDraftFolder(activeNote.folder || 'Personal');
    setDraftTagsRaw((activeNote.tags || []).join(', '));
    setDraftContent(activeNote.content);
    setSaveState('saved');
    setAiSummaryResult(null);
    setSummaryFeedback(null);
    setAiError(null);
    setUndoSnapshot(null);
  }, [activeNote?.id]);

  const parseTagsRaw = (raw: string) =>
    raw
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

  const persistImmediate = async (
    note: Note,
    nextTitle: string,
    nextFolder: string,
    nextTagsRaw: string,
    nextContent: string
  ) => {
    if (!user) return;
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    setSaveState('saving');
    await updateRecord(user.uid, 'notes', note.id, {
      title: nextTitle.trim() || 'Untitled Note',
      folder: nextFolder.trim() || 'Personal',
      tags: parseTagsRaw(nextTagsRaw),
      content: nextContent,
    });
    setSaveState('saved');
  };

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
      await updateRecord(user.uid, 'notes', note.id, {
        title: nextTitle.trim() || 'Untitled Note',
        folder: nextFolder.trim() || 'Personal',
        tags: parseTagsRaw(nextTagsRaw),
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

  const handleAiPolish = async (overrideModel?: string) => {
    if (!activeNote || !draftContent.trim()) {
      notify('Write some note content first before polishing with AI.', 'error');
      return;
    }
    setAiBusy('proofread');
    setAiError(null);
    try {
      const res = await runWorkspaceCopilot({
        mode: 'proofread',
        tone: 'editorial',
        pageTitle: draftTitle || 'Untitled Note',
        pageContent: draftContent,
        model: overrideModel || preferences.aiModel,
      });
      const polished = (res.draftText || res.summary || '').trim();
      if (!polished) {
        setAiError({ message: 'AI returned an empty revision. Your original note was kept.', retryable: true, action: 'proofread' });
        return;
      }
      setUndoSnapshot(draftContent);
      setDraftContent(polished);
      await persistImmediate(activeNote, draftTitle, draftFolder, draftTagsRaw, polished);
      notify(`Note polished with ${res.modelUsed}.`);
    } catch (err) {
      const msg =
        err instanceof AiServiceError || err instanceof Error
          ? err.message
          : 'AI polish request failed.';
      const retryable = err instanceof AiServiceError ? err.retryable : true;
      setAiError({ message: msg, retryable, action: 'proofread' });
    } finally {
      setAiBusy(null);
    }
  };

  const handleAiSummarize = async (overrideModel?: string) => {
    if (!activeNote || !draftContent.trim()) {
      notify('Write some note content first before summarizing.', 'error');
      return;
    }
    setAiBusy('summarize');
    setAiError(null);
    setSummaryFeedback(null);
    try {
      const res = await runWorkspaceCopilot({
        mode: 'summarize',
        tone: 'concise',
        pageTitle: draftTitle || 'Untitled Note',
        pageContent: draftContent,
        model: overrideModel || preferences.aiModel,
      });
      setAiSummaryResult(res);
    } catch (err) {
      const msg =
        err instanceof AiServiceError || err instanceof Error
          ? err.message
          : 'AI summarize request failed.';
      const retryable = err instanceof AiServiceError ? err.retryable : true;
      setAiError({ message: msg, retryable, action: 'summarize' });
    } finally {
      setAiBusy(null);
    }
  };

  const handleSummaryFeedback = async (helpful: boolean) => {
    if (!user || !aiSummaryResult || summaryFeedback) return;
    setSummaryFeedback(helpful ? 'up' : 'down');
    await createRecord(
      user.uid,
      'ai_action_logs',
      makeId('ail'),
      {
        actionType: 'ai_feedback',
        summary: `${helpful ? 'Helpful' : 'Needs revision'} Note Summary (${aiSummaryResult.modelUsed}): ${(draftTitle || 'Untitled').slice(0, 120)}`.slice(0, 295),
        status: helpful ? 'executed' : 'rejected',
      },
      { hasUpdatedAt: false }
    );
    notify(helpful ? 'Summary feedback saved.' : 'Feedback logged.');
  };

  const handlePromoteToWorkspace = async () => {
    if (!user || !activeNote) return;
    setAiBusy('promote');
    try {
      const wsId =
        workspaces[0]?.id ||
        (await ensureDefaultWorkspace(user.uid, workspaces)) ||
        'ws_default';
      const tags = parseTagsRaw(draftTagsRaw);
      const md = buildNoteMarkdownForWorkspace({
        title: draftTitle,
        folder: draftFolder,
        tags,
        content: draftContent,
      });
      const contentJson = buildTipTapDocFromMarkdown(md);
      const newPageId = await createWorkspacePage(user.uid, {
        workspaceId: wsId,
        title: draftTitle.trim() || 'Untitled Note',
        icon: 'file',
        contentJson,
        order: workspacePages.length,
        tags,
      });
      notify('Promoted note to Workspace Page.');
      openWorkspacePage(newPageId);
    } finally {
      setAiBusy(null);
    }
  };

  const draftWordCount = countWordsFromText(draftContent);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--neu-hairline)]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--lifeos-ink)]">
            Notes &amp; Knowledge Base
          </h1>
          <p className="text-xs font-medium text-[var(--lifeos-muted)] mt-0.5">
            Organize structured notes by folder and tags with AI copyediting and one-click Workspace promotion.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className={`max-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 ${
              showArchived
                ? 'bg-[#D99300] text-white'
                : 'bg-[var(--neu-surface)] text-[var(--lifeos-ink)]'
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            {showArchived ? 'Viewing Archived' : 'Archived'}
          </button>
          <button
            type="button"
            onClick={handleCreateNote}
            className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[#2446F5] hover:bg-[#1B36C7] px-4 py-2 text-xs font-bold text-white whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            New Note
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 min-h-[540px]">
        {/* Left List */}
        <div className={`${cardSurface} rounded-3xl p-4 flex flex-col gap-3`}>
          <div className="relative">
            <Search className="h-4 w-4 text-[var(--lifeos-muted)] absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes & tags..."
              aria-label="Search notes"
              className="w-full rounded-xl neu-inset pl-9 pr-3 py-2 text-sm font-medium text-[var(--lifeos-ink)] placeholder:text-[var(--lifeos-muted)]"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {folders.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFolderFilter(f)}
                className={`rounded-xl px-3 py-1 text-xs font-bold whitespace-nowrap shrink-0 transition-all ${
                  folderFilter === f
                    ? 'bg-[#2446F5] text-white shadow-xs'
                    : 'neu-inset text-[var(--lifeos-muted)] hover:text-[var(--lifeos-ink)]'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto space-y-2">
            {filteredNotes.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--lifeos-muted)]">
                No notes match your filter.
              </div>
            ) : (
              filteredNotes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setSelectedId(n.id)}
                  className={`w-full text-left py-2.5 px-3.5 rounded-2xl transition-all ${
                    activeNote?.id === n.id
                      ? 'neu-inset ring-2 ring-[#2446F5]/60 bg-[#E4EAF8]/60 dark:bg-[#242B3D]/70'
                      : 'hover:bg-[var(--neu-surface-alt)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[var(--lifeos-ink)] truncate">
                      {n.title || 'Untitled Note'}
                    </span>
                    {n.pinned && <Pin className="h-3.5 w-3.5 text-[#2446F5] shrink-0" />}
                  </div>
                  <div className="text-xs font-medium text-[var(--lifeos-muted)] mt-0.5 truncate">
                    {n.folder}
                    {n.tags && n.tags.length > 0 ? ` · ${n.tags.join(', ')}` : ''}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Editor */}
        <div className={`${cardSurface} rounded-3xl p-5 lg:col-span-2 flex flex-col`}>
          {!activeNote ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-12">
              <FileText className="h-8 w-8 text-[var(--lifeos-muted)] mb-3" />
              <p className="text-sm font-medium text-[var(--lifeos-muted)] mb-3">
                Select a note or create a new one to start writing.
              </p>
              <button
                type="button"
                onClick={handleCreateNote}
                className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[#2446F5] hover:bg-[#1B36C7] px-4 py-2 text-xs font-bold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Note
              </button>
            </div>
          ) : (
            <div className="flex flex-col h-full gap-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--neu-hairline)] pb-3">
                <input
                  value={draftTitle}
                  onChange={(e) => {
                    setDraftTitle(e.target.value);
                    scheduleAutosave(activeNote, e.target.value, draftFolder, draftTagsRaw, draftContent);
                  }}
                  placeholder="Note Title"
                  aria-label="Note title"
                  className="font-display text-xl font-extrabold text-[var(--lifeos-ink)] bg-transparent outline-none flex-1 min-w-[200px]"
                />
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-mono font-bold text-[#0E8A5E] dark:text-[#5CD6A9] tabular-nums mr-1">
                    {draftWordCount} words · {saveState === 'saving' ? 'Saving…' : saveState === 'saved' ? 'Saved' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleTogglePin(activeNote)}
                    className={`max-card-flat p-1.5 rounded-xl ${
                      activeNote.pinned
                        ? 'text-[#2446F5] bg-[#E4EAF8] dark:bg-[#242B3D]'
                        : 'text-[var(--lifeos-muted)] hover:text-[var(--lifeos-ink)]'
                    }`}
                    aria-label={activeNote.pinned ? 'Unpin note' : 'Pin note'}
                    title={activeNote.pinned ? 'Unpin' : 'Pin'}
                  >
                    <Pin className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleArchive(activeNote)}
                    className="max-card-flat p-1.5 rounded-xl text-[var(--lifeos-muted)] hover:text-[var(--lifeos-ink)]"
                    aria-label={activeNote.archived ? 'Restore note' : 'Archive note'}
                    title={activeNote.archived ? 'Restore' : 'Archive'}
                  >
                    <Archive className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(activeNote)}
                    className="max-card-flat p-1.5 rounded-xl text-[var(--lifeos-muted)] hover:text-[#E04628]"
                    aria-label="Delete note"
                    title="Delete"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* AI & Workspace Promotion Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl neu-inset px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={aiBusy !== null}
                    onClick={() => handleAiPolish()}
                    className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[var(--neu-surface)] px-3 py-1.5 text-xs font-bold text-[#2446F5] dark:text-[#93B4FF] disabled:opacity-50 whitespace-nowrap"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    {aiBusy === 'proofread' ? 'Polishing…' : 'AI Polish'}
                  </button>
                  <button
                    type="button"
                    disabled={aiBusy !== null}
                    onClick={() => handleAiSummarize()}
                    className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[var(--neu-surface)] px-3 py-1.5 text-xs font-bold text-[#7C2AE8] dark:text-[#C59BFF] disabled:opacity-50 whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {aiBusy === 'summarize' ? 'Summarizing…' : 'AI Summarize'}
                  </button>
                  {undoSnapshot !== null && (
                    <button
                      type="button"
                      onClick={async () => {
                        const restored = undoSnapshot;
                        setUndoSnapshot(null);
                        setDraftContent(restored);
                        await persistImmediate(activeNote, draftTitle, draftFolder, draftTagsRaw, restored);
                        notify('Restored original note text.');
                      }}
                      className="max-btn inline-flex items-center gap-1 rounded-xl bg-[var(--neu-surface)] px-2.5 py-1.5 text-xs font-bold text-[var(--lifeos-muted)] hover:text-[var(--lifeos-ink)] whitespace-nowrap"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Undo AI Edit
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  disabled={aiBusy !== null}
                  onClick={handlePromoteToWorkspace}
                  className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[#0E8A5E] text-white px-3 py-1.5 text-xs font-bold disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  {aiBusy === 'promote' ? 'Promoting…' : 'Promote to Workspace'}
                </button>
              </div>

              {aiError && (
                <div className={`rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[3]} p-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]`}>
                  <span className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    {aiError.message}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {aiError.retryable && (
                      <>
                        <button
                          type="button"
                          disabled={aiBusy !== null}
                          onClick={() => (aiError.action === 'proofread' ? handleAiPolish() : handleAiSummarize())}
                          className="max-btn rounded-xl bg-[var(--neu-surface)] px-2.5 py-1 text-xs font-bold text-[var(--lifeos-ink)]"
                        >
                          Retry
                        </button>
                        {normalizeAiModel(preferences.aiModel) !== 'gemini-3.5-flash-lite' && (
                          <button
                            type="button"
                            disabled={aiBusy !== null}
                            onClick={async () => {
                              await updatePrefs({ aiModel: 'gemini-3.5-flash-lite' });
                              if (aiError.action === 'proofread') await handleAiPolish('gemini-3.5-flash-lite');
                              else await handleAiSummarize('gemini-3.5-flash-lite');
                            }}
                            className="max-btn rounded-xl bg-[#2446F5] px-2.5 py-1 text-xs font-bold text-white"
                          >
                            Try Flash Lite
                          </button>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setAiError(null)}
                      aria-label="Dismiss AI error"
                      className="p-1"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {aiSummaryResult && (
                <div className={`rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[4]} p-3.5 space-y-2 text-xs`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold uppercase tracking-wider text-[11px] text-[#7C2AE8] dark:text-[#C59BFF]">
                      AI Note Summary · {aiSummaryResult.modelUsed}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAiSummaryResult(null)}
                      aria-label="Close summary"
                      className="p-0.5 text-[var(--lifeos-muted)] hover:text-[var(--lifeos-ink)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="text-[var(--lifeos-ink)] leading-relaxed">
                    {aiSummaryResult.summary || aiSummaryResult.draftText}
                  </p>
                  {aiSummaryResult.suggestedTags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="text-[11px] text-[var(--lifeos-muted)]">
                        Suggested: {aiSummaryResult.suggestedTags.map((t) => `#${t}`).join(' ')}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          const merged = Array.from(
                            new Set([...parseTagsRaw(draftTagsRaw), ...aiSummaryResult.suggestedTags])
                          ).join(', ');
                          setDraftTagsRaw(merged);
                          await persistImmediate(activeNote, draftTitle, draftFolder, merged, draftContent);
                          notify('Applied AI tags to note.');
                        }}
                        className="max-btn inline-flex items-center gap-1 rounded-lg bg-[#7C2AE8] text-white px-2.5 py-1 text-[11px] font-bold"
                      >
                        <Tag className="h-3 w-3" /> Apply Tags
                      </button>
                    </div>
                  )}
                  <div className="pt-2 border-t border-[var(--neu-hairline)] flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[var(--lifeos-muted)]">
                      {summaryFeedback === 'up'
                        ? 'Thanks — marked helpful'
                        : summaryFeedback === 'down'
                          ? 'Feedback logged'
                          : 'Was this summary helpful?'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={Boolean(summaryFeedback)}
                        onClick={() => handleSummaryFeedback(true)}
                        aria-label="Mark note summary helpful"
                        className={`max-btn p-1.5 rounded-lg ${
                          summaryFeedback === 'up' ? 'bg-[#0E8A5E] text-white' : 'bg-[var(--neu-surface)] text-[var(--lifeos-ink)]'
                        } disabled:opacity-70`}
                      >
                        <ThumbsUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(summaryFeedback)}
                        onClick={() => handleSummaryFeedback(false)}
                        aria-label="Mark note summary needs revision"
                        className={`max-btn p-1.5 rounded-lg ${
                          summaryFeedback === 'down' ? 'bg-[#E04628] text-white' : 'bg-[var(--neu-surface)] text-[var(--lifeos-ink)]'
                        } disabled:opacity-70`}
                      >
                        <ThumbsDown className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex items-center gap-2">
                  <Folder className="h-4 w-4 text-[var(--lifeos-muted)] shrink-0" />
                  <input
                    value={draftFolder}
                    onChange={(e) => {
                      setDraftFolder(e.target.value);
                      scheduleAutosave(activeNote, draftTitle, e.target.value, draftTagsRaw, draftContent);
                    }}
                    placeholder="Folder"
                    aria-label="Note folder"
                    className="w-full rounded-xl neu-inset px-3 py-1.5 text-xs font-bold text-[var(--lifeos-ink)]"
                  />
                </div>
                <input
                  value={draftTagsRaw}
                  onChange={(e) => {
                    setDraftTagsRaw(e.target.value);
                    scheduleAutosave(activeNote, draftTitle, draftFolder, e.target.value, draftContent);
                  }}
                  placeholder="Tags (comma-separated)"
                  aria-label="Note tags"
                  className="w-full rounded-xl neu-inset px-3 py-1.5 text-xs font-medium text-[var(--lifeos-ink)]"
                />
              </div>

              <textarea
                value={draftContent}
                onChange={(e) => {
                  setDraftContent(e.target.value);
                  scheduleAutosave(activeNote, draftTitle, draftFolder, draftTagsRaw, e.target.value);
                }}
                placeholder="Write Markdown or structured notes here..."
                aria-label="Note content"
                className="flex-1 min-h-[320px] w-full resize-none rounded-2xl neu-inset p-4 text-sm leading-relaxed text-[var(--lifeos-ink)] outline-none font-mono"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

