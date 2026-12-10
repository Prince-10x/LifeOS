import React from 'react';
import { Keyboard, X } from 'lucide-react';

interface ShortcutGroup {
  title: string;
  items: { label: string; keys: string[] }[];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Global & Command Palette',
    items: [
      { label: 'Open Command Palette & Search', keys: ['⌘/Ctrl', 'K'] },
      { label: 'Focus Quick Search', keys: ['/'] },
      { label: 'Quick Add Record', keys: ['Alt', 'N'] },
      { label: 'Toggle Sidebar', keys: ['⌘/Ctrl', '\\'] },
      { label: 'Open Shortcuts Guide', keys: ['?'] },
      { label: 'Close Modal or Drawer', keys: ['Esc'] },
    ],
  },
  {
    title: 'Go-To Navigation Chords (Press G, then key)',
    items: [
      { label: 'Dashboard', keys: ['G', 'D'] },
      { label: 'Workspace Editor', keys: ['G', 'W'] },
      { label: 'Custom Databases', keys: ['G', 'B'] },
      { label: 'Knowledge Hub', keys: ['G', 'K'] },
      { label: 'AI Assistant', keys: ['G', 'A'] },
      { label: 'Daily Briefing', keys: ['G', 'R'] },
      { label: 'Tasks', keys: ['G', 'T'] },
      { label: 'Projects', keys: ['G', 'P'] },
      { label: 'Habits', keys: ['G', 'H'] },
      { label: 'Focus Timer', keys: ['G', 'F'] },
      { label: 'Calendar', keys: ['G', 'C'] },
      { label: 'Settings', keys: ['G', 'S'] },
    ],
  },
  {
    title: 'Workspace Editor & AI Copilot',
    items: [
      { label: 'Toggle AI Writing Copilot Drawer', keys: ['⌘/Ctrl', 'J'] },
      { label: 'Open Starter Template Gallery', keys: ['⌘/Ctrl', 'Shift', 'L'] },
      { label: 'Insert Block Slash Menu', keys: ['/'] },
      { label: 'Create Wiki Backlink', keys: ['[['] },
      { label: 'Submit AI Prompt / Copilot', keys: ['⌘/Ctrl', '↵'] },
    ],
  },
];

export function KeyboardShortcutsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1A2130]/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="Keyboard Shortcuts"
        className="w-full max-w-3xl max-card rounded-3xl overflow-hidden max-h-[88vh] flex flex-col"
      >
        <div className="px-6 py-4 border-b border-[#CBD5E1]/40 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl neu-inset flex items-center justify-center">
              <Keyboard className="w-4 h-4 text-[#2446F5] dark:text-[#8FA8FF]" />
            </span>
            <div>
              <h2 className="font-display font-extrabold text-lg text-[#1A2130] dark:text-white">
                Keyboard Shortcuts &amp; Chords
              </h2>
              <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                Navigate modules, capture records, and drive AI Copilot without lifting your hands.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts guide"
            className="p-2 rounded-xl max-btn bg-[#ECF0F7] dark:bg-[#232832] text-[#1A2130] dark:text-[#EEF2F7]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title} className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                {group.title}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {group.items.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl neu-inset"
                  >
                    <span className="text-xs font-semibold text-[#1A2130] dark:text-[#EEF2F7]">
                      {item.label}
                    </span>
                    <span className="flex items-center gap-1 shrink-0">
                      {item.keys.map((k, idx) => (
                        <React.Fragment key={k}>
                          {idx > 0 && (
                            <span className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">+</span>
                          )}
                          <kbd className="neu-kbd">{k}</kbd>
                        </React.Fragment>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
