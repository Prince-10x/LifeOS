import React, { useMemo, useState } from 'react';
import { AlertTriangle, Edit3, Plus, Trash2, Wallet, X } from 'lucide-react';
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useLifeOS } from '../context/LifeOSContext';
import { createRecord, deleteRecord, makeId, updateRecord } from '../services/lifeosService';
import type { Budget, Transaction } from '../types/lifeos';
import { calculateFinanceSummary, formatINR, getMonthKey, toDateKey } from '../utils/lifeosLogic';
import { getMaxCardSurface, MAX_JEWEL_WASHES } from '../utils/themeStyles';

const FINANCE_CATEGORIES = [
  'Food & Dining',
  'Groceries',
  'Transport',
  'Housing & Rent',
  'Utilities',
  'Health & Fitness',
  'Education & Books',
  'Subscriptions',
  'Shopping',
  'Salary & Freelance',
  'Investments',
  'Other',
];

const CHART_COLORS = ['#2446F5', '#0E8A5E', '#F4A900', '#EA4C2B', '#7C2AE8', '#0284C7', '#DB2777'];

export function FinanceView() {
  const { user, preferences, transactions, budgets, notify } = useLifeOS();
  const [monthKey, setMonthKey] = useState(getMonthKey());
  const [filterType, setFilterType] = useState<'all' | 'income' | 'expense'>('all');

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [txType, setTxType] = useState<'income' | 'expense'>('expense');
  const [txAmount, setTxAmount] = useState('');
  const [txCategory, setTxCategory] = useState('Food & Dining');
  const [txDesc, setTxDesc] = useState('');
  const [txDate, setTxDate] = useState(toDateKey());
  const [txRecurring, setTxRecurring] = useState(false);
  const [txInterval, setTxInterval] = useState<Transaction['recurrenceInterval']>('monthly');

  const [budgetModalOpen, setBudgetModalOpen] = useState(false);
  const [budCategory, setBudCategory] = useState('Food & Dining');
  const [budLimit, setBudLimit] = useState('5000');
  const [budThreshold, setBudThreshold] = useState('80');

  const cardSurface = getMaxCardSurface(preferences.cardStyle);

  const summary = useMemo(
    () => calculateFinanceSummary(transactions, budgets, monthKey),
    [transactions, budgets, monthKey]
  );

  const monthTransactions = useMemo(
    () =>
      transactions
        .filter((t) => t.date.startsWith(monthKey))
        .filter((t) => filterType === 'all' || t.type === filterType)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [transactions, monthKey, filterType]
  );

  const categoryChartData = useMemo(
    () =>
      Object.entries(summary.categoryTotals).map(([name, value]) => ({
        name,
        value,
      })),
    [summary.categoryTotals]
  );

  const monthlyFlowChart = useMemo(() => {
    const months = new Set(transactions.map((t) => t.date.slice(0, 7)));
    months.add(monthKey);
    return Array.from(months)
      .sort()
      .slice(-6)
      .map((mk) => {
        const s = calculateFinanceSummary(transactions, budgets, mk);
        return { month: mk, Income: s.totalIncome, Expenses: s.totalExpenses };
      });
  }, [transactions, budgets, monthKey]);

  const openCreateTx = () => {
    setEditingTx(null);
    setTxType('expense');
    setTxAmount('');
    setTxCategory('Food & Dining');
    setTxDesc('');
    setTxDate(toDateKey());
    setTxRecurring(false);
    setTxInterval('monthly');
    setTxModalOpen(true);
  };

  const openEditTx = (tx: Transaction) => {
    setEditingTx(tx);
    setTxType(tx.type);
    setTxAmount(String(tx.amount));
    setTxCategory(tx.category);
    setTxDesc(tx.description);
    setTxDate(tx.date);
    setTxRecurring(tx.recurring);
    setTxInterval(tx.recurrenceInterval || 'monthly');
    setTxModalOpen(true);
  };

  const handleSaveTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !txDesc.trim() || !txAmount) return;
    const amount = Math.max(0.01, Number(txAmount));
    const payload = {
      type: txType,
      amount,
      currency: 'INR',
      category: txCategory,
      description: txDesc.trim(),
      date: txDate,
      recurring: txRecurring,
      recurrenceInterval: txRecurring ? txInterval : 'none',
    };
    if (editingTx) {
      await updateRecord(user.uid, 'transactions', editingTx.id, payload);
      notify('Transaction updated.');
    } else {
      await createRecord(user.uid, 'transactions', makeId('txn'), payload);
      notify('Transaction recorded.');
    }
    setTxModalOpen(false);
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const existing = budgets.find((b) => b.monthKey === monthKey && b.category === budCategory);
    const payload: Omit<Budget, 'id' | 'ownerId'> = {
      category: budCategory,
      monthlyLimit: Math.max(1, Number(budLimit) || 1000),
      monthKey,
      currency: 'INR',
      alertThresholdPct: Math.min(100, Math.max(10, Number(budThreshold) || 80)),
    };
    if (existing) {
      await updateRecord(user.uid, 'budgets', existing.id, payload);
      notify(`Updated ${budCategory} budget.`);
    } else {
      await createRecord(user.uid, 'budgets', makeId('bud'), payload);
      notify(`Budget set for ${budCategory}.`);
    }
    setBudgetModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b-2 border-[#181615] dark:border-[#49423A]">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#181615] dark:text-[#F7F2E8]">Personal Finance (INR ₹)</h1>
          <p className="text-xs font-medium text-[#575049] dark:text-[#B8AFA3] mt-0.5">
            Private expense & income ledger, monthly category budgets, and real-time savings analytics.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="month"
            value={monthKey}
            onChange={(e) => setMonthKey(e.target.value)}
            className="rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FFFDF8] dark:bg-[#1C1917] px-3 py-2 text-xs font-mono font-bold tabular-nums"
          />
          <button
            onClick={() => setBudgetModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FFFDF8] dark:bg-[#1C1917] px-3.5 py-2 text-xs font-bold text-[#181615] dark:text-[#F7F2E8] max-btn"
          >
            <Wallet className="h-3.5 w-3.5" />
            Set Budget
          </button>
          <button
            onClick={openCreateTx}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0E8A5E] hover:bg-[#0A6E4A] px-4 py-2 text-xs font-bold text-white max-btn"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Entry
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className={`rounded-2xl p-4 border-2 border-[#181615] dark:border-[#49423A] shadow-[3px_3px_0px_#181615] dark:shadow-[3px_3px_0px_#000000] ${MAX_JEWEL_WASHES[2]}`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#0E8A5E] dark:text-[#5CD6A9]">Income ({monthKey})</div>
          <div className="font-display text-2xl font-extrabold text-[#0E8A5E] dark:text-[#5CD6A9] mt-1 tabular-nums">
            {formatINR(summary.totalIncome)}
          </div>
        </div>
        <div className={`rounded-2xl p-4 border-2 border-[#181615] dark:border-[#49423A] shadow-[3px_3px_0px_#181615] dark:shadow-[3px_3px_0px_#000000] ${MAX_JEWEL_WASHES[3]}`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#EA4C2B] dark:text-[#FF957E]">Expenses ({monthKey})</div>
          <div className="font-display text-2xl font-extrabold text-[#EA4C2B] dark:text-[#FF957E] mt-1 tabular-nums">
            {formatINR(summary.totalExpenses)}
          </div>
        </div>
        <div className={`rounded-2xl p-4 border-2 border-[#181615] dark:border-[#49423A] shadow-[3px_3px_0px_#181615] dark:shadow-[3px_3px_0px_#000000] ${MAX_JEWEL_WASHES[0]}`}>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#2446F5] dark:text-[#93A8FF]">Net Savings</div>
          <div
            className={`font-display text-2xl font-extrabold mt-1 tabular-nums ${
              summary.netSavings >= 0 ? 'text-[#181615] dark:text-[#F7F2E8]' : 'text-[#EA4C2B]'
            }`}
          >
            {formatINR(summary.netSavings)}
          </div>
        </div>
      </div>

      {/* Budgets & Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className={`${cardSurface} rounded-2xl p-5 space-y-4`}>
          <div className="flex items-center justify-between pb-3 border-b-2 border-[#181615]/10 dark:border-[#49423A]/60">
            <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">Category Budgets ({monthKey})</h2>
            <button onClick={() => setBudgetModalOpen(true)} className="text-xs font-bold text-[#2446F5] dark:text-[#93A8FF] hover:underline">
              + Add / Update
            </button>
          </div>
          {summary.budgetStatuses.length === 0 ? (
            <p className="text-sm text-[#575049] dark:text-[#B8AFA3] py-6 text-center">
              No monthly budgets set for {monthKey}. Click &ldquo;Set Budget&rdquo; to track category limits.
            </p>
          ) : (
            <div className="space-y-3.5">
              {summary.budgetStatuses.map((bs) => (
                <div key={bs.budget.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#181615] dark:text-[#F7F2E8] flex items-center gap-1.5">
                      {bs.alertState !== 'normal' && (
                        <AlertTriangle
                          className={`h-3.5 w-3.5 ${bs.alertState === 'exceeded' ? 'text-[#EA4C2B]' : 'text-[#F4A900]'}`}
                        />
                      )}
                      {bs.budget.category}
                    </span>
                    <span className="font-mono font-bold text-[#575049] dark:text-[#B8AFA3] tabular-nums">
                      {formatINR(bs.spent)} / {formatINR(bs.budget.monthlyLimit)} ({bs.percentUsed}%)
                    </span>
                  </div>
                  <div className="h-3 w-full rounded-full bg-[#FAF5EA] dark:bg-[#141210] border-2 border-[#181615] dark:border-[#49423A] overflow-hidden">
                    <div
                      className={`h-full ${
                        bs.alertState === 'exceeded'
                          ? 'bg-[#EA4C2B]'
                          : bs.alertState === 'warning'
                          ? 'bg-[#F4A900]'
                          : 'bg-[#2446F5]'
                      }`}
                      style={{ width: `${Math.min(100, bs.percentUsed)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={`${cardSurface} rounded-2xl p-5`}>
          <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8] mb-3">
            {categoryChartData.length > 0 ? 'Expense Breakdown by Category' : 'Monthly Cash Flow'}
          </h2>
          <div className="h-56 w-full">
            {categoryChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categoryChartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={78}
                    label={({ name, percent }) => `${name} (${Math.round((percent || 0) * 100)}%)`}
                  >
                    {categoryChartData.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => formatINR(Number(v ?? 0))} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyFlowChart}>
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11 }} width={45} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(v) => formatINR(Number(v ?? 0))} />
                  <Bar dataKey="Income" fill="#0E8A5E" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="Expenses" fill="#EA4C2B" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Ledger */}
      <div className={`${cardSurface} rounded-2xl p-5`}>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b-2 border-[#181615]/10 dark:border-[#49423A]/60">
          <h2 className="font-display text-base font-bold text-[#181615] dark:text-[#F7F2E8]">Transactions ({monthKey})</h2>
          <div className="flex items-center gap-1 rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] p-1">
            {(['all', 'expense', 'income'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setFilterType(t)}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold capitalize ${
                  filterType === t
                    ? 'bg-[#F4A900] text-[#181615] border-2 border-[#181615] shadow-[2px_2px_0px_#181615]'
                    : 'text-[#575049] dark:text-[#B8AFA3]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {monthTransactions.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#575049] dark:text-[#B8AFA3]">
            No transactions recorded for {monthKey}. Click &ldquo;Add Entry&rdquo; to log income or expenses.
          </div>
        ) : (
          <div className="divide-y-2 divide-[#181615]/10 dark:divide-[#49423A]/60">
            {monthTransactions.map((tx) => (
              <div key={tx.id} className="py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#181615] dark:text-[#F7F2E8] truncate">{tx.description}</div>
                  <div className="text-xs font-mono font-medium text-[#575049] dark:text-[#B8AFA3] tabular-nums">
                    {tx.date} · {tx.category}
                    {tx.recurring ? ` · Recurring (${tx.recurrenceInterval || 'monthly'})` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`text-sm font-mono font-extrabold tabular-nums ${
                      tx.type === 'income' ? 'text-[#0E8A5E] dark:text-[#5CD6A9]' : 'text-[#EA4C2B] dark:text-[#FF957E]'
                    }`}
                  >
                    {tx.type === 'income' ? '+' : '-'}
                    {formatINR(tx.amount)}
                  </span>
                  <button onClick={() => openEditTx(tx)} className="p-1 text-[#575049] hover:text-[#181615] dark:text-[#B8AFA3] dark:hover:text-[#F7F2E8]">
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => user && deleteRecord(user.uid, 'transactions', tx.id).then(() => notify('Transaction deleted.'))}
                    className="p-1 text-[#575049] hover:text-[#EA4C2B]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Transaction Modal */}
      {txModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#181615]/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#FFFDF8] dark:bg-[#1C1917] max-card overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#E7F8F0] dark:bg-[#12261D] border-b-2 border-[#181615] dark:border-[#49423A]">
              <h2 className="font-display text-lg font-bold text-[#181615] dark:text-[#F7F2E8]">
                {editingTx ? 'Edit Transaction' : 'Record Transaction'}
              </h2>
              <button
                onClick={() => setTxModalOpen(false)}
                className="p-1.5 rounded-lg bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveTx} className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-2.5">
                {(['expense', 'income'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTxType(t)}
                    className={`rounded-xl py-2 text-xs font-bold capitalize border-2 ${
                      txType === t
                        ? 'border-[#181615] bg-[#F4A900] text-[#181615] shadow-[2px_2px_0px_#181615]'
                        : 'border-[#181615]/30 dark:border-[#49423A] text-[#575049] dark:text-[#B8AFA3]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Amount (₹ INR)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    placeholder="500"
                    className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-mono font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-mono font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Category</label>
                <select
                  value={txCategory}
                  onChange={(e) => setTxCategory(e.target.value)}
                  className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-medium"
                >
                  {FINANCE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Description</label>
                <input
                  required
                  value={txDesc}
                  onChange={(e) => setTxDesc(e.target.value)}
                  placeholder="Groceries / Monthly Salary"
                  className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-medium"
                />
              </div>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs font-bold text-[#181615] dark:text-[#F7F2E8]">
                  <input
                    type="checkbox"
                    checked={txRecurring}
                    onChange={(e) => setTxRecurring(e.target.checked)}
                    className="h-4 w-4 accent-[#0E8A5E]"
                  />
                  Recurring
                </label>
                {txRecurring && (
                  <select
                    value={txInterval}
                    onChange={(e) => setTxInterval(e.target.value as Transaction['recurrenceInterval'])}
                    className="rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-2.5 py-1 text-xs font-bold capitalize"
                  >
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                  </select>
                )}
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setTxModalOpen(false)}
                  className="rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-4 py-2 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#0E8A5E] hover:bg-[#0A6E4A] px-5 py-2 text-xs font-bold text-white max-btn"
                >
                  Save Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Budget Modal */}
      {budgetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#181615]/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#FFFDF8] dark:bg-[#1C1917] max-card overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 bg-[#FFF4D6] dark:bg-[#272011] border-b-2 border-[#181615] dark:border-[#49423A]">
              <h2 className="font-display text-lg font-bold text-[#181615] dark:text-[#F7F2E8]">Monthly Category Budget</h2>
              <button
                onClick={() => setBudgetModalOpen(false)}
                className="p-1.5 rounded-lg bg-[#FFFDF8] dark:bg-[#1C1917] border-2 border-[#181615] dark:border-[#49423A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveBudget} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Category</label>
                <select
                  value={budCategory}
                  onChange={(e) => setBudCategory(e.target.value)}
                  className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-medium"
                >
                  {FINANCE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Monthly Limit (₹)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={budLimit}
                  onChange={(e) => setBudLimit(e.target.value)}
                  className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-mono font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider mb-1">Alert Threshold (%)</label>
                <input
                  type="number"
                  min={10}
                  max={100}
                  required
                  value={budThreshold}
                  onChange={(e) => setBudThreshold(e.target.value)}
                  className="w-full rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-3 py-2 text-sm font-mono font-bold tabular-nums"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setBudgetModalOpen(false)}
                  className="rounded-xl border-2 border-[#181615] dark:border-[#49423A] bg-[#FAF5EA] dark:bg-[#141210] px-4 py-2 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#2446F5] hover:bg-[#1B36C7] px-5 py-2 text-xs font-bold text-white max-btn"
                >
                  Save Budget
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
