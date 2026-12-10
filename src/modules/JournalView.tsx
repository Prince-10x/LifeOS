import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookHeart,
  CheckCircle2,
  Edit3,
  Plus,
  Search,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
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
import type { JournalEntry } from '../types/lifeos';
import { toDateKey } from '../utils/lifeosLogic';
import { getMaxCardSurface, MAX_JEWEL_WASHES } from '../utils/themeStyles';
import { buildJournalSynthesisInput, buildTipTapDocFromMarkdown } from '../utils/workspaceLogic';

const REFLECTION_PROMPTS = [
  'What gave me the most energy and clarity today?',
  'What small win am I grateful for right now?',
  'What distracted me today and how can I adjust tomorrow?',
  'What is one thing I learned or practiced deeply today?',
  'If tomorrow could only accomplish one meaningful outcome, what should it be?',
];

const MOODS: JournalEntry['mood'][] = ['great', 'good', 'neutral', 'low', 'stressed'];

export function JournalView() {
  const {
    user,
    preferences,
    updatePrefs,
    journalEntries,
    workspaces,
    workspacePages,
    executeAiAction,
    openWorkspacePage,
    notify,
  } = useLifeOS();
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

  // Phase 12/13 AI Reflection Synthesis state
  const [synthesizing, setSynthesizing] = useState(false);
  const [synthError, setSynthError] = useState<{ message: string; retryable: boolean } | null>(null);
  const [synthResult, setSynthResult] = useState<WorkspaceCopilotResult | null>(null);
  const [synthFeedback, setSynthFeedback] = useState<'up' | 'down' | null>(null);
  const [createdTaskTitles, setCreatedTaskTitles] = useState<Set<string>>(() => new Set());
  const [savingPage, setSavingPage] = useState(false);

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

  const synthMeta = useMemo(
    () => buildJournalSynthesisInput(journalEntries, 10),
    [journalEntries]
  );

  const handleSynthesize = async (overrideModel?: string) => {
    if (journalEntries.length === 0) return;
    setSynthesizing(true);
    setSynthError(null);
    setSynthFeedback(null);
    setCreatedTaskTitles(new Set());
    try {
      const res = await runWorkspaceCopilot({
        mode: 'custom',
        tone: 'editorial',
        pageTitle: synthMeta.pageTitle,
        pageContent: synthMeta.pageContent,
        instruction:
          'Synthesize these recent journal entries: identify top emotional/energy drivers, recurring friction points, core lessons, and 2-3 actionable next steps as extractedTasks.',
        model: overrideModel || preferences.aiModel,
      });
      setSynthResult(res);
    } catch (err) {
      const msg =
        err instanceof AiServiceError || err instanceof Error
          ? err.message
          : 'Reflection synthesis failed.';
      const retryable = err instanceof AiServiceError ? err.retryable : true;
      setSynthError({ message: msg, retryable });
    } finally {
      setSynthesizing(false);
    }
  };

  const handleSynthFeedback = async (helpful: boolean) => {
    if (!user || !synthResult || synthFeedback) return;
    setSynthFeedback(helpful ? 'up' : 'down');
    await createRecord(
      user.uid,
      'ai_action_logs',
      makeId('ail'),
      {
        actionType: 'ai_feedback',
        summary: `${helpful ? 'Helpful' : 'Needs revision'} Journal Synthesis (${synthResult.modelUsed}) across ${synthMeta.entryCount} entries`.slice(0, 295),
        status: helpful ? 'executed' : 'rejected',
      },
      { hasUpdatedAt: false }
    );
    notify(helpful ? 'Synthesis feedback saved.' : 'Feedback logged.');
  };

  const handleSaveSynthesisToWorkspace = async () => {
    if (!user || !synthResult) return;
    setSavingPage(true);
    try {
      const wsId =
        workspaces[0]?.id ||
        (await ensureDefaultWorkspace(user.uid, workspaces)) ||
        'ws_default';
      const markdown = [
        `> Synthesized across ${synthMeta.entryCount} recent journal entries`,
        synthResult.summary ? `## Executive Reflection\n${synthResult.summary}` : '',
        synthResult.draftText || '',
      ]
        .filter(Boolean)
        .join('\n\n');
      const newPageId = await createWorkspacePage(user.uid, {
        workspaceId: wsId,
        title: synthMeta.pageTitle,
        icon: 'sparkles',
        contentJson: buildTipTapDocFromMarkdown(markdown),
        order: workspacePages.length,
        tags: synthResult.suggestedTags.length ? synthResult.suggestedTags : ['journal', 'reflection'],
      });
      notify('Saved synthesis to Workspace Page.');
      openWorkspacePage(newPageId);
    } finally {
      setSavingPage(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--neu-hairline)]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--lifeos-ink)]">
            Daily Journal
          </h1>
          <p className="text-xs font-medium text-[var(--lifeos-muted)] mt-0.5">
            Structured daily reflections, highlights, challenges, lessons learned, and AI pattern synthesis.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {journalEntries.length > 0 && (
            <button
              type="button"
              disabled={synthesizing}
              onClick={() => handleSynthesize()}
              className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[var(--neu-surface)] text-[#7C2AE8] dark:text-[#C59BFF] px-3.5 py-2 text-xs font-bold disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {synthesizing ? 'Synthesizing…' : 'AI Synthesize'}
            </button>
          )}
          <button
            type="button"
            onClick={openCreate}
            className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[#7C2AE8] hover:bg-[#661DC7] px-4 py-2 text-xs font-bold text-white whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Write Entry
          </button>
        </div>
      </div>

      {/* AI Reflection Synthesis Panel */}
      {(synthError || synthResult) && (
        <div className={`${cardSurface} rounded-3xl p-5 space-y-3`}>
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--neu-hairline)]">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#7C2AE8] dark:text-[#C59BFF]" />
              <h2 className="font-display text-base font-bold text-[var(--lifeos-ink)]">
                AI Reflection Synthesis
              </h2>
              <span className="text-[11px] font-mono text-[var(--lifeos-muted)] tabular-nums">
                {synthMeta.entryCount} entries · great {synthMeta.moodCounts.great} · good {synthMeta.moodCounts.good}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {synthResult && (
                <button
                  type="button"
                  disabled={savingPage}
                  onClick={handleSaveSynthesisToWorkspace}
                  className="max-btn inline-flex items-center gap-1 rounded-xl bg-[#0E8A5E] text-white px-3 py-1.5 text-xs font-bold disabled:opacity-50 whitespace-nowrap"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  {savingPage ? 'Saving…' : 'Save to Workspace'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSynthError(null);
                  setSynthResult(null);
                }}
                aria-label="Close synthesis panel"
                className="max-card-flat p-1.5 rounded-xl text-[var(--lifeos-muted)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {synthError && (
            <div className={`rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[3]} p-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]`}>
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {synthError.message}
              </span>
              {synthError.retryable && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={synthesizing}
                    onClick={() => handleSynthesize()}
                    className="max-btn rounded-xl bg-[var(--neu-surface)] text-[var(--lifeos-ink)] px-3 py-1 text-xs font-bold"
                  >
                    Retry
                  </button>
                  {normalizeAiModel(preferences.aiModel) !== 'gemini-3.5-flash-lite' && (
                    <button
                      type="button"
                      disabled={synthesizing}
                      onClick={async () => {
                        await updatePrefs({ aiModel: 'gemini-3.5-flash-lite' });
                        await handleSynthesize('gemini-3.5-flash-lite');
                      }}
                      className="max-btn rounded-xl bg-[#7C2AE8] text-white px-3 py-1 text-xs font-bold"
                    >
                      Try Flash Lite
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {synthResult && (
            <div className="space-y-3 text-sm">
              {synthResult.summary && (
                <p className="text-[var(--lifeos-ink)] leading-relaxed font-medium">
                  {synthResult.summary}
                </p>
              )}
              {synthResult.draftText && (
                <div className="rounded-2xl neu-inset p-3.5 text-xs whitespace-pre-wrap leading-relaxed text-[var(--lifeos-ink)] max-h-64 overflow-y-auto">
                  {synthResult.draftText}
                </div>
              )}
              {synthResult.extractedTasks.length > 0 && (
                <div className="space-y-2 pt-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--lifeos-muted)]">
                    Suggested Follow-Up Actions
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {synthResult.extractedTasks.map((t, idx) => {
                      const added = createdTaskTitles.has(t.title);
                      return (
                        <div
                          key={`${t.title}_${idx}`}
                          className="flex items-center justify-between gap-2 rounded-2xl max-card-flat px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-[var(--lifeos-ink)] truncate">{t.title}</p>
                            <p className="text-[11px] font-mono text-[var(--lifeos-muted)] tabular-nums">
                              {t.priority} · {t.estimatedMinutes}m
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={added}
                            onClick={async () => {
                              const res = await executeAiAction({
                                id: makeId('act'),
                                name: 'create_task',
                                args: {
                                  title: t.title,
                                  priority: t.priority,
                                  estimatedMinutes: t.estimatedMinutes,
                                  category: 'Personal',
                                },
                              });
                              if (res.ok) {
                                setCreatedTaskTitles((prev) => new Set(prev).add(t.title));
                              }
                            }}
                            className={`max-btn shrink-0 px-2.5 py-1 rounded-xl text-[11px] font-bold ${
                              added
                                ? 'bg-[#E0F0EC] dark:bg-[#1E2E2B] text-[#0E8A5E] dark:text-[#5CD6A9]'
                                : 'bg-[#2446F5] text-white'
                            }`}
                          >
                            {added ? (
                              <span className="inline-flex items-center gap-1">
                                <CheckCircle2 className="h-3 w-3" /> Added
                              </span>
                            ) : (
                              'Add Task'
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="pt-2 border-t border-[var(--neu-hairline)] flex items-center justify-between gap-2 text-xs">
                <span className="text-[11px] font-medium text-[var(--lifeos-muted)]">
                  {synthFeedback === 'up'
                    ? 'Thanks — synthesis marked helpful'
                    : synthFeedback === 'down'
                      ? 'Feedback logged'
                      : `Generated with ${synthResult.modelUsed} · Was this synthesis helpful?`}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={Boolean(synthFeedback)}
                    onClick={() => handleSynthFeedback(true)}
                    aria-label="Mark reflection synthesis helpful"
                    className={`max-btn p-1.5 rounded-lg ${
                      synthFeedback === 'up' ? 'bg-[#0E8A5E] text-white' : 'bg-[var(--neu-surface)] text-[var(--lifeos-ink)]'
                    } disabled:opacity-70`}
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(synthFeedback)}
                    onClick={() => handleSynthFeedback(false)}
                    aria-label="Mark reflection synthesis needs revision"
                    className={`max-btn p-1.5 rounded-lg ${
                      synthFeedback === 'down' ? 'bg-[#E04628] text-white' : 'bg-[var(--neu-surface)] text-[var(--lifeos-ink)]'
                    } disabled:opacity-70`}
                  >
                    <ThumbsDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <div className={`${cardSurface} rounded-2xl p-3`}>
        <div className="relative">
          <Search className="h-4 w-4 text-[var(--lifeos-muted)] absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search journal reflections, highlights, or dates..."
            aria-label="Search journal entries"
            className="w-full rounded-xl neu-inset pl-9 pr-3 py-2 text-sm font-medium text-[var(--lifeos-ink)] placeholder:text-[var(--lifeos-muted)]"
          />
        </div>
      </div>

      {filteredEntries.length === 0 ? (
        <div className={`${cardSurface} rounded-3xl p-10 text-center space-y-3`}>
          <BookHeart className="h-8 w-8 text-[#7C2AE8] dark:text-[#C59BFF] mx-auto" />
          <p className="text-sm font-medium text-[var(--lifeos-muted)]">
            No journal entries yet. Record your first daily reflection.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[#7C2AE8] hover:bg-[#661DC7] px-4 py-2 text-xs font-bold text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            New Reflection
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {filteredEntries.map((entry) => (
            <div key={entry.id} className={`${cardSurface} rounded-3xl p-5 space-y-4`}>
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--neu-hairline)]">
                <div>
                  <h3 className="font-display text-lg font-bold text-[var(--lifeos-ink)]">
                    {entry.title || `Reflection · ${entry.dateKey}`}
                  </h3>
                  <div className="text-xs font-mono font-bold text-[#7C2AE8] dark:text-[#C59BFF] capitalize tabular-nums mt-0.5">
                    {entry.dateKey} · Mood: {entry.mood}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEdit(entry)}
                    aria-label={`Edit entry ${entry.dateKey}`}
                    className="max-card-flat p-1.5 rounded-xl text-[var(--lifeos-muted)] hover:text-[var(--lifeos-ink)]"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      user &&
                      deleteRecord(user.uid, 'journal_entries', entry.id).then(() =>
                        notify('Entry deleted.')
                      )
                    }
                    aria-label={`Delete entry ${entry.dateKey}`}
                    className="max-card-flat p-1.5 rounded-xl text-[var(--lifeos-muted)] hover:text-[#E04628]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                <div className={`p-3.5 rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[1]}`}>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#9A6500] dark:text-[#F4C44E] mb-1">
                    Daily Highlight
                  </div>
                  <p className="text-[var(--lifeos-ink)] font-medium">{entry.highlight}</p>
                </div>
                {entry.challenge && (
                  <div className={`p-3.5 rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[3]}`}>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#C7381D] dark:text-[#FF957E] mb-1">
                      Challenge
                    </div>
                    <p className="text-[var(--lifeos-ink)] font-medium">{entry.challenge}</p>
                  </div>
                )}
                {entry.lesson && (
                  <div className={`p-3.5 rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[2]}`}>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#0E8A5E] dark:text-[#5CD6A9] mb-1">
                      Lesson Learned
                    </div>
                    <p className="text-[var(--lifeos-ink)] font-medium">{entry.lesson}</p>
                  </div>
                )}
              </div>

              {entry.freeform && (
                <div className="border-t border-[var(--neu-hairline)] pt-3 text-sm text-[var(--lifeos-ink)] whitespace-pre-wrap leading-relaxed">
                  {entry.freeform}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-3xl bg-[var(--neu-surface)] max-card overflow-hidden my-8">
            <div className="flex items-center justify-between px-6 py-4 bg-[var(--neu-surface-alt)] border-b border-[var(--neu-hairline)]">
              <h2 className="font-display text-lg font-bold text-[var(--lifeos-ink)]">
                {editing ? 'Edit Journal Entry' : 'New Daily Reflection'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close journal modal"
                className="max-card-flat p-1.5 rounded-xl text-[var(--lifeos-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-6 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1 text-[var(--lifeos-muted)]">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={dateKey}
                    onChange={(e) => setDateKey(e.target.value)}
                    className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-mono font-bold text-[var(--lifeos-ink)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1 text-[var(--lifeos-muted)]">
                    Mood
                  </label>
                  <select
                    value={mood}
                    onChange={(e) => setMood(e.target.value as JournalEntry['mood'])}
                    className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-medium capitalize text-[var(--lifeos-ink)]"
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
                <label className="block text-xs font-bold uppercase tracking-wider mb-1 text-[var(--lifeos-muted)]">
                  Title (optional)
                </label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="End of day clarity"
                  className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-medium text-[var(--lifeos-ink)]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1 text-[var(--lifeos-muted)]">
                  Reflection Prompt
                </label>
                <select
                  value={promptUsed}
                  onChange={(e) => setPromptUsed(e.target.value)}
                  className="w-full rounded-xl neu-inset px-3 py-2 text-xs font-medium text-[var(--lifeos-ink)]"
                >
                  {REFLECTION_PROMPTS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1 text-[var(--lifeos-muted)]">
                  Daily Highlight *
                </label>
                <input
                  required
                  value={highlight}
                  onChange={(e) => setHighlight(e.target.value)}
                  placeholder="Best moment or accomplishment today"
                  className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-medium text-[var(--lifeos-ink)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1 text-[var(--lifeos-muted)]">
                    Challenge
                  </label>
                  <input
                    value={challenge}
                    onChange={(e) => setChallenge(e.target.value)}
                    className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-medium text-[var(--lifeos-ink)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1 text-[var(--lifeos-muted)]">
                    Lesson Learned
                  </label>
                  <input
                    value={lesson}
                    onChange={(e) => setLesson(e.target.value)}
                    className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-medium text-[var(--lifeos-ink)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1 text-[var(--lifeos-muted)]">
                  Freeform Thoughts
                </label>
                <textarea
                  rows={4}
                  value={freeform}
                  onChange={(e) => setFreeform(e.target.value)}
                  placeholder="Write freely..."
                  className="w-full rounded-xl neu-inset px-3 py-2 text-sm font-medium text-[var(--lifeos-ink)]"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="max-card-flat rounded-xl px-4 py-2 text-xs font-bold text-[var(--lifeos-ink)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="max-btn rounded-xl bg-[#7C2AE8] hover:bg-[#661DC7] px-5 py-2 text-xs font-bold text-white disabled:opacity-50"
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

