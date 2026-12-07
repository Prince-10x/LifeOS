import React, { createContext, useContext, useMemo, useState } from 'react';
import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewContent, NodeViewProps, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import katex from 'katex';
import {
  ChevronDown,
  ChevronRight,
  Database,
  ExternalLink,
  FileText,
  Film,
  Globe,
  Info,
  ListTree,
  Music,
  Paperclip,
  Sigma,
  Sparkles,
} from 'lucide-react';
import type { CustomDatabase, TocHeading, WorkspacePage } from '../../types/workspace';
import { DatabaseCanvas } from '../database/DatabaseCanvas';

export interface EditorBridgeValue {
  breadcrumbs: WorkspacePage[];
  headings: TocHeading[];
  databases: CustomDatabase[];
  onSelectPage?: (pageId: string) => void;
  onCreateInlineDatabase?: () => Promise<string | null>;
}

export const EditorBridgeContext = createContext<EditorBridgeValue>({
  breadcrumbs: [],
  headings: [],
  databases: [],
});

// 1. CALLOUT BLOCK
const CALLOUT_TONES: Record<string, string> = {
  amber: 'bg-[#FFF4D6] border-[#F4A900] dark:bg-[#272011] dark:border-[#F59E0B]',
  blue: 'bg-[#EEF2FF] border-[#2446F5] dark:bg-[#1A2038] dark:border-[#3B82F6]',
  emerald: 'bg-[#E7F8F0] border-[#0E8A5E] dark:bg-[#12261D] dark:border-[#10B981]',
  coral: 'bg-[#FFEBE5] border-[#EA4C2B] dark:bg-[#2B1713] dark:border-[#EF4444]',
};

function CalloutNodeView({ node, updateAttributes }: NodeViewProps) {
  const tone = String(node.attrs.tone || 'amber');
  const toneClass = CALLOUT_TONES[tone] || CALLOUT_TONES.amber;

  return (
    <NodeViewWrapper
      className={`my-3 rounded-xl border-2 p-3.5 flex items-start gap-3 ${toneClass}`}
      data-type="callout"
    >
      <div className="flex flex-col items-center gap-1 pt-0.5 select-none shrink-0" contentEditable={false}>
        <Info className="w-4 h-4 text-[#181615] dark:text-[#F7F2E8]" />
        <select
          aria-label="Callout tone"
          value={tone}
          onChange={(e) => updateAttributes({ tone: e.target.value })}
          className="text-[10px] bg-transparent border border-black/20 dark:border-white/20 rounded px-1"
        >
          <option value="amber">Amber</option>
          <option value="blue">Cobalt</option>
          <option value="emerald">Emerald</option>
          <option value="coral">Coral</option>
        </select>
      </div>
      <div className="flex-1 min-w-0">
        <NodeViewContent className="outline-none" />
      </div>
    </NodeViewWrapper>
  );
}

export const CalloutNode = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  draggable: true,
  addAttributes() {
    return {
      tone: { default: 'amber' },
      icon: { default: 'info' },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="callout"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'callout' }), 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(CalloutNodeView);
  },
});

// 2. TOGGLE LIST & TOGGLE HEADINGS (H1/H2/H3)
function ToggleBlockView({ node, updateAttributes }: NodeViewProps) {
  const open = Boolean(node.attrs.open);
  const summary = String(node.attrs.summary || '');
  const level = Number(node.attrs.level || 0); // 0 = toggle list, 1..3 = toggle heading

  const summaryClass =
    level === 1
      ? 'text-2xl font-display font-extrabold'
      : level === 2
        ? 'text-xl font-display font-bold'
        : level === 3
          ? 'text-lg font-display font-bold'
          : 'text-sm font-semibold';

  return (
    <NodeViewWrapper className="my-2 rounded-xl border border-[#181615]/15 dark:border-[#49423A] bg-[#FAF5EA]/50 dark:bg-[#141210]/50 p-2.5">
      <div className="flex items-center gap-2" contentEditable={false}>
        <button
          type="button"
          onClick={() => updateAttributes({ open: !open })}
          aria-label={open ? 'Collapse toggle' : 'Expand toggle'}
          className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 shrink-0"
        >
          {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </button>
        <input
          type="text"
          value={summary}
          onChange={(e) => updateAttributes({ summary: e.target.value })}
          placeholder={level ? `Toggle Heading ${level}...` : 'Toggle list title...'}
          className={`flex-1 bg-transparent focus:outline-none ${summaryClass}`}
        />
      </div>
      {open && (
        <div className="pl-7 pt-2 mt-1 border-t border-[#181615]/10 dark:border-[#49423A]">
          <NodeViewContent className="outline-none" />
        </div>
      )}
    </NodeViewWrapper>
  );
}

export const ToggleHeadingNode = Node.create({
  name: 'toggleHeading',
  group: 'block',
  content: 'block+',
  draggable: true,
  addAttributes() {
    return {
      summary: { default: 'Toggle section' },
      level: { default: 0 },
      open: { default: true },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="toggle-heading"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'toggle-heading' }), 0];
  },
  addNodeView() {
    return ReactNodeViewRenderer(ToggleBlockView);
  },
});

