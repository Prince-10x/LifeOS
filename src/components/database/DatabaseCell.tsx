import React, { useState } from 'react';
import {
  Check,
  ExternalLink,
  Link2,
  Mail,
  Paperclip,
  Phone,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  CustomDatabase,
  DatabaseCellValue,
  DatabaseProperty,
  DatabaseRecord,
  SelectOption,
} from '../../types/workspace';
import {
  coerceCellValue,
  computeRollupValue,
  evaluateFormula,
  formatCellDisplay,
} from '../../utils/workspaceLogic';

const OPTION_COLOR_CLASSES: Record<SelectOption['color'], string> = {
  slate: 'bg-[#FAF5EA] text-[#181615] border-[#181615]/30 dark:bg-[#26221E] dark:text-[#F7F2E8] dark:border-[#49423A]',
  blue: 'bg-[#EEF2FF] text-[#1D4ED8] border-[#2446F5]/40 dark:bg-[#1E293B] dark:text-[#93C5FD] dark:border-[#3B82F6]/40',
  emerald: 'bg-[#E7F8F0] text-[#047857] border-[#0E8A5E]/40 dark:bg-[#12261D] dark:text-[#6EE7B7] dark:border-[#10B981]/40',
  amber: 'bg-[#FFF4D6] text-[#B45309] border-[#F4A900]/60 dark:bg-[#272011] dark:text-[#FCD34D] dark:border-[#F59E0B]/50',
  coral: 'bg-[#FFEBE5] text-[#B91C1C] border-[#EA4C2B]/40 dark:bg-[#2B1713] dark:text-[#FCA5A5] dark:border-[#EF4444]/40',
  plum: 'bg-[#F5EEFF] text-[#6D28D9] border-[#7C2AE8]/40 dark:bg-[#24153B] dark:text-[#DDD6FE] dark:border-[#8B5CF6]/40',
  teal: 'bg-[#E6FFFA] text-[#0F766E] border-[#0D9488]/40 dark:bg-[#102A27] dark:text-[#5EEAD4] dark:border-[#14B8A6]/40',
};

export interface LinkedDbCacheEntry {
  properties: DatabaseProperty[];
  records: DatabaseRecord[];
}

interface DatabaseCellProps {
  property: DatabaseProperty;
  allProperties: DatabaseProperty[];
  record: DatabaseRecord;
  allDatabases: CustomDatabase[];
  linkedDataByDbId: Record<string, LinkedDbCacheEntry>;
  onUpdateCell: (value: DatabaseCellValue) => Promise<void>;
  onUpdateOtherCell: (propertyId: string, value: DatabaseCellValue) => Promise<void>;
  onOpenPeek?: () => void;
}

