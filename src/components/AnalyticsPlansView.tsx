import { AnimatePresence, motion } from 'motion/react';
import { CARD_HOVER, FINPULSE_EASE } from '../lib/motion';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarRange,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Info,
  Minus,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Target,
  Trash2,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CURATED_COLORS, formatCurrency, formatDisplayDate } from '../lib/formatters';
import {
  buildStatementReport,
  downloadStatementCsv,
  downloadStatementPdf,
  resolveStatementRange,
  StatementPeriodPreset,
} from '../lib/statementPdf';
import { SortButton, useTableSort } from '../lib/tableSort';
import {
  BillingCycleItem,
  BudgetBucket,
  BudgetRuleStatus,
  ChartVariant,
  CustomTypeItem,
  CycleAnalyticsPayload,
  CycleComparisonPoint,
  CycleEntryItem,
  DashboardWidgetItem,
  FinancialPlanItem,
  MatrixPayload,
  OverallAnalyticsPayload,
  SafeCardConfig,
  UserBehaviorInsights,
  UserPreferences,
  UserProfile,
  WidgetPage,
} from '../shared/types';
import { CardInfoButton } from './CardInfoButton';
import { useConfirm } from './ConfirmDialog';
import { ScopedCardsSection } from './ScopedCardsSection';

interface AnalyticsPlansViewProps {
  analytics: CycleAnalyticsPayload | null;
  overall: OverallAnalyticsPayload;
  cycles: BillingCycleItem[];
  selectedCycleId: number | null;
  onSelectCycle: (id: number) => void;
  entries: CycleEntryItem[];
  types: CustomTypeItem[];
  matrix: MatrixPayload;
  plans: FinancialPlanItem[];
  widgets: DashboardWidgetItem[];
  preferences: UserPreferences;
  user: Pick<UserProfile, 'name' | 'email'>;
  todayIso: string;
  isDark: boolean;
  onAddWidget: (payload: {
    kind: 'KPI' | 'CHART';
    title: string;
    chartType: ChartVariant;
    colSpan: number;
    page: WidgetPage;
    config: SafeCardConfig;
  }) => Promise<void>;
  onPatchWidget: (
    id: number,
    patch: {
      title?: string;
      chartType?: ChartVariant;
      colSpan?: number;
      isVisible?: boolean;
      config?: SafeCardConfig;
    }
  ) => Promise<void>;
  onUpdateWidgets: (next: DashboardWidgetItem[]) => Promise<void>;
  onDeleteWidget: (id: number) => Promise<void>;
  onUpdateType: (id: number, patch: Partial<CustomTypeItem>) => Promise<void>;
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

type DriftRow = UserBehaviorInsights['categoryDrift'][number];

function getRuleBadgeClasses(status: BudgetRuleStatus): string {
  if (status === 'ACHIEVED' || status === 'GOOD') {
    return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
  }
  if (status === 'OVER') {
    return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
  }
  if (status === 'BAD') {
    return 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30';
  }
  return 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30';
}

function getBucketBarColor(bucket: BudgetBucket): string {
  if (bucket === 'NEEDS') return '#3b82f6';
  if (bucket === 'WANTS') return '#ec4899';
  return '#10b981';
}

function getBucketLabel(bucket: BudgetBucket): string {
  if (bucket === 'NEEDS') return 'Needs (50%)';
  if (bucket === 'WANTS') return 'Wants (30%)';
  return 'Savings & Debt (20%)';
}

export function AnalyticsPlansView({
  analytics,
  overall,
  cycles,
  selectedCycleId,
  onSelectCycle,
  entries,
  types,
  matrix,
  plans,
  widgets,
  preferences,
  user,
  todayIso,
  isDark,
  onAddWidget,
  onPatchWidget,
  onUpdateWidgets,
  onDeleteWidget,
  onUpdateType,
  onCreatePlan,
  onUpdatePlan,
  onDeletePlan,
}: AnalyticsPlansViewProps) {
  const [scope, setScope] = useState<'cycle' | 'overall'>(analytics ? 'cycle' : 'overall');
  const [mappingOpen, setMappingOpen] = useState(false);
  const confirm = useConfirm();

  const [statementPreset, setStatementPreset] = useState<StatementPeriodPreset>('month');
  const [customStartDate, setCustomStartDate] = useState(() => `${todayIso.slice(0, 7)}-01`);
  const [customEndDate, setCustomEndDate] = useState(() => todayIso);

  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [currentAmount, setCurrentAmount] = useState('0');
  const [targetDate, setTargetDate] = useState('2027-06-30');
  const [color, setColor] = useState('#10b981');
  const [note, setNote] = useState('');

  const [contribAmounts, setContribAmounts] = useState<Record<number, string>>({});
  const [updatingTypeId, setUpdatingTypeId] = useState<number | null>(null);
  const [creatingPlan, setCreatingPlan] = useState(false);
  const [updatingPlanId, setUpdatingPlanId] = useState<number | null>(null);
  const [deletingPlanId, setDeletingPlanId] = useState<number | null>(null);
  const inFlightRef = useRef(false);

  const gridStroke = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)';
  const tickColor = isDark ? '#94a3b8' : '#64748b';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0f172a' : '#ffffff',
    borderColor: isDark ? '#1e293b' : '#e2e8f0',
    borderRadius: '10px',
    fontSize: '12px',
    color: isDark ? '#f8fafc' : '#0f172a',
  };
  const tooltipLabelStyle = {
    color: isDark ? '#cbd5e1' : '#334155',
    fontWeight: 600,
  };

  const effectiveScope: 'cycle' | 'overall' = scope === 'cycle' && analytics ? 'cycle' : 'overall';
  const active503020 =
    effectiveScope === 'cycle' && analytics ? analytics.budget503020 : overall.budget503020;
  const activeBehavior =
    effectiveScope === 'cycle' && analytics ? analytics.behavior : overall.behavior;

  const chart503020Data = useMemo(
    () =>
      active503020.buckets.map((b) => ({
        label: `${b.label} (${b.targetPct}%)`,
        targetPct: b.targetPct,
        actualPct: b.actualPct,
      })),
    [active503020]
  );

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

  const driftAccessors = useMemo(
    () => ({
      name: (r: DriftRow) => r.name,
      bucket: (r: DriftRow) => r.bucket,
      currentAmount: (r: DriftRow) => r.currentAmount,
      prevAmount: (r: DriftRow) => r.prevAmount ?? 0,
      allTimeAvgPerCycle: (r: DriftRow) => r.allTimeAvgPerCycle,
      deltaVsAvgPct: (r: DriftRow) => r.deltaVsAvgPct ?? 0,
    }),
    []
  );
  const {
    sortedRows: sortedDriftRows,
    sortKey: driftSortKey,
    sortDir: driftSortDir,
    toggleSort: toggleDriftSort,
  } = useTableSort(activeBehavior.categoryDrift, driftAccessors, 'currentAmount', 'desc');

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

  const totalPlanMonthlyRequired = useMemo(
    () => plans.reduce((s, p) => s + calcMonthlyRequired(p), 0),
    [plans]
  );

  const nonIncomeTypes = useMemo(() => types.filter((t) => t.kind !== 'INCOME'), [types]);

  const savingsBucketActual =
    active503020.buckets.find((b) => b.bucket === 'SAVINGS_DEBT')?.actualAmount || 0;

  const monthlyTrendData = useMemo(
    () =>
      (overall.monthlyTrend || []).map((m) => ({
        ...m,
        savingsRatePct: m.income > 0 ? Math.round((m.savings / m.income) * 1000) / 10 : 0,
      })),
    [overall.monthlyTrend]
  );

  const statementRange = useMemo(
    () => resolveStatementRange(statementPreset, todayIso, customStartDate, customEndDate),
    [statementPreset, todayIso, customStartDate, customEndDate]
  );

  const statementReport = useMemo(
    () =>
      buildStatementReport({
        entries,
        cycles,
        types,
        preferences,
        user,
        startDate: statementRange.startDate,
        endDate: statementRange.endDate,
        periodLabel: statementRange.label,
      }),
    [entries, cycles, types, preferences, user, statementRange]
  );

  return (
    <div className="space-y-6">
      {/* Analytics Header & Scope Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-lg font-semibold">
            Advanced Analytics, 50/30/20 Rule & Financial Plans
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {effectiveScope === 'cycle' && analytics
              ? `Inspecting active selection: ${analytics.cycle.title}`
              : `Inspecting all-time telemetry across ${overall.totalCycles} pay cycles & ${overall.totalEntries} entries`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0">
          {cycles.length > 0 && (
            <select
              value={analytics?.cycle.id ?? selectedCycleId ?? cycles[0]?.id ?? ''}
              onChange={(e) => {
                const nextId = Number(e.target.value);
                if (!Number.isFinite(nextId) || nextId <= 0) return;
                setScope('cycle');
                onSelectCycle(nextId);
              }}
              aria-label="Select billing cycle for analytics"
              className="w-full sm:w-auto min-w-0 max-w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-medium"
            >
              {cycles.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} [{c.status}]
                </option>
              ))}
            </select>
          )}

          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-800">
            {analytics && (
              <button
                type="button"
                onClick={() => setScope('cycle')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  effectiveScope === 'cycle'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Selected Cycle
              </button>
            )}
            <button
              type="button"
              onClick={() => setScope('overall')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                effectiveScope === 'overall'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              All Cycles (Overall)
            </button>
          </div>
        </div>
      </div>

      {/* Analytics Pre-built Library & Custom Card Manager */}
      <ScopedCardsSection
        page="analytics"
        title="Analytics Card Library & Custom Cards"
        analytics={analytics}
        overall={overall}
        cycles={cycles}
        entries={entries}
        types={types}
        matrix={matrix}
        plans={plans}
        preferences={preferences}
        widgets={widgets}
        isDark={isDark}
        onAddWidget={onAddWidget}
        onPatchWidget={onPatchWidget}
        onUpdateWidgets={onUpdateWidgets}
        onDeleteWidget={onDeleteWidget}
      />

      {/* Monthly Cashflow & Savings Rate Trend */}
      {monthlyTrendData.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="font-display text-base font-semibold">
                  Monthly Cashflow &amp; Savings Rate Trend
                </h2>
                <CardInfoButton infoKey="analytics_monthly_cashflow" />
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Income, core consumption, and savings momentum across your recorded calendar months.
              </p>
            </div>
            <div className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
              All-Time Savings Rate:{' '}
              <strong className="text-emerald-600 dark:text-emerald-400">
                {overall.overallSavingsRatePct}%
              </strong>
            </div>
          </div>

          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={monthlyTrendData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis yAxisId="amount" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} width={58} />
                <YAxis
                  yAxisId="rate"
                  orientation="right"
                  unit="%"
                  tick={{ fill: tickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={38}
                />
                <Tooltip
                  formatter={(val: unknown, name: unknown) =>
                    String(name).includes('%')
                      ? `${Number(val)}%`
                      : formatCurrency(Number(val), preferences)
                  }
                  contentStyle={tooltipStyle}
                  labelStyle={tooltipLabelStyle}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar yAxisId="amount" dataKey="income" name="Income" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="amount" dataKey="consumption" name="Consumption" fill="#ec4899" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="amount" dataKey="savings" name="Savings" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                <Line
                  yAxisId="rate"
                  type="monotone"
                  dataKey="savingsRatePct"
                  name="Savings Rate %"
                  stroke="#f59e0b"
                  strokeWidth={2.2}
                  dot={{ r: 3 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* 50/30/20 Budget Rule & Achievement Breakdown */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-semibold">
                50 / 30 / 20 Budget Rule & Achievement
              </h2>
              <CardInfoButton infoKey="analytics_503020_rule" />
              <span
                className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${getRuleBadgeClasses(
                  active503020.overallStatus
                )}`}
              >
                {active503020.overallLabel}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Benchmarks your real income ({formatCurrency(active503020.totalIncome, preferences)})
              against 50% Needs, 30% Wants, and 20% Savings & Debt. Unallocated remaining:{' '}
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                {formatCurrency(active503020.unallocatedAmount, preferences)} (
                {active503020.unallocatedPct}%)
              </span>
            </p>
          </div>

          <button
            type="button"
            onClick={() => setMappingOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
              mappingOpen
                ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{mappingOpen ? 'Hide Category Mapping' : 'Customize Category Mapping'}</span>
          </button>
        </div>

        {/* Collapsible Category-to-Bucket Mapper */}
        <AnimatePresence>
        {mappingOpen && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: FINPULSE_EASE }}
            className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900/40 space-y-3"
          >
            <div className="text-xs text-slate-600 dark:text-slate-300">
              Choose which 50/30/20 bucket each category belongs to. Changes recalculate all charts,
              status badges, and pre-built cards immediately.
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 min-w-0">
              {nonIncomeTypes.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] min-w-0"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: t.color }}
                    />
                    <span className="text-xs font-medium truncate">{t.name}</span>
                  </div>
                  <select
                    value={t.budgetBucket || 'AUTO'}
                    disabled={updatingTypeId === t.id}
                    onChange={async (e) => {
                      const nextVal = e.target.value;
                      const nextBucket =
                        nextVal === 'AUTO' ? null : (nextVal as BudgetBucket);
                      if (nextBucket === (t.budgetBucket ?? null) || inFlightRef.current) return;
                      const ok = await confirm({
                        title: 'Update 50/30/20 Category Mapping?',
                        description: `Map "${t.name}" to ${nextVal === 'AUTO' ? 'Auto' : getBucketLabel(nextBucket as BudgetBucket)}?`,
                        confirmText: 'Update Mapping',
                        tone: 'warning',
                      });
                      if (!ok) return;
                      inFlightRef.current = true;
                      setUpdatingTypeId(t.id);
                      try {
                        await onUpdateType(t.id, { budgetBucket: nextBucket });
                      } finally {
                        inFlightRef.current = false;
                        setUpdatingTypeId(null);
                      }
                    }}
                    aria-label={`Map ${t.name} to 50/30/20 bucket`}
                    className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-[11px] shrink-0 min-w-0 max-w-[55%] sm:max-w-full disabled:opacity-50"
                  >
                    <option value="AUTO">Auto</option>
                    <option value="NEEDS">Needs (50%)</option>
                    <option value="WANTS">Wants (30%)</option>
                    <option value="SAVINGS_DEBT">Savings & Debt (20%)</option>
                  </select>
                </div>
              ))}
            </div>
          </motion.div>
        )}
        </AnimatePresence>

        {/* 3 Bucket Cards + Standard vs Actual Chart */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
          <div className="xl:col-span-7 grid grid-cols-1 md:grid-cols-3 gap-3">
            {active503020.buckets.map((b, idx) => {
              const barColor = getBucketBarColor(b.bucket);
              const fillRatio = Math.min(1, Math.max(0, b.actualPct / 100));
              const targetMarkerPct = b.targetPct;
              const isOverBad = b.status === 'OVER' || b.status === 'BAD';
              return (
                <motion.div
                  key={b.bucket}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.24, delay: idx * 0.05, ease: FINPULSE_EASE }}
                  whileHover={CARD_HOVER}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {b.label} · {b.targetPct}%
                        </span>
                        <CardInfoButton
                          infoKey={
                            b.bucket === 'NEEDS'
                              ? 'analytics_503020_needs'
                              : b.bucket === 'WANTS'
                                ? 'analytics_503020_wants'
                                : 'analytics_503020_savings'
                          }
                          iconClassName="w-3 h-3"
                        />
                      </div>
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap ${getRuleBadgeClasses(
                          b.status
                        )}`}
                      >
                        {b.statusLabel}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                        {b.actualPct}%
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500">
                        Target {b.targetPct}%
                      </span>
                    </div>

                    <div className="relative h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <motion.div
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: fillRatio }}
                        transition={{ duration: 0.45 }}
                        style={{
                          originX: 0,
                          backgroundColor: isOverBad ? '#ef4444' : barColor,
                        }}
                        className="h-full w-full rounded-full"
                      />
                      <span
                        title={`Target ${b.targetPct}%`}
                        style={{ left: `${targetMarkerPct}%` }}
                        className="absolute top-0 bottom-0 w-0.5 bg-slate-900/70 dark:bg-white/80"
                      />
                    </div>

                    <div className="text-xs font-mono tabular-nums flex items-center justify-between text-slate-700 dark:text-slate-300">
                      <span>{formatCurrency(b.actualAmount, preferences)}</span>
                      <span className="text-[11px] text-slate-500">
                        / {formatCurrency(b.targetAmount, preferences)}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {b.bucket === 'SAVINGS_DEBT'
                        ? b.varianceAmount >= 0
                          ? `+${formatCurrency(b.varianceAmount, preferences)} ahead of 20% goal`
                          : `${formatCurrency(Math.abs(b.varianceAmount), preferences)} short of 20% goal`
                        : b.varianceAmount <= 0
                          ? `${formatCurrency(Math.abs(b.varianceAmount), preferences)} under limit`
                          : `+${formatCurrency(b.varianceAmount, preferences)} over ${b.targetPct}% cap`}
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      {b.covers}
                    </p>
                    {b.categories.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {b.categories.slice(0, 4).map((cat) => (
                          <span
                            key={cat.typeId}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-[10px] text-slate-600 dark:text-slate-300"
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: cat.color }}
                            />
                            <span className="truncate max-w-[90px]">{cat.name}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>

          <div className="xl:col-span-5 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/20 flex flex-col justify-between">
            <div className="mb-2">
              <div className="flex items-center gap-1.5">
                <h3 className="font-display text-sm font-semibold">
                  Standard Target % vs Your Actual %
                </h3>
                <CardInfoButton infoKey="budget_503020" iconClassName="w-3.5 h-3.5" />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Needs ≤50% · Wants ≤30% · Savings & Debt ≥20%
              </p>
            </div>
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart503020Data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} unit="%" />
                  <Tooltip
                    formatter={(val: unknown) => `${Number(val)}%`}
                    contentStyle={tooltipStyle}
                    labelStyle={tooltipLabelStyle}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="targetPct" name="Standard %" fill="#64748b" radius={[4, 4, 0, 0]} />
                  <Bar
                    dataKey="actualPct"
                    name="Actual %"
                    fill={preferences.accentColor || '#10b981'}
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* User Data Behavioral Telemetry & Category Drift Benchmarking */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-5">
        <div>
          <div className="flex items-center gap-1.5">
            <h2 className="font-display text-base font-semibold">
              Spending Behavior & Category Benchmarking
            </h2>
            <CardInfoButton infoKey="analytics_behavior_section" />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Deep patterns derived from your ledger entries, weekend vs. weekday habits, fixed bills,
            and cycle averages.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: 0, ease: FINPULSE_EASE }}
            whileHover={CARD_HOVER}
            className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Avg / Median Transaction
              </span>
              <CardInfoButton infoKey="analytics_avg_median" iconClassName="w-3 h-3" />
            </div>
            <div className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
              {formatCurrency(activeBehavior.avgTransactionAmount, preferences)}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Median: {formatCurrency(activeBehavior.medianTransactionAmount, preferences)}
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: 0.04, ease: FINPULSE_EASE }}
            whileHover={CARD_HOVER}
            className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 min-w-0">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                  Weekend Spend Share
                </span>
                <CardInfoButton infoKey="analytics_weekend_ratio" iconClassName="w-3 h-3" />
              </div>
              <span
                className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${getRuleBadgeClasses(
                  activeBehavior.weekendSharePct <= 35
                    ? 'GOOD'
                    : activeBehavior.weekendSharePct <= 48
                      ? 'OVER'
                      : 'BAD'
                )}`}
              >
                {activeBehavior.weekendSharePct <= 35
                  ? 'Balanced'
                  : activeBehavior.weekendSharePct <= 48
                    ? 'Elevated'
                    : 'Weekend Heavy'}
              </span>
            </div>
            <div className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
              {activeBehavior.weekendSharePct}%
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Sat/Sun {formatCurrency(activeBehavior.weekendSpend, preferences)} ({activeBehavior.weekendCount}) · Weekday{' '}
              {formatCurrency(activeBehavior.weekdaySpend, preferences)} ({activeBehavior.weekdayCount})
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: 0.08, ease: FINPULSE_EASE }}
            whileHover={CARD_HOVER}
            className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 min-w-0">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                  Fixed Matrix Coverage
                </span>
                <CardInfoButton infoKey="analytics_fixed_coverage" iconClassName="w-3 h-3" />
              </div>
              <span
                className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${getRuleBadgeClasses(
                  activeBehavior.fixedCoveragePct <= 50
                    ? 'GOOD'
                    : activeBehavior.fixedCoveragePct <= 70
                      ? 'OVER'
                      : 'BAD'
                )}`}
              >
                {activeBehavior.fixedCoveragePct <= 50
                  ? 'Healthy'
                  : activeBehavior.fixedCoveragePct <= 70
                    ? 'Moderate'
                    : 'Tight'}
              </span>
            </div>
            <div className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
              {activeBehavior.fixedCoveragePct}%
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Discretionary room:{' '}
              <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                {formatCurrency(activeBehavior.discretionaryRemaining, preferences)}
              </span>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: 0.12, ease: FINPULSE_EASE }}
            whileHover={CARD_HOVER}
            className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Top Category & Largest Item
              </span>
              <CardInfoButton infoKey="analytics_top_category" iconClassName="w-3 h-3" />
            </div>
            {activeBehavior.topExpenseCategory ? (
              <>
                <div className="font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white truncate">
                  {activeBehavior.topExpenseCategory.name} ({activeBehavior.topExpenseCategory.sharePct}%)
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {activeBehavior.largestExpense
                    ? `Peak: ${activeBehavior.largestExpense.name} (${formatCurrency(
                        activeBehavior.largestExpense.amount,
                        preferences
                      )})`
                    : 'No outflow entries yet'}
                </div>
              </>
            ) : (
              <div className="text-xs text-slate-500 pt-1">No outflow entries yet</div>
            )}
          </motion.div>
        </div>

        {/* Sortable Category Drift & Benchmarking Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-2 font-medium w-8 text-slate-400">#</th>
                <th className="py-2.5 pr-3 font-medium">
                  <SortButton
                    label="Category"
                    active={driftSortKey === 'name'}
                    direction={driftSortDir}
                    onClick={() => toggleDriftSort('name')}
                  />
                </th>
                <th className="py-2.5 px-3 font-medium">
                  <SortButton
                    label="50/30/20 Pillar"
                    active={driftSortKey === 'bucket'}
                    direction={driftSortDir}
                    onClick={() => toggleDriftSort('bucket')}
                  />
                </th>
                <th className="py-2.5 px-3 font-medium text-right">
                  <SortButton
                    label={effectiveScope === 'cycle' ? 'Selected Cycle' : 'All-Time Total'}
                    align="right"
                    active={driftSortKey === 'currentAmount'}
                    direction={driftSortDir}
                    onClick={() => toggleDriftSort('currentAmount')}
                  />
                </th>
                <th className="py-2.5 px-3 font-medium text-right">
                  <SortButton
                    label="Previous Cycle"
                    align="right"
                    active={driftSortKey === 'prevAmount'}
                    direction={driftSortDir}
                    onClick={() => toggleDriftSort('prevAmount')}
                  />
                </th>
                <th className="py-2.5 px-3 font-medium text-right">
                  <SortButton
                    label="All-Time Avg / Cycle"
                    align="right"
                    active={driftSortKey === 'allTimeAvgPerCycle'}
                    direction={driftSortDir}
                    onClick={() => toggleDriftSort('allTimeAvgPerCycle')}
                  />
                </th>
                <th className="py-2.5 pl-3 font-medium text-right">
                  <SortButton
                    label="Drift vs Avg"
                    align="right"
                    active={driftSortKey === 'deltaVsAvgPct'}
                    direction={driftSortDir}
                    onClick={() => toggleDriftSort('deltaVsAvgPct')}
                  />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {sortedDriftRows.map((row, idx) => (
                <tr key={row.typeId} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                  <td className="py-2.5 pr-2 font-mono tabular-nums text-slate-400">
                    {idx + 1}
                  </td>
                  <td className="py-2.5 pr-3 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: row.color }}
                      />
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {row.name}
                      </span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {getBucketLabel(row.bucket)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                    {formatCurrency(row.currentAmount, preferences)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {row.prevAmount !== null ? formatCurrency(row.prevAmount, preferences) : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    {formatCurrency(row.allTimeAvgPerCycle, preferences)}
                  </td>
                  <td className="py-2.5 pl-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {row.deltaVsAvgPct !== null ? (
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          row.trend === 'UP'
                            ? 'text-amber-600 dark:text-amber-400'
                            : row.trend === 'DOWN'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-500'
                        }`}
                      >
                        {row.trend === 'UP' ? (
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        ) : row.trend === 'DOWN' ? (
                          <ArrowDownRight className="w-3.5 h-3.5" />
                        ) : (
                          <Minus className="w-3 h-3" />
                        )}
                        {row.deltaVsAvgPct > 0 ? `+${row.deltaVsAvgPct}%` : `${row.deltaVsAvgPct}%`}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cycle-over-Cycle & Month-over-Month Comparisons */}
      {analytics && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="font-display text-base font-semibold">
                  Cycle-over-Cycle & Month-over-Month Comparison
                </h2>
                <CardInfoButton infoKey="analytics_cycle_comparison" />
              </div>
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
                  contentStyle={tooltipStyle}
                  labelStyle={tooltipLabelStyle}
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
                  <th className="py-2.5 pr-2 font-medium w-8 text-slate-400">#</th>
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
                {sortedComparisons.map((c, idx) => (
                  <tr key={c.cycleId} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 pr-2 font-mono tabular-nums text-slate-400">
                      {idx + 1}
                    </td>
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
          <div className="flex items-center gap-1.5">
            <h3 className="font-display text-sm font-semibold">Year-over-Year (YoY) Comparison</h3>
            <CardInfoButton infoKey="analytics_yoy" iconClassName="w-3.5 h-3.5" />
          </div>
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
          <div className="flex items-center gap-1.5">
            <h3 className="font-display text-sm font-semibold">Actionable Improvements & Alerts</h3>
            <CardInfoButton infoKey="analytics_insights" iconClassName="w-3.5 h-3.5" />
          </div>
          <div className="space-y-2.5">
            {(analytics?.insights || []).map((ins) => (
              <div
                key={ins.id}
                className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 space-y-1"
              >
                <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                  <div className="flex items-center gap-2">
                    {ins.severity === 'positive' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : ins.severity === 'warning' || ins.severity === 'alert' ? (
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                    ) : (
                      <Info className="w-4 h-4 text-sky-500 shrink-0" />
                    )}
                    <span>{ins.title}</span>
                  </div>
                  {ins.metricLabel && (
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                      {ins.metricLabel}
                    </span>
                  )}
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
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-emerald-500" />
              <h3 className="font-display text-base font-semibold">Financial Plans & Targets</h3>
              <CardInfoButton infoKey="analytics_plans" />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Overall Goal Progress:{' '}
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                {overall.plansCompletionPct}%
              </span>{' '}
              ({formatCurrency(overall.plansTotalSaved, preferences)} /{' '}
              {formatCurrency(overall.plansTotalTarget, preferences)}) · Required total pace:{' '}
              <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                {formatCurrency(totalPlanMonthlyRequired, preferences)}/mo
              </span>{' '}
              (20% Savings bucket:{' '}
              <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                {formatCurrency(savingsBucketActual, preferences)}
              </span>
              )
            </p>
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
          {plans.map((plan, idx) => {
            const pct = Math.min(100, Math.round((plan.currentAmount / plan.targetAmount) * 100));
            const monthlyReq = calcMonthlyRequired(plan);
            return (
              <motion.div
                key={plan.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.22,
                  delay: Math.min(idx * 0.04, 0.2),
                  ease: FINPULSE_EASE,
                }}
                whileHover={CARD_HOVER}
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
                    disabled={deletingPlanId === plan.id || updatingPlanId === plan.id}
                    onClick={async () => {
                      if (deletingPlanId !== null || inFlightRef.current) return;
                      const ok = await confirm({
                        title: 'Delete Financial Plan?',
                        description: `Are you sure you want to permanently delete "${plan.title}"? This action cannot be undone.`,
                        confirmText: 'Delete Plan',
                      });
                      if (!ok) return;
                      inFlightRef.current = true;
                      setDeletingPlanId(plan.id);
                      try {
                        await onDeletePlan(plan.id);
                      } finally {
                        inFlightRef.current = false;
                        setDeletingPlanId(null);
                      }
                    }}
                    aria-label={`Delete ${plan.title}`}
                    className="p-1 text-slate-400 hover:text-red-500 cursor-pointer disabled:opacity-45"
                  >
                    {deletingPlanId === plan.id ? (
                      <span className="inline-block w-3.5 h-3.5 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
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
                      disabled={updatingPlanId === plan.id || deletingPlanId === plan.id}
                      onClick={async () => {
                        const add = Number(contribAmounts[plan.id]);
                        if (!Number.isFinite(add) || add <= 0 || updatingPlanId !== null || inFlightRef.current) return;
                        const ok = await confirm({
                          title: 'Add Plan Contribution?',
                          description: `Add ${formatCurrency(add, preferences)} to "${plan.title}" saved progress?`,
                          confirmText: 'Add Amount',
                          tone: 'warning',
                        });
                        if (!ok) return;
                        inFlightRef.current = true;
                        setUpdatingPlanId(plan.id);
                        try {
                          await onUpdatePlan(plan.id, {
                            currentAmount: plan.currentAmount + add,
                          });
                          setContribAmounts((prev) => ({ ...prev, [plan.id]: '' }));
                        } finally {
                          inFlightRef.current = false;
                          setUpdatingPlanId(null);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-medium cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
                    >
                      {updatingPlanId === plan.id ? 'Saving...' : 'Add'}
                    </button>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Official Financial & Cashflow Statement Generator */}
      <div
        data-tour="analytics-statement"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-5 min-w-0"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-500 shrink-0" />
              <h2 className="font-display text-base font-semibold">
                Official Financial &amp; Cashflow Statement
              </h2>
              <CardInfoButton infoKey="analytics_statement" />
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select a reporting window (Day, Week, Month, 3 Months, Year, or Custom date range) and export an institutional A4 PDF or CSV statement.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => downloadStatementCsv(statementReport, preferences)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => downloadStatementPdf(statementReport, preferences)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:opacity-95 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PDF Statement</span>
            </button>
          </div>
        </div>

        {/* Period Presets & Custom Date Inputs */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            {(
              [
                { id: 'day', label: 'Day' },
                { id: 'week', label: 'Week' },
                { id: 'month', label: 'Month' },
                { id: 'quarter', label: '3 Months' },
                { id: 'year', label: 'Year' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatementPreset(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  statementPreset === opt.id
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950 shadow-xs'
                    : 'bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-emerald-500/60'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {statementPreset === 'custom' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full sm:w-auto min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[11px] font-medium text-slate-500 shrink-0">From</span>
                <input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  aria-label="Statement start date"
                  className="w-full min-w-0 max-w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[11px] font-medium text-slate-500 shrink-0">To</span>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  aria-label="Statement end date"
                  className="w-full min-w-0 max-w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
                />
              </div>
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
              <CalendarRange className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>
                {formatDisplayDate(statementReport.startDate, preferences.dateFormat)} —{' '}
                {formatDisplayDate(statementReport.endDate, preferences.dateFormat)}
              </span>
            </div>
          )}
        </div>

        {/* Institutional On-Screen Statement Preview */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d1320] overflow-hidden shadow-xs">
          {/* Dark Header Banner */}
          <div className="px-4 sm:px-6 py-4 bg-slate-900 text-white border-b-2 border-emerald-500 flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-0.5">
              <div className="font-display text-base font-bold text-emerald-400 tracking-tight">
                FinPulse
              </div>
              <div className="text-xs font-semibold tracking-wider uppercase text-slate-100">
                Official Financial &amp; Cashflow Statement
              </div>
            </div>
            <div className="text-left sm:text-right font-mono text-[11px] text-slate-300 space-y-0.5">
              <div>
                Ref: <span className="text-white font-semibold">{statementReport.statementId}</span>
              </div>
              <div>Issued: {statementReport.generatedAtText}</div>
              <div>Timezone: {statementReport.timezone}</div>
            </div>
          </div>

          <div className="p-4 sm:p-6 space-y-5">
            {/* Account & Statement Metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs">
              <div className="min-w-0 space-y-0.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Account Holder
                </div>
                <div className="font-semibold text-slate-900 dark:text-white truncate">
                  {statementReport.accountHolder}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {statementReport.accountEmail}
                </div>
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Statement Period
                </div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {statementReport.periodLabel}
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {formatDisplayDate(statementReport.startDate, preferences.dateFormat)} to{' '}
                  {formatDisplayDate(statementReport.endDate, preferences.dateFormat)}
                </div>
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Region &amp; Currency
                </div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {statementReport.country} · {statementReport.currencyCode}
                </div>
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {statementReport.transactionCount} Verified{' '}
                  {statementReport.transactionCount === 1 ? 'Transaction' : 'Transactions'}
                </div>
              </div>
            </div>

            {/* 4 Executive Summary Totals */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Total Credits (Income)
                </div>
                <div className="font-mono text-base sm:text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                  {formatCurrency(statementReport.totalIncome, preferences)}
                </div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Total Debits (Expenses)
                </div>
                <div className="font-mono text-base sm:text-lg font-bold tabular-nums text-red-600 dark:text-red-400 mt-1">
                  {formatCurrency(statementReport.totalExpenses, preferences)}
                </div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Total Savings ({statementReport.savingsRatePct}%)
                </div>
                <div className="font-mono text-base sm:text-lg font-bold tabular-nums text-sky-600 dark:text-sky-400 mt-1">
                  {formatCurrency(statementReport.totalSavings, preferences)}
                </div>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Net Cashflow Balance
                </div>
                <div
                  className={`font-mono text-base sm:text-lg font-bold tabular-nums mt-1 ${
                    statementReport.netCashflow >= 0
                      ? 'text-slate-900 dark:text-white'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatCurrency(statementReport.netCashflow, preferences)}
                </div>
              </div>
            </div>

            {/* Category Breakdown Preview */}
            {statementReport.categorySummaries.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Category Summary
                </div>
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-2 px-3 font-semibold">Category</th>
                        <th className="py-2 px-3 font-semibold">Nature</th>
                        <th className="py-2 px-3 font-semibold text-right">Entries</th>
                        <th className="py-2 px-3 font-semibold text-right">Total Amount</th>
                        <th className="py-2 px-3 font-semibold text-right">Share</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {statementReport.categorySummaries.map((c) => (
                        <tr key={`${c.typeId}-${c.kind}`}>
                          <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100">
                            {c.name}
                          </td>
                          <td className="py-2 px-3 text-slate-500">{c.kind}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">{c.count}</td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                            {formatCurrency(c.amount, preferences)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-500">
                            {c.sharePct}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Itemized Transactions Preview */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Itemized Transaction Statement
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  Showing {statementReport.lines.length}{' '}
                  {statementReport.lines.length === 1 ? 'entry' : 'entries'}
                </span>
              </div>

              {statementReport.lines.length === 0 ? (
                <div className="py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400 rounded-lg border border-dashed border-slate-200 dark:border-slate-800">
                  No ledger entries recorded between{' '}
                  {formatDisplayDate(statementReport.startDate, preferences.dateFormat)} and{' '}
                  {formatDisplayDate(statementReport.endDate, preferences.dateFormat)}. Try selecting
                  Month, 3 Months, Year, or a Custom date range.
                </div>
              ) : (
                <div className="overflow-x-auto max-h-[360px] overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-900 text-white z-10">
                      <tr>
                        <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Date</th>
                        <th className="py-2.5 px-3 font-semibold">Particulars / Description</th>
                        <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Category</th>
                        <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Type</th>
                        <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                          Amount
                        </th>
                        <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                          Running Balance
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {statementReport.lines.map((line) => (
                        <tr
                          key={line.id}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/30"
                        >
                          <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-300">
                            {line.formattedDate}
                          </td>
                          <td className="py-2 px-3 text-slate-900 dark:text-slate-100">
                            <div className="font-medium">{line.name}</div>
                            {line.note && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {line.note}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                            {line.categoryName}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap text-slate-500">
                            {line.kind}
                          </td>
                          <td
                            className={`py-2 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                              line.signedAmount >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : line.kind === 'SAVINGS'
                                  ? 'text-sky-600 dark:text-sky-400'
                                  : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {line.signedAmount >= 0 ? '+' : '-'}
                            {formatCurrency(Math.abs(line.signedAmount), preferences)}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                            {formatCurrency(line.runningBalance, preferences)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Verification & Bottom Footer */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <div className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Generated by FinPulse</span>
              </div>
              <div className="font-mono">
                Ref: {statementReport.statementId} · {statementReport.generatedAtText} ({statementReport.timezone})
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Create Plan Modal */}
      <AnimatePresence>
      {planModalOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.18, ease: FINPULSE_EASE }}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-base font-semibold">Create Financial Plan</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (creatingPlan || inFlightRef.current) return;
                const target = Number(targetAmount);
                const cur = Number(currentAmount || 0);
                if (!title.trim() || !Number.isFinite(target) || target <= 0) return;
                inFlightRef.current = true;
                setCreatingPlan(true);
                try {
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
                } finally {
                  inFlightRef.current = false;
                  setCreatingPlan(false);
                }
              }}
              className="space-y-3.5 min-w-0"
            >
              <div className="space-y-1 min-w-0">
                <label className="block text-xs font-medium text-slate-500">Goal Title</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Emergency Fund, Laptop Upgrade"
                  className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">Target Amount</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={targetAmount}
                    onChange={(e) => setTargetAmount(e.target.value)}
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-mono"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">Saved So Far</label>
                  <input
                    type="number"
                    min="0"
                    value={currentAmount}
                    onChange={(e) => setCurrentAmount(e.target.value)}
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">Target Date</label>
                  <input
                    type="date"
                    required
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">Accent Color</label>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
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

              <div className="space-y-1 min-w-0">
                <label className="block text-xs font-medium text-slate-500">Note (Optional)</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={creatingPlan}
                  onClick={() => setPlanModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingPlan}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {creatingPlan && (
                    <span className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>{creatingPlan ? 'Creating...' : 'Create Plan'}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}
