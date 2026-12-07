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
  Layers,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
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
  onOpenSearch: () => void;
  onOpenQuickAdd: () => void;
}

export function AppShell({ children, onOpenSearch, onOpenQuickAdd }: AppShellProps) {
  const {
    user,
    profile,
    preferences,
    activeModule,
    setActiveModule,
    notifications,
    tasks,
    timer,
    toast,
  } = useLifeOS();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const enabledSet = useMemo(() => {
    const raw = preferences.enabledModules || NAV_ITEMS.map((n) => n.id);
    const set = new Set<ModuleId>(raw);
    set.add('dashboard');
    set.add('settings');
    // Auto-surface LifeOS 2.0 core modules for pre-upgrade preference docs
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
              <p className="px-2.5 mb-1.5 text-[11px] font-bold text-[#5E574E] dark:text-[#A9A094]">
                {group}
              </p>
            )}
            <ul className="space-y-1">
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
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-sm transition-all min-h-[40px] ${
                        active
                          ? 'bg-[#F4A900] text-[#181615] font-bold border-2 border-[#181615] shadow-[2px_2px_0px_0px_#181615]'
                          : 'text-[#3D3934] dark:text-[#D7CFC3] hover:bg-[#FAF5EA] dark:hover:bg-[#26221E] hover:text-[#181615] dark:hover:text-white border-2 border-transparent'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-[#181615]' : 'text-[#5E574E] dark:text-[#A9A094]'
                        }`}
                      />
                      {(!collapsed || isMobile) && (
                        <span className="truncate flex-1 text-left">{item.label}</span>
                      )}
                      {(!collapsed || isMobile) && item.id === 'notifications' && unreadNotifications > 0 && (
                        <span className="text-xs font-mono font-bold tabular-nums text-[#EA4C2B] dark:text-[#FB7185]">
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
    <div className="min-h-screen max-canvas text-[#181615] dark:text-[#F7F2E8] flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-r-2 border-[#181615] dark:border-[#49423A] bg-[#FFFDF8] dark:bg-[#191614] transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[254px]'
        }`}
      >
        <div className="h-14 px-3.5 border-b-2 border-[#181615] dark:border-[#49423A] flex items-center justify-between bg-[#FFF4D6] dark:bg-[#221D15]">
          {!collapsed && (
            <button
              type="button"
              onClick={() => setActiveModule('dashboard')}
              className="flex items-center gap-2 font-display font-extrabold text-base tracking-tight text-[#181615] dark:text-white whitespace-nowrap"
            >
              <span className="inline-block w-3.5 h-3.5 rounded-sm bg-[#EA4C2B] border-2 border-[#181615]" aria-hidden="true" />
              LifeOS
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-[#181615] dark:text-[#F7F2E8] hover:bg-white/60 dark:hover:bg-[#2E2924] transition-colors ml-auto"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {renderSidebarLinks(false)}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#181615]/50"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#FFFDF8] dark:bg-[#191614] border-r-2 border-[#181615] dark:border-[#49423A] flex flex-col z-10 h-full">
            <div className="h-14 px-4 border-b-2 border-[#181615] dark:border-[#49423A] bg-[#FFF4D6] dark:bg-[#221D15] flex items-center justify-between">
              <span className="font-display font-extrabold text-base text-[#181615] dark:text-white">
                LifeOS
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 rounded-lg text-[#181615] dark:text-[#F7F2E8] hover:bg-white/60 dark:hover:bg-[#2E2924]"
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
        {/* Top Bar */}
        <header className="h-14 shrink-0 border-b-2 border-[#181615] dark:border-[#49423A] bg-[#FFFDF8] dark:bg-[#191614] px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#181615] dark:text-[#F7F2E8] hover:bg-[#FAF5EA] dark:hover:bg-[#26221E] min-h-[40px] min-w-[40px] flex items-center justify-center"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h2 className="font-display font-extrabold text-base sm:text-lg text-[#181615] dark:text-white truncate">
                {activeNav.label}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {timer.running && (
              <button
                type="button"
                onClick={() => setActiveModule('focus')}
                className="px-2.5 py-1.5 text-xs font-mono tabular-nums font-semibold border-2 border-[#181615] dark:border-[#49423A] rounded-xl bg-[#E7F8F0] dark:bg-[#12261D] text-[#181615] dark:text-white whitespace-nowrap"
              >
                {timer.isBreak ? 'Break ' : 'Focus '}
                {formatTimer(timer.remainingSeconds)}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Global Search"
              className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-[#3D3934] dark:text-[#D7CFC3] bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] rounded-xl hover:bg-[#FFF4D6] dark:hover:bg-[#272011] transition-colors min-h-[36px] whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Search LifeOS</span>
            </button>

            <button
              type="button"
              onClick={onOpenQuickAdd}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white rounded-xl max-btn min-h-[36px] whitespace-nowrap shrink-0"
              style={{ backgroundColor: 'var(--lifeos-accent)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Quick Add</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveModule('notifications')}
              aria-label={`Notifications (${unreadNotifications} unread)`}
              className="relative p-2 rounded-xl text-[#181615] dark:text-[#F7F2E8] hover:bg-[#FAF5EA] dark:hover:bg-[#26221E] transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-0.5 -right-0.5 text-[10px] font-mono tabular-nums font-bold px-1 rounded bg-[#EA4C2B] text-white border border-[#181615]">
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
                className="flex items-center gap-2 px-2 py-1 rounded-xl hover:bg-[#FAF5EA] dark:hover:bg-[#26221E] transition-colors min-h-[36px]"
              >
                <div className="w-7 h-7 rounded-lg bg-[#7C2AE8] text-white border-2 border-[#181615] flex items-center justify-center text-xs font-bold">
                  {(profile?.displayName || user?.displayName || user?.email || 'L')[0].toUpperCase()}
                </div>
                <span className="hidden md:inline text-xs font-semibold text-[#181615] dark:text-[#F7F2E8] max-w-[120px] truncate">
                  {profile?.displayName || user?.displayName || 'Owner'}
                </span>
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-[#FFFDF8] dark:bg-[#1C1917] max-card rounded-xl py-1.5 z-50">
                  <div className="px-3 py-2 border-b-2 border-[#181615]/15 dark:border-[#49423A]">
                    <p className="text-xs font-bold text-[#181615] dark:text-white truncate">
                      {profile?.displayName || user?.displayName || 'LifeOS Owner'}
                    </p>
                    <p className="text-[11px] text-[#5E574E] dark:text-[#A9A094] truncate">
                      {user?.email}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveModule('settings');
                      setProfileMenuOpen(false);
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-medium text-[#181615] dark:text-[#F7F2E8] hover:bg-[#FAF5EA] dark:hover:bg-[#26221E] flex items-center gap-2"
                  >
                    <UserIcon className="w-3.5 h-3.5" />
                    Settings & Personalization
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      signOut(auth);
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-semibold text-[#D93818] dark:text-[#FB7185] hover:bg-[#FFEBE5] dark:hover:bg-[#2B1713] flex items-center gap-2"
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
          className={`fixed bottom-4 right-4 z-50 px-4 py-2.5 rounded-xl max-card text-xs font-semibold ${
            toast.type === 'error'
              ? 'bg-[#FFEBE5] dark:bg-[#2B1713] text-[#B91C1C] dark:text-[#FCA5A5]'
              : 'bg-[#F4A900] text-[#181615]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
