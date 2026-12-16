import { AnimatePresence, motion } from "motion/react";
import { CARD_HOVER, FINPULSE_EASE } from "../lib/motion";
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Info,
  LayoutGrid,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { CardEvalContext, evaluateBuilderKpi } from "../lib/cardBuilder";
import { formatCurrency, getTodayIsoInTimezone } from "../lib/formatters";
import { SortButton, useTableSort } from "../lib/tableSort";
import {
  BillingCycleItem,
  CategoryPivotRow,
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
} from "../shared/types";
import { CardBuilderModal } from "./CardBuilderModal";
import { CardInfoButton } from "./CardInfoButton";
import { useConfirm } from "./ConfirmDialog";
import { DailyBudgetPaceCard } from "./DailyBudgetPaceCard";
import { DynamicChartCard } from "./DynamicChartCard";
import {
  getCycleGoodDayDates,
  GoodDayGroup,
  GoodDaysPopover,
} from "./GoodDaysPopover";

interface OverviewViewProps {
  analytics: CycleAnalyticsPayload | null;
  runningAnalytics?: CycleAnalyticsPayload | null;
  overall: OverallAnalyticsPayload;
  cycles: BillingCycleItem[];
  entries: CycleEntryItem[];
  types: CustomTypeItem[];
  matrix: MatrixPayload;
  plans: FinancialPlanItem[];
  preferences: UserPreferences;
  widgets: DashboardWidgetItem[];
  isDark: boolean;
  onUpdateWidgets: (next: DashboardWidgetItem[]) => Promise<void>;
  onAddWidget: (payload: {
    kind: "KPI" | "CHART";
    title: string;
    chartType: ChartVariant;
    colSpan: number;
    page?: "overview" | "ledger" | "analytics";
    config: SafeCardConfig;
  }) => Promise<void>;
  onPatchWidget?: (
    id: number,
    patch: {
      title?: string;
      chartType?: ChartVariant;
      colSpan?: number;
      isVisible?: boolean;
      config?: SafeCardConfig;
    },
  ) => Promise<void>;
  onDeleteWidget: (id: number) => Promise<void>;
  onResetWidgets: () => Promise<void>;
  onOpenQuickEntry: () => void;
  onCreateFirstCycle: () => void; // ← NEW
  onInspectLedger?: () => void;
}

