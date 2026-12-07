/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { AppShell } from './components/AppShell';
import { AuthGate } from './components/AuthGate';
import { ErrorBoundary } from './components/ErrorBoundary';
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

function LifeOSRouter() {
  const { authReady, user, activeModule } = useLifeOS();
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300">
        <div className="text-center space-y-2">
          <div className="h-7 w-7 mx-auto rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
          <p className="text-sm font-medium">Loading LifeOS...</p>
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
        onOpenSearch={() => setSearchOpen(true)}
        onOpenQuickAdd={() => setQuickAddOpen(true)}
      >
        {renderModule()}
      </AppShell>
      <GlobalSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
      <QuickAddModal open={quickAddOpen} onClose={() => setQuickAddOpen(false)} />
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
