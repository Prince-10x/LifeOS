import React, { useMemo, useState } from 'react';
import {
  Activity,
  History,
  Play,
  Plus,
  Power,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { createRecord, deleteRecord, makeId, updateRecord } from '../services/lifeosService';
import type {
  AutomationActionType,
  AutomationCondition,
  AutomationConditionOp,
  AutomationRule,
  AutomationTriggerType,
} from '../types/workspace';
import { runManualAutomationTest } from '../utils/automationRunner';
import { getMaxCardSurface, MAX_JEWEL_WASHES } from '../utils/themeStyles';

const TRIGGERS: { id: AutomationTriggerType; label: string }[] = [
  { id: 'record_created', label: 'Record Created' },
  { id: 'record_updated', label: 'Record Updated' },
  { id: 'status_changed', label: 'Status Changed' },
  { id: 'habit_completed', label: 'Habit Completed' },
  { id: 'milestone_completed', label: 'Milestone Completed' },
  { id: 'deadline_approaching', label: 'Deadline Approaching' },
  { id: 'date_reached', label: 'Date Reached' },
  { id: 'scheduled_daily', label: 'Scheduled Daily' },
];

const ACTIONS: { id: AutomationActionType; label: string }[] = [
  { id: 'create_notification', label: 'Send Notification' },
  { id: 'create_task', label: 'Create Task' },
  { id: 'create_calendar_event', label: 'Create Calendar Event' },
  { id: 'change_status', label: 'Change Status' },
  { id: 'update_record', label: 'Update Record' },
  { id: 'run_ai_analysis', label: 'Run AI Analysis' },
];

const CONDITION_OPS: { id: AutomationConditionOp; label: string }[] = [
  { id: 'equals', label: 'Equals' },
  { id: 'not_equals', label: 'Not Equals' },
  { id: 'contains', label: 'Contains' },
  { id: 'gt', label: 'Greater Than' },
  { id: 'lt', label: 'Less Than' },
  { id: 'is_empty', label: 'Is Empty' },
  { id: 'is_not_empty', label: 'Is Not Empty' },
];

const STARTER_AUTOMATIONS = [
  {
    name: 'Task Completed Celebration & Follow-up',
    description: 'Send a notification whenever a high-priority task reaches Completed status.',
    triggerType: 'status_changed' as AutomationTriggerType,
    targetScope: 'tasks' as const,
    conditions: [
      { field: 'status', operator: 'equals' as AutomationConditionOp, value: 'Completed' },
      { field: 'priority', operator: 'equals' as AutomationConditionOp, value: 'High' },
    ],
    actionType: 'create_notification' as AutomationActionType,
    actionConfig: {
      title: 'High-priority milestone cleared!',
      message: 'Completed task: {{title}}',
    },
  },
  {
    name: 'Habit Streak Reinforcement',
    description: 'Log a motivating progress notification whenever a habit check-in completes.',
    triggerType: 'habit_completed' as AutomationTriggerType,
    targetScope: 'habits' as const,
    conditions: [],
    actionType: 'create_notification' as AutomationActionType,
    actionConfig: {
      title: 'Habit Completed: {{name}}',
      message: 'Great consistency in {{category}} on {{dateKey}}!',
    },
  },
  {
    name: 'New Form/DB Entry Review Task',
    description: 'Automatically create a follow-up review task whenever a database form submission arrives.',
    triggerType: 'record_created' as AutomationTriggerType,
    targetScope: 'database' as const,
    conditions: [],
    actionType: 'create_task' as AutomationActionType,
    actionConfig: {
      title: 'Review new entry: {{title}}',
      priority: 'Medium',
      category: 'Operations',
    },
  },
];

export function AutomationsView() {
  const {
    user,
    preferences,
    automations,
    automationLogs,
    customDatabases,
    notify,
  } = useLifeOS();

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const [tab, setTab] = useState<'rules' | 'logs'>('rules');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AutomationRule | null>(null);
  const [runningRuleId, setRunningRuleId] = useState<string | null>(null);

  // Rule form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [triggerType, setTriggerType] = useState<AutomationTriggerType>('status_changed');
  const [targetScope, setTargetScope] = useState<AutomationRule['targetScope']>('tasks');
  const [targetDatabaseId, setTargetDatabaseId] = useState<string>('');
  const [conditions, setConditions] = useState<AutomationCondition[]>([]);
  const [actionType, setActionType] = useState<AutomationActionType>('create_notification');
  const [actionTitle, setActionTitle] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [actionPriority, setActionPriority] = useState('Medium');
  const [actionStatus, setActionStatus] = useState('Completed');
  const [actionPrompt, setActionPrompt] = useState('');

  const activeDbList = useMemo(
    () => customDatabases.filter((d) => !d.isDeleted && !d.isArchived),
    [customDatabases]
  );

  const openModal = (rule?: AutomationRule) => {
    if (rule) {
      setEditing(rule);
      setName(rule.name);
      setDescription(rule.description || '');
      setTriggerType(rule.triggerType);
      setTargetScope(rule.targetScope);
      setTargetDatabaseId(rule.targetDatabaseId || '');
      setConditions(rule.conditions || []);
      setActionType(rule.actionType);
      setActionTitle(String(rule.actionConfig?.title || ''));
      setActionMessage(String(rule.actionConfig?.message || rule.actionConfig?.description || ''));
      setActionPriority(String(rule.actionConfig?.priority || 'Medium'));
      setActionStatus(String(rule.actionConfig?.status || 'Completed'));
      setActionPrompt(String(rule.actionConfig?.prompt || ''));
    } else {
      setEditing(null);
      setName('');
      setDescription('');
      setTriggerType('status_changed');
      setTargetScope('tasks');
      setTargetDatabaseId('');
      setConditions([]);
      setActionType('create_notification');
      setActionTitle('');
      setActionMessage('');
      setActionPriority('Medium');
      setActionStatus('Completed');
      setActionPrompt('');
    }
    setModalOpen(true);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !name.trim()) return;

    const actionConfig: Record<string, unknown> = {};
    if (actionTitle.trim()) actionConfig.title = actionTitle.trim();
    if (actionMessage.trim()) {
      actionConfig.message = actionMessage.trim();
      actionConfig.description = actionMessage.trim();
    }
    if (actionType === 'create_task') actionConfig.priority = actionPriority;
    if (actionType === 'change_status' || actionType === 'update_record') actionConfig.status = actionStatus;
    if (actionType === 'run_ai_analysis' && actionPrompt.trim()) actionConfig.prompt = actionPrompt.trim();

    const payload = {
      name: name.trim().slice(0, 160),
      description: description.trim().slice(0, 600),
      enabled: editing ? editing.enabled : true,
      triggerType,
      targetScope,
      targetDatabaseId: targetScope === 'database' && targetDatabaseId ? targetDatabaseId : null,
      conditions: conditions.slice(0, 20),
      actionType,
      actionConfig,
      runCount: editing ? editing.runCount : 0,
      ...(editing?.lastRunIso ? { lastRunIso: editing.lastRunIso } : {}),
    };

    if (editing) {
      await updateRecord(user.uid, 'automations', editing.id, payload);
      notify('Automation rule updated.');
    } else {
      await createRecord(user.uid, 'automations', makeId('aut'), payload);
      notify('Automation rule created.');
    }
    setModalOpen(false);
  };

  const handleInstallStarter = async (tpl: (typeof STARTER_AUTOMATIONS)[number]) => {
    if (!user) return;
    await createRecord(user.uid, 'automations', makeId('aut'), {
      name: tpl.name,
      description: tpl.description,
      enabled: true,
      triggerType: tpl.triggerType,
      targetScope: tpl.targetScope,
      targetDatabaseId: null,
      conditions: tpl.conditions,
      actionType: tpl.actionType,
      actionConfig: tpl.actionConfig,
      runCount: 0,
    });
    notify(`Installed automation: ${tpl.name}`);
  };

  const handleTestRun = async (rule: AutomationRule) => {
    if (!user) return;
    setRunningRuleId(rule.id);
    try {
      const res = await runManualAutomationTest(user.uid, rule);
      if (res.errors > 0) {
        notify('Automation test recorded an error. Check Execution Logs.', 'error');
      } else {
        notify(`Executed "${rule.name}" cleanly.`);
      }
    } finally {
      setRunningRuleId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#181615] dark:text-[#FBF8F1]">
            Automations &amp; Workflows
          </h1>
          <p className="text-sm text-[#575049] dark:text-[#C5BEB2] mt-1">
            Configure triggers, conditions, and actions with built-in loop prevention and execution logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] p-1">
            <button
              type="button"
              onClick={() => setTab('rules')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                tab === 'rules'
                  ? 'bg-[#F4A900] text-[#181615] border-2 border-[#181615] shadow-[2px_2px_0px_#181615]'
                  : 'text-[#575049] dark:text-[#C5BEB2] border-2 border-transparent'
              }`}
            >
              <Zap className="w-3.5 h-3.5" /> Rules ({automations.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('logs')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                tab === 'logs'
                  ? 'bg-[#F4A900] text-[#181615] border-2 border-[#181615] shadow-[2px_2px_0px_#181615]'
                  : 'text-[#575049] dark:text-[#C5BEB2] border-2 border-transparent'
              }`}
            >
              <History className="w-3.5 h-3.5" /> Execution Logs ({automationLogs.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => openModal()}
            className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[#2446F5] px-4 py-2 text-xs font-bold text-white whitespace-nowrap"
          >
            <Plus className="w-4 h-4" /> New Automation
          </button>
        </div>
      </div>

      {tab === 'rules' ? (
        <div className="space-y-6">
          {/* Starter Templates */}
          <div className={`${cardSurface} rounded-2xl p-4 space-y-3`}>
            <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider">
              <Sparkles className="w-4 h-4 text-[#7C2AE8]" /> Quick-Install Workflow Templates
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {STARTER_AUTOMATIONS.map((tpl, idx) => (
                <div
                  key={tpl.name}
                  className={`rounded-xl border-2 border-[#181615] dark:border-[#49423A] ${MAX_JEWEL_WASHES[idx % MAX_JEWEL_WASHES.length]} p-3.5 flex flex-col justify-between gap-2.5`}
                >
                  <div>
                    <div className="font-display font-bold text-xs">{tpl.name}</div>
                    <p className="text-[11px] text-[#575049] dark:text-[#C5BEB2] mt-1">{tpl.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleInstallStarter(tpl)}
                    className="max-btn self-start rounded-lg bg-[#FFFDF8] dark:bg-[#1C1917] px-3 py-1 text-[11px] font-bold"
                  >
                    + Add Workflow
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Active Rules */}
          {automations.length === 0 ? (
            <div className={`${cardSurface} rounded-2xl p-10 text-center space-y-2`}>
              <Activity className="w-7 h-7 mx-auto text-[#2446F5]" />
              <div className="font-display font-bold text-base">No custom workflows configured yet</div>
              <p className="text-xs text-[#575049] dark:text-[#C5BEB2]">
                Install a starter template above or create a custom trigger → condition → action rule.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {automations.map((rule) => (
                <div key={rule.id} className={`${cardSurface} rounded-2xl p-5 space-y-3.5`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase border border-[#181615] ${
                            rule.enabled ? 'bg-[#0E8A5E] text-white' : 'bg-[#FAF5EA] text-[#575049]'
                          }`}
                        >
                          {rule.enabled ? 'Active' : 'Paused'}
                        </span>
                        <span className="text-[11px] font-mono uppercase text-[#575049] dark:text-[#C5BEB2]">
                          {rule.targetScope}
                        </span>
                      </div>
                      <h2 className="font-display font-extrabold text-base mt-1">{rule.name}</h2>
                      {rule.description && (
                        <p className="text-xs text-[#575049] dark:text-[#C5BEB2] mt-0.5">{rule.description}</p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        user && updateRecord(user.uid, 'automations', rule.id, { enabled: !rule.enabled })
                      }
                      aria-label={rule.enabled ? 'Pause rule' : 'Enable rule'}
                      className={`p-2 rounded-xl border-2 border-[#181615] ${
                        rule.enabled ? 'bg-[#F4A900] text-[#181615]' : 'bg-[#FAF5EA] dark:bg-[#141210]'
                      }`}
                    >
                      <Power className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="rounded-xl border border-[#181615]/20 dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] p-3 text-xs space-y-1 font-mono">
                    <div>
                      <span className="font-bold text-[#2446F5]">WHEN:</span> {rule.triggerType}
                    </div>
                    {(rule.conditions || []).length > 0 && (
                      <div>
                        <span className="font-bold text-[#7C2AE8]">IF:</span>{' '}
                        {rule.conditions.map((c) => `${c.field} ${c.operator} ${c.value ?? ''}`).join(' AND ')}
                      </div>
                    )}
                    <div>
                      <span className="font-bold text-[#0E8A5E]">THEN:</span> {rule.actionType}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#181615]/10 dark:border-[#49423A] text-xs">
                    <span className="font-mono text-[11px] text-[#575049] dark:text-[#C5BEB2]">
                      Runs: {rule.runCount}
                      {rule.lastRunIso ? ` · Last: ${new Date(rule.lastRunIso).toLocaleString()}` : ''}
                    </span>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={runningRuleId === rule.id}
                        onClick={() => handleTestRun(rule)}
                        className="max-btn inline-flex items-center gap-1 rounded-lg bg-[#0E8A5E] px-3 py-1.5 text-xs font-bold text-white"
                      >
                        <Play className="w-3 h-3" />
                        {runningRuleId === rule.id ? 'Running...' : 'Test Run'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openModal(rule)}
                        className="px-3 py-1.5 rounded-lg border-2 border-[#181615]/30 text-xs font-bold"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => user && deleteRecord(user.uid, 'automations', rule.id)}
                        aria-label={`Delete ${rule.name}`}
                        className="p-1.5 text-[#EA4C2B]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Execution & Error Logs */
        <div className={`${cardSurface} rounded-2xl p-5`}>
          <h2 className="font-display text-base font-extrabold mb-3">Workflow Execution &amp; Error Logs</h2>
          {automationLogs.length === 0 ? (
            <p className="text-xs text-[#575049] dark:text-[#C5BEB2] py-8 text-center">
              No automation executions recorded yet. Complete a task/habit or click &ldquo;Test Run&rdquo; on any rule.
            </p>
          ) : (
            <div className="divide-y-2 divide-[#181615]/10 dark:divide-[#49423A]">
              {automationLogs.map((log) => (
                <div key={log.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-bold flex items-center gap-2">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono uppercase ${
                          log.status === 'success'
                            ? 'bg-[#E8F8F0] text-[#0E8A5E]'
                            : log.status === 'error'
                              ? 'bg-[#FFEBE5] text-[#B91C1C]'
                              : 'bg-[#FAF5EA] text-[#575049]'
                        }`}
                      >
                        {log.status}
                      </span>
                      <span>{log.automationName}</span>
                    </div>
                    <div className="text-[#575049] dark:text-[#C5BEB2] mt-0.5">{log.message}</div>
                  </div>
                  <div className="font-mono text-[11px] text-[#575049] dark:text-[#C5BEB2] text-right">
                    <div>
                      {log.triggerType} → {log.actionType}
                    </div>
                    <div>{new Date(log.executedAtIso).toLocaleString()}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Rule Builder Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-[#181615]/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-label={editing ? 'Edit Automation Rule' : 'New Automation Rule'}
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-[#FFFDF8] dark:bg-[#1C1917] max-card rounded-2xl"
          >
            <div className="flex items-center justify-between px-6 py-4 bg-[#FFF4D6] dark:bg-[#221D15] border-b-2 border-[#181615] dark:border-[#49423A]">
              <h2 className="font-display text-lg font-extrabold">
                {editing ? 'Edit Automation Rule' : 'Create Automation Rule'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg border-2 border-[#181615]"
                aria-label="Close automation modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRule} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Rule Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Notify on Urgent Task Completion"
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Description</label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Target Scope</label>
                  <select
                    value={targetScope}
                    onChange={(e) => setTargetScope(e.target.value as AutomationRule['targetScope'])}
                    className="w-full px-3 py-2 text-xs font-semibold rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
                  >
                    <option value="tasks">Tasks</option>
                    <option value="habits">Habits</option>
                    <option value="goals">Goals</option>
                    <option value="projects">Projects</option>
                    <option value="database">Custom Database</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Trigger Event</label>
                  <select
                    value={triggerType}
                    onChange={(e) => setTriggerType(e.target.value as AutomationTriggerType)}
                    className="w-full px-3 py-2 text-xs font-semibold rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
                  >
                    {TRIGGERS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {targetScope === 'database' && (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Specific Database (Optional)</label>
                  <select
                    value={targetDatabaseId}
                    onChange={(e) => setTargetDatabaseId(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-semibold rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
                  >
                    <option value="">Any Database</option>
                    {activeDbList.map((db) => (
                      <option key={db.id} value={db.id}>
                        {db.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Conditions */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider">Conditions (AND)</label>
                  <button
                    type="button"
                    onClick={() =>
                      setConditions((prev) => [...prev, { field: 'status', operator: 'equals', value: 'Completed' }])
                    }
                    className="text-xs font-bold text-[#2446F5] hover:underline"
                  >
                    + Add Condition
                  </button>
                </div>
                {conditions.map((cond, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <input
                      value={cond.field}
                      onChange={(e) =>
                        setConditions((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, field: e.target.value } : c))
                        )
                      }
                      placeholder="field (e.g. status)"
                      className="col-span-4 px-2 py-1.5 text-xs rounded-lg border border-[#181615]/30 bg-[#FAF5EA] dark:bg-[#141210]"
                    />
                    <select
                      value={cond.operator}
                      onChange={(e) =>
                        setConditions((prev) =>
                          prev.map((c, i) =>
                            i === idx ? { ...c, operator: e.target.value as AutomationConditionOp } : c
                          )
                        )
                      }
                      className="col-span-4 px-2 py-1.5 text-xs rounded-lg border border-[#181615]/30 bg-[#FAF5EA] dark:bg-[#141210]"
                    >
                      {CONDITION_OPS.map((op) => (
                        <option key={op.id} value={op.id}>
                          {op.label}
                        </option>
                      ))}
                    </select>
                    <input
                      value={cond.value || ''}
                      onChange={(e) =>
                        setConditions((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, value: e.target.value } : c))
                        )
                      }
                      placeholder="value"
                      className="col-span-3 px-2 py-1.5 text-xs rounded-lg border border-[#181615]/30 bg-[#FAF5EA] dark:bg-[#141210]"
                    />
                    <button
                      type="button"
                      onClick={() => setConditions((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 text-[#EA4C2B] flex justify-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Action */}
              <div className="space-y-3 pt-2 border-t border-[#181615]/15 dark:border-[#49423A]">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Action to Execute</label>
                  <select
                    value={actionType}
                    onChange={(e) => setActionType(e.target.value as AutomationActionType)}
                    className="w-full px-3 py-2 text-xs font-semibold rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
                  >
                    {ACTIONS.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </div>

                {actionType !== 'run_ai_analysis' && actionType !== 'change_status' && actionType !== 'update_record' && (
                  <>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider mb-1">
                        Title Template (supports {'{{title}}'} / {'{{name}}'})
                      </label>
                      <input
                        value={actionTitle}
                        onChange={(e) => setActionTitle(e.target.value)}
                        placeholder="e.g., Follow up on {{title}}"
                        className="w-full px-3 py-2 text-xs rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider mb-1">Message / Details</label>
                      <input
                        value={actionMessage}
                        onChange={(e) => setActionMessage(e.target.value)}
                        placeholder="Details..."
                        className="w-full px-3 py-2 text-xs rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
                      />
                    </div>
                  </>
                )}

                {actionType === 'create_task' && (
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider mb-1">Task Priority</label>
                    <select
                      value={actionPriority}
                      onChange={(e) => setActionPriority(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
                    >
                      <option value="Low">Low</option>
                      <option value="Medium">Medium</option>
                      <option value="High">High</option>
                      <option value="Urgent">Urgent</option>
                    </select>
                  </div>
                )}

                {(actionType === 'change_status' || actionType === 'update_record') && (
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider mb-1">Target Status</label>
                    <select
                      value={actionStatus}
                      onChange={(e) => setActionStatus(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
                    >
                      <option value="Not Started">Not Started</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Completed">Completed</option>
                    </select>
                  </div>
                )}

                {actionType === 'run_ai_analysis' && (
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider mb-1">AI Prompt Template</label>
                    <textarea
                      rows={2}
                      value={actionPrompt}
                      onChange={(e) => setActionPrompt(e.target.value)}
                      placeholder="Summarize next action step for {{title}}"
                      className="w-full px-3 py-2 text-xs rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210]"
                    />
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold rounded-xl border-2 border-[#181615] bg-[#FAF5EA] dark:bg-[#141210]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="max-btn px-5 py-2 text-xs font-bold rounded-xl bg-[#2446F5] text-white"
                >
                  Save Rule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
