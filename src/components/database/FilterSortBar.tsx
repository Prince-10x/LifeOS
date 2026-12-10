import React, { useState } from 'react';
import {
  ArrowDownUp,
  Calendar as CalendarIcon,
  FilePlus2,
  Filter,
  GanttChart,
  Layers,
  LayoutGrid,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  DatabaseFilterCondition,
  DatabaseProperty,
  DatabaseSortRule,
  DatabaseTemplate,
  DatabaseView,
  FilterOperator,
} from '../../types/workspace';
import { makeId } from '../../services/lifeosService';

const FILTER_OPERATORS: { op: FilterOperator; label: string; needsValue: boolean }[] = [
  { op: 'contains', label: 'Contains', needsValue: true },
  { op: 'equals', label: 'Equals', needsValue: true },
  { op: 'not_equals', label: 'Does not equal', needsValue: true },
  { op: 'is_empty', label: 'Is empty', needsValue: false },
  { op: 'is_not_empty', label: 'Is not empty', needsValue: false },
  { op: 'gt', label: 'Greater than', needsValue: true },
  { op: 'lt', label: 'Less than', needsValue: true },
];

interface FilterSortBarProps {
  properties: DatabaseProperty[];
  activeView: DatabaseView | null;
  templates: DatabaseTemplate[];
  onUpdateView: (updates: Partial<DatabaseView>) => Promise<void>;
  onCreateRecordFromTemplate: (tpl: DatabaseTemplate) => Promise<void>;
  onDeleteTemplate: (tplId: string) => Promise<void>;
}