// 3. MULTI-COLUMN LAYOUT
export const ColumnItemNode = Node.create({
  name: 'columnItem',
  content: 'block+',
  isolating: true,
  parseHTML() {
    return [{ tag: 'div[data-type="column-item"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'column-item',
        class: 'p-3 rounded-xl border border-[#181615]/15 dark:border-[#49423A] bg-[#FAF5EA]/40 dark:bg-[#141210]/40 min-w-0',
      }),
      0,
    ];
  },
});

export const ColumnsNode = Node.create({
  name: 'columns',
  group: 'block',
  content: 'columnItem{2,3}',
  draggable: true,
  addAttributes() {
    return {
      count: { default: 2 },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="columns"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    const count = Number(HTMLAttributes.count || 2);
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'columns',
        class: `my-3 grid gap-3 grid-cols-1 ${count === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'}`,
      }),
      0,
    ];
  },
});

// 4. BLOCK MATH & INLINE MATH (KaTeX)
function MathBlockView({ node, updateAttributes }: NodeViewProps) {
  const latex = String(node.attrs.latex || 'E = mc^2');
  const [editing, setEditing] = useState(false);

  const html = useMemo(() => {
    try {
      return katex.renderToString(latex, { displayMode: true, throwOnError: false });
    } catch {
      return latex;
    }
  }, [latex]);

  return (
    <NodeViewWrapper
      className="my-3 rounded-xl border-2 border-[#181615]/20 dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] p-3"
      contentEditable={false}
    >
      <div className="flex items-center justify-between mb-1">
        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#5E574E] dark:text-[#A9A094]">
          <Sigma className="w-3 h-3" /> Mathematical Block
        </span>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className="text-[11px] font-bold text-[#2446F5]"
        >
          {editing ? 'Preview' : 'Edit LaTeX'}
        </button>
      </div>
      {editing ? (
        <textarea
          rows={2}
          value={latex}
          onChange={(e) => updateAttributes({ latex: e.target.value })}
          className="w-full p-2 rounded-lg border border-[#181615]/30 bg-white dark:bg-[#1C1917] font-mono text-xs"
        />
      ) : (
        <div
          onClick={() => setEditing(true)}
          className="py-2 overflow-x-auto text-center cursor-pointer"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      )}
    </NodeViewWrapper>
  );
}

export const MathBlockNode = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      latex: { default: '\\sum_{i=1}^{n} x_i' },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="math-block"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'math-block' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(MathBlockView);
  },
});

function InlineMathView({ node, updateAttributes }: NodeViewProps) {
  const latex = String(node.attrs.latex || 'x^2');
  const [editing, setEditing] = useState(false);

  const html = useMemo(() => {
    try {
      return katex.renderToString(latex, { displayMode: false, throwOnError: false });
    } catch {
      return latex;
    }
  }, [latex]);

  return (
    <NodeViewWrapper as="span" className="inline-flex items-center align-baseline mx-0.5" contentEditable={false}>
      {editing ? (
        <input
          type="text"
          autoFocus
          value={latex}
          onChange={(e) => updateAttributes({ latex: e.target.value })}
          onBlur={() => setEditing(false)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') setEditing(false);
          }}
          className="px-1.5 py-0.5 text-xs font-mono rounded border border-[#2446F5] bg-white dark:bg-[#141210] w-28"
        />
      ) : (
        <span
          onClick={() => setEditing(true)}
          title="Click to edit inline equation"
          className="px-1 py-0.5 rounded bg-[#EEF2FF] dark:bg-[#1E293B] cursor-pointer"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      )}
    </NodeViewWrapper>
  );
}

