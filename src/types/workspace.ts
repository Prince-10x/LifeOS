export interface Workspace {
  id: string;
  ownerId: string;
  name: string;
  icon: string;
  description?: string;
  defaultPageId?: string;
  isDefault: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkspacePage {
  id: string;
  ownerId: string;
  workspaceId: string;
  parentId?: string | null;
  title: string;
  icon: string;
  coverUrl?: string;
  /** Serialized Tiptap ProseMirror JSON string */
  contentJson: string;
  /** Plain text extract for fast global search & word count */
  plainText?: string;
  wordCount?: number;
  order: number;
  isFavorite: boolean;
  isPrivate: boolean;
  isArchived: boolean;
  isDeleted: boolean;
  deletedAtIso?: string;
  fullWidth: boolean;
  focusModeDefault?: boolean;
  lastVisitedAtIso?: string;
  linkedDatabaseId?: string;
  tags?: string[];
  linkedPageIds?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PageVersion {
  id: string;
  ownerId: string;
  pageId: string;
  title: string;
  contentJson: string;
  wordCount: number;
  summary?: string;
  createdAt?: unknown;
  createdAtIso?: string;
}

export interface PageComment {
  id: string;
  ownerId: string;
  pageId: string;
  blockId?: string;
  content: string;
  authorName: string;
  resolved: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PageTreeNode {
  page: WorkspacePage;
  children: PageTreeNode[];
  depth: number;
}

export interface TocHeading {
  id: string;
  level: 1 | 2 | 3;
  text: string;
}

// ============================================================
// CUSTOM DATABASE ENGINE (20 PROPERTY TYPES)
// ============================================================

export type DatabasePropertyType =
  | 'title'
  | 'text'
  | 'number'
  | 'select'
  | 'multi_select'
  | 'status'
  | 'date'
  | 'date_range'
  | 'checkbox'
  | 'url'
  | 'email'
  | 'phone'
  | 'person'
  | 'files'
  | 'created_time'
  | 'last_edited_time'
  | 'formula'
  | 'relation'
  | 'rollup'
  | 'button';

export interface SelectOption {
  id: string;
  label: string;
  color: 'slate' | 'blue' | 'emerald' | 'amber' | 'coral' | 'plum' | 'teal';
}

export type NumberFormat = 'number' | 'currency_inr' | 'currency_usd' | 'percent';

export type RollupAggregation =
  | 'count'
  | 'count_values'
  | 'sum'
  | 'avg'
  | 'min'
  | 'max'
  | 'percent_complete';

export type ButtonActionType =
  | 'toggle_checkbox'
  | 'set_status'
  | 'increment_number'
  | 'open_url';

export interface DatabasePropertyConfig {
  options?: SelectOption[];
  numberFormat?: NumberFormat;
  currencySymbol?: string;
  formulaExpression?: string;
  relationDatabaseId?: string;
  rollupRelationPropertyId?: string;
  rollupTargetPropertyId?: string;
  rollupAggregation?: RollupAggregation;
  buttonLabel?: string;
  buttonAction?: ButtonActionType;
  buttonTargetPropertyId?: string;
  buttonValue?: string;
}

export interface DatabaseProperty {
  id: string;
  ownerId: string;
  databaseId: string;
  name: string;
  type: DatabasePropertyType;
  order: number;
  width: number;
  visible: boolean;
  config?: DatabasePropertyConfig;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DatabaseViewLayout =
  | 'table'
  | 'board'
  | 'calendar'
  | 'timeline'
  | 'gallery'
  | 'list'
  | 'chart';

export type FilterOperator =
  | 'contains'
  | 'equals'
  | 'not_equals'
  | 'is_empty'
  | 'is_not_empty'
  | 'gt'
  | 'lt';

export interface DatabaseFilterCondition {
  id: string;
  propertyId: string;
  operator: FilterOperator;
  value?: string;
}

export interface DatabaseSortRule {
  propertyId: string;
  direction: 'asc' | 'desc';
}

export interface DatabaseView {
  id: string;
  ownerId: string;
  databaseId: string;
  name: string;
  layout: DatabaseViewLayout;
  order: number;
  rowHeight: 'compact' | 'normal' | 'tall';
  groupByPropertyId?: string | null;
  datePropertyId?: string | null;
  hiddenPropertyIds?: string[];
  filters?: DatabaseFilterCondition[];
  sorts?: DatabaseSortRule[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DatabaseCellValue =
  | string
  | number
  | boolean
  | string[]
  | { start: string; end: string }
  | null;

export interface CustomDatabase {
  id: string;
  ownerId: string;
  workspaceId: string;
  pageId?: string;
  name: string;
  icon: string;
  description?: string;
  isInline: boolean;
  isFavorite: boolean;
  isArchived: boolean;
  isDeleted: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DatabaseRecord {
  id: string;
  ownerId: string;
  databaseId: string;
  order: number;
  values: Record<string, DatabaseCellValue>;
  notesJson?: string;
  isArchived: boolean;
  createdAtIso?: string;
  updatedAtIso?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DatabaseTemplate {
  id: string;
  ownerId: string;
  databaseId: string;
  name: string;
  icon: string;
  defaultValues: Record<string, DatabaseCellValue>;
  defaultNotesJson?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DatabaseStarterBlueprint {
  id: string;
  name: string;
  icon: string;
  description: string;
  category: string;
  properties: Omit<DatabaseProperty, 'id' | 'ownerId' | 'databaseId' | 'createdAt' | 'updatedAt'>[];
  defaultViewLayout: DatabaseViewLayout;
}

// ============================================================
// PHASE 9: FORMS & DATA COLLECTION
// ============================================================

export type FormFieldType =
  | 'short_text'
  | 'long_text'
  | 'number'
  | 'date'
  | 'select'
  | 'multi_select'
  | 'checkbox'
  | 'email'
  | 'file';

export interface FormFieldSchema {
  id: string;
  label: string;
  type: FormFieldType;
  required: boolean;
  placeholder?: string;
  options?: string[];
  targetPropertyId?: string;
}

export interface CustomForm {
  id: string;
  ownerId: string;
  title: string;
  description?: string;
  databaseId?: string | null;
  isPublished: boolean;
  successMessage: string;
  fields: FormFieldSchema[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FormSubmission {
  id: string;
  ownerId: string;
  formId: string;
  formTitle: string;
  databaseId?: string | null;
  databaseRecordId?: string | null;
  values: Record<string, unknown>;
  submittedAtIso: string;
  createdAt?: unknown;
}

// ============================================================
// PHASE 10: AUTOMATIONS & WORKFLOW ENGINE
// ============================================================

export type AutomationTriggerType =
  | 'record_created'
  | 'record_updated'
  | 'status_changed'
  | 'date_reached'
  | 'deadline_approaching'
  | 'habit_completed'
  | 'milestone_completed'
  | 'scheduled_daily';

export type AutomationConditionOp =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'gt'
  | 'lt'
  | 'is_empty'
  | 'is_not_empty';

export interface AutomationCondition {
  field: string;
  operator: AutomationConditionOp;
  value?: string;
}

export type AutomationActionType =
  | 'create_task'
  | 'update_record'
  | 'change_status'
  | 'create_notification'
  | 'create_calendar_event'
  | 'run_ai_analysis';

export interface AutomationRule {
  id: string;
  ownerId: string;
  name: string;
  description?: string;
  enabled: boolean;
  triggerType: AutomationTriggerType;
  targetScope: 'tasks' | 'habits' | 'goals' | 'projects' | 'database';
  targetDatabaseId?: string | null;
  conditions: AutomationCondition[];
  actionType: AutomationActionType;
  actionConfig: Record<string, unknown>;
  lastRunIso?: string;
  runCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AutomationExecutionLog {
  id: string;
  ownerId: string;
  automationId: string;
  automationName: string;
  triggerType: string;
  actionType: string;
  status: 'success' | 'skipped' | 'error';
  message: string;
  sourceEventId?: string;
  executedAtIso: string;
  createdAt?: unknown;
}

