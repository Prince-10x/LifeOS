import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, ShieldAlert, Sliders, Trash2, User } from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import {
  ALL_MODULES,
  deleteCollectionRecords,
  EXPORTABLE_COLLECTIONS,
  exportAllUserData,
} from '../services/lifeosService';
import type { ModuleId } from '../types/lifeos';
import { getMaxCardSurface, MAX_JEWEL_HEX, MAX_JEWEL_WASHES } from '../utils/themeStyles';

const ACCENT_PRESETS = [...MAX_JEWEL_HEX];

const MODULE_LABELS: Record<ModuleId, string> = {
  dashboard: 'Dashboard',
  workspace: 'Workspace',
  databases: 'Databases',
  knowledge: 'Knowledge Hub',
  forms: 'Forms',
  automations: 'Automations',
  'my-day': 'My Day',
  habits: 'Habits',
  'discover-habits': 'Discover Habits',
  goals: 'Goals',
  'discover-goals': 'Discover Goals',
  tasks: 'Tasks',
  projects: 'Projects',
  calendar: 'Calendar',
  routines: 'Routines',
  focus: 'Focus Timer',
  fitness: 'Fitness',
  learning: 'Learning',
  finance: 'Finance (INR)',
  notes: 'Notes',
  journal: 'Journal',
  'ai-assistant': 'AI Assistant',
  'daily-briefing': 'Daily Briefing',
  analytics: 'Analytics',
  notifications: 'Notifications',
  settings: 'Settings',
};

