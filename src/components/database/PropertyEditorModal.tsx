import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import type {
  ButtonActionType,
  CustomDatabase,
  DatabaseProperty,
  DatabasePropertyType,
  NumberFormat,
  RollupAggregation,
  SelectOption,
} from '../../types/workspace';
import { makeId } from '../../services/lifeosService';

export const ALL_PROPERTY_TYPES: { type: DatabasePropertyType; label: string }[] = [
  { type: 'title', label: 'Title' },
  { type: 'text', label: 'Text' },
  { type: 'number', label: 'Number' },
  { type: 'select', label: 'Select' },
  { type: 'multi_select', label: 'Multi-select' },
  { type: 'status', label: 'Status' },
  { type: 'date', label: 'Date' },
  { type: 'date_range', label: 'Date Range' },
  { type: 'checkbox', label: 'Checkbox' },
  { type: 'url', label: 'URL' },
  { type: 'email', label: 'Email' },
  { type: 'phone', label: 'Phone' },
  { type: 'person', label: 'Person' },
  { type: 'files', label: 'Files & Media' },
  { type: 'created_time', label: 'Created Time' },
  { type: 'last_edited_time', label: 'Last Edited Time' },
  { type: 'formula', label: 'Formula' },
  { type: 'relation', label: 'Relation' },
  { type: 'rollup', label: 'Rollup' },
  { type: 'button', label: 'Button' },
];

const OPTION_COLORS: SelectOption['color'][] = [
  'slate',
  'blue',
  'emerald',
  'amber',
  'coral',
  'plum',
  'teal',
];

interface PropertyEditorModalProps {
  open: boolean;
  onClose: () => void;
  existing?: DatabaseProperty | null;
  allProperties: DatabaseProperty[];
  allDatabases: CustomDatabase[];
  currentDatabaseId: string;
  onSave: (payload: {
    name: string;
    type: DatabasePropertyType;
    width: number;
    visible: boolean;
    config: DatabaseProperty['config'];
  }) => Promise<void>;
  onDelete?: () => Promise<void>;
}

