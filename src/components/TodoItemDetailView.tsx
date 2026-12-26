import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Coins,
  Lock,
  Pencil,
  Repeat,
  Snowflake,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { formatCurrency, formatDisplayDate, getTypeIcon } from '../lib/formatters';
import { FINPULSE_EASE } from '../lib/motion';
import {
  EntryFormMode,
  findDebtRepaymentType,
  getTypesForMode,
  inferEntryModeFromType,
} from '../shared/debt';
import {
  BillingCycleItem,
  CustomTypeItem,
  TodoItemRecord,
  TodoScheduleItem,
  UserPreferences,
} from '../shared/types';
import { useConfirm } from './ConfirmDialog';
import { PayTodoPayload, UpdateTodoPayload } from './TodoSection';
import { TodoUpdateScope, TodoUpdateScopeModal } from './TodoUpdateScopeModal';

export interface TodoDetailTarget {
  itemId: number;
  scheduleId: number | null;
  name: string;
  typeId: number;
}

interface TodoItemDetailViewProps {
  target: TodoDetailTarget;
  todos: TodoItemRecord[];
  todoSchedules: TodoScheduleItem[];
  cycles: BillingCycleItem[];
  types: CustomTypeItem[];
  preferences: UserPreferences;
  todayIso: string;
  onBack: () => void;
  onUpdateTodo: (todoId: number, payload: UpdateTodoPayload) => Promise<void>;
  onPayTodo: (todoId: number, payload: PayTodoPayload) => Promise<void>;
  onDeleteTodo: (todoId: number) => Promise<void>;
  onEditSchedule?: (schedule: TodoScheduleItem) => void;
}

function diffIsoDays(earlierIso: string, laterIso: string): number {
  const [y1, m1, d1] = earlierIso.split('-').map(Number);
  const [y2, m2, d2] = laterIso.split('-').map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return 0;
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.max(0, Math.round((t2 - t1) / (1000 * 60 * 60 * 24)));
}

function describeFrequency(
  freq: string | null | undefined,
  customDays: number | null | undefined,
): string {
  switch (freq) {
    case 'DAILY':
      return 'Daily';
    case 'WEEKLY':
      return 'Weekly';
    case 'MONTHLY':
      return 'Monthly';
    case 'CUSTOM':
      return customDays ? `Every ${customDays} days` : 'Custom days';
    default:
      return 'One-Time';
  }
}

