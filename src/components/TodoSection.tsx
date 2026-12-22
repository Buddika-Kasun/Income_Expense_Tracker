import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarClock,
  Check,
  Coins,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  Pencil,
  Plus,
  Repeat,
  Save,
  Snowflake,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { formatCurrency, formatDisplayDate, getTypeIcon } from '../lib/formatters';
import { FINPULSE_EASE } from '../lib/motion';
import { SortButton, SortValue, useTableSort } from '../lib/tableSort';
import {
  EntryFormMode,
  findDebtRepaymentType,
  getTypesForMode,
  inferEntryModeFromType,
  isDebtRepaymentType,
} from '../shared/debt';
import {
  CustomTypeItem,
  TodoFrequency,
  TodoItemRecord,
  TodoScheduleType,
  UserPreferences,
} from '../shared/types';
import { CardInfoButton } from './CardInfoButton';
import { useConfirm } from './ConfirmDialog';
import { TodoUpdateScope, TodoUpdateScopeModal } from './TodoUpdateScopeModal';

export interface CreateTodoPayload {
  name: string;
  description: string;
  plannedAmount: number;
  typeId: number;
  plannedDate: string;
  scheduleType: TodoScheduleType;
  frequency?: TodoFrequency;
  customIntervalDays?: number | null;
  repeatEndDate?: string | null;
  isFrozen: boolean;
  entryMode?: EntryFormMode;
  isDebt?: boolean;
}

export interface UpdateTodoPayload {
  name?: string;
  description?: string;
  typeId?: number;
  plannedDate?: string;
  plannedAmount?: number;
  actualDate?: string | null;
  actualAmount?: number | null;
  isFrozen?: boolean;
  updateScope?: 'THIS_ONLY' | 'THIS_AND_FUTURE';
}

export interface PayTodoPayload {
  isPaid: boolean;
  actualDate?: string;
  actualAmount?: number;
}

export interface CreateTodoResult {
  createdCount?: number;
}

interface TodoSectionProps {
  todos: TodoItemRecord[];
  types: CustomTypeItem[];
  preferences: UserPreferences;
  todayIso: string;
  defaultPlannedDate?: string;
  title?: string;
  subtitle?: string;
  emptyMessage?: string;
  infoKey?: string;
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  suppressOverdueWarnings?: boolean;
  onCreateTodo: (payload: CreateTodoPayload) => Promise<CreateTodoResult | void>;
  onUpdateTodo: (todoId: number, payload: UpdateTodoPayload) => Promise<void>;
  onPayTodo: (todoId: number, payload: PayTodoPayload) => Promise<void>;
  onDeleteTodo: (todoId: number) => Promise<void>;
  onReorderTodos?: (todoIds: number[]) => Promise<void>;
  onSelectItem?: (item: TodoItemRecord) => void;
  itemSelectTitle?: string;
  useSimpleRowNumbers?: boolean;
  defaultSortKey?: 'sortOrder' | 'plannedDate' | 'name' | 'category' | 'amount';
  defaultSortDir?: 'asc' | 'desc';
}

function diffIsoDays(earlierIso: string, laterIso: string): number {
  const [y1, m1, d1] = earlierIso.split('-').map(Number);
  const [y2, m2, d2] = laterIso.split('-').map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return 0;
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.max(0, Math.round((t2 - t1) / (1000 * 60 * 60 * 24)));
}

function formatFrequencyLabel(
  item: Pick<TodoItemRecord, 'scheduleType' | 'frequency' | 'customIntervalDays'>,
): string | null {
  if (item.scheduleType !== 'REPEAT' || !item.frequency) return null;
  switch (item.frequency) {
    case 'DAILY':
      return 'Daily';
    case 'WEEKLY':
      return 'Weekly';
    case 'MONTHLY':
      return 'Monthly';
    case 'CUSTOM':
      return item.customIntervalDays
        ? `Every ${item.customIntervalDays}d`
        : 'Custom';
    default:
      return null;
  }
}