export function FilterSortBar({
  properties,
  activeView,
  templates,
  onUpdateView,
  onCreateRecordFromTemplate,
  onDeleteTemplate,
}: FilterSortBarProps) {
  const [openPanel, setOpenPanel] = useState<'none' | 'filter' | 'sort' | 'templates'>('none');

  if (!activeView) return null;

  const filters = activeView.filters ?? [];
  const sorts = activeView.sorts ?? [];
  const groupableProps = properties.filter((p) =>
    ['status', 'select', 'multi_select', 'checkbox', 'person'].includes(p.type)
  );
  const dateProps = properties.filter(
    (p) => p.type === 'date' || p.type === 'date_range'
  );

  const addFilterRule = () => {
    const firstProp = properties[0];
    if (!firstProp) return;
    const next: DatabaseFilterCondition[] = [
      ...filters,
      { id: makeId('flt'), propertyId: firstProp.id, operator: 'contains', value: '' },
    ];
    onUpdateView({ filters: next });
  };

  const updateFilterRule = (id: string, patch: Partial<DatabaseFilterCondition>) => {
    const next = filters.map((f) => (f.id === id ? { ...f, ...patch } : f));
    onUpdateView({ filters: next });
  };

  const removeFilterRule = (id: string) => {
    onUpdateView({ filters: filters.filter((f) => f.id !== id) });
  };

  const addSortRule = () => {
    const firstProp = properties[0];
    if (!firstProp) return;
    const next: DatabaseSortRule[] = [
      ...sorts,
      { propertyId: firstProp.id, direction: 'asc' },
    ];
    onUpdateView({ sorts: next });
  };

  const updateSortRule = (idx: number, patch: Partial<DatabaseSortRule>) => {
    const next = sorts.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    onUpdateView({ sorts: next });
  };

  const removeSortRule = (idx: number) => {
    onUpdateView({ sorts: sorts.filter((_, i) => i !== idx) });
  };

  return (
    <div className="px-4 py-2.5 border-b border-[var(--neu-hairline)] bg-[var(--neu-surface)] flex flex-wrap items-center justify-between gap-2 text-xs relative">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setOpenPanel((p) => (p === 'filter' ? 'none' : 'filter'))}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-bold transition-all ${
            filters.length > 0 || openPanel === 'filter'
              ? 'neu-inset text-[#2446F5] dark:text-[#8FA8FF]'
              : 'max-card-flat hover:bg-[var(--neu-surface-alt)] text-[var(--lifeos-ink)]'
          }`}
        >
          <Filter className="w-3.5 h-3.5" />
          Filter {filters.length > 0 ? `(${filters.length})` : ''}
        </button>

        <button
          type="button"
          onClick={() => setOpenPanel((p) => (p === 'sort' ? 'none' : 'sort'))}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-bold transition-all ${
            sorts.length > 0 || openPanel === 'sort'
              ? 'neu-inset text-[#2446F5] dark:text-[#8FA8FF]'
              : 'max-card-flat hover:bg-[var(--neu-surface-alt)] text-[var(--lifeos-ink)]'
          }`}
        >
          <ArrowDownUp className="w-3.5 h-3.5" />
          Sort {sorts.length > 0 ? `(${sorts.length})` : ''}
        </button>

        {/* Group By Selector */}
        <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl neu-inset text-[var(--lifeos-ink)]">
          <Layers className="w-3.5 h-3.5 opacity-70" />
          <span className="font-semibold">Group:</span>
          <select
            aria-label="Group records by"
            value={activeView.groupByPropertyId || ''}
            onChange={(e) => onUpdateView({ groupByPropertyId: e.target.value || null })}
            className="bg-transparent font-bold focus:outline-none"
          >
            <option value="">None</option>
            {groupableProps.map((gp) => (
              <option key={gp.id} value={gp.id}>
                {gp.name}
              </option>
            ))}
          </select>
        </label>

        {/* Date Field Selector for Calendar & Timeline */}
        {(activeView.layout === 'calendar' || activeView.layout === 'timeline') && (
          <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl neu-inset text-[var(--lifeos-ink)]">
            {activeView.layout === 'calendar' ? (
              <CalendarIcon className="w-3.5 h-3.5 opacity-70" />
            ) : (
              <GanttChart className="w-3.5 h-3.5 opacity-70" />
            )}
            <span className="font-semibold">Date Field:</span>
            <select
              aria-label="Date property for schedule"
              value={activeView.datePropertyId || ''}
              onChange={(e) => onUpdateView({ datePropertyId: e.target.value || null })}
              className="bg-transparent font-bold focus:outline-none"
            >
              <option value="">Select date field...</option>
              {dateProps.map((dp) => (
                <option key={dp.id} value={dp.id}>
                  {dp.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* Record Templates Quick Picker */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setOpenPanel((p) => (p === 'templates' ? 'none' : 'templates'))}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl font-bold transition-all ${
            openPanel === 'templates'
              ? 'neu-inset text-[#2446F5] dark:text-[#8FA8FF]'
              : 'max-card-flat hover:bg-[var(--neu-surface-alt)] text-[var(--lifeos-ink)]'
          }`}
        >
          <FilePlus2 className="w-3.5 h-3.5" />
          Templates ({templates.length})
        </button>
      </div>

      {/* Filter Panel */}
      {openPanel === 'filter' && (
        <div className="w-full mt-2 p-3.5 rounded-2xl neu-inset space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-bold uppercase tracking-wider text-[11px] text-[var(--lifeos-muted)]">Filter Rules (All Must Match)</span>
            <div className="flex items-center gap-2">
              {filters.length > 0 && (
                <button
                  type="button"
                  onClick={() => onUpdateView({ filters: [] })}
                  className="text-[11px] font-bold text-[#E04628] hover:underline"
                >
                  Clear All
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpenPanel('none')}
                aria-label="Close filter builder"
                className="p-1 rounded-lg hover:bg-[var(--neu-surface)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {filters.length === 0 ? (
            <p className="text-[11px] text-[var(--lifeos-muted)]">
              No active filters. Add a rule to narrow down records in this view.
            </p>
          ) : (
            <div className="space-y-1.5">
              {filters.map((rule) => {
                const opMeta = FILTER_OPERATORS.find((o) => o.op === rule.operator);
                return (
                  <div key={rule.id} className="flex flex-wrap items-center gap-1.5">
                    <select
                      aria-label="Filter property"
                      value={rule.propertyId}
                      onChange={(e) => updateFilterRule(rule.id, { propertyId: e.target.value })}
                      className="px-2.5 py-1 rounded-xl max-card-flat font-semibold text-[var(--lifeos-ink)]"
                    >
                      {properties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Filter operator"
                      value={rule.operator}
                      onChange={(e) =>
                        updateFilterRule(rule.id, { operator: e.target.value as FilterOperator })
                      }
                      className="px-2.5 py-1 rounded-xl max-card-flat text-[var(--lifeos-ink)]"
                    >
                      {FILTER_OPERATORS.map((op) => (
                        <option key={op.op} value={op.op}>
                          {op.label}
                        </option>
                      ))}
                    </select>
                    {opMeta?.needsValue !== false && (
                      <input
                        type="text"
                        aria-label="Filter value"
                        value={rule.value || ''}
                        onChange={(e) => updateFilterRule(rule.id, { value: e.target.value })}
                        placeholder="Value..."
                        className="flex-1 min-w-[120px] px-2.5 py-1 rounded-xl max-card-flat text-[var(--lifeos-ink)]"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => removeFilterRule(rule.id)}
                      aria-label="Remove filter rule"
                      className="p-1.5 text-[#E04628] hover:bg-[#F4E6E6] dark:hover:bg-[#312326] rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={addFilterRule}
            className="max-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#2446F5] text-white font-bold text-[11px]"
          >
            <Plus className="w-3 h-3" /> Add Filter Rule
          </button>
        </div>
      )}

      {/* Multi-Rule Sort Panel */}
      {openPanel === 'sort' && (
        <div className="w-full mt-2 p-3.5 rounded-2xl neu-inset space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-bold uppercase tracking-wider text-[11px] text-[var(--lifeos-muted)]">Multi-Rule Sort Order</span>
            <div className="flex items-center gap-2">
              {sorts.length > 0 && (
                <button
                  type="button"
                  onClick={() => onUpdateView({ sorts: [] })}
                  className="text-[11px] font-bold text-[#E04628] hover:underline"
                >
                  Clear All
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpenPanel('none')}
                aria-label="Close sort builder"
                className="p-1 rounded-lg hover:bg-[var(--neu-surface)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {sorts.length === 0 ? (
            <p className="text-[11px] text-[var(--lifeos-muted)]">
              No active sort rules. Records appear in manual order.
            </p>
          ) : (
            <div className="space-y-1.5">
              {sorts.map((rule, idx) => (
                <div key={`${rule.propertyId}_${idx}`} className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-mono tabular-nums opacity-60 w-5">#{idx + 1}</span>
                  <select
                    aria-label="Sort property"
                    value={rule.propertyId}
                    onChange={(e) => updateSortRule(idx, { propertyId: e.target.value })}
                    className="px-2.5 py-1 rounded-xl max-card-flat font-semibold text-[var(--lifeos-ink)]"
                  >
                    {properties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Sort direction"
                    value={rule.direction}
                    onChange={(e) =>
                      updateSortRule(idx, { direction: e.target.value as 'asc' | 'desc' })
                    }
                    className="px-2.5 py-1 rounded-xl max-card-flat text-[var(--lifeos-ink)]"
                  >
                    <option value="asc">Ascending (A→Z / 0→9)</option>
                    <option value="desc">Descending (Z→A / 9→0)</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => removeSortRule(idx)}
                    aria-label="Remove sort rule"
                    className="p-1.5 text-[#E04628] hover:bg-[#F4E6E6] dark:hover:bg-[#312326] rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={addSortRule}
            className="max-btn inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#2446F5] text-white font-bold text-[11px]"
          >
            <Plus className="w-3 h-3" /> Add Sort Rule
          </button>
        </div>
      )}

      {/* Record Templates Panel */}
      {openPanel === 'templates' && (
        <div className="w-full mt-2 p-3.5 rounded-2xl neu-inset space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-bold uppercase tracking-wider text-[11px] text-[var(--lifeos-muted)] flex items-center gap-1">
              <LayoutGrid className="w-3.5 h-3.5" /> Record Templates
            </span>
            <button
              type="button"
              onClick={() => setOpenPanel('none')}
              aria-label="Close templates panel"
              className="p-1 rounded-lg hover:bg-[var(--neu-surface)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {templates.length === 0 ? (
            <p className="text-[11px] text-[var(--lifeos-muted)]">
              No record templates saved yet. Open any record and click <strong>Save as Template</strong> to reuse its defaults and notes.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {templates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl max-card-flat"
                >
                  <button
                    type="button"
                    onClick={async () => {
                      await onCreateRecordFromTemplate(tpl);
                      setOpenPanel('none');
                    }}
                    className="flex-1 text-left font-bold truncate hover:text-[#2446F5] dark:hover:text-[#8FA8FF]"
                  >
                    + {tpl.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteTemplate(tpl.id)}
                    aria-label={`Delete template ${tpl.name}`}
                    className="p-1 text-[#E04628] hover:bg-[#F4E6E6] dark:hover:bg-[#312326] rounded-lg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
