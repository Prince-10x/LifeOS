import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  FilePlus2,
  ListTodo,
  RefreshCw,
  Replace,
  Sparkles,
  Tag,
  ThumbsDown,
  ThumbsUp,
  Wand2,
  X,
} from 'lucide-react';
import {
  AiServiceError,
  normalizeAiModel,
  runWorkspaceCopilot,
  type WorkspaceCopilotExtractedTask,
  type WorkspaceCopilotMode,
  type WorkspaceCopilotResult,
  type WorkspaceCopilotTone,
} from '../../services/aiService';
import { MAX_JEWEL_WASHES } from '../../utils/themeStyles';

export interface CopilotLaunchRequest {
  nonce: number;
  mode?: WorkspaceCopilotMode;
  instruction?: string;
  autoRun?: boolean;
}

interface WorkspaceCopilotDrawerProps {
  open: boolean;
  onClose: () => void;
  pageTitle: string;
  pagePlainText: string;
  existingTags: string[];
  selectedModel: string;
  launchRequest?: CopilotLaunchRequest | null;
  onSwitchToFlashLite: () => Promise<void> | void;
  onInsertIntoPage: (draftText: string, mode: 'append' | 'replace') => Promise<void>;
  onCreateTasks: (tasks: WorkspaceCopilotExtractedTask[]) => Promise<void>;
  onApplyTags: (tags: string[]) => Promise<void>;
  onFeedback?: (helpful: boolean, mode: WorkspaceCopilotMode, modelUsed: string) => Promise<void> | void;
}

const COPILOT_PRESETS: {
  mode: Exclude<WorkspaceCopilotMode, 'custom'>;
  label: string;
  hint: string;
}[] = [
  { mode: 'draft_article', label: 'Draft Article', hint: 'Structured essay with hook & sections' },
  { mode: 'proofread', label: 'Proofread & Polish', hint: 'Copyedit grammar, clarity & flow' },
  { mode: 'summarize', label: 'Summarize Page', hint: 'Executive takeaway & key points' },
  { mode: 'expand', label: 'Expand Draft', hint: 'Develop sections & depth' },
  { mode: 'rewrite', label: 'Improve Clarity', hint: 'Crisper, scannable prose' },
  { mode: 'extract_tasks', label: 'Extract Tasks', hint: 'Turn notes into LifeOS tasks' },
  { mode: 'suggest_tags', label: 'Suggest Tags', hint: 'Recommend knowledge tags' },
];

const TONE_OPTIONS: { id: WorkspaceCopilotTone; label: string }[] = [
  { id: 'editorial', label: 'Editorial' },
  { id: 'concise', label: 'Concise' },
  { id: 'technical', label: 'Technical' },
  { id: 'friendly', label: 'Friendly' },
];

const COPILOT_DRAFT_TEMPLATES: {
  id: string;
  label: string;
  mode: WorkspaceCopilotMode;
  tone: WorkspaceCopilotTone;
  prompt: string;
}[] = [
  {
    id: 'exec_article',
    label: 'Executive Article',
    mode: 'draft_article',
    tone: 'editorial',
    prompt:
      'Draft a compelling executive article grounded in the page title and notes with a sharp opening hook, 3 themed sections, a pull quote, and key takeaways.',
  },
  {
    id: 'tech_deep_dive',
    label: 'Technical Deep-Dive',
    mode: 'draft_article',
    tone: 'technical',
    prompt:
      'Write a structured technical deep-dive covering problem context, architecture trade-offs, implementation steps, and verification checklist.',
  },
  {
    id: 'decision_memo',
    label: 'Decision Memo',
    mode: 'custom',
    tone: 'concise',
    prompt:
      'Turn this page into a crisp one-page Decision Memo with Context, Options Considered, Recommendation, Risks, and Next Actions.',
  },
  {
    id: 'product_spec',
    label: 'Product Spec',
    mode: 'custom',
    tone: 'technical',
    prompt:
      'Generate a clean Product Spec with Goals, Non-Goals, User Workflow, Edge Cases, and Launch Milestones.',
  },
];

