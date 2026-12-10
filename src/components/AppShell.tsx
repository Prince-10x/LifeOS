import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Calendar as CalendarIcon,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Compass,
  Database,
  FileText,
  FolderKanban,
  GraduationCap,
  Keyboard,
  Layers,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Moon,
  Network,
  Newspaper,
  Plus,
  Repeat,
  Search,
  Settings,
  Sun,
  Target,
  Timer,
  User as UserIcon,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { auth, signOut } from '../firebase';
import { useLifeOS } from '../context/LifeOSContext';
import type { ModuleId } from '../types/lifeos';
import { isTaskOverdue, toDateKey } from '../utils/lifeosLogic';

export interface NavItem {
  id: ModuleId;
  label: string;
  group: 'Workspace' | 'Growth & Execution' | 'Time & Health' | 'Knowledge & Finance';
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', group: 'Workspace', icon: LayoutDashboard },
  { id: 'workspace', label: 'Workspace', group: 'Workspace', icon: Layers },
  { id: 'databases', label: 'Databases', group: 'Workspace', icon: Database },
  { id: 'knowledge', label: 'Knowledge Hub', group: 'Workspace', icon: Network },
  { id: 'forms', label: 'Forms', group: 'Workspace', icon: ClipboardList },
  { id: 'automations', label: 'Automations', group: 'Workspace', icon: Zap },
  { id: 'my-day', label: 'My Day', group: 'Workspace', icon: Sun },
  { id: 'daily-briefing', label: 'Daily Briefing', group: 'Workspace', icon: Newspaper },
  { id: 'ai-assistant', label: 'AI Assistant', group: 'Workspace', icon: Bot },

  { id: 'habits', label: 'Habits', group: 'Growth & Execution', icon: Repeat },
  { id: 'discover-habits', label: 'Discover Habits', group: 'Growth & Execution', icon: Compass },
  { id: 'goals', label: 'Goals', group: 'Growth & Execution', icon: Target },
  { id: 'discover-goals', label: 'Discover Goals', group: 'Growth & Execution', icon: ListChecks },
  { id: 'tasks', label: 'Tasks', group: 'Growth & Execution', icon: CheckSquare },
  { id: 'projects', label: 'Projects', group: 'Growth & Execution', icon: FolderKanban },

  { id: 'calendar', label: 'Calendar', group: 'Time & Health', icon: CalendarIcon },
  { id: 'routines', label: 'Routines', group: 'Time & Health', icon: Activity },
  { id: 'focus', label: 'Focus', group: 'Time & Health', icon: Timer },
  { id: 'fitness', label: 'Fitness', group: 'Time & Health', icon: Activity },
  { id: 'learning', label: 'Learning', group: 'Time & Health', icon: GraduationCap },

  { id: 'finance', label: 'Finance', group: 'Knowledge & Finance', icon: Wallet },
  { id: 'notes', label: 'Notes', group: 'Knowledge & Finance', icon: FileText },
  { id: 'journal', label: 'Journal', group: 'Knowledge & Finance', icon: BookOpen },
  { id: 'analytics', label: 'Analytics', group: 'Knowledge & Finance', icon: BarChart3 },
  { id: 'notifications', label: 'Notifications', group: 'Knowledge & Finance', icon: Bell },
  { id: 'settings', label: 'Settings', group: 'Knowledge & Finance', icon: Settings },
];

interface AppShellProps {
  children: React.ReactNode;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenSearch: () => void;
  onOpenQuickAdd: () => void;
  onOpenShortcuts: () => void;
}

