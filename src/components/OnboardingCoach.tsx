import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Compass,
  Lock,
  Sparkles,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

export type CoachStepId =
  | 'click-nav-ledger'
  | 'click-new-cycle'
  | 'fill-cycle-start'
  | 'inspect-cycle-status'
  | 'inspect-cycle-end'
  | 'inspect-cycle-name'
  | 'submit-first-cycle'
  | 'click-add-entry'
  | 'fill-entry-date-amount'
  | 'fill-entry-title-type'
  | 'submit-first-entry'
  | 'click-close-cycle'
  | 'inspect-close-options'
  | 'force-cancel-close'
  | 'click-nav-todo'
  | 'click-add-todo'
  | 'fill-todo-savings-repeat'
  | 'complete';

interface CoachStepSpec {
  id: CoachStepId;
  title: string;
  body: string;
  tip?: string;
  selector?: string;
  showNextButton?: boolean;
  showBackButton?: boolean;
  requiresActionText?: string;
}

const COACH_STEPS: CoachStepSpec[] = [
  {
    id: 'click-nav-ledger',
    title: 'Open Your Ledger',
    body: 'Click Ledger in the navigation menu to create your very first salary or pay cycle.',
    selector: '[data-coach="nav-ledger"]',
    requiresActionText: 'Click Ledger in the menu',
  },
  {
    id: 'click-new-cycle',
    title: 'Create Your First Pay Cycle',
    body: 'Click + New Cycle to open the cycle setup form.',
    selector: '[data-coach="new-cycle-btn"]',
    requiresActionText: 'Click + New Cycle',
  },
  {
    id: 'fill-cycle-start',
    title: 'Set Start Date (Salary Date)',
    body: 'Choose your cycle Start Date. This is usually your salary date—or pick the 1st of the month if you budget by calendar month.',
    selector: '[data-coach="cycle-start-date"]',
    showNextButton: true,
  },
  {
    id: 'inspect-cycle-status',
    title: 'Keep Status as Running',
    body: 'Keep Running selected for your active pay period so elapsed days and daily spending limits update live.',
    selector: '[data-coach="cycle-status"]',
    showNextButton: true,
    showBackButton: true,
  },
  {
    id: 'inspect-cycle-end',
    title: 'Optional Expected Target End',
    body: 'Running cycles do not need a fixed End Date. Expected Target End is optional and defaults to the same day next month.',
    selector: '[data-coach="cycle-end-date"]',
    showNextButton: true,
    showBackButton: true,
  },
  {
    id: 'inspect-cycle-name',
    title: 'Optional Cycle Name',
    body: 'Your Cycle Name is already filled in automatically from your dates. You can edit it or keep it as-is.',
    selector: '[data-coach="cycle-name"]',
    showNextButton: true,
    showBackButton: true,
  },
  {
    id: 'submit-first-cycle',
    title: 'Launch Your First Cycle',
    body: 'Click Create Cycle to create your pay cycle and unlock your Ledger.',
    selector: '[data-coach="cycle-submit-btn"]',
    showBackButton: true,
    requiresActionText: 'Click Create Cycle',
  },
  {
    id: 'click-add-entry',
    title: 'Record Your First Entry',
    body: 'Nice work! Now click Add Entry to log your first transaction inside this cycle.',
    selector: '[data-coach="add-entry-btn"]',
    requiresActionText: 'Click Add Entry',
  },
  {
    id: 'fill-entry-date-amount',
    title: 'Enter Date & Amount',
    body: 'Choose the Date and Amount—for example, your starting Salary or your first daily expense.',
    selector: '[data-coach="entry-date-amount"]',
    showNextButton: true,
  },
  {
    id: 'fill-entry-title-type',
    title: 'Description & Type (Income / Expense / Savings)',
    body: 'Enter a Title and pick its Category & Nature. Every Income, Expense, and Savings entry is recorded right here inside your cycle!',
    selector: '[data-coach="entry-title-type"]',
    showNextButton: true,
    showBackButton: true,
  },
  {
    id: 'submit-first-entry',
    title: 'Save Your First Entry',
    body: 'Click Save Entry to record your transaction and activate your Smart Daily Budget Limit.',
    selector: '[data-coach="entry-submit-btn"]',
    showBackButton: true,
    requiresActionText: 'Click Save Entry',
  },
  {
    id: 'click-close-cycle',
    title: 'Preview Cycle Closing',
    body: 'At the end of a pay period, you close your cycle. Click Close Cycle so we can show you how closing works.',
    selector: '[data-coach="close-cycle-btn"]',
    requiresActionText: 'Click Close Cycle',
  },
  {
    id: 'inspect-close-options',
    title: 'Carry Forward vs. Saving Option',
    body: 'When closing a real cycle later, you can Carry Forward any leftover balance to your next cycle OR Add Last Record as Saving.',
    selector: '[data-coach="close-cycle-actions"]',
    showNextButton: true,
  },
  {
    id: 'force-cancel-close',
    title: 'No Need to Close Now — Click Cancel',
    body: 'Notice Confirm Close is disabled right now because your new cycle just started! Click Cancel to keep your cycle running.',
    selector: '[data-coach="close-cancel-btn"]',
    requiresActionText: 'Click Cancel to close this preview',
  },
  {
    id: 'click-nav-todo',
    title: 'Set Up a Saving Repeat Schedule',
    body: 'Finally, let’s schedule a recurring Saving commitment. Click To-Do in the navigation menu.',
    selector: '[data-coach="nav-todo"]',
    requiresActionText: 'Click To-Do in the menu',
  },
  {
    id: 'click-add-todo',
    title: 'Add a Repeating To-Do Schedule',
    body: 'Click Add To-Do to create a recurring Saving schedule (e.g. Monthly Savings transfer).',
    selector: '[data-coach="add-todo-btn"]',
    requiresActionText: 'Click Add To-Do',
  },
  {
    id: 'fill-todo-savings-repeat',
    title: 'Schedule Monthly Saving & Freeze',
    body: 'Enter Name & Amount, pick a Savings category, switch Schedule to Repeat (Monthly), keep Freeze checked so it reserves funds from your Daily Budget, and click Save To-Do!',
    selector: '[data-coach="todo-repeat-section"]',
    requiresActionText: 'Save your repeating schedule (or click Finish Setup)',
  },
  {
    id: 'complete',
    title: 'You Are Ready to Run FinPulse!',
    body: 'Your first pay cycle, transaction, and schedule setup walkthrough is complete. Track daily limits, To-Dos, and official PDF statements anytime.',
  },
];

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface OnboardingCoachProps {
  open: boolean;
  activeTab: string;
  cyclesCount: number;
  entriesCount: number;
  todosCount: number;
  schedulesCount: number;
  requireMandatoryFirstEntry: boolean;
  onStepChange?: (stepId: CoachStepId) => void;
  onFinish: () => void;
}

