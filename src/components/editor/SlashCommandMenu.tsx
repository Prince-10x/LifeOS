import React from 'react';
import {
  CheckSquare,
  ChevronRight,
  Code2,
  Columns,
  Database,
  FileText,
  Film,
  Globe,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Info,
  List,
  ListOrdered,
  ListTree,
  Minus,
  Music,
  Paperclip,
  Quote,
  Sigma,
  Sparkles,
  Table,
  Type,
} from 'lucide-react';
import type { Editor } from '@tiptap/react';

export interface SlashCommandContext {
  onOpenCopilot?: (
    mode?: 'draft_article' | 'proofread' | 'summarize' | 'extract_tasks' | 'custom',
    selectedText?: string
  ) => void;
}

export interface SlashCommandItem {
  id: string;
  label: string;
  description: string;
  category: 'AI' | 'Text' | 'Structure' | 'Media' | 'Technical' | 'Database';
  icon: React.ComponentType<{ className?: string }>;
  keywords: string;
  run: (editor: Editor, ctx?: SlashCommandContext) => void;
}

export const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: 'ai-copilot',
    label: 'AI Writing Copilot',
    description: 'Draft, rewrite, or ask AI on this page',
    category: 'AI',
    icon: Sparkles,
    keywords: 'ai copilot write prompt assistant gemini',
    run: (editor, ctx) => {
      const { from, to } = editor.state.selection;
      const selected = from !== to ? editor.state.doc.textBetween(from, to, '\n') : '';
      ctx?.onOpenCopilot?.('custom', selected.trim() || undefined);
    },
  },
  {
    id: 'ai-article',
    label: 'AI Draft Article',
    description: 'Generate structured essay from page title & notes',
    category: 'AI',
    icon: Sparkles,
    keywords: 'ai article essay draft write generate',
    run: (_editor, ctx) => ctx?.onOpenCopilot?.('draft_article'),
  },
  {
    id: 'ai-polish',
    label: 'AI Proofread & Polish',
    description: 'Copyedit grammar, clarity, and editorial flow',
    category: 'AI',
    icon: Sparkles,
    keywords: 'ai polish proofread edit grammar clarity',
    run: (_editor, ctx) => ctx?.onOpenCopilot?.('proofread'),
  },
  {
    id: 'ai-tasks',
    label: 'AI Extract Tasks',
    description: 'Turn document action points into LifeOS tasks',
    category: 'AI',
    icon: Sparkles,
    keywords: 'ai extract tasks todo action items',
    run: (_editor, ctx) => ctx?.onOpenCopilot?.('extract_tasks'),
  },
  {
    id: 'paragraph',
    label: 'Text',
    description: 'Plain paragraph block',
    category: 'Text',
    icon: Type,
    keywords: 'text paragraph p',
    run: (editor) => editor.chain().focus().setParagraph().run(),
  },
  {
    id: 'h1',
    label: 'Heading 1',
    description: 'Large section heading',
    category: 'Text',
    icon: Heading1,
    keywords: 'h1 heading 1 title',
    run: (editor) => editor.chain().focus().setHeading({ level: 1 }).run(),
  },
  {
    id: 'h2',
    label: 'Heading 2',
    description: 'Medium section heading',
    category: 'Text',
    icon: Heading2,
    keywords: 'h2 heading 2 subtitle',
    run: (editor) => editor.chain().focus().setHeading({ level: 2 }).run(),
  },
  {
    id: 'h3',
    label: 'Heading 3',
    description: 'Small section heading',
    category: 'Text',
    icon: Heading3,
    keywords: 'h3 heading 3',
    run: (editor) => editor.chain().focus().setHeading({ level: 3 }).run(),
  },
  {
    id: 'bullet',
    label: 'Bulleted List',
    description: 'Create an unordered bullet list',
    category: 'Structure',
    icon: List,
    keywords: 'bullet list ul',
    run: (editor) => editor.chain().focus().toggleBulletList().run(),
  },
  {
    id: 'numbered',
    label: 'Numbered List',
    description: 'Create an ordered list',
    category: 'Structure',
    icon: ListOrdered,
    keywords: 'numbered ordered list ol',
    run: (editor) => editor.chain().focus().toggleOrderedList().run(),
  },
  {
    id: 'checklist',
    label: 'Checklist / To-do',
    description: 'Track tasks with checkboxes',
    category: 'Structure',
    icon: CheckSquare,
    keywords: 'todo checklist task checkbox',
    run: (editor) => editor.chain().focus().toggleTaskList().run(),
  },
  {
    id: 'toggle',
    label: 'Toggle List',
    description: 'Collapsible details section',
    category: 'Structure',
    icon: ChevronRight,
    keywords: 'toggle collapse details accordion',
    run: (editor) =>
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'toggleHeading',
          attrs: { summary: 'Toggle item', level: 0, open: true },
          content: [{ type: 'paragraph' }],
        })
        .run(),
  },
  {
    id: 'toggle-h2',
    label: 'Toggle Heading 2',
    description: 'Collapsible H2 section',
    category: 'Structure',
    icon: ChevronRight,
    keywords: 'toggle heading h2 collapse',
    run: (editor) =>
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'toggleHeading',
          attrs: { summary: 'Toggle Heading', level: 2, open: true },
          content: [{ type: 'paragraph' }],
        })
        .run(),
  },
  {
    id: 'quote',
    label: 'Quote',
    description: 'Capture a quotation or callout note',
    category: 'Structure',
    icon: Quote,
    keywords: 'quote blockquote citation',
    run: (editor) => editor.chain().focus().toggleBlockquote().run(),
  },
  {
    id: 'callout',
    label: 'Callout Box',
    description: 'Highlighted info or warning block',
    category: 'Structure',
    icon: Info,
    keywords: 'callout alert highlight box',
    run: (editor) =>
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'callout',
          attrs: { tone: 'amber' },
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Key takeaway or callout note...' }] }],
        })
        .run(),
  },
  {
    id: 'divider',
    label: 'Divider',
    description: 'Horizontal rule separator',
    category: 'Structure',
    icon: Minus,
    keywords: 'divider hr line separator',
    run: (editor) => editor.chain().focus().setHorizontalRule().run(),
  },
  {
    id: 'columns-2',
    label: '2 Columns',
    description: 'Side-by-side two-column layout',
    category: 'Structure',
    icon: Columns,
    keywords: 'columns 2 layout split',
    run: (editor) =>
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'columns',
          attrs: { count: 2 },
          content: [
            { type: 'columnItem', content: [{ type: 'paragraph' }] },
            { type: 'columnItem', content: [{ type: 'paragraph' }] },
          ],
        })
        .run(),
  },
  {
    id: 'columns-3',
    label: '3 Columns',
    description: 'Three-column block layout',
    category: 'Structure',
    icon: Columns,
    keywords: 'columns 3 layout grid',
    run: (editor) =>
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'columns',
          attrs: { count: 3 },
          content: [
            { type: 'columnItem', content: [{ type: 'paragraph' }] },
            { type: 'columnItem', content: [{ type: 'paragraph' }] },
            { type: 'columnItem', content: [{ type: 'paragraph' }] },
          ],
        })
        .run(),
  },
  {
    id: 'table',
    label: 'Table',
    description: 'Insert a 3x3 editable table',
    category: 'Structure',
    icon: Table,
    keywords: 'table grid spreadsheet',
    run: (editor) =>
      editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  },
  {
    id: 'toc',
    label: 'Table of Contents',
    description: 'Auto-updating outline of page headings',
    category: 'Structure',
    icon: ListTree,
    keywords: 'toc table of contents outline',
    run: (editor) => editor.chain().focus().insertContent({ type: 'tocBlock' }).run(),
  },
  {
    id: 'breadcrumbs',
    label: 'Breadcrumbs',
    description: 'Show current page path hierarchy',
    category: 'Structure',
    icon: Sparkles,
    keywords: 'breadcrumb navigation path',
    run: (editor) => editor.chain().focus().insertContent({ type: 'breadcrumbBlock' }).run(),
  },
  {
    id: 'inline-db',
    label: 'Inline Database',
    description: 'Embed or create a custom database in this page',
    category: 'Database',
    icon: Database,
    keywords: 'database table board inline',
    run: (editor) =>
      editor.chain().focus().insertContent({ type: 'inlineDatabase', attrs: { databaseId: '' } }).run(),
  },
  {
    id: 'image',
    label: 'Image with Caption',
    description: 'Embed an image URL with optional caption',
    category: 'Media',
    icon: ImageIcon,
    keywords: 'image photo figure caption',
    run: (editor) =>
      editor.chain().focus().insertContent({ type: 'mediaBlock', attrs: { kind: 'image' } }).run(),
  },
  {
    id: 'bookmark',
    label: 'Web Bookmark',
    description: 'Rich link card & preview',
    category: 'Media',
    icon: Globe,
    keywords: 'bookmark link preview web',
    run: (editor) =>
      editor.chain().focus().insertContent({ type: 'mediaBlock', attrs: { kind: 'bookmark' } }).run(),
  },
  {
    id: 'file',
    label: 'File Attachment',
    description: 'Attach a document or file link',
    category: 'Media',
    icon: Paperclip,
    keywords: 'file attachment document',
    run: (editor) =>
      editor.chain().focus().insertContent({ type: 'mediaBlock', attrs: { kind: 'file' } }).run(),
  },
  {
    id: 'pdf',
    label: 'PDF Document',
    description: 'Link or embed a PDF reference',
    category: 'Media',
    icon: FileText,
    keywords: 'pdf document paper',
    run: (editor) =>
      editor.chain().focus().insertContent({ type: 'mediaBlock', attrs: { kind: 'pdf' } }).run(),
  },
  {
    id: 'video',
    label: 'Video',
    description: 'Embed a video source',
    category: 'Media',
    icon: Film,
    keywords: 'video media mp4',
    run: (editor) =>
      editor.chain().focus().insertContent({ type: 'mediaBlock', attrs: { kind: 'video' } }).run(),
  },
  {
    id: 'audio',
    label: 'Audio',
    description: 'Embed an audio clip or recording',
    category: 'Media',
    icon: Music,
    keywords: 'audio sound podcast',
    run: (editor) =>
      editor.chain().focus().insertContent({ type: 'mediaBlock', attrs: { kind: 'audio' } }).run(),
  },
  {
    id: 'embed',
    label: 'External Embed',
    description: 'Embed an external iframe URL',
    category: 'Media',
    icon: Globe,
    keywords: 'embed iframe external',
    run: (editor) =>
      editor.chain().focus().insertContent({ type: 'mediaBlock', attrs: { kind: 'embed' } }).run(),
  },
  {
    id: 'code',
    label: 'Code Block',
    description: 'Syntax-highlighted code block',
    category: 'Technical',
    icon: Code2,
    keywords: 'code block syntax typescript javascript python',
    run: (editor) => editor.chain().focus().toggleCodeBlock().run(),
  },
  {
    id: 'math-block',
    label: 'Math Equation Block',
    description: 'LaTeX display equation (KaTeX)',
    category: 'Technical',
    icon: Sigma,
    keywords: 'math latex equation formula katex',
    run: (editor) =>
      editor
        .chain()
        .focus()
        .insertContent({ type: 'mathBlock', attrs: { latex: '\\int_0^\\infty e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}' } })
        .run(),
  },
  {
    id: 'inline-math',
    label: 'Inline Equation',
    description: 'Inline LaTeX math symbol',
    category: 'Technical',
    icon: Sigma,
    keywords: 'inline math equation symbol',
    run: (editor) =>
      editor.chain().focus().insertContent({ type: 'inlineMath', attrs: { latex: 'E=mc^2' } }).run(),
  },
];

