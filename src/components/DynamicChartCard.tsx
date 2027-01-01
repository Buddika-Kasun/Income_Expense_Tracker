import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AreaChart as AreaIcon,
  BarChart2,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Layers,
  Pencil,
  PieChart as PieIcon,
  Trash2,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CardEvalContext, evaluateBuilderChart } from '../lib/cardBuilder';
import { formatCurrency } from '../lib/formatters';
import {
  BillingCycleItem,
  ChartVariant,
  CustomTypeItem,
  CycleAnalyticsPayload,
  CycleEntryItem,
  DashboardWidgetItem,
  FinancialPlanItem,
  MatrixPayload,
  OverallAnalyticsPayload,
  UserPreferences,
} from '../shared/types';
import { CardInfoButton } from './CardInfoButton';
import { useConfirm } from './ConfirmDialog';

interface DynamicChartCardProps {
  widget: DashboardWidgetItem;
  analytics: CycleAnalyticsPayload;
  overall: OverallAnalyticsPayload;
  cycles: BillingCycleItem[];
  entries: CycleEntryItem[];
  types: CustomTypeItem[];
  matrix: MatrixPayload;
  plans: FinancialPlanItem[];
  preferences: UserPreferences;
  isDark: boolean;
  editMode: boolean;
  disabled?: boolean;
  onChangeChartType: (id: number, chartType: ChartVariant) => Promise<void> | void;
  onChangeSpan: (id: number, colSpan: number) => Promise<void> | void;
  onMove: (id: number, direction: -1 | 1) => Promise<void> | void;
  onToggleVisibility: (id: number) => Promise<void> | void;
  onEdit?: (widget: DashboardWidgetItem) => void;
  onDelete: (id: number) => Promise<void> | void;
}

const CHART_SWITCHER_OPTIONS: Array<{ value: ChartVariant; label: string; icon: typeof BarChart2 }> = [
  { value: 'bar', label: 'Bar', icon: BarChart2 },
  { value: 'stacked_bar', label: 'Stacked', icon: Layers },
  { value: 'line', label: 'Line', icon: Activity },
  { value: 'area', label: 'Area', icon: AreaIcon },
  { value: 'donut', label: 'Donut', icon: PieIcon },
];