export function OverviewView({
  analytics,
  runningAnalytics,
  overall,
  cycles,
  entries,
  types,
  matrix,
  plans,
  preferences,
  widgets,
  isDark,
  onUpdateWidgets,
  onAddWidget,
  onPatchWidget,
  onDeleteWidget,
  onResetWidgets,
  onOpenQuickEntry,
  onCreateFirstCycle, // ← NEW
  onInspectLedger,
}: OverviewViewProps) {
  const [editMode, setEditMode] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingWidget, setEditingWidget] = useState<DashboardWidgetItem | null>(null);
  const [goodDaysAnchorEl, setGoodDaysAnchorEl] = useState<HTMLElement | null>(null);
  const [updatingLayout, setUpdatingLayout] = useState(false);
  const [busyWidgetId, setBusyWidgetId] = useState<number | null>(null);
  const layoutInFlightRef = useRef(false);
  const confirm = useConfirm();

  const resolvedTodayIso = useMemo(
    () =>
      runningAnalytics?.dailyBudgetPace?.todayIso ||
      analytics?.dailyBudgetPace?.todayIso ||
      getTodayIsoInTimezone(preferences.timezone),
    [
      runningAnalytics?.dailyBudgetPace?.todayIso,
      analytics?.dailyBudgetPace?.todayIso,
      preferences.timezone,
    ],
  );

  const overallGoodDayGroups = useMemo<GoodDayGroup[]>(() => {
    return [...cycles]
      .sort((a, b) => b.startDate.localeCompare(a.startDate) || b.id - a.id)
      .map((c) => ({
        label: c.title,
        dates: getCycleGoodDayDates(c, entries, resolvedTodayIso),
      }))
      .filter((g) => g.dates.length > 0);
  }, [cycles, entries, resolvedTodayIso]);

  const overviewWidgets = useMemo(
    () =>
      widgets
        .filter((w) => !w.page || w.page === "overview")
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id),
    [widgets],
  );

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

  const catAccessors = useMemo(
    () => ({
      name: (r: CategoryPivotRow) => r.name,
      amount: (r: CategoryPivotRow) => r.amount,
      shareOfOutflowPct: (r: CategoryPivotRow) => r.shareOfOutflowPct,
      shareOfIncomePct: (r: CategoryPivotRow) => r.shareOfIncomePct,
    }),
    [],
  );

  const {
    sortedRows: sortedOverallCategories,
    sortKey: catSortKey,
    sortDir: catSortDir,
    toggleSort: toggleCatSort,
  } = useTableSort(
    overall.overallCategoryPivot,
    catAccessors,
    "amount",
    "desc",
  );

  if (!analytics) {
    // ← CHANGED: empty state now guides user to CREATE A CYCLE, not log an entry
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.24, ease: FINPULSE_EASE }}
        className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-center space-y-3"
      >
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          No billing cycles yet
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto">
          Start by creating your first pay cycle. Every income, expense, and
          savings entry is attached to a cycle, so the cycle must exist before
          any records can be saved.
        </p>
        <motion.button
          type="button"
          data-tour="create-first-cycle"
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          onClick={onCreateFirstCycle}
          className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 font-semibold text-xs cursor-pointer"
        >
          Create First Cycle
        </motion.button>
      </motion.div>
    );
  }

  const moveWidget = async (id: number, direction: -1 | 1) => {
    const idx = overviewWidgets.findIndex((w) => w.id === id);
    const target = idx + direction;
    if (idx < 0 || target < 0 || target >= overviewWidgets.length) return;
    if (layoutInFlightRef.current) return;
    layoutInFlightRef.current = true;
    setBusyWidgetId(id);
    try {
      const copy = [...overviewWidgets];
      const [removed] = copy.splice(idx, 1);
      copy.splice(target, 0, removed);
      const reordered = copy.map((w, i) => ({ ...w, sortOrder: i }));
      const otherWidgets = widgets.filter((w) => w.page && w.page !== "overview");
      await onUpdateWidgets([...reordered, ...otherWidgets]);
    } finally {
      layoutInFlightRef.current = false;
      setBusyWidgetId(null);
    }
  };

  const changeChartType = async (id: number, chartType: ChartVariant) => {
    if (layoutInFlightRef.current) return;
    layoutInFlightRef.current = true;
    setBusyWidgetId(id);
    try {
      const next = widgets.map((w) => (w.id === id ? { ...w, chartType } : w));
      await onUpdateWidgets(next);
    } finally {
      layoutInFlightRef.current = false;
      setBusyWidgetId(null);
    }
  };

  const changeColSpan = async (id: number, colSpan: number) => {
    if (layoutInFlightRef.current) return;
    layoutInFlightRef.current = true;
    setBusyWidgetId(id);
    try {
      const next = widgets.map((w) => (w.id === id ? { ...w, colSpan } : w));
      await onUpdateWidgets(next);
    } finally {
      layoutInFlightRef.current = false;
      setBusyWidgetId(null);
    }
  };

  const toggleVisibility = async (id: number) => {
    if (layoutInFlightRef.current) return;
    layoutInFlightRef.current = true;
    setBusyWidgetId(id);
    try {
      const next = widgets.map((w) =>
        w.id === id ? { ...w, isVisible: !w.isVisible } : w,
      );
      await onUpdateWidgets(next);
    } finally {
      layoutInFlightRef.current = false;
      setBusyWidgetId(null);
    }
  };

  const handleResetLayout = async () => {
    if (layoutInFlightRef.current || updatingLayout) return;
    const ok = await confirm({
      title: "Reset Overview Layout?",
      description:
        "Restore all default Overview cards and reset card order, widths, and visibility?",
      confirmText: "Reset Layout",
      tone: "warning",
    });
    if (!ok) return;
    layoutInFlightRef.current = true;
    setUpdatingLayout(true);
    try {
      await onResetWidgets();
    } finally {
      layoutInFlightRef.current = false;
      setUpdatingLayout(false);
    }
  };

  const resolveKpiContent = (w: DashboardWidgetItem) => {
    if (w.config?.source === "builder") {
      const res = evaluateBuilderKpi(w.config, evalCtx);
      return {
        value: res.formattedValue,
        sub: res.subtitle,
        tone: "text-slate-900 dark:text-white",
      };
    }

    const metric = String(w.config?.metric || w.widgetKey);
    if (metric === "overall_income") {
      return {
        value: formatCurrency(overall.totalIncome, preferences),
        sub: `Across ${overall.totalCycles} cycles · Avg ${formatCurrency(overall.avgCycleIncome, preferences)}/cycle`,
        tone: "text-emerald-600 dark:text-emerald-400",
      };
    }
    if (metric === "overall_outflow") {
      return {
        value: formatCurrency(overall.totalOutflow, preferences),
        sub: `${overall.totalEntries} total entries · Avg ${formatCurrency(overall.avgCycleOutflow, preferences)}/cycle`,
        tone: "text-slate-900 dark:text-white",
      };
    }
    if (metric === "overall_consumption") {
      return {
        value: formatCurrency(overall.totalConsumption, preferences),
        sub: `Excludes savings · Avg ${formatCurrency(overall.avgCycleConsumption, preferences)}/cycle`,
        tone: "text-pink-600 dark:text-pink-400",
      };
    }
    if (metric === "overall_savings") {
      return {
        value: formatCurrency(overall.totalSavings, preferences),
        sub: `${overall.overallSavingsRatePct}% overall savings rate`,
        tone: "text-sky-600 dark:text-sky-400",
      };
    }
    if (metric === "overall_balance") {
      return {
        value: formatCurrency(overall.netRemaining, preferences),
        sub: `${overall.runningCycles} running · ${overall.closedCycles} closed cycles`,
        tone:
          overall.netRemaining >= 0
            ? "text-emerald-600 dark:text-emerald-400"
            : "text-red-600 dark:text-red-400",
      };
    }
    if (metric === "overall_good_days") {
      return {
        value: `${overall.overallGoodDaysPct}%`,
        sub: `${overall.overallGoodDays} Good Days across ${overall.overallTotalDays} tracked days`,
        tone: "text-emerald-600 dark:text-emerald-400",
      };
    }
    if (metric === "overall_matrix") {
      return {
        value: formatCurrency(overall.matrixGrandTotalPaid, preferences),
        sub: `${formatCurrency(overall.matrixPlannedMonthly, preferences)}/mo planned · ${formatCurrency(overall.matrixUnpaidCurrentMonth, preferences)} pending`,
        tone: "text-amber-600 dark:text-amber-400",
      };
    }
    if (metric === "overall_plans") {
      return {
        value: `${overall.plansCompletionPct}%`,
        sub: `${formatCurrency(overall.plansTotalSaved, preferences)} of ${formatCurrency(overall.plansTotalTarget, preferences)} saved`,
        tone: "text-violet-600 dark:text-violet-400",
      };
    }

    return {
      value: formatCurrency(overall.netRemaining, preferences),
      sub: "Overall metric",
      tone: "text-slate-900 dark:text-white",
    };
  };

  return (
    <div className="space-y-6 min-w-0">
      {/* Overall Workspace Header & Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-lg font-semibold">
            Overall Financial Analytics
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Aggregated across {overall.totalCycles} pay cycles,{" "}
            {matrix.items.length} recurring obligations, and {plans.length}{" "}
            financial goals. Open any Ledger for cycle-level breakdowns.
          </p>
        </div>

        <div data-tour="overview-toolbar" className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setEditMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              editMode
                ? "border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                : "border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>{editMode ? "Done Editing" : "Customize Layout"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingWidget(null);
              setBuilderOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-95 transition-opacity cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Card</span>
          </button>

          {editMode && (
            <button
              type="button"
              disabled={updatingLayout || busyWidgetId !== null}
              onClick={() => void handleResetLayout()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${updatingLayout ? "animate-spin" : ""}`} />
              <span>{updatingLayout ? "Resetting..." : "Reset Layout"}</span>
            </button>
          )}
        </div>
      </div>

      {/* Highlighted Dynamic Daily Safe Budget Pace Card (Latest Running Cycle Only) */}
      {(() => {
        const paceAnalytics =
          runningAnalytics !== undefined
            ? runningAnalytics
            : analytics?.cycle.status === "RUNNING"
              ? analytics
              : null;
        if (!paceAnalytics || paceAnalytics.cycle.status !== "RUNNING") {
          return null;
        }
        return (
          <DailyBudgetPaceCard
            analytics={paceAnalytics}
            preferences={preferences}
            context="overview"
            dataTour="daily-budget-card"
            onOpenQuickEntry={cycles.length > 0 ? onOpenQuickEntry : undefined}
            onInspectLedger={onInspectLedger}
          />
        );
      })()}

      {/* Hidden widgets tray in edit mode */}
      <AnimatePresence>
      {editMode && overviewWidgets.some((w) => !w.isVisible) && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: FINPULSE_EASE }}
          className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 flex flex-wrap items-center gap-2"
        >
          <span className="text-xs font-medium text-slate-500 mr-2">
            Hidden Cards:
          </span>
          {overviewWidgets
            .filter((w) => !w.isVisible)
            .map((w) => (
              <button
                key={w.id}
                type="button"
                disabled={updatingLayout || busyWidgetId !== null}
                onClick={async () => {
                  const ok = await confirm({
                    title: "Restore Card to Overview?",
                    description: `Show "${w.title}" back on the Overview dashboard?`,
                    confirmText: "Show Card",
                    tone: "warning",
                  });
                  if (ok) await toggleVisibility(w.id);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-300 hover:border-emerald-500 cursor-pointer disabled:opacity-50"
              >
                {busyWidgetId === w.id ? (
                  <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Eye className="w-3 h-3" />
                )}
                <span>Show {w.title}</span>
              </button>
            ))}
        </motion.div>
      )}
      </AnimatePresence>

      {/* Customizable Overall Bento Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {overviewWidgets
          .filter((w) => w.isVisible)
          .map((widget, idx) => {
            if (widget.kind === "CHART") {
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
                  disabled={updatingLayout || busyWidgetId !== null}
                  onChangeChartType={changeChartType}
                  onChangeSpan={changeColSpan}
                  onMove={moveWidget}
                  onToggleVisibility={toggleVisibility}
                  onEdit={
                    onPatchWidget
                      ? (w) => {
                          setEditingWidget(w);
                          setBuilderOpen(true);
                        }
                      : undefined
                  }
                  onDelete={onDeleteWidget}
                />
              );
            }

            const kpi = resolveKpiContent(widget);
            const isGoodDaysKpi =
              (widget.config?.metric || widget.widgetKey) === "overall_good_days";
            const spanClass =
              widget.colSpan >= 4
                ? "md:col-span-2 xl:col-span-4"
                : widget.colSpan === 3
                  ? "md:col-span-2 xl:col-span-3"
                  : widget.colSpan === 2
                    ? "md:col-span-2 xl:col-span-2"
                    : "md:col-span-1 xl:col-span-1";

            return (
              <motion.div
                layout
                key={widget.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.24,
                  delay: Math.min(idx * 0.035, 0.25),
                  ease: FINPULSE_EASE,
                }}
                whileHover={CARD_HOVER}
                role={isGoodDaysKpi && !editMode ? "button" : undefined}
                tabIndex={isGoodDaysKpi && !editMode ? 0 : undefined}
                onClick={
                  isGoodDaysKpi && !editMode
                    ? (e) => {
                        const targetEl = e.currentTarget;
                        setGoodDaysAnchorEl((prev) =>
                          prev ? null : targetEl,
                        );
                      }
                    : undefined
                }
                onKeyDown={
                  isGoodDaysKpi && !editMode
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          const targetEl = e.currentTarget;
                          setGoodDaysAnchorEl((prev) =>
                            prev ? null : targetEl,
                          );
                        }
                      }
                    : undefined
                }
                title={
                  isGoodDaysKpi && !editMode
                    ? "Click to view Good Days dates"
                    : undefined
                }
                className={`${spanClass} rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 flex flex-col justify-between gap-2.5 ${
                  isGoodDaysKpi && !editMode
                    ? "cursor-pointer hover:border-emerald-500/50 transition-colors"
                    : ""
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                      {widget.title}
                    </span>
                    <CardInfoButton
                      infoKey={String(widget.config?.metric || widget.widgetKey)}
                      title={widget.title}
                      builderConfig={widget.config}
                      iconClassName="w-3 h-3"
                    />
                    {isGoodDaysKpi && !editMode && (
                      <CalendarDays className="w-3 h-3 text-emerald-500 shrink-0 ml-0.5" />
                    )}
                  </div>

                  {editMode && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={updatingLayout || busyWidgetId !== null}
                        onClick={async () => {
                          const ok = await confirm({
                            title: "Move Card Earlier?",
                            description: `Move "${widget.title}" earlier in the layout?`,
                            confirmText: "Move Card",
                            tone: "warning",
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
                        disabled={updatingLayout || busyWidgetId !== null}
                        onClick={async () => {
                          const ok = await confirm({
                            title: "Move Card Later?",
                            description: `Move "${widget.title}" later in the layout?`,
                            confirmText: "Move Card",
                            tone: "warning",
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
                        disabled={updatingLayout || busyWidgetId !== null}
                        onChange={async (e) => {
                          const nextSpan = Number(e.target.value);
                          if (nextSpan === widget.colSpan) return;
                          const ok = await confirm({
                            title: "Resize Card Width?",
                            description: `Change "${widget.title}" width to ${nextSpan} column${nextSpan === 1 ? "" : "s"}?`,
                            confirmText: "Apply Width",
                            tone: "warning",
                          });
                          if (ok) await changeColSpan(widget.id, nextSpan);
                        }}
                        aria-label="KPI width"
                        className="px-1 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-transparent text-[10px] font-mono disabled:opacity-50"
                      >
                        <option value={1}>1c</option>
                        <option value={2}>2c</option>
                        <option value={3}>3c</option>
                        <option value={4}>4c</option>
                      </select>
                      {onPatchWidget && (
                        <button
                          type="button"
                          disabled={updatingLayout || busyWidgetId !== null}
                          onClick={() => {
                            setEditingWidget(widget);
                            setBuilderOpen(true);
                          }}
                          aria-label="Edit KPI"
                          className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-emerald-600 cursor-pointer disabled:opacity-50"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={updatingLayout || busyWidgetId !== null}
                        onClick={async () => {
                          const ok = await confirm({
                            title: "Hide KPI Card?",
                            description: `Remove "${widget.title}" from Overview? You can restore it from Hidden Cards anytime.`,
                            confirmText: "Hide Card",
                            tone: "warning",
                          });
                          if (ok) await toggleVisibility(widget.id);
                        }}
                        aria-label="Hide KPI"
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
                          disabled={updatingLayout || busyWidgetId !== null}
                          onClick={async () => {
                            if (layoutInFlightRef.current) return;
                            const ok = await confirm({
                              title: "Delete Custom Card?",
                              description: `Are you sure you want to permanently delete "${widget.title}"? This action cannot be undone.`,
                              confirmText: "Delete Card",
                            });
                            if (!ok) return;
                            layoutInFlightRef.current = true;
                            setBusyWidgetId(widget.id);
                            try {
                              await onDeleteWidget(widget.id);
                            } finally {
                              layoutInFlightRef.current = false;
                              setBusyWidgetId(null);
                            }
                          }}
                          aria-label="Delete KPI"
                          className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-500 cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {(() => {
                  const vc =
                    typeof widget.config?.valueColor === 'string' &&
                    /^#[0-9a-fA-F]{6}$/.test(widget.config.valueColor)
                      ? widget.config.valueColor
                      : null;
                  const useWhiteDefault = vc?.toLowerCase() === '#ffffff';
                  return (
                    <div
                      className={`font-mono text-2xl font-bold tracking-tight tabular-nums ${
                        useWhiteDefault
                          ? 'text-slate-900 dark:text-white'
                          : vc
                            ? ''
                            : kpi.tone
                      }`}
                      style={vc && !useWhiteDefault ? { color: vc } : undefined}
                    >
                      {kpi.value}
                    </div>
                  );
                })()}

                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {kpi.sub}
                </div>
              </motion.div>
            );
          })}
      </div>

      {/* Overall Category Leaderboard & Smart Insights */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <h3 className="font-display text-sm font-semibold">
                Overall Category Leaderboard (All Cycles)
              </h3>
              <CardInfoButton infoKey="overall_leaderboard" />
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
              {overall.overallCategoryPivot.length} categories
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-2 font-medium w-8 text-slate-400">#</th>
                  <th className="py-2 font-medium">
                    <SortButton
                      label="Type"
                      active={catSortKey === "name"}
                      direction={catSortDir}
                      onClick={() => toggleCatSort("name")}
                    />
                  </th>
                  <th className="py-2 font-medium text-right">
                    <SortButton
                      label="Total Spend"
                      align="right"
                      active={catSortKey === "amount"}
                      direction={catSortDir}
                      onClick={() => toggleCatSort("amount")}
                    />
                  </th>
                  <th className="py-2 font-medium text-right">
                    <SortButton
                      label="% of Outflow"
                      align="right"
                      active={catSortKey === "shareOfOutflowPct"}
                      direction={catSortDir}
                      onClick={() => toggleCatSort("shareOfOutflowPct")}
                    />
                  </th>
                  <th className="py-2 font-medium text-right">
                    <SortButton
                      label="% of Income"
                      align="right"
                      active={catSortKey === "shareOfIncomePct"}
                      direction={catSortDir}
                      onClick={() => toggleCatSort("shareOfIncomePct")}
                    />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                {sortedOverallCategories.map((row, idx) => (
                  <tr
                    key={row.typeId}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/30"
                  >
                    <td className="py-2.5 pr-2 font-mono tabular-nums text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: row.color }}
                        />
                        <span className="font-medium text-slate-900 dark:text-slate-100">
                          {row.name}
                        </span>
                        <span className="text-slate-400">
                          · {row.entryCount}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-medium">
                      {formatCurrency(row.amount, preferences)}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {row.shareOfOutflowPct}%
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {row.shareOfIncomePct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <h3 className="font-display text-sm font-semibold">
                Smart Suggestions
              </h3>
              <CardInfoButton infoKey="smart_suggestions" />
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0">
              {(runningAnalytics || analytics).insights.length} active insights
            </span>
          </div>

          <div className="space-y-3">
            {(runningAnalytics || analytics).insights.map((ins, idx) => (
              <motion.div
                key={ins.id}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{
                  duration: 0.22,
                  delay: Math.min(idx * 0.04, 0.22),
                  ease: FINPULSE_EASE,
                }}
                className="p-3.5 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {ins.severity === "positive" ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                    ) : ins.severity === "warning" ||
                      ins.severity === "alert" ? (
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                    ) : (
                      <Info className="w-4 h-4 text-sky-500 shrink-0" />
                    )}
                    <span>{ins.title}</span>
                  </div>
                  {ins.metricLabel && (
                    <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                      {ins.metricLabel}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed pl-6">
                  {ins.message}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </div>

      {builderOpen && (
        <CardBuilderModal
          ctx={evalCtx}
          defaultScope="ALL_CYCLES"
          initialWidget={editingWidget}
          onClose={() => {
            setBuilderOpen(false);
            setEditingWidget(null);
          }}
          onSave={async (payload) => {
            if (payload.id && onPatchWidget) {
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
                page: "overview",
                config: payload.config,
              });
            }
          }}
        />
      )}
      <GoodDaysPopover
        open={goodDaysAnchorEl !== null}
        anchorEl={goodDaysAnchorEl}
        onClose={() => setGoodDaysAnchorEl(null)}
        title="Good Days"
        subtitle={`Zero-outflow days across ${overall.totalCycles} pay cycles`}
        groups={overallGoodDayGroups}
        preferences={preferences}
      />
    </div>
  );
}
