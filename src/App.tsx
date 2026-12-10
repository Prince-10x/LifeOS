/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { AppShell } from './components/AppShell';
import { AuthGate } from './components/AuthGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { GlobalSearchModal, QuickAddModal } from './components/QuickModals';
import { LifeOSProvider, useLifeOS } from './context/LifeOSContext';
import { AiAssistantView } from './modules/AiAssistantView';
import { AnalyticsView } from './modules/AnalyticsView';
import { CalendarView } from './modules/CalendarView';
import { DailyBriefingView } from './modules/DailyBriefingView';
import { DashboardView } from './modules/DashboardView';
import { FinanceView } from './modules/FinanceView';
import { FitnessView } from './modules/FitnessView';
import { FocusView } from './modules/FocusView';
import { GoalDiscoveryView } from './modules/GoalDiscoveryView';
import { GoalsView } from './modules/GoalsView';
import { HabitDiscoveryView } from './modules/HabitDiscoveryView';
import { HabitsView } from './modules/HabitsView';
import { JournalView } from './modules/JournalView';
import { LearningView } from './modules/LearningView';
import { MyDayView } from './modules/MyDayView';
import { NotesView } from './modules/NotesView';
import { NotificationsView } from './modules/NotificationsView';
import { ProjectsView } from './modules/ProjectsView';
import { RoutinesView } from './modules/RoutinesView';
import { SettingsView } from './modules/SettingsView';
import { TasksView } from './modules/TasksView';
import { WorkspaceView } from './modules/WorkspaceView';
import { DatabasesView } from './modules/DatabasesView';
import { KnowledgeView } from './modules/KnowledgeView';
import { FormsView } from './modules/FormsView';
import { AutomationsView } from './modules/AutomationsView';
import { isEditableEventTarget, resolveGoToModule } from './utils/keyboardLogic';

function LifeOSRouter() {
  const { authReady, user, activeModule, setActiveModule } = useLifeOS();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const gChordTimerRef = useRef<number | null>(null);
  const gChordPendingRef = useRef(false);

  useEffect(() => {
    const clearChord = () => {
      gChordPendingRef.current = false;
      if (gChordTimerRef.current !== null) {
        window.clearTimeout(gChordTimerRef.current);
        gChordTimerRef.current = null;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShortcutsOpen(false);
        setQuickAddOpen(false);
        setSearchOpen((v) => !v);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        setSidebarCollapsed((v) => !v);
        return;
      }

      if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setSearchOpen(false);
        setShortcutsOpen(false);
        setQuickAddOpen((v) => !v);
        return;
      }

      if (e.key === 'Escape') {
        if (searchOpen || quickAddOpen || shortcutsOpen) {
          setSearchOpen(false);
          setQuickAddOpen(false);
          setShortcutsOpen(false);
        }
        clearChord();
        return;
      }

      // Skip bare/chord keyboard shortcuts inside editable fields or open modals
      if (searchOpen || quickAddOpen || shortcutsOpen) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isEditableEventTarget(e.target as HTMLElement | null)) return;

      const key = e.key;
      if (gChordPendingRef.current) {
        const mod = resolveGoToModule(key);
        clearChord();
        if (mod) {
          e.preventDefault();
          setActiveModule(mod);
        }
        return;
      }

      if (key.toLowerCase() === 'g') {
        gChordPendingRef.current = true;
        if (gChordTimerRef.current !== null) window.clearTimeout(gChordTimerRef.current);
        gChordTimerRef.current = window.setTimeout(() => {
          gChordPendingRef.current = false;
        }, 1000);
        return;
      }

      if (key === '?') {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }

      if (key === '/') {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }

      if (key.toLowerCase() === 'c') {
        e.preventDefault();
        setQuickAddOpen(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      clearChord();
    };
  }, [searchOpen, quickAddOpen, shortcutsOpen, setActiveModule]);

  if (!authReady) {
    return (
      <div className="min-h-screen max-canvas flex items-center justify-center text-[#475569] dark:text-[#CBD5E1]">
        <div className="text-center space-y-3 p-6 rounded-3xl max-card">
          <div className="h-7 w-7 mx-auto rounded-full border-2 border-[#2446F5] border-t-transparent animate-spin" />
          <p className="text-sm font-semibold">Loading LifeOS...</p>
        </div>
      </div>
    );
  }

  if (!user || !user.emailVerified) {
    return <AuthGate user={user} />;
  }

  const renderModule = () => {
    switch (activeModule) {
      case 'dashboard':
        return <DashboardView />;
      case 'workspace':
        return <WorkspaceView />;
      case 'databases':
        return <DatabasesView />;
      case 'knowledge':
        return <KnowledgeView />;
      case 'forms':
        return <FormsView />;
      case 'automations':
        return <AutomationsView />;
      case 'my-day':
        return <MyDayView />;
      case 'habits':
        return <HabitsView />;
      case 'discover-habits':
        return <HabitDiscoveryView />;
      case 'goals':
        return <GoalsView />;
      case 'discover-goals':
        return <GoalDiscoveryView />;
      case 'tasks':
        return <TasksView />;
      case 'projects':
        return <ProjectsView />;
      case 'calendar':
        return <CalendarView />;
      case 'routines':
        return <RoutinesView />;
      case 'focus':
        return <FocusView />;
      case 'fitness':
        return <FitnessView />;
      case 'learning':
        return <LearningView />;
      case 'finance':
        return <FinanceView />;
      case 'notes':
        return <NotesView />;
      case 'journal':
        return <JournalView />;
      case 'ai-assistant':
        return <AiAssistantView />;
      case 'daily-briefing':
        return <DailyBriefingView />;
      case 'analytics':
        return <AnalyticsView />;
      case 'notifications':
        return <NotificationsView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <>
      <AppShell
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenQuickAdd={() => setQuickAddOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      >
        {renderModule()}
      </AppShell>
      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onOpenQuickAdd={() => setQuickAddOpen(true)}
        onToggleSidebar={() => setSidebarCollapsed((c) => !c)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />
      <QuickAddModal open={quickAddOpen} onClose={() => setQuickAddOpen(false)} />
      <KeyboardShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LifeOSProvider>
        <LifeOSRouter />
      </LifeOSProvider>
    </ErrorBoundary>
  );
}
