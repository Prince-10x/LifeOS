import React, { useMemo } from 'react';
import { AlertCircle, Bell, Check, Trash2 } from 'lucide-react';
import { useLifeOS } from '../context/LifeOSContext';
import { deleteRecord, updateRecord } from '../services/lifeosService';
import { calculateFinanceSummary, formatINR, getMonthKey, isTaskOverdue, toDateKey } from '../utils/lifeosLogic';
import { getMaxCardSurface, MAX_JEWEL_WASHES } from '../utils/themeStyles';

export function NotificationsView() {
  const { user, preferences, notifications, tasks, transactions, budgets, setActiveModule, notify } = useLifeOS();

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const todayKey = toDateKey();

  const systemAlerts = useMemo(() => {
    const items: { id: string; title: string; message: string; actionView: 'tasks' | 'finance' }[] = [];
    const overdue = tasks.filter((t) => isTaskOverdue(t, todayKey));
    if (overdue.length > 0) {
      items.push({
        id: 'alert_overdue',
        title: `${overdue.length} Overdue Task${overdue.length > 1 ? 's' : ''}`,
        message: `Includes "${overdue[0].title}"${overdue.length > 1 ? ` and ${overdue.length - 1} more` : ''}.`,
        actionView: 'tasks',
      });
    }

    const fin = calculateFinanceSummary(transactions, budgets, getMonthKey());
    for (const bs of fin.budgetStatuses) {
      if (bs.alertState !== 'normal') {
        items.push({
          id: `alert_bud_${bs.budget.id}`,
          title: `Budget ${bs.alertState === 'exceeded' ? 'Exceeded' : 'Warning'}: ${bs.budget.category}`,
          message: `Spent ${formatINR(bs.spent)} of ${formatINR(bs.budget.monthlyLimit)} (${bs.percentUsed}%).`,
          actionView: 'finance',
        });
      }
    }
    return items;
  }, [tasks, transactions, budgets, todayKey]);

  const markRead = async (id: string, read: boolean) => {
    if (!user) return;
    await updateRecord(user.uid, 'notifications', id, { read }, { includeUpdatedAt: false });
  };

  const clearAllPersisted = async () => {
    if (!user) return;
    for (const n of notifications) {
      await deleteRecord(user.uid, 'notifications', n.id);
    }
    notify('Cleared notification history.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#181615] dark:text-[#FBF8F1]">
            Notifications & Alerts
          </h1>
          <p className="text-sm text-[#575049] dark:text-[#C5BEB2] mt-1">
            Real-time alerts from overdue tasks, budget thresholds, and workspace notifications.
          </p>
        </div>
        {notifications.length > 0 && (
          <button
            onClick={clearAllPersisted}
            className="max-btn rounded-xl bg-[#FFFDF8] dark:bg-[#1C1917] px-3.5 py-2 text-xs font-bold text-[#181615] dark:text-[#FBF8F1] whitespace-nowrap"
          >
            Clear Stored Notifications
          </button>
        )}
      </div>

      {/* Live Derived Alerts */}
      <div className={`${cardSurface} rounded-2xl overflow-hidden`}>
        <div className={`${MAX_JEWEL_WASHES[1]} px-5 py-3.5 border-b-2 border-[#181615] dark:border-[#49423A]`}>
          <h2 className="font-display text-sm font-extrabold text-[#181615] dark:text-[#FBF8F1]">
            Active Attention Alerts
          </h2>
        </div>
        <div className="p-5">
          {systemAlerts.length === 0 ? (
            <p className="text-sm text-[#575049] dark:text-[#C5BEB2] py-4">
              No overdue tasks or budget threshold alerts right now.
            </p>
          ) : (
            <div className="divide-y-2 divide-[#181615]/10 dark:divide-[#49423A]/50">
              {systemAlerts.map((a) => (
                <div key={a.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="h-4 w-4 text-[#EA4C2B] mt-0.5 shrink-0" />
                    <div>
                      <div className="text-sm font-bold text-[#181615] dark:text-[#FBF8F1]">{a.title}</div>
                      <div className="text-xs text-[#575049] dark:text-[#C5BEB2]">{a.message}</div>
                    </div>
                  </div>
                  <button
                    onClick={() => setActiveModule(a.actionView)}
                    className="max-btn rounded-lg bg-[#2446F5] px-3 py-1.5 text-xs font-bold text-white shrink-0 whitespace-nowrap"
                  >
                    Open
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Stored Notifications */}
      <div className={`${cardSurface} rounded-2xl overflow-hidden`}>
        <div className={`${MAX_JEWEL_WASHES[0]} px-5 py-3.5 border-b-2 border-[#181615] dark:border-[#49423A]`}>
          <h2 className="font-display text-sm font-extrabold text-[#181615] dark:text-[#FBF8F1]">
            Saved Notifications
          </h2>
        </div>
        <div className="p-5">
          {notifications.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#575049] dark:text-[#C5BEB2]">
              <Bell className="h-6 w-6 text-[#575049] dark:text-[#C5BEB2] mx-auto mb-2" />
              No stored notifications.
            </div>
          ) : (
            <div className="divide-y-2 divide-[#181615]/10 dark:divide-[#49423A]/50">
              {notifications.map((n) => (
                <div key={n.id} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <div
                      className={`text-sm font-bold ${
                        n.read
                          ? 'text-[#575049] dark:text-[#C5BEB2] line-through'
                          : 'text-[#181615] dark:text-[#FBF8F1]'
                      }`}
                    >
                      {n.title}
                    </div>
                    <div className="text-xs text-[#575049] dark:text-[#C5BEB2]">{n.message}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => markRead(n.id, !n.read)}
                      className="max-btn inline-flex items-center gap-1 rounded-lg bg-[#FAF5EA] dark:bg-[#141210] px-2.5 py-1 text-xs font-bold text-[#181615] dark:text-[#FBF8F1]"
                    >
                      <Check className="h-3 w-3" />
                      {n.read ? 'Unread' : 'Mark Read'}
                    </button>
                    <button
                      onClick={() => user && deleteRecord(user.uid, 'notifications', n.id)}
                      className="p-1.5 text-[#575049] dark:text-[#C5BEB2] hover:text-[#EA4C2B]"
                      aria-label="Delete notification"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