function isVisibleSelector(selector: string): HTMLElement | null {
  const els = Array.from(document.querySelectorAll<HTMLElement>(selector));
  return (
    els.find((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }) || null
  );
}

export function OnboardingCoach({
  open,
  activeTab,
  cyclesCount,
  entriesCount,
  todosCount,
  schedulesCount,
  requireMandatoryFirstEntry,
  onStepChange,
  onFinish,
}: OnboardingCoachProps) {
  const [stepId, setStepId] = useState<CoachStepId>('click-nav-ledger');
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);
  const [baselineTodoCounts, setBaselineTodoCounts] = useState<{
    todos: number;
    schedules: number;
  } | null>(null);

  const stepIndex = Math.max(
    0,
    COACH_STEPS.findIndex((s) => s.id === stepId),
  );
  const currentStep = COACH_STEPS[stepIndex] || COACH_STEPS[0];

  // Reset initial step when opened
  useEffect(() => {
    if (!open) {
      setTargetRect(null);
      setBaselineTodoCounts(null);
      return;
    }
    if (cyclesCount === 0) {
      setStepId(activeTab === 'ledger' ? 'click-new-cycle' : 'click-nav-ledger');
    } else if (entriesCount === 0) {
      setStepId(activeTab === 'ledger' ? 'click-add-entry' : 'click-nav-ledger');
    } else {
      setStepId(activeTab === 'ledger' ? 'click-close-cycle' : 'click-nav-ledger');
    }
    setBaselineTodoCounts({ todos: todosCount, schedules: schedulesCount });
  }, [open]);

  useEffect(() => {
    if (open) {
      onStepChange?.(stepId);
    }
  }, [open, stepId, onStepChange]);

  // Automatic state-machine transitions triggered by real DOM modals & workspace data
  useEffect(() => {
    if (!open) return;

    const checkTransitions = () => {
      const cycleModalOpen = Boolean(isVisibleSelector('[data-coach="cycle-modal"]'));
      const entryModalOpen = Boolean(isVisibleSelector('[data-coach="entry-modal"]'));
      const closeModalOpen = Boolean(isVisibleSelector('[data-coach="close-modal"]'));
      const todoModalOpen = Boolean(isVisibleSelector('[data-coach="todo-modal"]'));

      if (stepId === 'click-nav-ledger' && activeTab === 'ledger') {
        if (cyclesCount === 0) {
          setStepId(cycleModalOpen ? 'fill-cycle-start' : 'click-new-cycle');
        } else if (entriesCount === 0) {
          setStepId(entryModalOpen ? 'fill-entry-date-amount' : 'click-add-entry');
        } else {
          setStepId('click-close-cycle');
        }
        return;
      }

      if (stepId === 'click-new-cycle' && cycleModalOpen) {
        setStepId('fill-cycle-start');
        return;
      }

      if (
        (stepId === 'fill-cycle-start' ||
          stepId === 'inspect-cycle-status' ||
          stepId === 'inspect-cycle-end' ||
          stepId === 'inspect-cycle-name' ||
          stepId === 'submit-first-cycle') &&
        !cycleModalOpen
      ) {
        if (cyclesCount > 0) {
          setStepId('click-add-entry');
        } else {
          setStepId('click-new-cycle');
        }
        return;
      }

      if (stepId === 'click-add-entry' && entryModalOpen) {
        setStepId('fill-entry-date-amount');
        return;
      }

      if (
        (stepId === 'fill-entry-date-amount' ||
          stepId === 'fill-entry-title-type' ||
          stepId === 'submit-first-entry') &&
        !entryModalOpen
      ) {
        if (entriesCount > 0) {
          setStepId('click-close-cycle');
        } else {
          setStepId('click-add-entry');
        }
        return;
      }

      if (stepId === 'click-close-cycle' && closeModalOpen) {
        setStepId('inspect-close-options');
        return;
      }

      if (
        (stepId === 'inspect-close-options' || stepId === 'force-cancel-close') &&
        !closeModalOpen
      ) {
        setStepId('click-nav-todo');
        return;
      }

      if (stepId === 'click-nav-todo' && activeTab === 'matrix') {
        setBaselineTodoCounts({ todos: todosCount, schedules: schedulesCount });
        setStepId(todoModalOpen ? 'fill-todo-savings-repeat' : 'click-add-todo');
        return;
      }

      if (stepId === 'click-add-todo' && todoModalOpen) {
        setBaselineTodoCounts({ todos: todosCount, schedules: schedulesCount });
        setStepId('fill-todo-savings-repeat');
        return;
      }

      if (stepId === 'fill-todo-savings-repeat') {
        const addedTodo =
          baselineTodoCounts &&
          (todosCount > baselineTodoCounts.todos ||
            schedulesCount > baselineTodoCounts.schedules);
        if (addedTodo && !todoModalOpen) {
          setStepId('complete');
        } else if (!todoModalOpen && !addedTodo) {
          setStepId('click-add-todo');
        }
      }
    };

    checkTransitions();
    const interval = window.setInterval(checkTransitions, 240);
    return () => window.clearInterval(interval);
  }, [
    open,
    stepId,
    activeTab,
    cyclesCount,
    entriesCount,
    todosCount,
    schedulesCount,
    baselineTodoCounts,
  ]);

  const measureTarget = useCallback(
    (shouldScroll = false) => {
      if (!open || !currentStep.selector) {
        setTargetRect(null);
        return;
      }
      const el = isVisibleSelector(currentStep.selector);
      if (!el) {
        setTargetRect(null);
        return;
      }
      if (shouldScroll) {
        const r = el.getBoundingClientRect();
        if (r.top < 56 || r.bottom > window.innerHeight - 64) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        }
      }
      const rect = el.getBoundingClientRect();
      const pad = 5;
      setTargetRect({
        top: Math.max(4, rect.top - pad),
        left: Math.max(4, rect.left - pad),
        width: Math.min(window.innerWidth - 8, rect.width + pad * 2),
        height: Math.min(window.innerHeight - 8, rect.height + pad * 2),
      });
    },
    [open, currentStep.selector],
  );

  useEffect(() => {
    if (!open) return;
    setTargetRect(null);
    const t1 = window.setTimeout(() => measureTarget(true), 120);
    const t2 = window.setTimeout(() => measureTarget(false), 380);
    const interval = window.setInterval(() => measureTarget(false), 320);

    const onResize = () => measureTarget(false);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearInterval(interval);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
    };
  }, [open, stepId, measureTarget]);

  const handleBack = () => {
    const idx = COACH_STEPS.findIndex((s) => s.id === stepId);
    if (idx > 0) {
      setStepId(COACH_STEPS[idx - 1].id);
    }
  };

  const handleNext = () => {
    const idx = COACH_STEPS.findIndex((s) => s.id === stepId);
    if (idx >= 0 && idx < COACH_STEPS.length - 1) {
      setStepId(COACH_STEPS[idx + 1].id);
    }
  };

  const isMandatoryLocked =
    requireMandatoryFirstEntry && (cyclesCount === 0 || entriesCount === 0);

  const targetInBottomHalf =
    targetRect !== null &&
    targetRect.top + targetRect.height / 2 >
      (typeof window !== 'undefined' ? window.innerHeight * 0.48 : 360);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[75] pointer-events-none"
          role="region"
          aria-label="Interactive Setup Coach"
        >
          {/* Non-blocking spotlight cutout so the user interacts with real buttons/inputs */}
          {targetRect && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{
                opacity: 1,
                top: targetRect.top,
                left: targetRect.left,
                width: targetRect.width,
                height: targetRect.height,
              }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="fixed rounded-xl border-2 border-emerald-400 shadow-[0_0_0_4px_rgba(16,185,129,0.22),0_0_24px_rgba(16,185,129,0.35)] pointer-events-none"
            />
          )}

          {/* Compact Floating Coach Card */}
          <div
            className={`fixed inset-x-3 sm:inset-x-auto sm:right-5 z-[85] flex justify-end pointer-events-none ${
              stepId === 'complete'
                ? 'bottom-16 md:bottom-6'
                : targetInBottomHalf
                  ? 'top-3 sm:top-4'
                  : 'bottom-16 md:bottom-6'
            }`}
          >
            <motion.div
              key={currentStep.id}
              initial={{ opacity: 0, y: 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-sm pointer-events-auto rounded-2xl border-2 border-emerald-500/70 bg-white dark:bg-[#0f172a] shadow-2xl overflow-hidden"
            >
              <div className="h-1 w-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{
                    width: `${((stepIndex + 1) / COACH_STEPS.length) * 100}%`,
                  }}
                />
              </div>

              <div className="p-3.5 sm:p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      {stepId === 'complete' ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : stepId === 'force-cancel-close' ? (
                        <Lock className="w-4 h-4" />
                      ) : (
                        <Compass className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                        Setup Guide · {stepIndex + 1} / {COACH_STEPS.length}
                      </div>
                      <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white leading-tight">
                        {currentStep.title}
                      </h3>
                    </div>
                  </div>

                  {!isMandatoryLocked && stepId !== 'complete' && (
                    <button
                      type="button"
                      onClick={onFinish}
                      aria-label="Exit setup guide"
                      title="Exit setup guide"
                      className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {currentStep.body}
                </p>

                {isMandatoryLocked && (
                  <div className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-lg px-2.5 py-1.5">
                    Required step: complete your first cycle and first entry to finish setup.
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 min-w-0">
                    {currentStep.requiresActionText ? (
                      <>
                        <Sparkles className="w-3 h-3 text-emerald-500 shrink-0" />
                        <span className="truncate font-medium text-emerald-700 dark:text-emerald-300">
                          {currentStep.requiresActionText}
                        </span>
                      </>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-1.5 ml-auto shrink-0">
                    {currentStep.showBackButton && (
                      <button
                        type="button"
                        onClick={handleBack}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                      >
                        <ArrowLeft className="w-3 h-3" />
                        <span>Back</span>
                      </button>
                    )}

                    {currentStep.showNextButton && (
                      <button
                        type="button"
                        onClick={handleNext}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:opacity-95 cursor-pointer whitespace-nowrap"
                      >
                        <span>Next</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}

                    {stepId === 'fill-todo-savings-repeat' && (
                      <button
                        type="button"
                        onClick={() => setStepId('complete')}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                      >
                        Finish Setup
                      </button>
                    )}

                    {stepId === 'complete' && (
                      <button
                        type="button"
                        onClick={onFinish}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:opacity-95 cursor-pointer whitespace-nowrap"
                      >
                        <span>Done</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      )}
    </AnimatePresence>
  );
}
