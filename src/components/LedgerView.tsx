import { AnimatePresence, motion } from "motion/react";
import { CARD_HOVER, FINPULSE_EASE } from "../lib/motion";
import {
  Activity,
  AreaChart as AreaIcon,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BarChart2,
  CalendarClock,
  CalendarDays,
  Coins,
  Download,
  Eye,
  EyeOff,
  Lock,
  Pencil,
  PieChart as PieIcon,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Settings2,
  Snowflake,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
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
} from "recharts";
import {
  formatCurrency,
  formatDisplayDate,
  getTodayIsoInTimezone,
  getTypeIcon,
} from "../lib/formatters";
import { SortButton, useTableSort } from "../lib/tableSort";
import {
  EntryFormMode,
  findDebtIncomeType,
  getTypesForMode,
  inferEntryModeFromType,
  isDebtIncomeType,
  isDebtRepaymentType,
} from "../shared/debt";
import {
  BillingCycleItem,
  CategoryPivotRow,
  ChartVariant,
  CustomTypeItem,
  CycleAnalyticsPayload,
  CycleEntryItem,
  CycleStatus,
  DashboardWidgetItem,
  DateExpenseRow,
  FinancialPlanItem,
  ImportBatchItem,
  MatrixPayload,
  OverallAnalyticsPayload,
  SafeCardConfig,
  TodoItemRecord,
  TypeNature,
  UserPreferences,
  WidgetPage,
} from "../shared/types";
import { CardInfoButton } from "./CardInfoButton";
import { useConfirm } from "./ConfirmDialog";
import { DailyBudgetPaceCard } from "./DailyBudgetPaceCard";
import { getCycleGoodDayDates, GoodDaysPopover } from "./GoodDaysPopover";
import { ScopedCardsSection } from "./ScopedCardsSection";
import {
  CreateTodoPayload,
  CreateTodoResult,
  PayTodoPayload,
  TodoSection,
  UpdateTodoPayload,
} from "./TodoSection";

interface LedgerViewProps {
  cycles: BillingCycleItem[];
  selectedCycleId: number | null;
  onSelectCycle: (id: number) => void;
  analytics: CycleAnalyticsPayload | null;
  entries: CycleEntryItem[];
  types: CustomTypeItem[];
  preferences: UserPreferences;
  isDark: boolean;
  onTogglePaceMode: (includeSavings: boolean) => Promise<void> | void;
  onCreateCycle: (payload: {
    title: string;
    startDate: string;
    endDate?: string;
    expectedEnd?: string;
    status: CycleStatus;
  }) => Promise<void>;
  onUpdateCycle: (
    cycleId: number,
    payload: {
      title: string;
      startDate: string;
      endDate?: string | null;
      expectedEnd?: string;
      status: CycleStatus;
    },
  ) => Promise<void>;
  onDeleteCycle: (cycleId: number) => Promise<void>;
  onCloseCycle: (
    cycleId: number,
    payload: {
      endDate: string;
      createNextCycle: boolean;
      nextTitle: string;
      rolloverBalance: number;
      closingAction?: "CARRY_FORWARD" | "SAVING" | "NONE";
      savingAmount?: number;
      savingTypeId?: number;
    },
  ) => Promise<void>;
  onSaveEntry: (
    cycleId: number,
    payload: {
      id?: number;
      typeId: number;
      date: string;
      name: string;
      value: number;
      note: string;
      mode?: EntryFormMode;
      isDebt?: boolean;
      scheduleRepayment?: boolean;
      repayDate?: string;
      repayFrozen?: boolean;
    },
  ) => Promise<void>;
  onDeleteEntry: (entryId: number) => Promise<void>;
  onBulkDeleteEntries: (entryIds: number[]) => Promise<void>;
  onReorderEntries?: (cycleId: number, entryIds: number[]) => Promise<void>;
  onOpenImporter: () => void;
  openCycleModalOnMount?: boolean;
  onCycleModalOpened?: () => void;
  overall: OverallAnalyticsPayload;
  matrix: MatrixPayload;
  plans: FinancialPlanItem[];
  widgets: DashboardWidgetItem[];
  onAddWidget: (payload: {
    kind: "KPI" | "CHART";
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
    },
  ) => Promise<void>;
  onUpdateWidgets: (next: DashboardWidgetItem[]) => Promise<void>;
  onDeleteWidget: (id: number) => Promise<void>;
  latestImportBatch?: ImportBatchItem | null;
  onUndoImport?: (batchId: number) => Promise<void>;
  undoingImport?: boolean;
  todos: TodoItemRecord[];
  todayIso?: string;
  disableCloseConfirm?: boolean;
  onCreateTodo: (payload: CreateTodoPayload) => Promise<CreateTodoResult | void>;
  onUpdateTodo: (todoId: number, payload: UpdateTodoPayload) => Promise<void>;
  onPayTodo: (todoId: number, payload: PayTodoPayload) => Promise<void>;
  onDeleteTodo: (todoId: number) => Promise<void>;
  onReorderTodos?: (todoIds: number[]) => Promise<void>;
}

/** All analytics cards start hidden until the user clicks a title bar. */
const ALL_ANALYTICS_KEYS = [
  // "summary",
  "dailyPace",
  "typePivot",
  "typePie",
  "typeBar",
  "datePivot",
  "dateChart",
  // "todoSchedule",
] as const;

function buildCycleTitle(start: string, end: string): string {
  if (!start) return "";
  return end ? `${start} to ${end}` : `${start} to Current`;
}

