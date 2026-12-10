import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { TextStyle, Color } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { common, createLowlight } from 'lowlight';
import {
  ArrowDown,
  ArrowUp,
  Bold,
  Code,
  Copy,
  Highlighter,
  Italic,
  Link2,
  Palette,
  Plus,
  Redo2,
  Sparkles,
  Strikethrough,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
} from 'lucide-react';
import type { CustomDatabase, WorkspacePage } from '../../types/workspace';
import {
  countWordsFromText,
  EMPTY_TIPTAP_DOC_JSON,
  extractHeadingsForToc,
  jsonToPlainText,
  safeParseTipTapDoc,
} from '../../utils/workspaceLogic';
import {
  BreadcrumbBlockNode,
  CalloutNode,
  ColumnItemNode,
  ColumnsNode,
  EditorBridgeContext,
  InlineDatabaseNode,
  InlineMathNode,
  MathBlockNode,
  MediaBlockNode,
  TocBlockNode,
  ToggleHeadingNode,
} from './customNodes';
import { SLASH_COMMANDS, SlashCommandItem, SlashCommandMenu } from './SlashCommandMenu';

const lowlight = createLowlight(common);

const TEXT_COLORS = [
  { label: 'Default', value: '' },
  { label: 'Cobalt', value: '#2446F5' },
  { label: 'Emerald', value: '#0E8A5E' },
  { label: 'Coral', value: '#EA4C2B' },
  { label: 'Plum', value: '#7C2AE8' },
  { label: 'Marigold', value: '#B45309' },
];

const HIGHLIGHT_COLORS = [
  { label: 'None', value: '' },
  { label: 'Marigold', value: '#FEF08A' },
  { label: 'Blue', value: '#DBEAFE' },
  { label: 'Mint', value: '#D1FAE5' },
  { label: 'Rose', value: '#FFE4E6' },
  { label: 'Lavender', value: '#EDE9FE' },
];

interface BlockDocumentEditorProps {
  pageId: string;
  contentJson: string;
  breadcrumbs: WorkspacePage[];
  databases: CustomDatabase[];
  focusMode: boolean;
  fullWidth: boolean;
  externalSyncToken?: number;
  onSelectPage: (pageId: string) => void;
  onCreateInlineDatabase: () => Promise<string | null>;
  onAutosave: (pageId: string, nextJson: string, plainText: string, wordCount: number) => Promise<void>;
  onOpenCopilot?: (
    mode?: 'draft_article' | 'proofread' | 'summarize' | 'extract_tasks' | 'custom',
    selectedText?: string
  ) => void;
}

