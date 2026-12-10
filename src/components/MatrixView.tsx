import { AnimatePresence, motion } from "motion/react";
import { CARD_HOVER, FINPULSE_EASE } from "../lib/motion";
import {
  Archive,
  CalendarPlus,
  Check,
  ExternalLink,
  PenLine,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { formatCurrency, formatMatrixMonthLabel } from "../lib/formatters";
import { SortButton, SortValue, useTableSort } from "../lib/tableSort";
import {
  CustomTypeItem,
  ImportBatchItem,
  MatrixPayload,
  MatrixRowItem,
  UserPreferences,
} from "../shared/types";

interface MatrixViewProps {
  matrix: MatrixPayload;
  types: CustomTypeItem[];
  preferences: UserPreferences;
  onToggleCheckoff: (
    itemId: number,
    monthKey: string,
    isPaid: boolean,
    actualAmount: number | null,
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
      name: (r) => r.name,
      plannedValue: (r) => r.plannedValue,
      rowTotalPaid: (r) => r.rowTotalPaid,
    };
    for (const m of visibleMonths) {
      map[`month:${m}`] = (r) => {
        const cell = r.checkoffs[m];
        if (!cell) return 0;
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
  } = useTableSort(visibleItems, matrixAccessors);

  const latestMonth = sortedMonths[sortedMonths.length - 1];
  const latestPaid = latestMonth ? matrix.monthlyTotals[latestMonth] || 0 : 0;
  const remainingCurrentMonth = Math.max(
    0,
    matrix.plannedMonthlyTotal - latestPaid,
  );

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

  const handleMonthPicked = (value: string) => {
    if (!value) return;
    const [year, month] = value.split("-");
    const label = new Date(Number(year), Number(month) - 1, 1).toLocaleString(
      "en-US",
      { month: "short" },
    );
    onAddMonth(`${label} -${year}`);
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
              onClick={() => onUndoImport(latestImportBatch.id)}
              title={`Undo "${latestImportBatch.fileName}" (${latestImportBatch.summary})`}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 text-xs font-medium hover:opacity-90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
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
            onClick={openMonthPicker}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-medium cursor-pointer whitespace-nowrap hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <CalendarPlus className="w-3.5 h-3.5 shrink-0" />
            <span>Add Month</span>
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
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Planned Monthly Total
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
          <div className="font-mono text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
            {formatCurrency(remainingCurrentMonth, preferences)}
          </div>
        </motion.div>
      </div>

      {/* Interactive Matrix Section (Month Toggle + Desktop/Mobile Grids) */}
      <div data-tour="matrix-grid" className="space-y-4">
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

        {/* Desktop Matrix Table */}
        <div className="hidden md:block rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <th className="py-3 px-4 font-medium">
                <SortButton
                  label="Fixed Obligation"
                  active={matrixSortKey === "name"}
                  direction={matrixSortDir}
                  onClick={() => toggleMatrixSort("name")}
                />
              </th>
              <th className="py-3 px-4 font-medium text-right">
                <SortButton
                  label="Planned Value"
                  align="right"
                  active={matrixSortKey === "plannedValue"}
                  direction={matrixSortDir}
                  onClick={() => toggleMatrixSort("plannedValue")}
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
                      onClick={() => toggleMatrixSort(`month:${m}`)}
                    />
                    <button
                      type="button"
                      title="Remove month"
                      aria-label={`Remove month ${m}`}
                      onClick={() => {
                        if (
                          confirm(
                            `Remove month ${m}? Its checkoffs will disappear from view.`,
                          )
                        ) {
                          onRemoveMonth(m);
                        }
                      }}
                      className="p-0.5 rounded text-slate-400 hover:text-red-500 cursor-pointer"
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
                  onClick={() => toggleMatrixSort("rowTotalPaid")}
                />
              </th>
              <th className="py-3 px-4 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
            {sortedItems.map((item) => {
              const t = typeMap.get(item.typeId);
              return (
                <tr
                  key={item.id}
                  className={`hover:bg-slate-50 dark:hover:bg-slate-800/30 ${
                    !item.isActive ? "opacity-50" : ""
                  }`}
                >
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
                    const isPaid = cell?.isPaid || false;
                    const hasPartial =
                      cell?.actualAmount !== null &&
                      cell?.actualAmount !== undefined &&
                      cell.actualAmount !== item.plannedValue;

                    return (
                      <td key={m} className="py-2.5 px-3 text-center">
                        <div className="inline-flex items-center gap-1">
                          <motion.button
                            whileTap={{ scale: 0.92 }}
                            type="button"
                            onClick={() =>
                              onToggleCheckoff(
                                item.id,
                                m,
                                !isPaid,
                                cell?.actualAmount ?? null,
                              )
                            }
                            className={`inline-flex items-center justify-center gap-1 min-w-[74px] px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                              isPaid
                                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : hasPartial
                                  ? "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                  : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:border-slate-400"
                            }`}
                          >
                            {isPaid && <Check className="w-3.5 h-3.5" />}
                            <span>
                              {hasPartial && cell?.actualAmount !== null
                                ? formatCurrency(cell.actualAmount, preferences)
                                : isPaid
                                  ? "Paid"
                                  : "Unpaid"}
                            </span>
                          </motion.button>
                          <button
                            type="button"
                            title="Record partial or adjusted amount"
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
                            className="p-1.5 rounded-md text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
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
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateItem(item.id, { isActive: !item.isActive })
                        }
                        title={item.isActive ? "Archive item" : "Restore item"}
                        aria-label={
                          item.isActive
                            ? `Archive ${item.name}`
                            : `Restore ${item.name}`
                        }
                        className="p-1.5 rounded-md text-slate-500 hover:text-amber-500 cursor-pointer"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteItem(item.id)}
                        title="Delete item"
                        aria-label={`Delete ${item.name}`}
                        className="p-1.5 rounded-md text-slate-500 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs font-semibold">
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
        {sortedItems.map((item) => {
          const t = typeMap.get(item.typeId);
          return (
            <div
              key={item.id}
              className={`p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3 ${
                !item.isActive ? "opacity-60" : ""
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onOpenItemDetail(item.id)}
                  className="min-w-0 text-left cursor-pointer group"
                >
                  <div className="flex items-center gap-2">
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

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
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
                    className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    <PenLine className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title={item.isActive ? "Archive item" : "Restore item"}
                    aria-label={
                      item.isActive
                        ? `Archive ${item.name}`
                        : `Restore ${item.name}`
                    }
                    onClick={() =>
                      onUpdateItem(item.id, { isActive: !item.isActive })
                    }
                    className="p-1.5 rounded-md text-slate-500 hover:text-amber-500 cursor-pointer"
                  >
                    <Archive className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Delete item"
                    aria-label={`Delete ${item.name}`}
                    onClick={() => onDeleteItem(item.id)}
                    className="p-1.5 rounded-md text-slate-500 hover:text-red-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {visibleMonths.map((m) => {
                  const cell = item.checkoffs[m];
                  const isPaid = cell?.isPaid || false;
                  const hasPartial =
                    cell?.actualAmount !== null &&
                    cell?.actualAmount !== undefined &&
                    cell.actualAmount !== item.plannedValue;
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
                        onClick={() =>
                          onToggleCheckoff(
                            item.id,
                            m,
                            !isPaid,
                            cell?.actualAmount ?? null,
                          )
                        }
                        className="w-full text-left cursor-pointer"
                      >
                        <div className="font-medium">
                          {formatMatrixMonthLabel(
                            m,
                            preferences.matrixDateFormat,
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-[11px]">
                          {hasPartial && cell?.actualAmount !== null
                            ? formatCurrency(cell.actualAmount, preferences)
                            : isPaid
                              ? "Paid"
                              : "Unpaid"}
                        </div>
                      </button>
                      <div className="flex justify-end mt-1 gap-0.5">
                        <button
                          type="button"
                          title="Adjust this month"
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
                          className="p-0.5 rounded-md text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                        >
                          <PenLine className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          title="Remove month"
                          aria-label={`Remove month ${m}`}
                          onClick={() => {
                            if (
                              confirm(
                                `Remove month ${m}? Its checkoffs will disappear from view.`,
                              )
                            ) {
                              onRemoveMonth(m);
                            }
                          }}
                          className="p-0.5 rounded-md text-slate-400 hover:text-red-500 cursor-pointer"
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
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-base font-semibold">
              Add Fixed Recurring Obligation
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const val = Number(newPlanned);
                if (!newName.trim() || !Number.isFinite(val) || val <= 0)
                  return;
                await onCreateItem({
                  name: newName.trim(),
                  plannedValue: val,
                  typeId: newTypeId,
                });
                setNewName("");
                setNewPlanned("");
                setAddOpen(false);
              }}
              className="space-y-3.5"
            >
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-500">
                  Item Name
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g., Home Bills, Fiber Internet, Savings"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                />
              </div>
              <div className="space-y-1">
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
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-500">
                  Category Type
                </label>
                <select
                  value={newTypeId}
                  onChange={(e) => setNewTypeId(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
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
                  onClick={() => setAddOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer"
                >
                  Add Obligation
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
            className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4 shadow-xl"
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
                const parsed = Number(cellEditor.actualStr);
                await onToggleCheckoff(
                  cellEditor.item.id,
                  cellEditor.monthKey,
                  cellEditor.isPaid,
                  Number.isFinite(parsed) ? parsed : null,
                );
                setCellEditor(null);
              }}
              className="space-y-3"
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

              <div className="space-y-1">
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
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-mono tabular-nums"
                />
              </div>

              <div className="flex justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={async () => {
                    await onToggleCheckoff(
                      cellEditor.item.id,
                      cellEditor.monthKey,
                      cellEditor.isPaid,
                      null,
                    );
                    setCellEditor(null);
                  }}
                  className="px-3 py-2 rounded-lg text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Reset to Planned
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setCellEditor(null)}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer"
                  >
                    Save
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
