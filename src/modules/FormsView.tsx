import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ClipboardList,
  Database,
  Download,
  Eye,
  Plus,
  Save,
  Send,
  Trash2,
  Wrench,
} from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { createRecord, deleteRecord, makeId, updateRecord } from '../services/lifeosService';
import {
  createDatabaseRecord,
  subscribeDatabaseProperties,
} from '../services/workspaceService';
import type {
  CustomForm,
  DatabaseProperty,
  FormFieldSchema,
  FormFieldType,
} from '../types/workspace';
import {
  exportSubmissionsToCsv,
  mapFormSubmissionToDatabaseValues,
  validateFormSubmission,
} from '../utils/workspaceLogic';
import { getMaxCardSurface, MAX_JEWEL_WASHES } from '../utils/themeStyles';

const FIELD_TYPES: { id: FormFieldType; label: string }[] = [
  { id: 'short_text', label: 'Short Text' },
  { id: 'long_text', label: 'Long Text' },
  { id: 'number', label: 'Number' },
  { id: 'date', label: 'Date' },
  { id: 'select', label: 'Select' },
  { id: 'multi_select', label: 'Multi-Select' },
  { id: 'checkbox', label: 'Checkbox' },
  { id: 'email', label: 'Email' },
  { id: 'file', label: 'File Upload' },
];

function mapDbPropTypeToFormField(type: DatabaseProperty['type']): FormFieldType {
  switch (type) {
    case 'number':
      return 'number';
    case 'date':
    case 'date_range':
      return 'date';
    case 'select':
    case 'status':
      return 'select';
    case 'multi_select':
      return 'multi_select';
    case 'checkbox':
      return 'checkbox';
    case 'email':
      return 'email';
    case 'files':
      return 'file';
    default:
      return 'short_text';
  }
}

