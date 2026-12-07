import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookmarkPlus,
  Calendar as CalendarIcon,
  ChevronDown,
  Columns,
  Copy,
  Eye,
  EyeOff,
  GanttChart,
  Kanban,
  LayoutGrid,
  List as ListIcon,
  Pencil,
  Plus,
  Search,
  Settings2,
  Table as TableIcon,
  Trash2,
  X,
} from 'lucide-react';
import { useLifeOS } from '../../context/LifeOSContext';
import {
  createDatabaseRecord,
  deleteRecord,
  duplicateDatabaseRecord,
  fetchLinkedDatabaseRecords,
  subscribeDatabaseProperties,
  subscribeDatabaseRecords,
  subscribeDatabaseTemplates,
  subscribeDatabaseViews,
  updateDatabaseRecordCell,
  updateRecord,
} from '../../services/workspaceService';
import { createRecord, makeId } from '../../services/lifeosService';
import type {
  CustomDatabase,
  DatabaseCellValue,
  DatabaseProperty,
  DatabasePropertyType,
  DatabaseRecord,
  DatabaseTemplate,
  DatabaseView,
  DatabaseViewLayout,
} from '../../types/workspace';
import {
  applyDatabaseFilters,
  applyDatabaseSorts,
  formatCellDisplay,
  groupDatabaseRecords,
} from '../../utils/workspaceLogic';
import { getMaxCardSurface } from '../../utils/themeStyles';
import { WorkspaceIcon } from '../workspace/workspaceAppearance';
import { DatabaseCell, LinkedDbCacheEntry } from './DatabaseCell';
import { PropertyEditorModal } from './PropertyEditorModal';
import { FilterSortBar } from './FilterSortBar';
import {
  CalendarDatabaseView,
  ChartDatabaseView,
  GalleryDatabaseView,
  TimelineDatabaseView,
} from './DatabaseViewsRenderer';

const VIEW_LAYOUTS: {
  layout: DatabaseViewLayout;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { layout: 'table', label: 'Table', icon: TableIcon },
  { layout: 'board', label: 'Board', icon: Kanban },
  { layout: 'calendar', label: 'Calendar', icon: CalendarIcon },
  { layout: 'timeline', label: 'Timeline', icon: GanttChart },
  { layout: 'gallery', label: 'Gallery', icon: LayoutGrid },
  { layout: 'list', label: 'List', icon: ListIcon },
  { layout: 'chart', label: 'Chart', icon: BarChart3 },
];

function getViewLayoutIcon(layout: DatabaseViewLayout) {
  return VIEW_LAYOUTS.find((v) => v.layout === layout)?.icon ?? TableIcon;
}

interface DatabaseCanvasProps {
  database: CustomDatabase;
  allDatabases: CustomDatabase[];
  compact?: boolean;
}

