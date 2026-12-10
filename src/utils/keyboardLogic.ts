import type { ModuleId } from '../types/lifeos';

export const GO_SHORTCUT_MAP: Record<string, ModuleId> = {
  d: 'dashboard',
  w: 'workspace',
  b: 'databases',
  k: 'knowledge',
  t: 'tasks',
  p: 'projects',
  h: 'habits',
  a: 'ai-assistant',
  f: 'focus',
  n: 'notes',
  c: 'calendar',
  s: 'settings',
  r: 'daily-briefing',
};

export interface PaletteCommand {
  id: string;
  label: string;
  subtitle: string;
  category: 'Actions' | 'Navigate';
  keywords: string;
  shortcut?: string[];
  moduleId?: ModuleId;
  actionId?: 'quick_add' | 'toggle_theme' | 'toggle_sidebar' | 'open_shortcuts';
}

export const PALETTE_COMMANDS: PaletteCommand[] = [
  {
    id: 'cmd_quick_add',
    label: 'Quick Add Record',
    subtitle: 'Create a task, habit, note, expense, or calendar event',
    category: 'Actions',
    keywords: 'new create task habit note expense event',
    shortcut: ['Alt', 'N'],
    actionId: 'quick_add',
  },
  {
    id: 'cmd_toggle_theme',
    label: 'Toggle Light / Dark Mode',
    subtitle: 'Switch between Soft Light and Deep Slate Neumorphism',
    category: 'Actions',
    keywords: 'theme dark light appearance mode',
    actionId: 'toggle_theme',
  },
  {
    id: 'cmd_toggle_sidebar',
    label: 'Toggle Navigation Sidebar',
    subtitle: 'Collapse or expand the left sidebar',
    category: 'Actions',
    keywords: 'sidebar collapse expand layout',
    shortcut: ['⌘', '\\'],
    actionId: 'toggle_sidebar',
  },
  {
    id: 'cmd_shortcuts',
    label: 'View Keyboard Shortcuts',
    subtitle: 'Open full keyboard navigation & editor shortcut guide',
    category: 'Actions',
    keywords: 'keyboard shortcuts hotkeys help cheatsheet',
    shortcut: ['?'],
    actionId: 'open_shortcuts',
  },
  {
    id: 'nav_dashboard',
    label: 'Go to Dashboard',
    subtitle: 'Overview, widgets, and AI Daily Briefing',
    category: 'Navigate',
    keywords: 'home overview dashboard',
    shortcut: ['G', 'D'],
    moduleId: 'dashboard',
  },
  {
    id: 'nav_workspace',
    label: 'Go to Workspace Editor',
    subtitle: 'Rich block documents, AI Writing Copilot, and starter templates',
    category: 'Navigate',
    keywords: 'docs pages notion editor article writing copilot',
    shortcut: ['G', 'W'],
    moduleId: 'workspace',
  },
  {
    id: 'nav_databases',
    label: 'Go to Custom Databases',
    subtitle: 'Relational tables, boards, galleries, charts, and timelines',
    category: 'Navigate',
    keywords: 'databases tables board kanban schema',
    shortcut: ['G', 'B'],
    moduleId: 'databases',
  },
  {
    id: 'nav_knowledge',
    label: 'Go to Knowledge Hub',
    subtitle: 'Backlinks and interactive Knowledge Graph',
    category: 'Navigate',
    keywords: 'wiki backlinks graph knowledge',
    shortcut: ['G', 'K'],
    moduleId: 'knowledge',
  },
  {
    id: 'nav_ai',
    label: 'Go to AI Assistant',
    subtitle: 'Context-aware Gemini assistant & confirmed LifeOS actions',
    category: 'Navigate',
    keywords: 'ai gemini assistant chat actions',
    shortcut: ['G', 'A'],
    moduleId: 'ai-assistant',
  },
  {
    id: 'nav_tasks',
    label: 'Go to Tasks',
    subtitle: 'Action queue, dependencies, and priorities',
    category: 'Navigate',
    keywords: 'todo tasks checklist',
    shortcut: ['G', 'T'],
    moduleId: 'tasks',
  },
  {
    id: 'nav_projects',
    label: 'Go to Projects',
    subtitle: 'Milestones, effort tracking, and project briefs',
    category: 'Navigate',
    keywords: 'projects milestones deliverables',
    shortcut: ['G', 'P'],
    moduleId: 'projects',
  },
  {
    id: 'nav_habits',
    label: 'Go to Habits',
    subtitle: 'Daily check-ins and streaks',
    category: 'Navigate',
    keywords: 'habits streaks routines',
    shortcut: ['G', 'H'],
    moduleId: 'habits',
  },
  {
    id: 'nav_focus',
    label: 'Go to Focus Timer',
    subtitle: 'Pomodoro and deep work session logger',
    category: 'Navigate',
    keywords: 'timer focus pomodoro deep work',
    shortcut: ['G', 'F'],
    moduleId: 'focus',
  },
  {
    id: 'nav_briefing',
    label: 'Go to Daily Briefing',
    subtitle: 'AI personal analysis & web-grounded topic feed',
    category: 'Navigate',
    keywords: 'briefing news summary feed',
    shortcut: ['G', 'R'],
    moduleId: 'daily-briefing',
  },
  {
    id: 'nav_settings',
    label: 'Go to Settings',
    subtitle: 'Neumorphism theme, AI model, and data export',
    category: 'Navigate',
    keywords: 'settings preferences theme model export',
    shortcut: ['G', 'S'],
    moduleId: 'settings',
  },
];

export function resolveGoToModule(secondKey: string): ModuleId | null {
  const normalized = secondKey.trim().toLowerCase();
  return GO_SHORTCUT_MAP[normalized] ?? null;
}

export function filterPaletteCommands(queryText: string): PaletteCommand[] {
  const raw = queryText.trim().toLowerCase();
  const q = raw.startsWith('>') ? raw.slice(1).trim() : raw;
  if (!q) return PALETTE_COMMANDS;
  return PALETTE_COMMANDS.filter(
    (cmd) =>
      cmd.label.toLowerCase().includes(q) ||
      cmd.subtitle.toLowerCase().includes(q) ||
      cmd.keywords.toLowerCase().includes(q)
  );
}

export function isEditableEventTarget(
  target: { tagName?: string; isContentEditable?: boolean; closest?: (sel: string) => unknown } | null
): boolean {
  if (!target) return false;
  const tag = (target.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  if (typeof target.closest === 'function') {
    if (target.closest('[contenteditable="true"], .ProseMirror')) return true;
  }
  return false;
}
