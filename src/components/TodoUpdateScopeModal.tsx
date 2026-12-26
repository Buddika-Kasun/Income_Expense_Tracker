import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, Calendar, Repeat } from 'lucide-react';
import { useEffect } from 'react';
import { FINPULSE_EASE } from '../lib/motion';

export type TodoUpdateScope = 'THIS_ONLY' | 'THIS_AND_FUTURE';

interface TodoUpdateScopeModalProps {
  open: boolean;
  itemName: string;
  submitting: boolean;
  activeChoice: TodoUpdateScope | null;
  onSelectScope: (scope: TodoUpdateScope) => void;
  onCancel: () => void;
}

export function TodoUpdateScopeModal({
  open,
  itemName,
  submitting,
  activeChoice,
  onSelectScope,
  onCancel,
}: TodoUpdateScopeModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onCancel]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={() => {
            if (!submitting) onCancel();
          }}
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="todo-scope-dialog-title"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.18, ease: FINPULSE_EASE }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="min-w-0 space-y-1">
                <h3
                  id="todo-scope-dialog-title"
                  className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100"
                >
                  Update Recurring To-Do?
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Choose how to apply your updates to{' '}
                  <strong className="font-semibold text-slate-800 dark:text-slate-200">
                    "{itemName}"
                  </strong>
                  :
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => onSelectScope('THIS_ONLY')}
                className="w-full flex items-start gap-2.5 p-3 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-emerald-500 hover:bg-emerald-500/5 text-left transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <div className="mt-0.5 text-slate-500 dark:text-slate-400 shrink-0">
                  {submitting && activeChoice === 'THIS_ONLY' ? (
                    <span className="block w-4 h-4 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Calendar className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {submitting && activeChoice === 'THIS_ONLY'
                      ? 'Updating this item...'
                      : 'Only this item'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    Past and future scheduled items remain unchanged.
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => onSelectScope('THIS_AND_FUTURE')}
                className="w-full flex items-start gap-2.5 p-3 rounded-lg border border-amber-300 dark:border-amber-800/70 bg-amber-50/50 dark:bg-amber-950/20 hover:border-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/35 text-left transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <div className="mt-0.5 text-amber-600 dark:text-amber-400 shrink-0">
                  {submitting && activeChoice === 'THIS_AND_FUTURE' ? (
                    <span className="block w-4 h-4 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Repeat className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {submitting && activeChoice === 'THIS_AND_FUTURE'
                      ? 'Updating this & future items...'
                      : 'This & all future items'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    Updates this record, upcoming unpaid items, and future cycles. Past records stay unchanged.
                  </div>
                </div>
              </button>
            </div>

            <div className="flex items-center justify-end pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={onCancel}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
