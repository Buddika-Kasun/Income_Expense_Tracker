import { motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Plus,
  Target,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CURATED_COLORS, formatCurrency, formatDisplayDate } from '../lib/formatters';
import { SortButton, useTableSort } from '../lib/tableSort';
import {
  CycleAnalyticsPayload,
  CycleComparisonPoint,
  FinancialPlanItem,
  UserPreferences,
} from '../shared/types';

interface AnalyticsPlansViewProps {
  analytics: CycleAnalyticsPayload | null;
  plans: FinancialPlanItem[];
  preferences: UserPreferences;
  isDark: boolean;
  onCreatePlan: (payload: {
    title: string;
    targetAmount: number;
    currentAmount: number;
    targetDate: string;
    color: string;
    note: string;
  }) => Promise<void>;
  onUpdatePlan: (id: number, payload: Partial<FinancialPlanItem>) => Promise<void>;
  onDeletePlan: (id: number) => Promise<void>;
}

export function AnalyticsPlansView({
  analytics,
  plans,
  preferences,
  isDark,
  onCreatePlan,
  onUpdatePlan,
  onDeletePlan,
}: AnalyticsPlansViewProps) {
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [currentAmount, setCurrentAmount] = useState('0');
  const [targetDate, setTargetDate] = useState('2027-06-30');
  const [color, setColor] = useState('#10b981');
  const [note, setNote] = useState('');

  const [contribAmounts, setContribAmounts] = useState<Record<number, string>>({});

  const gridStroke = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)';
  const tickColor = isDark ? '#94a3b8' : '#64748b';

  const compRows = analytics?.cycleComparisons || [];
  const compAccessors = useMemo(
    () => ({
      title: (r: CycleComparisonPoint) => r.title,
      income: (r: CycleComparisonPoint) => r.income,
      consumption: (r: CycleComparisonPoint) => r.consumption,
      savings: (r: CycleComparisonPoint) => r.savings,
      savingsRatePct: (r: CycleComparisonPoint) => r.savingsRatePct,
      goodDaysPct: (r: CycleComparisonPoint) => r.goodDaysPct,
      remaining: (r: CycleComparisonPoint) => r.remaining,
    }),
    []
  );
  const {
    sortedRows: sortedComparisons,
    sortKey: compSortKey,
    sortDir: compSortDir,
    toggleSort: toggleCompSort,
  } = useTableSort(compRows, compAccessors);

  const calcMonthlyRequired = (plan: FinancialPlanItem) => {
    const remaining = Math.max(0, plan.targetAmount - plan.currentAmount);
    if (remaining === 0) return 0;
    const now = new Date();
    const target = new Date(`${plan.targetDate}T00:00:00`);
    const months = Math.max(
      1,
      (target.getFullYear() - now.getFullYear()) * 12 + (target.getMonth() - now.getMonth())
    );
    return Math.round((remaining / months) * 100) / 100;
  };

  return (
    <div className="space-y-6">
      {/* Cycle-over-Cycle & Month-over-Month Comparisons */}
      {analytics && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold">
                Cycle-over-Cycle & Month-over-Month Comparison
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Compare income, consumption, savings rate, and Good-Day discipline across every pay
                cycle.
              </p>
            </div>
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.cycleComparisons}>
                <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="shortLabel" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} width={60} />
                <Tooltip
                  formatter={(val: unknown) => formatCurrency(Number(val), preferences)}
                  contentStyle={{
                    backgroundColor: isDark ? '#0f172a' : '#ffffff',
                    borderColor: isDark ? '#1e293b' : '#e2e8f0',
                    borderRadius: '10px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="income" name="Income" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="consumption" name="Consumption" fill="#ec4899" radius={[4, 4, 0, 0]} />
                <Bar dataKey="savings" name="Savings" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">
                    <SortButton
                      label="Pay Cycle"
                      active={compSortKey === 'title'}
                      direction={compSortDir}
                      onClick={() => toggleCompSort('title')}
                    />
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    <SortButton
                      label="Income"
                      align="right"
                      active={compSortKey === 'income'}
                      direction={compSortDir}
                      onClick={() => toggleCompSort('income')}
                    />
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    <SortButton
                      label="Consumption"
                      align="right"
                      active={compSortKey === 'consumption'}
                      direction={compSortDir}
                      onClick={() => toggleCompSort('consumption')}
                    />
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    <SortButton
                      label="Savings"
                      align="right"
                      active={compSortKey === 'savings'}
                      direction={compSortDir}
                      onClick={() => toggleCompSort('savings')}
                    />
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    <SortButton
                      label="Savings Rate"
                      align="right"
                      active={compSortKey === 'savingsRatePct'}
                      direction={compSortDir}
                      onClick={() => toggleCompSort('savingsRatePct')}
                    />
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">
                    <SortButton
                      label="Good Days"
                      align="right"
                      active={compSortKey === 'goodDaysPct'}
                      direction={compSortDir}
                      onClick={() => toggleCompSort('goodDaysPct')}
                    />
                  </th>
                  <th className="py-2.5 pl-3 font-medium text-right">
                    <SortButton
                      label="Remaining"
                      align="right"
                      active={compSortKey === 'remaining'}
                      direction={compSortDir}
                      onClick={() => toggleCompSort('remaining')}
                    />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {sortedComparisons.map((c) => (
                  <tr key={c.cycleId} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {c.title}{' '}
                      <span className="text-slate-400 font-normal">· {c.status.toLowerCase()}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                      {formatCurrency(c.income, preferences)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {formatCurrency(c.consumption, preferences)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-sky-600 dark:text-sky-400 whitespace-nowrap">
                      {formatCurrency(c.savings, preferences)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {c.savingsRatePct}%
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {c.goodDaysPct}%
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                      {formatCurrency(c.remaining, preferences)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Year-over-Year & Automated Improvements */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold">Year-over-Year (YoY) Comparison</h3>
          {analytics && analytics.yoyComparisons.length > 0 ? (
            <div className="space-y-2.5">
              {analytics.yoyComparisons.map((row) => (
                <div
                  key={row.monthLabel}
                  className="flex items-center justify-between p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 text-xs"
                >
                  <span className="font-mono font-medium">{row.monthLabel}</span>
                  <div className="font-mono tabular-nums flex items-center gap-4">
                    <span className="text-slate-500">
                      Prev: {formatCurrency(row.previousYearAmount, preferences)}
                    </span>
                    <span className="font-semibold">
                      Now: {formatCurrency(row.currentYearAmount, preferences)}
                    </span>
                    <span
                      className={
                        row.deltaPct > 0
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }
                    >
                      {row.deltaPct > 0 ? `+${row.deltaPct}%` : `${row.deltaPct}%`}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Year-over-Year comparisons unlock automatically as soon as entries span matching
              months across consecutive years (e.g., Oct 2026 vs. Oct 2027). Import historical
              sheets in the Ledger to enable YoY immediately.
            </p>
          )}
        </div>

        <div className="xl:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold">Actionable Improvements & Alerts</h3>
          <div className="space-y-2.5">
            {(analytics?.insights || []).map((ins) => (
              <div
                key={ins.id}
                className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 space-y-1"
              >
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {ins.severity === 'positive' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  ) : ins.severity === 'warning' || ins.severity === 'alert' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                  ) : (
                    <Info className="w-4 h-4 text-sky-500 shrink-0" />
                  )}
                  <span>{ins.title}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 pl-6">{ins.message}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Financial Plans & Goals */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-emerald-500" />
            <h3 className="font-display text-base font-semibold">Financial Plans & Targets</h3>
          </div>
          <button
            type="button"
            onClick={() => setPlanModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Plan</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {plans.map((plan) => {
            const pct = Math.min(100, Math.round((plan.currentAmount / plan.targetAmount) * 100));
            const monthlyReq = calcMonthlyRequired(plan);
            return (
              <div
                key={plan.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-display text-sm font-semibold">{plan.title}</h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Target {formatDisplayDate(plan.targetDate, preferences.dateFormat)}
                      {plan.note ? ` · ${plan.note}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeletePlan(plan.id)}
                    aria-label={`Delete ${plan.title}`}
                    className="p-1 text-slate-400 hover:text-red-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-mono tabular-nums">
                    <span>{formatCurrency(plan.currentAmount, preferences)}</span>
                    <span className="text-slate-500">
                      of {formatCurrency(plan.targetAmount, preferences)} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: pct / 100 }}
                      transition={{ duration: 0.45 }}
                      style={{ originX: 0, backgroundColor: plan.color }}
                      className="h-full w-full rounded-full"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Required pace:{' '}
                    <strong className="font-mono text-slate-900 dark:text-slate-100">
                      {formatCurrency(monthlyReq, preferences)}/mo
                    </strong>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min="1"
                      placeholder="+ Amount"
                      value={contribAmounts[plan.id] || ''}
                      onChange={(e) =>
                        setContribAmounts({ ...contribAmounts, [plan.id]: e.target.value })
                      }
                      className="w-24 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const add = Number(contribAmounts[plan.id]);
                        if (!Number.isFinite(add) || add <= 0) return;
                        await onUpdatePlan(plan.id, {
                          currentAmount: plan.currentAmount + add,
                        });
                        setContribAmounts({ ...contribAmounts, [plan.id]: '' });
                      }}
                      className="px-2.5 py-1 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-medium cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Create Plan Modal */}
      {planModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-base font-semibold">Create Financial Plan</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const target = Number(targetAmount);
                const cur = Number(currentAmount || 0);
                if (!title.trim() || !Number.isFinite(target) || target <= 0) return;
                await onCreatePlan({
                  title: title.trim(),
                  targetAmount: target,
                  currentAmount: Number.isFinite(cur) ? cur : 0,
                  targetDate,
                  color,
                  note: note.trim(),
                });
                setTitle('');
                setTargetAmount('');
                setNote('');
                setPlanModalOpen(false);
              }}
              className="space-y-3.5"
            >
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-500">Goal Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Emergency Fund, Laptop Upgrade"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-500">Target Amount</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={targetAmount}
                    onChange={(e) => setTargetAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-500">Saved So Far</label>
                  <input
                    type="number"
                    min="0"
                    value={currentAmount}
                    onChange={(e) => setCurrentAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-500">Target Date</label>
                  <input
                    type="date"
                    required
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-500">Accent Color</label>
                  <div className="flex items-center gap-1.5 pt-1">
                    {CURATED_COLORS.slice(0, 6).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setColor(c)}
                        className={`w-6 h-6 rounded-full border-2 cursor-pointer ${
                          color === c ? 'border-slate-900 dark:border-white scale-110' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-500">Note (Optional)</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPlanModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer"
                >
                  Create Plan
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </div>
  );
}