export function DatabaseCell({
  property,
  allProperties,
  record,
  linkedDataByDbId,
  onUpdateCell,
  onUpdateOtherCell,
  onOpenPeek,
}: DatabaseCellProps) {
  const val = record.values[property.id] ?? null;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [newFileLabel, setNewFileLabel] = useState('');
  const [newFileUrl, setNewFileUrl] = useState('');

  const commitTextLike = async () => {
    setEditing(false);
    const coerced = coerceCellValue(property.type, draft);
    if (coerced !== val) {
      await onUpdateCell(coerced);
    }
  };

  if (property.type === 'checkbox') {
    return (
      <label className="inline-flex items-center justify-center w-full cursor-pointer py-1">
        <input
          type="checkbox"
          checked={Boolean(val)}
          onChange={(e) => onUpdateCell(e.target.checked)}
          aria-label={property.name}
          className="w-4 h-4 accent-[#2446F5] cursor-pointer"
        />
      </label>
    );
  }

  if (property.type === 'created_time' || property.type === 'last_edited_time') {
    const iso =
      property.type === 'created_time'
        ? record.createdAtIso || ''
        : record.updatedAtIso || '';
    const formatted = iso ? new Date(iso).toLocaleDateString() : '—';
    return (
      <span className="text-[11px] font-mono tabular-nums text-[#5E574E] dark:text-[#A9A094]">
        {formatted}
      </span>
    );
  }

  if (property.type === 'formula') {
    const computed = evaluateFormula(
      property.config?.formulaExpression || '',
      record,
      allProperties
    );
    return (
      <span className="text-xs font-mono tabular-nums font-semibold text-[#2446F5] dark:text-[#93C5FD]">
        {computed === null || computed === '' ? '—' : String(computed)}
      </span>
    );
  }

  if (property.type === 'rollup') {
    const relProp = allProperties.find((p) => p.id === property.config?.rollupRelationPropertyId);
    const targetDbId = relProp?.config?.relationDatabaseId;
    const cached = targetDbId ? linkedDataByDbId[targetDbId] : undefined;
    const result = computeRollupValue(
      property,
      record,
      cached?.records ?? [],
      cached?.properties ?? []
    );
    return (
      <span className="text-xs font-mono tabular-nums font-semibold text-[#0E8A5E] dark:text-[#6EE7B7]">
        {String(result)}
      </span>
    );
  }

  if (property.type === 'button') {
    const label = property.config?.buttonLabel || 'Run';
    const handleButtonClick = async () => {
      const action = property.config?.buttonAction || 'toggle_checkbox';
      const targetId = property.config?.buttonTargetPropertyId;
      if (action === 'open_url') {
        const urlProp =
          (targetId && allProperties.find((p) => p.id === targetId)) ||
          allProperties.find((p) => p.type === 'url');
        const rawUrl = urlProp ? String(record.values[urlProp.id] || '') : '';
        if (/^https?:\/\//i.test(rawUrl)) {
          window.open(rawUrl, '_blank', 'noopener,noreferrer');
        }
        return;
      }

      if (action === 'toggle_checkbox') {
        const target =
          (targetId && allProperties.find((p) => p.id === targetId)) ||
          allProperties.find((p) => p.type === 'checkbox');
        if (target) {
          await onUpdateOtherCell(target.id, !Boolean(record.values[target.id]));
        }
        return;
      }

      if (action === 'increment_number') {
        const target =
          (targetId && allProperties.find((p) => p.id === targetId)) ||
          allProperties.find((p) => p.type === 'number');
        if (target) {
          const cur = Number(record.values[target.id] ?? 0);
          await onUpdateOtherCell(target.id, (Number.isFinite(cur) ? cur : 0) + 1);
        }
        return;
      }

      if (action === 'set_status') {
        const target =
          (targetId && allProperties.find((p) => p.id === targetId)) ||
          allProperties.find((p) => p.type === 'status' || p.type === 'select');
        if (target) {
          const nextVal =
            property.config?.buttonValue ||
            target.config?.options?.[target.config.options.length - 1]?.label ||
            'Done';
          await onUpdateOtherCell(target.id, nextVal);
        }
      }
    };

    return (
      <button
        type="button"
        onClick={handleButtonClick}
        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EEF2FF] dark:bg-[#1E293B] text-[#2446F5] dark:text-[#93C5FD] border border-[#2446F5]/50 text-xs font-bold hover:bg-[#2446F5] hover:text-white transition-colors"
      >
        <Play className="w-3 h-3" />
        <span className="truncate">{label}</span>
      </button>
    );
  }

  if (property.type === 'select' || property.type === 'status') {
    const options = property.config?.options ?? [];
    const currentStr = typeof val === 'string' ? val : '';
    const activeOpt = options.find((o) => o.label === currentStr);
    const pillClass = activeOpt
      ? OPTION_COLOR_CLASSES[activeOpt.color]
      : 'bg-transparent text-[#5E574E] dark:text-[#A9A094] border-dashed border-[#181615]/25 dark:border-[#49423A]';

    return (
      <select
        aria-label={property.name}
        value={currentStr}
        onChange={(e) => onUpdateCell(e.target.value || null)}
        className={`w-full max-w-full rounded-lg border px-2 py-1 text-xs font-semibold cursor-pointer ${pillClass}`}
      >
        <option value="">Select...</option>
        {options.map((opt) => (
          <option key={opt.id} value={opt.label}>
            {opt.label}
          </option>
        ))}
      </select>
    );
  }

  if (property.type === 'multi_select') {
    const options = property.config?.options ?? [];
    const selected = Array.isArray(val) ? val : [];
    return (
      <div className="relative">
        <button
          type="button"
          onClick={() => setPickerOpen((o) => !o)}
          className="w-full flex flex-wrap gap-1 text-left min-h-[26px] items-center"
        >
          {selected.length === 0 ? (
            <span className="text-xs text-[#5E574E]/70 dark:text-[#A9A094]/70">+ Tags</span>
          ) : (
            selected.map((label) => {
              const opt = options.find((o) => o.label === label);
              const cls = opt ? OPTION_COLOR_CLASSES[opt.color] : OPTION_COLOR_CLASSES.slate;
              return (
                <span key={label} className={`px-1.5 py-0.5 rounded border text-[11px] font-semibold ${cls}`}>
                  {label}
                </span>
              );
            })
          )}
        </button>

        {pickerOpen && (
          <div className="absolute left-0 top-full mt-1 z-40 w-48 bg-[#FFFDF8] dark:bg-[#1C1917] max-card rounded-xl p-2 space-y-1">
            {options.length === 0 ? (
              <p className="text-[11px] text-[#5E574E] p-1">Add options in Property settings.</p>
            ) : (
              options.map((opt) => {
                const isSelected = selected.includes(opt.label);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      const next = isSelected
                        ? selected.filter((s) => s !== opt.label)
                        : [...selected, opt.label];
                      onUpdateCell(next);
                    }}
                    className="w-full flex items-center justify-between px-2 py-1 rounded-lg text-xs hover:bg-[#FAF5EA] dark:hover:bg-[#26221E]"
                  >
                    <span className={`px-1.5 py-0.5 rounded border text-[11px] font-semibold ${OPTION_COLOR_CLASSES[opt.color]}`}>
                      {opt.label}
                    </span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-[#0E8A5E]" />}
                  </button>
                );
              })
            )}
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              className="w-full text-center text-[11px] font-bold pt-1 text-[#2446F5]"
            >
              Done
            </button>
          </div>
        )}
      </div>
    );
  }

  if (property.type === 'relation') {
    const targetDbId = property.config?.relationDatabaseId;
    const cache = targetDbId ? linkedDataByDbId[targetDbId] : undefined;
    const titleProp = cache?.properties.find((p) => p.type === 'title') ?? cache?.properties[0];
    const selectedIds = Array.isArray(val) ? val : [];

    return (
      <div className="relative">
        <button
          type="button"
          onClick={() => setPickerOpen((o) => !o)}
          className="w-full flex flex-wrap gap-1 items-center text-left min-h-[26px]"
        >
          {!targetDbId ? (
            <span className="text-[11px] text-[#5E574E]">Link DB in settings</span>
          ) : selectedIds.length === 0 ? (
            <span className="inline-flex items-center gap-1 text-xs text-[#5E574E]">
              <Link2 className="w-3 h-3" /> Link record
            </span>
          ) : (
            selectedIds.map((rid) => {
              const targetRec = cache?.records.find((r) => r.id === rid);
              const label =
                (targetRec && titleProp && String(targetRec.values[titleProp.id] || '')) ||
                rid.slice(0, 8);
              return (
                <span
                  key={rid}
                  className="px-1.5 py-0.5 rounded bg-[#FAF5EA] dark:bg-[#26221E] border border-[#181615]/30 text-[11px] font-semibold truncate max-w-[130px]"
                >
                  {label}
                </span>
              );
            })
          )}
        </button>

        {pickerOpen && targetDbId && (
          <div className="absolute left-0 top-full mt-1 z-40 w-56 max-h-56 overflow-y-auto bg-[#FFFDF8] dark:bg-[#1C1917] max-card rounded-xl p-2 space-y-1">
            {(cache?.records ?? []).filter((r) => !r.isArchived).length === 0 ? (
              <p className="text-[11px] text-[#5E574E] p-1">No records in linked database.</p>
            ) : (
              (cache?.records ?? [])
                .filter((r) => !r.isArchived)
                .map((r) => {
                  const title =
                    (titleProp && String(r.values[titleProp.id] || '')) || 'Untitled';
                  const isLinked = selectedIds.includes(r.id);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        const next = isLinked
                          ? selectedIds.filter((id) => id !== r.id)
                          : [...selectedIds, r.id];
                        onUpdateCell(next);
                      }}
                      className="w-full flex items-center justify-between px-2 py-1 rounded-lg text-xs hover:bg-[#FAF5EA] dark:hover:bg-[#26221E] text-left"
                    >
                      <span className="truncate">{title}</span>
                      {isLinked && <Check className="w-3.5 h-3.5 text-[#0E8A5E] shrink-0" />}
                    </button>
                  );
                })
            )}
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              className="w-full text-center text-[11px] font-bold pt-1 text-[#2446F5]"
            >
              Done
            </button>
          </div>
        )}
      </div>
    );
  }

  if (property.type === 'files') {
    const items = Array.isArray(val) ? val : [];
    return (
      <div className="relative">
        <button
          type="button"
          onClick={() => setPickerOpen((o) => !o)}
          className="w-full flex flex-wrap gap-1 items-center text-left min-h-[26px]"
        >
          {items.length === 0 ? (
            <span className="inline-flex items-center gap-1 text-xs text-[#5E574E]">
              <Paperclip className="w-3 h-3" /> Add file
            </span>
          ) : (
            items.map((entry, idx) => {
              const [label] = entry.split('|');
              return (
                <span
                  key={`${entry}_${idx}`}
                  className="px-1.5 py-0.5 rounded bg-[#EEF2FF] dark:bg-[#1E293B] text-[11px] font-semibold truncate max-w-[120px]"
                >
                  {label}
                </span>
              );
            })
          )}
        </button>
        {pickerOpen && (
          <div className="absolute left-0 top-full mt-1 z-40 w-64 bg-[#FFFDF8] dark:bg-[#1C1917] max-card rounded-xl p-2.5 space-y-2">
            {items.map((entry, idx) => {
              const [label, url] = entry.split('|');
              return (
                <div key={idx} className="flex items-center justify-between gap-1.5 text-xs">
                  {url && /^https?:\/\//i.test(url) ? (
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="truncate text-[#2446F5] underline flex-1"
                    >
                      {label}
                    </a>
                  ) : (
                    <span className="truncate flex-1">{label}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => onUpdateCell(items.filter((_, i) => i !== idx))}
                    aria-label="Remove attachment"
                    className="text-[#EA4C2B] p-0.5"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
            <input
              type="text"
              value={newFileLabel}
              onChange={(e) => setNewFileLabel(e.target.value)}
              placeholder="File label..."
              className="w-full px-2 py-1 text-xs rounded border border-[#181615]/30 bg-[#FAF5EA] dark:bg-[#141210]"
            />
            <input
              type="url"
              value={newFileUrl}
              onChange={(e) => setNewFileUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-2 py-1 text-xs rounded border border-[#181615]/30 bg-[#FAF5EA] dark:bg-[#141210]"
            />
            <div className="flex justify-between">
              <button
                type="button"
                onClick={() => {
                  if (!newFileLabel.trim()) return;
                  const entry = newFileUrl.trim()
                    ? `${newFileLabel.trim()}|${newFileUrl.trim()}`
                    : newFileLabel.trim();
                  onUpdateCell([...items, entry]);
                  setNewFileLabel('');
                  setNewFileUrl('');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#2446F5] text-white text-[11px] font-bold"
              >
                <Plus className="w-3 h-3" /> Add
              </button>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="text-[11px] font-bold px-2 py-1"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (property.type === 'date') {
    return (
      <input
        type="date"
        aria-label={property.name}
        value={typeof val === 'string' ? val : ''}
        onChange={(e) => onUpdateCell(e.target.value || null)}
        className="w-full bg-transparent text-xs font-mono tabular-nums text-[#181615] dark:text-[#F7F2E8] focus:outline-none"
      />
    );
  }

  if (property.type === 'date_range') {
    const range =
      val && typeof val === 'object' && 'start' in val
        ? val
        : { start: '', end: '' };
    return (
      <div className="flex items-center gap-1 text-[11px] font-mono tabular-nums">
        <input
          type="date"
          aria-label={`${property.name} start`}
          value={range.start}
          onChange={(e) => onUpdateCell({ start: e.target.value, end: range.end })}
          className="w-[104px] bg-transparent focus:outline-none"
        />
        <span>→</span>
        <input
          type="date"
          aria-label={`${property.name} end`}
          value={range.end}
          onChange={(e) => onUpdateCell({ start: range.start, end: e.target.value })}
          className="w-[104px] bg-transparent focus:outline-none"
        />
      </div>
    );
  }

  // Editable text-like cells: title, text, number, url, email, phone, person
  if (editing) {
    return (
      <input
        type={property.type === 'number' ? 'number' : property.type === 'email' ? 'email' : 'text'}
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commitTextLike}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commitTextLike();
          if (e.key === 'Escape') setEditing(false);
        }}
        className="w-full px-2 py-1 text-xs rounded bg-white dark:bg-[#141210] border-2 border-[#2446F5] focus:outline-none"
      />
    );
  }

  const display = formatCellDisplay(property, val);
  const strVal = typeof val === 'string' ? val : '';

  return (
    <div className="group/cell flex items-center justify-between gap-1.5 min-h-[26px] w-full">
      <button
        type="button"
        onClick={() => {
          setDraft(val === null || val === undefined ? '' : String(val));
          setEditing(true);
        }}
        className={`flex-1 min-w-0 text-left truncate text-xs py-0.5 ${
          property.type === 'title'
            ? 'font-bold text-[#181615] dark:text-white'
            : property.type === 'number'
              ? 'font-mono tabular-nums'
              : 'text-[#181615] dark:text-[#F7F2E8]'
        }`}
      >
        {display || <span className="text-[#5E574E]/50 dark:text-[#A9A094]/50">—</span>}
      </button>

      {property.type === 'title' && onOpenPeek && (
        <button
          type="button"
          onClick={onOpenPeek}
          className="opacity-0 group-hover/cell:opacity-100 focus:opacity-100 px-1.5 py-0.5 rounded bg-[#FAF5EA] dark:bg-[#26221E] border border-[#181615]/30 text-[10px] font-bold shrink-0"
        >
          Open
        </button>
      )}
      {property.type === 'url' && /^https?:\/\//i.test(strVal) && (
        <a
          href={strVal}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Open URL"
          className="text-[#2446F5] p-0.5 shrink-0"
        >
          <ExternalLink className="w-3 h-3" />
        </a>
      )}
      {property.type === 'email' && strVal.includes('@') && (
        <a href={`mailto:${strVal}`} aria-label="Send email" className="text-[#2446F5] p-0.5 shrink-0">
          <Mail className="w-3 h-3" />
        </a>
      )}
      {property.type === 'phone' && strVal && (
        <a href={`tel:${strVal}`} aria-label="Call phone" className="text-[#0E8A5E] p-0.5 shrink-0">
          <Phone className="w-3 h-3" />
        </a>
      )}
    </div>
  );
}
