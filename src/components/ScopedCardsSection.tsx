import { AnimatePresence, motion } from 'motion/react';
import { CARD_HOVER, FINPULSE_EASE } from '../lib/motion';
import {
  ChevronLeft,
  ChevronRight,
  EyeOff,
  LayoutGrid,
  Library,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { CardEvalContext, evaluateBuilderKpi } from '../lib/cardBuilder';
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
  SafeCardConfig,
  UserPreferences,
  WidgetPage,
} from '../shared/types';
import { CardBuilderModal } from './CardBuilderModal';
import { CardInfoButton } from './CardInfoButton';
import { useConfirm } from './ConfirmDialog';
import { DynamicChartCard } from './DynamicChartCard';

interface ScopedCardsSectionProps {
  page: WidgetPage;
  title: string;
  analytics: CycleAnalyticsPayload | null;
  overall: OverallAnalyticsPayload;
  cycles: BillingCycleItem[];
  entries: CycleEntryItem[];
  types: CustomTypeItem[];
  matrix: MatrixPayload;
  plans: FinancialPlanItem[];
  preferences: UserPreferences;
  widgets: DashboardWidgetItem[];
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
}

interface ResolvedCard {
  value: string;
  sub: string;
  tone: string;
  badge?: { label: string; className: string };
}

function getStatusBadgeClass(status: 'GOOD' | 'ACHIEVED' | 'OVER' | 'BAD' | 'INFO'): string {
  if (status === 'GOOD' || status === 'ACHIEVED') {
    return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
  }
  if (status === 'OVER') {
    return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
  }
  if (status === 'BAD') {
    return 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30';
  }
  return 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30';
}