export function WorkspaceCopilotDrawer({
  open,
  onClose,
  pageTitle,
  pagePlainText,
  existingTags,
  selectedModel,
  launchRequest,
  onSwitchToFlashLite,
  onInsertIntoPage,
  onCreateTasks,
  onApplyTags,
  onFeedback,
}: WorkspaceCopilotDrawerProps) {
  const [activeMode, setActiveMode] = useState<WorkspaceCopilotMode>('draft_article');
  const [tone, setTone] = useState<WorkspaceCopilotTone>('editorial');
  const [instruction, setInstruction] = useState('');
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [errorState, setErrorState] = useState<{ message: string; retryable: boolean } | null>(null);
  const [lastRunParams, setLastRunParams] = useState<{
    mode: WorkspaceCopilotMode;
    tone: WorkspaceCopilotTone;
    instruction?: string;
  } | null>(null);
  const [result, setResult] = useState<WorkspaceCopilotResult | null>(null);
  const [feedbackGiven, setFeedbackGiven] = useState<'up' | 'down' | null>(null);
  const [selectedTaskIndices, setSelectedTaskIndices] = useState<Set<number>>(new Set());
  const handledLaunchNonceRef = useRef<number>(0);

  useEffect(() => {
    if (!open || !launchRequest || launchRequest.nonce === handledLaunchNonceRef.current) return;
    handledLaunchNonceRef.current = launchRequest.nonce;
    const mode = launchRequest.mode ?? 'custom';
    setActiveMode(mode);
    if (launchRequest.instruction !== undefined) {
      setInstruction(launchRequest.instruction);
    }
    if (launchRequest.autoRun) {
      executeCopilot(mode, launchRequest.instruction);
    }
  }, [open, launchRequest]);

  if (!open) return null;

  const activeModel = normalizeAiModel(selectedModel);

  const executeCopilot = async (
    mode: WorkspaceCopilotMode,
    customPrompt?: string,
    overrideModel?: string,
    overrideTone?: WorkspaceCopilotTone
  ) => {
    const activeTone = overrideTone || tone;
    setLoading(true);
    setErrorState(null);
    setFeedbackGiven(null);
    setActiveMode(mode);
    setLastRunParams({ mode, tone: activeTone, instruction: customPrompt });
    try {
      const res = await runWorkspaceCopilot({
        mode,
        tone: activeTone,
        pageTitle: pageTitle || 'Untitled Page',
        pageContent: pagePlainText,
        instruction: customPrompt,
        model: overrideModel || activeModel,
      });
      setResult(res);
      setSelectedTaskIndices(new Set(res.extractedTasks.map((_, idx) => idx)));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Workspace AI Copilot request failed.';
      const retryable = err instanceof AiServiceError ? err.retryable : true;
      setErrorState({ message: msg, retryable });
    } finally {
      setLoading(false);
    }
  };

  const toggleTaskSelection = (index: number) => {
    setSelectedTaskIndices((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const handleFeedbackClick = async (helpful: boolean) => {
    if (!result || feedbackGiven) return;
    setFeedbackGiven(helpful ? 'up' : 'down');
    if (onFeedback) {
      await onFeedback(helpful, activeMode, result.modelUsed);
    }
  };

  const chosenTasks = (result?.extractedTasks ?? []).filter((_, idx) => selectedTaskIndices.has(idx));
  const newSuggestedTags = (result?.suggestedTags ?? []).filter((t) => !existingTags.includes(t));
  const draftWordCount = result?.draftText?.trim() ? result.draftText.trim().split(/\s+/).length : 0;
  const draftReadMinutes = draftWordCount > 0 ? Math.max(1, Math.round(draftWordCount / 200)) : 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/35 backdrop-blur-xs flex justify-end">
      <div className="w-full max-w-md max-card-deep rounded-none sm:rounded-l-3xl h-full flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--neu-hairline)] flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl neu-inset flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4 text-[#E04628]" />
            </span>
            <div className="min-w-0">
              <h3 className="font-display font-extrabold text-base text-[var(--lifeos-ink)] truncate">
                Workspace AI Copilot
              </h3>
              <p className="text-[11px] text-[#5C6678] dark:text-[#9AA6B8] truncate">
                Article drafting, proofreading &amp; page actions
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Copilot"
            className="max-btn p-2 rounded-xl bg-[var(--neu-surface)] text-[var(--lifeos-ink)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="rounded-2xl neu-inset p-3 text-xs">
            <p className="font-bold text-[var(--lifeos-ink)] truncate">
              Page: {pageTitle || 'Untitled Page'}
            </p>
            <p className="text-[#5C6678] dark:text-[#9AA6B8] mt-0.5 tabular-nums">
              {pagePlainText.trim()
                ? `${pagePlainText.trim().split(/\s+/).length} words analyzed locally before send`
                : 'Blank page — choose a Copilot template or prompt below'}
            </p>
          </div>

          {/* Writing Tone Selector */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#5C6678] dark:text-[#9AA6B8]">
                Writing Voice &amp; Tone
              </p>
              <span className="text-[11px] font-mono text-[#5C6678] dark:text-[#9AA6B8]">
                {activeModel}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5 p-1.5 rounded-2xl neu-inset">
              {TONE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTone(opt.id)}
                  className={`py-1.5 px-2 rounded-xl text-[11px] font-bold transition-all ${
                    tone === opt.id
                      ? 'bg-[#2446F5] text-white shadow-sm'
                      : 'text-[#5C6678] dark:text-[#9AA6B8] hover:text-[var(--lifeos-ink)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Preset Quick Actions */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#5C6678] dark:text-[#9AA6B8]">
              Quick Copilot Actions
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {COPILOT_PRESETS.map((preset) => {
                const isSelected = activeMode === preset.mode && loading;
                return (
                  <button
                    key={preset.mode}
                    type="button"
                    disabled={loading}
                    onClick={() => executeCopilot(preset.mode, instruction.trim() || undefined)}
                    className={`max-btn text-left p-2.5 rounded-xl transition-all ${
                      isSelected
                        ? 'bg-[#D99300] text-white'
                        : 'bg-[var(--neu-surface)] text-[var(--lifeos-ink)]'
                    } disabled:opacity-50`}
                  >
                    <div className="text-xs font-bold">{preset.label}</div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        isSelected ? 'text-white/90' : 'text-[#5C6678] dark:text-[#9AA6B8]'
                      }`}
                    >
                      {preset.hint}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* One-Click Copilot Draft Templates */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#5C6678] dark:text-[#9AA6B8]">
              Copilot Draft Templates
            </p>
            <div className="grid grid-cols-2 gap-2">
              {COPILOT_DRAFT_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setTone(tpl.tone);
                    setInstruction(tpl.prompt);
                    executeCopilot(tpl.mode, tpl.prompt, undefined, tpl.tone);
                  }}
                  className="max-card-flat rounded-xl px-3 py-2 text-left hover:translate-y-[-1px] transition-transform disabled:opacity-50"
                >
                  <div className="text-xs font-bold text-[#2446F5] dark:text-[#93A8FF]">
                    {tpl.label}
                  </div>
                  <div className="text-[10px] text-[#5C6678] dark:text-[#9AA6B8] capitalize mt-0.5">
                    {tpl.tone} voice
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Custom Instruction */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!instruction.trim()) return;
              executeCopilot('custom', instruction.trim());
            }}
            className="space-y-2"
          >
            <div className="flex items-center justify-between">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5C6678] dark:text-[#9AA6B8]">
                Custom Prompt or Article Angle
              </label>
              <span className="inline-flex items-center gap-1 text-[10px] text-[#5C6678] dark:text-[#9AA6B8]">
                <kbd className="neu-kbd">⌘↵</kbd> run
              </span>
            </div>
            <textarea
              rows={3}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && instruction.trim() && !loading) {
                  e.preventDefault();
                  executeCopilot('custom', instruction.trim());
                }
              }}
              placeholder="e.g., Draft an editorial article about designing deep-work rituals with concrete examples..."
              className="w-full p-3 rounded-xl neu-inset text-xs text-[var(--lifeos-ink)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !instruction.trim()}
              className="w-full max-btn inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#2446F5] text-white text-xs font-bold disabled:opacity-50"
            >
              <Wand2 className="w-3.5 h-3.5" />
              {loading ? 'Generating with Gemini...' : 'Run Custom Prompt'}
            </button>
          </form>

          {/* Loading State */}
          {loading && (
            <div className="rounded-2xl neu-inset p-4 flex items-center gap-3 text-xs font-semibold text-[#5C6678] dark:text-[#9AA6B8]">
              <div className="w-4 h-4 rounded-full border-2 border-[#2446F5] border-t-transparent animate-spin shrink-0" />
              <span>Writing with {activeModel}...</span>
            </div>
          )}

          {/* Error Recovery Banner */}
          {errorState && (
            <div className={`rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[3]} p-3.5 space-y-2.5`}>
              <div className="flex items-start gap-2 text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorState.message}</span>
              </div>
              {errorState.retryable && lastRunParams && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() =>
                      executeCopilot(lastRunParams.mode, lastRunParams.instruction, undefined, lastRunParams.tone)
                    }
                    className="max-btn inline-flex items-center gap-1 rounded-xl bg-[var(--neu-surface)] px-3 py-1.5 text-xs font-bold text-[var(--lifeos-ink)]"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Retry
                  </button>
                  {activeModel !== 'gemini-3.5-flash-lite' && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={async () => {
                        await onSwitchToFlashLite();
                        await executeCopilot(
                          lastRunParams.mode,
                          lastRunParams.instruction,
                          'gemini-3.5-flash-lite',
                          lastRunParams.tone
                        );
                      }}
                      className="max-btn inline-flex items-center gap-1 rounded-xl bg-[#2446F5] px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Try Flash Lite
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Structured Output Preview */}
          {result && !loading && (
            <div className="space-y-3.5 pt-3 border-t border-[var(--neu-hairline)]">
              <div className="flex items-center justify-between text-[11px] font-mono text-[#5C6678] dark:text-[#9AA6B8]">
                <span>COPILOT RESULT</span>
                <span>{result.modelUsed}</span>
              </div>

              {result.summary && (
                <div className="rounded-2xl max-card-flat p-3.5 space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#2446F5] dark:text-[#93A8FF]">
                    Summary
                  </p>
                  <p className="text-xs leading-relaxed text-[var(--lifeos-ink)]">{result.summary}</p>
                </div>
              )}

              {result.draftText && (
                <div className="rounded-2xl max-card-flat p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#5C6678] dark:text-[#9AA6B8]">
                      Generated Draft
                    </p>
                    <span className="text-[11px] font-mono tabular-nums text-[#5C6678] dark:text-[#9AA6B8]">
                      {draftWordCount} words · {draftReadMinutes} min read
                    </span>
                  </div>
                  <div className="text-xs whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto text-[var(--lifeos-ink)] neu-inset p-3 rounded-xl">
                    {result.draftText}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={applying}
                      onClick={async () => {
                        setApplying(true);
                        try {
                          await onInsertIntoPage(result.draftText, 'append');
                        } finally {
                          setApplying(false);
                        }
                      }}
                      className="max-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0E8A5E] text-white text-xs font-bold"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" />
                      Append to Page
                    </button>
                    <button
                      type="button"
                      disabled={applying}
                      onClick={async () => {
                        setApplying(true);
                        try {
                          await onInsertIntoPage(result.draftText, 'replace');
                        } finally {
                          setApplying(false);
                        }
                      }}
                      className="max-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--neu-surface)] text-[var(--lifeos-ink)] text-xs font-bold"
                    >
                      <Replace className="w-3.5 h-3.5" />
                      Replace Body
                    </button>
                  </div>

                  {/* Quick Refinement Controls */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#5C6678] dark:text-[#9AA6B8] mr-1">
                      Refine:
                    </span>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() =>
                        executeCopilot(
                          'rewrite',
                          'Make the previous draft ~35% more concise while keeping the core insights.'
                        )
                      }
                      className="max-btn px-2.5 py-1 rounded-lg bg-[var(--neu-surface)] text-[11px] font-semibold text-[var(--lifeos-ink)]"
                    >
                      Shorter
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() =>
                        executeCopilot(
                          'expand',
                          'Expand the draft with concrete examples, subheadings, and a clear concluding takeaway.'
                        )
                      }
                      className="max-btn px-2.5 py-1 rounded-lg bg-[var(--neu-surface)] text-[11px] font-semibold text-[var(--lifeos-ink)]"
                    >
                      More Detail
                    </button>
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() =>
                        executeCopilot(
                          'proofread',
                          'Proofread carefully for clarity, rhythm, and crisp editorial polish.',
                          undefined,
                          'editorial'
                        )
                      }
                      className="max-btn px-2.5 py-1 rounded-lg bg-[var(--neu-surface)] text-[11px] font-semibold text-[var(--lifeos-ink)]"
                    >
                      Copyedit
                    </button>
                  </div>
                </div>
              )}

              {result.extractedTasks.length > 0 && (
                <div className="rounded-2xl max-card-flat p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--lifeos-ink)]">
                      <ListTodo className="w-3.5 h-3.5 text-[#2446F5]" />
                      Extracted Tasks ({chosenTasks.length}/{result.extractedTasks.length})
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {result.extractedTasks.map((t, idx) => {
                      const checked = selectedTaskIndices.has(idx);
                      return (
                        <button
                          key={`${t.title}_${idx}`}
                          type="button"
                          onClick={() => toggleTaskSelection(idx)}
                          className={`w-full flex items-start justify-between gap-2 p-2.5 rounded-xl text-left text-xs transition-all ${
                            checked
                              ? `${MAX_JEWEL_WASHES[0]} max-card-flat`
                              : 'neu-inset opacity-65'
                          }`}
                        >
                          <div className="flex items-start gap-2 min-w-0">
                            <CheckSquare
                              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                checked ? 'text-[#2446F5]' : 'text-[#5C6678]'
                              }`}
                            />
                            <span className="font-semibold text-[var(--lifeos-ink)]">{t.title}</span>
                          </div>
                          <span className="text-[11px] font-mono shrink-0 text-[#5C6678] dark:text-[#9AA6B8]">
                            {t.priority} · {t.estimatedMinutes}m
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    disabled={applying || chosenTasks.length === 0}
                    onClick={async () => {
                      setApplying(true);
                      try {
                        await onCreateTasks(chosenTasks);
                      } finally {
                        setApplying(false);
                      }
                    }}
                    className="max-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#2446F5] text-white text-xs font-bold disabled:opacity-40"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Add {chosenTasks.length} Task{chosenTasks.length === 1 ? '' : 's'} to LifeOS
                  </button>
                </div>
              )}

              {result.suggestedTags.length > 0 && (
                <div className="rounded-2xl max-card-flat p-3.5 space-y-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#7C2AE8] dark:text-[#C59BFF]">
                    <Tag className="w-3.5 h-3.5" /> Suggested Knowledge Tags
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {result.suggestedTags.map((tg) => (
                      <span
                        key={tg}
                        className="px-2.5 py-0.5 rounded-lg neu-inset text-xs font-bold text-[var(--lifeos-ink)]"
                      >
                        #{tg}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={applying || newSuggestedTags.length === 0}
                    onClick={async () => {
                      setApplying(true);
                      try {
                        await onApplyTags(newSuggestedTags);
                      } finally {
                        setApplying(false);
                      }
                    }}
                    className="max-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#7C2AE8] text-white text-xs font-bold disabled:opacity-40"
                  >
                    {newSuggestedTags.length > 0
                      ? `Apply ${newSuggestedTags.length} New Tag${newSuggestedTags.length === 1 ? '' : 's'}`
                      : 'All Suggested Tags Applied'}
                  </button>
                </div>
              )}

              {/* AI Feedback Bar */}
              <div className="rounded-2xl neu-inset px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-[#5C6678] dark:text-[#9AA6B8]">
                  {feedbackGiven === 'up'
                    ? 'Thanks — marked helpful'
                    : feedbackGiven === 'down'
                      ? 'Feedback logged — try Refine above'
                      : 'Was this Copilot output helpful?'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={Boolean(feedbackGiven)}
                    onClick={() => handleFeedbackClick(true)}
                    aria-label="Mark Copilot output helpful"
                    className={`max-btn p-1.5 rounded-lg ${
                      feedbackGiven === 'up'
                        ? 'bg-[#0E8A5E] text-white'
                        : 'bg-[var(--neu-surface)] text-[var(--lifeos-ink)]'
                    } disabled:opacity-70`}
                  >
                    <ThumbsUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(feedbackGiven)}
                    onClick={() => handleFeedbackClick(false)}
                    aria-label="Mark Copilot output needs revision"
                    className={`max-btn p-1.5 rounded-lg ${
                      feedbackGiven === 'down'
                        ? 'bg-[#E04628] text-white'
                        : 'bg-[var(--neu-surface)] text-[var(--lifeos-ink)]'
                    } disabled:opacity-70`}
                  >
                    <ThumbsDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