export function BlockDocumentEditor({
  pageId,
  contentJson,
  breadcrumbs,
  databases,
  focusMode,
  fullWidth,
  externalSyncToken = 0,
  onSelectPage,
  onCreateInlineDatabase,
  onAutosave,
  onOpenCopilot,
}: BlockDocumentEditorProps) {
  const [liveJson, setLiveJson] = useState(contentJson || EMPTY_TIPTAP_DOC_JSON);
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'dirty'>('saved');
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const [highlightMenuOpen, setHighlightMenuOpen] = useState(false);

  const [slashState, setSlashState] = useState<{
    open: boolean;
    query: string;
    from: number;
    to: number;
    top: number;
    left: number;
    selectedIndex: number;
  }>({
    open: false,
    query: '',
    from: 0,
    to: 0,
    top: 0,
    left: 0,
    selectedIndex: 0,
  });

  const lastSavedJsonRef = useRef(contentJson || EMPTY_TIPTAP_DOC_JSON);
  const currentPageIdRef = useRef(pageId);
  const lastSyncTokenRef = useRef(externalSyncToken);
  const autosaveTimerRef = useRef<number | null>(null);
  const editorContainerRef = useRef<HTMLDivElement | null>(null);

  const filteredCommands = useMemo(() => {
    const q = slashState.query.trim().toLowerCase();
    if (!q) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.keywords.toLowerCase().includes(q) ||
        cmd.category.toLowerCase().includes(q)
    );
  }, [slashState.query]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        codeBlock: false,
        link: {
          openOnClick: false,
          HTMLAttributes: {
            rel: 'noopener noreferrer',
            target: '_blank',
            class: 'text-[#2446F5] underline cursor-pointer',
          },
        },
        underline: {},
      }),
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
      Image.configure({ inline: false }),
      Placeholder.configure({
        placeholder: "Type '/' for blocks, or start writing...",
      }),
      CodeBlockLowlight.configure({ lowlight }),
      CalloutNode,
      ToggleHeadingNode,
      ColumnItemNode,
      ColumnsNode,
      MathBlockNode,
      InlineMathNode,
      MediaBlockNode,
      TocBlockNode,
      BreadcrumbBlockNode,
      InlineDatabaseNode,
    ],
    content: safeParseTipTapDoc(contentJson || EMPTY_TIPTAP_DOC_JSON),
    editorProps: {
      attributes: {
        class:
          'lifeos-tiptap-editor focus:outline-none min-h-[380px] text-sm sm:text-base leading-relaxed text-[var(--lifeos-ink)]',
      },
    },
    onUpdate: ({ editor: ed }) => {
      const jsonStr = JSON.stringify(ed.getJSON());
      setLiveJson(jsonStr);

      // Detect slash command token before cursor
      const { from } = ed.state.selection;
      const textBefore = ed.state.doc.textBetween(Math.max(0, from - 40), from, '\n', '\0');
      const slashMatch = /(?:^|\s)\/([a-zA-Z0-9_-]*)$/.exec(textBefore);

      if (slashMatch) {
        const query = slashMatch[1] || '';
        const slashTokenLen = query.length + 1;
        const tokenFrom = from - slashTokenLen;
        try {
          const coords = ed.view.coordsAtPos(from);
          const rect = editorContainerRef.current?.getBoundingClientRect();
          setSlashState((prev) => ({
            open: true,
            query,
            from: tokenFrom,
            to: from,
            top: rect ? coords.bottom - rect.top + 8 : 120,
            left: rect ? Math.max(8, Math.min(coords.left - rect.left, rect.width - 300)) : 24,
            selectedIndex: prev.open ? prev.selectedIndex : 0,
          }));
        } catch {
          // ignore coordinate edge errors
        }
      } else if (slashState.open) {
        setSlashState((prev) => ({ ...prev, open: false, query: '', selectedIndex: 0 }));
      }

      if (jsonStr === lastSavedJsonRef.current) return;
      setSaveState('dirty');
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);

      const targetPageId = currentPageIdRef.current;
      autosaveTimerRef.current = window.setTimeout(async () => {
        setSaveState('saving');
        const plain = jsonToPlainText(jsonStr);
        const words = countWordsFromText(plain);
        try {
          await onAutosave(targetPageId, jsonStr, plain, words);
          lastSavedJsonRef.current = jsonStr;
          setSaveState('saved');
        } catch {
          setSaveState('dirty');
        }
      }, 1200);
    },
  });

  // Reset editor document when switching pages or when external AI/snapshot updates arrive
  useEffect(() => {
    if (!editor) return;
    if (currentPageIdRef.current !== pageId) {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
      currentPageIdRef.current = pageId;
      lastSyncTokenRef.current = externalSyncToken;
      const next = contentJson || EMPTY_TIPTAP_DOC_JSON;
      lastSavedJsonRef.current = next;
      setLiveJson(next);
      setSaveState('saved');
      editor.commands.setContent(safeParseTipTapDoc(next), { emitUpdate: false });
      return;
    }

    if (externalSyncToken !== lastSyncTokenRef.current && contentJson) {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
      lastSyncTokenRef.current = externalSyncToken;
      lastSavedJsonRef.current = contentJson;
      setLiveJson(contentJson);
      setSaveState('saved');
      editor.commands.setContent(safeParseTipTapDoc(contentJson), { emitUpdate: false });
      return;
    }

    // If snapshot restore happened while clean
    if (saveState === 'saved' && contentJson && contentJson !== lastSavedJsonRef.current) {
      lastSavedJsonRef.current = contentJson;
      setLiveJson(contentJson);
      editor.commands.setContent(safeParseTipTapDoc(contentJson), { emitUpdate: false });
    }
  }, [pageId, contentJson, editor, saveState, externalSyncToken]);

  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    };
  }, []);

  const executeSlashItem = useCallback(
    (item: SlashCommandItem) => {
      if (!editor) return;
      if (slashState.open && slashState.to > slashState.from) {
        editor.chain().focus().deleteRange({ from: slashState.from, to: slashState.to }).run();
      }
      setSlashState((prev) => ({ ...prev, open: false, query: '', selectedIndex: 0 }));
      item.run(editor, { onOpenCopilot });
    },
    [editor, slashState, onOpenCopilot]
  );

  // Keyboard navigation for Slash menu
  const handleKeyDownCapture = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!slashState.open || filteredCommands.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      setSlashState((prev) => ({
        ...prev,
        selectedIndex: (prev.selectedIndex + 1) % filteredCommands.length,
      }));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      setSlashState((prev) => ({
        ...prev,
        selectedIndex: (prev.selectedIndex - 1 + filteredCommands.length) % filteredCommands.length,
      }));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      const chosen = filteredCommands[slashState.selectedIndex] ?? filteredCommands[0];
      if (chosen) executeSlashItem(chosen);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setSlashState((prev) => ({ ...prev, open: false }));
    }
  };

  // Top-level block manipulation (move up, move down, duplicate, delete)
  const getActiveTopLevelBlock = () => {
    if (!editor) return null;
    const { $from } = editor.state.selection;
    const doc = editor.state.doc;
    if ($from.depth < 1) return null;
    const index = $from.index(0);
    const pos = $from.before(1);
    const node = doc.child(index);
    return { index, pos, node, total: doc.childCount };
  };

  const moveBlock = (dir: -1 | 1) => {
    if (!editor) return;
    const info = getActiveTopLevelBlock();
    if (!info) return;
    const targetIdx = info.index + dir;
    if (targetIdx < 0 || targetIdx >= info.total) return;

    const jsonDoc = editor.getJSON();
    const content = [...(jsonDoc.content ?? [])];
    const [removed] = content.splice(info.index, 1);
    content.splice(targetIdx, 0, removed);
    editor.commands.setContent({ ...jsonDoc, content }, { emitUpdate: true });
  };

  const duplicateCurrentBlock = () => {
    if (!editor) return;
    const info = getActiveTopLevelBlock();
    if (!info) return;
    const jsonDoc = editor.getJSON();
    const content = [...(jsonDoc.content ?? [])];
    const clone = JSON.parse(JSON.stringify(content[info.index]));
    content.splice(info.index + 1, 0, clone);
    editor.commands.setContent({ ...jsonDoc, content }, { emitUpdate: true });
  };

  const deleteCurrentBlock = () => {
    if (!editor) return;
    const info = getActiveTopLevelBlock();
    if (!info) return;
    const jsonDoc = editor.getJSON();
    const content = [...(jsonDoc.content ?? [])];
    if (content.length <= 1) {
      editor.commands.setContent(safeParseTipTapDoc(EMPTY_TIPTAP_DOC_JSON), { emitUpdate: true });
      return;
    }
    content.splice(info.index, 1);
    editor.commands.setContent({ ...jsonDoc, content }, { emitUpdate: true });
  };

  const headings = useMemo(() => extractHeadingsForToc(liveJson), [liveJson]);
  const plainText = useMemo(() => jsonToPlainText(liveJson), [liveJson]);
  const wordCount = useMemo(() => countWordsFromText(plainText), [plainText]);
  const charCount = plainText.length;

  const bridgeValue = useMemo(
    () => ({
      breadcrumbs,
      headings,
      databases,
      onSelectPage,
      onCreateInlineDatabase,
      onOpenCopilot,
    }),
    [breadcrumbs, headings, databases, onSelectPage, onCreateInlineDatabase, onOpenCopilot]
  );

  if (!editor) return null;

  const currentBlockKind = editor.isActive('heading', { level: 1 })
    ? 'h1'
    : editor.isActive('heading', { level: 2 })
      ? 'h2'
      : editor.isActive('heading', { level: 3 })
        ? 'h3'
        : editor.isActive('bulletList')
          ? 'bullet'
          : editor.isActive('orderedList')
            ? 'ordered'
            : editor.isActive('taskList')
              ? 'task'
              : editor.isActive('blockquote')
                ? 'quote'
                : editor.isActive('codeBlock')
                  ? 'code'
                  : 'p';

  const handleTurnInto = (kind: string) => {
    const chain = editor.chain().focus();
    switch (kind) {
      case 'h1':
        chain.setHeading({ level: 1 }).run();
        break;
      case 'h2':
        chain.setHeading({ level: 2 }).run();
        break;
      case 'h3':
        chain.setHeading({ level: 3 }).run();
        break;
      case 'bullet':
        chain.toggleBulletList().run();
        break;
      case 'ordered':
        chain.toggleOrderedList().run();
        break;
      case 'task':
        chain.toggleTaskList().run();
        break;
      case 'quote':
        chain.toggleBlockquote().run();
        break;
      case 'code':
        chain.toggleCodeBlock().run();
        break;
      default:
        chain.setParagraph().run();
    }
  };

  return (
    <EditorBridgeContext.Provider value={bridgeValue}>
      <div
        ref={editorContainerRef}
        onKeyDownCapture={handleKeyDownCapture}
        className={`relative flex flex-col ${
          fullWidth ? 'w-full' : 'max-w-4xl mx-auto w-full'
        }`}
      >
        {/* Formatting & Block Action Toolbar */}
        {!focusMode && (
          <div className="sticky top-14 z-20 mb-4 rounded-2xl max-card-flat px-3 py-2 flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => {
                const coords = editor.view.coordsAtPos(editor.state.selection.from);
                const rect = editorContainerRef.current?.getBoundingClientRect();
                setSlashState({
                  open: true,
                  query: '',
                  from: editor.state.selection.from,
                  to: editor.state.selection.from,
                  top: rect ? coords.bottom - rect.top + 8 : 90,
                  left: 16,
                  selectedIndex: 0,
                });
              }}
              className="max-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[#2446F5] text-white text-xs font-bold mr-1"
              title="Insert block (/)"
            >
              <Plus className="w-3.5 h-3.5" /> Block
            </button>

            <select
              aria-label="Convert block type"
              value={currentBlockKind}
              onChange={(e) => handleTurnInto(e.target.value)}
              className="px-2.5 py-1 rounded-xl neu-inset text-xs font-bold mr-1 text-[var(--lifeos-ink)]"
            >
              <option value="p">Paragraph</option>
              <option value="h1">Heading 1</option>
              <option value="h2">Heading 2</option>
              <option value="h3">Heading 3</option>
              <option value="bullet">Bullet List</option>
              <option value="ordered">Numbered List</option>
              <option value="task">Checklist</option>
              <option value="quote">Quote</option>
              <option value="code">Code Block</option>
            </select>

            <button
              type="button"
              onClick={() => editor.chain().focus().toggleBold().run()}
              aria-label="Bold"
              className={`p-1.5 rounded-xl transition-all ${editor.isActive('bold') ? 'neu-inset text-[#2446F5] dark:text-[#8FA8FF]' : 'hover:bg-[var(--neu-surface-alt)]'}`}
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleItalic().run()}
              aria-label="Italic"
              className={`p-1.5 rounded-xl transition-all ${editor.isActive('italic') ? 'neu-inset text-[#2446F5] dark:text-[#8FA8FF]' : 'hover:bg-[var(--neu-surface-alt)]'}`}
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleUnderline().run()}
              aria-label="Underline"
              className={`p-1.5 rounded-xl transition-all ${editor.isActive('underline') ? 'neu-inset text-[#2446F5] dark:text-[#8FA8FF]' : 'hover:bg-[var(--neu-surface-alt)]'}`}
            >
              <UnderlineIcon className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleStrike().run()}
              aria-label="Strikethrough"
              className={`p-1.5 rounded-xl transition-all ${editor.isActive('strike') ? 'neu-inset text-[#2446F5] dark:text-[#8FA8FF]' : 'hover:bg-[var(--neu-surface-alt)]'}`}
            >
              <Strikethrough className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleCode().run()}
              aria-label="Inline code"
              className={`p-1.5 rounded-xl transition-all ${editor.isActive('code') ? 'neu-inset text-[#2446F5] dark:text-[#8FA8FF]' : 'hover:bg-[var(--neu-surface-alt)]'}`}
            >
              <Code className="w-3.5 h-3.5" />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setLinkUrlInput(editor.getAttributes('link').href || '');
                  setLinkModalOpen((o) => !o);
                }}
                aria-label="Add or edit link"
                className={`p-1.5 rounded-xl transition-all ${editor.isActive('link') ? 'neu-inset text-[#2446F5] dark:text-[#8FA8FF]' : 'hover:bg-[var(--neu-surface-alt)]'}`}
              >
                <Link2 className="w-3.5 h-3.5" />
              </button>
              {linkModalOpen && (
                <div className="absolute left-0 top-full mt-1 z-40 w-64 max-card rounded-2xl p-2.5 flex gap-1.5">
                  <input
                    type="url"
                    value={linkUrlInput}
                    onChange={(e) => setLinkUrlInput(e.target.value)}
                    placeholder="https://..."
                    className="flex-1 px-2.5 py-1 text-xs rounded-xl neu-inset text-[var(--lifeos-ink)]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!linkUrlInput.trim()) {
                        editor.chain().focus().unsetLink().run();
                      } else if (/^https?:\/\//i.test(linkUrlInput.trim())) {
                        editor.chain().focus().setLink({ href: linkUrlInput.trim() }).run();
                      }
                      setLinkModalOpen(false);
                    }}
                    className="max-btn px-2.5 py-1 rounded-xl bg-[#2446F5] text-white text-xs font-bold"
                  >
                    Set
                  </button>
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setColorMenuOpen((o) => !o);
                  setHighlightMenuOpen(false);
                }}
                aria-label="Text color"
                className="p-1.5 rounded-xl hover:bg-[var(--neu-surface-alt)]"
              >
                <Palette className="w-3.5 h-3.5" />
              </button>
              {colorMenuOpen && (
                <div className="absolute left-0 top-full mt-1 z-40 max-card rounded-2xl p-2 flex gap-1.5">
                  {TEXT_COLORS.map((c) => (
                    <button
                      key={c.label}
                      type="button"
                      title={c.label}
                      onClick={() => {
                        if (!c.value) editor.chain().focus().unsetColor().run();
                        else editor.chain().focus().setColor(c.value).run();
                        setColorMenuOpen(false);
                      }}
                      className="w-5 h-5 rounded-full border border-[var(--neu-hairline)] shadow-xs"
                      style={{ backgroundColor: c.value || '#1A2130' }}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setHighlightMenuOpen((o) => !o);
                  setColorMenuOpen(false);
                }}
                aria-label="Highlight color"
                className="p-1.5 rounded-xl hover:bg-[var(--neu-surface-alt)]"
              >
                <Highlighter className="w-3.5 h-3.5" />
              </button>
              {highlightMenuOpen && (
                <div className="absolute left-0 top-full mt-1 z-40 max-card rounded-2xl p-2 flex gap-1.5">
                  {HIGHLIGHT_COLORS.map((c) => (
                    <button
                      key={c.label}
                      type="button"
                      title={c.label}
                      onClick={() => {
                        if (!c.value) editor.chain().focus().unsetHighlight().run();
                        else editor.chain().focus().toggleHighlight({ color: c.value }).run();
                        setHighlightMenuOpen(false);
                      }}
                      className="w-5 h-5 rounded-lg border border-[var(--neu-hairline)] shadow-xs"
                      style={{ backgroundColor: c.value || '#FFFFFF' }}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="h-4 w-px bg-[var(--neu-hairline)] mx-1" />

            {/* Block Order, Duplicate, Delete */}
            <button
              type="button"
              onClick={() => moveBlock(-1)}
              title="Move current block up"
              aria-label="Move block up"
              className="p-1.5 rounded-xl hover:bg-[var(--neu-surface-alt)]"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => moveBlock(1)}
              title="Move current block down"
              aria-label="Move block down"
              className="p-1.5 rounded-xl hover:bg-[var(--neu-surface-alt)]"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={duplicateCurrentBlock}
              title="Duplicate current block"
              aria-label="Duplicate block"
              className="p-1.5 rounded-xl hover:bg-[var(--neu-surface-alt)]"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={deleteCurrentBlock}
              title="Delete current block"
              aria-label="Delete block"
              className="p-1.5 rounded-xl text-[#E04628] hover:bg-[#F4E6E6] dark:hover:bg-[#312326]"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>

            {editor.isActive('table') && (
              <>
                <div className="h-4 w-px bg-[var(--neu-hairline)] mx-1" />
                <button
                  type="button"
                  onClick={() => editor.chain().focus().addRowAfter().run()}
                  className="px-2 py-1 text-[11px] font-bold rounded-lg neu-inset"
                >
                  +Row
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().addColumnAfter().run()}
                  className="px-2 py-1 text-[11px] font-bold rounded-lg neu-inset"
                >
                  +Col
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().deleteTable().run()}
                  className="px-2 py-1 text-[11px] font-bold rounded-lg bg-[#F4E6E6] dark:bg-[#312326] text-[#B91C1C] dark:text-[#FCA5A5]"
                >
                  Del Table
                </button>
              </>
            )}

            <div className="ml-auto flex items-center gap-1.5">
              {onOpenCopilot && (
                <button
                  type="button"
                  onClick={() => {
                    const { from, to } = editor.state.selection;
                    const selected = from !== to ? editor.state.doc.textBetween(from, to, '\n').trim() : '';
                    onOpenCopilot(selected ? 'custom' : 'draft_article', selected || undefined);
                  }}
                  title="Open AI Writing Copilot (⌘J)"
                  className="max-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[var(--neu-surface)] text-[#2446F5] dark:text-[#93B4FF] text-xs font-bold whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>AI Write</span>
                </button>
              )}
              <button
                type="button"
                disabled={!editor.can().undo()}
                onClick={() => editor.chain().focus().undo().run()}
                aria-label="Undo"
                className="p-1.5 rounded-xl disabled:opacity-30 hover:bg-[var(--neu-surface-alt)]"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={!editor.can().redo()}
                onClick={() => editor.chain().focus().redo().run()}
                aria-label="Redo"
                className="p-1.5 rounded-xl disabled:opacity-30 hover:bg-[var(--neu-surface-alt)]"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
              <span className="ml-1 text-[11px] font-mono tabular-nums text-[var(--lifeos-muted)]">
                {saveState === 'saving' ? 'Saving...' : saveState === 'dirty' ? 'Unsaved' : 'Saved'}
              </span>
            </div>
          </div>
        )}

        {/* Editor Canvas */}
        <div
          className={`rounded-3xl max-card px-5 sm:px-8 py-6 ${
            focusMode ? 'max-w-3xl mx-auto w-full py-10' : ''
          }`}
        >
          <EditorContent editor={editor} />
        </div>

        {/* Footer Word & Character Count */}
        <div className="mt-2.5 px-2 flex items-center justify-between text-[11px] font-mono tabular-nums text-[#5C6678] dark:text-[#9AA6B8]">
          <span>
            {wordCount} words · {charCount} chars
          </span>
          <span>Type / anywhere for commands</span>
        </div>

        {/* Slash Command Floating Palette */}
        {slashState.open && (
          <div
            style={{ top: `${slashState.top}px`, left: `${slashState.left}px` }}
            className="absolute z-50"
          >
            <SlashCommandMenu
              items={filteredCommands}
              selectedIndex={slashState.selectedIndex}
              onSelect={executeSlashItem}
              onClose={() => setSlashState((prev) => ({ ...prev, open: false }))}
            />
          </div>
        )}
      </div>
    </EditorBridgeContext.Provider>
  );
}
