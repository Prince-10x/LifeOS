export * from './workspace';

export type ModuleId =
  | 'dashboard'
  | 'workspace'
  | 'databases'
  | 'knowledge'
  | 'forms'
  | 'automations'
  | 'my-day'
  | 'habits'
  | 'discover-habits'
  | 'goals'
  | 'discover-goals'
  | 'tasks'
  | 'projects'
  | 'calendar'
  | 'routines'
  | 'focus'
  | 'fitness'
  | 'learning'
  | 'finance'
  | 'notes'
  | 'journal'
  | 'ai-assistant'
  | 'daily-briefing'
  | 'analytics'
  | 'notifications'
  | 'settings';

export type DifficultyLevel = 'Beginner' | 'Intermediate' | 'Advanced';
export type HabitFrequency = 'daily' | 'weekdays' | 'weekly' | 'custom';
export type HabitTrackingType = 'boolean' | 'numerical' | 'duration' | 'quantity';
export type PriorityLevel = 'Low' | 'Medium' | 'High' | 'Urgent';
export type TaskStatus = 'Not Started' | 'In Progress' | 'Completed' | 'Cancelled';
export type TaskRecurrence = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  bio?: string;
  timezone?: string;
}

export interface UserPreferences {
  ownerId: string;
  theme: 'light' | 'dark' | 'system';
  accentColor: string;
  density: 'comfortable' | 'compact';
  fontSize: 'small' | 'medium' | 'large';
  cardStyle: 'bordered' | 'elevated' | 'flat';
  enabledModules: ModuleId[];
  customCategories: string[];
  customTags: string[];
  assistantName: string;
  assistantPersonality: string;
  aiModel: string;
  aiConfirmActions: boolean;
  newsTopics: string[];
  defaultView: ModuleId;
}

export type WidgetSize = 'small' | 'medium' | 'large';

export interface DashboardWidgetConfig {
  id: string;
  type:
    | 'daily-overview'
    | 'top-priorities'
    | 'habit-overview'
    | 'goals-projects'
    | 'focus-productivity'
    | 'finance-summary'
    | 'today-schedule'
    | 'recent-notes'
    | 'ai-briefing';
  title: string;
  visible: boolean;
  size: WidgetSize;
  order: number;
}

export interface DashboardLayout {
  id: string;
  ownerId: string;
  name: string;
  isDefault: boolean;
  widgets: DashboardWidgetConfig[];
}

export interface HabitTemplate {
  id: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  color: string;
  difficulty: DifficultyLevel;
  recommendedFrequency: HabitFrequency;
  recommendedWeekdays?: number[];
  suggestedDuration: number;
  targetValue: number;
  measurementUnit: string;
  trackingType: HabitTrackingType;
  estimatedTimeRequired: string;
  benefits: string[];
  beginnerInstructions: string;
  suggestedProgression: string;
  recommendedReminders: string;
  collections: string[];
  relatedGoalCategory: string;
}

export interface Habit {
  id: string;
  ownerId: string;
  templateId?: string;
  name: string;
  description?: string;
  category: string;
  color?: string;
  difficulty?: DifficultyLevel;
  frequency: HabitFrequency;
  weekdays?: number[];
  targetValue: number;
  durationMinutes?: number;
  measurementUnit?: string;
  trackingType: HabitTrackingType;
  reminderTime?: string;
  startDate?: string;
  status: 'active' | 'paused' | 'archived';
  linkedGoalId?: string;
  notes?: string;
}

export interface HabitLog {
  id: string;
  ownerId: string;
  habitId: string;
  dateKey: string;
  value: number;
  completed: boolean;
  note?: string;
}

export interface GoalMilestone {
  id: string;
  title: string;
  completed: boolean;
  dueDate?: string;
}

export interface GoalTemplate {
  id: string;
  title: string;
  description: string;
  category: string;
  duration: string;
  timeframe: 'short' | 'medium' | 'long';
  difficulty: DifficultyLevel;
  measurableOutcome: string;
  suggestedMilestones: string[];
  recommendedHabitNames: string[];
  recommendedTasks: string[];
  completionCriteria: string;
}

export interface Goal {
  id: string;
  ownerId: string;
  templateId?: string;
  title: string;
  description?: string;
  category: string;
  timeframe: 'short' | 'medium' | 'long';
  difficulty?: DifficultyLevel;
  startDate?: string;
  targetDate?: string;
  measurableOutcome?: string;
  progress: number;
  status: 'active' | 'paused' | 'completed' | 'archived';
  milestones?: GoalMilestone[];
  linkedHabitIds?: string[];
  notes?: string;
}

export interface TaskSubtask {
  id: string;
  title: string;
  completed: boolean;
}

export interface Task {
  id: string;
  ownerId: string;
  title: string;
  description?: string;
  priority: PriorityLevel;
  status: TaskStatus;
  startDate?: string;
  dueDate?: string;
  dueTime?: string;
  category?: string;
  tags?: string[];
  subtasks?: TaskSubtask[];
  dependsOnIds?: string[];
  recurrence: TaskRecurrence;
  reminderTime?: string;
  estimatedMinutes?: number;
  actualMinutes?: number;
  linkedGoalId?: string;
  linkedProjectId?: string;
  isMyDay?: boolean;
  isTopPriority?: boolean;
  archived: boolean;
  notes?: string;
}

