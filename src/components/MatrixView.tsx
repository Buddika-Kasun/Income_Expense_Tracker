import { AnimatePresence, motion } from "motion/react";
import { CARD_HOVER, FINPULSE_EASE } from "../lib/motion";
import {
  Archive,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarPlus,
  Check,
  ExternalLink,
  PenLine,
  Plus,
  PlusCircle,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatCurrency, formatMatrixMonthLabel } from "../lib/formatters";
import { SortButton, SortValue, useTableSort } from "../lib/tableSort";
import {
  CustomTypeItem,
  ImportBatchItem,
  MatrixPayload,
  MatrixRowItem,
  UserPreferences,
} from "../shared/types";
import { CardInfoButton } from "./CardInfoButton";
import { useConfirm } from "./ConfirmDialog";

interface MatrixViewProps {
  matrix: MatrixPayload;
  types: CustomTypeItem[];
  preferences: UserPreferences;
  onToggleCheckoff: (
    itemId: number,
    monthKey: string,
    isPaid: boolean,
    actualAmount: number | null,
    isSkipped?: boolean,
  ) => Promise<void>;
  onAddMonth: (monthKey?: string) => Promise<void>;
  onRemoveMonth: (monthKey: string) => Promise<void>;
  onCreateItem: (payload: {
    name: string;
    plannedValue: number;
    typeId: number;
  }) => Promise<void>;
  onUpdateItem: (
    itemId: number,
    payload: {
      name?: string;
      plannedValue?: number;
      isActive?: boolean;
      typeId?: number;
    },
  ) => Promise<void>;
  onDeleteItem: (itemId: number) => Promise<void>;
  onBulkDeleteItems: (itemIds: number[]) => Promise<void>;
  onReorderItems?: (itemIds: number[]) => Promise<void>;
  onOpenImporter: () => void;
  onOpenItemDetail: (itemId: number) => void;
  latestImportBatch?: ImportBatchItem | null;
  onUndoImport?: (batchId: number) => Promise<void>;
  undoingImport?: boolean;
}

/** Parse "Dec -2026" → Date(2026, 11, 1) for chronological sort. */
function parseMatrixMonthKey(key: string): Date {
  const m = key.match(/^([A-Za-z]{3})\s*-\s*(\d{4})$/);
  if (!m) return new Date(0);
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const idx = months.indexOf(m[1]);
  return new Date(Number(m[2]), idx >= 0 ? idx : 0, 1);
}