export function ScopedCardsSection({
  page,
  title,
  analytics,
  overall,
  cycles,
  entries,
  types,
  matrix,
  plans,
  preferences,
  widgets,
  isDark,
  onAddWidget,
  onPatchWidget,
  onUpdateWidgets,
  onDeleteWidget,
}: ScopedCardsSectionProps) {
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingWidget, setEditingWidget] = useState<DashboardWidgetItem | null>(null);
  const [busyWidgetId, setBusyWidgetId] = useState<number | null>(null);
  const inFlightRef = useRef(false);
  const confirm = useConfirm();

  const pageWidgets = useMemo(
    () =>
      widgets
        .filter((w) => w.page === page)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id),
    [widgets, page]
  );

  const visibleWidgets = useMemo(
    () => pageWidgets.filter((w) => w.isVisible),
    [pageWidgets]
  );

  const catalogWidgets = useMemo(
    () => pageWidgets.filter((w) => !w.isVisible),
    [pageWidgets]
  );

  const evalCtx: CardEvalContext = useMemo(
    () => ({
      cycles,
      entries,
      types,
      matrix,
      plans,
      analytics,
      overall,
      preferences,
    }),
    [cycles, entries, types, matrix, plans, analytics, overall, preferences]
  );

  const resolveScopedKpi = (w: DashboardWidgetItem): ResolvedCard => {
    const customNote = typeof w.config?.note === 'string' && w.config.note.trim() ? w.config.note.trim() : '';

    if (w.config?.source === 'builder') {
      const res = evaluateBuilderKpi(w.config, evalCtx);
      return {
        value: res.formattedValue,
        sub: customNote || res.subtitle,
        tone: 'text-slate-900 dark:text-white',
      };
    }

    const metric = String(w.config?.metric || w.widgetKey);
    const s = analytics?.summary;
    const b50 = (analytics?.budget503020 || overall.budget503020);
    const beh = analytics?.behavior || overall.behavior;

    if (metric === 'ledger_daily_allowance' && s) {
      const status =
        s.totalIncome <= 0
          ? 'INFO'
          : s.safeDailyAllowance >= s.avgDailyOutflow
            ? 'GOOD'
            : 'OVER';
      const label =
        s.totalIncome <= 0
          ? 'No Income'
          : analytics?.cycle.status === 'CLOSED'
            ? 'Closed Avg'
            : s.safeDailyAllowance >= s.avgDailyOutflow
              ? 'Good'
              : 'Tight';
      return {
        value: `${formatCurrency(s.safeDailyAllowance, preferences)}/day`,
        sub:
          customNote ||
          (analytics?.cycle.status === 'CLOSED'
            ? `Cycle avg spend · Ideal budget ${formatCurrency(s.idealDailySpend, preferences)}/day`
            : `${s.remainingDaysInCycle} days left · Ideal ${formatCurrency(s.idealDailySpend, preferences)}/day`),
        tone:
          status === 'GOOD'
            ? 'text-emerald-600 dark:text-emerald-400'
            : status === 'OVER'
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-slate-900 dark:text-white',
        badge: { label, className: getStatusBadgeClass(status) },
      };
    }

    if (metric === 'ledger_daily_spent' && s) {
      const ratio = s.idealDailySpend > 0 ? s.avgDailyOutflow / s.idealDailySpend : 0;
      const status = s.totalIncome <= 0 ? 'INFO' : ratio <= 1 ? 'GOOD' : ratio <= 1.15 ? 'OVER' : 'BAD';
      const label = s.totalIncome <= 0 ? 'Active' : ratio <= 1 ? 'Good' : ratio <= 1.15 ? 'Over Pace' : 'Bad';
      return {
        value: `${formatCurrency(s.avgDailyOutflow, preferences)}/day`,
        sub:
          customNote ||
          `${s.totalDays} elapsed days (${s.expenseDays} spend days) · Consumption ${formatCurrency(s.avgDailyConsumption, preferences)}/day`,
        tone:
          status === 'GOOD'
            ? 'text-emerald-600 dark:text-emerald-400'
            : status === 'OVER'
              ? 'text-amber-600 dark:text-amber-400'
              : status === 'BAD'
                ? 'text-red-600 dark:text-red-400'
                : 'text-slate-900 dark:text-white',
        badge: { label, className: getStatusBadgeClass(status) },
      };
    }

    if (metric === 'ledger_daily_remain' && s) {
      const margin = s.dailyAllowanceRemaining;
      const status = s.totalIncome <= 0 ? 'INFO' : margin >= 0 ? 'GOOD' : 'BAD';
      const label = s.totalIncome <= 0 ? 'Active' : margin >= 0 ? 'Good' : 'Over';
      return {
        value: `${margin >= 0 ? '+' : '-'}${formatCurrency(Math.abs(margin), preferences)}/day`,
        sub:
          customNote ||
          `Remain total ${formatCurrency(s.remainingBalance, preferences)} · Can spend ${formatCurrency(s.safeDailyAllowance, preferences)}/day`,
        tone:
          margin >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400',
        badge: { label, className: getStatusBadgeClass(status) },
      };
    }

    if (metric === 'ledger_projected_closing' && s) {
      const status = s.projectedClosingBalance >= 0 ? 'GOOD' : 'BAD';
      return {
        value: formatCurrency(s.projectedClosingBalance, preferences),
        sub:
          customNote ||
          `After daily pace & ${formatCurrency(s.unpaidMatrixTotal, preferences)} unpaid fixed bills`,
        tone:
          s.projectedClosingBalance >= 0
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-red-600 dark:text-red-400',
        badge: {
          label: s.projectedClosingBalance >= 0 ? 'Good' : 'Risk',
          className: getStatusBadgeClass(status),
        },
      };
    }

    if (metric === 'ledger_503020_health') {
      const needs = b50.buckets.find((b) => b.bucket === 'NEEDS');
      const wants = b50.buckets.find((b) => b.bucket === 'WANTS');
      const sav = b50.buckets.find((b) => b.bucket === 'SAVINGS_DEBT');
      const status = b50.overallStatus === 'NO_DATA' ? 'INFO' : b50.overallStatus;
      return {
        value: `${needs?.actualPct ?? 0}% / ${wants?.actualPct ?? 0}% / ${sav?.actualPct ?? 0}%`,
        sub:
          customNote ||
          `Needs 50% (${needs?.statusLabel}) · Wants 30% (${wants?.statusLabel}) · Savings 20% (${sav?.statusLabel})`,
        tone: 'text-slate-900 dark:text-white',
        badge: { label: b50.overallLabel, className: getStatusBadgeClass(status) },
      };
    }

    if (
      metric === 'analytics_503020_needs' ||
      metric === 'analytics_503020_wants' ||
      metric === 'analytics_503020_savings'
    ) {
      const targetKey =
        metric === 'analytics_503020_needs'
          ? 'NEEDS'
          : metric === 'analytics_503020_wants'
            ? 'WANTS'
            : 'SAVINGS_DEBT';
      const b = b50.buckets.find((x) => x.bucket === targetKey);
      if (b) {
        const st = b.status === 'NO_DATA' ? 'INFO' : b.status;
        return {
          value: `${b.actualPct}%`,
          sub:
            customNote ||
            `${formatCurrency(b.actualAmount, preferences)} vs ${b.targetPct}% target (${formatCurrency(b.targetAmount, preferences)})`,
          tone:
            st === 'GOOD' || st === 'ACHIEVED'
              ? 'text-emerald-600 dark:text-emerald-400'
              : st === 'OVER'
                ? 'text-amber-600 dark:text-amber-400'
                : st === 'BAD'
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-slate-900 dark:text-white',
          badge: { label: b.statusLabel, className: getStatusBadgeClass(st) },
        };
      }
    }

    if (metric === 'analytics_503020_score') {
      const st = b50.overallStatus === 'NO_DATA' ? 'INFO' : b50.overallStatus;
      return {
        value: `${b50.achievedCount} / 3 Pillars`,
        sub:
          customNote ||
          `Unallocated buffer: ${formatCurrency(b50.unallocatedAmount, preferences)} (${b50.unallocatedPct}%)`,
        tone:
          st === 'ACHIEVED' || st === 'GOOD'
            ? 'text-emerald-600 dark:text-emerald-400'
            : st === 'OVER'
              ? 'text-amber-600 dark:text-amber-400'
              : 'text-red-600 dark:text-red-400',
        badge: { label: b50.overallLabel, className: getStatusBadgeClass(st) },
      };
    }

    if (metric === 'analytics_weekend_ratio') {
      const st = beh.weekendSharePct <= 35 ? 'GOOD' : beh.weekendSharePct <= 48 ? 'OVER' : 'BAD';
      return {
        value: `${beh.weekendSharePct}%`,
        sub:
          customNote ||
          `Sat/Sun ${formatCurrency(beh.weekendSpend, preferences)} vs Weekday ${formatCurrency(beh.weekdaySpend, preferences)}`,
        tone: 'text-slate-900 dark:text-white',
        badge: {
          label: beh.weekendSharePct <= 35 ? 'Balanced' : beh.weekendSharePct <= 48 ? 'Elevated' : 'Weekend Heavy',
          className: getStatusBadgeClass(st),
        },
      };
    }

    if (metric === 'analytics_fixed_coverage') {
      const st =
        beh.fixedCoveragePct <= 50 ? 'GOOD' : beh.fixedCoveragePct <= 70 ? 'OVER' : 'BAD';
      return {
        value: `${beh.fixedCoveragePct}%`,
        sub:
          customNote ||
          `Discretionary room: ${formatCurrency(beh.discretionaryRemaining, preferences)} after monthly bills`,
        tone: 'text-slate-900 dark:text-white',
        badge: {
          label: beh.fixedCoveragePct <= 50 ? 'Good' : beh.fixedCoveragePct <= 70 ? 'Moderate' : 'Heavy Load',
          className: getStatusBadgeClass(st),
        },
      };
    }

    return {
      value: '—',
      sub: customNote || 'Custom card',
      tone: 'text-slate-900 dark:text-white',
    };
  };

  const runWidgetUpdate = async (id: number, fn: () => Promise<void>) => {
    if (inFlightRef.current || busyWidgetId !== null) return;
    inFlightRef.current = true;
    setBusyWidgetId(id);
    try {
      await fn();
    } finally {
      inFlightRef.current = false;
      setBusyWidgetId(null);
    }
  };

  const moveWidget = async (id: number, direction: -1 | 1) => {
    const idx = pageWidgets.findIndex((w) => w.id === id);
    const target = idx + direction;
    if (idx < 0 || target < 0 || target >= pageWidgets.length) return;
    const copy = [...pageWidgets];
    const [removed] = copy.splice(idx, 1);
    copy.splice(target, 0, removed);
    const reordered = copy.map((w, i) => ({ ...w, sortOrder: i }));
    const otherWidgets = widgets.filter((w) => w.page !== page);
    await runWidgetUpdate(id, () => onUpdateWidgets([...otherWidgets, ...reordered]));
  };

  return (
    <div className="space-y-3">
      {/* Toolbar: Card Library + Create Card + Manage Cards */}
      <div
        data-tour={`${page}-cards-toolbar`}
        className="flex flex-wrap items-center justify-between gap-2.5"
      >
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-display font-semibold text-slate-800 dark:text-slate-200">
            {title}
          </span>
          <span className="font-mono tabular-nums">
            · {visibleWidgets.length} active · {catalogWidgets.length} in library
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={() => setLibraryOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
              libraryOpen
                ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Library className="w-3.5 h-3.5" />
            <span>
              {libraryOpen
                ? 'Hide Card Library'
                : `Pre-built Cards (${catalogWidgets.length})`}
            </span>
          </button>

          {visibleWidgets.length > 0 && (
            <button
              type="button"
              onClick={() => setEditMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                editMode
                  ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{editMode ? 'Done' : 'Edit Layout'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setEditingWidget(null);
              setBuilderOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-95 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Card</span>
          </button>
        </div>
      </div>

      {/* Collapsible Pre-built & Hidden Cards Library Drawer */}
      <AnimatePresence>
        {libraryOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900/40 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  Card Library — add pre-built or saved cards to this page, edit them, or remove custom cards
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pre-built cards stay saved in the library when removed from the page
                </span>
              </div>

              {catalogWidgets.length === 0 ? (
                <div className="text-xs text-slate-500 dark:text-slate-400 py-2">
                  All pre-built and custom cards are currently added to the page. Click remove (eye icon) on any card to move it back here, or create a new card.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                  {catalogWidgets.map((w, idx) => {
                    const preview = w.kind === 'KPI' ? resolveScopedKpi(w) : null;
                    return (
                      <motion.div
                        key={w.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: 0.2,
                          delay: Math.min(idx * 0.03, 0.2),
                          ease: FINPULSE_EASE,
                        }}
                        whileHover={CARD_HOVER}
                        className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col justify-between gap-2"
                      >
                        <div className="space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1 min-w-0">
                              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {w.title}
                              </span>
                              <CardInfoButton
                                infoKey={String(w.config?.metric || w.config?.dataset || w.widgetKey)}
                                title={w.title}
                                builderConfig={w.config}
                                iconClassName="w-3 h-3"
                              />
                            </div>
                            <span className="text-[10px] font-mono text-slate-400 shrink-0">
                              {w.isPredefined ? 'Pre-built' : 'Custom'}
                            </span>
                          </div>
                          {preview ? (
                            <div className="flex items-center gap-2 flex-wrap">
                              {(() => {
                                const vc =
                                  typeof w.config?.valueColor === 'string' &&
                                  /^#[0-9a-fA-F]{6}$/.test(w.config.valueColor)
                                    ? w.config.valueColor
                                    : null;
                                const isDefaultWhite = vc?.toLowerCase() === '#ffffff';
                                return (
                                  <span
                                    className={`font-mono text-sm font-bold tabular-nums ${
                                      isDefaultWhite
                                        ? 'text-slate-900 dark:text-white'
                                        : vc
                                          ? ''
                                          : preview.tone
                                    }`}
                                    style={vc && !isDefaultWhite ? { color: vc } : undefined}
                                  >
                                    {preview.value}
                                  </span>
                                );
                              })()}
                              {preview.badge && (
                                <span
                                  className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${preview.badge.className}`}
                                >
                                  {preview.badge.label}
                                </span>
                              )}
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-500">
                              Interactive {w.chartType.toUpperCase()} Chart Widget
                            </div>
                          )}
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                            {preview?.sub || (typeof w.config?.note === 'string' ? w.config.note : '')}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                          <button
                            type="button"
                            disabled={busyWidgetId !== null}
                            onClick={async () => {
                              const ok = await confirm({
                                title: 'Add Card to Page?',
                                description: `Pin "${w.title}" onto this page?`,
                                confirmText: 'Add to Page',
                                tone: 'warning',
                              });
                              if (ok) {
                                await runWidgetUpdate(w.id, () =>
                                  onPatchWidget(w.id, { isVisible: true }),
                                );
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500 text-slate-950 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            {busyWidgetId === w.id ? (
                              <span className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                            ) : (
                              <Plus className="w-3 h-3" />
                            )}
                            <span>{busyWidgetId === w.id ? 'Adding...' : 'Add to Page'}</span>
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busyWidgetId !== null}
                              onClick={() => {
                                setEditingWidget(w);
                                setBuilderOpen(true);
                              }}
                              title="Edit card"
                              aria-label={`Edit ${w.title}`}
                              className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-emerald-600 cursor-pointer disabled:opacity-50"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            {!w.isPredefined && (
                              <button
                                type="button"
                                disabled={busyWidgetId !== null}
                                onClick={async () => {
                                  const ok = await confirm({
                                    title: 'Delete Custom Card?',
                                    description: `Are you sure you want to permanently delete "${w.title}"? This action cannot be undone.`,
                                    confirmText: 'Delete Card',
                                  });
                                  if (ok) {
                                    await runWidgetUpdate(w.id, () => onDeleteWidget(w.id));
                                  }
                                }}
                                title="Delete custom card permanently"
                                aria-label={`Delete ${w.title}`}
                                className="p-1.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-500 cursor-pointer disabled:opacity-50"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Pinned Cards Bento Grid */}
      {visibleWidgets.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {visibleWidgets.map((widget, idx) => {
            if (widget.kind === 'CHART' && analytics) {
              return (
                <DynamicChartCard
                  key={widget.id}
                  widget={widget}
                  analytics={analytics}
                  overall={overall}
                  cycles={cycles}
                  entries={entries}
                  types={types}
                  matrix={matrix}
                  plans={plans}
                  preferences={preferences}
                  isDark={isDark}
                  editMode={editMode}
                  disabled={busyWidgetId !== null}
                  onChangeChartType={(id, chartType) =>
                    runWidgetUpdate(id, () => onPatchWidget(id, { chartType }))
                  }
                  onChangeSpan={(id, colSpan) =>
                    runWidgetUpdate(id, () => onPatchWidget(id, { colSpan }))
                  }
                  onMove={moveWidget}
                  onToggleVisibility={(id) =>
                    runWidgetUpdate(id, () => onPatchWidget(id, { isVisible: false }))
                  }
                  onEdit={(w) => {
                    setEditingWidget(w);
                    setBuilderOpen(true);
                  }}
                  onDelete={(id) => runWidgetUpdate(id, () => onDeleteWidget(id))}
                />
              );
            }

            const kpi = resolveScopedKpi(widget);
            const spanClass =
              widget.colSpan >= 4
                ? 'md:col-span-2 xl:col-span-4'
                : widget.colSpan === 3
                  ? 'md:col-span-2 xl:col-span-3'
                  : widget.colSpan === 2
                    ? 'md:col-span-2 xl:col-span-2'
                    : 'md:col-span-1 xl:col-span-1';

            return (
              <motion.div
                layout
                key={widget.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.22,
                  delay: Math.min(idx * 0.035, 0.22),
                  ease: FINPULSE_EASE,
                }}
                whileHover={CARD_HOVER}
                className={`${spanClass} group rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 flex flex-col justify-between gap-2`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                      {widget.title}
                    </span>
                    <CardInfoButton
                      infoKey={String(widget.config?.metric || widget.widgetKey)}
                      title={widget.title}
                      builderConfig={widget.config}
                      iconClassName="w-3 h-3"
                    />
                    {kpi.badge && (
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap ${kpi.badge.className}`}
                      >
                        {kpi.badge.label}
                      </span>
                    )}
                  </div>

                  <div
                    className={`flex items-center gap-1 shrink-0 transition-opacity ${
                      editMode ? 'opacity-100' : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100'
                    }`}
                  >
                    {editMode && (
                      <>
                        <button
                          type="button"
                          disabled={busyWidgetId !== null}
                          onClick={async () => {
                            const ok = await confirm({
                              title: 'Move Card Earlier?',
                              description: `Move "${widget.title}" earlier in the layout?`,
                              confirmText: 'Move Card',
                              tone: 'warning',
                            });
                            if (ok) await moveWidget(widget.id, -1);
                          }}
                          aria-label="Move card earlier"
                          className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer disabled:opacity-50"
                        >
                          <ChevronLeft className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={busyWidgetId !== null}
                          onClick={async () => {
                            const ok = await confirm({
                              title: 'Move Card Later?',
                              description: `Move "${widget.title}" later in the layout?`,
                              confirmText: 'Move Card',
                              tone: 'warning',
                            });
                            if (ok) await moveWidget(widget.id, 1);
                          }}
                          aria-label="Move card later"
                          className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer disabled:opacity-50"
                        >
                          <ChevronRight className="w-3 h-3" />
                        </button>
                        <select
                          value={widget.colSpan}
                          disabled={busyWidgetId !== null}
                          onChange={async (e) => {
                            const nextSpan = Number(e.target.value);
                            if (nextSpan === widget.colSpan) return;
                            const ok = await confirm({
                              title: 'Resize Card Width?',
                              description: `Change "${widget.title}" width to ${nextSpan} column${nextSpan === 1 ? '' : 's'}?`,
                              confirmText: 'Apply Width',
                              tone: 'warning',
                            });
                            if (ok) {
                              await runWidgetUpdate(widget.id, () =>
                                onPatchWidget(widget.id, { colSpan: nextSpan }),
                              );
                            }
                          }}
                          aria-label="Card width"
                          className="px-1 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-transparent text-[10px] font-mono disabled:opacity-50"
                        >
                          <option value={1}>1c</option>
                          <option value={2}>2c</option>
                          <option value={3}>3c</option>
                          <option value={4}>4c</option>
                        </select>
                      </>
                    )}
                    <button
                      type="button"
                      disabled={busyWidgetId !== null}
                      onClick={() => {
                        setEditingWidget(widget);
                        setBuilderOpen(true);
                      }}
                      title="Edit card"
                      aria-label={`Edit ${widget.title}`}
                      className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-emerald-600 cursor-pointer disabled:opacity-50"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={busyWidgetId !== null}
                      onClick={async () => {
                        const ok = await confirm({
                          title: 'Remove Card from Page?',
                          description: `Hide "${widget.title}" from this page? You can add it back from the Card Library anytime.`,
                          confirmText: 'Hide Card',
                          tone: 'warning',
                        });
                        if (ok) {
                          await runWidgetUpdate(widget.id, () =>
                            onPatchWidget(widget.id, { isVisible: false }),
                          );
                        }
                      }}
                      title="Remove from page"
                      aria-label={`Remove ${widget.title} from page`}
                      className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-amber-500 cursor-pointer disabled:opacity-50"
                    >
                      {busyWidgetId === widget.id ? (
                        <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin block" />
                      ) : (
                        <EyeOff className="w-3 h-3" />
                      )}
                    </button>
                    {!widget.isPredefined && (
                      <button
                        type="button"
                        disabled={busyWidgetId !== null}
                        onClick={async () => {
                          const ok = await confirm({
                            title: 'Delete Custom Card?',
                            description: `Are you sure you want to permanently delete "${widget.title}"? This action cannot be undone.`,
                            confirmText: 'Delete Card',
                          });
                          if (ok) {
                            await runWidgetUpdate(widget.id, () => onDeleteWidget(widget.id));
                          }
                        }}
                        title="Delete custom card"
                        aria-label={`Delete ${widget.title}`}
                        className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-500 cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>

                {(() => {
                  const vc =
                    typeof widget.config?.valueColor === 'string' &&
                    /^#[0-9a-fA-F]{6}$/.test(widget.config.valueColor)
                      ? widget.config.valueColor
                      : null;
                  const isDefaultWhite = vc?.toLowerCase() === '#ffffff';
                  return (
                    <div
                      className={`font-mono text-xl sm:text-2xl font-bold tracking-tight tabular-nums ${
                        isDefaultWhite
                          ? 'text-slate-900 dark:text-white'
                          : vc
                            ? ''
                            : kpi.tone
                      }`}
                      style={vc && !isDefaultWhite ? { color: vc } : undefined}
                    >
                      {kpi.value}
                    </div>
                  );
                })()}

                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {kpi.sub}
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {builderOpen && (
        <CardBuilderModal
          ctx={evalCtx}
          defaultScope={page === 'ledger' ? 'ACTIVE_CYCLE' : 'ALL_CYCLES'}
          initialWidget={editingWidget}
          onClose={() => {
            setBuilderOpen(false);
            setEditingWidget(null);
          }}
          onSave={async (payload) => {
            if (payload.id) {
              await onPatchWidget(payload.id, {
                title: payload.title,
                chartType: payload.chartType,
                colSpan: payload.colSpan,
                config: payload.config,
              });
            } else {
              await onAddWidget({
                kind: payload.kind,
                title: payload.title,
                chartType: payload.chartType,
                colSpan: payload.colSpan,
                page,
                config: payload.config,
              });
            }
          }}
        />
      )}
    </div>
  );
}