interface SlashCommandMenuProps {
  items: SlashCommandItem[];
  selectedIndex: number;
  onSelect: (item: SlashCommandItem) => void;
  onClose: () => void;
}

export function SlashCommandMenu({
  items,
  selectedIndex,
  onSelect,
  onClose,
}: SlashCommandMenuProps) {
  if (items.length === 0) return null;

  return (
    <div
      role="listbox"
      aria-label="Slash commands"
      className="w-72 max-h-80 overflow-y-auto max-card rounded-2xl p-2 space-y-1 z-50"
    >
      <div className="flex items-center justify-between px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--lifeos-muted)]">
        <span>Insert Block</span>
        <button type="button" onClick={onClose} className="hover:underline">
          Esc
        </button>
      </div>
      {items.map((item, idx) => {
        const Icon = item.icon;
        const active = idx === selectedIndex;
        return (
          <button
            key={item.id}
            type="button"
            role="option"
            aria-selected={active}
            onClick={() => onSelect(item)}
            className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition-all ${
              active
                ? 'neu-inset text-[#2446F5] dark:text-[#8FA8FF]'
                : 'text-[var(--lifeos-ink)] hover:bg-[var(--neu-surface-alt)]'
            }`}
          >
            <div
              className={`w-7 h-7 rounded-xl max-card-flat flex items-center justify-center shrink-0 ${
                item.category === 'AI' ? 'text-[#2446F5] dark:text-[#8FA8FF]' : 'text-[var(--lifeos-ink)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold truncate">{item.label}</p>
              <p className="text-[11px] opacity-75 truncate">{item.description}</p>
            </div>
          </button>
        );
      })}
    </div>
  );
}