export const InlineMathNode = Node.create({
  name: 'inlineMath',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return { latex: { default: 'a^2 + b^2 = c^2' } };
  },
  parseHTML() {
    return [{ tag: 'span[data-type="inline-math"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { 'data-type': 'inline-math' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(InlineMathView);
  },
});

// 5. MEDIA, FILE, PDF, VIDEO, AUDIO, EMBED, & WEB BOOKMARK BLOCK
function isSafeHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

function MediaBlockView({ node, updateAttributes }: NodeViewProps) {
  const kind = String(node.attrs.kind || 'bookmark') as
    | 'image'
    | 'file'
    | 'pdf'
    | 'video'
    | 'audio'
    | 'embed'
    | 'bookmark';
  const url = String(node.attrs.url || '');
  const title = String(node.attrs.title || '');
  const caption = String(node.attrs.caption || '');
  const [editing, setEditing] = useState(!url);

  const Icon =
    kind === 'video'
      ? Film
      : kind === 'audio'
        ? Music
        : kind === 'pdf'
          ? FileText
          : kind === 'file'
            ? Paperclip
            : Globe;

  return (
    <NodeViewWrapper
      className="my-3 rounded-xl border-2 border-[#181615]/20 dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] p-3 space-y-2"
      contentEditable={false}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#5E574E] dark:text-[#A9A094]">
          <Icon className="w-3.5 h-3.5" />
          {kind}
        </span>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          className="text-[11px] font-bold text-[#2446F5]"
        >
          {editing ? 'Done' : 'Edit Source'}
        </button>
      </div>

      {editing && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="url"
            value={url}
            onChange={(e) => updateAttributes({ url: e.target.value })}
            placeholder="https://..."
            className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-[#181615]/30 bg-white dark:bg-[#1C1917] text-xs"
          />
          <input
            type="text"
            value={title}
            onChange={(e) => updateAttributes({ title: e.target.value })}
            placeholder="Label / title..."
            className="px-2.5 py-1.5 rounded-lg border border-[#181615]/30 bg-white dark:bg-[#1C1917] text-xs"
          />
          <input
            type="text"
            value={caption}
            onChange={(e) => updateAttributes({ caption: e.target.value })}
            placeholder="Optional caption or description..."
            className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-[#181615]/30 bg-white dark:bg-[#1C1917] text-xs"
          />
        </div>
      )}

      {!url ? (
        <p className="text-xs text-[#5E574E] dark:text-[#A9A094]">Enter a valid https:// URL above.</p>
      ) : !isSafeHttpUrl(url) ? (
        <p className="text-xs text-[#EA4C2B]">Only http:// or https:// URLs are allowed.</p>
      ) : kind === 'image' ? (
        <figure className="space-y-1.5">
          <img
            src={url}
            alt={title || caption || 'Embedded media'}
            className="max-h-96 rounded-lg border border-[#181615]/20 object-contain mx-auto"
          />
          {caption && (
            <figcaption className="text-center text-xs text-[#5E574E] dark:text-[#A9A094]">
              {caption}
            </figcaption>
          )}
        </figure>
      ) : kind === 'video' ? (
        <div className="space-y-1">
          <video controls src={url} className="w-full max-h-80 rounded-lg bg-black" />
          {caption && <p className="text-xs text-[#5E574E]">{caption}</p>}
        </div>
      ) : kind === 'audio' ? (
        <div className="space-y-1">
          <audio controls src={url} className="w-full" />
          {caption && <p className="text-xs text-[#5E574E]">{caption}</p>}
        </div>
      ) : kind === 'embed' ? (
        <div className="space-y-1">
          <iframe
            src={url}
            title={title || 'External embed'}
            sandbox="allow-scripts allow-same-origin allow-popups"
            className="w-full h-72 rounded-lg border border-[#181615]/20 bg-white"
          />
          {caption && <p className="text-xs text-[#5E574E]">{caption}</p>}
        </div>
      ) : (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white dark:bg-[#1C1917] border border-[#181615]/20 hover:border-[#2446F5]"
        >
          <div className="min-w-0">
            <p className="text-xs font-bold text-[#181615] dark:text-white truncate">
              {title || url}
            </p>
            {caption && (
              <p className="text-[11px] text-[#5E574E] dark:text-[#A9A094] truncate">{caption}</p>
            )}
            <p className="text-[11px] text-[#2446F5] truncate">{url}</p>
          </div>
          <ExternalLink className="w-4 h-4 text-[#2446F5] shrink-0" />
        </a>
      )}
    </NodeViewWrapper>
  );
}

export const MediaBlockNode = Node.create({
  name: 'mediaBlock',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      kind: { default: 'bookmark' },
      url: { default: '' },
      title: { default: '' },
      caption: { default: '' },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="media-block"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'media-block' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(MediaBlockView);
  },
});

// 6. TABLE OF CONTENTS BLOCK
function TocBlockView() {
  const { headings } = useContext(EditorBridgeContext);
  return (
    <NodeViewWrapper
      className="my-3 rounded-xl border-2 border-[#181615]/20 dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] p-3.5"
      contentEditable={false}
    >
      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#5E574E] dark:text-[#A9A094] mb-2">
        <ListTree className="w-3.5 h-3.5" /> Table of Contents
      </div>
      {headings.length === 0 ? (
        <p className="text-xs text-[#5E574E] dark:text-[#A9A094]">
          Add H1, H2, or H3 headings to auto-populate the outline.
        </p>
      ) : (
        <ul className="space-y-1 text-xs">
          {headings.map((h) => (
            <li
              key={h.id}
              style={{ paddingLeft: `${(h.level - 1) * 14}px` }}
              className="font-semibold text-[#2446F5] dark:text-[#93C5FD]"
            >
              {h.text}
            </li>
          ))}
        </ul>
      )}
    </NodeViewWrapper>
  );
}

export const TocBlockNode = Node.create({
  name: 'tocBlock',
  group: 'block',
  atom: true,
  draggable: true,
  parseHTML() {
    return [{ tag: 'div[data-type="toc-block"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'toc-block' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(TocBlockView);
  },
});

// 7. BREADCRUMB BLOCK
function BreadcrumbBlockView() {
  const { breadcrumbs, onSelectPage } = useContext(EditorBridgeContext);
  return (
    <NodeViewWrapper
      className="my-2 px-3 py-2 rounded-xl border border-[#181615]/15 dark:border-[#49423A] bg-[#FAF5EA]/60 dark:bg-[#141210]/60 flex flex-wrap items-center gap-1.5 text-xs"
      contentEditable={false}
    >
      <Sparkles className="w-3.5 h-3.5 text-[#F4A900]" />
      {breadcrumbs.map((p, idx) => (
        <React.Fragment key={p.id}>
          {idx > 0 && <span className="opacity-50">/</span>}
          <button
            type="button"
            onClick={() => onSelectPage?.(p.id)}
            className="font-semibold hover:underline"
          >
            {p.title}
          </button>
        </React.Fragment>
      ))}
    </NodeViewWrapper>
  );
}

export const BreadcrumbBlockNode = Node.create({
  name: 'breadcrumbBlock',
  group: 'block',
  atom: true,
  draggable: true,
  parseHTML() {
    return [{ tag: 'div[data-type="breadcrumb-block"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'breadcrumb-block' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(BreadcrumbBlockView);
  },
});

// 8. INLINE CUSTOM DATABASE EMBED BLOCK
function InlineDatabaseView({ node, updateAttributes }: NodeViewProps) {
  const { databases, onCreateInlineDatabase } = useContext(EditorBridgeContext);
  const databaseId = String(node.attrs.databaseId || '');
  const matched = databases.find((d) => d.id === databaseId && !d.isDeleted);

  if (!matched) {
    return (
      <NodeViewWrapper
        className="my-3 rounded-xl border-2 border-dashed border-[#2446F5]/40 bg-[#EEF2FF]/60 dark:bg-[#1E293B]/60 p-4 space-y-2"
        contentEditable={false}
      >
        <div className="flex items-center gap-2 text-xs font-bold text-[#2446F5] dark:text-[#93C5FD]">
          <Database className="w-4 h-4" />
          Embed or Create an Inline Database
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={databaseId}
            onChange={(e) => updateAttributes({ databaseId: e.target.value })}
            className="px-3 py-1.5 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-white dark:bg-[#141210] text-xs"
          >
            <option value="">Link existing database...</option>
            {databases
              .filter((d) => !d.isDeleted)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
          </select>
          {onCreateInlineDatabase && (
            <button
              type="button"
              onClick={async () => {
                const id = await onCreateInlineDatabase();
                if (id) updateAttributes({ databaseId: id });
              }}
              className="px-3 py-1.5 rounded-xl bg-[#2446F5] text-white text-xs font-bold max-btn"
            >
              + Create New Inline Database
            </button>
          )}
        </div>
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper className="my-4" contentEditable={false}>
      <DatabaseCanvas database={matched} allDatabases={databases} compact />
    </NodeViewWrapper>
  );
}

export const InlineDatabaseNode = Node.create({
  name: 'inlineDatabase',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return { databaseId: { default: '' } };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="inline-database"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'inline-database' })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(InlineDatabaseView);
  },
});