export function DatabaseCanvas({ database, allDatabases, compact = false }: DatabaseCanvasProps) {
  const { user, preferences, notify } = useLifeOS();
  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const [properties, setProperties] = useState<DatabaseProperty[]>([]);
  const [views, setViews] = useState<DatabaseView[]>([]);
  const [records, setRecords] = useState<DatabaseRecord[]>([]);
  const [templates, setTemplates] = useState<DatabaseTemplate[]>([]);
  const [activeViewId, setActiveViewId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [peekRecordId, setPeekRecordId] = useState<string | null>(null);
  const [editingProperty, setEditingProperty] = useState<DatabaseProperty | null>(null);
  const [propertyModalOpen, setPropertyModalOpen] = useState(false);
  const [columnsMenuOpen, setColumnsMenuOpen] = useState(false);
  const [addViewMenuOpen, setAddViewMenuOpen] = useState(false);
  const [renamingViewId, setRenamingViewId] = useState<string | null>(null);
  const [renameViewText, setRenameViewText] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [savingTemplateOpen, setSavingTemplateOpen] = useState(false);
  const [templateNameInput, setTemplateNameInput] = useState('');
  const [linkedDataByDbId, setLinkedDataByDbId] = useState<Record<string, LinkedDbCacheEntry>>({});

  useEffect(() => {
    if (!user || !database.id) return;
    const u1 = subscribeDatabaseProperties(user.uid, database.id, setProperties);
    const u2 = subscribeDatabaseViews(user.uid, database.id, setViews);
    const u3 = subscribeDatabaseRecords(user.uid, database.id, setRecords);
    const u4 = subscribeDatabaseTemplates(user.uid, database.id, setTemplates);
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [user, database.id]);

  // Load linked database caches for relation & rollup columns
  useEffect(() => {
    if (!user) return;
    const relationDbIds = Array.from(
      new Set(
        properties
          .filter((p) => p.type === 'relation' && p.config?.relationDatabaseId)
          .map((p) => p.config!.relationDatabaseId!)
      )
    );
    if (relationDbIds.length === 0) return;

    let cancelled = false;
    Promise.all(
      relationDbIds.map(async (targetId) => {
        const data = await fetchLinkedDatabaseRecords(user.uid, targetId);
        return [targetId, data] as const;
      })
    ).then((entries) => {
      if (cancelled) return;
      setLinkedDataByDbId((prev) => {
        const next = { ...prev };
        for (const [id, data] of entries) next[id] = data;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [user, properties]);

  const sortedProperties = useMemo(
    () => [...properties].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [properties]
  );

  const sortedViews = useMemo(
    () => [...views].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [views]
  );

  const activeView = useMemo(() => {
    if (activeViewId) {
      const found = sortedViews.find((v) => v.id === activeViewId);
      if (found) return found;
    }
    return sortedViews[0] ?? null;
  }, [sortedViews, activeViewId]);

  const visibleProperties = useMemo(() => {
    const hiddenSet = new Set(activeView?.hiddenPropertyIds ?? []);
    return sortedProperties.filter((p) => p.visible && !hiddenSet.has(p.id));
  }, [sortedProperties, activeView]);

  const titleProperty = useMemo(
    () => sortedProperties.find((p) => p.type === 'title') ?? sortedProperties[0],
    [sortedProperties]
  );

  const filteredRecords = useMemo(() => {
    const archivedSlice = records.filter((r) => (showArchived ? r.isArchived : !r.isArchived));
    const afterFilter = applyDatabaseFilters(
      archivedSlice,
      sortedProperties,
      activeView?.filters ?? [],
      searchQuery
    );
    return applyDatabaseSorts(afterFilter, sortedProperties, activeView?.sorts ?? []);
  }, [records, showArchived, sortedProperties, activeView?.filters, activeView?.sorts, searchQuery]);

  const peekRecord = useMemo(
    () => records.find((r) => r.id === peekRecordId) ?? null,
    [records, peekRecordId]
  );

  useEffect(() => {
    setSavingTemplateOpen(false);
    setTemplateNameInput('');
  }, [peekRecordId]);

  if (!user) return null;

  const handleAddRecord = async (presetValues?: Record<string, DatabaseCellValue>, notesJson?: string) => {
    const initialValues: Record<string, DatabaseCellValue> = { ...(presetValues || {}) };
    if (titleProperty && !initialValues[titleProperty.id]) {
      initialValues[titleProperty.id] = 'Untitled Item';
    }
    const id = await createDatabaseRecord(user.uid, database.id, initialValues, records.length, notesJson);
    setPeekRecordId(id);
  };

  const handleQuickCreateForDate = async (dateIso: string) => {
    const dateProp =
      sortedProperties.find((p) => p.id === activeView?.datePropertyId) ??
      sortedProperties.find((p) => p.type === 'date' || p.type === 'date_range');
    const initialValues: Record<string, DatabaseCellValue> = {};
    if (titleProperty) initialValues[titleProperty.id] = 'Scheduled Item';
    if (dateProp) {
      initialValues[dateProp.id] =
        dateProp.type === 'date_range' ? { start: dateIso, end: dateIso } : dateIso;
    }
    await handleAddRecord(initialValues);
  };

  const handleAddView = async (layout: DatabaseViewLayout) => {
    const meta = VIEW_LAYOUTS.find((v) => v.layout === layout);
    const groupProp = sortedProperties.find((p) => p.type === 'status' || p.type === 'select');
    const dateProp = sortedProperties.find((p) => p.type === 'date' || p.type === 'date_range');
    const id = makeId('dbv');
    await createRecord(user.uid, 'database_views', id, {
      databaseId: database.id,
      name: `${meta?.label || 'Custom'} View`,
      layout,
      order: sortedViews.length,
      rowHeight: 'normal',
      groupByPropertyId: groupProp?.id ?? null,
      datePropertyId: dateProp?.id ?? null,
      hiddenPropertyIds: [],
      filters: [],
      sorts: [],
    });
    setActiveViewId(id);
    setAddViewMenuOpen(false);
    notify(`Created ${meta?.label || layout} view.`);
  };

  const handleUpdateActiveView = async (updates: Partial<DatabaseView>) => {
    if (!activeView) return;
    const allowed: Record<string, unknown> = {};
    const validKeys = [
      'name',
      'layout',
      'order',
      'rowHeight',
      'groupByPropertyId',
      'datePropertyId',
      'hiddenPropertyIds',
      'filters',
      'sorts',
    ] as const;
    for (const k of validKeys) {
      if (k in updates && updates[k] !== undefined) {
        allowed[k] = updates[k];
      }
    }
    await updateRecord(user.uid, 'database_views', activeView.id, allowed);
  };

  const handleDeleteView = async (viewId: string) => {
    if (sortedViews.length <= 1) return;
    await deleteRecord(user.uid, 'database_views', viewId);
    if (activeViewId === viewId) {
      const remaining = sortedViews.find((v) => v.id !== viewId);
      setActiveViewId(remaining?.id ?? null);
    }
    notify('Deleted view.');
  };

  const handleSaveRenameView = async (viewId: string) => {
    const nextName = renameViewText.trim().slice(0, 120);
    if (nextName) {
      await updateRecord(user.uid, 'database_views', viewId, { name: nextName });
    }
    setRenamingViewId(null);
    setRenameViewText('');
  };

  const handleCreateRecordFromTemplate = async (tpl: DatabaseTemplate) => {
    const values = { ...(tpl.defaultValues || {}) };
    if (titleProperty && !values[titleProperty.id]) {
      values[titleProperty.id] = tpl.name;
    }
    await handleAddRecord(values, tpl.defaultNotesJson);
    notify(`Created record from template "${tpl.name}".`);
  };

  const handleDeleteTemplate = async (tplId: string) => {
    await deleteRecord(user.uid, 'database_templates', tplId);
    notify('Deleted template.');
  };

  const handleSaveRecordAsTemplate = async () => {
    if (!peekRecord) return;
    const fallbackTitle =
      (titleProperty && String(peekRecord.values[titleProperty.id] || '').trim()) || 'Record';
    const name = (templateNameInput.trim() || `${fallbackTitle} Template`).slice(0, 120);
    await createRecord(user.uid, 'database_templates', makeId('tpl'), {
      databaseId: database.id,
      name,
      icon: (database.icon || 'file').slice(0, 40),
      defaultValues: peekRecord.values || {},
      defaultNotesJson: peekRecord.notesJson || '',
    });
    setSavingTemplateOpen(false);
    setTemplateNameInput('');
    notify(`Saved template "${name}".`);
  };

  const handleSaveProperty = async (payload: {
    name: string;
    type: DatabasePropertyType;
    width: number;
    visible: boolean;
    config: DatabaseProperty['config'];
  }) => {
    if (editingProperty) {
      await updateRecord(user.uid, 'database_properties', editingProperty.id, payload);
      notify(`Updated property "${payload.name}".`);
    } else {
      await createRecord(user.uid, 'database_properties', makeId('prop'), {
        databaseId: database.id,
        order: sortedProperties.length,
        ...payload,
      });
      notify(`Added property "${payload.name}".`);
    }
  };

  const handleMoveProperty = async (prop: DatabaseProperty, dir: -1 | 1) => {
    const idx = sortedProperties.findIndex((p) => p.id === prop.id);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= sortedProperties.length) return;
    const other = sortedProperties[swapIdx];
    await Promise.all([
      updateRecord(user.uid, 'database_properties', prop.id, { order: swapIdx }),
      updateRecord(user.uid, 'database_properties', other.id, { order: idx }),
    ]);
  };

  const handleBulkAction = async (mode: 'duplicate' | 'archive' | 'delete') => {
    const targetRecords = records.filter((r) => selectedIds.has(r.id));
    if (targetRecords.length === 0) return;

    if (mode === 'duplicate') {
      for (let i = 0; i < targetRecords.length; i++) {
        await duplicateDatabaseRecord(
          user.uid,
          targetRecords[i],
          titleProperty?.id,
          records.length + i
        );
      }
      notify(`Duplicated ${targetRecords.length} record(s).`);
    } else if (mode === 'archive') {
      await Promise.all(
        targetRecords.map((r) =>
          updateRecord(user.uid, 'database_records', r.id, { isArchived: !r.isArchived })
        )
      );
      notify(`Updated archive status for ${targetRecords.length} record(s).`);
    } else if (mode === 'delete') {
      await Promise.all(targetRecords.map((r) => deleteRecord(user.uid, 'database_records', r.id)));
      notify(`Deleted ${targetRecords.length} record(s).`);
    }
    setSelectedIds(new Set());
  };

  const rowPadding =
    activeView?.rowHeight === 'compact'
      ? 'py-1.5'
      : activeView?.rowHeight === 'tall'
        ? 'py-3.5'
        : 'py-2.5';

  const activeLayout = activeView?.layout ?? 'table';
  const groupProperty =
    sortedProperties.find((p) => p.id === activeView?.groupByPropertyId) ??
    sortedProperties.find((p) => p.type === 'status' || p.type === 'select');

  const boardBuckets =
    activeLayout === 'board' && groupProperty
      ? groupDatabaseRecords(filteredRecords, sortedProperties, groupProperty.id)
      : [];

  const tableGroupedBuckets =
    activeLayout === 'table'
      ? groupDatabaseRecords(filteredRecords, sortedProperties, activeView?.groupByPropertyId)
      : [];

  const listGroupedBuckets =
    activeLayout === 'list'
      ? groupDatabaseRecords(filteredRecords, sortedProperties, activeView?.groupByPropertyId)
      : [];

  return (
    <div className={`${cardSurface} rounded-2xl overflow-hidden flex flex-col`}>
      {/* Header */}
      <div className={`px-4 ${compact ? 'py-2.5' : 'py-3.5'} border-b-2 border-[#181615] dark:border-[#49423A] bg-[#FFF4D6] dark:bg-[#221D15] flex flex-wrap items-center justify-between gap-3`}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-white dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] flex items-center justify-center shrink-0">
            <WorkspaceIcon name={database.icon} className="w-4 h-4 text-[#2446F5]" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display font-extrabold text-sm sm:text-base text-[#181615] dark:text-white truncate">
              {database.name}
            </h3>
            {!compact && database.description && (
              <p className="text-xs text-[#5E574E] dark:text-[#A9A094] truncate">{database.description}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#5E574E] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search records..."
              aria-label="Search database records"
              className="pl-8 pr-3 py-1.5 w-40 sm:w-48 text-xs rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FFFDF8] dark:bg-[#141210]"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingProperty(null);
              setPropertyModalOpen(true);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FFFDF8] dark:bg-[#141210] text-xs font-bold hover:bg-[#FAF5EA]"
          >
            <Plus className="w-3.5 h-3.5" />
            Property
          </button>

          <button
            type="button"
            onClick={() => handleAddRecord()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#2446F5] text-white text-xs font-bold max-btn"
          >
            <Plus className="w-3.5 h-3.5" />
            New Record
          </button>
        </div>
      </div>

      {/* View Bar & Controls */}
      <div className="px-4 py-2 border-b border-[#181615]/15 dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] flex flex-wrap items-center justify-between gap-2 relative">
        <div className="flex flex-wrap items-center gap-1.5 relative">
          {sortedViews.map((v) => {
            const active = activeView?.id === v.id;
            const LayoutIcon = getViewLayoutIcon(v.layout);

            if (renamingViewId === v.id) {
              return (
                <form
                  key={v.id}
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSaveRenameView(v.id);
                  }}
                  className="inline-flex items-center gap-1"
                >
                  <input
                    type="text"
                    autoFocus
                    value={renameViewText}
                    onChange={(e) => setRenameViewText(e.target.value)}
                    onBlur={() => handleSaveRenameView(v.id)}
                    aria-label="Rename view"
                    className="px-2 py-0.5 w-32 rounded-lg text-xs font-bold border-2 border-[#2446F5] bg-white dark:bg-[#1C1917]"
                  />
                </form>
              );
            }

            return (
              <div
                key={v.id}
                className={`inline-flex items-center rounded-lg border ${
                  active
                    ? 'bg-[#F4A900] text-[#181615] border-[#181615]'
                    : 'bg-white dark:bg-[#1C1917] text-[#3D3934] dark:text-[#D7CFC3] border-[#181615]/20 dark:border-[#49423A]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveViewId(v.id)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold"
                >
                  <LayoutIcon className="w-3.5 h-3.5" />
                  <span>{v.name}</span>
                </button>
                {active && (
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingViewId(v.id);
                      setRenameViewText(v.name);
                    }}
                    title="Rename view"
                    aria-label={`Rename ${v.name}`}
                    className="p-1 opacity-70 hover:opacity-100"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                )}
                {sortedViews.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteView(v.id)}
                    title="Delete view"
                    aria-label={`Delete ${v.name}`}
                    className="pr-1.5 pl-0.5 py-1 opacity-60 hover:opacity-100 hover:text-[#B91C1C]"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          <div className="relative">
            <button
              type="button"
              onClick={() => setAddViewMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border border-dashed border-[#181615]/35 dark:border-[#49423A] hover:bg-white dark:hover:bg-[#1C1917]"
            >
              <Plus className="w-3 h-3" />
              Add View
              <ChevronDown className="w-3 h-3" />
            </button>

            {addViewMenuOpen && (
              <div className="absolute left-0 top-full mt-1 z-40 w-44 bg-[#FFFDF8] dark:bg-[#1C1917] max-card rounded-xl p-1.5 space-y-0.5">
                {VIEW_LAYOUTS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.layout}
                      type="button"
                      onClick={() => handleAddView(item.layout)}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-bold text-left hover:bg-[#FFF4D6] dark:hover:bg-[#26221E]"
                    >
                      <Icon className="w-3.5 h-3.5 text-[#2446F5]" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs relative">
          {activeView && (
            <select
              aria-label="Row height"
              value={activeView.rowHeight}
              onChange={(e) =>
                handleUpdateActiveView({
                  rowHeight: e.target.value as DatabaseView['rowHeight'],
                })
              }
              className="px-2 py-1 rounded-lg border border-[#181615]/30 dark:border-[#49423A] bg-white dark:bg-[#1C1917] text-xs font-semibold"
            >
              <option value="compact">Compact Rows</option>
              <option value="normal">Normal Rows</option>
              <option value="tall">Tall Rows</option>
            </select>
          )}

          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className={`px-2.5 py-1 rounded-lg border text-xs font-semibold ${
              showArchived
                ? 'bg-[#2446F5] text-white border-[#181615]'
                : 'bg-white dark:bg-[#1C1917] border-[#181615]/30 dark:border-[#49423A]'
            }`}
          >
            {showArchived ? 'Viewing Archived' : 'Active Only'}
          </button>

          <button
            type="button"
            onClick={() => setColumnsMenuOpen((o) => !o)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#181615]/30 dark:border-[#49423A] bg-white dark:bg-[#1C1917] font-semibold"
          >
            <Columns className="w-3.5 h-3.5" />
            Columns
          </button>

          {columnsMenuOpen && (
            <div className="absolute right-0 top-full mt-1 z-40 w-72 bg-[#FFFDF8] dark:bg-[#1C1917] max-card rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs uppercase tracking-wider">Manage Columns</span>
                <button
                  type="button"
                  onClick={() => setColumnsMenuOpen(false)}
                  className="text-xs font-bold text-[#2446F5]"
                >
                  Done
                </button>
              </div>
              <div className="max-h-64 overflow-y-auto space-y-1.5">
                {sortedProperties.map((prop, idx) => (
                  <div
                    key={prop.id}
                    className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg bg-[#FAF5EA] dark:bg-[#141210]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setEditingProperty(prop);
                        setPropertyModalOpen(true);
                        setColumnsMenuOpen(false);
                      }}
                      className="flex-1 text-left text-xs font-semibold truncate hover:underline"
                    >
                      {prop.name} <span className="opacity-60">({prop.type})</span>
                    </button>
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveProperty(prop, -1)}
                      aria-label={`Move ${prop.name} left`}
                      className="p-1 disabled:opacity-30"
                    >
                      <ArrowLeft className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === sortedProperties.length - 1}
                      onClick={() => handleMoveProperty(prop, 1)}
                      aria-label={`Move ${prop.name} right`}
                      className="p-1 disabled:opacity-30"
                    >
                      <ArrowRight className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateRecord(user.uid, 'database_properties', prop.id, {
                          visible: !prop.visible,
                        })
                      }
                      aria-label={prop.visible ? `Hide ${prop.name}` : `Show ${prop.name}`}
                      className="p-1"
                    >
                      {prop.visible ? <Eye className="w-3.5 h-3.5 text-[#0E8A5E]" /> : <EyeOff className="w-3.5 h-3.5 opacity-50" />}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Filter, Multi-Sort, Group By & Templates Toolbar */}
      <FilterSortBar
        properties={sortedProperties}
        activeView={activeView}
        templates={templates}
        onUpdateView={handleUpdateActiveView}
        onCreateRecordFromTemplate={handleCreateRecordFromTemplate}
        onDeleteTemplate={handleDeleteTemplate}
      />

      {/* Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div className="px-4 py-2 bg-[#EEF2FF] dark:bg-[#1E293B] border-b-2 border-[#181615]/20 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold">{selectedIds.size} selected</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleBulkAction('duplicate')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#141210] border border-[#181615]/30 font-bold"
            >
              <Copy className="w-3 h-3" /> Duplicate
            </button>
            <button
              type="button"
              onClick={() => handleBulkAction('archive')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-[#141210] border border-[#181615]/30 font-bold"
            >
              <Archive className="w-3 h-3" /> {showArchived ? 'Unarchive' : 'Archive'}
            </button>
            <button
              type="button"
              onClick={() => handleBulkAction('delete')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFEBE5] text-[#B91C1C] border border-[#EA4C2B]/40 font-bold"
            >
              <Trash2 className="w-3 h-3" /> Delete
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="px-2 py-1 font-semibold underline"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Main View Body */}
      {activeLayout === 'board' ? (
        !groupProperty ? (
          <div className="p-8 text-center text-xs text-[#5E574E] dark:text-[#A9A094]">
            Add a <strong>Status</strong>, <strong>Select</strong>, or <strong>Checkbox</strong> property (or select one in <strong>Group</strong> above) to render Kanban columns.
          </div>
        ) : (
          <div className="p-4 overflow-x-auto flex gap-4 items-start">
            {boardBuckets.map((bucket) => (
              <div
                key={bucket.key}
                className="w-68 shrink-0 rounded-xl border-2 border-[#181615]/20 dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-extrabold truncate">{bucket.label}</span>
                  <span className="text-[11px] font-mono tabular-nums opacity-70">
                    {bucket.records.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {bucket.records.map((rec) => {
                    const title =
                      (titleProperty && String(rec.values[titleProperty.id] || '')) || 'Untitled';
                    return (
                      <div
                        key={rec.id}
                        className="p-2.5 rounded-xl bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A] space-y-1.5"
                      >
                        <button
                          type="button"
                          onClick={() => setPeekRecordId(rec.id)}
                          className="w-full text-left text-xs font-bold truncate hover:text-[#2446F5]"
                        >
                          {title}
                        </button>
                        <div className="flex flex-wrap gap-1">
                          {visibleProperties
                            .filter((p) => p.id !== titleProperty?.id && p.id !== groupProperty.id)
                            .slice(0, 3)
                            .map((p) => {
                              const txt = formatCellDisplay(p, rec.values[p.id] ?? null);
                              if (!txt) return null;
                              return (
                                <span
                                  key={p.id}
                                  className="text-[10px] px-1.5 py-0.5 rounded bg-[#FAF5EA] dark:bg-[#26221E] border border-[#181615]/15"
                                >
                                  {p.name}: {txt}
                                </span>
                              );
                            })}
                        </div>
                        {(groupProperty.type === 'status' || groupProperty.type === 'select') &&
                          groupProperty.config?.options?.length && (
                            <select
                              aria-label={`Change ${groupProperty.name}`}
                              value={String(rec.values[groupProperty.id] || '')}
                              onChange={(e) =>
                                updateDatabaseRecordCell(
                                  user.uid,
                                  rec,
                                  groupProperty.id,
                                  e.target.value || null
                                )
                              }
                              className="w-full text-[11px] font-semibold px-1.5 py-1 rounded-lg border border-[#181615]/20 dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
                            >
                              <option value="">Uncategorized</option>
                              {groupProperty.config.options.map((opt) => (
                                <option key={opt.id} value={opt.label}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          )}
                      </div>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const preset: Record<string, DatabaseCellValue> = {};
                    if (bucket.label !== 'Uncategorized') {
                      if (groupProperty.type === 'checkbox') {
                        preset[groupProperty.id] = bucket.label === 'Checked';
                      } else if (groupProperty.type === 'multi_select') {
                        preset[groupProperty.id] = [bucket.label];
                      } else {
                        preset[groupProperty.id] = bucket.label;
                      }
                    }
                    handleAddRecord(preset);
                  }}
                  className="w-full py-1.5 rounded-lg border border-dashed border-[#181615]/25 dark:border-[#49423A] text-[11px] font-bold text-[#5E574E] dark:text-[#A9A094] hover:bg-white dark:hover:bg-[#1C1917] flex items-center justify-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Add Item
                </button>
              </div>
            ))}
          </div>
        )
      ) : activeLayout === 'calendar' ? (
        <CalendarDatabaseView
          records={filteredRecords}
          properties={sortedProperties}
          datePropertyId={activeView?.datePropertyId}
          titleProperty={titleProperty}
          onOpenPeek={setPeekRecordId}
          onQuickCreateForDate={handleQuickCreateForDate}
        />
      ) : activeLayout === 'timeline' ? (
        <TimelineDatabaseView
          records={filteredRecords}
          properties={sortedProperties}
          datePropertyId={activeView?.datePropertyId}
          titleProperty={titleProperty}
          onOpenPeek={setPeekRecordId}
        />
      ) : activeLayout === 'gallery' ? (
        <GalleryDatabaseView
          records={filteredRecords}
          properties={sortedProperties}
          visibleProperties={visibleProperties}
          titleProperty={titleProperty}
          allDatabases={allDatabases}
          linkedDataByDbId={linkedDataByDbId}
          onOpenPeek={setPeekRecordId}
          onUpdateCell={(rec, pid, val) => updateDatabaseRecordCell(user.uid, rec, pid, val)}
        />
      ) : activeLayout === 'chart' ? (
        <ChartDatabaseView
          records={filteredRecords}
          properties={sortedProperties}
          groupByPropertyId={activeView?.groupByPropertyId}
        />
      ) : activeLayout === 'list' ? (
        <div className="divide-y divide-[#181615]/15 dark:divide-[#49423A]">
          {filteredRecords.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#5E574E] dark:text-[#A9A094]">
              No records match your view. Click New Record to add one.
            </div>
          ) : (
            listGroupedBuckets.map((bucket) => (
              <div key={bucket.key}>
                {activeView?.groupByPropertyId && (
                  <div className="px-4 py-1.5 bg-[#FAF5EA] dark:bg-[#141210] text-[11px] font-extrabold uppercase tracking-wider text-[#5E574E] dark:text-[#A9A094] flex items-center justify-between">
                    <span>{bucket.label}</span>
                    <span className="font-mono tabular-nums">{bucket.records.length}</span>
                  </div>
                )}
                {bucket.records.map((rec) => {
                  const title =
                    (titleProperty && String(rec.values[titleProperty.id] || '')) || 'Untitled';
                  return (
                    <div
                      key={rec.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-4 hover:bg-[#FAF5EA] dark:hover:bg-[#26221E]"
                    >
                      <button
                        type="button"
                        onClick={() => setPeekRecordId(rec.id)}
                        className="font-bold text-xs sm:text-sm text-left truncate flex-1"
                      >
                        {title}
                      </button>
                      <div className="flex items-center gap-3 shrink-0">
                        {visibleProperties
                          .filter((p) => p.id !== titleProperty?.id)
                          .slice(0, 3)
                          .map((p) => (
                            <div key={p.id} className="w-28">
                              <DatabaseCell
                                property={p}
                                allProperties={sortedProperties}
                                record={rec}
                                allDatabases={allDatabases}
                                linkedDataByDbId={linkedDataByDbId}
                                onUpdateCell={(val) => updateDatabaseRecordCell(user.uid, rec, p.id, val)}
                                onUpdateOtherCell={(pid, val) =>
                                  updateDatabaseRecordCell(user.uid, rec, pid, val)
                                }
                              />
                            </div>
                          ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>
      ) : (
        /* Table View (Default) */
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b-2 border-[#181615]/20 dark:border-[#49423A] bg-[#FAF5EA]/70 dark:bg-[#141210]/70">
                <th className="w-9 px-2.5 py-2 text-center">
                  <input
                    type="checkbox"
                    aria-label="Select all records"
                    checked={
                      filteredRecords.length > 0 &&
                      filteredRecords.every((r) => selectedIds.has(r.id))
                    }
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedIds(new Set(filteredRecords.map((r) => r.id)));
                      } else {
                        setSelectedIds(new Set());
                      }
                    }}
                    className="w-3.5 h-3.5 accent-[#2446F5]"
                  />
                </th>
                {visibleProperties.map((prop) => (
                  <th
                    key={prop.id}
                    style={{ minWidth: `${prop.width}px` }}
                    className="px-3 py-2 border-l border-[#181615]/10 dark:border-[#49423A] text-[11px] font-extrabold uppercase tracking-wider text-[#5E574E] dark:text-[#A9A094]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setEditingProperty(prop);
                        setPropertyModalOpen(true);
                      }}
                      className="flex items-center justify-between gap-1 w-full text-left hover:text-[#181615] dark:hover:text-white"
                      title={`Edit ${prop.name} (${prop.type})`}
                    >
                      <span className="truncate">{prop.name}</span>
                      <Settings2 className="w-3 h-3 opacity-50 shrink-0" />
                    </button>
                  </th>
                ))}
                <th className="w-10 px-2 py-2 border-l border-[#181615]/10 dark:border-[#49423A] text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingProperty(null);
                      setPropertyModalOpen(true);
                    }}
                    aria-label="Add property column"
                    className="p-1 rounded hover:bg-black/10"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#181615]/10 dark:divide-[#49423A]">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td
                    colSpan={visibleProperties.length + 2}
                    className="px-4 py-8 text-center text-xs text-[#5E574E] dark:text-[#A9A094]"
                  >
                    No records match your view. Click <strong>New Record</strong> to add an item.
                  </td>
                </tr>
              ) : (
                tableGroupedBuckets.map((bucket) => (
                  <React.Fragment key={bucket.key}>
                    {activeView?.groupByPropertyId && bucket.records.length > 0 && (
                      <tr className="bg-[#FAF5EA] dark:bg-[#141210]">
                        <td
                          colSpan={visibleProperties.length + 2}
                          className="px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#5E574E] dark:text-[#A9A094]"
                        >
                          {bucket.label} ({bucket.records.length})
                        </td>
                      </tr>
                    )}
                    {bucket.records.map((rec) => (
                      <tr
                        key={rec.id}
                        className="hover:bg-[#FFF4D6]/30 dark:hover:bg-[#26221E]/60 transition-colors"
                      >
                        <td className={`px-2.5 ${rowPadding} text-center`}>
                          <input
                            type="checkbox"
                            aria-label="Select row"
                            checked={selectedIds.has(rec.id)}
                            onChange={(e) => {
                              setSelectedIds((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(rec.id);
                                else next.delete(rec.id);
                                return next;
                              });
                            }}
                            className="w-3.5 h-3.5 accent-[#2446F5]"
                          />
                        </td>
                        {visibleProperties.map((prop) => (
                          <td
                            key={prop.id}
                            style={{ maxWidth: `${Math.max(prop.width, 120)}px` }}
                            className={`px-3 ${rowPadding} border-l border-[#181615]/10 dark:border-[#49423A] align-middle`}
                          >
                            <DatabaseCell
                              property={prop}
                              allProperties={sortedProperties}
                              record={rec}
                              allDatabases={allDatabases}
                              linkedDataByDbId={linkedDataByDbId}
                              onUpdateCell={(val) => updateDatabaseRecordCell(user.uid, rec, prop.id, val)}
                              onUpdateOtherCell={(pid, val) =>
                                updateDatabaseRecordCell(user.uid, rec, pid, val)
                              }
                              onOpenPeek={() => setPeekRecordId(rec.id)}
                            />
                          </td>
                        ))}
                        <td className={`px-2 ${rowPadding} border-l border-[#181615]/10 dark:border-[#49423A] text-center`}>
                          <button
                            type="button"
                            onClick={() =>
                              duplicateDatabaseRecord(user.uid, rec, titleProperty?.id, records.length)
                            }
                            title="Duplicate record"
                            aria-label="Duplicate record"
                            className="p-1 rounded hover:bg-black/10 text-[#5E574E]"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </React.Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Property Schema Editor Modal */}
      {propertyModalOpen && (
        <PropertyEditorModal
          open={propertyModalOpen}
          onClose={() => {
            setPropertyModalOpen(false);
            setEditingProperty(null);
          }}
          existing={editingProperty}
          allProperties={sortedProperties}
          allDatabases={allDatabases}
          currentDatabaseId={database.id}
          onSave={handleSaveProperty}
          onDelete={
            editingProperty
              ? async () => {
                  await deleteRecord(user.uid, 'database_properties', editingProperty.id);
                  notify(`Deleted property "${editingProperty.name}".`);
                }
              : undefined
          }
        />
      )}

      {/* Record Side-Peek Drawer */}
      {peekRecord && (
        <div className="fixed inset-0 z-50 bg-[#181615]/50 flex justify-end">
          <div
            role="dialog"
            aria-label="Record Details"
            className="w-full max-w-xl bg-[#FFFDF8] dark:bg-[#1C1917] border-l-2 border-[#181615] dark:border-[#49423A] h-full flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b-2 border-[#181615] dark:border-[#49423A] bg-[#FFF4D6] dark:bg-[#221D15] flex items-center justify-between gap-2">
              <h4 className="font-display font-bold text-base truncate">
                {(titleProperty && String(peekRecord.values[titleProperty.id] || '')) ||
                  'Record Details'}
              </h4>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const fallbackTitle =
                      (titleProperty && String(peekRecord.values[titleProperty.id] || '').trim()) ||
                      'Record';
                    setTemplateNameInput(`${fallbackTitle} Template`);
                    setSavingTemplateOpen((v) => !v);
                  }}
                  title="Save record as template"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#181615]/30 bg-white dark:bg-[#141210] text-[11px] font-bold"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  Template
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await duplicateDatabaseRecord(
                      user.uid,
                      peekRecord,
                      titleProperty?.id,
                      records.length
                    );
                    notify('Record duplicated.');
                  }}
                  title="Duplicate record"
                  className="p-1.5 rounded-lg border border-[#181615]/30 bg-white dark:bg-[#141210]"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await updateRecord(user.uid, 'database_records', peekRecord.id, {
                      isArchived: !peekRecord.isArchived,
                    });
                    setPeekRecordId(null);
                  }}
                  title="Archive record"
                  className="p-1.5 rounded-lg border border-[#181615]/30 bg-white dark:bg-[#141210]"
                >
                  <Archive className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteRecord(user.uid, 'database_records', peekRecord.id);
                    setPeekRecordId(null);
                  }}
                  title="Delete record"
                  className="p-1.5 rounded-lg border border-[#EA4C2B]/40 bg-[#FFEBE5] text-[#B91C1C]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setPeekRecordId(null)}
                  aria-label="Close record drawer"
                  className="p-1.5 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {savingTemplateOpen && (
              <div className="px-5 py-2.5 bg-[#EEF2FF] dark:bg-[#1E293B] border-b border-[#181615]/20 flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="text"
                  value={templateNameInput}
                  onChange={(e) => setTemplateNameInput(e.target.value)}
                  placeholder="Template name..."
                  aria-label="Template name"
                  className="flex-1 min-w-[160px] px-2.5 py-1 rounded-lg border border-[#181615]/30 bg-white dark:bg-[#141210]"
                />
                <button
                  type="button"
                  onClick={handleSaveRecordAsTemplate}
                  className="px-3 py-1 rounded-lg bg-[#2446F5] text-white font-bold"
                >
                  Save Template
                </button>
                <button
                  type="button"
                  onClick={() => setSavingTemplateOpen(false)}
                  className="px-2 py-1 font-semibold"
                >
                  Cancel
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="space-y-3">
                {sortedProperties.map((prop) => (
                  <div
                    key={prop.id}
                    className="grid grid-cols-3 gap-3 items-center py-1.5 border-b border-[#181615]/10 dark:border-[#49423A]"
                  >
                    <span className="text-xs font-bold text-[#5E574E] dark:text-[#A9A094] truncate">
                      {prop.name}
                    </span>
                    <div className="col-span-2">
                      <DatabaseCell
                        property={prop}
                        allProperties={sortedProperties}
                        record={peekRecord}
                        allDatabases={allDatabases}
                        linkedDataByDbId={linkedDataByDbId}
                        onUpdateCell={(val) =>
                          updateDatabaseRecordCell(user.uid, peekRecord, prop.id, val)
                        }
                        onUpdateOtherCell={(pid, val) =>
                          updateDatabaseRecordCell(user.uid, peekRecord, pid, val)
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5 pt-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-[#5E574E] dark:text-[#A9A094]">
                  Record Notes
                </label>
                <textarea
                  rows={6}
                  value={(() => {
                    try {
                      const parsed = JSON.parse(peekRecord.notesJson || '{}');
                      return (
                        parsed?.content
                          ?.map((n: { content?: { text?: string }[] }) =>
                            (n.content || []).map((t) => t.text || '').join('')
                          )
                          .join('\n') || ''
                      );
                    } catch {
                      return peekRecord.notesJson || '';
                    }
                  })()}
                  onChange={(e) => {
                    const lines = e.target.value.split('\n');
                    const docJson = JSON.stringify({
                      type: 'doc',
                      content: lines.map((line) => ({
                        type: 'paragraph',
                        content: line ? [{ type: 'text', text: line }] : [],
                      })),
                    });
                    updateRecord(user.uid, 'database_records', peekRecord.id, {
                      notesJson: docJson,
                      updatedAtIso: new Date().toISOString(),
                    });
                  }}
                  placeholder="Write detailed notes for this record..."
                  className="w-full p-3 rounded-xl border-2 border-[#181615]/25 dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] text-xs leading-relaxed"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
