import {
  AlertTriangle,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ListChecks,
  Pencil,
  Repeat,
  Snowflake,
  StopCircle,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { formatCurrency, formatDisplayDate, getTypeIcon } from '../lib/formatters';
import {
  BillingCycleItem,
  CustomTypeItem,
  ImportBatchItem,
  MatrixPayload,
  TodoItemRecord,
  TodoScheduleItem,
  UpdateTodoSchedulePayload,
  UserPreferences,
} from '../shared/types';
import { CardInfoButton } from './CardInfoButton';
import { useConfirm } from './ConfirmDialog';
import { EditTodoScheduleModal } from './EditTodoScheduleModal';
import { MatrixItemDetailView } from './MatrixItemDetailView';
import { MatrixView } from './MatrixView';
import { TodoDetailTarget, TodoItemDetailView } from './TodoItemDetailView';
import {
  CreateTodoPayload,
  CreateTodoResult,
  PayTodoPayload,
  TodoSection,
  UpdateTodoPayload,
} from './TodoSection';

interface TodoWorkspaceViewProps {
  todos: TodoItemRecord[];
  todoSchedules: TodoScheduleItem[];
  cycles: BillingCycleItem[];
  todayIso: string;
  types: CustomTypeItem[];
  preferences: UserPreferences;
  todoDetailTarget: TodoDetailTarget | null;
  onSelectTodoDetail: (target: TodoDetailTarget | null) => void;
  onCreateTodo: (payload: CreateTodoPayload) => Promise<CreateTodoResult | void>;
  onUpdateTodo: (todoId: number, payload: UpdateTodoPayload) => Promise<void>;
  onPayTodo: (todoId: number, payload: PayTodoPayload) => Promise<void>;
  onDeleteTodo: (todoId: number) => Promise<void>;
  onReorderTodos?: (todoIds: number[]) => Promise<void>;
  onUpdateTodoSchedule: (
    scheduleId: number,
    payload: UpdateTodoSchedulePayload,
  ) => Promise<void>;
  onStopTodoSchedule: (scheduleId: number, deleteUnpaid: boolean) => Promise<void>;
  // Recurring Matrix props
  matrix: MatrixPayload;
  matrixDetailItemId: number | null;
  onSelectMatrixDetailItem: (id: number | null) => void;
  onToggleCheckoff: (
    itemId: number,
    monthKey: string,
    isPaid: boolean,
    actualAmount: number | null,
    isSkipped?: boolean,
  ) => Promise<void>;
  onAddMonth: (monthKey?: string) => Promise<void>;
  onRemoveMonth: (monthKey: string) => Promise<void>;
  onCreateMatrixItem: (payload: {
    name: string;
    plannedValue: number;
    typeId: number;
  }) => Promise<void>;
  onUpdateMatrixItem: (
    itemId: number,
    payload: {
      name?: string;
      plannedValue?: number;
      isActive?: boolean;
      typeId?: number;
    },
  ) => Promise<void>;
  onDeleteMatrixItem: (itemId: number) => Promise<void>;
  onBulkDeleteMatrixItems: (itemIds: number[]) => Promise<void>;
  onReorderMatrix?: (itemIds: number[]) => Promise<void>;
  onOpenImporter: () => void;
  latestImportBatch?: ImportBatchItem | null;
  onUndoImport?: (batchId: number) => Promise<void>;
  undoingImport?: boolean;
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonthHeading(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function describeScheduleRule(s: TodoScheduleItem): string {
  const freq =
    s.frequency === 'DAILY'
      ? 'Daily'
      : s.frequency === 'WEEKLY'
        ? 'Weekly'
        : s.frequency === 'MONTHLY'
          ? 'Monthly'
          : s.frequency === 'CUSTOM'
            ? `Every ${s.customIntervalDays || 1} days`
            : 'Repeating';
  return freq;
}

export function TodoWorkspaceView({
  todos,
  todoSchedules,
  cycles,
  todayIso,
  types,
  preferences,
  todoDetailTarget,
  onSelectTodoDetail,
  onCreateTodo,
  onUpdateTodo,
  onPayTodo,
  onDeleteTodo,
  onReorderTodos,
  onUpdateTodoSchedule,
  onStopTodoSchedule,
  matrix,
  matrixDetailItemId,
  onSelectMatrixDetailItem,
  onToggleCheckoff,
  onAddMonth,
  onRemoveMonth,
  onCreateMatrixItem,
  onUpdateMatrixItem,
  onDeleteMatrixItem,
  onBulkDeleteMatrixItems,
  onReorderMatrix,
  onOpenImporter,
  latestImportBatch,
  onUndoImport,
  undoingImport,
}: TodoWorkspaceViewProps) {
  const confirm = useConfirm();
  const currentMonth = todayIso.slice(0, 7);

  const [subTab, setSubTab] = useState<'scheduled' | 'matrix'>('scheduled');
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonth);
  const [showAllMonths, setShowAllMonths] = useState(false);
  const [rulesExpanded, setRulesExpanded] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<TodoScheduleItem | null>(
    null,
  );
  const [stoppingScheduleId, setStoppingScheduleId] = useState<number | null>(null);
  const stopInFlightRef = useRef(false);

  const typeMap = useMemo(() => new Map(types.map((t) => [t.id, t])), [types]);

  const monthFilteredTodos = useMemo(() => {
    if (showAllMonths) return todos;
    return todos.filter((item) => {
      const displayDate =
        item.isPaid && item.actualDate ? item.actualDate : item.plannedDate;
      return displayDate.startsWith(selectedMonth);
    });
  }, [todos, selectedMonth, showAllMonths]);

  const overdueElsewhere = useMemo(() => {
    if (showAllMonths) return [];
    return todos.filter((item) => {
      if (item.isPaid || item.plannedDate >= todayIso) return false;
      const displayDate = item.plannedDate;
      return !displayDate.startsWith(selectedMonth);
    });
  }, [todos, selectedMonth, showAllMonths, todayIso]);

  const stats = useMemo(() => {
    let total = 0;
    let paid = 0;
    let unpaid = 0;
    let frozenReserved = 0;
    let overdueCount = 0;
    for (const item of monthFilteredTodos) {
      const amt =
        item.isPaid && item.actualAmount !== null
          ? item.actualAmount
          : item.plannedAmount;
      const kind = typeMap.get(item.typeId)?.kind || 'EXPENSE';
      total += amt;
      if (item.isPaid) {
        paid += amt;
      } else {
        unpaid += amt;
        if (item.plannedDate < todayIso) overdueCount += 1;
      }
      if (item.isFrozen && kind !== 'INCOME') {
        frozenReserved += amt;
      }
    }
    return { total, paid, unpaid, frozenReserved, overdueCount };
  }, [monthFilteredTodos, typeMap, todayIso]);

  const activeSchedules = useMemo(
    () => todoSchedules.filter((s) => s.isActive),
    [todoSchedules],
  );

  const visibleSchedules = useMemo(() => {
    if (showAllMonths) return activeSchedules;
    return activeSchedules.filter(
      (s) =>
        s.startDate.slice(0, 7) <= selectedMonth ||
        todos.some(
          (t) =>
            t.scheduleId === s.id && t.plannedDate.slice(0, 7) === selectedMonth,
        ),
    );
  }, [activeSchedules, showAllMonths, selectedMonth, todos]);

  const defaultAddDate =
    selectedMonth === currentMonth ? todayIso : `${selectedMonth}-01`;

  const handleStopRule = async (sched: TodoScheduleItem) => {
    if (stopInFlightRef.current || stoppingScheduleId !== null) return;
    const deleteUnpaid = await confirm({
      title: `Stop "${sched.name}" Repeat Rule?`,
      description:
        'Choose whether to also remove unpaid upcoming items created by this repeating schedule, or stop future generation only.',
      confirmText: 'Stop & Delete Unpaid',
      cancelText: 'Cancel',
    });
    if (!deleteUnpaid) return;
    stopInFlightRef.current = true;
    setStoppingScheduleId(sched.id);
    try {
      await onStopTodoSchedule(sched.id, true);
    } finally {
      stopInFlightRef.current = false;
      setStoppingScheduleId(null);
    }
  };

  return (
    <div className="space-y-5 min-w-0">
      {/* Top Sub-View Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h1 className="font-display text-lg sm:text-xl font-semibold text-slate-900 dark:text-white">
            To-Do Planner &amp; Obligations
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Schedule cycle-linked bills &amp; recurring payments with Smart Budget
            freeze, or manage your monthly checkoff matrix.
          </p>
        </div>

        {/*<div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setSubTab('scheduled')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'scheduled'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>Scheduled To-Do</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('matrix')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              subTab === 'matrix'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>Recurring Matrix</span>
          </button>
        </div>*/}
      </div>

      {subTab === 'scheduled' && todoDetailTarget !== null ? (
        <TodoItemDetailView
          target={todoDetailTarget}
          todos={todos}
          todoSchedules={todoSchedules}
          cycles={cycles}
          types={types}
          preferences={preferences}
          todayIso={todayIso}
          onBack={() => onSelectTodoDetail(null)}
          onUpdateTodo={onUpdateTodo}
          onPayTodo={onPayTodo}
          onDeleteTodo={onDeleteTodo}
          onEditSchedule={(sched) => setEditingSchedule(sched)}
        />
      ) : subTab === 'scheduled' ? (
        <div className="space-y-4 min-w-0">
          {/* Month Selector Bar (starts at current month; single inline row on md+ screens, flex-wrap on mobile) */}
          <div data-coach="todo-month-bar" className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] flex flex-wrap md:flex-nowrap items-center justify-between gap-2.5 min-w-0">
            <div className="flex flex-wrap md:flex-nowrap items-center gap-2 min-w-0 w-full md:w-auto">
              <button
                type="button"
                onClick={() => {
                  setShowAllMonths(false);
                  setSelectedMonth((m) => shiftMonthKey(m, -1));
                }}
                aria-label="Previous month"
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => {
                  if (e.target.value) {
                    setShowAllMonths(false);
                    setSelectedMonth(e.target.value);
                  }
                }}
                aria-label="Filter To-Do items by month"
                className="min-w-0 max-w-full flex-1 sm:flex-initial md:w-auto px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-medium"
              />

              <button
                type="button"
                onClick={() => {
                  setShowAllMonths(false);
                  setSelectedMonth((m) => shiftMonthKey(m, 1));
                }}
                aria-label="Next month"
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              {(selectedMonth !== currentMonth || showAllMonths) && (
                <button
                  type="button"
                  onClick={() => {
                    setShowAllMonths(false);
                    setSelectedMonth(currentMonth);
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer whitespace-nowrap shrink-0"
                >
                  This Month
                </button>
              )}
            </div>

            <div className="flex flex-wrap md:flex-nowrap items-center gap-2 w-full sm:w-auto shrink-0">
              <button
                type="button"
                onClick={() => setShowAllMonths((v) => !v)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  showAllMonths
                    ? 'border-emerald-500 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {showAllMonths ? 'Showing All Months' : 'All Months'}
              </button>
            </div>
          </div>

          {/* Overdue items in another month banner */}
          {overdueElsewhere.length > 0 && (
            <div className="p-3 rounded-xl border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  You have{' '}
                  <strong className="font-mono">{overdueElsewhere.length}</strong>{' '}
                  past-due unpaid To-Do{' '}
                  {overdueElsewhere.length === 1 ? 'item' : 'items'} in an
                  earlier month.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowAllMonths(true)}
                className="px-2.5 py-1 rounded-md bg-amber-600 text-white font-semibold cursor-pointer whitespace-nowrap"
              >
                View All Months
              </button>
            </div>
          )}

          {/* Month Summary Tiles */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {showAllMonths
                    ? 'All Scheduled'
                    : `${formatMonthHeading(selectedMonth)} Total`}
                </span>
                <CardInfoButton infoKey="todo_scheduled" iconClassName="w-3 h-3" />
              </div>
              <div className="font-mono text-lg sm:text-xl font-bold tabular-nums mt-1">
                {formatCurrency(stats.total, preferences)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Paid &amp; Synced
              </div>
              <div className="font-mono text-lg sm:text-xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {formatCurrency(stats.paid, preferences)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Unpaid Pending
              </div>
              <div className="font-mono text-lg sm:text-xl font-bold tabular-nums text-amber-600 dark:text-amber-400 mt-1">
                {formatCurrency(stats.unpaid, preferences)}
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]">
              <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                <Snowflake className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                <span>Frozen Reserved</span>
              </div>
              <div className="font-mono text-lg sm:text-xl font-bold tabular-nums text-sky-600 dark:text-sky-400 mt-1">
                {formatCurrency(stats.frozenReserved, preferences)}
              </div>
            </div>
          </div>

          {/* Main Month / All-Months To-Do List */}
          <div data-coach="todo-list-section" className="min-w-0">
          <TodoSection
            todos={monthFilteredTodos}
            types={types}
            preferences={preferences}
            todayIso={todayIso}
            defaultPlannedDate={defaultAddDate}
            title={
              showAllMonths
                ? 'All Scheduled To-Do Items'
                : `${formatMonthHeading(selectedMonth)} To-Do Items`
            }
            subtitle="Pay records an actual date & syncs to Ledger. Unpay restores the planned schedule date. Freeze reserves funds out of your Smart Budget Limit."
            emptyMessage={
              showAllMonths
                ? 'No scheduled To-Do items yet.'
                : `No To-Do items scheduled for ${formatMonthHeading(selectedMonth)}.`
            }
            onCreateTodo={onCreateTodo}
            onUpdateTodo={onUpdateTodo}
            onPayTodo={onPayTodo}
            onDeleteTodo={onDeleteTodo}
            onReorderTodos={onReorderTodos}
            onSelectItem={(item) =>
              onSelectTodoDetail({
                itemId: item.id,
                scheduleId: item.scheduleId,
                name: item.name,
                typeId: item.typeId,
              })
            }
          />
          </div>

          {/* Main Repeating Schedules */}
          {visibleSchedules.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
              <button
                type="button"
                onClick={() => setRulesExpanded((v) => !v)}
                className="w-full px-4 py-3 bg-slate-50/70 dark:bg-slate-900/60 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Repeat className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="font-display text-sm font-semibold">
                    Main Repeating Schedules ({visibleSchedules.length})
                  </span>
                </div>
                {rulesExpanded ? (
                  <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </button>

              {rulesExpanded && (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {visibleSchedules.map((sched) => {
                    const t = typeMap.get(sched.typeId);
                    const Icon = getTypeIcon(t?.icon || 'Tag');
                    const firstLinkedItem = todos.find(
                      (item) => item.scheduleId === sched.id,
                    );
                    return (
                      <div
                        key={sched.id}
                        className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            {firstLinkedItem ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onSelectTodoDetail({
                                    itemId: firstLinkedItem.id,
                                    scheduleId: sched.id,
                                    name: sched.name,
                                    typeId: sched.typeId,
                                  })
                                }
                                className="font-semibold text-sm text-slate-900 dark:text-slate-100 hover:text-emerald-600 dark:hover:text-emerald-400 text-left cursor-pointer"
                              >
                                {sched.name}
                              </button>
                            ) : (
                              <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                                {sched.name}
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-medium text-slate-700 dark:text-slate-300">
                              {describeScheduleRule(sched)}
                            </span>
                            {sched.isFrozen && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/12 text-sky-700 dark:text-sky-300 font-medium">
                                <Snowflake className="w-3 h-3" />
                                <span>Frozen</span>
                              </span>
                            )}
                          </div>
                          {sched.description && (
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-xl">
                              {sched.description}
                            </p>
                          )}
                          <div className="flex items-center gap-2 flex-wrap text-slate-500 dark:text-slate-400">
                            <span className="inline-flex items-center gap-1">
                              <Icon
                                className="w-3 h-3"
                                style={{ color: t?.color || '#64748b' }}
                              />
                              <span>{t?.name || 'Other'}</span>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">
                              Starts{' '}
                              {formatDisplayDate(
                                sched.startDate,
                                preferences.dateFormat,
                              )}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">
                              {sched.repeatEndDate
                                ? `Ends ${formatDisplayDate(sched.repeatEndDate, preferences.dateFormat)}`
                                : 'No end date (auto-creates per cycle)'}
                            </span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
                          <span className="font-mono text-sm font-semibold tabular-nums">
                            {formatCurrency(sched.plannedAmount, preferences)}
                          </span>
                          <button
                            type="button"
                            disabled={stoppingScheduleId !== null}
                            onClick={() => setEditingSchedule(sched)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit Schedule</span>
                          </button>
                          <button
                            type="button"
                            disabled={stoppingScheduleId !== null}
                            onClick={() => handleStopRule(sched)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer disabled:opacity-50"
                          >
                            {stoppingScheduleId === sched.id ? (
                              <span className="w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin" />
                            ) : (
                              <StopCircle className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {stoppingScheduleId === sched.id ? 'Stopping...' : 'Stop Repeat'}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      ) : matrixDetailItemId !== null ? (
        (() => {
          const item = matrix.items.find((i) => i.id === matrixDetailItemId);
          if (!item) {
            return (
              <MatrixView
                matrix={matrix}
                types={types}
                preferences={preferences}
                onToggleCheckoff={onToggleCheckoff}
                onAddMonth={onAddMonth}
                onRemoveMonth={onRemoveMonth}
                onCreateItem={onCreateMatrixItem}
                onUpdateItem={onUpdateMatrixItem}
                onDeleteItem={onDeleteMatrixItem}
                onBulkDeleteItems={onBulkDeleteMatrixItems}
                onReorderItems={onReorderMatrix}
                onOpenImporter={onOpenImporter}
                onOpenItemDetail={(id) => onSelectMatrixDetailItem(id)}
                latestImportBatch={latestImportBatch}
                onUndoImport={onUndoImport}
                undoingImport={undoingImport}
              />
            );
          }
          return (
            <MatrixItemDetailView
              item={item}
              allMonths={matrix.activeMonths}
              types={types}
              preferences={preferences}
              onBack={() => onSelectMatrixDetailItem(null)}
              onToggleCheckoff={onToggleCheckoff}
            />
          );
        })()
      ) : (
        <MatrixView
          matrix={matrix}
          types={types}
          preferences={preferences}
          onToggleCheckoff={onToggleCheckoff}
          onAddMonth={onAddMonth}
          onRemoveMonth={onRemoveMonth}
          onCreateItem={onCreateMatrixItem}
          onUpdateItem={onUpdateMatrixItem}
          onDeleteItem={onDeleteMatrixItem}
          onBulkDeleteItems={onBulkDeleteMatrixItems}
          onReorderItems={onReorderMatrix}
          onOpenImporter={onOpenImporter}
          onOpenItemDetail={(id) => onSelectMatrixDetailItem(id)}
          latestImportBatch={latestImportBatch}
          onUndoImport={onUndoImport}
          undoingImport={undoingImport}
        />
      )}

      <EditTodoScheduleModal
        schedule={editingSchedule}
        types={types}
        preferences={preferences}
        onClose={() => setEditingSchedule(null)}
        onSave={onUpdateTodoSchedule}
      />
    </div>
  );
}