export function DynamicChartCard({
  widget,
  analytics,
  overall,
  cycles,
  entries,
  types,
  matrix,
  plans,
  preferences,
  isDark,
  editMode,
  disabled = false,
  onChangeChartType,
  onChangeSpan,
  onMove,
  onToggleVisibility,
  onEdit,
  onDelete,
}: DynamicChartCardProps) {
  const confirm = useConfirm();
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const inFlightRef = useRef(false);
  const isBusy = disabled || busyAction !== null;

  const runAction = async (
    actionKey: string,
    confirmOpts: {
      title: string;
      description: string;
      confirmText: string;
      tone?: 'danger' | 'warning';
    } | null,
    fn: () => Promise<void> | void,
  ) => {
    if (inFlightRef.current || isBusy) return;
    if (confirmOpts) {
      const ok = await confirm(confirmOpts);
      if (!ok) return;
    }
    inFlightRef.current = true;
    setBusyAction(actionKey);
    try {
      await fn();
    } finally {
      inFlightRef.current = false;
      setBusyAction(null);
    }
  };
  const datasetKey = String(widget.config?.dataset || 'daily_velocity');
  const isBuilderCard = widget.config?.source === 'builder';
  const gridStroke = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)';
  const tickColor = isDark ? '#94a3b8' : '#64748b';
  const accent = preferences.accentColor || '#10b981';

  const spanClass =
    widget.colSpan >= 4
      ? 'md:col-span-2 xl:col-span-4'
      : widget.colSpan === 3
        ? 'md:col-span-2 xl:col-span-3'
        : widget.colSpan === 2
          ? 'md:col-span-2 xl:col-span-2'
          : 'md:col-span-1 xl:col-span-1';

  let data: Array<Record<string, string | number>> = [];
  let series: Array<{ key: string; name: string; color: string }> = [];
  let labelKey = 'label';

  if (isBuilderCard) {
    const evalCtx: CardEvalContext = {
      cycles,
      entries,
      types,
      matrix,
      plans,
      analytics,
      overall,
      preferences,
    };
    const points = evaluateBuilderChart(widget.config, evalCtx);
    labelKey = 'label';
    data = points.map((p) => ({
      label: p.label,
      value: p.value,
      color: p.color,
    }));
    series = [{ key: 'value', name: widget.title, color: accent }];
  } else if (datasetKey === 'overall_categories' || datasetKey === 'category_pivot') {
    const pivot =
      datasetKey === 'overall_categories' ? overall.overallCategoryPivot : analytics.categoryPivot;
    labelKey = 'name';
    data = pivot.map((c) => ({
      name: c.name,
      amount: c.amount,
      prevCycleAmount: c.prevCycleAmount ?? 0,
      color: c.color,
    }));
    series = [{ key: 'amount', name: 'Total Spend', color: accent }];
  } else if (datasetKey === 'monthly_trend') {
    labelKey = 'month';
    data = overall.monthlyTrend.map((m) => ({
      month: m.month,
      income: m.income,
      consumption: m.consumption,
      savings: m.savings,
    }));
    series = [
      { key: 'income', name: 'Income', color: '#10b981' },
      { key: 'consumption', name: 'Consumption', color: '#ec4899' },
      { key: 'savings', name: 'Savings', color: '#3b82f6' },
    ];
  } else if (datasetKey === 'daily_velocity') {
    labelKey = 'label';
    data = analytics.dailyVelocity.map((d) => ({
      label: d.label,
      dailyOutflow: d.dailyOutflow,
      dailyConsumption: d.dailyConsumption,
      cumulativeOutflow: d.cumulativeOutflow,
      idealPace: d.idealPace,
    }));
    series =
      widget.chartType === 'area' || widget.chartType === 'line'
        ? [
            { key: 'cumulativeOutflow', name: 'Cumulative Spend', color: accent },
            { key: 'idealPace', name: 'Ideal Linear Pace', color: '#64748b' },
          ]
        : [
            { key: 'dailyConsumption', name: 'Consumption', color: accent },
            { key: 'dailyOutflow', name: 'Total Outflow', color: '#3b82f6' },
          ];
  } else if (datasetKey === 'cycle_comparison') {
    labelKey = 'shortLabel';
    data = analytics.cycleComparisons.map((c) => ({
      shortLabel: c.shortLabel,
      income: c.income,
      consumption: c.consumption,
      savings: c.savings,
    }));
    series = [
      { key: 'income', name: 'Income', color: '#10b981' },
      { key: 'consumption', name: 'Consumption', color: '#ec4899' },
      { key: 'savings', name: 'Savings', color: '#3b82f6' },
    ];
  } else if (datasetKey === 'income_vs_outflow') {
    labelKey = 'shortLabel';
    data = analytics.cycleComparisons.map((c) => ({
      shortLabel: c.shortLabel,
      income: c.income,
      consumption: c.consumption,
      savings: c.savings,
    }));
    series = [
      { key: 'consumption', name: 'Consumption', color: '#ec4899' },
      { key: 'savings', name: 'Savings', color: '#3b82f6' },
      { key: 'income', name: 'Total Income', color: accent },
    ];
  } else if (datasetKey === 'budget_503020') {
    labelKey = 'label';
    const bData = (analytics?.budget503020 || overall.budget503020).buckets;
    data = bData.map((b) => ({
      label: b.label,
      targetPct: b.targetPct,
      actualPct: b.actualPct,
      color: b.bucket === 'NEEDS' ? '#3b82f6' : b.bucket === 'WANTS' ? '#ec4899' : '#10b981',
    }));
    series = [
      { key: 'targetPct', name: 'Standard %', color: '#64748b' },
      { key: 'actualPct', name: 'Your Actual %', color: accent },
    ];
  }

  const donutData =
    datasetKey === 'overall_categories' || datasetKey === 'category_pivot'
      ? (datasetKey === 'overall_categories'
          ? overall.overallCategoryPivot
          : analytics.categoryPivot
        ).map((c) => ({
          name: c.name,
          value: c.amount,
          color: c.color,
        }))
      : datasetKey === 'income_vs_outflow'
        ? [
            { name: 'Consumption', value: overall.totalConsumption, color: '#ec4899' },
            { name: 'Savings', value: overall.totalSavings, color: '#3b82f6' },
            { name: 'Net Remaining', value: Math.max(0, overall.netRemaining), color: accent },
          ].filter((d) => d.value > 0)
        : data.map((d, idx) => ({
            name: String(d[labelKey]),
            value: Number(d[series[0]?.key] || 0),
            color:
              typeof d.color === 'string'
                ? d.color
                : ['#10b981', '#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4'][idx % 6],
          }));

  const tooltipFormatter = (value: unknown) => {
    const num = Number(value);
    if (!Number.isFinite(num)) return String(value ?? '');
    if (
      datasetKey === 'budget_503020' ||
      widget.config?.valueFormat === 'percent' ||
      widget.config?.aggregation === 'PCT_OF_INCOME'
    ) {
      return `${num}%`;
    }
    if (widget.config?.valueFormat === 'number' || widget.config?.aggregation === 'COUNT') {
      return String(num);
    }
    return formatCurrency(num, preferences);
  };

  const tooltipStyle = {
    backgroundColor: isDark ? '#0f172a' : '#ffffff',
    borderColor: isDark ? '#1e293b' : '#e2e8f0',
    borderRadius: '10px',
    fontSize: '12px',
    color: isDark ? '#f8fafc' : '#0f172a',
  };
  const tooltipItemStyle = {
    color: isDark ? '#f8fafc' : '#0f172a',
  };
  const tooltipLabelStyle = {
    color: isDark ? '#cbd5e1' : '#334155',
    fontWeight: 600,
  };

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24 }}
      className={`${spanClass} rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 flex flex-col gap-4`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-1.5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {widget.title}
          </h3>
          <CardInfoButton
            infoKey={isBuilderCard ? undefined : datasetKey}
            title={widget.title}
            builderConfig={widget.config}
          />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/60">
            {CHART_SWITCHER_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = widget.chartType === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    if (active) return;
                    void runAction(
                      `chart-${opt.value}`,
                      {
                        title: 'Change Chart Style?',
                        description: `Switch "${widget.title}" to ${opt.label} chart view?`,
                        confirmText: `Use ${opt.label}`,
                        tone: 'warning',
                      },
                      () => onChangeChartType(widget.id, opt.value),
                    );
                  }}
                  title={`Switch to ${opt.label} chart`}
                  aria-label={`Switch to ${opt.label} chart`}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {busyAction === `chart-${opt.value}` ? (
                    <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Icon className="w-3.5 h-3.5" />
                  )}
                  <span className="hidden sm:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {editMode && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void runAction(
                    'move-left',
                    {
                      title: 'Move Card Earlier?',
                      description: `Move "${widget.title}" earlier in the layout?`,
                      confirmText: 'Move Card',
                      tone: 'warning',
                    },
                    () => onMove(widget.id, -1),
                  )
                }
                title="Move earlier"
                aria-label="Move card earlier"
                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer disabled:opacity-50"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void runAction(
                    'move-right',
                    {
                      title: 'Move Card Later?',
                      description: `Move "${widget.title}" later in the layout?`,
                      confirmText: 'Move Card',
                      tone: 'warning',
                    },
                    () => onMove(widget.id, 1),
                  )
                }
                title="Move later"
                aria-label="Move card later"
                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer disabled:opacity-50"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <select
                value={widget.colSpan}
                disabled={isBusy}
                onChange={(e) => {
                  const nextSpan = Number(e.target.value);
                  if (nextSpan === widget.colSpan) return;
                  void runAction(
                    'span',
                    {
                      title: 'Resize Card Width?',
                      description: `Change "${widget.title}" width to ${nextSpan} column${nextSpan === 1 ? '' : 's'}?`,
                      confirmText: 'Apply Width',
                      tone: 'warning',
                    },
                    () => onChangeSpan(widget.id, nextSpan),
                  );
                }}
                aria-label="Card column width"
                className="px-1.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-transparent text-[11px] font-mono disabled:opacity-50"
              >
                <option value={1}>1 col</option>
                <option value={2}>2 col</option>
                <option value={3}>3 col</option>
                <option value={4}>4 col</option>
              </select>
              {onEdit && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onEdit(widget)}
                  title="Edit card"
                  aria-label="Edit card"
                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-emerald-600 cursor-pointer disabled:opacity-50"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                disabled={isBusy}
                onClick={() =>
                  void runAction(
                    'hide',
                    {
                      title: 'Hide Chart Card?',
                      description: `Remove "${widget.title}" from this page? You can restore it later from the hidden cards tray/library.`,
                      confirmText: 'Hide Card',
                      tone: 'warning',
                    },
                    () => onToggleVisibility(widget.id),
                  )
                }
                title="Remove from page"
                aria-label="Remove from page"
                className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-amber-500 cursor-pointer disabled:opacity-50"
              >
                {busyAction === 'hide' ? (
                  <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin block" />
                ) : (
                  <EyeOff className="w-3.5 h-3.5" />
                )}
              </button>
              {!widget.isPredefined && (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    void runAction(
                      'delete',
                      {
                        title: 'Delete Custom Chart?',
                        description: `Are you sure you want to permanently delete "${widget.title}"? This action cannot be undone.`,
                        confirmText: 'Delete Chart',
                      },
                      () => onDelete(widget.id),
                    )
                  }
                  title="Delete custom card"
                  aria-label="Delete custom card"
                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-500 cursor-pointer disabled:opacity-50"
                >
                  {busyAction === 'delete' ? (
                    <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin block" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="h-[260px] w-full min-w-0">
        <AnimatePresence mode="wait">
          <motion.div
            key={widget.chartType}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="h-full w-full"
          >
            {data.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No entries recorded for this chart yet.
              </div>
            ) : widget.chartType === 'donut' ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={56}
                    outerRadius={88}
                    paddingAngle={2}
                  >
                    {donutData.map((entry, idx) => (
                      <Cell key={`cell-${idx}`} fill={entry.color} stroke="none" />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={tooltipFormatter}
                    contentStyle={tooltipStyle}
                    itemStyle={tooltipItemStyle}
                    labelStyle={tooltipLabelStyle}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                </PieChart>
              </ResponsiveContainer>
            ) : widget.chartType === 'line' ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey={labelKey} tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} width={58} />
                  <Tooltip
                    formatter={tooltipFormatter}
                    contentStyle={tooltipStyle}
                    itemStyle={series.length <= 1 ? tooltipItemStyle : undefined}
                    labelStyle={tooltipLabelStyle}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  {series.map((s) => (
                    <Line
                      key={s.key}
                      type="monotone"
                      dataKey={s.key}
                      name={s.name}
                      stroke={s.color}
                      strokeWidth={2.2}
                      dot={{ r: 2.5 }}
                      activeDot={{ r: 4.5 }}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            ) : widget.chartType === 'area' ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <defs>
                    {series.map((s) => (
                      <linearGradient key={s.key} id={`grad-${widget.id}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={s.color} stopOpacity={0.32} />
                        <stop offset="95%" stopColor={s.color} stopOpacity={0.02} />
                      </linearGradient>
                    ))}
                  </defs>
                  <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey={labelKey} tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} width={58} />
                  <Tooltip
                    formatter={tooltipFormatter}
                    contentStyle={tooltipStyle}
                    itemStyle={series.length <= 1 ? tooltipItemStyle : undefined}
                    labelStyle={tooltipLabelStyle}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  {series.map((s) => (
                    <Area
                      key={s.key}
                      type="monotone"
                      dataKey={s.key}
                      name={s.name}
                      stroke={s.color}
                      fill={`url(#grad-${widget.id}-${s.key})`}
                      strokeWidth={2}
                    />
                  ))}
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey={labelKey} tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} width={58} />
                  <Tooltip
                    formatter={tooltipFormatter}
                    contentStyle={tooltipStyle}
                    itemStyle={series.length <= 1 ? tooltipItemStyle : undefined}
                    labelStyle={tooltipLabelStyle}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  {series.map((s) => (
                    <Bar
                      key={s.key}
                      dataKey={s.key}
                      name={s.name}
                      fill={s.color}
                      stackId={widget.chartType === 'stacked_bar' ? 'stack' : undefined}
                      radius={[4, 4, 0, 0]}
                    >
                      {(datasetKey === 'overall_categories' ||
                        datasetKey === 'category_pivot' ||
                        isBuilderCard) &&
                      (s.key === 'amount' || s.key === 'value')
                        ? data.map((entry, idx) => (
                            <Cell key={`bar-cell-${idx}`} fill={String(entry.color || s.color)} />
                          ))
                        : null}
                    </Bar>
                  ))}
                </BarChart>
              </ResponsiveContainer>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