function addOneMonthSameDay(startIso: string): string {
  const [y, m, d] = startIso.split("-").map(Number);
  if (!y || !m || !d) return startIso;
  const targetYear = y + Math.floor(m / 12);
  const targetMonth = m % 12;
  const daysInTargetMonth = new Date(
    Date.UTC(targetYear, targetMonth + 1, 0),
  ).getUTCDate();
  const clampedDay = Math.min(d, daysInTargetMonth);
  return `${targetYear}-${String(targetMonth + 1).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

export function LedgerView({
  cycles,
  selectedCycleId,
  onSelectCycle,
  analytics,
  entries,
  types,
  preferences,
  isDark,
  onTogglePaceMode,
  onCreateCycle,
  onUpdateCycle,
  onDeleteCycle,
  onCloseCycle,
  onSaveEntry,
  onDeleteEntry,
  onBulkDeleteEntries,
  onReorderEntries,
  onOpenImporter,
  openCycleModalOnMount,
  onCycleModalOpened,
  overall,
  matrix,
  plans,
  widgets,
  onAddWidget,
  onPatchWidget,
  onUpdateWidgets,
  onDeleteWidget,
  latestImportBatch,
  onUndoImport,
  undoingImport,
  todos,
  todayIso,
  disableCloseConfirm = false,
  onCreateTodo,
  onUpdateTodo,
  onPayTodo,
  onDeleteTodo,
  onReorderTodos,
}: LedgerViewProps) {
  const activeCycle =
    cycles.find((c) => c.id === selectedCycleId) ||
    cycles.find((c) => c.status === "RUNNING") ||
    cycles[0] ||
    null;

  const runningCycle = useMemo(
    () => cycles.find((c) => c.status === "RUNNING") || null,
    [cycles],
  );

  const hasOtherRunningCycle = useMemo(
    () =>
      Boolean(
        activeCycle &&
          cycles.some((c) => c.status === "RUNNING" && c.id !== activeCycle.id),
      ),
    [cycles, activeCycle],
  );

  const [search, setSearch] = useState("");

  const [showStickyBar, setShowStickyBar] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const scrolled = window.scrollY;
      const threshold = window.innerHeight * 0.2; // 20% of viewport height
      setShowStickyBar(scrolled > threshold);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const [kindFilter, setKindFilter] = useState<"ALL" | TypeNature>("ALL");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");

  // Inline chart type switchers for per-ledger analytics
  const [typePieVariant, setTypePieVariant] = useState<"donut" | "bar">(
    "donut",
  );
  const [typeBarVariant, setTypeBarVariant] = useState<ChartVariant>("bar");
  const [dateChartVariant, setDateChartVariant] = useState<ChartVariant>("bar");

  // Per-analytics-card collapse state.
  // Hidden = header still visible, body collapsed. ALL start hidden.
  const [hiddenAnalytics, setHiddenAnalytics] = useState<Set<string>>(
    new Set<string>(ALL_ANALYTICS_KEYS),
  );
  const toggleAnalytics = (key: string) => {
    setHiddenAnalytics((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const isHidden = (key: string) => hiddenAnalytics.has(key);

  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<CycleEntryItem | null>(null);
  const [formMode, setFormMode] = useState<EntryFormMode>("EXPENSE");
  const resolvedTodayIso =
    todayIso ||
    analytics?.dailyBudgetPace?.todayIso ||
    getTodayIsoInTimezone(preferences.timezone);
  const [formDate, setFormDate] = useState(() => resolvedTodayIso);
  const [formName, setFormName] = useState("");
  const [formValue, setFormValue] = useState("");
  const [formTypeId, setFormTypeId] = useState<number>(types[0]?.id || 0);
  const [formNote, setFormNote] = useState("");
  const [scheduleRepayment, setScheduleRepayment] = useState(true);
  const [repayDate, setRepayDate] = useState(() =>
    addOneMonthSameDay(resolvedTodayIso),
  );
  const [repayFrozen, setRepayFrozen] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [entryModalError, setEntryModalError] = useState<string | null>(null);
  const [deletingEntryId, setDeletingEntryId] = useState<number | null>(null);
  const [togglingPace, setTogglingPace] = useState(false);
  const entryInFlightRef = useRef(false);
  const cycleInFlightRef = useRef(false);
  const closeInFlightRef = useRef(false);
  const paceInFlightRef = useRef(false);

  // Create / Edit Cycle modal
  const [cycleModalMode, setCycleModalMode] = useState<
    "create" | "edit" | null
  >(null);
  const [cycleTitle, setCycleTitle] = useState("");
  const [cycleStart, setCycleStart] = useState(() => resolvedTodayIso);
  const [cycleEnd, setCycleEnd] = useState("");
  const [cycleExpectedEnd, setCycleExpectedEnd] = useState(() =>
    addOneMonthSameDay(resolvedTodayIso),
  );
  const [expectedEndManual, setExpectedEndManual] = useState(false);
  const [cycleStatus, setCycleStatus] = useState<CycleStatus>("RUNNING");
  const [cycleSubmitting, setCycleSubmitting] = useState(false);
  const [cycleModalError, setCycleModalError] = useState<string | null>(null);
  const [cycleActionError, setCycleActionError] = useState<string | null>(null);
  const [deletingCycle, setDeletingCycle] = useState(false);

  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [closeDate, setCloseDate] = useState(() => resolvedTodayIso);
  const [createNext, setCreateNext] = useState(true);
  const [nextTitle, setNextTitle] = useState("");
  const [closeBalanceAction, setCloseBalanceAction] = useState<
    "CARRY_FORWARD" | "SAVING" | "NONE"
  >("CARRY_FORWARD");
  const [closeSavingTypeId, setCloseSavingTypeId] = useState<number>(0);
  const [closeSubmitting, setCloseSubmitting] = useState(false);
  const [closeModalError, setCloseModalError] = useState<string | null>(null);

  const typeMap = useMemo(() => new Map(types.map((t) => [t.id, t])), [types]);
  const savingsTypes = useMemo(
    () => types.filter((t) => t.kind === "SAVINGS"),
    [types],
  );

  const cycleEntries = useMemo(() => {
    if (!activeCycle) return [];
    return entries.filter((e) => e.cycleId === activeCycle.id);
  }, [entries, activeCycle]);

  const latestCycleEntryDate = useMemo(() => {
    let maxDate = "";
    for (const e of cycleEntries) {
      if (e.date && e.date > maxDate) maxDate = e.date;
    }
    return maxDate;
  }, [cycleEntries]);

  const minCloseDate = useMemo(() => {
    if (!activeCycle) return "";
    return latestCycleEntryDate && latestCycleEntryDate > activeCycle.startDate
      ? latestCycleEntryDate
      : activeCycle.startDate;
  }, [activeCycle, latestCycleEntryDate]);

  const cycleTodos = useMemo(() => {
    if (!activeCycle) return [];
    return todos.filter((t) => t.cycleId === activeCycle.id);
  }, [todos, activeCycle]);

  const [goodDaysAnchorEl, setGoodDaysAnchorEl] = useState<HTMLElement | null>(
    null,
  );
  const cycleGoodDayDates = useMemo(() => {
    if (analytics?.summary?.goodDayDates) {
      return analytics.summary.goodDayDates;
    }
    if (!activeCycle) return [];
    return getCycleGoodDayDates(activeCycle, cycleEntries, resolvedTodayIso);
  }, [analytics?.summary?.goodDayDates, activeCycle, cycleEntries, resolvedTodayIso]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cycleEntries.filter((e) => {
      if (kindFilter !== "ALL" && e.entryKind !== kindFilter) return false;
      if (typeFilter !== "ALL" && String(e.typeId) !== typeFilter) return false;
      if (q) {
        const tName = typeMap.get(e.typeId)?.name.toLowerCase() || "";
        const match =
          e.name.toLowerCase().includes(q) ||
          e.note.toLowerCase().includes(q) ||
          tName.includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [cycleEntries, kindFilter, typeFilter, search, typeMap]);

  const typeWiseRaw = analytics?.typeWiseBreakdown || [];
  const dateWiseRaw = analytics?.dateWiseExpenses || [];

  const typeWiseAccessors = useMemo(
    () => ({
      name: (r: CategoryPivotRow) => r.name,
      amount: (r: CategoryPivotRow) => r.amount,
    }),
    [],
  );
  const {
    sortedRows: sortedTypeWise,
    sortKey: typeSortKey,
    sortDir: typeSortDir,
    toggleSort: toggleTypeSort,
  } = useTableSort(typeWiseRaw, typeWiseAccessors, "amount", "desc");

  const dateWiseAccessors = useMemo(
    () => ({
      date: (r: DateExpenseRow) => r.date,
      amount: (r: DateExpenseRow) => r.amount,
    }),
    [],
  );
  const {
    sortedRows: sortedDateWise,
    sortKey: dateSortKey,
    sortDir: dateSortDir,
    toggleSort: toggleDateSort,
  } = useTableSort(dateWiseRaw, dateWiseAccessors, "date", "asc");

  const entryAccessors = useMemo(
    () => ({
      sortOrder: (e: CycleEntryItem) => e.sortOrder ?? 0,
      date: (e: CycleEntryItem) => e.date,
      name: (e: CycleEntryItem) => e.name,
      type: (e: CycleEntryItem) => typeMap.get(e.typeId)?.name || "Other",
      note: (e: CycleEntryItem) => e.note,
      value: (e: CycleEntryItem) => e.value,
    }),
    [typeMap],
  );
  const {
    sortedRows: sortedEntries,
    sortKey: entrySortKey,
    sortDir: entrySortDir,
    toggleSort: toggleEntrySort,
    resetSort: resetEntrySort,
  } = useTableSort(filteredEntries, entryAccessors, "sortOrder", "desc");

  const [reorderingEntries, setReorderingEntries] = useState(false);
  const [reorderDir, setReorderDir] = useState<"asc" | "desc">("desc");
  const [draftEntryIds, setDraftEntryIds] = useState<number[] | null>(null);
  const [savingEntryOrder, setSavingEntryOrder] = useState(false);
  const entryReorderInFlightRef = useRef(false);

  useEffect(() => {
    setReorderingEntries(false);
    setDraftEntryIds(null);
  }, [activeCycle?.id]);

  const displayedEntries = useMemo(() => {
    if (!reorderingEntries || !draftEntryIds) return sortedEntries;
    const byId = new Map(sortedEntries.map((e) => [e.id, e]));
    const ordered: CycleEntryItem[] = [];
    const seen = new Set<number>();
    for (const id of draftEntryIds) {
      const found = byId.get(id);
      if (found) {
        ordered.push(found);
        seen.add(id);
      }
    }
    for (const entry of sortedEntries) {
      if (!seen.has(entry.id)) ordered.push(entry);
    }
    return ordered;
  }, [reorderingEntries, draftEntryIds, sortedEntries]);

  const savedEntryOrderIds = useMemo(
    () =>
      [...filteredEntries]
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id)
        .map((e) => e.id),
    [filteredEntries],
  );

  const savedEntryDescOrderIds = useMemo(
    () => [...savedEntryOrderIds].reverse(),
    [savedEntryOrderIds],
  );

  const savedSlotNumbers = useMemo(() => {
    const nums = [...filteredEntries]
      .map((e, i) => (e.sortOrder && e.sortOrder > 0 ? e.sortOrder : i + 1))
      .sort((a, b) => a - b);
    return reorderDir === "desc" ? [...nums].reverse() : nums;
  }, [filteredEntries, reorderDir]);

  const entryOrderChanged = useMemo(() => {
    if (displayedEntries.length <= 1) return false;
    if (reorderingEntries) {
      const baseline =
        reorderDir === "desc" ? savedEntryDescOrderIds : savedEntryOrderIds;
      return displayedEntries.some((e, idx) => e.id !== baseline[idx]);
    }
    if (entrySortKey === "sortOrder") return false;
    return displayedEntries.some((e, idx) => e.id !== savedEntryOrderIds[idx]);
  }, [
    displayedEntries,
    reorderingEntries,
    reorderDir,
    entrySortKey,
    savedEntryOrderIds,
    savedEntryDescOrderIds,
  ]);

  const startEntryReorder = () => {
    const currentDir: "asc" | "desc" =
      entrySortKey === "sortOrder" && entrySortDir === "desc" ? "desc" : "asc";
    setReorderDir(currentDir);
    setDraftEntryIds(displayedEntries.map((e) => e.id));
    setReorderingEntries(true);
  };

  const cancelEntryReorder = () => {
    setReorderingEntries(false);
    setDraftEntryIds(null);
  };

  const moveEntryDraft = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= displayedEntries.length) return;
    const ids = displayedEntries.map((e) => e.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(nextIdx, 0, moved);
    setDraftEntryIds(ids);
  };

  const confirm = useConfirm();
  const [selectedEntryIds, setSelectedEntryIds] = useState<number[]>([]);
  const [bulkDeletingEntries, setBulkDeletingEntries] = useState(false);
  const [highlightedEntryId, setHighlightedEntryId] = useState<number | null>(
    null,
  );
  const [pendingScrollEntryId, setPendingScrollEntryId] = useState<
    number | null
  >(null);
  const [todoNavNotice, setTodoNavNotice] = useState<string | null>(null);

  const handleSaveEntryOrder = async () => {
    if (
      !activeCycle ||
      !onReorderEntries ||
      entryReorderInFlightRef.current ||
      savingEntryOrder ||
      displayedEntries.length === 0
    ) {
      return;
    }
    entryReorderInFlightRef.current = true;
    setSavingEntryOrder(true);
    setTodoNavNotice(null);
    const saveAsDesc = reorderingEntries && reorderDir === "desc";
    const idsToPersist = saveAsDesc
      ? [...displayedEntries].reverse().map((e) => e.id)
      : displayedEntries.map((e) => e.id);
    try {
      await onReorderEntries(activeCycle.id, idsToPersist);
      setReorderingEntries(false);
      setDraftEntryIds(null);
      resetEntrySort("sortOrder", saveAsDesc ? "desc" : "asc");
    } catch (err: unknown) {
      setTodoNavNotice(
        err instanceof Error ? err.message : "Failed to save row order",
      );
    } finally {
      entryReorderInFlightRef.current = false;
      setSavingEntryOrder(false);
    }
  };

  const visibleEntryIds = useMemo(
    () => filteredEntries.map((e) => e.id),
    [filteredEntries],
  );
  const selectedEntrySet = useMemo(
    () => new Set(selectedEntryIds),
    [selectedEntryIds],
  );
  const allVisibleEntriesSelected =
    visibleEntryIds.length > 0 &&
    visibleEntryIds.every((id) => selectedEntrySet.has(id));

  useEffect(() => {
    const visibleSet = new Set(visibleEntryIds);
    setSelectedEntryIds((prev) => {
      const next = prev.filter((id) => visibleSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [visibleEntryIds]);

  const toggleSelectEntry = (id: number) => {
    setSelectedEntryIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleSelectAllEntries = () => {
    if (allVisibleEntriesSelected) {
      setSelectedEntryIds([]);
    } else {
      setSelectedEntryIds(visibleEntryIds);
    }
  };

  useEffect(() => {
    if (pendingScrollEntryId === null) return;
    const rafId = window.requestAnimationFrame(() => {
      const candidates = Array.from(
        document.querySelectorAll<HTMLElement>(
          `[data-ledger-entry-id="${pendingScrollEntryId}"]`,
        ),
      );
      const visibleTarget = candidates.find((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });
      if (visibleTarget) {
        visibleTarget.scrollIntoView({ behavior: "smooth", block: "center" });
        setPendingScrollEntryId(null);
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [pendingScrollEntryId, activeCycle?.id, sortedEntries]);

  useEffect(() => {
    if (highlightedEntryId === null) return;
    const timer = window.setTimeout(() => {
      setHighlightedEntryId(null);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [highlightedEntryId]);

  const handleSelectLedgerTodoItem = (item: TodoItemRecord) => {
    if (item.isPaid && item.ledgerEntryId !== null) {
      const linked = entries.find((e) => e.id === item.ledgerEntryId);
      if (linked) {
        setTodoNavNotice(null);
        setSearch("");
        setKindFilter("ALL");
        setTypeFilter("ALL");
        if (linked.cycleId !== activeCycle?.id) {
          onSelectCycle(linked.cycleId);
        }
        setHighlightedEntryId(linked.id);
        setPendingScrollEntryId(linked.id);
        return;
      }
    }

    setHighlightedEntryId(null);
    setPendingScrollEntryId(null);
    setTodoNavNotice(
      `"${item.name}" is unpaid and has not been posted to the main Ledger table yet. Click Pay on the To-Do item above to record it in the Ledger.`,
    );
    window.requestAnimationFrame(() => {
      const el = document.getElementById("ledger-main-table-anchor");
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  const handleConfirmDeleteEntry = async (entry: CycleEntryItem) => {
    if (deletingEntryId !== null || bulkDeletingEntries) return;
    const ok = await confirm({
      title: "Delete Ledger Entry?",
      description: `Are you sure you want to permanently delete "${entry.name}" (${formatCurrency(entry.value, preferences)})? This action cannot be undone.`,
      confirmText: "Delete Entry",
    });
    if (!ok) return;
    setDeletingEntryId(entry.id);
    try {
      await onDeleteEntry(entry.id);
    } finally {
      setDeletingEntryId(null);
    }
  };

  const handleConfirmBulkDeleteEntries = async () => {
    if (selectedEntryIds.length === 0 || bulkDeletingEntries || deletingEntryId !== null) return;
    const count = selectedEntryIds.length;
    const ok = await confirm({
      title: `Delete ${count} Selected ${count === 1 ? "Entry" : "Entries"}?`,
      description: `This will permanently delete ${count} selected ledger ${count === 1 ? "entry" : "entries"} from this cycle. This action cannot be undone.`,
      confirmText: `Delete ${count}`,
    });
    if (!ok) return;
    setBulkDeletingEntries(true);
    try {
      await onBulkDeleteEntries(selectedEntryIds);
      setSelectedEntryIds([]);
    } finally {
      setBulkDeletingEntries(false);
    }
  };

  const totals = useMemo(() => {
    let income = 0;
    let outflow = 0;
    let savings = 0;
    for (const e of cycleEntries) {
      if (e.entryKind === "INCOME") income += e.value;
      else {
        outflow += e.value;
        if (e.entryKind === "SAVINGS") savings += e.value;
      }
    }
    return { income, outflow, savings, remaining: income - outflow };
  }, [cycleEntries]);

  const openAddEntry = () => {
    setEditingEntry(null);
    setEntryModalError(null);
    setFormMode("EXPENSE");
    setFormDate(resolvedTodayIso);
    setFormName("");
    setFormValue("");
    const expenseTypes = getTypesForMode(types, "EXPENSE", "ledger");
    setFormTypeId(expenseTypes[0]?.id || types[0]?.id || 0);
    setFormNote("");
    setScheduleRepayment(true);
    const defaultRepay =
      activeCycle?.expectedEnd && activeCycle.expectedEnd >= resolvedTodayIso
        ? activeCycle.expectedEnd
        : addOneMonthSameDay(resolvedTodayIso);
    setRepayDate(defaultRepay);
    setRepayFrozen(true);
    setEntryModalOpen(true);
  };

  const openEditEntry = (entry: CycleEntryItem) => {
    const linked = todos.find((t) => t.sourceEntryId === entry.id) || null;
    setEditingEntry(entry);
    setEntryModalError(null);
    const entryType = typeMap.get(entry.typeId);
    const inferredMode = inferEntryModeFromType(entryType, "ledger");
    setFormMode(inferredMode);
    setFormDate(entry.date);
    setFormName(entry.name);
    setFormValue(String(entry.value));
    setFormTypeId(entry.typeId);
    setFormNote(entry.note);
    setScheduleRepayment(Boolean(linked && !linked.isPaid));
    setRepayDate(linked ? linked.plannedDate : addOneMonthSameDay(entry.date));
    setRepayFrozen(linked ? linked.isFrozen : true);
    setEntryModalOpen(true);
  };

  useEffect(() => {
    if (!runningCycle) {
      setCycleActionError(null);
    }
  }, [runningCycle]);

  const openCreateCycleModal = () => {
    if (runningCycle) {
      setCycleActionError(
        `Cannot create a new cycle until your current running cycle ("${runningCycle.title}") is closed.`,
      );
      return;
    }
    setCycleActionError(null);
    const today = resolvedTodayIso;
    const nextMonth = addOneMonthSameDay(today);
    setCycleModalError(null);
    setCycleModalMode("create");
    setCycleStart(today);
    setCycleEnd("");
    setCycleExpectedEnd(nextMonth);
    setExpectedEndManual(false);
    setCycleStatus("RUNNING");
    setCycleTitle(buildCycleTitle(today, ""));
  };

  useEffect(() => {
    if (openCycleModalOnMount) {
      openCreateCycleModal();
      onCycleModalOpened?.();
    }
  }, [openCycleModalOnMount, onCycleModalOpened]);

  const openEditCycleModal = () => {
    if (!activeCycle) return;
    const autoExpected = addOneMonthSameDay(activeCycle.startDate);
    setCycleModalError(null);
    setCycleModalMode("edit");
    setCycleStart(activeCycle.startDate);
    setCycleEnd(activeCycle.endDate || "");
    setCycleExpectedEnd(activeCycle.expectedEnd || autoExpected);
    setExpectedEndManual(
      Boolean(activeCycle.expectedEnd && activeCycle.expectedEnd !== autoExpected),
    );
    setCycleStatus(activeCycle.status);
    setCycleTitle(
      activeCycle.title ||
        buildCycleTitle(
          activeCycle.startDate,
          activeCycle.status === "CLOSED"
            ? activeCycle.endDate || activeCycle.expectedEnd
            : "",
        ),
    );
  };

  const handleConfirmDeleteCycle = async (closeEditModalOnSuccess = false) => {
    if (!activeCycle || deletingCycle || cycleSubmitting) return;
    const entryCount = cycleEntries.length;
    const cycleEntryIds = new Set(cycleEntries.map((e) => e.id));
    let preservedDebtCount = 0;
    let deletableTodoCount = 0;
    for (const t of cycleTodos) {
      const hasSurvivingSource =
        t.sourceEntryId !== null && !cycleEntryIds.has(t.sourceEntryId);
      const isUnpaidStandaloneDebt =
        t.sourceEntryId === null &&
        !t.isPaid &&
        isDebtRepaymentType(typeMap.get(t.typeId));
      if (hasSurvivingSource || isUnpaidStandaloneDebt) {
        preservedDebtCount += 1;
      } else {
        deletableTodoCount += 1;
      }
    }
    const preserveSuffix =
      preservedDebtCount > 0
        ? ` (${preservedDebtCount} debt repayment ${preservedDebtCount === 1 ? "schedule" : "schedules"} will remain queued for future cycles.)`
        : "";
    const ok = await confirm({
      title: "Delete Pay Cycle?",
      description:
        entryCount > 0 || deletableTodoCount > 0
          ? `Are you sure you want to permanently delete "${activeCycle.title}", ${entryCount} ledger ${entryCount === 1 ? "entry" : "entries"}, and ${deletableTodoCount} scheduled To-Do ${deletableTodoCount === 1 ? "item" : "items"} in it?${preserveSuffix} This action cannot be undone.`
          : `Are you sure you want to permanently delete "${activeCycle.title}"?${preserveSuffix} This action cannot be undone.`,
      confirmText: "Delete Cycle",
    });
    if (!ok) return;
    setDeletingCycle(true);
    setCycleModalError(null);
    try {
      await onDeleteCycle(activeCycle.id);
      if (closeEditModalOnSuccess) {
        setCycleModalMode(null);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to delete cycle";
      if (closeEditModalOnSuccess) {
        setCycleModalError(msg);
      }
    } finally {
      setDeletingCycle(false);
    }
  };

  const debtIncomeType = useMemo(() => findDebtIncomeType(types), [types]);
  const relevantFormTypes = useMemo(
    () => getTypesForMode(types, formMode, "ledger", editingEntry?.typeId),
    [types, formMode, editingEntry?.typeId],
  );
  const handleSelectFormMode = (nextMode: EntryFormMode) => {
    setFormMode(nextMode);
    setEntryModalError(null);
    const nextList = getTypesForMode(types, nextMode, "ledger", editingEntry?.typeId);
    if (nextList.length > 0 && !nextList.some((t) => t.id === formTypeId)) {
      setFormTypeId(nextList[0].id);
    }
    if (nextMode === "DEBT" && (!repayDate || repayDate < formDate)) {
      const nextDefault =
        activeCycle?.expectedEnd && activeCycle.expectedEnd >= formDate
          ? activeCycle.expectedEnd
          : addOneMonthSameDay(formDate);
      setRepayDate(nextDefault);
    }
  };
  const repayCoveringCycle = useMemo(() => {
    if (!repayDate) return null;
    return (
      cycles.find((c) => {
        const end =
          c.status === "CLOSED" && c.endDate
            ? c.endDate
            : c.expectedEnd || addOneMonthSameDay(c.startDate);
        return repayDate >= c.startDate && repayDate <= end;
      }) || null
    );
  }, [cycles, repayDate]);
  const linkedRepaymentTodo = useMemo(
    () =>
      editingEntry
        ? todos.find((t) => t.sourceEntryId === editingEntry.id) || null
        : null,
    [todos, editingEntry],
  );

  const handleSaveEntrySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCycle || submitting || entryInFlightRef.current) return;
    const val = Number(formValue);
    const resolvedTypeId =
      formMode === "DEBT" ? (debtIncomeType?.id || formTypeId) : formTypeId;
    if (
      !formName.trim() ||
      !Number.isFinite(val) ||
      val <= 0 ||
      (formMode !== "DEBT" && !resolvedTypeId)
    ) {
      setEntryModalError("Enter a valid description, category, and positive amount.");
      return;
    }
    const hasEditableLinkedRepay =
      formMode === "DEBT" &&
      Boolean(
        editingEntry
          ? linkedRepaymentTodo
            ? !linkedRepaymentTodo.isPaid
            : scheduleRepayment
          : scheduleRepayment,
      );
    if (hasEditableLinkedRepay) {
      if (!repayDate) {
        setEntryModalError("Select a repay date to schedule debt repayment.");
        return;
      }
      if (repayDate < formDate) {
        setEntryModalError("Repay date cannot be earlier than the borrowed date.");
        return;
      }
    }
    if (editingEntry) {
      const ok = await confirm({
        title: "Update Ledger Entry?",
        description: hasEditableLinkedRepay
          ? `Save changes to "${formName.trim()}" (${formatCurrency(val, preferences)}) and update its scheduled Debt Repayment in To-Do (${formatDisplayDate(repayDate, preferences.dateFormat)})?`
          : `Save changes to "${formName.trim()}" (${formatCurrency(val, preferences)})?`,
        confirmText: "Update Entry",
        tone: "warning",
      });
      if (!ok) return;
    }
    entryInFlightRef.current = true;
    setSubmitting(true);
    setEntryModalError(null);
    try {
      await onSaveEntry(activeCycle.id, {
        id: editingEntry?.id,
        typeId: resolvedTypeId,
        date: formDate,
        name: formName.trim(),
        value: val,
        note: formNote.trim(),
        mode: formMode,
        isDebt: formMode === "DEBT",
        scheduleRepayment: hasEditableLinkedRepay,
        repayDate: hasEditableLinkedRepay ? repayDate : undefined,
        repayFrozen: hasEditableLinkedRepay ? repayFrozen : undefined,
      });
      setEntryModalOpen(false);
    } catch (err: unknown) {
      setEntryModalError(
        err instanceof Error ? err.message : "Failed to save ledger entry",
      );
    } finally {
      entryInFlightRef.current = false;
      setSubmitting(false);
    }
  };

  const exportCsv = () => {
    if (!activeCycle) return;
    const esc = (raw: string | number) => {
      let s = String(raw ?? "");
      if (typeof raw === "string" && /^[=+\-@\t\r]/.test(s) && !/^-\d+(\.\d+)?$/.test(s)) {
        s = `'${s}`;
      }
      if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    };
    const rows = [
      ["Date", "Name", "Type", "Nature", "Value", "Note"],
      ...filteredEntries.map((e) => [
        esc(e.date),
        esc(e.name),
        esc(typeMap.get(e.typeId)?.name || ""),
        esc(e.entryKind),
        esc(String(e.value)),
        esc(e.note),
      ]),
    ];
    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeCycle.title.replace(/[^a-zA-Z0-9_-]/g, "_")}_ledger.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const gridStroke = isDark
    ? "rgba(148, 163, 184, 0.12)"
    : "rgba(15, 23, 42, 0.08)";
  const tickColor = isDark ? "#94a3b8" : "#64748b";
  const tooltipStyle = {
    backgroundColor: isDark ? "#0f172a" : "#ffffff",
    borderColor: isDark ? "#1e293b" : "#e2e8f0",
    borderRadius: "10px",
    fontSize: "12px",
    color: isDark ? "#f8fafc" : "#0f172a",
  };
  const tooltipItemStyle = {
    color: isDark ? "#f8fafc" : "#0f172a",
  };
  const tooltipLabelStyle = {
    color: isDark ? "#cbd5e1" : "#334155",
    fontWeight: 600,
  };

  const summary = analytics?.summary;
  const typeWise = analytics?.typeWiseBreakdown || [];
  const typeNonZero = typeWise.filter((t) => t.amount > 0);
  const dateWise = analytics?.dateWiseExpenses || [];
  const activeUsagePct = summary
    ? preferences.includeSavingsInPace
      ? summary.salaryUsagePct
      : summary.consumptionUsagePct
    : 0;

  return (
    <div className="space-y-6 relative min-w-0">
      {/* Sticky top bar — appears after scrolling 20% down */}
      <AnimatePresence>
      {showStickyBar && activeCycle && (
        <motion.div
          initial={{ opacity: 0, y: -14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -14 }}
          transition={{ duration: 0.2, ease: FINPULSE_EASE }}
          className="fixed top-14 left-0 right-0 md:left-60 lg:left-64 z-30 no-print bg-white/95 dark:bg-[#090d14]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-2 flex items-center justify-between gap-2"
        >
          <div className="min-w-0">
            <div className="font-display text-sm font-semibold truncate">
              {activeCycle.title}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {activeCycle.status} ·{" "}
              {formatDisplayDate(activeCycle.startDate, preferences.dateFormat)}
              {activeCycle.status === "CLOSED" && activeCycle.endDate
                ? ` → ${formatDisplayDate(activeCycle.endDate, preferences.dateFormat)}`
                : " → Current"}
            </div>
          </div>
          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={openAddEntry}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:opacity-95 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Entry</span>
          </motion.button>
        </motion.div>
      )}
      </AnimatePresence>

      {/* Cycle Selector & Actions Header — unchanged */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div data-tour="ledger-cycle-bar" className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          {cycles.length > 0 && (
            <select
              value={activeCycle?.id || ""}
              onChange={(e) => onSelectCycle(Number(e.target.value))}
              aria-label="Select billing cycle"
              className="w-full sm:w-auto max-w-full min-w-0 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm font-medium"
            >
              {cycles.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} [{c.status}]
                </option>
              ))}
            </select>
          )}

          {activeCycle && (
            <button
              type="button"
              onClick={openEditCycleModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Edit Cycle</span>
            </button>
          )}

          <button
            type="button"
            data-coach="new-cycle-btn"
            aria-disabled={Boolean(runningCycle)}
            title={
              runningCycle
                ? `Cannot create a new cycle until "${runningCycle.title}" is closed.`
                : "Create a new pay cycle"
            }
            onClick={openCreateCycleModal}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors ${
              runningCycle
                ? "border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/60 text-slate-400 dark:text-slate-500 opacity-75 cursor-not-allowed"
                : "border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            }`}
          >
            {runningCycle && <Lock className="w-3 h-3 shrink-0" />}
            <span>+ New Cycle</span>
          </button>

          {activeCycle && activeCycle.status === "RUNNING" && (
            <button
              type="button"
              data-coach="close-cycle-btn"
              onClick={() => {
                setCloseModalError(null);
                const initialCloseDate =
                  minCloseDate && resolvedTodayIso < minCloseDate
                    ? minCloseDate
                    : resolvedTodayIso;
                setCloseDate(initialCloseDate);
                setNextTitle(buildCycleTitle(initialCloseDate, ""));
                setCloseBalanceAction(
                  totals.remaining > 0
                    ? createNext
                      ? "CARRY_FORWARD"
                      : "SAVING"
                    : "NONE",
                );
                const defaultSav =
                  savingsTypes.find((t) =>
                    t.name.toLowerCase().includes("saving"),
                  ) || savingsTypes[0];
                setCloseSavingTypeId(defaultSav?.id || 0);
                setCloseModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Close Cycle</span>
            </button>
          )}

          {/* {activeCycle && (
            <button
              type="button"
              disabled={deletingCycle}
              onClick={() => handleConfirmDeleteCycle(false)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-white dark:bg-[#111827] text-red-600 dark:text-red-400 text-xs font-medium hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{deletingCycle ? "Deleting..." : "Delete Cycle"}</span>
            </button>
          )} */}
        </div>

        <div data-tour="ledger-action-buttons" className="flex flex-wrap items-center gap-2 no-print">
          {latestImportBatch && onUndoImport && (
            <button
              type="button"
              disabled={undoingImport}
              onClick={async () => {
                if (undoingImport) return;
                const ok = await confirm({
                  title: "Undo Imported Sheet?",
                  description: `Remove all ledger entries imported from "${latestImportBatch.fileName}"?`,
                  confirmText: "Undo Import",
                  tone: "warning",
                });
                if (!ok) return;
                await onUndoImport(latestImportBatch.id);
              }}
              title={`Undo "${latestImportBatch.fileName}" (${latestImportBatch.summary})`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 text-xs font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${undoingImport ? "animate-spin" : ""}`} />
              <span>{undoingImport ? "Undoing..." : "Undo Import"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenImporter}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Sheet</span>
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print PDF</span>
          </button>
          {activeCycle && (
            <button
              type="button"
              data-coach="add-entry-btn"
              onClick={openAddEntry}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:opacity-95 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Entry</span>
            </button>
          )}
        </div>
      </div>

      {cycleActionError && (
        <div
          role="alert"
          className="p-3 rounded-xl border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2 no-print"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>{cycleActionError}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {runningCycle && activeCycle?.id !== runningCycle.id && (
              <button
                type="button"
                onClick={() => {
                  onSelectCycle(runningCycle.id);
                  setCycleActionError(null);
                }}
                className="px-2.5 py-1 rounded-md bg-amber-600 text-white font-semibold cursor-pointer whitespace-nowrap"
              >
                Switch to Running Cycle
              </button>
            )}
            <button
              type="button"
              onClick={() => setCycleActionError(null)}
              className="underline font-semibold cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Per-Ledger Analytics Section */}
      {activeCycle && summary && (
        <div className="space-y-4 min-w-0">
          <div data-tour="ledger-pace-section" className="space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {activeCycle.title}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {formatDisplayDate(
                  activeCycle.startDate,
                  preferences.dateFormat,
                )}{" "}
                to{" "}
                {activeCycle.status === "CLOSED" && activeCycle.endDate
                  ? formatDisplayDate(
                      activeCycle.endDate,
                      preferences.dateFormat,
                    )
                  : "Current Date"}
              </span>
              <span aria-hidden="true">·</span>
              <span>{activeCycle.status}</span>
            </div>

            <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-800">
              <button
                type="button"
                disabled={togglingPace}
                onClick={async () => {
                  if (preferences.includeSavingsInPace || togglingPace || paceInFlightRef.current) return;
                  const ok = await confirm({
                    title: "Switch to Pace: With Savings?",
                    description: "Include fixed savings transfers when calculating your cycle spending pace?",
                    confirmText: "Switch Mode",
                    tone: "warning",
                  });
                  if (!ok) return;
                  paceInFlightRef.current = true;
                  setTogglingPace(true);
                  try {
                    await onTogglePaceMode(true);
                  } finally {
                    paceInFlightRef.current = false;
                    setTogglingPace(false);
                  }
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                  preferences.includeSavingsInPace
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Pace: With Savings
              </button>
              <button
                type="button"
                disabled={togglingPace}
                onClick={async () => {
                  if (!preferences.includeSavingsInPace || togglingPace || paceInFlightRef.current) return;
                  const ok = await confirm({
                    title: "Switch to Consumption Only?",
                    description: "Exclude savings transfers from cycle pace calculations and track consumption only?",
                    confirmText: "Switch Mode",
                    tone: "warning",
                  });
                  if (!ok) return;
                  paceInFlightRef.current = true;
                  setTogglingPace(true);
                  try {
                    await onTogglePaceMode(false);
                  } finally {
                    paceInFlightRef.current = false;
                    setTogglingPace(false);
                  }
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                  !preferences.includeSavingsInPace
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                Consumption Only
              </button>
            </div>
          </div>

          {activeCycle.status === "RUNNING" && analytics && (
            <DailyBudgetPaceCard
              analytics={analytics}
              preferences={preferences}
              context="ledger"
              dataTour="daily-budget-card"
              onOpenQuickEntry={openAddEntry}
              isCollapsed={isHidden("dailyPace")}
              onToggleCollapse={() => toggleAnalytics("dailyPace")}
            />
          )}

          {/* Top Row: Cycle Summary + KPI tiles */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, ease: FINPULSE_EASE }}
              whileHover={CARD_HOVER}
              className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden"
            >
              {/* Entire header is clickable to toggle */}
              <div className="w-full px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between gap-2 text-left transition-colors">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-display text-xs font-semibold">
                    Cycle Summary
                  </span>
                  <CardInfoButton infoKey="cycle_summary" iconClassName="w-3 h-3" />
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-[11px] text-slate-500">
                    {activeCycle.status === "CLOSED" && activeCycle.endDate
                      ? formatDisplayDate(
                          activeCycle.endDate,
                          preferences.dateFormat,
                        )
                      : formatDisplayDate(
                          resolvedTodayIso,
                          preferences.dateFormat,
                        )}
                  </span>
                </div>
              </div>
              {!isHidden("summary") && (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                  <div className="px-4 py-2.5 flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-400">
                      Total Income
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(summary.totalIncome, preferences)}
                    </span>
                  </div>
                  <div className="px-4 py-2.5 flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-400">
                      Total Expense
                    </span>
                    <span className="font-mono tabular-nums font-semibold">
                      {formatCurrency(summary.totalOutflow, preferences)}
                    </span>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between bg-slate-50/60 dark:bg-slate-900/40">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Remaining
                    </span>
                    <span
                      className={`font-mono tabular-nums font-bold text-sm ${
                        summary.remainingBalance >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-red-600 dark:text-red-400"
                      }`}
                    >
                      {formatCurrency(summary.remainingBalance, preferences)}
                    </span>
                  </div>
                </div>
              )}
            </motion.div>

            <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-3 gap-3">
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: 0.03, ease: FINPULSE_EASE }}
                whileHover={CARD_HOVER}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    No of Days
                  </span>
                  <CardInfoButton infoKey="ledger_no_of_days" iconClassName="w-3 h-3" />
                </div>
                <span className="font-mono text-2xl font-bold tabular-nums text-indigo-600 dark:text-indigo-400 mt-1">
                  {summary.totalDays}
                </span>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: 0.06, ease: FINPULSE_EASE }}
                whileHover={CARD_HOVER}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    No of Expenses Days
                  </span>
                  <CardInfoButton infoKey="ledger_expense_days" iconClassName="w-3 h-3" />
                </div>
                <span className="font-mono text-2xl font-bold tabular-nums text-rose-600 dark:text-rose-400 mt-1">
                  {summary.expenseDays}
                </span>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: 0.09, ease: FINPULSE_EASE }}
                whileHover={CARD_HOVER}
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  const targetEl = e.currentTarget;
                  setGoodDaysAnchorEl((prev) => (prev ? null : targetEl));
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    const targetEl = e.currentTarget;
                    setGoodDaysAnchorEl((prev) => (prev ? null : targetEl));
                  }
                }}
                aria-expanded={goodDaysAnchorEl !== null}
                title="Click to view Good Days dates"
                className="rounded-xl border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 bg-white dark:bg-[#111827] p-3.5 flex flex-col justify-between cursor-pointer transition-colors"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Good Days
                    </span>
                    <CalendarDays className="w-3 h-3 text-emerald-500 shrink-0" />
                  </div>
                  <CardInfoButton infoKey="ledger_good_days" iconClassName="w-3 h-3" />
                </div>
                <div className="flex items-baseline justify-between gap-2 mt-1">
                  <span className="font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                    {summary.goodDays}
                  </span>
                  <span className="text-[10px] font-medium text-emerald-600/80 dark:text-emerald-400/80">
                    View dates
                  </span>
                </div>
              </motion.div>

              <GoodDaysPopover
                open={goodDaysAnchorEl !== null}
                anchorEl={goodDaysAnchorEl}
                onClose={() => setGoodDaysAnchorEl(null)}
                title="Good Days"
                subtitle={
                  activeCycle
                    ? `${activeCycle.title} · Zero-outflow days`
                    : "Zero-outflow days"
                }
                dates={cycleGoodDayDates}
                preferences={preferences}
              />

              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: 0.12, ease: FINPULSE_EASE }}
                whileHover={CARD_HOVER}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Spent Days
                  </span>
                  <CardInfoButton infoKey="ledger_spent_days" iconClassName="w-3 h-3" />
                </div>
                <div className="flex items-baseline justify-between gap-2 mt-1">
                  <span className="font-mono text-base font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                    {summary.totalDays}/{summary.expectedCycleDays}
                  </span>
                  <span className="font-mono text-xl font-bold tabular-nums">
                    {summary.spentDaysPct}%
                  </span>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: 0.15, ease: FINPULSE_EASE }}
                whileHover={CARD_HOVER}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {preferences.includeSavingsInPace
                      ? "Total Usage"
                      : "Consumption Usage"}
                  </span>
                  <CardInfoButton infoKey="ledger_salary_usage" iconClassName="w-3 h-3" />
                </div>
                <span className="font-mono text-2xl font-bold tabular-nums text-sky-600 dark:text-sky-400 mt-1">
                  {activeUsagePct}%
                </span>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: 0.18, ease: FINPULSE_EASE }}
                whileHover={CARD_HOVER}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className={`text-xs font-semibold ${
                      summary.budgetStatus === "OVER_BUDGET"
                        ? "text-red-600 dark:text-red-400"
                        : "text-emerald-600 dark:text-emerald-400"
                    }`}
                  >
                    {summary.budgetStatus === "OVER_BUDGET"
                      ? "Over Budget"
                      : summary.budgetStatus === "UNDER_BUDGET"
                        ? "Under Budget"
                        : "On Track"}
                  </span>
                  <CardInfoButton infoKey="ledger_budget_status" iconClassName="w-3 h-3" />
                </div>
                <div className="flex items-baseline justify-between gap-2 mt-1">
                  <span className="font-mono text-sm font-semibold tabular-nums">
                    {Math.abs(summary.variancePct)}%
                  </span>
                  <span
                    className={`font-mono text-base font-bold tabular-nums ${
                      summary.budgetStatus === "OVER_BUDGET"
                        ? "text-red-600 dark:text-red-400"
                        : "text-emerald-600 dark:text-emerald-400"
                    }`}
                  >
                    {formatCurrency(
                      Math.abs(summary.varianceAmount),
                      preferences,
                    )}
                  </span>
                </div>
              </motion.div>
            </div>
          </div>
          </div>

          {/* Pre-built Library & Custom Ledger Cards */}
          <ScopedCardsSection
            page="ledger"
            title="Ledger Cards & Daily Budget"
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

          {/* Middle Row: Type-wise Pivot + Pie + Bar */}
          <div data-tour="ledger-graphs-section" className="space-y-4">
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* Type-wise Pivot Table */}
            <div className="xl:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden flex flex-col justify-between">
              <div>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => toggleAnalytics("typePivot")}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      toggleAnalytics("typePivot");
                    }
                  }}
                  title={
                    isHidden("typePivot")
                      ? "Show Type Pivot"
                      : "Hide Type Pivot"
                  }
                  className="w-full px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between gap-2 cursor-pointer text-left hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-display text-xs font-semibold truncate">
                      Type wise Expenses
                    </span>
                    <CardInfoButton infoKey="ledger_type_pivot" iconClassName="w-3 h-3" />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-slate-500">
                      Sum of Value
                    </span>
                    <span className="p-1 rounded-md text-slate-500">
                      {isHidden("typePivot") ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </span>
                  </div>
                </div>
                {!isHidden("typePivot") && (
                  <div className="max-h-[260px] overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="py-2 pl-3 pr-1.5 font-medium w-8 text-slate-400">
                            #
                          </th>
                          <th className="py-2 px-3 font-medium">
                            <SortButton
                              label="Type"
                              active={typeSortKey === "name"}
                              direction={typeSortDir}
                              onClick={() => toggleTypeSort("name")}
                            />
                          </th>
                          <th className="py-2 px-3.5 font-medium text-right">
                            <SortButton
                              label="Amount"
                              align="right"
                              active={typeSortKey === "amount"}
                              direction={typeSortDir}
                              onClick={() => toggleTypeSort("amount")}
                            />
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {sortedTypeWise.map((row, idx) => (
                          <tr
                            key={row.typeId}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/30"
                          >
                            <td className="py-2 pl-3 pr-1.5 font-mono tabular-nums text-slate-400">
                              {idx + 1}
                            </td>
                            <td className="py-2 px-3">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="w-2.5 h-2.5 rounded-xs shrink-0"
                                  style={{ backgroundColor: row.color }}
                                />
                                <span className="truncate font-medium">
                                  {row.name}
                                </span>
                              </div>
                            </td>
                            <td className="py-2 px-3.5 text-right font-mono tabular-nums whitespace-nowrap">
                              {formatCurrency(row.amount, preferences)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              {!isHidden("typePivot") && (
                <div className="px-3.5 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between text-xs font-bold">
                  <span>Grand Total</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(summary.totalOutflow, preferences)}
                  </span>
                </div>
              )}
            </div>

            {/* Type-wise Pie/Donut */}
            <div className="xl:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col">
              <div
                role="button"
                tabIndex={0}
                onClick={() => toggleAnalytics("typePie")}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    toggleAnalytics("typePie");
                  }
                }}
                title={isHidden("typePie") ? "Show chart" : "Hide chart"}
                className="w-full px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between gap-2 rounded-t-xl cursor-pointer text-left hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <h3 className="font-display text-sm font-semibold truncate">
                    Type wise Share
                  </h3>
                  <CardInfoButton infoKey="ledger_type_share" iconClassName="w-3.5 h-3.5" />
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {!isHidden("typePie") && (
                    <div
                      className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setTypePieVariant("donut");
                        }}
                        className={`p-1 rounded-md cursor-pointer ${
                          typePieVariant === "donut"
                            ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                            : "text-slate-500"
                        }`}
                        title="Donut Chart"
                      >
                        <PieIcon className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setTypePieVariant("bar");
                        }}
                        className={`p-1 rounded-md cursor-pointer ${
                          typePieVariant === "bar"
                            ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                            : "text-slate-500"
                        }`}
                        title="Bar Chart"
                      >
                        <BarChart2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  <span className="p-1 rounded-md text-slate-500">
                    {isHidden("typePie") ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </span>
                </div>
              </div>
              {!isHidden("typePie") && (
                <div className="p-4">
                  <div className="h-[240px] w-full">
                    {typeNonZero.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-slate-500">
                        No expenses logged yet
                      </div>
                    ) : typePieVariant === "donut" ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={typeNonZero}
                            dataKey="amount"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={45}
                            outerRadius={80}
                            paddingAngle={2}
                          >
                            {typeNonZero.map((entry) => (
                              <Cell
                                key={entry.typeId}
                                fill={entry.color}
                                stroke="none"
                              />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(v: unknown) =>
                              formatCurrency(Number(v), preferences)
                            }
                            contentStyle={tooltipStyle}
                            itemStyle={tooltipItemStyle}
                            labelStyle={tooltipLabelStyle}
                          />
                          <Legend wrapperStyle={{ fontSize: "11px" }} />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={typeNonZero}
                          layout="vertical"
                          margin={{ left: 10, right: 12 }}
                        >
                          <CartesianGrid
                            stroke={gridStroke}
                            horizontal={false}
                          />
                          <XAxis
                            type="number"
                            tick={{ fill: tickColor, fontSize: 10 }}
                          />
                          <YAxis
                            type="category"
                            dataKey="name"
                            tick={{ fill: tickColor, fontSize: 10 }}
                            width={90}
                          />
                          <Tooltip
                            formatter={(v: unknown) =>
                              formatCurrency(Number(v), preferences)
                            }
                            contentStyle={tooltipStyle}
                            itemStyle={tooltipItemStyle}
                            labelStyle={tooltipLabelStyle}
                          />
                          <Bar dataKey="amount" radius={[0, 4, 4, 0]}>
                            {typeNonZero.map((entry) => (
                              <Cell key={entry.typeId} fill={entry.color} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Type-wise Bar/Line/Area */}
            <div className="xl:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col">
              <div
                role="button"
                tabIndex={0}
                onClick={() => toggleAnalytics("typeBar")}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    toggleAnalytics("typeBar");
                  }
                }}
                title={isHidden("typeBar") ? "Show chart" : "Hide chart"}
                className="w-full px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between gap-2 rounded-t-xl cursor-pointer text-left hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <h3 className="font-display text-sm font-semibold truncate">
                    Type wise Expenses
                  </h3>
                  <CardInfoButton infoKey="ledger_type_bar" iconClassName="w-3.5 h-3.5" />
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {!isHidden("typeBar") && (
                    <div
                      className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {(["bar", "line", "area"] as const).map((v) => {
                        const Icon =
                          v === "bar"
                            ? BarChart2
                            : v === "line"
                              ? Activity
                              : AreaIcon;
                        return (
                          <button
                            key={v}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setTypeBarVariant(v);
                            }}
                            className={`p-1 rounded-md cursor-pointer ${
                              typeBarVariant === v
                                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                                : "text-slate-500"
                            }`}
                            title={`${v} chart`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <span className="p-1 rounded-md text-slate-500">
                    {isHidden("typeBar") ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </span>
                </div>
              </div>
              {!isHidden("typeBar") && (
                <div className="p-4">
                  <div className="h-[240px] w-full">
                    {typeWise.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-slate-500">
                        No types defined
                      </div>
                    ) : typeBarVariant === "line" ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={typeWise}>
                          <CartesianGrid
                            stroke={gridStroke}
                            strokeDasharray="3 3"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="name"
                            tick={{ fill: tickColor, fontSize: 10 }}
                          />
                          <YAxis
                            tick={{ fill: tickColor, fontSize: 10 }}
                            width={56}
                          />
                          <Tooltip
                            formatter={(v: unknown) =>
                              formatCurrency(Number(v), preferences)
                            }
                            contentStyle={tooltipStyle}
                            itemStyle={tooltipItemStyle}
                            labelStyle={tooltipLabelStyle}
                          />
                          <Line
                            type="monotone"
                            dataKey="amount"
                            name="Amount"
                            stroke={preferences.accentColor}
                            strokeWidth={2}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    ) : typeBarVariant === "area" ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={typeWise}>
                          <CartesianGrid
                            stroke={gridStroke}
                            strokeDasharray="3 3"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="name"
                            tick={{ fill: tickColor, fontSize: 10 }}
                          />
                          <YAxis
                            tick={{ fill: tickColor, fontSize: 10 }}
                            width={56}
                          />
                          <Tooltip
                            formatter={(v: unknown) =>
                              formatCurrency(Number(v), preferences)
                            }
                            contentStyle={tooltipStyle}
                            itemStyle={tooltipItemStyle}
                            labelStyle={tooltipLabelStyle}
                          />
                          <Area
                            type="monotone"
                            dataKey="amount"
                            name="Amount"
                            stroke={preferences.accentColor}
                            fill={preferences.accentColor}
                            fillOpacity={0.2}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={typeWise}>
                          <CartesianGrid
                            stroke={gridStroke}
                            strokeDasharray="3 3"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="name"
                            tick={{ fill: tickColor, fontSize: 10 }}
                          />
                          <YAxis
                            tick={{ fill: tickColor, fontSize: 10 }}
                            width={56}
                          />
                          <Tooltip
                            formatter={(v: unknown) =>
                              formatCurrency(Number(v), preferences)
                            }
                            contentStyle={tooltipStyle}
                            itemStyle={tooltipItemStyle}
                            labelStyle={tooltipLabelStyle}
                          />
                          <Bar
                            dataKey="amount"
                            name="Expenses"
                            radius={[4, 4, 0, 0]}
                          >
                            {typeWise.map((entry) => (
                              <Cell key={entry.typeId} fill={entry.color} />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Row: Date-wise Pivot + Date-wise Chart */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden flex flex-col justify-between">
              <div>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => toggleAnalytics("datePivot")}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      toggleAnalytics("datePivot");
                    }
                  }}
                  title={
                    isHidden("datePivot")
                      ? "Show Date Pivot"
                      : "Hide Date Pivot"
                  }
                  className="w-full px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between gap-2 cursor-pointer text-left hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-display text-xs font-semibold truncate">
                      Date wise Expenses
                    </span>
                    <CardInfoButton infoKey="ledger_date_pivot" iconClassName="w-3 h-3" />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] text-slate-500">
                      SUM of Value
                    </span>
                    <span className="p-1 rounded-md text-slate-500">
                      {isHidden("datePivot") ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </span>
                  </div>
                </div>
                {!isHidden("datePivot") && (
                  <div className="max-h-[240px] overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800">
                        <tr>
                          <th className="py-2 pl-3 pr-1.5 font-medium w-8 text-slate-400">
                            #
                          </th>
                          <th className="py-2 px-3 font-medium">
                            <SortButton
                              label="Date"
                              active={dateSortKey === "date"}
                              direction={dateSortDir}
                              onClick={() => toggleDateSort("date")}
                            />
                          </th>
                          <th className="py-2 px-3.5 font-medium text-right">
                            <SortButton
                              label="Amount"
                              align="right"
                              active={dateSortKey === "amount"}
                              direction={dateSortDir}
                              onClick={() => toggleDateSort("amount")}
                            />
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {sortedDateWise.map((d, idx) => (
                          <tr
                            key={d.date}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/30"
                          >
                            <td className="py-2 pl-3 pr-1.5 font-mono tabular-nums text-slate-400">
                              {idx + 1}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                              {formatDisplayDate(
                                d.date,
                                preferences.dateFormat,
                              )}
                            </td>
                            <td className="py-2 px-3.5 text-right font-mono tabular-nums font-medium whitespace-nowrap">
                              {formatCurrency(d.amount, preferences)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              {!isHidden("datePivot") && (
                <div className="px-3.5 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between text-xs font-bold">
                  <span>Grand Total</span>
                  <span className="font-mono tabular-nums">
                    {formatCurrency(summary.totalOutflow, preferences)}
                  </span>
                </div>
              )}
            </div>

            <div className="xl:col-span-9 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-col">
              <div
                role="button"
                tabIndex={0}
                onClick={() => toggleAnalytics("dateChart")}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    toggleAnalytics("dateChart");
                  }
                }}
                title={isHidden("dateChart") ? "Show chart" : "Hide chart"}
                className="w-full px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between gap-2 rounded-t-xl cursor-pointer text-left hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <h3 className="font-display text-sm font-semibold truncate">
                    Date wise Expenses
                  </h3>
                  <CardInfoButton infoKey="ledger_date_chart" iconClassName="w-3.5 h-3.5" />
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {!isHidden("dateChart") && (
                    <div
                      className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800/80"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {(["bar", "line", "area"] as const).map((v) => {
                        const Icon =
                          v === "bar"
                            ? BarChart2
                            : v === "line"
                              ? Activity
                              : AreaIcon;
                        return (
                          <button
                            key={v}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDateChartVariant(v);
                            }}
                            className={`p-1 rounded-md cursor-pointer ${
                              dateChartVariant === v
                                ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                                : "text-slate-500"
                            }`}
                            title={`${v} chart`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <span className="p-1 rounded-md text-slate-500">
                    {isHidden("dateChart") ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </span>
                </div>
              </div>

              {!isHidden("dateChart") && (
                <div className="p-4">
                  <div className="h-[240px] w-full">
                    {dateWise.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-slate-500">
                        No daily outflow entries in this cycle yet.
                      </div>
                    ) : dateChartVariant === "line" ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={dateWise}>
                          <CartesianGrid
                            stroke={gridStroke}
                            strokeDasharray="3 3"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="label"
                            tick={{ fill: tickColor, fontSize: 11 }}
                          />
                          <YAxis
                            tick={{ fill: tickColor, fontSize: 11 }}
                            width={58}
                          />
                          <Tooltip
                            formatter={(v: unknown) =>
                              formatCurrency(Number(v), preferences)
                            }
                            contentStyle={tooltipStyle}
                            itemStyle={tooltipItemStyle}
                            labelStyle={tooltipLabelStyle}
                          />
                          <Line
                            type="monotone"
                            dataKey="amount"
                            name="Daily Spend"
                            stroke="#c06c84"
                            strokeWidth={2.2}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    ) : dateChartVariant === "area" ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={dateWise}>
                          <CartesianGrid
                            stroke={gridStroke}
                            strokeDasharray="3 3"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="label"
                            tick={{ fill: tickColor, fontSize: 11 }}
                          />
                          <YAxis
                            tick={{ fill: tickColor, fontSize: 11 }}
                            width={58}
                          />
                          <Tooltip
                            formatter={(v: unknown) =>
                              formatCurrency(Number(v), preferences)
                            }
                            contentStyle={tooltipStyle}
                            itemStyle={tooltipItemStyle}
                            labelStyle={tooltipLabelStyle}
                          />
                          <Area
                            type="monotone"
                            dataKey="amount"
                            name="Daily Spend"
                            stroke="#c06c84"
                            fill="#c06c84"
                            fillOpacity={0.22}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={dateWise}>
                          <CartesianGrid
                            stroke={gridStroke}
                            strokeDasharray="3 3"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="label"
                            tick={{ fill: tickColor, fontSize: 11 }}
                          />
                          <YAxis
                            tick={{ fill: tickColor, fontSize: 11 }}
                            width={58}
                          />
                          <Tooltip
                            formatter={(v: unknown) =>
                              formatCurrency(Number(v), preferences)
                            }
                            contentStyle={tooltipStyle}
                            itemStyle={tooltipItemStyle}
                            labelStyle={tooltipLabelStyle}
                          />
                          <Bar
                            dataKey="amount"
                            name="Daily Outflow"
                            fill="#c06c84"
                            radius={[4, 4, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
          </div>
        </div>
      )}

      {/* Cycle Scheduled To-Do Items (Synced with Ledger & Freeze Budget) */}
      {activeCycle && (
        <TodoSection
          todos={cycleTodos}
          types={types}
          preferences={preferences}
          todayIso={resolvedTodayIso}
          defaultPlannedDate={
            resolvedTodayIso >= activeCycle.startDate
              ? resolvedTodayIso
              : activeCycle.startDate
          }
          title={`Scheduled To-Do (${activeCycle.title})`}
          subtitle="Pay/Unpay syncs automatically with this Ledger. Frozen items reserve money away from your daily budget limit."
          emptyMessage="No scheduled To-Do items assigned to this pay cycle yet."
          collapsible={true}
          defaultCollapsed={true}
          isCollapsed={isHidden("todoSchedule")}
          onToggleCollapse={() => toggleAnalytics("todoSchedule")}
          suppressOverdueWarnings={activeCycle.status === "CLOSED"}
          onCreateTodo={onCreateTodo}
          onUpdateTodo={onUpdateTodo}
          onPayTodo={onPayTodo}
          onDeleteTodo={onDeleteTodo}
          onReorderTodos={onReorderTodos}
          onSelectItem={handleSelectLedgerTodoItem}
          itemSelectTitle="Jump to linked record in the main Ledger table"
          useSimpleRowNumbers={true}
          defaultSortKey="plannedDate"
          defaultSortDir="asc"
        />
      )}

      {/* Filter Bar — unchanged */}
      <div id="ledger-main-table-anchor" data-tour="ledger-filter-bar" className="flex flex-wrap items-center justify-between gap-3 pt-2 min-w-0">
        <div className="relative w-full sm:flex-1 sm:min-w-[220px] max-w-md min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ledger entries..."
            className="w-full min-w-0 max-w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <div className="inline-flex flex-wrap items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-800 max-w-full">
            {(["ALL", "INCOME", "EXPENSE", "SAVINGS"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKindFilter(k)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  kindFilter === k
                    ? "bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                {k === "ALL" ? "All" : k.charAt(0) + k.slice(1).toLowerCase()}
              </button>
            ))}
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter by custom type"
            className="max-w-full min-w-0 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs"
          >
            <option value="ALL">All Categories</option>
            {types.map((t) => (
              <option key={t.id} value={String(t.id)}>
                {t.name}
              </option>
            ))}
          </select>

          {activeCycle && onReorderEntries && displayedEntries.length > 1 && (
            <>
              {entryOrderChanged && (
                <button
                  type="button"
                  disabled={savingEntryOrder}
                  onClick={() => void handleSaveEntryOrder()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-500/25 cursor-pointer whitespace-nowrap disabled:opacity-50 no-print"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingEntryOrder ? "Saving Order..." : "Save Row Order"}</span>
                </button>
              )}
              <button
                type="button"
                disabled={savingEntryOrder}
                onClick={() =>
                  reorderingEntries ? cancelEntryReorder() : startEntryReorder()
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap disabled:opacity-50 no-print ${
                  reorderingEntries
                    ? "border-amber-400/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200"
                    : "border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>{reorderingEntries ? "Cancel Reorder" : "Reorder"}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Transactions Table — unchanged */}
      {todoNavNotice && (
        <div className="p-3 rounded-xl border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2">
          <span>{todoNavNotice}</span>
          <button
            type="button"
            onClick={() => setTodoNavNotice(null)}
            aria-label="Dismiss notice"
            className="p-0.5 rounded hover:bg-amber-200/50 dark:hover:bg-amber-900/40 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
        {filteredEntries.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No ledger entries match the current filters.
            </p>
            {activeCycle && (
              <button
                type="button"
                onClick={openAddEntry}
                className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer"
              >
                Add First Entry
              </button>
            )}
          </div>
        ) : (
          <>
            {selectedEntryIds.length > 0 && (
              <div className="px-4 py-2.5 border-b border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 flex flex-wrap items-center justify-between gap-2 no-print">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  <strong className="font-mono tabular-nums">
                    {selectedEntryIds.length}
                  </strong>{" "}
                  {selectedEntryIds.length === 1 ? "record" : "records"} selected
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedEntryIds([])}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={bulkDeletingEntries}
                    onClick={handleConfirmBulkDeleteEntries}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>
                      {bulkDeletingEntries
                        ? "Deleting..."
                        : `Delete Selected (${selectedEntryIds.length})`}
                    </span>
                  </button>
                </div>
              </div>
            )}

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-3 pl-4 pr-2 w-9 no-print">
                      <input
                        type="checkbox"
                        checked={allVisibleEntriesSelected}
                        onChange={toggleSelectAllEntries}
                        aria-label="Select all visible entries"
                        className="rounded border-slate-300 dark:border-slate-700 accent-emerald-500 cursor-pointer"
                      />
                    </th>
                    <th className="py-3 px-2 font-medium w-16 whitespace-nowrap">
                      <SortButton
                        label={
                          filteredEntries.length === cycleEntries.length
                            ? `# (${cycleEntries.length})`
                            : `# (${filteredEntries.length}/${cycleEntries.length})`
                        }
                        active={entrySortKey === "sortOrder"}
                        direction={entrySortDir}
                        onClick={() => {
                          if (!reorderingEntries) toggleEntrySort("sortOrder");
                        }}
                      />
                    </th>
                    <th className="py-3 px-4 font-medium">
                      <SortButton
                        label="Date"
                        active={entrySortKey === "date"}
                        direction={entrySortDir}
                        onClick={() => {
                          if (!reorderingEntries) toggleEntrySort("date");
                        }}
                      />
                    </th>
                    <th className="py-3 px-4 font-medium">
                      <SortButton
                        label="Description"
                        active={entrySortKey === "name"}
                        direction={entrySortDir}
                        onClick={() => {
                          if (!reorderingEntries) toggleEntrySort("name");
                        }}
                      />
                    </th>
                    <th className="py-3 px-4 font-medium">
                      <SortButton
                        label="Type"
                        active={entrySortKey === "type"}
                        direction={entrySortDir}
                        onClick={() => {
                          if (!reorderingEntries) toggleEntrySort("type");
                        }}
                      />
                    </th>
                    <th className="py-3 px-4 font-medium">
                      <SortButton
                        label="Note"
                        active={entrySortKey === "note"}
                        direction={entrySortDir}
                        onClick={() => {
                          if (!reorderingEntries) toggleEntrySort("note");
                        }}
                      />
                    </th>
                    <th className="py-3 px-4 font-medium text-right">
                      <SortButton
                        label="Amount"
                        align="right"
                        active={entrySortKey === "value"}
                        direction={entrySortDir}
                        onClick={() => {
                          if (!reorderingEntries) toggleEntrySort("value");
                        }}
                      />
                    </th>
                    <th className="py-3 px-4 font-medium text-right no-print">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                  {displayedEntries.map((entry, idx) => {
                    const t = typeMap.get(entry.typeId);
                    const Icon = getTypeIcon(t?.icon || "Tag");
                    const isSelected = selectedEntrySet.has(entry.id);
                    const isHighlighted = highlightedEntryId === entry.id;
                    const savedRowNo =
                      entry.sortOrder && entry.sortOrder > 0 ? entry.sortOrder : idx + 1;
                    return (
                      <tr
                        key={entry.id}
                        data-ledger-entry-id={entry.id}
                        className={`transition-colors ${
                          isHighlighted
                            ? "bg-emerald-500/15 dark:bg-emerald-500/20 ring-2 ring-inset ring-emerald-500/70"
                            : isSelected
                              ? "bg-emerald-50/60 dark:bg-emerald-950/20"
                              : "hover:bg-slate-50 dark:hover:bg-slate-800/30"
                        }`}
                      >
                        <td className="py-2.5 pl-4 pr-2 no-print">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectEntry(entry.id)}
                            aria-label={`Select ${entry.name}`}
                            className="rounded border-slate-300 dark:border-slate-700 accent-emerald-500 cursor-pointer"
                          />
                        </td>
                        <td className="py-2.5 px-2 font-mono text-xs tabular-nums text-slate-400">
                          {reorderingEntries ? (
                            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                              {savedSlotNumbers[idx] ?? idx + 1}
                            </span>
                          ) : (
                            savedRowNo
                          )}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatDisplayDate(
                            entry.date,
                            preferences.dateFormat,
                          )}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span>{entry.name}</span>
                            {isDebtIncomeType(t) && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                Debt · Income
                              </span>
                            )}
                            {isDebtRepaymentType(t) && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                                Debt Repay
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-xs whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                            <Icon
                              className="w-3.5 h-3.5 shrink-0"
                              style={{ color: t?.color || "#64748b" }}
                            />
                            <span>{t?.name || "Other"}</span>
                            <span className="text-slate-400">
                              · {entry.entryKind.toLowerCase()}
                            </span>
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-500 dark:text-slate-400 max-w-xs truncate">
                          {entry.note || "—"}
                        </td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                            entry.entryKind === "INCOME"
                              ? "text-emerald-600 dark:text-emerald-400"
                              : entry.entryKind === "SAVINGS"
                                ? "text-sky-600 dark:text-sky-400"
                                : "text-slate-900 dark:text-slate-100"
                          }`}
                        >
                          {entry.entryKind === "INCOME" ? "+" : "-"}
                          {formatCurrency(entry.value, preferences)}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap no-print">
                          {reorderingEntries ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={idx === 0 || savingEntryOrder}
                                onClick={() => moveEntryDraft(idx, -1)}
                                aria-label={`Move ${entry.name} up`}
                                className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-35"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === displayedEntries.length - 1 || savingEntryOrder}
                                onClick={() => moveEntryDraft(idx, 1)}
                                aria-label={`Move ${entry.name} down`}
                                className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-35"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={deletingEntryId === entry.id || bulkDeletingEntries}
                                onClick={() => openEditEntry(entry)}
                                aria-label={`Edit ${entry.name}`}
                                className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer disabled:opacity-40"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={deletingEntryId === entry.id || bulkDeletingEntries}
                                onClick={() => handleConfirmDeleteEntry(entry)}
                                aria-label={`Delete ${entry.name}`}
                                className="p-1.5 rounded-md text-slate-500 hover:text-red-500 cursor-pointer disabled:opacity-40"
                              >
                                {deletingEntryId === entry.id ? (
                                  <span className="inline-block w-3.5 h-3.5 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
                                ) : (
                                  <Trash2 className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
              <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-900/40 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 no-print">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allVisibleEntriesSelected}
                    onChange={toggleSelectAllEntries}
                    className="rounded border-slate-300 dark:border-slate-700 accent-emerald-500 cursor-pointer"
                  />
                  <span>Select all ({displayedEntries.length})</span>
                </label>
                <span className="font-mono text-[11px]">
                  {displayedEntries.length} rows
                </span>
              </div>
              {displayedEntries.map((entry, idx) => {
                const t = typeMap.get(entry.typeId);
                const isSelected = selectedEntrySet.has(entry.id);
                const isHighlighted = highlightedEntryId === entry.id;
                const savedRowNo =
                  entry.sortOrder && entry.sortOrder > 0 ? entry.sortOrder : idx + 1;
                return (
                  <div
                    key={entry.id}
                    data-ledger-entry-id={entry.id}
                    className={`p-4 flex items-center justify-between gap-3 transition-colors ${
                      isHighlighted
                        ? "bg-emerald-500/15 dark:bg-emerald-500/20 ring-2 ring-inset ring-emerald-500/70"
                        : isSelected
                          ? "bg-emerald-50/50 dark:bg-emerald-950/20"
                          : ""
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectEntry(entry.id)}
                        aria-label={`Select ${entry.name}`}
                        className="mt-1 rounded border-slate-300 dark:border-slate-700 accent-emerald-500 cursor-pointer shrink-0 no-print"
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="font-medium text-sm text-slate-900 dark:text-slate-100 flex items-center gap-1.5 flex-wrap">
                          <span className={`font-mono text-xs tabular-nums ${reorderingEntries ? "font-semibold text-emerald-600 dark:text-emerald-400" : "text-slate-400"}`}>
                            #{reorderingEntries ? (savedSlotNumbers[idx] ?? idx + 1) : savedRowNo}
                          </span>
                          <span className="truncate">{entry.name}</span>
                          {isDebtIncomeType(t) && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-500/15 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                              Debt
                            </span>
                          )}
                          {isDebtRepaymentType(t) && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-500/15 text-[10px] font-semibold text-rose-700 dark:text-rose-300">
                              Debt Repay
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
                          <span>
                            {formatDisplayDate(
                              entry.date,
                              preferences.dateFormat,
                            )}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span style={{ color: t?.color }}>
                            {t?.name || "Other"}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <div
                        className={`font-mono text-sm font-semibold tabular-nums ${
                          entry.entryKind === "INCOME"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : entry.entryKind === "SAVINGS"
                              ? "text-sky-600 dark:text-sky-400"
                              : "text-slate-900 dark:text-slate-100"
                        }`}
                      >
                        {entry.entryKind === "INCOME" ? "+" : "-"}
                        {formatCurrency(entry.value, preferences)}
                      </div>
                      <div className="flex items-center justify-end gap-2 no-print">
                        {reorderingEntries ? (
                          <>
                            <button
                              type="button"
                              disabled={idx === 0 || savingEntryOrder}
                              onClick={() => moveEntryDraft(idx, -1)}
                              aria-label={`Move ${entry.name} up`}
                              className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer disabled:opacity-35"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === displayedEntries.length - 1 || savingEntryOrder}
                              onClick={() => moveEntryDraft(idx, 1)}
                              aria-label={`Move ${entry.name} down`}
                              className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer disabled:opacity-35"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={deletingEntryId === entry.id || bulkDeletingEntries}
                              onClick={() => openEditEntry(entry)}
                              className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer disabled:opacity-40"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={deletingEntryId === entry.id || bulkDeletingEntries}
                              onClick={() => handleConfirmDeleteEntry(entry)}
                              className="text-xs text-red-500 cursor-pointer disabled:opacity-40"
                            >
                              {deletingEntryId === entry.id ? "Deleting..." : "Delete"}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Entry Modal */}
      <AnimatePresence>
      {entryModalOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
        >
          <motion.div
            data-coach="entry-modal"
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.18, ease: FINPULSE_EASE }}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-base font-semibold">
              {editingEntry ? "Edit Ledger Entry" : "Add Ledger Entry"}
            </h3>
            <form onSubmit={handleSaveEntrySubmit} className="space-y-3.5 min-w-0">
              {/* Top 3 filter buttons: Income, Expense (default), Debt */}
              <div className="space-y-1 min-w-0">
                <label className="block text-xs font-medium text-slate-500">
                  Entry Mode
                </label>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  {(
                    [
                      { value: "INCOME", label: "Income" },
                      { value: "EXPENSE", label: "Expense" },
                      { value: "DEBT", label: "Debt" },
                    ] as const
                  ).map((opt) => {
                    const active = formMode === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleSelectFormMode(opt.value)}
                        className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? opt.value === "INCOME"
                              ? "bg-emerald-500 text-slate-950 shadow-xs"
                              : opt.value === "DEBT"
                                ? "bg-amber-500 text-slate-950 shadow-xs"
                                : "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                            : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div data-coach="entry-date-amount" className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">
                    Amount ({preferences.currencySymbol})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={formValue}
                    onChange={(e) => setFormValue(e.target.value)}
                    placeholder="0.00"
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div data-coach="entry-title-type" className="space-y-3.5 min-w-0">
                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">
                    Title / Item
                  </label>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder={
                      formMode === "DEBT"
                        ? "e.g., Friend Loan, Salary Advance, Emergency Borrow"
                        : formMode === "INCOME"
                          ? "e.g., Salary, Class Income, Bonus"
                          : "e.g., Grocery Run, Fuel, Savings Transfer"
                    }
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  />
                </div>

                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">
                    Type & Nature
                  </label>
                  {formMode === "DEBT" ? (
                    <div className="w-full px-3 py-2 rounded-lg border border-amber-300/70 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/25 text-xs flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-200">
                        <Coins className="w-3.5 h-3.5 shrink-0" />
                        <span>{debtIncomeType?.name || "Debt"} (INCOME)</span>
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300">
                        <Lock className="w-3 h-3 shrink-0" />
                        <span>Fixed type · Added to cycle income</span>
                      </span>
                    </div>
                  ) : (
                    <select
                      value={formTypeId}
                      onChange={(e) => setFormTypeId(Number(e.target.value))}
                      className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                    >
                      {relevantFormTypes.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.kind})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {formMode === "DEBT" && (!editingEntry || !linkedRepaymentTodo || !linkedRepaymentTodo.isPaid) && (
                <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/15 space-y-2.5 min-w-0">
                  {editingEntry && linkedRepaymentTodo && !linkedRepaymentTodo.isPaid ? (
                    <div className="space-y-0.5 text-xs">
                      <div className="font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5">
                          <CalendarClock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          <span>Linked Scheduled Repayment</span>
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                          Auto-syncs
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Updating this Debt record also updates &ldquo;{linkedRepaymentTodo.name}&rdquo; in To-Do.
                      </p>
                    </div>
                  ) : (
                    <label className="flex items-start gap-2 cursor-pointer text-xs">
                      <input
                        type="checkbox"
                        checked={scheduleRepayment}
                        onChange={(e) => setScheduleRepayment(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 dark:border-slate-700 accent-amber-500 cursor-pointer shrink-0"
                      />
                      <div className="space-y-0.5">
                        <div className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                          <CalendarClock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          <span>Schedule repayment date in To-Do</span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Debt funds increase this cycle&apos;s Income now, and a Debt Repayment reminder is scheduled in To-Do for your repay date.
                        </p>
                      </div>
                    </label>
                  )}

                  {((editingEntry && linkedRepaymentTodo && !linkedRepaymentTodo.isPaid) || scheduleRepayment) && (
                    <div className="space-y-2.5 pt-1">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-500">
                          Repay Date
                        </label>
                        <input
                          type="date"
                          required
                          min={formDate}
                          value={repayDate}
                          onChange={(e) => setRepayDate(e.target.value)}
                          className="w-full min-w-0 max-w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm"
                        />
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {repayCoveringCycle
                            ? `Will schedule inside cycle: ${repayCoveringCycle.title}`
                            : "No pay cycle covers that date yet — it will stay queued in To-Do and auto-link once that cycle is created."}
                        </p>
                      </div>

                      <label className="flex items-start gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={repayFrozen}
                          onChange={(e) => setRepayFrozen(e.target.checked)}
                          className="mt-0.5 rounded border-slate-300 dark:border-slate-700 accent-sky-500 cursor-pointer shrink-0"
                        />
                        <span>
                          <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-200">
                            <Snowflake className="w-3 h-3 text-sky-500 shrink-0" />
                            <span>Freeze repayment from Smart Budget Limit</span>
                          </span>
                        </span>
                      </label>
                    </div>
                  )}
                </div>
              )}

              {formMode === "DEBT" && editingEntry && linkedRepaymentTodo && linkedRepaymentTodo.isPaid && (
                <div className="p-2.5 rounded-lg border border-emerald-200/80 dark:border-emerald-800/50 bg-emerald-50/40 dark:bg-emerald-950/15 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span>
                      Linked Repayment:{" "}
                      <strong className="text-slate-800 dark:text-slate-100">
                        {linkedRepaymentTodo.name}
                      </strong>{" "}
                      ({formatDisplayDate(linkedRepaymentTodo.actualDate || linkedRepaymentTodo.plannedDate, preferences.dateFormat)})
                    </span>
                    <span className="px-1.5 py-0.5 rounded font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                      Paid
                    </span>
                  </div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    Already marked Paid in To-Do — its paid record will not be overwritten.
                  </p>
                </div>
              )}

              <div className="space-y-1 min-w-0">
                <label className="block text-xs font-medium text-slate-500">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  placeholder="Extra context or receipt reference"
                  className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                />
              </div>

              {entryModalError && (
                <div className="p-2.5 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                  {entryModalError}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setEntryModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-coach="entry-submit-btn"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {submitting && (
                    <span className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>
                    {submitting
                      ? "Saving..."
                      : editingEntry
                        ? "Update Entry"
                        : "Save Entry"}
                  </span>
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* Create / Edit Cycle Modal — unchanged */}
      <AnimatePresence>
      {cycleModalMode && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
        >
          <motion.div
            data-coach="cycle-modal"
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.18, ease: FINPULSE_EASE }}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-base font-semibold">
              {cycleModalMode === "edit"
                ? "Edit Pay Cycle"
                : "Create New Pay Cycle"}
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!cycleStart || cycleSubmitting || deletingCycle || cycleInFlightRef.current) return;
                if (cycleModalMode === "edit" && activeCycle) {
                  const ok = await confirm({
                    title: "Update Pay Cycle?",
                    description: `Save changes to "${cycleTitle.trim() || activeCycle.title}"?`,
                    confirmText: "Save Cycle",
                    tone: "warning",
                  });
                  if (!ok) return;
                }
                cycleInFlightRef.current = true;
                setCycleSubmitting(true);
                setCycleModalError(null);
                try {
                  const autoExpected = addOneMonthSameDay(cycleStart);
                  const resolvedExpectedEnd =
                    cycleExpectedEnd.trim() || autoExpected;
                  if (cycleModalMode === "edit" && activeCycle) {
                    await onUpdateCycle(activeCycle.id, {
                      title: cycleTitle.trim(),
                      startDate: cycleStart,
                      endDate:
                        cycleStatus === "CLOSED"
                          ? cycleEnd || resolvedExpectedEnd
                          : null,
                      expectedEnd: resolvedExpectedEnd,
                      status: cycleStatus,
                    });
                  } else {
                    await onCreateCycle({
                      title: cycleTitle.trim(),
                      startDate: cycleStart,
                      endDate:
                        cycleStatus === "CLOSED"
                          ? cycleEnd || resolvedExpectedEnd
                          : undefined,
                      expectedEnd: resolvedExpectedEnd,
                      status: cycleStatus,
                    });
                  }
                  setCycleModalMode(null);
                } catch (err: unknown) {
                  setCycleModalError(
                    err instanceof Error
                      ? err.message
                      : "Failed to save pay cycle",
                  );
                } finally {
                  cycleInFlightRef.current = false;
                  setCycleSubmitting(false);
                }
              }}
              className="space-y-3.5 min-w-0"
            >
              <div data-coach="cycle-name" className="space-y-1 min-w-0">
                <label className="block text-xs font-medium text-slate-500">
                  Cycle Name (Optional to customize)
                </label>
                <input
                  type="text"
                  required
                  value={cycleTitle}
                  onChange={(e) => setCycleTitle(e.target.value)}
                  placeholder="e.g., 2026-Nov-23 to Current"
                  className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                />
              </div>

              <div data-coach="cycle-status" className="space-y-1 min-w-0">
                <label className="block text-xs font-medium text-slate-500">
                  Status
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                  {(["RUNNING", "CLOSED"] as const).map((st) => {
                    const blockedByOtherRunning =
                      cycleModalMode === "edit" &&
                      st === "RUNNING" &&
                      hasOtherRunningCycle;
                    return (
                      <button
                        key={st}
                        type="button"
                        disabled={blockedByOtherRunning}
                        title={
                          blockedByOtherRunning
                            ? "Close the current running cycle before setting this cycle to Running."
                            : undefined
                        }
                        onClick={() => {
                          if (blockedByOtherRunning) return;
                          setCycleStatus(st);
                          if (st === "CLOSED") {
                            const endValue = cycleEnd || cycleExpectedEnd;
                            if (!cycleEnd && cycleExpectedEnd)
                              setCycleEnd(cycleExpectedEnd);
                            setCycleTitle(buildCycleTitle(cycleStart, endValue));
                          } else {
                            setCycleTitle(buildCycleTitle(cycleStart, ""));
                            if (!expectedEndManual && cycleStart) {
                              setCycleExpectedEnd(addOneMonthSameDay(cycleStart));
                            }
                          }
                        }}
                        className={`py-2 px-2.5 rounded-lg border text-xs font-medium text-center ${
                          blockedByOtherRunning
                            ? "opacity-45 cursor-not-allowed border-slate-200 dark:border-slate-800 text-slate-400"
                            : cycleStatus === st
                              ? "border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 cursor-pointer"
                              : "border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 cursor-pointer"
                        }`}
                      >
                        {st === "RUNNING"
                          ? "Running (Uses Current Date)"
                          : "Closed (Fixed End Date)"}
                      </button>
                    );
                  })}
                </div>
                {cycleModalMode === "edit" && hasOtherRunningCycle && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400">
                    Only one cycle can be Running at a time. Close the active running cycle first to reopen this one.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                <div data-coach="cycle-start-date" className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">
                    Start Date
                  </label>
                  <input
                    type="date"
                    required
                    value={cycleStart}
                    onChange={(e) => {
                      const v = e.target.value;
                      setCycleStart(v);
                      if (!expectedEndManual && v) {
                        setCycleExpectedEnd(addOneMonthSameDay(v));
                      }
                      setCycleTitle(
                        buildCycleTitle(
                          v,
                          cycleStatus === "CLOSED" ? cycleEnd : "",
                        ),
                      );
                    }}
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  />
                </div>

                {cycleStatus === "CLOSED" ? (
                  <div data-coach="cycle-end-date" className="space-y-1 min-w-0">
                    <label className="block text-xs font-medium text-slate-500">
                      End Date
                    </label>
                    <input
                      type="date"
                      required
                      value={cycleEnd}
                      onChange={(e) => {
                        const v = e.target.value;
                        setCycleEnd(v);
                        setCycleTitle(buildCycleTitle(cycleStart, v));
                      }}
                      className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                    />
                  </div>
                ) : (
                  <div data-coach="cycle-end-date" className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <label className="block text-xs font-medium text-slate-500">
                        Expected Target End (Optional)
                      </label>
                      {expectedEndManual && (
                        <button
                          type="button"
                          onClick={() => {
                            setExpectedEndManual(false);
                            setCycleExpectedEnd(addOneMonthSameDay(cycleStart));
                          }}
                          className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          Use next month
                        </button>
                      )}
                    </div>
                    <input
                      type="date"
                      value={cycleExpectedEnd}
                      onChange={(e) => {
                        const v = e.target.value;
                        setCycleExpectedEnd(v);
                        setExpectedEndManual(Boolean(v));
                        if (cycleStatus === "RUNNING") {
                          setCycleTitle(buildCycleTitle(cycleStart, ""));
                        }
                      }}
                      className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                    />
                  </div>
                )}
              </div>

              {cycleStatus === "RUNNING" && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Running cycles calculate elapsed days up to today. If no end
                  date is provided, Spent Days &amp; analytics target the same
                  date next month (
                  {formatDisplayDate(
                    cycleExpectedEnd || addOneMonthSameDay(cycleStart),
                    preferences.dateFormat,
                  )}
                  ).
                </p>
              )}

              {cycleModalError && (
                <div className="p-2.5 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                  {cycleModalError}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <div>
                  {cycleModalMode === "edit" && activeCycle && (
                    <button
                      type="button"
                      disabled={cycleSubmitting || deletingCycle}
                      onClick={() => handleConfirmDeleteCycle(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{deletingCycle ? "Deleting..." : "Delete Cycle"}</span>
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 ml-auto">
                  <button
                    type="button"
                    disabled={cycleSubmitting || deletingCycle}
                    onClick={() => setCycleModalMode(null)}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    data-coach="cycle-submit-btn"
                    disabled={cycleSubmitting || deletingCycle}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {cycleSubmitting && (
                      <span className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    )}
                    <span>
                      {cycleSubmitting
                        ? cycleModalMode === "edit"
                          ? "Saving..."
                          : "Creating..."
                        : cycleModalMode === "edit"
                          ? "Save Cycle"
                          : "Create Cycle"}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* Close Cycle & Rollover Modal — unchanged */}
      <AnimatePresence>
      {closeModalOpen && activeCycle && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
        >
          <motion.div
            data-coach="close-modal"
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.18, ease: FINPULSE_EASE }}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-base font-semibold">
              Close Cycle & Rollover
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Closing <strong>{activeCycle.title}</strong>
              {/\bcurrent$/i.test(activeCycle.title.trim()) && closeDate ? (
                <>
                  {" "}
                  (renames to{" "}
                  <strong>
                    {activeCycle.title
                      .trim()
                      .replace(/\bcurrent$/i, closeDate)}
                  </strong>
                  )
                </>
              ) : null}{" "}
              locks its final date. Remaining balance:{" "}
              <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                {formatCurrency(totals.remaining, preferences)}
              </span>
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (closeSubmitting || disableCloseConfirm || closeInFlightRef.current) return;
                if (!closeDate) {
                  setCloseModalError("Select a closing date.");
                  return;
                }
                if (minCloseDate && closeDate < minCloseDate) {
                  setCloseModalError(
                    latestCycleEntryDate && latestCycleEntryDate >= activeCycle.startDate
                      ? `Closing date cannot be earlier than the last record date (${formatDisplayDate(latestCycleEntryDate, preferences.dateFormat)}).`
                      : `Closing date cannot be earlier than the cycle start date (${formatDisplayDate(activeCycle.startDate, preferences.dateFormat)}).`,
                  );
                  return;
                }
                closeInFlightRef.current = true;
                setCloseSubmitting(true);
                setCloseModalError(null);
                try {
                  const effectiveAction =
                    totals.remaining <= 0
                      ? "NONE"
                      : closeBalanceAction === "CARRY_FORWARD" && !createNext
                        ? "NONE"
                        : closeBalanceAction;
                  await onCloseCycle(activeCycle.id, {
                    endDate: closeDate,
                    createNextCycle: createNext,
                    nextTitle,
                    rolloverBalance:
                      effectiveAction === "CARRY_FORWARD" && totals.remaining > 0
                        ? totals.remaining
                        : 0,
                    closingAction: effectiveAction,
                    savingAmount:
                      effectiveAction === "SAVING" && totals.remaining > 0
                        ? totals.remaining
                        : 0,
                    savingTypeId:
                      effectiveAction === "SAVING" && closeSavingTypeId > 0
                        ? closeSavingTypeId
                        : undefined,
                  });
                  setCloseModalOpen(false);
                } catch (err: unknown) {
                  setCloseModalError(
                    err instanceof Error
                      ? err.message
                      : "Failed to close cycle",
                  );
                } finally {
                  closeInFlightRef.current = false;
                  setCloseSubmitting(false);
                }
              }}
              className="space-y-3.5 min-w-0"
            >
              <div className="space-y-1 min-w-0">
                <label className="block text-xs font-medium text-slate-500">
                  Closing Date
                </label>
                <input
                  type="date"
                  required
                  min={minCloseDate || undefined}
                  value={closeDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCloseDate(val);
                    setCloseModalError(null);
                    if (val) setNextTitle(buildCycleTitle(val, ""));
                  }}
                  className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                />
                {minCloseDate && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Earliest allowed closing date:{" "}
                    <span className="font-mono font-medium">
                      {formatDisplayDate(minCloseDate, preferences.dateFormat)}
                    </span>{" "}
                    {latestCycleEntryDate && latestCycleEntryDate >= activeCycle.startDate
                      ? "(last record date)"
                      : "(cycle start date)"}
                  </p>
                )}
              </div>

              <div data-coach="close-cycle-actions" className="space-y-3 min-w-0">
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createNext}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setCreateNext(checked);
                    if (!checked && closeBalanceAction === "CARRY_FORWARD") {
                      setCloseBalanceAction("SAVING");
                    }
                  }}
                  className="rounded shrink-0"
                />
                <span>Start next RUNNING pay cycle immediately</span>
              </label>

              {createNext && (
                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">
                    Next Cycle Title
                  </label>
                  <input
                    type="text"
                    required
                    value={nextTitle}
                    onChange={(e) => setNextTitle(e.target.value)}
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  />
                </div>
              )}

              {totals.remaining > 0 && (
                <div className="space-y-2 pt-1 min-w-0">
                  <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Remaining Balance Action (
                    <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {formatCurrency(totals.remaining, preferences)}
                    </span>
                    )
                  </div>

                  <div className="space-y-2 min-w-0">
                    {/* Option 1: Carry Forward */}
                    <label
                      className={`flex items-start gap-2.5 p-2.5 rounded-lg border transition-colors ${
                        !createNext
                          ? "opacity-50 cursor-not-allowed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30"
                          : closeBalanceAction === "CARRY_FORWARD"
                            ? "border-emerald-500 bg-emerald-500/8 dark:bg-emerald-500/10 cursor-pointer"
                            : "border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900/50 cursor-pointer"
                      }`}
                    >
                      <input
                        type="radio"
                        name="close-balance-action"
                        value="CARRY_FORWARD"
                        disabled={!createNext}
                        checked={closeBalanceAction === "CARRY_FORWARD"}
                        onChange={() => setCloseBalanceAction("CARRY_FORWARD")}
                        className="mt-0.5 shrink-0 accent-emerald-500"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                          Carry forward to next cycle
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                          {createNext
                            ? `Saves ${formatCurrency(totals.remaining, preferences)} as Carry Forward in this cycle (reducing remaining to ${formatCurrency(0, preferences)}) and adds it as opening rollover income in the next cycle.`
                            : "Enable 'Start next RUNNING pay cycle' above to carry forward."}
                        </div>
                      </div>
                    </label>

                    {/* Option 2: Add Last Record as Saving */}
                    <label
                      className={`flex items-start gap-2.5 p-2.5 rounded-lg border transition-colors cursor-pointer ${
                        closeBalanceAction === "SAVING"
                          ? "border-sky-500 bg-sky-500/8 dark:bg-sky-500/10"
                          : "border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900/50"
                      }`}
                    >
                      <input
                        type="radio"
                        name="close-balance-action"
                        value="SAVING"
                        checked={closeBalanceAction === "SAVING"}
                        onChange={() => setCloseBalanceAction("SAVING")}
                        className="mt-0.5 shrink-0 accent-sky-500"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="space-y-0.5">
                          <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                            Add last record as Saving
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                            Records {formatCurrency(totals.remaining, preferences)} as a closing Savings entry on{" "}
                            <span className="font-mono">
                              {formatDisplayDate(closeDate, preferences.dateFormat)}
                            </span>{" "}
                            inside this cycle.
                          </div>
                        </div>

                        {closeBalanceAction === "SAVING" &&
                          savingsTypes.length > 0 && (
                            <div
                              className="pt-1 min-w-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <select
                                value={closeSavingTypeId || savingsTypes[0].id}
                                onChange={(e) =>
                                  setCloseSavingTypeId(Number(e.target.value))
                                }
                                aria-label="Savings category"
                                className="w-full min-w-0 max-w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                              >
                                {savingsTypes.map((st) => (
                                  <option key={st.id} value={st.id}>
                                    Category: {st.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                      </div>
                    </label>

                    {/* Option 3: Keep in closed cycle without rollover or saving */}
                    <label
                      className={`flex items-start gap-2.5 p-2.5 rounded-lg border transition-colors cursor-pointer ${
                        closeBalanceAction === "NONE"
                          ? "border-slate-400 dark:border-slate-600 bg-slate-50 dark:bg-slate-800/50"
                          : "border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900/50"
                      }`}
                    >
                      <input
                        type="radio"
                        name="close-balance-action"
                        value="NONE"
                        checked={closeBalanceAction === "NONE"}
                        onChange={() => setCloseBalanceAction("NONE")}
                        className="mt-0.5 shrink-0 accent-slate-500"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                          No rollover or saving
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                          Close the cycle as-is without moving the remaining balance.
                        </div>
                      </div>
                    </label>
                  </div>
                </div>
              )}
              </div>

              {closeModalError && (
                <div className="p-2.5 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                  {closeModalError}
                </div>
              )}

              {disableCloseConfirm && (
                <div className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 text-[11px] text-amber-800 dark:text-amber-200">
                  Preview mode: Confirm Close is temporarily disabled so you do not close your brand-new cycle. Click <strong>Cancel</strong> to continue.
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  data-coach="close-cancel-btn"
                  disabled={closeSubmitting}
                  onClick={() => setCloseModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-coach="close-confirm-btn"
                  disabled={closeSubmitting || disableCloseConfirm}
                  title={
                    disableCloseConfirm
                      ? "Disabled during first-time setup preview — click Cancel instead"
                      : undefined
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {closeSubmitting && (
                    <span className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>{closeSubmitting ? "Closing..." : "Confirm Close"}</span>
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
