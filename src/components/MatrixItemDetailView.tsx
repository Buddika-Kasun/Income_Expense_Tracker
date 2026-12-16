import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Check, PenLine, PlusCircle, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { FINPULSE_EASE } from "../lib/motion";
import { formatCurrency, formatMatrixMonthLabel } from "../lib/formatters";
import {
  CustomTypeItem,
  MatrixRowItem,
  UserPreferences,
} from "../shared/types";
import { useConfirm } from "./ConfirmDialog";

interface MatrixItemDetailViewProps {
  item: MatrixRowItem;
  allMonths: string[];
  types: CustomTypeItem[];
  preferences: UserPreferences;
  onBack: () => void;
  onToggleCheckoff: (
    itemId: number,
    monthKey: string,
    isPaid: boolean,
    actualAmount: number | null,
    isSkipped?: boolean,
  ) => Promise<void>;
}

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

export function MatrixItemDetailView({
  item,
  allMonths,
  types,
  preferences,
  onBack,
  onToggleCheckoff,
}: MatrixItemDetailViewProps) {
  const confirm = useConfirm();
  const [editor, setEditor] = useState<{
    monthKey: string;
    isPaid: boolean;
    actualStr: string;
  } | null>(null);
  const [busyMonths, setBusyMonths] = useState<Set<string>>(() => new Set());
  const [savingEditor, setSavingEditor] = useState(false);
  const inFlightMonthsRef = useRef<Set<string>>(new Set());
  const editorInFlightRef = useRef(false);

  const t = types.find((x) => x.id === item.typeId);

  const sortedMonths = useMemo(
    () =>
      [...allMonths].sort(
        (a, b) =>
          parseMatrixMonthKey(a).getTime() - parseMatrixMonthKey(b).getTime(),
      ),
    [allMonths],
  );

  const setMonthBusy = (monthKey: string, busy: boolean) => {
    setBusyMonths((prev) => {
      const next = new Set(prev);
      if (busy) next.add(monthKey);
      else next.delete(monthKey);
      return next;
    });
  };

  const handleConfirmToggle = async (
    monthKey: string,
    nextPaid: boolean,
    actualAmount: number | null,
    isSkipped = false,
  ) => {
    if (inFlightMonthsRef.current.has(monthKey)) return;
    const label = formatMatrixMonthLabel(monthKey, preferences.matrixDateFormat);
    const ok = await confirm({
      title: isSkipped
        ? "Remove Month Obligation?"
        : nextPaid
          ? "Mark Obligation Paid?"
          : "Mark Obligation Unpaid?",
      description: isSkipped
        ? `Remove "${item.name}" from ${label}?`
        : `${nextPaid ? "Mark" : "Revert"} "${item.name}" for ${label} as ${nextPaid ? "Paid" : "Unpaid"}?`,
      confirmText: isSkipped ? "Remove" : nextPaid ? "Mark Paid" : "Mark Unpaid",
      tone: isSkipped ? "danger" : "warning",
    });
    if (!ok) return;
    inFlightMonthsRef.current.add(monthKey);
    setMonthBusy(monthKey, true);
    try {
      await onToggleCheckoff(item.id, monthKey, nextPaid, actualAmount, isSkipped);
    } finally {
      inFlightMonthsRef.current.delete(monthKey);
      setMonthBusy(monthKey, false);
    }
  };

  const handleConfirmRestore = async (monthKey: string) => {
    if (inFlightMonthsRef.current.has(monthKey)) return;
    const label = formatMatrixMonthLabel(monthKey, preferences.matrixDateFormat);
    const ok = await confirm({
      title: "Restore Obligation for Month?",
      description: `Re-add "${item.name}" back into ${label}?`,
      confirmText: "Restore",
      tone: "warning",
    });
    if (!ok) return;
    inFlightMonthsRef.current.add(monthKey);
    setMonthBusy(monthKey, true);
    try {
      await onToggleCheckoff(item.id, monthKey, false, null, false);
    } finally {
      inFlightMonthsRef.current.delete(monthKey);
      setMonthBusy(monthKey, false);
    }
  };

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to Matrix</span>
      </button>

      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="w-3 h-3 rounded-sm shrink-0"
              style={{ backgroundColor: t?.color || "#64748b" }}
            />
            <h2 className="font-display text-lg font-semibold truncate">
              {item.name}
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {t?.name || "Fixed"} · Planned{" "}
            {formatCurrency(item.plannedValue, preferences)} per month
            {!item.isActive ? " · Archived" : ""}
          </p>
        </div>
        <div className="text-left sm:text-right">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Total Paid
          </div>
          <div className="font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {formatCurrency(item.rowTotalPaid, preferences)}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
        {/* Desktop & Tablet Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                <th className="py-3 pl-4 pr-2 font-medium w-10">#</th>
                <th className="py-3 px-4 font-medium">Month</th>
                <th className="py-3 px-4 font-medium text-right">Planned</th>
                <th className="py-3 px-4 font-medium text-center">Status</th>
                <th className="py-3 px-4 font-medium text-right">Actual Paid</th>
                <th className="py-3 px-4 font-medium text-right">Adjust</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
              {sortedMonths.map((m, idx) => {
                const cell = item.checkoffs[m];
                const isSkipped = Boolean(cell?.isSkipped);
                const isPaid = !isSkipped && (cell?.isPaid || false);
                const monthBusy = busyMonths.has(m);
                const hasPartial =
                  !isSkipped &&
                  cell?.actualAmount !== null &&
                  cell?.actualAmount !== undefined &&
                  cell.actualAmount !== item.plannedValue;
                return (
                  <tr
                    key={m}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/30"
                  >
                    <td className="py-3 pl-4 pr-2 text-xs font-mono tabular-nums text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-4 font-medium whitespace-nowrap">
                      {formatMatrixMonthLabel(m, preferences.matrixDateFormat)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      {isSkipped
                        ? "—"
                        : formatCurrency(item.plannedValue, preferences)}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {isSkipped ? (
                        <button
                          type="button"
                          disabled={monthBusy}
                          title={`Restore ${item.name} for ${m}`}
                          onClick={() => handleConfirmRestore(m)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border border-dashed border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-500 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer disabled:opacity-50"
                        >
                          {monthBusy ? (
                            <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                          ) : (
                            <PlusCircle className="w-3.5 h-3.5" />
                          )}
                          <span>{monthBusy ? "Restoring..." : "Add back"}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={monthBusy}
                          onClick={() =>
                            handleConfirmToggle(
                              m,
                              !isPaid,
                              cell?.actualAmount ?? null,
                              false,
                            )
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer disabled:opacity-50 ${
                            isPaid
                              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : hasPartial
                                ? "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400"
                          }`}
                        >
                          {monthBusy ? (
                            <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                          ) : (
                            isPaid && <Check className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {monthBusy
                              ? "Updating..."
                              : isPaid
                                ? "Paid"
                                : "Unpaid"}
                          </span>
                        </button>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      {!isSkipped &&
                      cell?.actualAmount !== null &&
                      cell?.actualAmount !== undefined
                        ? formatCurrency(cell.actualAmount, preferences)
                        : "—"}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {isSkipped ? (
                        <span className="text-xs text-slate-400">Removed</span>
                      ) : (
                        <button
                          type="button"
                          disabled={monthBusy}
                          onClick={() =>
                            setEditor({
                              monthKey: m,
                              isPaid,
                              actualStr:
                                cell?.actualAmount !== null &&
                                cell?.actualAmount !== undefined
                                  ? String(cell.actualAmount)
                                  : String(item.plannedValue),
                            })
                          }
                          aria-label={`Adjust ${formatMatrixMonthLabel(m, preferences.matrixDateFormat)}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
                        >
                          <PenLine className="w-3.5 h-3.5" />
                          <span>Adjust</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {sortedMonths.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 text-center text-xs text-slate-500"
                  >
                    No active months configured yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Card Stack (prevents horizontal clipping and keeps Adjust reachable) */}
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
          {sortedMonths.map((m, idx) => {
            const cell = item.checkoffs[m];
            const isSkipped = Boolean(cell?.isSkipped);
            const isPaid = !isSkipped && (cell?.isPaid || false);
            const monthBusy = busyMonths.has(m);
            const hasPartial =
              !isSkipped &&
              cell?.actualAmount !== null &&
              cell?.actualAmount !== undefined &&
              cell.actualAmount !== item.plannedValue;
            const monthLabel = formatMatrixMonthLabel(
              m,
              preferences.matrixDateFormat,
            );
            return (
              <div key={m} className="p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                      #{idx + 1}
                    </span>
                    <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                      {monthLabel}
                    </span>
                  </div>
                  {isSkipped ? (
                    <button
                      type="button"
                      disabled={monthBusy}
                      onClick={() => handleConfirmRestore(m)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-full border border-dashed border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-500 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      {monthBusy ? (
                        <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <PlusCircle className="w-4 h-4" />
                      )}
                      <span>{monthBusy ? "Restoring..." : "Add back"}</span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={monthBusy}
                        onClick={() =>
                          handleConfirmToggle(
                            m,
                            !isPaid,
                            cell?.actualAmount ?? null,
                            false,
                          )
                        }
                        className={`inline-flex items-center justify-center gap-1 min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer disabled:opacity-50 ${
                          isPaid
                            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : hasPartial
                              ? "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                              : "border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300"
                        }`}
                      >
                        {monthBusy ? (
                          <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                        ) : (
                          isPaid && <Check className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {monthBusy
                            ? "Updating..."
                            : isPaid
                              ? "Paid"
                              : "Unpaid"}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={monthBusy}
                        onClick={() =>
                          setEditor({
                            monthKey: m,
                            isPaid,
                            actualStr:
                              cell?.actualAmount !== null &&
                              cell?.actualAmount !== undefined
                                ? String(cell.actualAmount)
                                : String(item.plannedValue),
                          })
                        }
                        className="inline-flex items-center justify-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-40"
                      >
                        <PenLine className="w-3.5 h-3.5" />
                        <span>Adjust</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                  <div className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">
                      Planned
                    </span>
                    <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                      {formatCurrency(item.plannedValue, preferences)}
                    </span>
                  </div>
                  <div className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">
                      Actual
                    </span>
                    <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                      {cell?.actualAmount !== null &&
                      cell?.actualAmount !== undefined
                        ? formatCurrency(cell.actualAmount, preferences)
                        : "—"}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
          {sortedMonths.length === 0 && (
            <div className="py-8 text-center text-xs text-slate-500">
              No active months configured yet.
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {editor && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={() => {
              if (!savingEditor) setEditor(null);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.18, ease: FINPULSE_EASE }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm max-h-[90vh] overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-4 shadow-xl"
            >
              <h3 className="font-display text-base font-semibold">
                {item.name} ·{" "}
                {formatMatrixMonthLabel(
                  editor.monthKey,
                  preferences.matrixDateFormat,
                )}
              </h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (savingEditor || editorInFlightRef.current || !editor) return;
                  const monthLabel = formatMatrixMonthLabel(
                    editor.monthKey,
                    preferences.matrixDateFormat,
                  );
                  const ok = await confirm({
                    title: "Save Obligation Adjustment?",
                    description: `Update "${item.name}" for ${monthLabel}?`,
                    confirmText: "Save Changes",
                    tone: "warning",
                  });
                  if (!ok) return;
                  editorInFlightRef.current = true;
                  setSavingEditor(true);
                  try {
                    const parsed = Number(editor.actualStr);
                    await onToggleCheckoff(
                      item.id,
                      editor.monthKey,
                      editor.isPaid,
                      Number.isFinite(parsed) ? parsed : null,
                      false,
                    );
                    setEditor(null);
                  } finally {
                    editorInFlightRef.current = false;
                    setSavingEditor(false);
                  }
                }}
                className="space-y-3 min-w-0"
              >
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editor.isPaid}
                    onChange={(e) =>
                      setEditor({ ...editor, isPaid: e.target.checked })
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
                    value={editor.actualStr}
                    onChange={(e) =>
                      setEditor({ ...editor, actualStr: e.target.value })
                    }
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-mono tabular-nums"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <button
                    type="button"
                    disabled={savingEditor}
                    onClick={async () => {
                      if (savingEditor || editorInFlightRef.current || !editor) return;
                      const monthLabel = formatMatrixMonthLabel(
                        editor.monthKey,
                        preferences.matrixDateFormat,
                      );
                      const ok = await confirm({
                        title: "Remove Month Obligation?",
                        description: `Remove "${item.name}" from ${monthLabel}?`,
                        confirmText: "Remove",
                        tone: "danger",
                      });
                      if (!ok) return;
                      editorInFlightRef.current = true;
                      setSavingEditor(true);
                      try {
                        await onToggleCheckoff(
                          item.id,
                          editor.monthKey,
                          false,
                          null,
                          true,
                        );
                        setEditor(null);
                      } finally {
                        editorInFlightRef.current = false;
                        setSavingEditor(false);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                  <div className="flex gap-2 ml-auto">
                    <button
                      type="button"
                      disabled={savingEditor}
                      onClick={() => setEditor(null)}
                      className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingEditor}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {savingEditor && (
                        <span className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                      )}
                      <span>{savingEditor ? "Saving..." : "Save"}</span>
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