export interface Project {
  id: string;
  ownerId: string;
  name: string;
  description?: string;
  startDate?: string;
  deadline?: string;
  priority: PriorityLevel;
  status: 'Planning' | 'Active' | 'On Hold' | 'Completed' | 'Archived';
  milestones?: GoalMilestone[];
  linkedGoalId?: string;
  workspacePageId?: string;
  estimatedHours?: number;
  actualHours?: number;
  tags?: string[];
  notes?: string;
  archived: boolean;
}

export interface CalendarEvent {
  id: string;
  ownerId: string;
  title: string;
  eventType: 'event' | 'deadline' | 'reminder' | 'study' | 'workout' | 'appointment' | 'timeblock' | 'routine';
  date: string;
  startTime?: string;
  endTime?: string;
  allDay: boolean;
  recurrence: 'none' | 'daily' | 'weekly' | 'monthly';
  description?: string;
  color?: string;
}

export interface RoutineStep {
  id: string;
  title: string;
  durationMinutes: number;
  linkedHabitId?: string;
}

export interface Routine {
  id: string;
  ownerId: string;
  name: string;
  routineType: 'morning' | 'study' | 'work' | 'workout' | 'evening' | 'sleep' | 'custom';
  scheduleDays?: number[];
  reminderTime?: string;
  steps: RoutineStep[];
  lastCompletedDate?: string;
  totalCompletions: number;
}

export interface RoutineLog {
  id: string;
  ownerId: string;
  routineId: string;
  routineName?: string;
  dateKey: string;
  durationMinutes: number;
  completedSteps: number;
}

export interface FocusSession {
  id: string;
  ownerId: string;
  mode: 'pomodoro' | 'custom';
  plannedMinutes: number;
  actualMinutes: number;
  startTimeIso?: string;
  endTimeIso?: string;
  dateKey: string;
  completed: boolean;
  distractions: number;
  linkedType: 'general' | 'task' | 'goal' | 'project' | 'study';
  linkedId?: string;
  linkedTitle?: string;
  notes?: string;
}

export interface FitnessWorkout {
  id: string;
  ownerId: string;
  activityType: 'running' | 'walking' | 'strength' | 'cycling' | 'swimming' | 'mobility' | 'other';
  title: string;
  date: string;
  durationMinutes: number;
  distanceKm?: number;
  reps?: number;
  sets?: number;
  weightKg?: number;
  notes?: string;
}

export interface LearningTopic {
  id: string;
  title: string;
  completed: boolean;
  revisedCount: number;
}

export interface LearningSubject {
  id: string;
  ownerId: string;
  title: string;
  category: string;
  source?: string;
  targetHours: number;
  loggedMinutes: number;
  status: 'active' | 'completed' | 'paused';
  examDate?: string;
  topics?: LearningTopic[];
  notes?: string;
  linkedGoalId?: string;
}

export interface LearningSession {
  id: string;
  ownerId: string;
  subjectId: string;
  subjectTitle: string;
  topic?: string;
  date: string;
  durationMinutes: number;
  sessionType: 'study' | 'revision' | 'practice' | 'assignment' | 'exam_prep';
  notes?: string;
}

export interface Transaction {
  id: string;
  ownerId: string;
  type: 'income' | 'expense';
  amount: number;
  currency: string;
  category: string;
  description: string;
  date: string;
  recurring: boolean;
  recurrenceInterval?: 'none' | 'weekly' | 'monthly' | 'yearly';
  notes?: string;
}

export interface Budget {
  id: string;
  ownerId: string;
  category: string;
  monthlyLimit: number;
  monthKey: string;
  currency: string;
  alertThresholdPct: number;
}

export interface Note {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  folder: string;
  tags?: string[];
  pinned: boolean;
  archived: boolean;
}

export interface JournalEntry {
  id: string;
  ownerId: string;
  dateKey: string;
  title?: string;
  highlight: string;
  challenge?: string;
  lesson?: string;
  promptUsed?: string;
  mood: 'great' | 'good' | 'neutral' | 'low' | 'stressed';
  freeform?: string;
}

export interface AppNotification {
  id: string;
  ownerId: string;
  title: string;
  message: string;
  category: string;
  read: boolean;
  actionView?: ModuleId;
  createdAt?: unknown;
}

export interface DailyBriefingData {
  id: string;
  ownerId: string;
  dateKey: string;
  summary: string;
  attentionItems: string[];
  topPriorities: string[];
  schedulingConflicts: string[];
  habitInsight: string;
  goalInsight: string;
  improvements: string[];
}

export interface AiProposedAction {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status?: 'pending' | 'executed' | 'rejected' | 'failed';
  error?: string;
}

export interface AiConversation {
  id: string;
  ownerId: string;
  title: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AiMessage {
  id: string;
  ownerId: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  proposedActions?: AiProposedAction[];
  createdAt?: unknown;
}

export interface AiActionLog {
  id: string;
  ownerId: string;
  actionType: string;
  summary: string;
  status: 'executed' | 'rejected' | 'failed';
  createdAt?: unknown;
}
