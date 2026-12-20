import { AnimatePresence, motion } from 'motion/react';
import { Coins, Lock, Repeat, Snowflake, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatCurrency } from '../lib/formatters';
import { FINPULSE_EASE } from '../lib/motion';
import {
  EntryFormMode,
  findDebtRepaymentType,
  getTypesForMode,
  inferEntryModeFromType,
} from '../shared/debt';
import {
  CustomTypeItem,
  TodoFrequency,
  TodoScheduleItem,
  UpdateTodoSchedulePayload,
  UserPreferences,
} from '../shared/types';
import { useConfirm } from './ConfirmDialog';

interface EditTodoScheduleModalProps {
  schedule: TodoScheduleItem | null;
  types: CustomTypeItem[];
  preferences: UserPreferences;
  onClose: () => void;
  onSave: (
    scheduleId: number,
    payload: UpdateTodoSchedulePayload,
  ) => Promise<void>;
}

export function EditTodoScheduleModal({
  schedule,
  types,
  preferences,
  onClose,
  onSave,
}: EditTodoScheduleModalProps) {
  const [mode, setMode] = useState<EntryFormMode>('EXPENSE');
  const [name, setName] = useState('');
  const [typeId, setTypeId] = useState<number>(0);
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [frequency, setFrequency] = useState<TodoFrequency>('MONTHLY');
  const [customIntervalDays, setCustomIntervalDays] = useState('30');
  const [repeatEndDate, setRepeatEndDate] = useState('');
  const [isFrozen, setIsFrozen] = useState(true);
  const confirm = useConfirm();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlightRef = useRef(false);

  useEffect(() => {
    if (!schedule) return;
    setError(null);
    const matchedType = types.find((t) => t.id === schedule.typeId);
    setMode(inferEntryModeFromType(matchedType, 'todo'));
    setName(schedule.name);
    setTypeId(schedule.typeId);
    setDescription(schedule.description || '');
    setStartDate(schedule.startDate);
    setFrequency((schedule.frequency as TodoFrequency) || 'MONTHLY');
    setCustomIntervalDays(String(schedule.customIntervalDays || 30));
    setRepeatEndDate(schedule.repeatEndDate || '');
    setIsFrozen(schedule.isFrozen);
  }, [schedule, types]);

  const debtRepaymentType = useMemo(() => findDebtRepaymentType(types), [types]);
  const relevantTypes = useMemo(
    () => getTypesForMode(types, mode, 'todo', schedule?.typeId),
    [types, mode, schedule?.typeId],
  );
  const handleSelectMode = (nextMode: EntryFormMode) => {
    setMode(nextMode);
    setError(null);
    const list = getTypesForMode(types, nextMode, 'todo', schedule?.typeId);
    if (list.length > 0 && !list.some((t) => t.id === typeId)) {
      setTypeId(list[0].id);
    }
  };
  const resolvedTypeId =
    mode === 'DEBT' ? (debtRepaymentType?.id || typeId) : typeId;
  const selectedType = types.find((t) => t.id === resolvedTypeId);

  return (
    <AnimatePresence>
      {schedule && (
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
                <div className="flex items-center gap-2 min-w-0">
                  <Repeat className="w-4 h-4 text-emerald-500 shrink-0" />
                  <h3 className="font-display text-base font-semibold truncate">
                    Edit Main Repeating Schedule
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onClose}
                  aria-label="Close modal"
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0 disabled:opacity-40"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Updates the main schedule and all linked records. Already-paid
                dates and amounts remain unchanged.
              </p>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (submitting || inFlightRef.current || !schedule) return;
                if (!name.trim()) {
                  setError('Enter a schedule name.');
                  return;
                }
                if (!startDate) {
                  setError('Select a start date.');
                  return;
                }
                if (repeatEndDate && repeatEndDate < startDate) {
                  setError('Repeat end date cannot be before the start date.');
                  return;
                }
                const intervalNum =
                  frequency === 'CUSTOM' ? Math.floor(Number(customIntervalDays)) : null;
                if (
                  frequency === 'CUSTOM' &&
                  (!intervalNum || !Number.isFinite(intervalNum) || intervalNum < 1 || intervalNum > 3650)
                ) {
                  setError('Custom repeat interval must be between 1 and 3650 days.');
                  return;
                }

                const ok = await confirm({
                  title: 'Update Main Repeating Schedule?',
                  description: `Save changes to "${name.trim()}"? Linked records will be updated while already-paid dates and amounts stay unchanged.`,
                  confirmText: 'Save Main Schedule',
                  tone: 'warning',
                });
                if (!ok) return;

                inFlightRef.current = true;
                setSubmitting(true);
                setError(null);
                try {
                  await onSave(schedule.id, {
                    name: name.trim(),
                    description: description.trim(),
                    typeId: resolvedTypeId,
                    isFrozen,
                    startDate,
                    frequency,
                    customIntervalDays: intervalNum,
                    repeatEndDate: repeatEndDate ? repeatEndDate : null,
                  });
                  onClose();
                } catch (err: unknown) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : 'Failed to update main schedule',
                  );
                } finally {
                  inFlightRef.current = false;
                  setSubmitting(false);
                }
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
                    const active = mode === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleSelectMode(opt.value)}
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
                  Schedule Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                <div className="space-y-1 min-w-0">
                  <label className="flex items-center gap-1 text-xs font-medium text-slate-500">
                    <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                    <span>Planned Amount (Locked)</span>
                  </label>
                  <input
                    type="text"
                    readOnly
                    disabled
                    value={formatCurrency(schedule.plannedAmount, preferences)}
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900/50 text-sm font-mono tabular-nums text-slate-500 dark:text-slate-400 cursor-not-allowed"
                  />
                  <p className="text-[10px] text-slate-400">
                    Amount cannot be changed on the main schedule.
                  </p>
                </div>

                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">
                    Start Date
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1 min-w-0">
                <label className="block text-xs font-medium text-slate-500">
                  Category
                </label>
                {mode === 'DEBT' ? (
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
                    value={typeId}
                    onChange={(e) => setTypeId(Number(e.target.value))}
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  >
                    {relevantTypes.map((t) => (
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
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                />
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-3 min-w-0">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                  <div className="space-y-1 min-w-0">
                    <label className="block text-xs font-medium text-slate-500">
                      Repeat Cadence
                    </label>
                    <select
                      value={frequency}
                      onChange={(e) =>
                        setFrequency(e.target.value as TodoFrequency)
                      }
                      className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm"
                    >
                      <option value="DAILY">Daily</option>
                      <option value="WEEKLY">Weekly</option>
                      <option value="MONTHLY">Monthly</option>
                      <option value="CUSTOM">Custom (Days)</option>
                    </select>
                  </div>

                  {frequency === 'CUSTOM' ? (
                    <div className="space-y-1 min-w-0">
                      <label className="block text-xs font-medium text-slate-500">
                        Repeat Every (Days)
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="3650"
                        required
                        value={customIntervalDays}
                        onChange={(e) => setCustomIntervalDays(e.target.value)}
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
                        value={repeatEndDate}
                        min={startDate}
                        onChange={(e) => setRepeatEndDate(e.target.value)}
                        className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm"
                      />
                    </div>
                  )}
                </div>

                {frequency === 'CUSTOM' && (
                  <div className="space-y-1 min-w-0">
                    <label className="block text-xs font-medium text-slate-500">
                      Repeat End Date (Optional)
                    </label>
                    <input
                      type="date"
                      value={repeatEndDate}
                      min={startDate}
                      onChange={(e) => setRepeatEndDate(e.target.value)}
                      className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm"
                    />
                  </div>
                )}

                {repeatEndDate && (
                  <button
                    type="button"
                    onClick={() => setRepeatEndDate('')}
                    className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    Clear repeat end date
                  </button>
                )}
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-sky-50/50 dark:bg-sky-950/20 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isFrozen}
                  onChange={(e) => setIsFrozen(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 dark:border-slate-700 accent-sky-500 cursor-pointer shrink-0"
                />
                <div className="space-y-0.5 text-xs">
                  <div className="font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Snowflake className="w-3.5 h-3.5 text-sky-500" />
                    <span>Freeze amount from Smart Budget Limit</span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {selectedType?.kind === 'INCOME'
                      ? 'Income items do not reduce your budget pool.'
                      : 'Reserves this amount out of your cycle Safe Pool.'}
                  </p>
                </div>
              </label>

              {error && (
                <div className="p-2.5 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  {submitting && (
                    <span className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>{submitting ? 'Saving...' : 'Save Main Schedule'}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