export function TodoItemDetailView({
  target,
  todos,
  todoSchedules,
  cycles,
  types,
  preferences,
  todayIso,
  onBack,
  onUpdateTodo,
  onPayTodo,
  onDeleteTodo,
  onEditSchedule,
}: TodoItemDetailViewProps) {
  const confirm = useConfirm();
  const [filterMode, setFilterMode] = useState<'ALL' | 'UNTIL_TODAY' | 'UNPAID'>('ALL');
  const [busyTodoId, setBusyTodoId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Edit occurrence modal
  const [editingTodo, setEditingTodo] = useState<TodoItemRecord | null>(null);
  const [editMode, setEditMode] = useState<EntryFormMode>('EXPENSE');
  const [editName, setEditName] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editInitialAmount, setEditInitialAmount] = useState('');
  const [editTypeId, setEditTypeId] = useState<number>(0);
  const [editDescription, setEditDescription] = useState('');
  const [editPlannedDate, setEditPlannedDate] = useState('');
  const [editActualDate, setEditActualDate] = useState('');
  const [editIsFrozen, setEditIsFrozen] = useState(true);
  const [editError, setEditError] = useState<string | null>(null);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editScopePromptOpen, setEditScopePromptOpen] = useState(false);
  const [editScopeChoice, setEditScopeChoice] = useState<TodoUpdateScope | null>(null);

  // Pay confirmation modal
  const [payingTodo, setPayingTodo] = useState<TodoItemRecord | null>(null);
  const [payDate, setPayDate] = useState(todayIso);
  const [payAmount, setPayAmount] = useState('');
  const [payError, setPayError] = useState<string | null>(null);
  const [paySubmitting, setPaySubmitting] = useState(false);

  const actionInFlightRef = useRef(false);
  const editInFlightRef = useRef(false);
  const payInFlightRef = useRef(false);

  const typeMap = useMemo(() => new Map(types.map((t) => [t.id, t])), [types]);
  const cycleMap = useMemo(() => new Map(cycles.map((c) => [c.id, c])), [cycles]);

  const schedule = useMemo(
    () =>
      target.scheduleId !== null
        ? todoSchedules.find((s) => s.id === target.scheduleId) || null
        : null,
    [todoSchedules, target.scheduleId],
  );

  // Gather all records for this item across all months/cycles created so far
  const itemRecords = useMemo(() => {
    const matched = todos.filter((item) => {
      if (target.scheduleId !== null) {
        return item.scheduleId === target.scheduleId;
      }
      return (
        item.id === target.itemId ||
        (item.scheduleId === null &&
          item.typeId === target.typeId &&
          item.name.trim().toLowerCase() === target.name.trim().toLowerCase())
      );
    });
    return [...matched].sort((a, b) => {
      const da = a.isPaid && a.actualDate ? a.actualDate : a.plannedDate;
      const db = b.isPaid && b.actualDate ? b.actualDate : b.plannedDate;
      return da.localeCompare(db) || a.id - b.id;
    });
  }, [todos, target]);

  const filteredRecords = useMemo(() => {
    if (filterMode === 'UNTIL_TODAY') {
      return itemRecords.filter((item) => {
        const d = item.isPaid && item.actualDate ? item.actualDate : item.plannedDate;
        return d <= todayIso;
      });
    }
    if (filterMode === 'UNPAID') {
      return itemRecords.filter((item) => !item.isPaid);
    }
    return itemRecords;
  }, [itemRecords, filterMode, todayIso]);

  const headerType = typeMap.get(schedule?.typeId ?? itemRecords[0]?.typeId ?? target.typeId);
  const HeaderIcon = getTypeIcon(headerType?.icon || 'Tag');
  const displayTitle = schedule?.name || itemRecords[0]?.name || target.name;
  const baselineAmount =
    schedule?.plannedAmount ?? itemRecords[0]?.plannedAmount ?? 0;

  const summary = useMemo(() => {
    let totalPaid = 0;
    let totalUnpaid = 0;
    let paidCount = 0;
    let overdueCount = 0;
    for (const r of itemRecords) {
      if (r.isPaid) {
        paidCount += 1;
        totalPaid += r.actualAmount ?? r.plannedAmount;
      } else {
        totalUnpaid += r.plannedAmount;
        if (r.plannedDate < todayIso) overdueCount += 1;
      }
    }
    return {
      totalCount: itemRecords.length,
      paidCount,
      totalPaid,
      totalUnpaid,
      overdueCount,
    };
  }, [itemRecords, todayIso]);

  const debtRepaymentType = useMemo(() => findDebtRepaymentType(types), [types]);
  const editRelevantTypes = useMemo(
    () => getTypesForMode(types, editMode, 'todo', editingTodo?.typeId),
    [types, editMode, editingTodo?.typeId],
  );
  const handleSelectEditMode = (nextMode: EntryFormMode) => {
    setEditMode(nextMode);
    setEditError(null);
    const list = getTypesForMode(types, nextMode, 'todo', editingTodo?.typeId);
    if (list.length > 0 && !list.some((t) => t.id === editTypeId)) {
      setEditTypeId(list[0].id);
    }
  };

  const openEditModal = (item: TodoItemRecord) => {
    setEditError(null);
    setEditingTodo(item);
    setEditMode(inferEntryModeFromType(typeMap.get(item.typeId), 'todo'));
    setEditName(item.name);
    const initialAmt = String(
      item.isPaid && item.actualAmount !== null
        ? item.actualAmount
        : item.plannedAmount,
    );
    setEditAmount(initialAmt);
    setEditInitialAmount(initialAmt);
    setEditTypeId(item.typeId);
    setEditDescription(item.description || '');
    setEditPlannedDate(item.plannedDate);
    setEditActualDate(item.actualDate || item.plannedDate);
    setEditIsFrozen(item.isFrozen);
    setEditScopePromptOpen(false);
    setEditScopeChoice(null);
  };

  const executeEditSave = async (scope: TodoUpdateScope) => {
    if (editInFlightRef.current || editSubmitting || !editingTodo) return;
    const amt = Number(editAmount);
    if (!editName.trim() || !Number.isFinite(amt) || amt <= 0) {
      setEditError('Enter a valid name and positive amount.');
      setEditScopePromptOpen(false);
      return;
    }
    const resolvedTypeId =
      editMode === 'DEBT' ? (debtRepaymentType?.id || editTypeId) : editTypeId;
    editInFlightRef.current = true;
    setEditScopeChoice(scope);
    setEditSubmitting(true);
    setEditError(null);
    try {
      const payload: UpdateTodoPayload = {
        name: editName.trim(),
        description: editDescription.trim(),
        typeId: resolvedTypeId,
        isFrozen: editIsFrozen,
        updateScope: scope,
      };
      if (editingTodo.isPaid) {
        payload.actualAmount = amt;
        payload.actualDate = editActualDate || editingTodo.plannedDate;
        if (
          scope === 'THIS_AND_FUTURE' &&
          Math.abs(amt - Number(editInitialAmount)) >= 0.01
        ) {
          payload.plannedAmount = amt;
        }
      } else {
        payload.plannedAmount = amt;
        payload.plannedDate = editPlannedDate;
      }
      await onUpdateTodo(editingTodo.id, payload);
      setEditScopePromptOpen(false);
      setEditingTodo(null);
    } catch (err: unknown) {
      setEditScopePromptOpen(false);
      setEditError(
        err instanceof Error ? err.message : 'Failed to update To-Do record',
      );
    } finally {
      editInFlightRef.current = false;
      setEditSubmitting(false);
      setEditScopeChoice(null);
    }
  };

  const openPayModal = (item: TodoItemRecord) => {
    setPayError(null);
    setPayingTodo(item);
    setPayDate(todayIso);
    setPayAmount(String(item.plannedAmount));
  };

  const handleUnpay = async (item: TodoItemRecord) => {
    if (actionInFlightRef.current || busyTodoId !== null) return;
    const ok = await confirm({
      title: 'Mark To-Do as Unpaid?',
      description: `Mark "${item.name}" unpaid? Its linked Ledger entry will be removed and the date will revert to ${formatDisplayDate(item.plannedDate, preferences.dateFormat)}.`,
      confirmText: 'Mark Unpaid',
      tone: 'warning',
    });
    if (!ok) return;
    actionInFlightRef.current = true;
    setBusyTodoId(item.id);
    setErrorMsg(null);
    try {
      await onPayTodo(item.id, { isPaid: false });
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to mark record unpaid',
      );
    } finally {
      actionInFlightRef.current = false;
      setBusyTodoId(null);
    }
  };

  const handleToggleFreeze = async (item: TodoItemRecord) => {
    if (actionInFlightRef.current || busyTodoId !== null) return;
    const ok = await confirm({
      title: item.isFrozen ? 'Unfreeze To-Do Amount?' : 'Freeze To-Do Amount?',
      description: item.isFrozen
        ? `Unfreezing "${item.name}" releases its reserved amount back into your Smart Daily Budget Limit.`
        : `Freezing "${item.name}" reserves ${formatCurrency(item.plannedAmount, preferences)} out of your Smart Daily Budget Limit.`,
      confirmText: item.isFrozen ? 'Unfreeze' : 'Freeze',
      tone: 'warning',
    });
    if (!ok) return;
    actionInFlightRef.current = true;
    setBusyTodoId(item.id);
    setErrorMsg(null);
    try {
      await onUpdateTodo(item.id, { isFrozen: !item.isFrozen });
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to toggle freeze status',
      );
    } finally {
      actionInFlightRef.current = false;
      setBusyTodoId(null);
    }
  };

  const handleDelete = async (item: TodoItemRecord) => {
    if (actionInFlightRef.current || busyTodoId !== null) return;
    const ok = await confirm({
      title: 'Delete To-Do Record?',
      description: item.isPaid
        ? `Delete this occurrence (${formatDisplayDate(item.actualDate || item.plannedDate, preferences.dateFormat)})? Its linked Ledger entry will also be removed, while other occurrences stay untouched.`
        : `Delete this occurrence (${formatDisplayDate(item.plannedDate, preferences.dateFormat)})? Only this single record will be deleted.`,
      confirmText: 'Delete Record',
    });
    if (!ok) return;
    actionInFlightRef.current = true;
    setBusyTodoId(item.id);
    setErrorMsg(null);
    try {
      const remainingCount = itemRecords.length - 1;
      await onDeleteTodo(item.id);
      if (remainingCount <= 0) {
        onBack();
      }
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to delete record',
      );
    } finally {
      actionInFlightRef.current = false;
      setBusyTodoId(null);
    }
  };

  return (
    <div className="space-y-5 min-w-0">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>Back to To-Do</span>
      </button>

      {/* Item Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <div
              className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
              style={{
                backgroundColor: `${headerType?.color || '#64748b'}20`,
                color: headerType?.color || '#64748b',
              }}
            >
              <HeaderIcon className="w-4 h-4" />
            </div>
            <h2 className="font-display text-lg sm:text-xl font-semibold text-slate-900 dark:text-white truncate">
              {displayTitle}
            </h2>
            {schedule ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-300">
                <Repeat className="w-3 h-3" />
                <span>
                  {describeFrequency(schedule.frequency, schedule.customIntervalDays)}
                </span>
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-400">
                One-Time
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span>{headerType?.name || 'Other'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              Planned {formatCurrency(baselineAmount, preferences)}
            </span>
            {schedule && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">
                  Started{' '}
                  {formatDisplayDate(schedule.startDate, preferences.dateFormat)}
                </span>
                {schedule.repeatEndDate && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">
                      Ends{' '}
                      {formatDisplayDate(
                        schedule.repeatEndDate,
                        preferences.dateFormat,
                      )}
                    </span>
                  </>
                )}
              </>
            )}
          </p>
          {schedule && schedule.isActive && onEditSchedule && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => onEditSchedule(schedule)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Pencil className="w-3 h-3" />
                <span>Edit Main Schedule</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-800">
          {(
            [
              { id: 'ALL', label: `All Records (${itemRecords.length})` },
              { id: 'UNTIL_TODAY', label: 'Up to Today' },
              { id: 'UNPAID', label: 'Unpaid Only' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilterMode(opt.id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                filterMode === opt.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Item Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Total Paid ({summary.paidCount}/{summary.totalCount})
          </div>
          <div className="font-mono text-lg sm:text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {formatCurrency(summary.totalPaid, preferences)}
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Unpaid Pending
          </div>
          <div className="font-mono text-lg sm:text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
            {formatCurrency(summary.totalUnpaid, preferences)}
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Records Created
          </div>
          <div className="font-mono text-lg sm:text-xl font-bold tabular-nums text-slate-900 dark:text-white mt-1">
            {summary.totalCount}
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Past Due
          </div>
          <div
            className={`font-mono text-lg sm:text-xl font-bold tabular-nums mt-1 ${
              summary.overdueCount > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-slate-700 dark:text-slate-300'
            }`}
          >
            {summary.overdueCount}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="p-0.5 cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Records List */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
        {filteredRecords.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No records match this filter yet.
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <th className="py-3 pl-4 pr-2 font-medium w-10">#</th>
                    <th className="py-3 px-4 font-medium">Pay Date</th>
                    <th className="py-3 px-4 font-medium">Pay Cycle</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Planned</th>
                    <th className="py-3 px-4 font-medium text-right">Actual Paid</th>
                    <th className="py-3 px-4 font-medium text-center">Freeze</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                  {filteredRecords.map((item, idx) => {
                    const displayDate =
                      item.isPaid && item.actualDate
                        ? item.actualDate
                        : item.plannedDate;
                    const dateChanged =
                      item.isPaid &&
                      item.actualDate &&
                      item.actualDate !== item.plannedDate;
                    const isOverdue = !item.isPaid && item.plannedDate < todayIso;
                    const overdueDays = isOverdue
                      ? diffIsoDays(item.plannedDate, todayIso)
                      : 0;
                    const cycle = item.cycleId ? cycleMap.get(item.cycleId) : null;
                    const isBusy = busyTodoId === item.id;

                    return (
                      <tr
                        key={item.id}
                        className={`transition-colors ${
                          isOverdue
                            ? 'bg-red-50/45 dark:bg-red-950/15'
                            : item.isPaid
                              ? 'bg-emerald-50/25 dark:bg-emerald-950/10'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                        }`}
                      >
                        <td className="py-3 pl-4 pr-2 text-xs font-mono tabular-nums text-slate-400">
                          {item.sortOrder && item.sortOrder > 0 ? item.sortOrder : idx + 1}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                            {formatDisplayDate(displayDate, preferences.dateFormat)}
                          </div>
                          {dateChanged && (
                            <div className="text-[10px] font-mono text-slate-400">
                              Sched:{' '}
                              {formatDisplayDate(
                                item.plannedDate,
                                preferences.dateFormat,
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                          <div className="truncate max-w-[200px]">
                            {item.cycleId === null
                              ? 'Pending future cycle'
                              : cycle?.title || 'Cycle linked'}
                          </div>
                          {item.description && (
                            <div className="text-[11px] text-slate-400 truncate max-w-[200px]">
                              {item.description}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {item.isPaid ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                              <Check className="w-3 h-3" />
                              <span>Paid · Synced</span>
                            </span>
                          ) : isOverdue ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-100 dark:bg-red-950/60 text-[11px] font-semibold text-red-700 dark:text-red-300">
                              <AlertTriangle className="w-3 h-3" />
                              <span>{overdueDays}d overdue</span>
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                              Scheduled
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatCurrency(item.plannedAmount, preferences)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap text-emerald-600 dark:text-emerald-400">
                          {item.isPaid && item.actualAmount !== null
                            ? formatCurrency(item.actualAmount, preferences)
                            : '—'}
                        </td>
                        <td className="py-3 px-4 text-center whitespace-nowrap">
                          <button
                            type="button"
                            disabled={busyTodoId !== null}
                            onClick={() => handleToggleFreeze(item)}
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer disabled:opacity-50 ${
                              item.isFrozen
                                ? 'border-sky-400/50 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {isBusy ? (
                              <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin shrink-0" />
                            ) : (
                              <Snowflake className="w-3 h-3 shrink-0" />
                            )}
                            <span>{item.isFrozen ? 'Frozen' : 'Unfrozen'}</span>
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {item.isPaid ? (
                              <button
                                type="button"
                                disabled={busyTodoId !== null}
                                onClick={() => handleUnpay(item)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 text-xs font-medium cursor-pointer disabled:opacity-50"
                              >
                                {isBusy ? (
                                  <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                                ) : (
                                  <Undo2 className="w-3 h-3" />
                                )}
                                <span>{isBusy ? 'Updating...' : 'Unpay'}</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busyTodoId !== null}
                                onClick={() => openPayModal(item)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                <Check className="w-3 h-3" />
                                <span>Pay</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyTodoId !== null}
                              onClick={() => openEditModal(item)}
                              aria-label={`Edit ${item.name}`}
                              className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer disabled:opacity-50"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busyTodoId !== null}
                              onClick={() => handleDelete(item)}
                              aria-label={`Delete ${item.name}`}
                              className="p-1.5 rounded-md text-slate-500 hover:text-red-500 cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredRecords.map((item, idx) => {
                const displayDate =
                  item.isPaid && item.actualDate
                    ? item.actualDate
                    : item.plannedDate;
                const dateChanged =
                  item.isPaid &&
                  item.actualDate &&
                  item.actualDate !== item.plannedDate;
                const isOverdue = !item.isPaid && item.plannedDate < todayIso;
                const overdueDays = isOverdue
                  ? diffIsoDays(item.plannedDate, todayIso)
                  : 0;
                const cycle = item.cycleId ? cycleMap.get(item.cycleId) : null;
                const isBusy = busyTodoId === item.id;

                return (
                  <div
                    key={item.id}
                    className={`p-3.5 space-y-2.5 ${
                      isOverdue
                        ? 'bg-red-50/45 dark:bg-red-950/15'
                        : item.isPaid
                          ? 'bg-emerald-50/25 dark:bg-emerald-950/10'
                          : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[11px] font-mono text-slate-400">
                            #{item.sortOrder && item.sortOrder > 0 ? item.sortOrder : idx + 1}
                          </span>
                          <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {formatDisplayDate(displayDate, preferences.dateFormat)}
                          </span>
                          {item.isPaid ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                              <Check className="w-2.5 h-2.5" />
                              <span>Paid</span>
                            </span>
                          ) : isOverdue ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-950/60 text-[10px] font-semibold text-red-700 dark:text-red-300">
                              <AlertTriangle className="w-2.5 h-2.5" />
                              <span>{overdueDays}d overdue</span>
                            </span>
                          ) : null}
                        </div>
                        {dateChanged && (
                          <div className="text-[11px] font-mono text-slate-400">
                            Sched:{' '}
                            {formatDisplayDate(
                              item.plannedDate,
                              preferences.dateFormat,
                            )}
                          </div>
                        )}
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {item.cycleId === null
                            ? 'Pending future cycle'
                            : cycle?.title || 'Cycle linked'}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-mono text-sm font-semibold tabular-nums">
                          {formatCurrency(
                            item.isPaid && item.actualAmount !== null
                              ? item.actualAmount
                              : item.plannedAmount,
                            preferences,
                          )}
                        </div>
                        {item.isPaid &&
                          item.actualAmount !== null &&
                          Math.abs(item.actualAmount - item.plannedAmount) >=
                            0.01 && (
                            <div className="text-[10px] font-mono text-slate-400">
                              Plan: {formatCurrency(item.plannedAmount, preferences)}
                            </div>
                          )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busyTodoId !== null}
                        onClick={() => handleToggleFreeze(item)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer disabled:opacity-50 ${
                          item.isFrozen
                            ? 'border-sky-400/50 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {isBusy ? (
                          <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin shrink-0" />
                        ) : (
                          <Snowflake className="w-3 h-3 shrink-0" />
                        )}
                        <span>{item.isFrozen ? 'Frozen' : 'Unfrozen'}</span>
                      </button>

                      <div className="flex items-center gap-1.5">
                        {item.isPaid ? (
                          <button
                            type="button"
                            disabled={busyTodoId !== null}
                            onClick={() => handleUnpay(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 text-xs font-medium cursor-pointer disabled:opacity-50"
                          >
                            {isBusy ? (
                              <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                            ) : (
                              <Undo2 className="w-3 h-3" />
                            )}
                            <span>{isBusy ? 'Updating...' : 'Unpay'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busyTodoId !== null}
                            onClick={() => openPayModal(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3 h-3" />
                            <span>Pay</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyTodoId !== null}
                          onClick={() => openEditModal(item)}
                          className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer disabled:opacity-50"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={busyTodoId !== null}
                          onClick={() => handleDelete(item)}
                          className="px-2 py-1 rounded-lg border border-red-200 dark:border-red-900/60 text-xs text-red-600 dark:text-red-400 cursor-pointer disabled:opacity-50"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Edit Single Record Modal */}
      <AnimatePresence>
        {editingTodo && (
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
              <div className="space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-base font-semibold">
                    Edit To-Do Record
                  </h3>
                  <button
                    type="button"
                    disabled={editSubmitting}
                    onClick={() => setEditingTodo(null)}
                    aria-label="Close modal"
                    className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer disabled:opacity-50"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {editingTodo.scheduleType === 'REPEAT' && editingTodo.scheduleId !== null
                    ? 'After clicking Save Changes, choose whether to update only this occurrence or this and all future items.'
                    : 'Changes apply only to this occurrence.'}
                </p>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (editInFlightRef.current || editSubmitting || !editingTodo) return;
                  const amt = Number(editAmount);
                  if (!editName.trim() || !Number.isFinite(amt) || amt <= 0) {
                    setEditError('Enter a valid name and positive amount.');
                    return;
                  }
                  const canApplyFuture =
                    editingTodo.scheduleType === 'REPEAT' &&
                    editingTodo.scheduleId !== null;
                  if (canApplyFuture) {
                    setEditError(null);
                    setEditScopePromptOpen(true);
                    return;
                  }
                  const ok = await confirm({
                    title: 'Save To-Do Changes?',
                    description: `Update "${editName.trim()}"? Changes apply only to this record.`,
                    confirmText: 'Save Changes',
                    tone: 'warning',
                  });
                  if (!ok) return;
                  await executeEditSave('THIS_ONLY');
                }}
                className="space-y-3.5 min-w-0"
              >
                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">
                    Schedule Type
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    {(
                      [
                        { value: 'INCOME', label: 'Income' },
                        { value: 'EXPENSE', label: 'Expense' },
                        { value: 'DEBT', label: 'Debt' },
                      ] as const
                    ).map((opt) => {
                      const active = editMode === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => handleSelectEditMode(opt.value)}
                          className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                            active
                              ? opt.value === 'INCOME'
                                ? 'bg-emerald-500 text-slate-950 shadow-xs'
                                : opt.value === 'DEBT'
                                  ? 'bg-amber-500 text-slate-950 shadow-xs'
                                  : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">
                    Name
                  </label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                  <div className="space-y-1 min-w-0">
                    <label className="block text-xs font-medium text-slate-500">
                      {editingTodo.isPaid ? 'Actual Paid Amount' : 'Planned Amount'}{' '}
                      ({preferences.currencySymbol})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={editAmount}
                      onChange={(e) => setEditAmount(e.target.value)}
                      className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <label className="block text-xs font-medium text-slate-500">
                      {editingTodo.isPaid ? 'Actual Paid Date' : 'Expected Pay Date'}
                    </label>
                    <input
                      type="date"
                      required
                      value={editingTodo.isPaid ? editActualDate : editPlannedDate}
                      onChange={(e) =>
                        editingTodo.isPaid
                          ? setEditActualDate(e.target.value)
                          : setEditPlannedDate(e.target.value)
                      }
                      className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">
                    Category
                  </label>
                  {editMode === 'DEBT' ? (
                    <div className="w-full px-3 py-2 rounded-lg border border-amber-300/70 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/25 text-xs flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-200">
                        <Coins className="w-3.5 h-3.5 shrink-0" />
                        <span>{debtRepaymentType?.name || 'Debt Repayment'} (EXPENSE)</span>
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300">
                        <Lock className="w-3 h-3 shrink-0" />
                        <span>Fixed Debt type · Expense on pay</span>
                      </span>
                    </div>
                  ) : (
                    <select
                      value={editTypeId}
                      onChange={(e) => setEditTypeId(Number(e.target.value))}
                      className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                    >
                      {editRelevantTypes.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.kind})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">
                    Description (Optional)
                  </label>
                  <input
                    type="text"
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  />
                </div>

                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-sky-50/50 dark:bg-sky-950/20 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editIsFrozen}
                    onChange={(e) => setEditIsFrozen(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 dark:border-slate-700 accent-sky-500 cursor-pointer shrink-0"
                  />
                  <div className="space-y-0.5 text-xs">
                    <div className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                      <Snowflake className="w-3.5 h-3.5 text-sky-500" />
                      <span>Freeze amount from Smart Budget Limit</span>
                    </div>
                  </div>
                </label>

                {editError && (
                  <div className="p-2.5 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                    {editError}
                  </div>
                )}

                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={editSubmitting}
                    onClick={() => setEditingTodo(null)}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={editSubmitting}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {editSubmitting && (
                      <span className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    )}
                    <span>{editSubmitting ? 'Saving...' : 'Save Changes'}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Pay Confirmation Modal */}
      <AnimatePresence>
        {payingTodo && (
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
              <div className="space-y-0.5">
                <h3 className="font-display text-base font-semibold">
                  Mark To-Do Paid
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  <strong>{payingTodo.name}</strong> (scheduled{' '}
                  <span className="font-mono">
                    {formatDisplayDate(
                      payingTodo.plannedDate,
                      preferences.dateFormat,
                    )}
                  </span>
                  ).
                </p>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (payInFlightRef.current || paySubmitting || !payingTodo) return;
                  const amt = Number(payAmount);
                  if (!payDate || !Number.isFinite(amt) || amt <= 0) {
                    setPayError('Enter a valid payment date and positive amount.');
                    return;
                  }
                  payInFlightRef.current = true;
                  setPaySubmitting(true);
                  setPayError(null);
                  try {
                    await onPayTodo(payingTodo.id, {
                      isPaid: true,
                      actualDate: payDate,
                      actualAmount: amt,
                    });
                    setPayingTodo(null);
                  } catch (err: unknown) {
                    setPayError(
                      err instanceof Error
                        ? err.message
                        : 'Failed to record payment',
                    );
                  } finally {
                    payInFlightRef.current = false;
                    setPaySubmitting(false);
                  }
                }}
                className="space-y-3.5 min-w-0"
              >
                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">
                    Actual Payment Date
                  </label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  />
                </div>

                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">
                    Actual Amount ({preferences.currencySymbol})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-mono tabular-nums"
                  />
                </div>

                {payError && (
                  <div className="p-2.5 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                    {payError}
                  </div>
                )}

                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={paySubmitting}
                    onClick={() => setPayingTodo(null)}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={paySubmitting}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {paySubmitting && (
                      <span className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    )}
                    <span>{paySubmitting ? 'Recording...' : 'Confirm & Sync Ledger'}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <TodoUpdateScopeModal
        open={Boolean(editingTodo && editScopePromptOpen)}
        itemName={editName.trim() || editingTodo?.name || ''}
        submitting={editSubmitting}
        activeChoice={editScopeChoice}
        onSelectScope={(scope) => void executeEditSave(scope)}
        onCancel={() => {
          if (!editSubmitting) setEditScopePromptOpen(false);
        }}
      />
    </div>
  );
}