export function FormsView() {
  const {
    user,
    preferences,
    customForms,
    formSubmissions,
    customDatabases,
    runAutomationsForTrigger,
    notify,
  } = useLifeOS();

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const [selectedFormId, setSelectedFormId] = useState<string | null>(null);
  const [tab, setTab] = useState<'builder' | 'preview' | 'submissions'>('builder');

  // Editable form draft state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [databaseId, setDatabaseId] = useState<string>('');
  const [isPublished, setIsPublished] = useState(true);
  const [successMessage, setSuccessMessage] = useState('Thank you! Your response has been saved.');
  const [fields, setFields] = useState<FormFieldSchema[]>([]);
  const [savingForm, setSavingForm] = useState(false);

  // Target DB properties for property mapping
  const [dbProperties, setDbProperties] = useState<DatabaseProperty[]>([]);

  // Live preview submission state
  const [fillValues, setFillValues] = useState<Record<string, unknown>>({});
  const [fillErrors, setFillErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);

  const activeForm = useMemo(
    () => customForms.find((f) => f.id === selectedFormId) || customForms[0] || null,
    [customForms, selectedFormId]
  );

  // Sync draft state when activeForm changes
  useEffect(() => {
    if (!activeForm) {
      setTitle('');
      setDescription('');
      setDatabaseId('');
      setIsPublished(true);
      setSuccessMessage('Thank you! Your response has been saved.');
      setFields([]);
      return;
    }
    setTitle(activeForm.title);
    setDescription(activeForm.description || '');
    setDatabaseId(activeForm.databaseId || '');
    setIsPublished(activeForm.isPublished);
    setSuccessMessage(activeForm.successMessage || 'Response recorded.');
    setFields(activeForm.fields || []);
    setFillValues({});
    setFillErrors({});
    setSubmittedNotice(null);
  }, [activeForm?.id]);

  // Subscribe to linked DB properties whenever databaseId changes
  useEffect(() => {
    if (!user || !databaseId) {
      setDbProperties([]);
      return;
    }
    return subscribeDatabaseProperties(user.uid, databaseId, setDbProperties);
  }, [user, databaseId]);

  const activeSubmissions = useMemo(
    () =>
      activeForm
        ? formSubmissions.filter((s) => s.formId === activeForm.id)
        : [],
    [formSubmissions, activeForm]
  );

  const handleCreateNewForm = async () => {
    if (!user) return;
    const id = makeId('frm');
    const firstDb = customDatabases.find((d) => !d.isDeleted && !d.isArchived);
    const defaultFields: FormFieldSchema[] = [
      { id: makeId('fld'), label: 'Title', type: 'short_text', required: true, placeholder: 'Enter title...' },
      { id: makeId('fld'), label: 'Notes', type: 'long_text', required: false, placeholder: 'Add details...' },
    ];
    await createRecord(user.uid, 'custom_forms', id, {
      title: `Intake Form ${customForms.length + 1}`,
      description: 'Collect structured responses directly into LifeOS.',
      databaseId: firstDb?.id || null,
      isPublished: true,
      successMessage: 'Thank you! Your submission was saved to LifeOS.',
      fields: defaultFields,
    });
    setSelectedFormId(id);
    setTab('builder');
    notify('Created new form.');
  };

  const handleSaveForm = async () => {
    if (!user || !activeForm) return;
    setSavingForm(true);
    try {
      await updateRecord(user.uid, 'custom_forms', activeForm.id, {
        title: title.trim().slice(0, 160) || 'Untitled Form',
        description: description.trim().slice(0, 800),
        databaseId: databaseId || null,
        isPublished,
        successMessage: successMessage.trim().slice(0, 400) || 'Submitted!',
        fields: fields.slice(0, 60),
      });
      notify('Form configuration saved.');
    } finally {
      setSavingForm(false);
    }
  };

  const handleSyncFieldsFromDatabase = () => {
    if (dbProperties.length === 0) {
      notify('Select a connected database with properties first.', 'error');
      return;
    }
    const synced: FormFieldSchema[] = [...dbProperties]
      .sort((a, b) => a.order - b.order)
      .filter((p) => !['created_time', 'last_edited_time', 'formula', 'rollup', 'button'].includes(p.type))
      .map((p) => ({
        id: makeId('fld'),
        label: p.name,
        type: mapDbPropTypeToFormField(p.type),
        required: p.type === 'title',
        options: p.config?.options?.map((o) => o.label),
        targetPropertyId: p.id,
      }));
    setFields(synced);
    notify(`Generated ${synced.length} mapped fields from database schema.`);
  };

  const handleAddField = () => {
    setFields((prev) => [
      ...prev,
      {
        id: makeId('fld'),
        label: `Question ${prev.length + 1}`,
        type: 'short_text',
        required: false,
        placeholder: '',
      },
    ]);
  };

  const moveField = (index: number, delta: -1 | 1) => {
    setFields((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeForm) return;
    const check = validateFormSubmission(fields, fillValues);
    setFillErrors(check.errors);
    if (!check.valid) {
      notify('Please fix the highlighted required fields.', 'error');
      return;
    }

    setSubmitting(true);
    setSubmittedNotice(null);
    try {
      let createdDbRecordId: string | null = null;
      if (databaseId) {
        const mappedValues = mapFormSubmissionToDatabaseValues(fields, fillValues, dbProperties);
        createdDbRecordId = await createDatabaseRecord(user.uid, databaseId, mappedValues, Date.now());
      }

      const cleanValues: Record<string, unknown> = {};
      for (const f of fields) {
        if (fillValues[f.id] !== undefined) cleanValues[f.id] = fillValues[f.id];
      }

      const subId = makeId('sub');
      await createRecord(
        user.uid,
        'form_submissions',
        subId,
        {
          formId: activeForm.id,
          formTitle: title || activeForm.title,
          databaseId: databaseId || null,
          databaseRecordId: createdDbRecordId,
          values: cleanValues,
          submittedAtIso: new Date().toISOString(),
        },
        { hasUpdatedAt: false }
      );

      if (databaseId) {
        runAutomationsForTrigger({
          triggerType: 'record_created',
          targetScope: 'database',
          targetDatabaseId: databaseId,
          payload: {
            recordId: createdDbRecordId,
            title: String(Object.values(cleanValues)[0] || activeForm.title),
            formTitle: activeForm.title,
          },
          sourceEventId: `sub_${subId}`,
        }).catch((err) => console.error('Form automation error', err));
      }

      setFillValues({});
      setSubmittedNotice(successMessage || 'Your submission has been saved.');
      notify('Form submission saved.');
    } finally {
      setSubmitting(false);
    }
  };

  const downloadBlob = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const activeDbList = useMemo(
    () => customDatabases.filter((d) => !d.isDeleted && !d.isArchived),
    [customDatabases]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--neu-hairline)]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--lifeos-ink)]">
            Forms &amp; Data Collection
          </h1>
          <p className="text-sm text-[var(--lifeos-muted)] mt-1">
            Build custom forms connected directly to your databases, capture responses, and export submission history.
          </p>
        </div>

        <button
          type="button"
          onClick={handleCreateNewForm}
          className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[#2446F5] px-4 py-2 text-xs font-bold text-white whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" /> New Form
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
        {/* Sidebar Forms List */}
        <div className={`${cardSurface} rounded-3xl p-4 space-y-2.5`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--lifeos-muted)] pb-2 border-b border-[var(--neu-hairline)]">
            Your Forms ({customForms.length})
          </div>
          {customForms.length === 0 ? (
            <p className="text-xs text-[var(--lifeos-muted)] py-4">
              Click &ldquo;New Form&rdquo; to create your first data intake form.
            </p>
          ) : (
            <div className="space-y-1.5">
              {customForms.map((f) => {
                const isSelected = activeForm?.id === f.id;
                const count = formSubmissions.filter((s) => s.formId === f.id).length;
                return (
                  <div
                    key={f.id}
                    className={`flex items-center justify-between rounded-2xl px-3 py-2.5 text-xs transition-all ${
                      isSelected
                        ? `${MAX_JEWEL_WASHES[0]} max-card-flat font-bold text-[var(--lifeos-ink)]`
                        : 'text-[var(--lifeos-muted)] hover:bg-[var(--neu-surface-alt)] hover:text-[var(--lifeos-ink)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedFormId(f.id)}
                      className="flex-1 text-left truncate"
                    >
                      <div className="text-[var(--lifeos-ink)]">{f.title}</div>
                      <div className="text-[10px] font-mono text-[var(--lifeos-muted)] tabular-nums">
                        {f.fields.length} fields · {count} responses
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${f.title}`}
                      onClick={() => user && deleteRecord(user.uid, 'custom_forms', f.id)}
                      className="text-[var(--lifeos-muted)] hover:text-[#EA4C2B] ml-2"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Main Panel */}
        <div className="lg:col-span-3 space-y-4">
          {!activeForm ? (
            <div className={`${cardSurface} rounded-3xl p-12 text-center space-y-3`}>
              <ClipboardList className="w-8 h-8 mx-auto text-[#2446F5]" />
              <h2 className="font-display text-lg font-extrabold text-[var(--lifeos-ink)]">No Form Selected</h2>
              <p className="text-xs text-[var(--lifeos-muted)]">
                Create a form to capture feedback, intake entries, daily check-ins, or expense logs directly into a database.
              </p>
              <button
                type="button"
                onClick={handleCreateNewForm}
                className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[#2446F5] px-4 py-2 text-xs font-bold text-white whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" /> Create First Form
              </button>
            </div>
          ) : (
            <div className={`${cardSurface} rounded-3xl p-5 space-y-5`}>
              {/* Sub-nav Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--neu-hairline)]">
                <div className="flex flex-wrap items-center gap-1 rounded-2xl neu-inset p-1">
                  {[
                    { id: 'builder' as const, label: 'Form Builder', icon: Wrench },
                    { id: 'preview' as const, label: 'Fill & Preview', icon: Eye },
                    { id: 'submissions' as const, label: `Submissions (${activeSubmissions.length})`, icon: ClipboardList },
                  ].map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTab(t.id)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 transition-all ${
                          tab === t.id
                            ? 'bg-[#2446F5] text-white shadow-xs'
                            : 'text-[var(--lifeos-muted)] hover:text-[var(--lifeos-ink)]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {t.label}
                      </button>
                    );
                  })}
                </div>

                {tab === 'builder' && (
                  <button
                    type="button"
                    disabled={savingForm}
                    onClick={handleSaveForm}
                    className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[#0E8A5E] px-4 py-2 text-xs font-bold text-white whitespace-nowrap shrink-0"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingForm ? 'Saving...' : 'Save Form'}
                  </button>
                )}
              </div>

              {tab === 'builder' && (
                <div className="space-y-5">
                  {/* Form Settings */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Form Title</label>
                      <input
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-semibold rounded-xl neu-inset text-[var(--lifeos-ink)] outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Target Database (Optional)</label>
                      <div className="flex gap-2">
                        <select
                          value={databaseId}
                          onChange={(e) => setDatabaseId(e.target.value)}
                          className="flex-1 px-3 py-2 text-xs font-semibold rounded-xl neu-inset text-[var(--lifeos-ink)] outline-none"
                        >
                          <option value="">Standalone Form (Submissions Log Only)</option>
                          {activeDbList.map((db) => (
                            <option key={db.id} value={db.id}>
                              {db.name}
                            </option>
                          ))}
                        </select>
                        {databaseId && (
                          <button
                            type="button"
                            onClick={handleSyncFieldsFromDatabase}
                            title="Import fields from connected database schema"
                            className="max-btn px-3 py-2 rounded-xl bg-[var(--neu-surface)] text-[var(--lifeos-ink)] text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            <Database className="w-3.5 h-3.5 text-[#2446F5]" /> Sync
                          </button>
                        )}
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Description</label>
                      <input
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-xl neu-inset text-[var(--lifeos-ink)] outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Success Message</label>
                      <input
                        value={successMessage}
                        onChange={(e) => setSuccessMessage(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-xl neu-inset text-[var(--lifeos-ink)] outline-none"
                      />
                    </div>
                  </div>

                  {/* Fields List */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold uppercase tracking-wider">
                        Form Fields ({fields.length})
                      </span>
                      <button
                        type="button"
                        onClick={handleAddField}
                        className="max-btn inline-flex items-center gap-1 rounded-xl bg-[#2446F5] px-3 py-1.5 text-xs font-bold text-white"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Field
                      </button>
                    </div>

                    {fields.map((fld, idx) => (
                      <div
                        key={fld.id}
                        className="rounded-2xl max-card-flat p-3.5 space-y-2.5"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                          <div className="sm:col-span-4">
                            <input
                              value={fld.label}
                              onChange={(e) =>
                                setFields((prev) =>
                                  prev.map((x) => (x.id === fld.id ? { ...x, label: e.target.value } : x))
                                )
                              }
                              placeholder="Field label"
                              className="w-full px-2.5 py-1.5 text-xs font-bold rounded-xl neu-inset text-[var(--lifeos-ink)] outline-none"
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <select
                              value={fld.type}
                              onChange={(e) =>
                                setFields((prev) =>
                                  prev.map((x) =>
                                    x.id === fld.id ? { ...x, type: e.target.value as FormFieldType } : x
                                  )
                                )
                              }
                              className="w-full px-2.5 py-1.5 text-xs font-semibold rounded-xl neu-inset text-[var(--lifeos-ink)] outline-none"
                            >
                              {FIELD_TYPES.map((ft) => (
                                <option key={ft.id} value={ft.id}>
                                  {ft.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          {databaseId && (
                            <div className="sm:col-span-3">
                              <select
                                value={fld.targetPropertyId || ''}
                                onChange={(e) =>
                                  setFields((prev) =>
                                    prev.map((x) =>
                                      x.id === fld.id ? { ...x, targetPropertyId: e.target.value || undefined } : x
                                    )
                                  )
                                }
                                className="w-full px-2 py-1.5 text-xs rounded-xl neu-inset text-[var(--lifeos-ink)] outline-none"
                              >
                                <option value="">Map DB column...</option>
                                {dbProperties.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    → {p.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                          <div className={`${databaseId ? 'sm:col-span-2' : 'sm:col-span-5'} flex items-center justify-end gap-1.5`}>
                            <label className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--lifeos-ink)]">
                              <input
                                type="checkbox"
                                checked={fld.required}
                                onChange={(e) =>
                                  setFields((prev) =>
                                    prev.map((x) => (x.id === fld.id ? { ...x, required: e.target.checked } : x))
                                  )
                                }
                              />
                              Req
                            </label>
                            <button type="button" onClick={() => moveField(idx, -1)} className="p-1 rounded-lg hover:bg-[var(--neu-surface-alt)] text-[var(--lifeos-muted)]">
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button type="button" onClick={() => moveField(idx, 1)} className="p-1 rounded-lg hover:bg-[var(--neu-surface-alt)] text-[var(--lifeos-muted)]">
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setFields((prev) => prev.filter((x) => x.id !== fld.id))}
                              className="p-1 text-[#EA4C2B]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {(fld.type === 'select' || fld.type === 'multi_select') && (
                          <input
                            value={(fld.options || []).join(', ')}
                            onChange={(e) =>
                              setFields((prev) =>
                                prev.map((x) =>
                                  x.id === fld.id
                                    ? {
                                        ...x,
                                        options: e.target.value
                                          .split(',')
                                          .map((s) => s.trim())
                                          .filter(Boolean),
                                      }
                                    : x
                                )
                              )
                            }
                            placeholder="Options separated by commas (e.g. Option A, Option B, Option C)"
                            className="w-full px-2.5 py-1.5 text-xs rounded-xl neu-inset text-[var(--lifeos-ink)] outline-none"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'preview' && (
                <form onSubmit={handleSubmitForm} className="max-w-xl mx-auto space-y-4 py-2">
                  <div>
                    <h2 className="font-display text-xl font-extrabold text-[var(--lifeos-ink)]">{title}</h2>
                    {description && <p className="text-xs text-[var(--lifeos-muted)] mt-1">{description}</p>}
                  </div>

                  {submittedNotice && (
                    <div className={`rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[2]} p-4 flex items-center gap-2.5 text-xs font-bold text-[#0E8A5E] dark:text-[#34D399]`}>
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{submittedNotice}</span>
                    </div>
                  )}

                  {fields.map((fld) => {
                    const val = fillValues[fld.id];
                    const err = fillErrors[fld.id];
                    return (
                      <div key={fld.id} className="space-y-1">
                        <label className="block text-xs font-bold text-[var(--lifeos-ink)]">
                          {fld.label}
                          {fld.required && <span className="text-[#EA4C2B] ml-1">*</span>}
                        </label>

                        {fld.type === 'long_text' ? (
                          <textarea
                            rows={3}
                            value={String(val ?? '')}
                            onChange={(e) => setFillValues((p) => ({ ...p, [fld.id]: e.target.value }))}
                            className="w-full px-3 py-2 text-xs rounded-xl neu-inset text-[var(--lifeos-ink)] outline-none"
                          />
                        ) : fld.type === 'select' ? (
                          <select
                            value={String(val ?? '')}
                            onChange={(e) => setFillValues((p) => ({ ...p, [fld.id]: e.target.value }))}
                            className="w-full px-3 py-2 text-xs rounded-xl neu-inset text-[var(--lifeos-ink)] outline-none"
                          >
                            <option value="">Select an option...</option>
                            {(fld.options || []).map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        ) : fld.type === 'multi_select' ? (
                          <div className="flex flex-wrap gap-2">
                            {(fld.options || []).map((opt) => {
                              const arr = Array.isArray(val) ? (val as string[]) : [];
                              const checked = arr.includes(opt);
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() => {
                                    const next = checked ? arr.filter((x) => x !== opt) : [...arr, opt];
                                    setFillValues((p) => ({ ...p, [fld.id]: next }));
                                  }}
                                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                                    checked
                                      ? 'bg-[#2446F5] text-white shadow-xs'
                                      : 'max-card-flat text-[var(--lifeos-ink)]'
                                  }`}
                                >
                                  {opt}
                                </button>
                              );
                            })}
                          </div>
                        ) : fld.type === 'checkbox' ? (
                          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--lifeos-ink)]">
                            <input
                              type="checkbox"
                              checked={Boolean(val)}
                              onChange={(e) => setFillValues((p) => ({ ...p, [fld.id]: e.target.checked }))}
                            />
                            Yes / Confirm
                          </label>
                        ) : fld.type === 'file' ? (
                          <input
                            type="file"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              setFillValues((p) => ({
                                ...p,
                                [fld.id]: file ? { name: file.name, size: file.size, type: file.type } : null,
                              }));
                            }}
                            className="w-full text-xs text-[var(--lifeos-ink)]"
                          />
                        ) : (
                          <input
                            type={fld.type === 'number' ? 'number' : fld.type === 'date' ? 'date' : fld.type === 'email' ? 'email' : 'text'}
                            value={String(val ?? '')}
                            onChange={(e) => setFillValues((p) => ({ ...p, [fld.id]: e.target.value }))}
                            placeholder={fld.placeholder || ''}
                            className="w-full px-3 py-2 text-xs rounded-xl neu-inset text-[var(--lifeos-ink)] placeholder:text-[var(--lifeos-muted)] outline-none"
                          />
                        )}

                        {err && <p className="text-[11px] font-bold text-[#EA4C2B]">{err}</p>}
                      </div>
                    );
                  })}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="max-btn inline-flex items-center gap-2 rounded-xl bg-[#2446F5] px-5 py-2.5 text-xs font-bold text-white whitespace-nowrap shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {submitting ? 'Submitting...' : 'Submit Form'}
                  </button>
                </form>
              )}

              {tab === 'submissions' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)]">
                      Submission History ({activeSubmissions.length})
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={activeSubmissions.length === 0}
                        onClick={() =>
                          downloadBlob(
                            exportSubmissionsToCsv(fields, activeSubmissions),
                            `${title.replace(/\s+/g, '_').toLowerCase() || 'submissions'}.csv`,
                            'text/csv;charset=utf-8'
                          )
                        }
                        className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[var(--neu-surface)] px-3 py-1.5 text-xs font-bold text-[var(--lifeos-ink)] whitespace-nowrap shrink-0 disabled:opacity-40"
                      >
                        <Download className="w-3.5 h-3.5" /> Export CSV
                      </button>
                      <button
                        type="button"
                        disabled={activeSubmissions.length === 0}
                        onClick={() =>
                          downloadBlob(
                            JSON.stringify(activeSubmissions, null, 2),
                            `${title.replace(/\s+/g, '_').toLowerCase() || 'submissions'}.json`,
                            'application/json'
                          )
                        }
                        className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[var(--neu-surface)] px-3 py-1.5 text-xs font-bold text-[var(--lifeos-ink)] whitespace-nowrap shrink-0 disabled:opacity-40"
                      >
                        <Download className="w-3.5 h-3.5" /> Export JSON
                      </button>
                    </div>
                  </div>

                  {activeSubmissions.length === 0 ? (
                    <p className="text-xs text-[var(--lifeos-muted)] py-8 text-center">
                      No submissions recorded yet. Switch to &ldquo;Fill &amp; Preview&rdquo; to submit an entry.
                    </p>
                  ) : (
                    <div className="overflow-x-auto rounded-2xl max-card-flat">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-[var(--neu-surface-alt)] border-b border-[var(--neu-hairline)] text-[var(--lifeos-ink)]">
                          <tr>
                            <th className="px-3 py-2.5 font-bold">Submitted</th>
                            {fields.map((f) => (
                              <th key={f.id} className="px-3 py-2.5 font-bold">
                                {f.label}
                              </th>
                            ))}
                            <th className="px-3 py-2.5 font-bold text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--neu-hairline)] text-[var(--lifeos-ink)]">
                          {activeSubmissions.map((sub) => (
                            <tr key={sub.id} className="hover:bg-[var(--neu-surface-alt)]/50">
                              <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap tabular-nums text-[var(--lifeos-muted)]">
                                {new Date(sub.submittedAtIso).toLocaleString()}
                              </td>
                              {fields.map((f) => {
                                const v = sub.values[f.id];
                                const disp =
                                  v && typeof v === 'object' && !Array.isArray(v) && 'name' in (v as Record<string, unknown>)
                                    ? String((v as { name: string }).name)
                                    : Array.isArray(v)
                                      ? v.join(', ')
                                      : String(v ?? '—');
                                return (
                                  <td key={f.id} className="px-3 py-2">
                                    {disp}
                                  </td>
                                );
                              })}
                              <td className="px-3 py-2 text-right">
                                <button
                                  type="button"
                                  onClick={() => user && deleteRecord(user.uid, 'form_submissions', sub.id)}
                                  className="text-[#EA4C2B] p-1"
                                  aria-label="Delete submission"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
