import React, { useMemo, useState } from 'react';
import { ExternalLink, Globe, RefreshCw, Sparkles } from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { AiServiceError, fetchGroundedNewsFeed, generateDailyBriefing, GroundedNewsResponse, normalizeAiModel } from '../services/aiService';
import { createRecord, makeId } from '../services/lifeosService';
import { calculateFinanceSummary, getMonthKey, isHabitDueOnDate, isTaskOverdue, toDateKey } from '../utils/lifeosLogic';
import { getMaxCardSurface, MAX_JEWEL_WASHES } from '../utils/themeStyles';

const NEWS_TOPICS = ['AI', 'Technology', 'Education', 'Productivity', 'Career', 'Programming'];

export function DailyBriefingView() {
  const {
    user,
    preferences,
    briefings,
    tasks,
    habits,
    habitLogs,
    goals,
    calendarEvents,
    transactions,
    budgets,
    updatePrefs,
    notify,
  } = useLifeOS();

  const [generating, setGenerating] = useState(false);
  const [briefingError, setBriefingError] = useState<{ message: string; retryable: boolean } | null>(null);
  const [selectedTopics, setSelectedTopics] = useState<string[]>(
    preferences.newsTopics && preferences.newsTopics.length > 0 ? preferences.newsTopics : ['AI', 'Technology']
  );
  const [newsFeed, setNewsFeed] = useState<GroundedNewsResponse | null>(null);
  const [loadingNews, setLoadingNews] = useState(false);
  const [newsError, setNewsError] = useState<{ message: string; retryable: boolean } | null>(null);

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const latestBriefing = useMemo(
    () => [...briefings].sort((a, b) => b.dateKey.localeCompare(a.dateKey))[0] || null,
    [briefings]
  );

  const handleGenerateBriefing = async (overrideModel?: string) => {
    if (!user) return;
    setGenerating(true);
    setBriefingError(null);
    try {
      const todayKey = toDateKey();
      const finance = calculateFinanceSummary(transactions, budgets, getMonthKey());
      const dueHabits = habits.filter((h) => h.status === 'active' && isHabitDueOnDate(h, todayKey));
      const completedToday = dueHabits.filter((h) =>
        habitLogs.some((l) => l.habitId === h.id && l.dateKey === todayKey && l.completed)
      ).length;

      const snapshot = {
        dateKey: todayKey,
        tasksRemaining: tasks.filter((t) => !t.archived && t.status !== 'Completed').slice(0, 20).map((t) => ({
          title: t.title,
          priority: t.priority,
          dueDate: t.dueDate,
          overdue: isTaskOverdue(t, todayKey),
        })),
        habitsDueToday: dueHabits.length,
        habitsCompletedToday: completedToday,
        activeGoals: goals.filter((g) => g.status === 'active').map((g) => ({
          title: g.title,
          progress: g.progress,
          targetDate: g.targetDate,
        })),
        todaysSchedule: calendarEvents.filter((e) => e.date === todayKey),
        monthFinanceINR: {
          income: finance.totalIncome,
          expenses: finance.totalExpenses,
          budgetAlerts: finance.budgetStatuses.filter((b) => b.alertState !== 'normal').map((b) => ({
            category: b.budget.category,
            state: b.alertState,
          })),
        },
      };

      const { briefing } = await generateDailyBriefing({
        context: snapshot,
        model: normalizeAiModel(overrideModel ?? preferences.aiModel),
      });

      await createRecord(
        user.uid,
        'daily_briefings',
        makeId('brf'),
        {
          dateKey: todayKey,
          ...briefing,
        },
        { hasUpdatedAt: false }
      );
      notify('Daily briefing generated and saved.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate daily briefing.';
      const retryable = err instanceof AiServiceError ? err.retryable : true;
      setBriefingError({ message: msg, retryable });
      notify(msg, 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleFetchNews = async () => {
    setLoadingNews(true);
    setNewsError(null);
    try {
      const topics = selectedTopics.length > 0 ? selectedTopics : ['Technology'];
      const data = await fetchGroundedNewsFeed(topics);
      setNewsFeed(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load external news feed.';
      const retryable = err instanceof AiServiceError ? err.retryable : true;
      setNewsError({ message: msg, retryable });
    } finally {
      setLoadingNews(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--neu-hairline)]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--lifeos-ink)]">
            Daily Briefing &amp; Feed
          </h1>
          <p className="text-sm text-[#5C6678] dark:text-[#9AA6B8] mt-1">
            AI analysis of your personal LifeOS data, separated from external Google Search-grounded topic updates.
          </p>
        </div>
        <button
          onClick={() => handleGenerateBriefing()}
          disabled={generating}
          className="max-btn inline-flex items-center gap-2 rounded-xl bg-[#2446F5] px-4 py-2 text-sm font-bold text-white disabled:opacity-50 whitespace-nowrap"
        >
          <Sparkles className="h-4 w-4" />
          {generating ? 'Generating Briefing...' : 'Generate Today’s Briefing'}
        </button>
      </div>

      {/* Section 1: Personal LifeOS Briefing */}
      <div className={`${cardSurface} rounded-3xl overflow-hidden`}>
        <div className={`${MAX_JEWEL_WASHES[0]} px-6 py-4 border-b border-[var(--neu-hairline)]`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#2446F5] dark:text-[#93C5FD]">
            Personal LifeOS Analysis
          </div>
          <h2 className="font-display text-lg font-extrabold text-[var(--lifeos-ink)] mt-0.5">
            {latestBriefing ? `Briefing for ${latestBriefing.dateKey}` : 'No Briefing Generated Yet'}
          </h2>
        </div>

        <div className="p-6 space-y-5">
          {briefingError && (
            <div className={`rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[3]} p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]`}>
              <span>{briefingError.message}</span>
              {briefingError.retryable && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={generating}
                    onClick={() => handleGenerateBriefing()}
                    className="max-btn rounded-xl bg-[var(--neu-surface)] px-3 py-1 text-xs font-bold text-[var(--lifeos-ink)]"
                  >
                    Retry Briefing
                  </button>
                  {normalizeAiModel(preferences.aiModel) !== 'gemini-3.5-flash-lite' && (
                    <button
                      type="button"
                      disabled={generating}
                      onClick={async () => {
                        await updatePrefs({ aiModel: 'gemini-3.5-flash-lite' });
                        await handleGenerateBriefing('gemini-3.5-flash-lite');
                      }}
                      className="max-btn rounded-xl bg-[#2446F5] px-3 py-1 text-xs font-bold text-white"
                    >
                      Try Flash Lite
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {!latestBriefing ? (
            <p className="text-sm text-[#575049] dark:text-[#C5BEB2]">
              Click &ldquo;Generate Today’s Briefing&rdquo; to analyze your real tasks, schedule, habits, goals, and finances.
            </p>
          ) : (
            <div className="space-y-5">
              <p className="text-sm leading-relaxed text-[#181615] dark:text-[#FBF8F1] font-medium">
                {latestBriefing.summary}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className={`rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[1]} p-4`}>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--lifeos-ink)] mb-2">
                    Top Priorities
                  </h3>
                  <ul className="space-y-1.5 text-sm text-[var(--lifeos-ink)] list-disc pl-4">
                    {latestBriefing.topPriorities.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>

                <div className={`rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[3]} p-4`}>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--lifeos-ink)] mb-2">
                    Needs Attention
                  </h3>
                  {latestBriefing.attentionItems.length === 0 ? (
                    <p className="text-sm text-[#5C6678] dark:text-[#9AA6B8]">Nothing urgent flagged.</p>
                  ) : (
                    <ul className="space-y-1.5 text-sm text-[var(--lifeos-ink)] list-disc pl-4">
                      {latestBriefing.attentionItems.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div className={`rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[2]} p-4`}>
                  <div className="text-xs font-bold uppercase tracking-wider text-[#0E8A5E] dark:text-[#34D399] mb-1">
                    Habit Insight
                  </div>
                  <p className="text-[var(--lifeos-ink)]">{latestBriefing.habitInsight}</p>
                </div>
                <div className={`rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[4]} p-4`}>
                  <div className="text-xs font-bold uppercase tracking-wider text-[#7C2AE8] dark:text-[#C084FC] mb-1">
                    Goal Insight
                  </div>
                  <p className="text-[var(--lifeos-ink)]">{latestBriefing.goalInsight}</p>
                </div>
              </div>

              {latestBriefing.improvements.length > 0 && (
                <div className="rounded-2xl neu-inset p-4">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#5C6678] dark:text-[#9AA6B8] mb-2">
                    Recommended Adjustments
                  </div>
                  <ul className="space-y-1 text-sm text-[var(--lifeos-ink)] list-disc pl-4">
                    {latestBriefing.improvements.map((imp, i) => (
                      <li key={i}>{imp}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Section 2: External Information Feed (Clearly Separated) */}
      <div className={`${cardSurface} rounded-3xl overflow-hidden`}>
        <div className={`${MAX_JEWEL_WASHES[2]} px-6 py-4 border-b border-[var(--neu-hairline)] flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#0E8A5E] dark:text-[#34D399] flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5" /> External Web Information Feed (Search Grounded)
            </div>
            <h2 className="font-display text-base font-extrabold text-[var(--lifeos-ink)] mt-0.5">
              Topic Updates &amp; Cited Sources
            </h2>
          </div>
          <button
            onClick={handleFetchNews}
            disabled={loadingNews}
            className="max-btn inline-flex items-center gap-2 rounded-xl bg-[var(--neu-surface)] px-3.5 py-2 text-xs font-bold text-[var(--lifeos-ink)] disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingNews ? 'animate-spin' : ''}`} />
            {loadingNews ? 'Fetching...' : 'Refresh Topic Feed'}
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="flex flex-wrap gap-2">
            {NEWS_TOPICS.map((t) => {
              const active = selectedTopics.includes(t);
              return (
                <button
                  key={t}
                  onClick={() =>
                    setSelectedTopics((prev) =>
                      prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]
                    )
                  }
                  className={`max-btn rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                    active
                      ? 'bg-[#2446F5] text-white'
                      : 'bg-[var(--neu-surface)] text-[#5C6678] dark:text-[#9AA6B8]'
                  }`}
                >
                  {t}
                </button>
              );
            })}
          </div>

          {newsError && (
            <div className={`rounded-2xl max-card-flat ${MAX_JEWEL_WASHES[3]} p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#B91C1C] dark:text-[#FCA5A5]`}>
              <span>{newsError.message}</span>
              {newsError.retryable && (
                <button
                  type="button"
                  disabled={loadingNews}
                  onClick={handleFetchNews}
                  className="max-btn rounded-xl bg-[var(--neu-surface)] px-3 py-1 text-xs font-bold text-[var(--lifeos-ink)]"
                >
                  Retry Feed
                </button>
              )}
            </div>
          )}

          {newsFeed ? (
            <div className="space-y-4">
              <div className="text-sm text-[var(--lifeos-ink)] whitespace-pre-wrap leading-relaxed">
                {newsFeed.digestText}
              </div>
              {newsFeed.sources.length > 0 && (
                <div className="border-t border-[var(--neu-hairline)] pt-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-[#5C6678] dark:text-[#9AA6B8] mb-2">
                    Sources
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {newsFeed.sources.map((src, i) => (
                      <a
                        key={i}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="max-btn inline-flex items-center gap-1.5 rounded-xl bg-[var(--neu-surface)] px-2.5 py-1 text-xs font-bold text-[#2446F5] dark:text-[#93C5FD] hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" />
                        {src.title || src.uri}
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-[#575049] dark:text-[#C5BEB2]">
              Select topics above and click &ldquo;Refresh Topic Feed&rdquo; to load real web-grounded headlines with citations.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