export function MatrixView({
  matrix,
  types,
  preferences,
  onToggleCheckoff,
  onAddMonth,
  onRemoveMonth,
  onCreateItem,
  onUpdateItem,
  onDeleteItem,
  onBulkDeleteItems,
  onReorderItems,
  onOpenImporter,
  onOpenItemDetail,
  latestImportBatch,
  onUndoImport,
  undoingImport,
}: MatrixViewProps) {
  const [showArchived, setShowArchived] = useState(false);
  const [showAllMonths, setShowAllMonths] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPlanned, setNewPlanned] = useState("");
  const [newTypeId, setNewTypeId] = useState<number>(
    types.find((t) => t.kind === "SAVINGS" || t.kind === "EXPENSE")?.id ||
      types[0]?.id ||
      0,
  );

  const monthInputRef = useRef<HTMLInputElement>(null);

  const [cellEditor, setCellEditor] = useState<{
    item: MatrixRowItem;
    monthKey: string;
    isPaid: boolean;
    actualStr: string;
  } | null>(null);

  const typeMap = new Map(types.map((t) => [t.id, t]));

  // Chronologically sorted months
  const sortedMonths = useMemo(() => {
    return [...matrix.activeMonths].sort(
      (a, b) =>
        parseMatrixMonthKey(a).getTime() - parseMatrixMonthKey(b).getTime(),
    );
  }, [matrix.activeMonths]);

  // Latest 3 months (or all, when toggled)
  const visibleMonths = useMemo(() => {
    if (showAllMonths) return sortedMonths;
    return sortedMonths.slice(-3);
  }, [sortedMonths, showAllMonths]);

  const hiddenMonthCount = sortedMonths.length - visibleMonths.length;

  const visibleItems = useMemo(
    () => matrix.items.filter((i) => (showArchived ? true : i.isActive)),
    [matrix.items, showArchived],
  );

  const matrixAccessors = useMemo(() => {
    const map: Record<string, (row: MatrixRowItem) => SortValue> = {
      sortOrder: (r) => r.sortOrder ?? 0,
      name: (r) => r.name,
      plannedValue: (r) => r.plannedValue,
      rowTotalPaid: (r) => r.rowTotalPaid,
    };
    for (const m of visibleMonths) {
      map[`month:${m}`] = (r) => {
        const cell = r.checkoffs[m];
        if (!cell) return 0;
        if (cell.isSkipped) return -1;
        if (cell.isPaid) return cell.actualAmount ?? r.plannedValue;
        return cell.actualAmount ?? 0;
      };
    }
    return map;
  }, [visibleMonths]);

  const {
    sortedRows: sortedItems,
    sortKey: matrixSortKey,
    sortDir: matrixSortDir,
    toggleSort: toggleMatrixSort,
    resetSort: resetMatrixSort,
  } = useTableSort(visibleItems, matrixAccessors, "sortOrder", "asc");

  const [reorderingMatrix, setReorderingMatrix] = useState(false);
  const [draftItemIds, setDraftItemIds] = useState<number[] | null>(null);
  const [savingMatrixOrder, setSavingMatrixOrder] = useState(false);
  const [matrixOrderError, setMatrixOrderError] = useState<string | null>(null);
  const matrixReorderInFlightRef = useRef(false);

  const displayedItems = useMemo(() => {
    if (!reorderingMatrix || !draftItemIds) return sortedItems;
    const byId = new Map(sortedItems.map((i) => [i.id, i]));
    const ordered: MatrixRowItem[] = [];
    const seen = new Set<number>();
    for (const id of draftItemIds) {
      const found = byId.get(id);
      if (found) {
        ordered.push(found);
        seen.add(id);
      }
    }
    for (const item of sortedItems) {
      if (!seen.has(item.id)) ordered.push(item);
    }
    return ordered;
  }, [reorderingMatrix, draftItemIds, sortedItems]);

  const savedMatrixOrderIds = useMemo(
    () =>
      [...visibleItems]
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id)
        .map((i) => i.id),
    [visibleItems],
  );

  const matrixOrderChanged = useMemo(
    () =>
      displayedItems.length > 1 &&
      displayedItems.some((item, idx) => item.id !== savedMatrixOrderIds[idx]),
    [displayedItems, savedMatrixOrderIds],
  );

  const startMatrixReorder = () => {
    setMatrixOrderError(null);
    setDraftItemIds(displayedItems.map((i) => i.id));
    setReorderingMatrix(true);
  };

  const cancelMatrixReorder = () => {
    setReorderingMatrix(false);
    setDraftItemIds(null);
  };

  const moveMatrixDraft = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= displayedItems.length) return;
    const ids = displayedItems.map((i) => i.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(nextIdx, 0, moved);
    setDraftItemIds(ids);
  };

  const handleSaveMatrixOrder = async () => {
    if (
      !onReorderItems ||
      matrixReorderInFlightRef.current ||
      savingMatrixOrder ||
      displayedItems.length === 0
    ) {
      return;
    }
    matrixReorderInFlightRef.current = true;
    setSavingMatrixOrder(true);
    setMatrixOrderError(null);
    try {
      await onReorderItems(displayedItems.map((i) => i.id));
      setReorderingMatrix(false);
      setDraftItemIds(null);
      resetMatrixSort("sortOrder", "asc");
    } catch (err: unknown) {
      setMatrixOrderError(
        err instanceof Error ? err.message : "Failed to save matrix row order",
      );
    } finally {
      matrixReorderInFlightRef.current = false;
      setSavingMatrixOrder(false);
    }
  };

  const latestMonth = sortedMonths[sortedMonths.length - 1];
  const latestPaid = latestMonth ? matrix.monthlyTotals[latestMonth] || 0 : 0;
  const latestPlanned = latestMonth
    ? matrix.items.reduce((sum, item) => {
        if (!item.isActive) return sum;
        if (item.checkoffs[latestMonth]?.isSkipped) return sum;
        return sum + item.plannedValue;
      }, 0)
    : matrix.plannedMonthlyTotal;
  const remainingCurrentMonth = Math.max(0, latestPlanned - latestPaid);

  const confirm = useConfirm();
  const [selectedItemIds, setSelectedItemIds] = useState<number[]>([]);
  const [bulkDeletingItems, setBulkDeletingItems] = useState(false);
  const [busyCells, setBusyCells] = useState<Set<string>>(() => new Set());
  const [busyItemIds, setBusyItemIds] = useState<Set<number>>(() => new Set());
  const [creatingItem, setCreatingItem] = useState(false);
  const [addingMonth, setAddingMonth] = useState(false);
  const [removingMonthKey, setRemovingMonthKey] = useState<string | null>(null);
  const [savingCell, setSavingCell] = useState(false);
  const inFlightCellsRef = useRef<Set<string>>(new Set());
  const inFlightItemsRef = useRef<Set<number>>(new Set());
  const createInFlightRef = useRef(false);
  const monthInFlightRef = useRef(false);
  const cellEditorInFlightRef = useRef(false);

  const visibleItemIds = useMemo(
    () => visibleItems.map((i) => i.id),
    [visibleItems],
  );
  const selectedItemSet = useMemo(
    () => new Set(selectedItemIds),
    [selectedItemIds],
  );
  const allVisibleItemsSelected =
    visibleItemIds.length > 0 &&
    visibleItemIds.every((id) => selectedItemSet.has(id));

  useEffect(() => {
    const visibleSet = new Set(visibleItemIds);
    setSelectedItemIds((prev) => {
      const next = prev.filter((id) => visibleSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [visibleItemIds]);

  const toggleSelectItem = (id: number) => {
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleSelectAllItems = () => {
    if (allVisibleItemsSelected) {
      setSelectedItemIds([]);
    } else {
      setSelectedItemIds(visibleItemIds);
    }
  };

  const setCellBusy = (cellKey: string, busy: boolean) => {
    setBusyCells((prev) => {
      const next = new Set(prev);
      if (busy) next.add(cellKey);
      else next.delete(cellKey);
      return next;
    });
  };

  const setItemBusy = (itemId: number, busy: boolean) => {
    setBusyItemIds((prev) => {
      const next = new Set(prev);
      if (busy) next.add(itemId);
      else next.delete(itemId);
      return next;
    });
  };

  const handleConfirmToggleCheckoff = async (
    item: MatrixRowItem,
    monthKey: string,
    nextPaid: boolean,
    actualAmount: number | null,
    isSkipped = false,
  ) => {
    const cellKey = `${item.id}:${monthKey}`;
    if (inFlightCellsRef.current.has(cellKey)) return;
    const monthLabel = formatMatrixMonthLabel(monthKey, preferences.matrixDateFormat);
    const ok = await confirm({
      title: isSkipped
        ? "Remove Month Obligation?"
        : nextPaid
          ? "Mark Obligation Paid?"
          : "Mark Obligation Unpaid?",
      description: isSkipped
        ? `Remove "${item.name}" for ${monthLabel}?`
        : `${nextPaid ? "Mark" : "Revert"} "${item.name}" for ${monthLabel} as ${nextPaid ? "Paid" : "Unpaid"}?`,
      confirmText: isSkipped ? "Remove" : nextPaid ? "Mark Paid" : "Mark Unpaid",
      tone: isSkipped ? "danger" : "warning",
    });
    if (!ok) return;
    inFlightCellsRef.current.add(cellKey);
    setCellBusy(cellKey, true);
    try {
      await onToggleCheckoff(item.id, monthKey, nextPaid, actualAmount, isSkipped);
    } finally {
      inFlightCellsRef.current.delete(cellKey);
      setCellBusy(cellKey, false);
    }
  };

  const handleConfirmRestoreCell = async (item: MatrixRowItem, monthKey: string) => {
    const cellKey = `${item.id}:${monthKey}`;
    if (inFlightCellsRef.current.has(cellKey)) return;
    const monthLabel = formatMatrixMonthLabel(monthKey, preferences.matrixDateFormat);
    const ok = await confirm({
      title: "Restore Obligation for Month?",
      description: `Re-add "${item.name}" back into ${monthLabel}?`,
      confirmText: "Restore",
      tone: "warning",
    });
    if (!ok) return;
    inFlightCellsRef.current.add(cellKey);
    setCellBusy(cellKey, true);
    try {
      await onToggleCheckoff(item.id, monthKey, false, null, false);
    } finally {
      inFlightCellsRef.current.delete(cellKey);
      setCellBusy(cellKey, false);
    }
  };

  const handleConfirmToggleArchive = async (item: MatrixRowItem) => {
    if (inFlightItemsRef.current.has(item.id)) return;
    const archiving = item.isActive;
    const ok = await confirm({
      title: archiving ? "Archive Obligation?" : "Restore Obligation?",
      description: archiving
        ? `Archive "${item.name}"? It will be hidden unless Show Archived is enabled.`
        : `Restore "${item.name}" back to active obligations?`,
      confirmText: archiving ? "Archive" : "Restore",
      tone: "warning",
    });
    if (!ok) return;
    inFlightItemsRef.current.add(item.id);
    setItemBusy(item.id, true);
    try {
      await onUpdateItem(item.id, { isActive: !item.isActive });
    } finally {
      inFlightItemsRef.current.delete(item.id);
      setItemBusy(item.id, false);
    }
  };

  const handleConfirmDeleteItem = async (item: MatrixRowItem) => {
    if (inFlightItemsRef.current.has(item.id)) return;
    const ok = await confirm({
      title: "Delete Recurring Obligation?",
      description: `Are you sure you want to permanently delete "${item.name}" and its monthly payment checkoffs? This action cannot be undone.`,
      confirmText: "Delete Obligation",
    });
    if (!ok) return;
    inFlightItemsRef.current.add(item.id);
    setItemBusy(item.id, true);
    try {
      await onDeleteItem(item.id);
    } finally {
      inFlightItemsRef.current.delete(item.id);
      setItemBusy(item.id, false);
    }
  };

  const handleConfirmBulkDeleteItems = async () => {
    if (selectedItemIds.length === 0 || bulkDeletingItems) return;
    const count = selectedItemIds.length;
    const ok = await confirm({
      title: `Delete ${count} Selected Obligation${count === 1 ? "" : "s"}?`,
      description: `This will permanently delete ${count} selected recurring obligation${count === 1 ? "" : "s"} and all associated payment checkoffs. This action cannot be undone.`,
      confirmText: `Delete ${count}`,
    });
    if (!ok) return;
    setBulkDeletingItems(true);
    try {
      await onBulkDeleteItems(selectedItemIds);
      setSelectedItemIds([]);
    } finally {
      setBulkDeletingItems(false);
    }
  };

  const handleConfirmRemoveMonth = async (monthKey: string) => {
    if (monthInFlightRef.current || removingMonthKey !== null) return;
    const label = formatMatrixMonthLabel(monthKey, preferences.matrixDateFormat);
    const ok = await confirm({
      title: "Remove Month Column?",
      description: `Remove ${label} from the matrix? All payment checkoffs recorded for ${label} will be permanently removed.`,
      confirmText: "Remove Month",
    });
    if (!ok) return;
    monthInFlightRef.current = true;
    setRemovingMonthKey(monthKey);
    try {
      await onRemoveMonth(monthKey);
    } finally {
      monthInFlightRef.current = false;
      setRemovingMonthKey(null);
    }
  };

  const openMonthPicker = () => {
    const el = monthInputRef.current;
    if (!el) return;
    if ("showPicker" in el && typeof el.showPicker === "function") {
      try {
        el.showPicker();
      } catch {
        el.click();
      }
    } else {
      el.click();
    }
  };

  const handleMonthPicked = async (value: string) => {
    if (!value || monthInFlightRef.current || addingMonth) return;
    const [year, month] = value.split("-");
    const label = new Date(Number(year), Number(month) - 1, 1).toLocaleString(
      "en-US",
      { month: "short" },
    );
    monthInFlightRef.current = true;
    setAddingMonth(true);
    try {
      await onAddMonth(`${label} -${year}`);
    } finally {
      monthInFlightRef.current = false;
      setAddingMonth(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="font-display text-lg font-semibold">
            Recurring To-Do Obligations Matrix
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tap a cell to toggle paid. Use ✎ to record partial amounts. Click an
            item name to open its full history.
          </p>
        </div>

        <div
          data-tour="matrix-toolbar"
          className="flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap"
          >
            {showArchived ? "Hide Archived" : "Show Archived"}
          </button>
          {latestImportBatch && onUndoImport && (
            <button
              type="button"
              disabled={undoingImport}
              onClick={async () => {
                const ok = await confirm({
                  title: "Undo Matrix Import?",
                  description: `Revert "${latestImportBatch.fileName}" (${latestImportBatch.summary})?`,
                  confirmText: "Undo Import",
                  tone: "warning",
                });
                if (ok) await onUndoImport(latestImportBatch.id);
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
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-medium cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Matrix</span>
          </button>

          <button
            type="button"
            disabled={addingMonth}
            onClick={openMonthPicker}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-medium cursor-pointer whitespace-nowrap hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <CalendarPlus className="w-3.5 h-3.5 shrink-0" />
            <span>{addingMonth ? "Adding..." : "Add Month"}</span>
          </button>
          <input
            ref={monthInputRef}
            type="month"
            className="sr-only"
            onChange={(e) => {
              handleMonthPicked(e.target.value);
              e.target.value = "";
            }}
          />

          {onReorderItems && displayedItems.length > 1 && (
            <>
              {matrixOrderChanged && (
                <button
                  type="button"
                  disabled={savingMatrixOrder}
                  onClick={() => void handleSaveMatrixOrder()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-500/25 cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingMatrixOrder ? "Saving Order..." : "Save Row Order"}</span>
                </button>
              )}
              <button
                type="button"
                disabled={savingMatrixOrder}
                onClick={() =>
                  reorderingMatrix ? cancelMatrixReorder() : startMatrixReorder()
                }
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                  reorderingMatrix
                    ? "border-amber-400/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200"
                    : "border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>{reorderingMatrix ? "Cancel Reorder" : "Reorder"}</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Item</span>
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div
        data-tour="matrix-summary"
        className="grid grid-cols-1 sm:grid-cols-3 gap-3"
      >
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, delay: 0, ease: FINPULSE_EASE }}
          whileHover={CARD_HOVER}
          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Planned Monthly Total
            </div>
            <CardInfoButton infoKey="matrix_planned_total" iconClassName="w-3 h-3" />
          </div>
          <div className="font-mono text-xl font-bold tabular-nums mt-1">
            {formatCurrency(matrix.plannedMonthlyTotal, preferences)}
          </div>
        </motion.div>
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, delay: 0.05, ease: FINPULSE_EASE }}
          whileHover={CARD_HOVER}
          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Paid (
              {latestMonth
                ? formatMatrixMonthLabel(
                    latestMonth,
                    preferences.matrixDateFormat,
                  )
                : "Current"}
              )
            </div>
            <CardInfoButton infoKey="matrix_latest_paid" iconClassName="w-3 h-3" />
          </div>
          <div className="font-mono text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {formatCurrency(latestPaid, preferences)}
          </div>
        </motion.div>
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, delay: 0.1, ease: FINPULSE_EASE }}
          whileHover={CARD_HOVER}
          className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Unpaid Pending (
              {latestMonth
                ? formatMatrixMonthLabel(
                    latestMonth,
                    preferences.matrixDateFormat,
                  )
                : "Current"}
              )
            </div>
            <CardInfoButton infoKey="matrix_latest_pending" iconClassName="w-3 h-3" />
          </div>
          <div className="font-mono text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
            {formatCurrency(remainingCurrentMonth, preferences)}
          </div>
        </motion.div>
      </div>

      {/* Interactive Matrix Section (Month Toggle + Desktop/Mobile Grids) */}
      <div data-tour="matrix-grid" className="space-y-4">
        {matrixOrderError && (
          <div className="p-3 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
            <span>{matrixOrderError}</span>
            <button
              type="button"
              onClick={() => setMatrixOrderError(null)}
              aria-label="Dismiss error"
              className="p-0.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        {/* Month visibility toggle */}
        {sortedMonths.length > 3 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setShowAllMonths((v) => !v)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] font-medium text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap"
            >
              {showAllMonths
                ? "Show Latest 3"
                : `Show All (${sortedMonths.length})`}
            </button>
            <span className="text-slate-500 dark:text-slate-400">
              {showAllMonths
                ? `Viewing all ${sortedMonths.length} months`
                : hiddenMonthCount > 0
                  ? `Showing latest 3 of ${sortedMonths.length} · ${hiddenMonthCount} hidden`
                  : null}
            </span>
          </div>
        )}

        {selectedItemIds.length > 0 && (
          <div className="px-4 py-2.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 flex flex-wrap items-center justify-between gap-2 no-print">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              <strong className="font-mono tabular-nums">
                {selectedItemIds.length}
              </strong>{" "}
              {selectedItemIds.length === 1 ? "obligation" : "obligations"} selected
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedItemIds([])}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={bulkDeletingItems}
                onClick={handleConfirmBulkDeleteItems}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {bulkDeletingItems
                    ? "Deleting..."
                    : `Delete Selected (${selectedItemIds.length})`}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Desktop Matrix Table */}
        <div className="hidden md:block rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <th className="py-3 pl-4 pr-2 w-9 no-print">
                <input
                  type="checkbox"
                  checked={allVisibleItemsSelected}
                  onChange={toggleSelectAllItems}
                  aria-label="Select all obligations"
                  className="rounded border-slate-300 dark:border-slate-700 accent-emerald-500 cursor-pointer"
                />
              </th>
              <th className="py-3 px-2 font-medium w-16 whitespace-nowrap">
                <SortButton
                  label={`# (${displayedItems.length})`}
                  active={matrixSortKey === "sortOrder"}
                  direction={matrixSortDir}
                  onClick={() => {
                    if (!reorderingMatrix) toggleMatrixSort("sortOrder");
                  }}
                />
              </th>
              <th className="py-3 px-4 font-medium">
                <SortButton
                  label="Fixed Obligation"
                  active={matrixSortKey === "name"}
                  direction={matrixSortDir}
                  onClick={() => {
                    if (!reorderingMatrix) toggleMatrixSort("name");
                  }}
                />
              </th>
              <th className="py-3 px-4 font-medium text-right">
                <SortButton
                  label="Planned Value"
                  align="right"
                  active={matrixSortKey === "plannedValue"}
                  direction={matrixSortDir}
                  onClick={() => {
                    if (!reorderingMatrix) toggleMatrixSort("plannedValue");
                  }}
                />
              </th>
              {visibleMonths.map((m) => (
                <th
                  key={m}
                  className="py-3 px-4 font-medium text-center whitespace-nowrap"
                >
                  <div className="inline-flex items-center gap-1">
                    <SortButton
                      label={formatMatrixMonthLabel(
                        m,
                        preferences.matrixDateFormat,
                      )}
                      align="center"
                      active={matrixSortKey === `month:${m}`}
                      direction={matrixSortDir}
                      onClick={() => {
                        if (!reorderingMatrix) toggleMatrixSort(`month:${m}`);
                      }}
                    />
                    <button
                      type="button"
                      disabled={removingMonthKey !== null}
                      title="Remove month"
                      aria-label={`Remove month ${m}`}
                      onClick={() => handleConfirmRemoveMonth(m)}
                      className="p-0.5 rounded text-slate-400 hover:text-red-500 cursor-pointer disabled:opacity-40"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </th>
              ))}
              <th className="py-3 px-4 font-medium text-right">
                <SortButton
                  label="Total Paid"
                  align="right"
                  active={matrixSortKey === "rowTotalPaid"}
                  direction={matrixSortDir}
                  onClick={() => {
                    if (!reorderingMatrix) toggleMatrixSort("rowTotalPaid");
                  }}
                />
              </th>
              <th className="py-3 px-4 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
            {displayedItems.map((item, idx) => {
              const t = typeMap.get(item.typeId);
              const isSelected = selectedItemSet.has(item.id);
              const savedRowNo =
                item.sortOrder && item.sortOrder > 0 ? item.sortOrder : idx + 1;
              return (
                <tr
                  key={item.id}
                  className={`${
                    isSelected
                      ? "bg-emerald-50/60 dark:bg-emerald-950/20"
                      : "hover:bg-slate-50 dark:hover:bg-slate-800/30"
                  } ${!item.isActive ? "opacity-50" : ""}`}
                >
                  <td className="py-3 pl-4 pr-2 no-print">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectItem(item.id)}
                      aria-label={`Select ${item.name}`}
                      className="rounded border-slate-300 dark:border-slate-700 accent-emerald-500 cursor-pointer"
                    />
                  </td>
                  <td className="py-3 px-2 font-mono text-xs tabular-nums text-slate-400">
                    {reorderingMatrix ? (
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        {idx + 1}
                      </span>
                    ) : (
                      savedRowNo
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => onOpenItemDetail(item.id)}
                      className="flex items-center gap-2 text-left cursor-pointer group"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: t?.color || "#64748b" }}
                      />
                      <div>
                        <div className="font-medium text-slate-900 dark:text-slate-100 group-hover:text-emerald-600 dark:group-hover:text-emerald-400 inline-flex items-center gap-1">
                          {item.name}
                          <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {t?.name || "Fixed"}{" "}
                          {!item.isActive ? "· Archived" : ""}
                        </div>
                      </div>
                    </button>
                  </td>

                  <td className="py-3 px-4 text-right font-mono tabular-nums font-medium whitespace-nowrap">
                    {formatCurrency(item.plannedValue, preferences)}
                  </td>

                  {visibleMonths.map((m) => {
                    const cell = item.checkoffs[m];
                    const isSkipped = Boolean(cell?.isSkipped);
                    const isPaid = !isSkipped && (cell?.isPaid || false);
                    const cellBusy = busyCells.has(`${item.id}:${m}`);
                    const hasPartial =
                      !isSkipped &&
                      cell?.actualAmount !== null &&
                      cell?.actualAmount !== undefined &&
                      cell.actualAmount !== item.plannedValue;

                    if (isSkipped) {
                      return (
                        <td key={m} className="py-2.5 px-3 text-center">
                          <motion.button
                            whileTap={{ scale: 0.9 }}
                            type="button"
                            disabled={cellBusy}
                            title={`Re-add ${item.name} for ${formatMatrixMonthLabel(m, preferences.matrixDateFormat)}`}
                            aria-label={`Restore ${item.name} for ${m}`}
                            onClick={() => handleConfirmRestoreCell(item, m)}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-dashed border-slate-300 dark:border-slate-700 text-slate-400 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {cellBusy ? (
                              <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                            ) : (
                              <PlusCircle className="w-4 h-4" />
                            )}
                          </motion.button>
                        </td>
                      );
                    }

                    return (
                      <td key={m} className="py-2.5 px-3 text-center">
                        <div className="inline-flex items-center gap-1">
                          <motion.button
                            whileTap={{ scale: 0.92 }}
                            type="button"
                            disabled={cellBusy}
                            onClick={() =>
                              handleConfirmToggleCheckoff(
                                item,
                                m,
                                !isPaid,
                                cell?.actualAmount ?? null,
                                false,
                              )
                            }
                            className={`inline-flex items-center justify-center gap-1 min-w-[74px] px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                              isPaid
                                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : hasPartial
                                  ? "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                  : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:border-slate-400"
                            }`}
                          >
                            {cellBusy ? (
                              <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                            ) : (
                              isPaid && <Check className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {cellBusy
                                ? "Updating..."
                                : hasPartial && cell?.actualAmount !== null
                                  ? formatCurrency(cell.actualAmount, preferences)
                                  : isPaid
                                    ? "Paid"
                                    : "Unpaid"}
                            </span>
                          </motion.button>
                          <button
                            type="button"
                            disabled={cellBusy}
                            title="Adjust amount or remove for this month"
                            aria-label={`Adjust ${item.name} for ${m}`}
                            onClick={() =>
                              setCellEditor({
                                item,
                                monthKey: m,
                                isPaid,
                                actualStr:
                                  cell?.actualAmount !== null &&
                                  cell?.actualAmount !== undefined
                                    ? String(cell.actualAmount)
                                    : String(item.plannedValue),
                              })
                            }
                            className="p-1.5 rounded-md text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer disabled:opacity-40"
                          >
                            <PenLine className="w-3 h-3" />
                          </button>
                        </div>
                      </td>
                    );
                  })}

                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                    {formatCurrency(item.rowTotalPaid, preferences)}
                  </td>

                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    {reorderingMatrix ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0 || savingMatrixOrder}
                          onClick={() => moveMatrixDraft(idx, -1)}
                          aria-label={`Move ${item.name} up`}
                          className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-35"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === displayedItems.length - 1 || savingMatrixOrder}
                          onClick={() => moveMatrixDraft(idx, 1)}
                          aria-label={`Move ${item.name} down`}
                          className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-35"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busyItemIds.has(item.id)}
                          onClick={() => handleConfirmToggleArchive(item)}
                          title={item.isActive ? "Archive item" : "Restore item"}
                          aria-label={
                            item.isActive
                              ? `Archive ${item.name}`
                              : `Restore ${item.name}`
                          }
                          className="p-1.5 rounded-md text-slate-500 hover:text-amber-500 cursor-pointer disabled:opacity-40"
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={busyItemIds.has(item.id)}
                          onClick={() => handleConfirmDeleteItem(item)}
                          title="Delete item"
                          aria-label={`Delete ${item.name}`}
                          className="p-1.5 rounded-md text-slate-500 hover:text-red-500 cursor-pointer disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-semibold">
              <td className="no-print" />
              <td />
              <td className="py-3 px-4">Monthly Totals</td>
              <td className="py-3 px-4 text-right font-mono tabular-nums">
                {formatCurrency(matrix.plannedMonthlyTotal, preferences)}
              </td>
              {visibleMonths.map((m) => (
                <td
                  key={m}
                  className="py-3 px-3 text-center font-mono tabular-nums"
                >
                  {formatCurrency(matrix.monthlyTotals[m] || 0, preferences)}
                </td>
              ))}
              <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatCurrency(matrix.grandTotalPaid, preferences)}
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Mobile Card-Based Matrix */}
      <div className="md:hidden space-y-3">
        {displayedItems.length > 0 && (
          <div className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 no-print">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={allVisibleItemsSelected}
                onChange={toggleSelectAllItems}
                className="rounded border-slate-300 dark:border-slate-700 accent-emerald-500 cursor-pointer"
              />
              <span>Select all ({displayedItems.length})</span>
            </label>
            <span className="font-mono text-[11px]">{displayedItems.length} rows</span>
          </div>
        )}
        {displayedItems.map((item, idx) => {
          const t = typeMap.get(item.typeId);
          const isSelected = selectedItemSet.has(item.id);
          const savedRowNo =
            item.sortOrder && item.sortOrder > 0 ? item.sortOrder : idx + 1;
          return (
            <div
              key={item.id}
              className={`p-4 rounded-xl border bg-white dark:bg-[#111827] space-y-3 ${
                isSelected
                  ? "border-emerald-400 dark:border-emerald-700 bg-emerald-50/30 dark:bg-emerald-950/15"
                  : "border-slate-200 dark:border-slate-800"
              } ${!item.isActive ? "opacity-60" : ""}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelectItem(item.id)}
                    aria-label={`Select ${item.name}`}
                    className="mt-1 rounded border-slate-300 dark:border-slate-700 accent-emerald-500 cursor-pointer shrink-0 no-print"
                  />
                  <button
                    type="button"
                    onClick={() => onOpenItemDetail(item.id)}
                    className="min-w-0 text-left cursor-pointer group"
                  >
                    <div className="flex items-center gap-2">
                      <span className={`font-mono text-[11px] tabular-nums shrink-0 ${reorderingMatrix ? "font-semibold text-emerald-600 dark:text-emerald-400" : "text-slate-400"}`}>
                        #{reorderingMatrix ? idx + 1 : savedRowNo}
                      </span>
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: t?.color || "#64748b" }}
                      />
                      <div className="font-medium text-sm truncate group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
                        {item.name}
                      </div>
                      <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {t?.name || "Fixed"} · Planned{" "}
                      {formatCurrency(item.plannedValue, preferences)}
                      {!item.isActive ? " · Archived" : ""}
                    </div>
                  </button>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {reorderingMatrix ? (
                    <>
                      <button
                        type="button"
                        disabled={idx === 0 || savingMatrixOrder}
                        onClick={() => moveMatrixDraft(idx, -1)}
                        aria-label={`Move ${item.name} up`}
                        className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer disabled:opacity-35"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === displayedItems.length - 1 || savingMatrixOrder}
                        onClick={() => moveMatrixDraft(idx, 1)}
                        aria-label={`Move ${item.name} down`}
                        className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer disabled:opacity-35"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={busyItemIds.has(item.id)}
                        title="Edit amount for latest month"
                        aria-label={`Edit amount for ${item.name}`}
                        onClick={() => {
                          const monthKey =
                            sortedMonths[sortedMonths.length - 1] ?? "";
                          if (!monthKey) return;
                          const cell = item.checkoffs[monthKey];
                          setCellEditor({
                            item,
                            monthKey,
                            isPaid: cell?.isPaid || false,
                            actualStr:
                              cell?.actualAmount !== null &&
                              cell?.actualAmount !== undefined
                                ? String(cell.actualAmount)
                                : String(item.plannedValue),
                          });
                        }}
                        className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer disabled:opacity-40"
                      >
                        <PenLine className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busyItemIds.has(item.id)}
                        title={item.isActive ? "Archive item" : "Restore item"}
                        aria-label={
                          item.isActive
                            ? `Archive ${item.name}`
                            : `Restore ${item.name}`
                        }
                        onClick={() => handleConfirmToggleArchive(item)}
                        className="p-1.5 rounded-md text-slate-500 hover:text-amber-500 cursor-pointer disabled:opacity-40"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busyItemIds.has(item.id)}
                        title="Delete item"
                        aria-label={`Delete ${item.name}`}
                        onClick={() => handleConfirmDeleteItem(item)}
                        className="p-1.5 rounded-md text-slate-500 hover:text-red-500 cursor-pointer disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {visibleMonths.map((m) => {
                  const cell = item.checkoffs[m];
                  const isSkipped = Boolean(cell?.isSkipped);
                  const isPaid = !isSkipped && (cell?.isPaid || false);
                  const cellBusy = busyCells.has(`${item.id}:${m}`);
                  const hasPartial =
                    !isSkipped &&
                    cell?.actualAmount !== null &&
                    cell?.actualAmount !== undefined &&
                    cell.actualAmount !== item.plannedValue;

                  if (isSkipped) {
                    return (
                      <div
                        key={m}
                        className="p-2.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/40 text-left text-xs flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-500 dark:text-slate-400 truncate">
                            {formatMatrixMonthLabel(
                              m,
                              preferences.matrixDateFormat,
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-400">
                            Removed
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={cellBusy}
                          title={`Re-add ${item.name} for ${m}`}
                          aria-label={`Restore ${item.name} for ${m}`}
                          onClick={() => handleConfirmRestoreCell(item, m)}
                          className="inline-flex items-center justify-center w-8 h-8 rounded-full border border-dashed border-slate-300 dark:border-slate-600 text-slate-500 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer shrink-0 disabled:opacity-50"
                        >
                          {cellBusy ? (
                            <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                          ) : (
                            <PlusCircle className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={m}
                      className={`p-2.5 rounded-lg border text-left text-xs transition-colors ${
                        isPaid
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : hasPartial
                            ? "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                            : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      <button
                        type="button"
                        disabled={cellBusy}
                        onClick={() =>
                          handleConfirmToggleCheckoff(
                            item,
                            m,
                            !isPaid,
                            cell?.actualAmount ?? null,
                            false,
                          )
                        }
                        className="w-full text-left cursor-pointer disabled:opacity-50"
                      >
                        <div className="font-medium">
                          {formatMatrixMonthLabel(
                            m,
                            preferences.matrixDateFormat,
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px]">
                          {cellBusy
                            ? "Updating..."
                            : hasPartial && cell?.actualAmount !== null
                              ? formatCurrency(cell.actualAmount, preferences)
                              : isPaid
                                ? "Paid"
                                : "Unpaid"}
                        </div>
                      </button>
                      <div className="flex justify-end mt-1 gap-0.5">
                        <button
                          type="button"
                          disabled={cellBusy}
                          title="Adjust or remove this month"
                          aria-label={`Adjust ${item.name} for ${m}`}
                          onClick={() => {
                            setCellEditor({
                              item,
                              monthKey: m,
                              isPaid,
                              actualStr:
                                cell?.actualAmount !== null &&
                                cell?.actualAmount !== undefined
                                  ? String(cell.actualAmount)
                                  : String(item.plannedValue),
                            });
                          }}
                          className="p-0.5 rounded-md text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer disabled:opacity-40"
                        >
                          <PenLine className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={removingMonthKey !== null}
                          title="Remove month"
                          aria-label={`Remove month ${m}`}
                          onClick={() => handleConfirmRemoveMonth(m)}
                          className="p-0.5 rounded-md text-slate-400 hover:text-red-500 cursor-pointer disabled:opacity-40"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      </div>

      {/* Add Matrix Item Modal */}
      <AnimatePresence>
      {addOpen && (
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
            <h3 className="font-display text-base font-semibold">
              Add Fixed Recurring Obligation
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (creatingItem || createInFlightRef.current) return;
                const val = Number(newPlanned);
                if (!newName.trim() || !Number.isFinite(val) || val <= 0)
                  return;
                createInFlightRef.current = true;
                setCreatingItem(true);
                try {
                  await onCreateItem({
                    name: newName.trim(),
                    plannedValue: val,
                    typeId: newTypeId,
                  });
                  setNewName("");
                  setNewPlanned("");
                  setAddOpen(false);
                } finally {
                  createInFlightRef.current = false;
                  setCreatingItem(false);
                }
              }}
              className="space-y-3.5 min-w-0"
            >
              <div className="space-y-1 min-w-0">
                <label className="block text-xs font-medium text-slate-500">
                  Item Name
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Home Bills, Fiber Internet, Savings"
                  className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                />
              </div>
              <div className="space-y-1 min-w-0">
                <label className="block text-xs font-medium text-slate-500">
                  Planned Monthly Value ({preferences.currencySymbol})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={newPlanned}
                  onChange={(e) => setNewPlanned(e.target.value)}
                  className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1 min-w-0">
                <label className="block text-xs font-medium text-slate-500">
                  Category Type
                </label>
                <select
                  value={newTypeId}
                  onChange={(e) => setNewTypeId(Number(e.target.value))}
                  className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                >
                  {types
                    .filter((t) => t.kind !== "INCOME")
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.kind})
                      </option>
                    ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={creatingItem}
                  onClick={() => setAddOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingItem}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {creatingItem && (
                    <span className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>{creatingItem ? "Adding..." : "Add Obligation"}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>

      {/* Partial / Adjusted Actual Payment Modal */}
      <AnimatePresence>
      {cellEditor && (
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
            className="w-full max-w-sm max-h-[90vh] overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-base font-semibold">
              {cellEditor.item.name} ·{" "}
              {formatMatrixMonthLabel(
                cellEditor.monthKey,
                preferences.matrixDateFormat,
              )}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Planned baseline:{" "}
              {formatCurrency(cellEditor.item.plannedValue, preferences)}. Enter
              the actual amount paid without changing the monthly baseline.
            </p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (savingCell || cellEditorInFlightRef.current || !cellEditor) return;
                const monthLabel = formatMatrixMonthLabel(
                  cellEditor.monthKey,
                  preferences.matrixDateFormat,
                );
                const ok = await confirm({
                  title: "Save Obligation Adjustment?",
                  description: `Update "${cellEditor.item.name}" for ${monthLabel}?`,
                  confirmText: "Save Changes",
                  tone: "warning",
                });
                if (!ok) return;
                cellEditorInFlightRef.current = true;
                setSavingCell(true);
                try {
                  const parsed = Number(cellEditor.actualStr);
                  await onToggleCheckoff(
                    cellEditor.item.id,
                    cellEditor.monthKey,
                    cellEditor.isPaid,
                    Number.isFinite(parsed) ? parsed : null,
                    false,
                  );
                  setCellEditor(null);
                } finally {
                  cellEditorInFlightRef.current = false;
                  setSavingCell(false);
                }
              }}
              className="space-y-3 min-w-0"
            >
              <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={cellEditor.isPaid}
                  onChange={(e) =>
                    setCellEditor({ ...cellEditor, isPaid: e.target.checked })
                  }
                />
                <span>Mark as Paid</span>
              </label>

              <div className="space-y-1 min-w-0">
                <label className="block text-xs font-medium text-slate-500">
                  Actual Paid Amount ({preferences.currencySymbol})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={cellEditor.actualStr}
                  onChange={(e) =>
                    setCellEditor({ ...cellEditor, actualStr: e.target.value })
                  }
                  className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-mono tabular-nums"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={savingCell}
                    onClick={async () => {
                      if (savingCell || cellEditorInFlightRef.current || !cellEditor) return;
                      const monthLabel = formatMatrixMonthLabel(
                        cellEditor.monthKey,
                        preferences.matrixDateFormat,
                      );
                      const ok = await confirm({
                        title: "Reset Amount to Planned?",
                        description: `Reset "${cellEditor.item.name}" for ${monthLabel} back to planned baseline?`,
                        confirmText: "Reset",
                        tone: "warning",
                      });
                      if (!ok) return;
                      cellEditorInFlightRef.current = true;
                      setSavingCell(true);
                      try {
                        await onToggleCheckoff(
                          cellEditor.item.id,
                          cellEditor.monthKey,
                          cellEditor.isPaid,
                          null,
                          false,
                        );
                        setCellEditor(null);
                      } finally {
                        cellEditorInFlightRef.current = false;
                        setSavingCell(false);
                      }
                    }}
                    className="px-2.5 py-2 rounded-lg text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer disabled:opacity-50"
                  >
                    Reset to Planned
                  </button>
                  <button
                    type="button"
                    disabled={savingCell}
                    onClick={async () => {
                      if (savingCell || cellEditorInFlightRef.current || !cellEditor) return;
                      const monthLabel = formatMatrixMonthLabel(
                        cellEditor.monthKey,
                        preferences.matrixDateFormat,
                      );
                      const ok = await confirm({
                        title: "Remove Month Obligation?",
                        description: `Remove "${cellEditor.item.name}" from ${monthLabel}?`,
                        confirmText: "Remove",
                        tone: "danger",
                      });
                      if (!ok) return;
                      cellEditorInFlightRef.current = true;
                      setSavingCell(true);
                      try {
                        await onToggleCheckoff(
                          cellEditor.item.id,
                          cellEditor.monthKey,
                          false,
                          null,
                          true,
                        );
                        setCellEditor(null);
                      } finally {
                        cellEditorInFlightRef.current = false;
                        setSavingCell(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
                <div className="flex gap-2 ml-auto">
                  <button
                    type="button"
                    disabled={savingCell}
                    onClick={() => setCellEditor(null)}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingCell}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {savingCell && (
                      <span className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    )}
                    <span>{savingCell ? "Saving..." : "Save"}</span>
                  </button>
                </div>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}