export function PropertyEditorModal({
  open,
  onClose,
  existing,
  allProperties,
  allDatabases,
  currentDatabaseId,
  onSave,
  onDelete,
}: PropertyEditorModalProps) {
  const [name, setName] = useState(existing?.name || '');
  const [type, setType] = useState<DatabasePropertyType>(existing?.type || 'text');
  const [width, setWidth] = useState(existing?.width || 160);
  const [visible, setVisible] = useState(existing?.visible ?? true);
  const [options, setOptions] = useState<SelectOption[]>(
    existing?.config?.options ?? [
      { id: makeId('opt'), label: 'Option 1', color: 'blue' },
      { id: makeId('opt'), label: 'Option 2', color: 'emerald' },
    ]
  );
  const [newOptLabel, setNewOptLabel] = useState('');
  const [newOptColor, setNewOptColor] = useState<SelectOption['color']>('blue');
  const [numberFormat, setNumberFormat] = useState<NumberFormat>(
    existing?.config?.numberFormat || 'number'
  );
  const [formulaExpression, setFormulaExpression] = useState(
    existing?.config?.formulaExpression || ''
  );
  const [relationDatabaseId, setRelationDatabaseId] = useState(
    existing?.config?.relationDatabaseId || ''
  );
  const [rollupRelationPropertyId, setRollupRelationPropertyId] = useState(
    existing?.config?.rollupRelationPropertyId || ''
  );
  const [rollupTargetPropertyId, setRollupTargetPropertyId] = useState(
    existing?.config?.rollupTargetPropertyId || ''
  );
  const [rollupAggregation, setRollupAggregation] = useState<RollupAggregation>(
    existing?.config?.rollupAggregation || 'count'
  );
  const [buttonLabel, setButtonLabel] = useState(existing?.config?.buttonLabel || 'Action');
  const [buttonAction, setButtonAction] = useState<ButtonActionType>(
    existing?.config?.buttonAction || 'toggle_checkbox'
  );
  const [buttonTargetPropertyId, setButtonTargetPropertyId] = useState(
    existing?.config?.buttonTargetPropertyId || ''
  );
  const [buttonValue, setButtonValue] = useState(existing?.config?.buttonValue || '');
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const relationProps = allProperties.filter((p) => p.type === 'relation');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const config: DatabaseProperty['config'] = {};
      if (type === 'select' || type === 'multi_select' || type === 'status') {
        config.options = options;
      } else if (type === 'number') {
        config.numberFormat = numberFormat;
      } else if (type === 'formula') {
        config.formulaExpression = formulaExpression;
      } else if (type === 'relation') {
        config.relationDatabaseId = relationDatabaseId;
      } else if (type === 'rollup') {
        config.rollupRelationPropertyId = rollupRelationPropertyId;
        config.rollupTargetPropertyId = rollupTargetPropertyId;
        config.rollupAggregation = rollupAggregation;
      } else if (type === 'button') {
        config.buttonLabel = buttonLabel.trim() || 'Run';
        config.buttonAction = buttonAction;
        if (buttonTargetPropertyId) config.buttonTargetPropertyId = buttonTargetPropertyId;
        if (buttonValue) config.buttonValue = buttonValue;
      }

      await onSave({
        name: name.trim(),
        type,
        width: Math.min(Math.max(Number(width) || 150, 60), 600),
        visible,
        config,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#181615]/60 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-label={existing ? 'Edit Database Property' : 'Add Database Property'}
        className="w-full max-w-lg bg-[#FFFDF8] dark:bg-[#1C1917] max-card rounded-2xl overflow-hidden max-h-[90vh] flex flex-col"
      >
        <div className="px-5 py-3.5 border-b-2 border-[#181615] dark:border-[#49423A] bg-[#FFF4D6] dark:bg-[#221D15] flex items-center justify-between">
          <h3 className="font-display font-bold text-base">
            {existing ? `Edit Property: ${existing.name}` : 'New Database Property'}
          </h3>
          <button type="button" onClick={onClose} aria-label="Close property modal" className="p-1 rounded-lg">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold uppercase tracking-wider mb-1">Property Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Priority, Budget, Due Date"
                className="w-full px-3 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
              />
            </div>

            <div>
              <label className="block font-bold uppercase tracking-wider mb-1">Property Type</label>
              <select
                value={type}
                disabled={existing?.type === 'title'}
                onChange={(e) => setType(e.target.value as DatabasePropertyType)}
                className="w-full px-3 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
              >
                {ALL_PROPERTY_TYPES.map((pt) => (
                  <option key={pt.type} value={pt.type}>
                    {pt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold uppercase tracking-wider mb-1">Column Width (px)</label>
              <input
                type="number"
                min={70}
                max={550}
                value={width}
                onChange={(e) => setWidth(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] font-mono tabular-nums"
              />
            </div>
            <label className="flex items-center gap-2 pt-5 font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={visible}
                onChange={(e) => setVisible(e.target.checked)}
                className="w-4 h-4 accent-[#2446F5]"
              />
              Visible in default layout
            </label>
          </div>

          {(type === 'select' || type === 'multi_select' || type === 'status') && (
            <div className="space-y-2 p-3 rounded-xl border-2 border-[#181615]/20 dark:border-[#49423A]">
              <p className="font-bold uppercase tracking-wider">Options</p>
              <div className="space-y-1.5">
                {options.map((opt) => (
                  <div key={opt.id} className="flex items-center gap-2">
                    <span className="flex-1 px-2.5 py-1 rounded-lg bg-[#FAF5EA] dark:bg-[#141210] border border-[#181615]/20 font-semibold">
                      {opt.label} ({opt.color})
                    </span>
                    <button
                      type="button"
                      onClick={() => setOptions(options.filter((o) => o.id !== opt.id))}
                      className="p-1 text-[#EA4C2B]"
                      aria-label={`Remove ${opt.label}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-1.5 pt-1">
                <input
                  type="text"
                  value={newOptLabel}
                  onChange={(e) => setNewOptLabel(e.target.value)}
                  placeholder="New option label..."
                  className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#181615]/30 bg-white dark:bg-[#141210]"
                />
                <select
                  value={newOptColor}
                  onChange={(e) => setNewOptColor(e.target.value as SelectOption['color'])}
                  className="px-2 py-1.5 rounded-lg border border-[#181615]/30 bg-white dark:bg-[#141210]"
                >
                  {OPTION_COLORS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    if (!newOptLabel.trim()) return;
                    setOptions([...options, { id: makeId('opt'), label: newOptLabel.trim(), color: newOptColor }]);
                    setNewOptLabel('');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-[#2446F5] text-white font-bold flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" /> Add
                </button>
              </div>
            </div>
          )}

          {type === 'number' && (
            <div>
              <label className="block font-bold uppercase tracking-wider mb-1">Number Format</label>
              <select
                value={numberFormat}
                onChange={(e) => setNumberFormat(e.target.value as NumberFormat)}
                className="w-full px-3 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
              >
                <option value="number">Plain Number</option>
                <option value="currency_inr">INR (₹)</option>
                <option value="currency_usd">USD ($)</option>
                <option value="percent">Percent (%)</option>
              </select>
            </div>
          )}

          {type === 'formula' && (
            <div>
              <label className="block font-bold uppercase tracking-wider mb-1">Formula Expression</label>
              <input
                type="text"
                value={formulaExpression}
                onChange={(e) => setFormulaExpression(e.target.value)}
                placeholder='e.g. prop("Hours") * prop("Rate") or if(prop("Done"), 100, 0)'
                className="w-full px-3 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] font-mono"
              />
              <p className="mt-1 text-[11px] text-[#5E574E] dark:text-[#A9A094]">
                Supports prop("Name"), +, -, *, /, %, ==, !=, &gt;, &lt;, if(), concat(), round(), abs(), min(), max(), len(), empty(), now(), daysBetween().
              </p>
            </div>
          )}

          {type === 'relation' && (
            <div>
              <label className="block font-bold uppercase tracking-wider mb-1">Target Database</label>
              <select
                value={relationDatabaseId}
                onChange={(e) => setRelationDatabaseId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
              >
                <option value="">Select database to link...</option>
                {allDatabases
                  .filter((d) => !d.isDeleted && d.id !== currentDatabaseId)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </select>
            </div>
          )}

          {type === 'rollup' && (
            <div className="space-y-3 p-3 rounded-xl border-2 border-[#181615]/20 dark:border-[#49423A]">
              <div>
                <label className="block font-bold uppercase tracking-wider mb-1">Relation Property</label>
                <select
                  value={rollupRelationPropertyId}
                  onChange={(e) => setRollupRelationPropertyId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
                >
                  <option value="">Select relation column...</option>
                  {relationProps.map((rp) => (
                    <option key={rp.id} value={rp.id}>
                      {rp.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold uppercase tracking-wider mb-1">Target Property ID (Optional)</label>
                  <input
                    type="text"
                    value={rollupTargetPropertyId}
                    onChange={(e) => setRollupTargetPropertyId(e.target.value)}
                    placeholder="Property ID in target DB"
                    className="w-full px-2.5 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase tracking-wider mb-1">Aggregation</label>
                  <select
                    value={rollupAggregation}
                    onChange={(e) => setRollupAggregation(e.target.value as RollupAggregation)}
                    className="w-full px-2.5 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
                  >
                    <option value="count">Count Linked</option>
                    <option value="count_values">Count Non-Empty</option>
                    <option value="sum">Sum</option>
                    <option value="avg">Average</option>
                    <option value="min">Min</option>
                    <option value="max">Max</option>
                    <option value="percent_complete">% Complete</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {type === 'button' && (
            <div className="space-y-3 p-3 rounded-xl border-2 border-[#181615]/20 dark:border-[#49423A]">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold uppercase tracking-wider mb-1">Button Label</label>
                  <input
                    type="text"
                    value={buttonLabel}
                    onChange={(e) => setButtonLabel(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase tracking-wider mb-1">Action</label>
                  <select
                    value={buttonAction}
                    onChange={(e) => setButtonAction(e.target.value as ButtonActionType)}
                    className="w-full px-2.5 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
                  >
                    <option value="toggle_checkbox">Toggle Checkbox</option>
                    <option value="increment_number">Increment Number (+1)</option>
                    <option value="set_status">Set Status/Select</option>
                    <option value="open_url">Open URL Field</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold uppercase tracking-wider mb-1">Target Column</label>
                  <select
                    value={buttonTargetPropertyId}
                    onChange={(e) => setButtonTargetPropertyId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
                  >
                    <option value="">Auto-detect</option>
                    {allProperties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.type})
                      </option>
                    ))}
                  </select>
                </div>
                {buttonAction === 'set_status' && (
                  <div>
                    <label className="block font-bold uppercase tracking-wider mb-1">Value to Set</label>
                    <input
                      type="text"
                      value={buttonValue}
                      onChange={(e) => setButtonValue(e.target.value)}
                      placeholder="e.g. Done"
                      className="w-full px-2.5 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-[#181615]/15 dark:border-[#49423A]">
            {existing && existing.type !== 'title' && onDelete ? (
              <button
                type="button"
                onClick={async () => {
                  await onDelete();
                  onClose();
                }}
                className="px-3 py-2 rounded-xl text-[#EA4C2B] font-bold hover:bg-[#FFEBE5] flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete Property
              </button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] font-bold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-[#2446F5] text-white font-bold max-btn"
              >
                {saving ? 'Saving...' : 'Save Property'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
