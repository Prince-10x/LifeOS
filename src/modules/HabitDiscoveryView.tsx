import React, { useMemo, useState } from 'react';
import { Heart, Plus, Search, X } from 'lucide-react';
import { HABIT_CATEGORIES, HABIT_COLLECTIONS, HABIT_TEMPLATES } from '../data/habitTemplates';
import { GOAL_CATEGORIES } from '../data/goalTemplates';
import { useLifeOS } from '../context/LifeOSContext';
import { createRecord, makeId } from '../services/lifeosService';
import type { DifficultyLevel, HabitFrequency, HabitTemplate, HabitTrackingType } from '../types/lifeos';
import { filterHabitTemplates, toDateKey } from '../utils/lifeosLogic';
import { MAX_JEWEL_WASHES } from '../utils/themeStyles';

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function HabitDiscoveryView() {
  const { user, goals, favouriteHabitIds, toggleFavouriteHabit, preferences, notify, setActiveModule } =
    useLifeOS();

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [collection, setCollection] = useState('All');
  const [difficulty, setDifficulty] = useState('All');
  const [frequency, setFrequency] = useState('All');
  const [trackingType, setTrackingType] = useState('All');
  const [maxMinutes, setMaxMinutes] = useState<number | null>(null);
  const [goalCategoryFilter, setGoalCategoryFilter] = useState('All');
  const [recentIds, setRecentIds] = useState<string[]>([]);

  const [selectedTemplate, setSelectedTemplate] = useState<HabitTemplate | null>(null);
  const [detailOnly, setDetailOnly] = useState(false);

  // Editable form state when configuring a habit
  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formCategory, setFormCategory] = useState('');
  const [formFrequency, setFormFrequency] = useState<HabitFrequency>('daily');
  const [formWeekdays, setFormWeekdays] = useState<number[]>([1, 3, 5]);
  const [formTrackingType, setFormTrackingType] = useState<HabitTrackingType>('boolean');
  const [formTarget, setFormTarget] = useState(1);
  const [formDuration, setFormDuration] = useState(15);
  const [formUnit, setFormUnit] = useState('min');
  const [formReminder, setFormReminder] = useState('08:00');
  const [formStartDate, setFormStartDate] = useState(toDateKey());
  const [formDifficulty, setFormDifficulty] = useState<DifficultyLevel>('Beginner');
  const [formLinkedGoalId, setFormLinkedGoalId] = useState('');
  const [saving, setSaving] = useState(false);

  const filteredTemplates = useMemo(() => {
    const base = filterHabitTemplates(HABIT_TEMPLATES, {
      search,
      category,
      collection,
      difficulty,
      frequency,
      trackingType,
      maxMinutes,
      favouriteIds: favouriteHabitIds,
      recentIds,
    });
    if (goalCategoryFilter !== 'All') {
      return base.filter((t) => t.relatedGoalCategory === goalCategoryFilter);
    }
    return base;
  }, [
    search,
    category,
    collection,
    difficulty,
    frequency,
    trackingType,
    maxMinutes,
    favouriteHabitIds,
    recentIds,
    goalCategoryFilter,
  ]);

  function openTemplate(t: HabitTemplate, viewDetailsFirst: boolean) {
    setRecentIds((prev) => [t.id, ...prev.filter((id) => id !== t.id)].slice(0, 20));
    setSelectedTemplate(t);
    setDetailOnly(viewDetailsFirst);
    setFormName(t.name);
    setFormDesc(t.description);
    setFormCategory(t.category);
    setFormFrequency(t.recommendedFrequency);
    setFormWeekdays(t.recommendedWeekdays ?? [1, 3, 5]);
    setFormTrackingType(t.trackingType);
    setFormTarget(t.targetValue);
    setFormDuration(t.suggestedDuration);
    setFormUnit(t.measurementUnit);
    setFormReminder(t.recommendedReminders);
    setFormStartDate(toDateKey());
    setFormDifficulty(t.difficulty);
    setFormLinkedGoalId('');
  }

  async function handleSavePersonalHabit(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !selectedTemplate) return;
    setSaving(true);
    try {
      await createRecord(user.uid, 'habits', makeId('hab'), {
        templateId: selectedTemplate.id,
        name: formName.trim() || selectedTemplate.name,
        description: formDesc.trim(),
        category: formCategory,
        color: selectedTemplate.color || preferences.accentColor || '#2563eb',
        difficulty: formDifficulty,
        frequency: formFrequency,
        weekdays: formFrequency === 'custom' || formFrequency === 'weekly' ? formWeekdays : [],
        targetValue: Math.max(1, Number(formTarget) || 1),
        durationMinutes: Math.max(1, Number(formDuration) || 10),
        measurementUnit: formUnit.trim() || 'session',
        trackingType: formTrackingType,
        reminderTime: formReminder,
        startDate: formStartDate,
        status: 'active',
        linkedGoalId: formLinkedGoalId || undefined,
      });
      notify(`Added "${formName}" to your active Habits.`);
      setSelectedTemplate(null);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--neu-hairline)]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[var(--lifeos-ink)]">
            Discover Habits
          </h1>
          <p className="text-xs font-bold text-[#0E8A5E] dark:text-[#5CD6A9] mt-0.5 font-mono tabular-nums">
            {HABIT_TEMPLATES.length} curated templates across {HABIT_CATEGORIES.length} categories · Showing {filteredTemplates.length}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActiveModule('habits')}
          className="px-4 py-2 text-xs font-bold bg-[var(--neu-surface)] text-[var(--lifeos-ink)] max-btn rounded-xl whitespace-nowrap shrink-0"
        >
          View My Active Habits
        </button>
      </div>

      {/* Collection Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {HABIT_COLLECTIONS.map((col) => (
          <button
            key={col}
            type="button"
            onClick={() => setCollection(col)}
            className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition-all whitespace-nowrap shrink-0 ${
              collection === col
                ? 'bg-[#2446F5] text-white max-btn'
                : 'bg-[var(--neu-surface)] text-[var(--lifeos-muted)] hover:text-[var(--lifeos-ink)] max-card-flat'
            }`}
          >
            {col}
          </button>
        ))}
      </div>

      {/* Search & Multi-Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 p-4 max-card rounded-3xl bg-[var(--neu-surface)]">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-[var(--lifeos-muted)] absolute left-3 top-2.5" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by habit name, benefit, keyword..."
            aria-label="Search habit templates"
            className="w-full pl-9 pr-3 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] placeholder:text-[var(--lifeos-muted)] outline-none"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filter by category"
          className="px-2.5 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
        >
          <option value="All">All {HABIT_CATEGORIES.length} Categories</option>
          {HABIT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value)}
          aria-label="Filter by difficulty"
          className="px-2.5 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
        >
          <option value="All">Any Difficulty</option>
          <option value="Beginner">Beginner</option>
          <option value="Intermediate">Intermediate</option>
          <option value="Advanced">Advanced</option>
        </select>
        <select
          value={maxMinutes ?? ''}
          onChange={(e) => setMaxMinutes(e.target.value ? Number(e.target.value) : null)}
          aria-label="Filter by time required"
          className="px-2.5 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
        >
          <option value="">Any Duration</option>
          <option value="10">Up to 10 min</option>
          <option value="20">Up to 20 min</option>
          <option value="30">Up to 30 min</option>
          <option value="60">Up to 60 min</option>
        </select>
        <div className="flex gap-2">
          <select
            value={trackingType}
            onChange={(e) => setTrackingType(e.target.value)}
            aria-label="Filter by tracking type"
            className="flex-1 px-2.5 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
          >
            <option value="All">All Tracking</option>
            <option value="boolean">Boolean</option>
            <option value="numerical">Numerical</option>
            <option value="duration">Duration</option>
            <option value="quantity">Quantity</option>
          </select>
        </div>
        <select
          value={frequency}
          onChange={(e) => setFrequency(e.target.value)}
          aria-label="Filter by frequency"
          className="px-2.5 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
        >
          <option value="All">Any Frequency</option>
          <option value="daily">Daily</option>
          <option value="weekdays">Weekdays</option>
          <option value="weekly">Weekly</option>
          <option value="custom">Custom Days</option>
        </select>
        <select
          value={goalCategoryFilter}
          onChange={(e) => setGoalCategoryFilter(e.target.value)}
          aria-label="Filter by related goal"
          className="px-2.5 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
        >
          <option value="All">Any Related Goal</option>
          {GOAL_CATEGORIES.map((gc) => (
            <option key={gc} value={gc}>
              Goal: {gc}
            </option>
          ))}
        </select>
      </div>

      {/* Results Grid */}
      {filteredTemplates.length === 0 ? (
        <div className="max-card rounded-3xl p-10 text-center bg-[var(--neu-surface)]">
          <p className="font-display text-base font-bold text-[var(--lifeos-ink)]">No habit templates match those filters.</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setCategory('All');
              setCollection('All');
              setDifficulty('All');
              setFrequency('All');
              setTrackingType('All');
              setMaxMinutes(null);
              setGoalCategoryFilter('All');
            }}
            className="mt-3 px-4 py-2 text-xs font-bold text-white bg-[#2446F5] max-btn rounded-xl whitespace-nowrap shrink-0"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTemplates.map((t, idx) => {
            const isFav = favouriteHabitIds.has(t.id);
            const wash = MAX_JEWEL_WASHES[idx % MAX_JEWEL_WASHES.length];
            return (
              <article
                key={t.id}
                className="max-card max-card-interactive rounded-3xl bg-[var(--neu-surface)] flex flex-col justify-between overflow-hidden"
              >
                <div>
                  <div className={`${wash} px-4 py-2.5 border-b border-[var(--neu-hairline)] flex items-center justify-between gap-2`}>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--lifeos-ink)] truncate">
                      {t.category} · {t.difficulty} · {t.estimatedTimeRequired}
                    </p>
                    <button
                      type="button"
                      onClick={() => toggleFavouriteHabit(t.id)}
                      aria-label={isFav ? `Remove ${t.name} from favourites` : `Add ${t.name} to favourites`}
                      className={`p-1 rounded-lg ${isFav ? 'text-[#EA4C2B]' : 'text-[var(--lifeos-muted)] hover:text-[#EA4C2B]'}`}
                    >
                      <Heart className="w-4 h-4" fill={isFav ? 'currentColor' : 'none'} />
                    </button>
                  </div>
                  <div className="p-4 space-y-1.5">
                    <h2 className="font-display font-bold text-base text-[var(--lifeos-ink)]">
                      {t.name}
                    </h2>
                    <p className="text-xs text-[var(--lifeos-muted)] line-clamp-2">{t.description}</p>
                    <p className="text-[11px] font-medium text-[var(--lifeos-muted)] pt-1">
                      Benefits: {t.benefits.join(' · ')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 px-4 py-3 border-t border-[var(--neu-hairline)]">
                  <button
                    type="button"
                    onClick={() => openTemplate(t, true)}
                    className="flex-1 py-2 px-3 text-xs font-bold text-[var(--lifeos-ink)] bg-[var(--neu-surface)] max-btn rounded-xl whitespace-nowrap shrink-0"
                  >
                    View Details
                  </button>
                  <button
                    type="button"
                    onClick={() => openTemplate(t, false)}
                    className="flex-1 py-2 px-3 text-xs font-bold text-white bg-[#0E8A5E] hover:bg-[#0A6E4A] max-btn rounded-xl flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Habit
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Detail / Customize & Save Modal */}
      {selectedTemplate && (
        <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-label={`Configure ${selectedTemplate.name}`}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[var(--neu-surface)] max-card rounded-3xl"
          >
            <div className="flex items-start justify-between gap-4 px-6 py-4 bg-[#E7F8F0] dark:bg-[#12261D] border-b border-[var(--neu-hairline)]">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#0E8A5E] dark:text-[#5CD6A9]">
                  {selectedTemplate.category} · {selectedTemplate.trackingType} · {selectedTemplate.estimatedTimeRequired}
                </p>
                <h2 className="font-display text-lg font-extrabold text-[var(--lifeos-ink)] mt-0.5">
                  {selectedTemplate.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTemplate(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-xl bg-[var(--neu-surface)] text-[var(--lifeos-ink)] max-btn"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {detailOnly ? (
                <div className="space-y-4 text-xs">
                  <p className="text-sm font-medium text-[var(--lifeos-ink)]">{selectedTemplate.description}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl max-card-flat">
                    <div>
                      <p className="font-bold text-[var(--lifeos-ink)]">Benefits</p>
                      <p className="text-[var(--lifeos-muted)] mt-1">{selectedTemplate.benefits.join(' · ')}</p>
                    </div>
                    <div>
                      <p className="font-bold text-[var(--lifeos-ink)]">Beginner Instructions</p>
                      <p className="text-[var(--lifeos-muted)] mt-1">{selectedTemplate.beginnerInstructions}</p>
                    </div>
                    <div>
                      <p className="font-bold text-[var(--lifeos-ink)]">Suggested Progression</p>
                      <p className="text-[var(--lifeos-muted)] mt-1">{selectedTemplate.suggestedProgression}</p>
                    </div>
                    <div>
                      <p className="font-bold text-[var(--lifeos-ink)]">Recommended Reminder</p>
                      <p className="text-[var(--lifeos-muted)] mt-1">
                        {selectedTemplate.recommendedReminders} · Target {selectedTemplate.targetValue} {selectedTemplate.measurementUnit}
                      </p>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={() => setSelectedTemplate(null)}
                      className="px-4 py-2 text-xs font-bold bg-[var(--neu-surface)] text-[var(--lifeos-ink)] max-btn rounded-xl whitespace-nowrap shrink-0"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailOnly(false)}
                      className="px-4 py-2 text-xs font-bold text-white bg-[#0E8A5E] hover:bg-[#0A6E4A] max-btn rounded-xl whitespace-nowrap shrink-0"
                    >
                      Customize &amp; Add to My Habits
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSavePersonalHabit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Habit Name</label>
                      <input
                        type="text"
                        required
                        value={formName}
                        onChange={(e) => setFormName(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Category</label>
                      <select
                        value={formCategory}
                        onChange={(e) => setFormCategory(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
                      >
                        {HABIT_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Description</label>
                    <textarea
                      rows={2}
                      value={formDesc}
                      onChange={(e) => setFormDesc(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Frequency</label>
                      <select
                        value={formFrequency}
                        onChange={(e) => setFormFrequency(e.target.value as HabitFrequency)}
                        className="w-full px-2.5 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
                      >
                        <option value="daily">Daily</option>
                        <option value="weekdays">Weekdays</option>
                        <option value="weekly">Weekly</option>
                        <option value="custom">Custom Days</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Tracking Type</label>
                      <select
                        value={formTrackingType}
                        onChange={(e) => setFormTrackingType(e.target.value as HabitTrackingType)}
                        className="w-full px-2.5 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
                      >
                        <option value="boolean">Boolean</option>
                        <option value="numerical">Numerical</option>
                        <option value="duration">Duration</option>
                        <option value="quantity">Quantity</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Target</label>
                      <input
                        type="number"
                        min={1}
                        step="0.5"
                        value={formTarget}
                        onChange={(e) => setFormTarget(Number(e.target.value))}
                        className="w-full px-2.5 py-2 text-xs font-mono tabular-nums font-bold neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Unit</label>
                      <input
                        type="text"
                        value={formUnit}
                        onChange={(e) => setFormUnit(e.target.value)}
                        className="w-full px-2.5 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
                      />
                    </div>
                  </div>

                  {(formFrequency === 'custom' || formFrequency === 'weekly') && (
                    <div>
                      <p className="text-xs font-bold text-[var(--lifeos-ink)] mb-1.5">Active Days (unselected days are Rest Days)</p>
                      <div className="flex flex-wrap gap-1.5">
                        {WEEKDAY_LABELS.map((lbl, idx) => {
                          const active = formWeekdays.includes(idx);
                          return (
                            <button
                              key={lbl}
                              type="button"
                              onClick={() =>
                                setFormWeekdays((prev) =>
                                  prev.includes(idx) ? prev.filter((d) => d !== idx) : [...prev, idx].sort()
                                )
                              }
                              className={`px-2.5 py-1 text-xs font-bold rounded-xl transition-all ${
                                active
                                  ? 'bg-[#2446F5] text-white shadow-xs'
                                  : 'neu-inset text-[var(--lifeos-muted)]'
                              }`}
                            >
                              {lbl}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Est. Duration (min)</label>
                      <input
                        type="number"
                        min={1}
                        value={formDuration}
                        onChange={(e) => setFormDuration(Number(e.target.value))}
                        className="w-full px-2.5 py-2 text-xs font-mono tabular-nums font-bold neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Reminder</label>
                      <input
                        type="time"
                        value={formReminder}
                        onChange={(e) => setFormReminder(e.target.value)}
                        className="w-full px-2.5 py-2 text-xs font-mono tabular-nums font-bold neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Start Date</label>
                      <input
                        type="date"
                        value={formStartDate}
                        onChange={(e) => setFormStartDate(e.target.value)}
                        className="w-full px-2.5 py-2 text-xs font-mono tabular-nums font-bold neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Difficulty</label>
                      <select
                        value={formDifficulty}
                        onChange={(e) => setFormDifficulty(e.target.value as DifficultyLevel)}
                        className="w-full px-2.5 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
                      >
                        <option value="Beginner">Beginner</option>
                        <option value="Intermediate">Intermediate</option>
                        <option value="Advanced">Advanced</option>
                      </select>
                    </div>
                  </div>

                  {goals.length > 0 && (
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-[var(--lifeos-muted)] mb-1">Link to Goal (optional)</label>
                      <select
                        value={formLinkedGoalId}
                        onChange={(e) => setFormLinkedGoalId(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-medium neu-inset rounded-xl text-[var(--lifeos-ink)] outline-none"
                      >
                        <option value="">None</option>
                        {goals.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="flex justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setSelectedTemplate(null)}
                      className="px-4 py-2 text-xs font-bold bg-[var(--neu-surface)] text-[var(--lifeos-ink)] max-btn rounded-xl whitespace-nowrap shrink-0"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-5 py-2 text-xs font-bold text-white bg-[#0E8A5E] hover:bg-[#0A6E4A] max-btn rounded-xl disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      {saving ? 'Saving...' : 'Save Personal Habit'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