export function TodoSection({
  todos,
  types,
  preferences,
  todayIso,
  defaultPlannedDate,
  title = 'Scheduled To-Do Items',
  subtitle,
  emptyMessage = 'No scheduled To-Do items in this view.',
  infoKey = 'todo_scheduled',
  collapsible = false,
  defaultCollapsed = false,
  isCollapsed,
  onToggleCollapse,
  suppressOverdueWarnings = false,
  onCreateTodo,
  onUpdateTodo,
  onPayTodo,
  onDeleteTodo,
  onReorderTodos,
  onSelectItem,
  itemSelectTitle,
  useSimpleRowNumbers = false,
  defaultSortKey = 'sortOrder',
  defaultSortDir = 'asc',
}: TodoSectionProps) {
  const confirm = useConfirm();
  const typeMap = useMemo(() => new Map(types.map((t) => [t.id, t])), [types]);
  const defaultTypeId = useMemo(
    () =>
      types.find((t) => t.kind === 'EXPENSE')?.id ||
      types.find((t) => t.kind === 'SAVINGS')?.id ||
      types[0]?.id ||
      0,
    [types],
  );

  const [internalCollapsed, setInternalCollapsed] = useState(defaultCollapsed);
  const collapsed = isCollapsed !== undefined ? isCollapsed : internalCollapsed;
  const handleToggleSectionCollapse = () => {
    if (onToggleCollapse) {
      onToggleCollapse();
    } else {
      setInternalCollapsed((v) => !v);
    }
  };
  const [busyTodoId, setBusyTodoId] = useState<number | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);

  // Add Modal State
  const [addOpen, setAddOpen] = useState(false);
  const [addMode, setAddMode] = useState<EntryFormMode>('EXPENSE');
  const [addName, setAddName] = useState('');
  const [addAmount, setAddAmount] = useState('');
  const [addTypeId, setAddTypeId] = useState<number>(defaultTypeId);
  const [addDescription, setAddDescription] = useState('');
  const [addPlannedDate, setAddPlannedDate] = useState(
    defaultPlannedDate || todayIso,
  );
  const [addScheduleType, setAddScheduleType] =
    useState<TodoScheduleType>('ONCE');
  const [addFrequency, setAddFrequency] = useState<TodoFrequency>('MONTHLY');
  const [addCustomDays, setAddCustomDays] = useState('14');
  const [addRepeatEndDate, setAddRepeatEndDate] = useState('');
  const [addIsFrozen, setAddIsFrozen] = useState(true);
  const [addError, setAddError] = useState<string | null>(null);
  const [addSubmitting, setAddSubmitting] = useState(false);

  // Edit Modal State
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

  // Pay Confirmation Modal State (records actual payment date & amount)
  const [payingTodo, setPayingTodo] = useState<TodoItemRecord | null>(null);
  const [payDate, setPayDate] = useState(todayIso);
  const [payAmount, setPayAmount] = useState('');
  const [payError, setPayError] = useState<string | null>(null);
  const [paySubmitting, setPaySubmitting] = useState(false);

  const actionInFlightRef = useRef(false);
  const addInFlightRef = useRef(false);
  const editInFlightRef = useRef(false);
  const payInFlightRef = useRef(false);
  const reorderInFlightRef = useRef(false);

  const [reorderingTodos, setReorderingTodos] = useState(false);
  const [draftTodoIds, setDraftTodoIds] = useState<number[] | null>(null);
  const [savingTodoOrder, setSavingTodoOrder] = useState(false);

  const todoAccessors = useMemo<Record<string, (t: TodoItemRecord) => SortValue>>(
    () => ({
      sortOrder: (t) => t.sortOrder ?? 0,
      plannedDate: (t) => (t.isPaid && t.actualDate ? t.actualDate : t.plannedDate),
      name: (t) => t.name,
      category: (t) => typeMap.get(t.typeId)?.name || 'Other',
      amount: (t) =>
        t.isPaid && t.actualAmount !== null ? t.actualAmount : t.plannedAmount,
    }),
    [typeMap],
  );

  const {
    sortedRows: sortedTodos,
    sortKey: todoSortKey,
    sortDir: todoSortDir,
    toggleSort: toggleTodoSort,
    resetSort: resetTodoSort,
  } = useTableSort(todos, todoAccessors, defaultSortKey, defaultSortDir);

  const displayedTodos = useMemo(() => {
    if (!reorderingTodos || !draftTodoIds) return sortedTodos;
    const byId = new Map(sortedTodos.map((t) => [t.id, t]));
    const ordered: TodoItemRecord[] = [];
    const seen = new Set<number>();
    for (const id of draftTodoIds) {
      const found = byId.get(id);
      if (found) {
        ordered.push(found);
        seen.add(id);
      }
    }
    for (const item of sortedTodos) {
      if (!seen.has(item.id)) ordered.push(item);
    }
    return ordered;
  }, [reorderingTodos, draftTodoIds, sortedTodos]);

  const savedTodoOrderIds = useMemo(
    () =>
      [...todos]
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id)
        .map((t) => t.id),
    [todos],
  );

  const todoOrderChanged = useMemo(
    () =>
      displayedTodos.length > 1 &&
      displayedTodos.some((t, idx) => t.id !== savedTodoOrderIds[idx]),
    [displayedTodos, savedTodoOrderIds],
  );

  const startTodoReorder = () => {
    setDraftTodoIds(displayedTodos.map((t) => t.id));
    setReorderingTodos(true);
  };

  const cancelTodoReorder = () => {
    setReorderingTodos(false);
    setDraftTodoIds(null);
  };

  const moveTodoDraft = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= displayedTodos.length) return;
    const ids = displayedTodos.map((t) => t.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(nextIdx, 0, moved);
    setDraftTodoIds(ids);
  };

  const handleSaveTodoOrder = async () => {
    if (
      !onReorderTodos ||
      reorderInFlightRef.current ||
      savingTodoOrder ||
      displayedTodos.length === 0
    ) {
      return;
    }
    reorderInFlightRef.current = true;
    setSavingTodoOrder(true);
    setNoticeMessage(null);
    try {
      await onReorderTodos(displayedTodos.map((t) => t.id));
      setReorderingTodos(false);
      setDraftTodoIds(null);
      resetTodoSort('sortOrder', 'asc');
    } catch (err: unknown) {
      setNoticeMessage(
        err instanceof Error ? err.message : 'Failed to save To-Do row order',
      );
    } finally {
      reorderInFlightRef.current = false;
      setSavingTodoOrder(false);
    }
  };

  const overdueCount = useMemo(
    () =>
      suppressOverdueWarnings
        ? 0
        : todos.filter((t) => !t.isPaid && t.plannedDate < todayIso).length,
    [todos, todayIso, suppressOverdueWarnings],
  );
  const unpaidCount = useMemo(
    () => todos.filter((t) => !t.isPaid).length,
    [todos],
  );
  const amountTotals = useMemo(() => {
    let plannedSum = 0;
    let actualSum = 0;
    let paidCount = 0;
    for (const item of todos) {
      plannedSum += item.plannedAmount;
      if (item.isPaid) {
        paidCount += 1;
        actualSum +=
          item.actualAmount !== null ? item.actualAmount : item.plannedAmount;
      }
    }
    return {
      planned: Math.round(plannedSum * 100) / 100,
      actual: Math.round(actualSum * 100) / 100,
      paidCount,
    };
  }, [todos]);

  const debtRepaymentType = useMemo(() => findDebtRepaymentType(types), [types]);
  const addRelevantTypes = useMemo(
    () => getTypesForMode(types, addMode, 'todo'),
    [types, addMode],
  );
  const editRelevantTypes = useMemo(
    () => getTypesForMode(types, editMode, 'todo', editingTodo?.typeId),
    [types, editMode, editingTodo?.typeId],
  );

  const handleSelectAddMode = (nextMode: EntryFormMode) => {
    setAddMode(nextMode);
    setAddError(null);
    const list = getTypesForMode(types, nextMode, 'todo');
    if (list.length > 0 && !list.some((t) => t.id === addTypeId)) {
      setAddTypeId(list[0].id);
    }
  };

  const handleSelectEditMode = (nextMode: EntryFormMode) => {
    setEditMode(nextMode);
    setEditError(null);
    const list = getTypesForMode(types, nextMode, 'todo', editingTodo?.typeId);
    if (list.length > 0 && !list.some((t) => t.id === editTypeId)) {
      setEditTypeId(list[0].id);
    }
  };

  const openAddModal = () => {
    setAddError(null);
    setAddMode('EXPENSE');
    setAddName('');
    setAddAmount('');
    const expTypes = getTypesForMode(types, 'EXPENSE', 'todo');
    setAddTypeId(expTypes[0]?.id || defaultTypeId);
    setAddDescription('');
    setAddPlannedDate(defaultPlannedDate || todayIso);
    setAddScheduleType('ONCE');
    setAddFrequency('MONTHLY');
    setAddCustomDays('14');
    setAddRepeatEndDate('');
    setAddIsFrozen(true);
    setAddOpen(true);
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
      description: `Mark "${item.name}" unpaid? Its linked Ledger entry will be removed and the scheduled date (${formatDisplayDate(item.plannedDate, preferences.dateFormat)}) will be restored.`,
      confirmText: 'Mark Unpaid',
      tone: 'warning',
    });
    if (!ok) return;
    actionInFlightRef.current = true;
    setBusyTodoId(item.id);
    setNoticeMessage(null);
    try {
      await onPayTodo(item.id, { isPaid: false });
    } catch (err: unknown) {
      setNoticeMessage(
        err instanceof Error ? err.message : 'Failed to mark To-Do as unpaid',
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
    setNoticeMessage(null);
    try {
      await onUpdateTodo(item.id, { isFrozen: !item.isFrozen });
    } catch (err: unknown) {
      setNoticeMessage(
        err instanceof Error ? err.message : 'Failed to update freeze status',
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
        ? `Delete "${item.name}"? Since this record is marked Paid, its linked Ledger entry will also be removed. Past and future scheduled records will not be changed.`
        : `Delete "${item.name}" (${formatDisplayDate(item.plannedDate, preferences.dateFormat)})? Only this record will be removed; past and future repeating occurrences stay untouched.`,
      confirmText: 'Delete Record',
    });
    if (!ok) return;
    actionInFlightRef.current = true;
    setBusyTodoId(item.id);
    setNoticeMessage(null);
    try {
      await onDeleteTodo(item.id);
    } catch (err: unknown) {
      setNoticeMessage(
        err instanceof Error ? err.message : 'Failed to delete To-Do record',
      );
    } finally {
      actionInFlightRef.current = false;
      setBusyTodoId(null);
    }
  };

  const selectedAddType = typeMap.get(addTypeId);

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden min-w-0">
      {/* Header */}
      <div
        role={collapsible ? 'button' : undefined}
        tabIndex={collapsible ? 0 : undefined}
        onClick={collapsible ? handleToggleSectionCollapse : undefined}
        onKeyDown={
          collapsible
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleToggleSectionCollapse();
                }
              }
            : undefined
        }
        aria-expanded={collapsible ? !collapsed : undefined}
        title={collapsible ? (collapsed ? `Show ${title}` : `Hide ${title}`) : undefined}
        className={`px-4 py-3 ${
          !collapsed || noticeMessage ? 'border-b border-slate-200 dark:border-slate-800' : ''
        } bg-slate-50/70 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-2.5 ${
          collapsible
            ? 'cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors select-none'
            : ''
        }`}
      >
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex items-center gap-1.5 font-display text-sm font-semibold text-slate-900 dark:text-white">
              <CalendarClock className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>{title}</span>
            </div>
            <CardInfoButton infoKey={infoKey} iconClassName="w-3.5 h-3.5" />
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              ({unpaidCount} unpaid / {todos.length} total)
            </span>
            {overdueCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-red-300 dark:border-red-800/70 bg-red-50 dark:bg-red-950/40 text-[11px] font-semibold text-red-700 dark:text-red-300">
                <AlertTriangle className="w-3 h-3 shrink-0" />
                <span>{overdueCount} past due</span>
              </span>
            )}
          </div>
          {subtitle && !collapsed && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!useSimpleRowNumbers && onReorderTodos && todos.length > 1 && !collapsed && (
            <>
              {todoOrderChanged && (
                <button
                  type="button"
                  disabled={savingTodoOrder}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleSaveTodoOrder();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-500/25 cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingTodoOrder ? 'Saving Order...' : 'Save Row Order'}</span>
                </button>
              )}
              <button
                type="button"
                disabled={savingTodoOrder}
                onClick={(e) => {
                  e.stopPropagation();
                  if (reorderingTodos) cancelTodoReorder();
                  else startTodoReorder();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                  reorderingTodos
                    ? 'border-amber-400/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>{reorderingTodos ? 'Cancel Reorder' : 'Reorder'}</span>
              </button>
            </>
          )}
          <button
            type="button"
            data-coach="add-todo-btn"
            onClick={(e) => {
              e.stopPropagation();
              openAddModal();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.stopPropagation();
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:opacity-95 transition-opacity cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add To-Do</span>
          </button>
          {collapsible && (
            <span className="p-1 rounded-md text-slate-500" aria-hidden="true">
              {collapsed ? (
                <EyeOff className="w-3.5 h-3.5" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
            </span>
          )}
        </div>
      </div>

      {noticeMessage && (
        <div className="px-4 py-2.5 border-b border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
          <span>{noticeMessage}</span>
          <button
            type="button"
            onClick={() => setNoticeMessage(null)}
            className="p-0.5 cursor-pointer opacity-75 hover:opacity-100"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {!collapsed && (
        <>
          {todos.length === 0 ? (
            <div className="p-8 text-center space-y-2.5">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {emptyMessage}
              </p>
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Schedule a To-Do Item</span>
              </button>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 pl-4 pr-2 font-medium w-16 whitespace-nowrap">
                        {useSimpleRowNumbers ? (
                          <span># ({displayedTodos.length})</span>
                        ) : (
                          <SortButton
                            label={`# (${displayedTodos.length})`}
                            active={todoSortKey === 'sortOrder'}
                            direction={todoSortDir}
                            onClick={() => {
                              if (!reorderingTodos) toggleTodoSort('sortOrder');
                            }}
                          />
                        )}
                      </th>
                      <th className="py-2.5 px-4 font-medium">
                        <SortButton
                          label="Pay Date"
                          active={todoSortKey === 'plannedDate'}
                          direction={todoSortDir}
                          onClick={() => {
                            if (!reorderingTodos) toggleTodoSort('plannedDate');
                          }}
                        />
                      </th>
                      <th className="py-2.5 px-4 font-medium">
                        <SortButton
                          label="Item & Details"
                          active={todoSortKey === 'name'}
                          direction={todoSortDir}
                          onClick={() => {
                            if (!reorderingTodos) toggleTodoSort('name');
                          }}
                        />
                      </th>
                      <th className="py-2.5 px-4 font-medium">
                        <SortButton
                          label="Category"
                          active={todoSortKey === 'category'}
                          direction={todoSortDir}
                          onClick={() => {
                            if (!reorderingTodos) toggleTodoSort('category');
                          }}
                        />
                      </th>
                      <th className="py-2.5 px-4 font-medium text-right">
                        <SortButton
                          label="Amount"
                          align="right"
                          active={todoSortKey === 'amount'}
                          direction={todoSortDir}
                          onClick={() => {
                            if (!reorderingTodos) toggleTodoSort('amount');
                          }}
                        />
                      </th>
                      <th className="py-2.5 px-4 font-medium text-center">Budget Freeze</th>
                      <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-sm">
                    {displayedTodos.map((item, idx) => {
                      const t = typeMap.get(item.typeId);
                      const Icon = getTypeIcon(t?.icon || 'Tag');
                      const displayDate =
                        item.isPaid && item.actualDate
                          ? item.actualDate
                          : item.plannedDate;
                      const displayAmount =
                        item.isPaid && item.actualAmount !== null
                          ? item.actualAmount
                          : item.plannedAmount;
                      const isOverdue =
                        !suppressOverdueWarnings &&
                        !item.isPaid &&
                        item.plannedDate < todayIso;
                      const overdueDays = isOverdue
                        ? diffIsoDays(item.plannedDate, todayIso)
                        : 0;
                      const freqLabel = formatFrequencyLabel(item);
                      const isBusy = busyTodoId === item.id;
                      const dateChanged =
                        item.isPaid &&
                        item.actualDate &&
                        item.actualDate !== item.plannedDate;
                      const amountChanged =
                        item.isPaid &&
                        item.actualAmount !== null &&
                        Math.abs(item.actualAmount - item.plannedAmount) >= 0.01;
                      const savedRowNo =
                        item.sortOrder && item.sortOrder > 0 ? item.sortOrder : idx + 1;

                      return (
                        <tr
                          key={item.id}
                          className={`transition-colors ${
                            isOverdue
                              ? 'bg-red-50/45 dark:bg-red-950/15 hover:bg-red-50/80 dark:hover:bg-red-950/25'
                              : item.isPaid
                                ? 'bg-emerald-50/25 dark:bg-emerald-950/10 hover:bg-slate-50 dark:hover:bg-slate-800/30'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                          }`}
                        >
                          <td className="py-2.5 pl-4 pr-2 font-mono text-xs tabular-nums align-top text-slate-400">
                            {useSimpleRowNumbers ? (
                              idx + 1
                            ) : reorderingTodos ? (
                              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                {idx + 1}
                              </span>
                            ) : (
                              savedRowNo
                            )}
                          </td>
                          <td className="py-2.5 px-4 whitespace-nowrap align-top">
                            <div className="font-mono text-xs tabular-nums font-medium text-slate-800 dark:text-slate-200">
                              {formatDisplayDate(
                                displayDate,
                                preferences.dateFormat,
                              )}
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
                            {isOverdue && (
                              <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-950/60 text-[10px] font-semibold text-red-700 dark:text-red-300">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                <span>
                                  {overdueDays === 0
                                    ? 'Past due'
                                    : `${overdueDays}d overdue`}
                                </span>
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-4 align-top">
                            <div className="flex items-center gap-2 flex-wrap">
                              {onSelectItem ? (
                                <button
                                  type="button"
                                  onClick={() => onSelectItem(item)}
                                  title={itemSelectTitle}
                                  className={`group inline-flex items-center gap-1 font-medium text-left cursor-pointer hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors ${
                                    item.isPaid
                                      ? 'text-slate-600 dark:text-slate-300'
                                      : 'text-slate-900 dark:text-slate-100'
                                  }`}
                                >
                                  <span>{item.name}</span>
                                  <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                                </button>
                              ) : (
                                <span
                                  className={`font-medium ${
                                    item.isPaid
                                      ? 'text-slate-600 dark:text-slate-300'
                                      : 'text-slate-900 dark:text-slate-100'
                                  }`}
                                >
                                  {item.name}
                                </span>
                              )}
                              {isDebtRepaymentType(t) && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                  <Coins className="w-2.5 h-2.5" />
                                  <span>Debt Repay</span>
                                </span>
                              )}
                              {item.cycleId === null && !item.isPaid && (
                                <span
                                  title="Scheduled beyond existing cycles — will auto-link once that cycle is created"
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-medium text-slate-600 dark:text-slate-300"
                                >
                                  Next cycle
                                </span>
                              )}
                              {freqLabel && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                                  <Repeat className="w-2.5 h-2.5" />
                                  <span>{freqLabel}</span>
                                </span>
                              )}
                              {item.isPaid && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                  <Check className="w-2.5 h-2.5" />
                                  <span>Paid · Synced</span>
                                </span>
                              )}
                            </div>
                            {item.description && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                                {item.description}
                              </p>
                            )}
                          </td>

                          <td className="py-2.5 px-4 text-xs whitespace-nowrap align-top">
                            <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                              <Icon
                                className="w-3.5 h-3.5 shrink-0"
                                style={{ color: t?.color || '#64748b' }}
                              />
                              <span>{t?.name || 'Other'}</span>
                            </span>
                          </td>

                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap align-top">
                            <div
                              className={
                                t?.kind === 'INCOME'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : t?.kind === 'SAVINGS'
                                    ? 'text-sky-600 dark:text-sky-400'
                                    : 'text-slate-900 dark:text-slate-100'
                              }
                            >
                              {formatCurrency(displayAmount, preferences)}
                            </div>
                            {amountChanged && (
                              <div className="text-[10px] text-slate-400 font-normal">
                                Plan: {formatCurrency(item.plannedAmount, preferences)}
                              </div>
                            )}
                          </td>

                          <td className="py-2.5 px-4 text-center whitespace-nowrap align-top">
                            <button
                              type="button"
                              disabled={busyTodoId !== null}
                              onClick={() => handleToggleFreeze(item)}
                              title={
                                item.isFrozen
                                  ? 'Frozen: reserved out of Smart Daily Budget Limit (click to unfreeze)'
                                  : 'Not frozen: uses Smart Daily Budget Limit (click to freeze)'
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                                item.isFrozen
                                  ? 'border-sky-400/50 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:border-slate-400'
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

                          <td className="py-2.5 px-4 text-right whitespace-nowrap align-top">
                            {reorderingTodos ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={idx === 0 || savingTodoOrder}
                                  onClick={() => moveTodoDraft(idx, -1)}
                                  aria-label={`Move ${item.name} up`}
                                  className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-35"
                                >
                                  <ArrowUp className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === displayedTodos.length - 1 || savingTodoOrder}
                                  onClick={() => moveTodoDraft(idx, 1)}
                                  aria-label={`Move ${item.name} down`}
                                  className="p-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-35"
                                >
                                  <ArrowDown className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                {item.isPaid ? (
                                  <button
                                    type="button"
                                    disabled={busyTodoId !== null}
                                    onClick={() => handleUnpay(item)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 text-xs font-medium hover:opacity-90 cursor-pointer disabled:opacity-50"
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
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:opacity-95 cursor-pointer disabled:opacity-50"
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
                                  title="Edit this record only"
                                  className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer disabled:opacity-50"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={busyTodoId !== null}
                                  onClick={() => handleDelete(item)}
                                  aria-label={`Delete ${item.name}`}
                                  title="Delete this record only"
                                  className="p-1.5 rounded-md text-slate-500 hover:text-red-500 cursor-pointer disabled:opacity-50"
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
                    <tr className="border-t-2 border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs">
                      <td
                        colSpan={4}
                        className="py-3 px-4 font-semibold text-slate-700 dark:text-slate-200"
                      >
                        <span>
                          Total ({todos.length}{' '}
                          {todos.length === 1 ? 'item' : 'items'})
                        </span>
                        <span className="ml-2 font-mono text-[11px] font-normal text-slate-500 dark:text-slate-400">
                          {amountTotals.paidCount}/{todos.length} paid
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="space-y-0.5">
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Planned:{' '}
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {formatCurrency(amountTotals.planned, preferences)}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            Actual:{' '}
                            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                              {formatCurrency(amountTotals.actual, preferences)}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td colSpan={2} />
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
                {displayedTodos.map((item, idx) => {
                  const t = typeMap.get(item.typeId);
                  const Icon = getTypeIcon(t?.icon || 'Tag');
                  const displayDate =
                    item.isPaid && item.actualDate
                      ? item.actualDate
                      : item.plannedDate;
                  const displayAmount =
                    item.isPaid && item.actualAmount !== null
                      ? item.actualAmount
                      : item.plannedAmount;
                  const isOverdue =
                    !suppressOverdueWarnings &&
                    !item.isPaid &&
                    item.plannedDate < todayIso;
                  const overdueDays = isOverdue
                    ? diffIsoDays(item.plannedDate, todayIso)
                    : 0;
                  const freqLabel = formatFrequencyLabel(item);
                  const isBusy = busyTodoId === item.id;
                  const dateChanged =
                    item.isPaid &&
                    item.actualDate &&
                    item.actualDate !== item.plannedDate;
                  const amountChanged =
                    item.isPaid &&
                    item.actualAmount !== null &&
                    Math.abs(item.actualAmount - item.plannedAmount) >= 0.01;
                  const savedRowNo =
                    item.sortOrder && item.sortOrder > 0 ? item.sortOrder : idx + 1;

                  return (
                    <div
                      key={item.id}
                      className={`p-4 space-y-2.5 ${
                        isOverdue
                          ? 'bg-red-50/45 dark:bg-red-950/15'
                          : item.isPaid
                            ? 'bg-emerald-50/25 dark:bg-emerald-950/10'
                            : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`font-mono text-xs tabular-nums ${!useSimpleRowNumbers && reorderingTodos ? 'font-semibold text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}>
                              #{useSimpleRowNumbers || reorderingTodos ? idx + 1 : savedRowNo}
                            </span>
                            {onSelectItem ? (
                              <button
                                type="button"
                                onClick={() => onSelectItem(item)}
                                title={itemSelectTitle}
                                className="inline-flex items-center gap-1 font-medium text-sm text-left text-slate-900 dark:text-slate-100 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
                              >
                                <span>{item.name}</span>
                                <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                              </button>
                            ) : (
                              <span className="font-medium text-sm text-slate-900 dark:text-slate-100">
                                {item.name}
                              </span>
                            )}
                            {isDebtRepaymentType(t) && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/15 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                                <Coins className="w-2.5 h-2.5" />
                                <span>Debt Repay</span>
                              </span>
                            )}
                            {item.cycleId === null && !item.isPaid && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                                Next cycle
                              </span>
                            )}
                            {freqLabel && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                                <Repeat className="w-2.5 h-2.5" />
                                <span>{freqLabel}</span>
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-mono tabular-nums">
                              {formatDisplayDate(
                                displayDate,
                                preferences.dateFormat,
                              )}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <Icon
                                className="w-3 h-3 shrink-0"
                                style={{ color: t?.color || '#64748b' }}
                              />
                              <span style={{ color: t?.color }}>
                                {t?.name || 'Other'}
                              </span>
                            </span>
                          </div>
                          {dateChanged && (
                            <div className="text-[11px] font-mono text-slate-400">
                              Scheduled:{' '}
                              {formatDisplayDate(
                                item.plannedDate,
                                preferences.dateFormat,
                              )}
                            </div>
                          )}
                          {item.description && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {item.description}
                            </p>
                          )}
                        </div>

                        <div className="text-right shrink-0 space-y-1">
                          <div className="font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                            {formatCurrency(displayAmount, preferences)}
                          </div>
                          {amountChanged && (
                            <div className="text-[10px] font-mono text-slate-400">
                              Plan: {formatCurrency(item.plannedAmount, preferences)}
                            </div>
                          )}
                          {isOverdue && (
                            <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-950/60 text-[10px] font-semibold text-red-700 dark:text-red-300">
                              <AlertTriangle className="w-2.5 h-2.5" />
                              <span>{overdueDays}d overdue</span>
                            </div>
                          )}
                          {item.isPaid && (
                            <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                              <Check className="w-2.5 h-2.5" />
                              <span>Paid</span>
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

                        {reorderingTodos ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={idx === 0 || savingTodoOrder}
                              onClick={() => moveTodoDraft(idx, -1)}
                              aria-label={`Move ${item.name} up`}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer disabled:opacity-35"
                            >
                              <ArrowUp className="w-3 h-3" />
                              <span>Up</span>
                            </button>
                            <button
                              type="button"
                              disabled={idx === displayedTodos.length - 1 || savingTodoOrder}
                              onClick={() => moveTodoDraft(idx, 1)}
                              aria-label={`Move ${item.name} down`}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 cursor-pointer disabled:opacity-35"
                            >
                              <ArrowDown className="w-3 h-3" />
                              <span>Down</span>
                            </button>
                          </div>
                        ) : (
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
                        )}
                      </div>
                    </div>
                  );
                })}
                <div className="px-4 py-3 bg-slate-50/70 dark:bg-slate-900/50 flex items-center justify-between gap-3 text-xs">
                  <div className="font-semibold text-slate-700 dark:text-slate-200">
                    Total ({amountTotals.paidCount}/{todos.length} paid)
                  </div>
                  <div className="text-right font-mono tabular-nums space-y-0.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Planned:{' '}
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {formatCurrency(amountTotals.planned, preferences)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Actual:{' '}
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(amountTotals.actual, preferences)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {/* Add To-Do Modal */}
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
              data-coach="todo-modal"
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 8 }}
              transition={{ duration: 0.18, ease: FINPULSE_EASE }}
              className="w-full max-w-md max-h-[90vh] overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-4 shadow-xl"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-semibold">
                  Schedule To-Do Payment
                </h3>
                <button
                  type="button"
                  disabled={addSubmitting}
                  onClick={() => setAddOpen(false)}
                  aria-label="Close modal"
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer disabled:opacity-50"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (addInFlightRef.current || addSubmitting) return;
                  const amt = Number(addAmount);
                  if (!addName.trim() || !Number.isFinite(amt) || amt <= 0) {
                    setAddError('Enter a valid name and positive amount.');
                    return;
                  }
                  if (!addPlannedDate) {
                    setAddError('Select an expected pay date.');
                    return;
                  }
                  const resolvedAddTypeId =
                    addMode === 'DEBT' ? (debtRepaymentType?.id || addTypeId) : addTypeId;
                  if (addMode !== 'DEBT' && !resolvedAddTypeId) {
                    setAddError('Select a category.');
                    return;
                  }
                  if (addScheduleType === 'REPEAT' && addFrequency === 'CUSTOM') {
                    const days = Math.floor(Number(addCustomDays));
                    if (!Number.isFinite(days) || days < 1 || days > 3650) {
                      setAddError('Custom interval days must be between 1 and 3650.');
                      return;
                    }
                  }
                  if (
                    addScheduleType === 'REPEAT' &&
                    addRepeatEndDate &&
                    addRepeatEndDate < addPlannedDate
                  ) {
                    setAddError(
                      'Repeat end date cannot be earlier than the expected pay date.',
                    );
                    return;
                  }

                  addInFlightRef.current = true;
                  setAddSubmitting(true);
                  setAddError(null);
                  try {
                    const res = await onCreateTodo({
                      name: addName.trim(),
                      description: addDescription.trim(),
                      plannedAmount: amt,
                      typeId: resolvedAddTypeId,
                      plannedDate: addPlannedDate,
                      scheduleType: addScheduleType,
                      frequency:
                        addScheduleType === 'REPEAT' ? addFrequency : undefined,
                      customIntervalDays:
                        addScheduleType === 'REPEAT' && addFrequency === 'CUSTOM'
                          ? Math.floor(Number(addCustomDays))
                          : null,
                      repeatEndDate:
                        addScheduleType === 'REPEAT' && addRepeatEndDate
                          ? addRepeatEndDate
                          : null,
                      isFrozen: addIsFrozen,
                      entryMode: addMode,
                      isDebt: addMode === 'DEBT',
                    });
                    if (
                      addScheduleType === 'REPEAT' &&
                      res &&
                      typeof res.createdCount === 'number' &&
                      res.createdCount === 0
                    ) {
                      setNoticeMessage(
                        `Saved repeating rule "${addName.trim()}". No existing pay cycle covers those dates yet — occurrences will generate automatically as soon as a covering cycle is created.`,
                      );
                    }
                    setAddOpen(false);
                  } catch (err: unknown) {
                    setAddError(
                      err instanceof Error
                        ? err.message
                        : 'Failed to create To-Do item',
                    );
                  } finally {
                    addInFlightRef.current = false;
                    setAddSubmitting(false);
                  }
                }}
                className="space-y-3.5 min-w-0"
              >
                {/* Top 3 filter buttons: Income, Expense (default), Debt */}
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
                      const active = addMode === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => handleSelectAddMode(opt.value)}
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
                    value={addName}
                    onChange={(e) => setAddName(e.target.value)}
                    placeholder={
                      addMode === 'DEBT'
                        ? 'e.g., Repay Friend Loan, Credit Card Due, Loan EMI'
                        : addMode === 'INCOME'
                          ? 'e.g., Client Retainer, Expected Bonus'
                          : 'e.g., Internet Bill, House Rent, Gym'
                    }
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                  <div className="space-y-1 min-w-0">
                    <label className="block text-xs font-medium text-slate-500">
                      Amount ({preferences.currencySymbol})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={addAmount}
                      onChange={(e) => setAddAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <label className="block text-xs font-medium text-slate-500">
                      {addMode === 'DEBT' ? 'Expected Repay Date' : 'Expected Pay Date'}
                    </label>
                    <input
                      type="date"
                      required
                      value={addPlannedDate}
                      onChange={(e) => setAddPlannedDate(e.target.value)}
                      className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                    />
                  </div>
                </div>

                <div data-coach="todo-repeat-section" className="space-y-3.5 min-w-0">
                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">
                    Category
                  </label>
                  {addMode === 'DEBT' ? (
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
                      value={addTypeId}
                      onChange={(e) => setAddTypeId(Number(e.target.value))}
                      className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                    >
                      {addRelevantTypes.map((t) => (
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
                    value={addDescription}
                    onChange={(e) => setAddDescription(e.target.value)}
                    placeholder="Account number, reminder, or note"
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  />
                </div>

                {/* Once vs Repeat */}
                <div className="space-y-1.5 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">
                    Schedule
                  </label>
                  <div className="grid grid-cols-2 gap-2 min-w-0">
                    {(
                      [
                        { value: 'ONCE', label: 'Once' },
                        { value: 'REPEAT', label: 'Repeat' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setAddScheduleType(opt.value)}
                        className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                          addScheduleType === opt.value
                            ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {addScheduleType === 'REPEAT' && (
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-3 min-w-0">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                      <div className="space-y-1 min-w-0">
                        <label className="block text-xs font-medium text-slate-500">
                          Repeat Frequency
                        </label>
                        <select
                          value={addFrequency}
                          onChange={(e) =>
                            setAddFrequency(e.target.value as TodoFrequency)
                          }
                          className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm"
                        >
                          <option value="DAILY">Daily</option>
                          <option value="WEEKLY">Weekly</option>
                          <option value="MONTHLY">Monthly</option>
                          <option value="CUSTOM">Custom Days</option>
                        </select>
                      </div>

                      {addFrequency === 'CUSTOM' ? (
                        <div className="space-y-1 min-w-0">
                          <label className="block text-xs font-medium text-slate-500">
                            Every N Days
                          </label>
                          <input
                            type="number"
                            min="1"
                            max="3650"
                            required
                            value={addCustomDays}
                            onChange={(e) => setAddCustomDays(e.target.value)}
                            className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm font-mono tabular-nums"
                          />
                        </div>
                      ) : (
                        <div className="space-y-1 min-w-0">
                          <label className="block text-xs font-medium text-slate-500">
                            Repeat End Date (Optional)
                          </label>
                          <input
                            type="date"
                            value={addRepeatEndDate}
                            min={addPlannedDate}
                            onChange={(e) =>
                              setAddRepeatEndDate(e.target.value)
                            }
                            className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm"
                          />
                        </div>
                      )}
                    </div>

                    {addFrequency === 'CUSTOM' && (
                      <div className="space-y-1 min-w-0">
                        <label className="block text-xs font-medium text-slate-500">
                          Repeat End Date (Optional)
                        </label>
                        <input
                          type="date"
                          value={addRepeatEndDate}
                          min={addPlannedDate}
                          onChange={(e) => setAddRepeatEndDate(e.target.value)}
                          className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm"
                        />
                      </div>
                    )}

                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Next records are only created when a pay cycle exists for
                      those dates.
                    </p>
                  </div>
                )}

                {/* Freeze toggle */}
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-sky-50/50 dark:bg-sky-950/20 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={addIsFrozen}
                    onChange={(e) => setAddIsFrozen(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 dark:border-slate-700 accent-sky-500 cursor-pointer shrink-0"
                  />
                  <div className="space-y-0.5 text-xs">
                    <div className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                      <Snowflake className="w-3.5 h-3.5 text-sky-500" />
                      <span>Freeze amount from Smart Budget Limit</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {selectedAddType?.kind === 'INCOME'
                        ? 'Income items do not reduce your budget pool.'
                        : 'Reserves this amount out of your cycle Safe Pool so paying it will not eat your daily spending allowance.'}
                    </p>
                  </div>
                </label>
                </div>

                {addError && (
                  <div className="p-2.5 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                    {addError}
                  </div>
                )}

                <div className="flex flex-wrap justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={addSubmitting}
                    onClick={() => setAddOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    data-coach="todo-submit-btn"
                    disabled={addSubmitting}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {addSubmitting && (
                      <span className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    )}
                    <span>{addSubmitting ? 'Saving...' : 'Save To-Do'}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Edit Single To-Do Record Modal */}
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
                    ? 'After clicking Save Changes, choose whether to update only this item or this and all future items.'
                    : 'Changes apply only to this To-Do record.'}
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
                    description: `Update "${editName.trim()}"? Changes apply only to this single record.`,
                    confirmText: 'Save Changes',
                    tone: 'warning',
                  });
                  if (!ok) return;
                  await executeEditSave('THIS_ONLY');
                }}
                className="space-y-3.5 min-w-0"
              >
                {/* Top 3 filter buttons: Income, Expense, Debt */}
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

      {/* Pay Confirmation Modal (Actual Date & Amount) */}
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
                  ). Unpaying later automatically restores this scheduled date.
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
                    <span>
                      {paySubmitting ? 'Recording...' : 'Confirm & Sync Ledger'}
                    </span>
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
    </section>
  );
}