export function SettingsView() {
  const { user, profile, preferences, updatePrefs, updateProfile, notify } = useLifeOS();

  const [displayName, setDisplayName] = useState(profile?.displayName || user?.displayName || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [timezone, setTimezone] = useState(profile?.timezone || 'Asia/Kolkata');

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || user?.displayName || '');
      setBio(profile.bio || '');
      setTimezone(profile.timezone || 'Asia/Kolkata');
    }
  }, [profile, user?.displayName]);

  const [newCategory, setNewCategory] = useState('');
  const [newTag, setNewTag] = useState('');
  const [exporting, setExporting] = useState(false);

  const [purgeTarget, setPurgeTarget] = useState('tasks');
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetting, setResetting] = useState(false);

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateProfile({
      displayName: displayName.trim() || 'LifeOS Owner',
      bio: bio.trim(),
      timezone: timezone.trim() || 'Asia/Kolkata',
    });
    notify('Profile updated.');
  };

  const toggleModuleVisibility = async (mod: ModuleId) => {
    if (mod === 'settings' || mod === 'dashboard') return;
    const current = preferences.enabledModules || ALL_MODULES;
    const next = current.includes(mod) ? current.filter((m) => m !== mod) : [...current, mod];
    await updatePrefs({ enabledModules: next });
  };

  const handleExportJson = async () => {
    if (!user) return;
    setExporting(true);
    try {
      const data = await exportAllUserData(user.uid);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lifeos-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      notify('LifeOS data exported as JSON.');
    } finally {
      setExporting(false);
    }
  };

  const handlePurgeCollection = async () => {
    if (!user) return;
    const count = await deleteCollectionRecords(user.uid, purgeTarget);
    notify(`Deleted ${count} record(s) from ${purgeTarget}.`);
  };

  const handleFullReset = async () => {
    if (!user || resetConfirmText !== 'DELETE') return;
    setResetting(true);
    try {
      for (const col of EXPORTABLE_COLLECTIONS) {
        if (col === 'preferences' || col === 'dashboard_layouts') continue;
        await deleteCollectionRecords(user.uid, col);
      }
      setResetConfirmText('');
      notify('All personal workspace records cleared.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#181615] dark:text-[#FBF8F1]">
          Settings & Personalization
        </h1>
        <p className="text-sm text-[#575049] dark:text-[#C5BEB2] mt-1">
          Customize appearance, sidebar modules, categories, AI assistant behavior, and manage your cloud data.
        </p>
      </div>

      {/* Appearance & Theme */}
      <div className={`${cardSurface} rounded-2xl overflow-hidden`}>
        <div className={`${MAX_JEWEL_WASHES[0]} px-6 py-4 border-b-2 border-[#181615] dark:border-[#49423A] flex items-center gap-2`}>
          <Sliders className="h-4 w-4 text-[#2446F5] dark:text-[#93C5FD]" />
          <h2 className="font-display text-base font-extrabold text-[#181615] dark:text-[#FBF8F1]">
            Appearance & Layout
          </h2>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#575049] dark:text-[#C5BEB2] mb-1">
                Theme
              </label>
              <select
                value={preferences.theme}
                onChange={(e) => updatePrefs({ theme: e.target.value as typeof preferences.theme })}
                className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm text-[#181615] dark:text-[#FBF8F1] capitalize"
              >
                <option value="light">Light (Default)</option>
                <option value="dark">Dark</option>
                <option value="system">System</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#575049] dark:text-[#C5BEB2] mb-1">
                Density
              </label>
              <select
                value={preferences.density}
                onChange={(e) => updatePrefs({ density: e.target.value as typeof preferences.density })}
                className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm text-[#181615] dark:text-[#FBF8F1] capitalize"
              >
                <option value="comfortable">Comfortable</option>
                <option value="compact">Compact</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#575049] dark:text-[#C5BEB2] mb-1">
                Font Scale
              </label>
              <select
                value={preferences.fontSize}
                onChange={(e) => updatePrefs({ fontSize: e.target.value as typeof preferences.fontSize })}
                className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm text-[#181615] dark:text-[#FBF8F1] capitalize"
              >
                <option value="small">Small</option>
                <option value="medium">Medium</option>
                <option value="large">Large</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#575049] dark:text-[#C5BEB2] mb-1">
                Card Style
              </label>
              <select
                value={preferences.cardStyle}
                onChange={(e) => updatePrefs({ cardStyle: e.target.value as typeof preferences.cardStyle })}
                className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm text-[#181615] dark:text-[#FBF8F1] capitalize"
              >
                <option value="bordered">Bordered</option>
                <option value="elevated">Elevated</option>
                <option value="flat">Flat</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t-2 border-[#181615]/15 dark:border-[#49423A]">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#575049] dark:text-[#C5BEB2] mb-2">
                Accent Color
              </div>
              <div className="flex items-center gap-2.5">
                {ACCENT_PRESETS.map((hex) => (
                  <button
                    key={hex}
                    onClick={() => updatePrefs({ accentColor: hex })}
                    className={`h-8 w-8 rounded-full border-2 border-[#181615] dark:border-[#FBF8F1] transition-transform ${
                      preferences.accentColor === hex ? 'scale-110 shadow-[2px_2px_0px_#181615]' : 'opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={`Select accent color ${hex}`}
                  />
                ))}
                <input
                  type="color"
                  value={preferences.accentColor || '#2446F5'}
                  onChange={(e) => updatePrefs({ accentColor: e.target.value })}
                  className="h-8 w-10 rounded-lg border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] cursor-pointer"
                  title="Custom accent color"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#575049] dark:text-[#C5BEB2] mb-1">
                Default Landing View
              </label>
              <select
                value={preferences.defaultView}
                onChange={(e) => updatePrefs({ defaultView: e.target.value as ModuleId })}
                className="rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm text-[#181615] dark:text-[#FBF8F1]"
              >
                {ALL_MODULES.map((m) => (
                  <option key={m} value={m}>
                    {MODULE_LABELS[m]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Sidebar Module Visibility */}
      <div className={`${cardSurface} rounded-2xl p-6 space-y-4`}>
        <div>
          <h2 className="font-display text-base font-extrabold text-[#181615] dark:text-[#FBF8F1]">
            Sidebar Navigation Modules
          </h2>
          <p className="text-xs text-[#575049] dark:text-[#C5BEB2] mt-0.5">
            Toggle which modules appear in your sidebar. Dashboard and Settings always remain accessible.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
          {ALL_MODULES.map((mod) => {
            const enabled = (preferences.enabledModules || ALL_MODULES).includes(mod);
            const locked = mod === 'dashboard' || mod === 'settings';
            return (
              <label
                key={mod}
                className={`flex items-center gap-2 rounded-xl border-2 border-[#181615] dark:border-[#49423A] p-2.5 text-xs font-bold ${
                  locked
                    ? 'bg-[#FAF5EA]/60 dark:bg-[#141210]/60 opacity-60 cursor-not-allowed'
                    : enabled
                    ? `${MAX_JEWEL_WASHES[1]} cursor-pointer text-[#181615] dark:text-[#FBF8F1]`
                    : 'bg-[#FAF5EA] dark:bg-[#141210] cursor-pointer text-[#575049] dark:text-[#C5BEB2]'
                }`}
              >
                <input
                  type="checkbox"
                  disabled={locked}
                  checked={enabled}
                  onChange={() => toggleModuleVisibility(mod)}
                  className="h-4 w-4 accent-[#2446F5]"
                />
                <span>{MODULE_LABELS[mod]}</span>
              </label>
            );
          })}
        </div>
      </div>

      {/* Categories & Tags */}
      <div className={`${cardSurface} rounded-2xl p-6 grid grid-cols-1 md:grid-cols-2 gap-6`}>
        <div className="space-y-3">
          <h2 className="font-display text-base font-extrabold text-[#181615] dark:text-[#FBF8F1]">
            Custom Categories
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {(preferences.customCategories || []).map((cat) => (
              <span
                key={cat}
                className="inline-flex items-center gap-1.5 rounded-lg border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-2.5 py-1 text-xs font-bold text-[#181615] dark:text-[#FBF8F1]"
              >
                {cat}
                <button
                  onClick={() =>
                    updatePrefs({ customCategories: preferences.customCategories.filter((c) => c !== cat) })
                  }
                  className="text-[#575049] dark:text-[#C5BEB2] hover:text-[#EA4C2B]"
                  aria-label={`Remove category ${cat}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value)}
              placeholder="New category..."
              className="flex-1 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-1.5 text-xs text-[#181615] dark:text-[#FBF8F1]"
            />
            <button
              onClick={() => {
                const v = newCategory.trim();
                if (!v || preferences.customCategories.includes(v)) return;
                updatePrefs({ customCategories: [...preferences.customCategories, v] });
                setNewCategory('');
              }}
              className="max-btn rounded-xl bg-[#2446F5] px-3.5 py-1.5 text-xs font-bold text-white"
            >
              Add
            </button>
          </div>
        </div>

        <div className="space-y-3">
          <h2 className="font-display text-base font-extrabold text-[#181615] dark:text-[#FBF8F1]">
            Custom Tags
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {(preferences.customTags || []).map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1.5 rounded-lg border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-2.5 py-1 text-xs font-mono font-bold text-[#181615] dark:text-[#FBF8F1]"
              >
                #{tag}
                <button
                  onClick={() => updatePrefs({ customTags: preferences.customTags.filter((t) => t !== tag) })}
                  className="text-[#575049] dark:text-[#C5BEB2] hover:text-[#EA4C2B]"
                  aria-label={`Remove tag ${tag}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={newTag}
              onChange={(e) => setNewTag(e.target.value)}
              placeholder="New tag..."
              className="flex-1 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-1.5 text-xs text-[#181615] dark:text-[#FBF8F1]"
            />
            <button
              onClick={() => {
                const v = newTag.trim().replace(/^#/, '');
                if (!v || preferences.customTags.includes(v)) return;
                updatePrefs({ customTags: [...preferences.customTags, v] });
                setNewTag('');
              }}
              className="max-btn rounded-xl bg-[#2446F5] px-3.5 py-1.5 text-xs font-bold text-white"
            >
              Add
            </button>
          </div>
        </div>
      </div>

      {/* AI Assistant Configuration (Server-managed Key) */}
      <div className={`${cardSurface} rounded-2xl overflow-hidden`}>
        <div className={`${MAX_JEWEL_WASHES[4]} px-6 py-4 border-b-2 border-[#181615] dark:border-[#49423A]`}>
          <h2 className="font-display text-base font-extrabold text-[#181615] dark:text-[#FBF8F1]">
            AI Assistant Customization
          </h2>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#575049] dark:text-[#C5BEB2] mb-1">
                Assistant Name
              </label>
              <input
                value={preferences.assistantName}
                onChange={(e) => updatePrefs({ assistantName: e.target.value })}
                className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm text-[#181615] dark:text-[#FBF8F1]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#575049] dark:text-[#C5BEB2] mb-1">
                Gemini Model
              </label>
              <select
                value={preferences.aiModel || 'gemini-3.6-flash'}
                onChange={(e) => updatePrefs({ aiModel: e.target.value })}
                className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm text-[#181615] dark:text-[#FBF8F1]"
              >
                <option value="gemini-3.6-flash">gemini-3.6-flash (Recommended — Free & Fast)</option>
                <option value="gemini-3.5-flash">gemini-3.5-flash (Balanced)</option>
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Lightweight)</option>
                <option value="gemma-4-31b-it">gemma-4-31b-it (Open-Source Gemma 4)</option>
                <option value="gemini-4-hydrogen">gemini-4-hydrogen (Auto-Fallback if Busy)</option>
                <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (Auto-Fallback if Busy)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#575049] dark:text-[#C5BEB2] mb-1">
              Assistant Personality / Guidance Style
            </label>
            <input
              value={preferences.assistantPersonality}
              onChange={(e) => updatePrefs({ assistantPersonality: e.target.value })}
              className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm text-[#181615] dark:text-[#FBF8F1]"
            />
          </div>
          <label className="flex items-center gap-2.5 text-sm font-medium text-[#181615] dark:text-[#FBF8F1]">
            <input
              type="checkbox"
              checked={preferences.aiConfirmActions}
              onChange={(e) => updatePrefs({ aiConfirmActions: e.target.checked })}
              className="h-4 w-4 accent-[#7C2AE8]"
            />
            Require my confirmation before AI creates tasks, habits, goals, events, or notes
          </label>
          <p className="text-xs text-[#575049] dark:text-[#C5BEB2]">
            Gemini API authentication is handled securely server-side via environment Secrets (`GEMINI_API_KEY`).
          </p>
        </div>
      </div>

      {/* Owner Profile */}
      <form onSubmit={handleSaveProfile} className={`${cardSurface} rounded-2xl overflow-hidden`}>
        <div className={`${MAX_JEWEL_WASHES[2]} px-6 py-4 border-b-2 border-[#181615] dark:border-[#49423A] flex items-center gap-2`}>
          <User className="h-4 w-4 text-[#0E8A5E] dark:text-[#34D399]" />
          <h2 className="font-display text-base font-extrabold text-[#181615] dark:text-[#FBF8F1]">
            Owner Profile
          </h2>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#575049] dark:text-[#C5BEB2] mb-1">
                Display Name
              </label>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm text-[#181615] dark:text-[#FBF8F1]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-[#575049] dark:text-[#C5BEB2] mb-1">
                Timezone
              </label>
              <input
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm text-[#181615] dark:text-[#FBF8F1]"
              />
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-[#575049] dark:text-[#C5BEB2] mb-1">
              Personal Focus Bio
            </label>
            <input
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Your north-star focus or personal motto"
              className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm text-[#181615] dark:text-[#FBF8F1]"
            />
          </div>
          <button
            type="submit"
            className="max-btn rounded-xl bg-[#0E8A5E] px-4 py-2 text-sm font-bold text-white"
          >
            Save Profile
          </button>
        </div>
      </form>

      {/* Data Export & Danger Zone */}
      <div className={`${cardSurface} rounded-2xl overflow-hidden`}>
        <div className={`${MAX_JEWEL_WASHES[3]} px-6 py-4 border-b-2 border-[#181615] dark:border-[#49423A]`}>
          <h2 className="font-display text-base font-extrabold text-[#181615] dark:text-[#FBF8F1]">
            Data Portability & Danger Zone
          </h2>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-[#181615] dark:text-[#FBF8F1]">Export Everything</h3>
              <p className="text-xs text-[#575049] dark:text-[#C5BEB2]">
                Download every record in your LifeOS workspace as JSON.
              </p>
            </div>
            <button
              onClick={handleExportJson}
              disabled={exporting}
              className="max-btn inline-flex items-center gap-2 rounded-xl bg-[#FFFDF8] dark:bg-[#1C1917] px-4 py-2 text-sm font-bold text-[#181615] dark:text-[#FBF8F1] whitespace-nowrap"
            >
              {exporting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Export All Data (JSON)
            </button>
          </div>

          <div className="border-t-2 border-[#181615]/15 dark:border-[#49423A] pt-4 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-[#181615] dark:text-[#FBF8F1]">
              Selective Module Purge
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={purgeTarget}
                onChange={(e) => setPurgeTarget(e.target.value)}
                className="rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-xs text-[#181615] dark:text-[#FBF8F1]"
              >
                {EXPORTABLE_COLLECTIONS.filter((c) => c !== 'preferences' && c !== 'dashboard_layouts').map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <button
                onClick={handlePurgeCollection}
                className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[#FFFDF8] dark:bg-[#1C1917] px-3.5 py-2 text-xs font-bold text-[#EA4C2B]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Selected Collection Records
              </button>
            </div>
          </div>

          <div className="border-t-2 border-[#EA4C2B] pt-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#EA4C2B]">
              <ShieldAlert className="h-4 w-4" />
              Full Workspace Reset
            </div>
            <p className="text-xs text-[#575049] dark:text-[#C5BEB2]">
              Type <span className="font-mono font-bold text-[#181615] dark:text-[#FBF8F1]">DELETE</span> to permanently erase all personal records across all modules (keeps your account & preferences).
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
                placeholder="Type DELETE"
                className="rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-1.5 text-xs font-mono text-[#181615] dark:text-[#FBF8F1]"
              />
              <button
                disabled={resetConfirmText !== 'DELETE' || resetting}
                onClick={handleFullReset}
                className="max-btn rounded-xl bg-[#EA4C2B] px-4 py-1.5 text-xs font-bold text-white disabled:opacity-40"
              >
                {resetting ? 'Clearing...' : 'Erase Workspace Data'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