export function AppShell({
  children,
  collapsed,
  onToggleCollapse,
  onOpenSearch,
  onOpenQuickAdd,
  onOpenShortcuts,
}: AppShellProps) {
  const {
    user,
    profile,
    preferences,
    updatePrefs,
    activeModule,
    setActiveModule,
    notifications,
    tasks,
    timer,
    toast,
  } = useLifeOS();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const enabledSet = useMemo(() => {
    const raw = preferences.enabledModules || NAV_ITEMS.map((n) => n.id);
    const set = new Set<ModuleId>(raw);
    set.add('dashboard');
    set.add('settings');
    if (!raw.includes('workspace') && !raw.includes('databases')) {
      set.add('workspace');
      set.add('databases');
    }
    if (!raw.includes('knowledge') && !raw.includes('forms') && !raw.includes('automations')) {
      set.add('knowledge');
      set.add('forms');
      set.add('automations');
    }
    return set;
  }, [preferences.enabledModules]);

  const visibleItems = useMemo(
    () => NAV_ITEMS.filter((item) => enabledSet.has(item.id)),
    [enabledSet]
  );

  const groups: NavItem['group'][] = [
    'Workspace',
    'Growth & Execution',
    'Time & Health',
    'Knowledge & Finance',
  ];

  const todayKey = toDateKey();
  const overdueCount = useMemo(
    () => tasks.filter((t) => isTaskOverdue(t, todayKey)).length,
    [tasks, todayKey]
  );
  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.read).length + (overdueCount > 0 ? 1 : 0),
    [notifications, overdueCount]
  );

  const activeNav = NAV_ITEMS.find((n) => n.id === activeModule) ?? NAV_ITEMS[0];
  const isDark = preferences.theme === 'dark';

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const renderSidebarLinks = (isMobile = false) => (
    <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto px-3 py-3 space-y-5">
      {groups.map((group) => {
        const items = visibleItems.filter((i) => i.group === group);
        if (items.length === 0) return null;
        return (
          <div key={group}>
            {(!collapsed || isMobile) && (
              <p className="px-3 mb-1.5 text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8]">
                {group}
              </p>
            )}
            <ul className="space-y-1.5">
              {items.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModule(item.id);
                        if (isMobile) setMobileNavOpen(false);
                      }}
                      title={collapsed && !isMobile ? item.label : undefined}
                      aria-current={active ? 'page' : undefined}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-2xl text-sm transition-all min-h-[40px] ${
                        active
                          ? 'neu-inset text-[#2446F5] dark:text-[#8FA8FF] font-bold'
                          : 'text-[#334155] dark:text-[#CBD5E1] hover:bg-[#E3E9F2] dark:hover:bg-[#282E3A] hover:text-[#1A2130] dark:hover:text-white'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-[#2446F5] dark:text-[#8FA8FF]' : 'text-[#64748B] dark:text-[#94A3B8]'
                        }`}
                      />
                      {(!collapsed || isMobile) && (
                        <span className="truncate flex-1 text-left">{item.label}</span>
                      )}
                      {(!collapsed || isMobile) && item.id === 'notifications' && unreadNotifications > 0 && (
                        <span className="text-xs font-mono font-bold tabular-nums text-[#E04628] dark:text-[#FB7185]">
                          {unreadNotifications}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen max-canvas text-[#1A2130] dark:text-[#EEF2F7] flex">
      {/* Desktop Collapsible Neumorphic Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-[#ECF0F7] dark:bg-[#232832] border-r border-white/60 dark:border-white/10 shadow-[6px_0_18px_rgba(163,177,198,0.42)] dark:shadow-[6px_0_18px_rgba(11,13,18,0.65)] transition-all duration-200 z-20 ${
          collapsed ? 'w-[74px]' : 'w-[258px]'
        }`}
      >
        <div className="h-15 px-4 border-b border-[#CBD5E1]/40 dark:border-white/10 flex items-center justify-between">
          {!collapsed && (
            <button
              type="button"
              onClick={() => setActiveModule('dashboard')}
              className="flex items-center gap-2.5 font-display font-extrabold text-base tracking-tight text-[#1A2130] dark:text-white whitespace-nowrap"
            >
              <span
                className="w-7 h-7 rounded-xl max-btn bg-[#ECF0F7] dark:bg-[#232832] flex items-center justify-center"
                aria-hidden="true"
              >
                <span className="w-2.5 h-2.5 rounded-sm bg-[#2446F5]" />
              </span>
              LifeOS
            </button>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar (⌘\\)' : 'Collapse sidebar (⌘\\)'}
            className="p-2 rounded-xl max-btn bg-[#ECF0F7] dark:bg-[#232832] text-[#1A2130] dark:text-[#EEF2F7] ml-auto"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {renderSidebarLinks(false)}

        {!collapsed && (
          <div className="p-3 border-t border-[#CBD5E1]/40 dark:border-white/10">
            <button
              type="button"
              onClick={onOpenShortcuts}
              className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold text-[#475569] dark:text-[#CBD5E1] hover:bg-[#E3E9F2] dark:hover:bg-[#282E3A] transition-colors"
            >
              <span className="flex items-center gap-2">
                <Keyboard className="w-3.5 h-3.5 text-[#2446F5] dark:text-[#8FA8FF]" />
                Shortcuts
              </span>
              <kbd className="neu-kbd">?</kbd>
            </button>
          </div>
        )}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#1A2130]/45 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#ECF0F7] dark:bg-[#232832] border-r border-white/60 dark:border-white/10 flex flex-col z-10 h-full shadow-2xl">
            <div className="h-14 px-4 border-b border-[#CBD5E1]/40 dark:border-white/10 flex items-center justify-between">
              <span className="font-display font-extrabold text-base text-[#1A2130] dark:text-white">
                LifeOS
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 rounded-xl max-btn bg-[#ECF0F7] dark:bg-[#232832] text-[#1A2130] dark:text-[#EEF2F7]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderSidebarLinks(true)}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Neumorphic Bar */}
        <header className="h-15 shrink-0 bg-[#E8EDF5]/90 dark:bg-[#1E222A]/90 backdrop-blur-md border-b border-[#CBD5E1]/40 dark:border-white/10 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-1 rounded-xl max-btn bg-[#ECF0F7] dark:bg-[#232832] text-[#1A2130] dark:text-[#EEF2F7] min-h-[40px] min-w-[40px] flex items-center justify-center"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h2 className="font-display font-extrabold text-base sm:text-lg text-[#1A2130] dark:text-white truncate">
              {activeNav.label}
            </h2>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {timer.running && (
              <button
                type="button"
                onClick={() => setActiveModule('focus')}
                className="px-3 py-1.5 text-xs font-mono tabular-nums font-bold rounded-xl neu-inset text-[#0E8A5E] dark:text-[#34D399] whitespace-nowrap"
              >
                {timer.isBreak ? 'Break ' : 'Focus '}
                {formatTimer(timer.remainingSeconds)}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Open Command Palette & Search"
              className="flex items-center gap-2.5 px-3.5 py-1.5 text-xs font-semibold text-[#475569] dark:text-[#CBD5E1] neu-inset rounded-xl hover:text-[#1A2130] dark:hover:text-white transition-colors min-h-[38px] whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5 text-[#2446F5] dark:text-[#8FA8FF]" />
              <span className="hidden sm:inline">Command Palette</span>
              <kbd className="neu-kbd hidden md:inline-flex">⌘K</kbd>
            </button>

            <button
              type="button"
              onClick={onOpenQuickAdd}
              className="flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white rounded-xl max-btn min-h-[38px] whitespace-nowrap shrink-0"
              style={{ backgroundColor: 'var(--lifeos-accent)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Quick Add</span>
            </button>

            <button
              type="button"
              onClick={() => updatePrefs({ theme: isDark ? 'light' : 'dark' })}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Light mode' : 'Dark mode'}
              className="hidden sm:flex p-2 rounded-xl max-btn bg-[#ECF0F7] dark:bg-[#232832] text-[#1A2130] dark:text-[#EEF2F7] min-h-[38px] min-w-[38px] items-center justify-center"
            >
              {isDark ? <Sun className="w-4 h-4 text-[#F4A900]" /> : <Moon className="w-4 h-4 text-[#475569]" />}
            </button>

            <button
              type="button"
              onClick={onOpenShortcuts}
              aria-label="Keyboard Shortcuts"
              title="Keyboard shortcuts (?)"
              className="hidden md:flex p-2 rounded-xl max-btn bg-[#ECF0F7] dark:bg-[#232832] text-[#1A2130] dark:text-[#EEF2F7] min-h-[38px] min-w-[38px] items-center justify-center"
            >
              <Keyboard className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setActiveModule('notifications')}
              aria-label={`Notifications (${unreadNotifications} unread)`}
              className="relative p-2 rounded-xl max-btn bg-[#ECF0F7] dark:bg-[#232832] text-[#1A2130] dark:text-[#EEF2F7] min-h-[38px] min-w-[38px] flex items-center justify-center"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 text-[10px] font-mono tabular-nums font-bold px-1.5 py-0.2 rounded-md bg-[#E04628] text-white shadow-sm">
                  {unreadNotifications}
                </span>
              )}
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((o) => !o)}
                aria-label="Account menu"
                aria-expanded={profileMenuOpen}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl max-btn bg-[#ECF0F7] dark:bg-[#232832] min-h-[38px]"
              >
                <div className="w-6 h-6 rounded-lg bg-[#2446F5] text-white flex items-center justify-center text-xs font-bold shadow-inner">
                  {(profile?.displayName || user?.displayName || user?.email || 'L')[0].toUpperCase()}
                </div>
                <span className="hidden md:inline text-xs font-semibold text-[#1A2130] dark:text-[#EEF2F7] max-w-[110px] truncate">
                  {profile?.displayName || user?.displayName || 'Owner'}
                </span>
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 max-card rounded-2xl py-2 z-50">
                  <div className="px-4 py-2.5 border-b border-[#CBD5E1]/40 dark:border-white/10">
                    <p className="text-xs font-bold text-[#1A2130] dark:text-white truncate">
                      {profile?.displayName || user?.displayName || 'LifeOS Owner'}
                    </p>
                    <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate">
                      {user?.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveModule('settings');
                      setProfileMenuOpen(false);
                    }}
                    className="w-full px-4 py-2 text-left text-xs font-medium text-[#1A2130] dark:text-[#EEF2F7] hover:bg-[#E3E9F2] dark:hover:bg-[#282E3A] flex items-center gap-2"
                  >
                    <UserIcon className="w-3.5 h-3.5" />
                    Settings &amp; Personalization
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      onOpenShortcuts();
                    }}
                    className="w-full px-4 py-2 text-left text-xs font-medium text-[#1A2130] dark:text-[#EEF2F7] hover:bg-[#E3E9F2] dark:hover:bg-[#282E3A] flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <Keyboard className="w-3.5 h-3.5" />
                      Keyboard Shortcuts
                    </span>
                    <kbd className="neu-kbd">?</kbd>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      signOut(auth);
                    }}
                    className="w-full px-4 py-2 text-left text-xs font-semibold text-[#E04628] dark:text-[#FB7185] hover:bg-[#F4E6E6] dark:hover:bg-[#312326] flex items-center gap-2"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Main Workspace Content */}
        <main
          className={`flex-1 overflow-y-auto ${
            preferences.density === 'compact' ? 'p-4 sm:p-5' : 'p-5 sm:p-8'
          }`}
        >
          <div className="max-w-7xl mx-auto">{children}</div>
        </main>
      </div>

      {/* Feedback Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-2xl max-card text-xs font-bold ${
            toast.type === 'error'
              ? 'bg-[#F4E6E6] dark:bg-[#312326] text-[#B91C1C] dark:text-[#FCA5A5]'
              : 'bg-[#ECF0F7] dark:bg-[#232832] text-[#2446F5] dark:text-[#8FA8FF]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
