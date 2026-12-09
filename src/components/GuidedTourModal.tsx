import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarCheck2,
  Compass,
  Filter,
  HelpCircle,
  LayoutDashboard,
  ListChecks,
  Menu,
  Palette,
  PieChart,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

export type TourTargetTab =
  | 'overview'
  | 'ledger'
  | 'matrix'
  | 'analytics'
  | 'customize'
  | 'manual';

interface TourStep {
  id: string;
  tab: TourTargetTab;
  tabLabel: string;
  targetSelector?: string;
  title: string;
  summary: string;
  highlights: Array<{ label: string; detail: string }>;
  icon: typeof LayoutDashboard;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    tab: 'overview',
    tabLabel: 'Welcome',
    title: 'Welcome to FinPulse',
    summary:
      'FinPulse replaces manual expense spreadsheets with pay-cycle ledgers, recurring monthly checklists, and customizable analytics. This walkthrough highlights real buttons and sections on screen—skip anytime or replay from Help & Manual.',
    highlights: [
      {
        label: 'Optional & Non-Forcing',
        detail: 'Use Next and Back to inspect each feature, or click Skip Tour to explore freely.',
      },
      {
        label: 'Live Visual Highlights',
        detail: 'Each step automatically switches screens and highlights the key button or section.',
      },
    ],
    icon: Compass,
  },
  {
    id: 'side-menu',
    tab: 'overview',
    tabLabel: 'Side Menu',
    targetSelector: '[data-tour="side-nav"]',
    title: 'Side Menu & Navigation Bar',
    summary:
      'Use the left Side Menu on desktop (or the bottom navigation bar on mobile) to switch between every FinPulse workspace:',
    highlights: [
      {
        label: 'Overview & Ledger',
        detail: 'Overview shows overall cross-cycle analytics; Ledger tracks each salary pay cycle in detail.',
      },
      {
        label: 'To-Do Matrix & Analytics',
        detail: 'Matrix checks off monthly recurring bills; Analytics compares cycles & tracks Financial Plans.',
      },
      {
        label: 'Customize & Help & Manual',
        detail: 'Customize edits types, colors, currency & dates; Help & Manual holds guides, tour replay & feedback.',
      },
    ],
    icon: Menu,
  },
  {
    id: 'overview-controls',
    tab: 'overview',
    tabLabel: 'Overview',
    targetSelector: '[data-tour="overview-toolbar"], [data-tour="create-first-cycle"]',
    title: 'Overview Buttons: Create Card & Layout',
    summary:
      'Your Overview tab aggregates all cycles, obligations, and goals. Use the highlighted toolbar buttons to shape your dashboard:',
    highlights: [
      {
        label: 'Create First Cycle',
        detail: 'If your account is new, click Create First Cycle to jump straight to creating your first pay cycle.',
      },
      {
        label: 'Customize Layout & Create Card',
        detail: 'Reorder/resize widgets, switch chart types inline, or click Create Card to build custom KPI/chart cards without SQL.',
      },
    ],
    icon: LayoutDashboard,
  },
  {
    id: 'quick-entry',
    tab: 'overview',
    tabLabel: 'Top Bar',
    targetSelector: '[data-tour="quick-entry"]',
    title: 'Quick Entry Button (Top Bar)',
    summary:
      'Once you have created at least one Pay Cycle, the green Quick Entry button stays pinned in the top header so you can record transactions from any page.',
    highlights: [
      {
        label: 'Fast Logging',
        detail: 'Pick Date, Amount, Description, and Category Type—entries automatically go into your active Pay Cycle.',
      },
      {
        label: 'Theme & Sign Out',
        detail: 'Beside Quick Entry you can switch Light/Dark mode or sign out safely anytime.',
      },
    ],
    icon: Plus,
  },
  {
    id: 'ledger-cycles',
    tab: 'ledger',
    tabLabel: 'Ledger · Cycles',
    targetSelector: '[data-tour="ledger-cycle-bar"]',
    title: 'Ledger Intro: Create, Edit & Close Cycles',
    summary:
      'The Ledger page is the heart of FinPulse. Instead of rigid calendar months, you track money per salary or pay cycle using the highlighted controls:',
    highlights: [
      {
        label: '+ New Cycle',
        detail: 'Click + New Cycle to start a period. Enter a Start Date and Status—no End Date is needed while RUNNING.',
      },
      {
        label: 'Cycle Selector & Edit Cycle',
        detail: 'Switch between past/current cycles in the dropdown or click Edit Cycle to adjust dates, title, or status.',
      },
      {
        label: 'Close Cycle',
        detail: 'When payday arrives, click Close Cycle to lock the end date and optionally roll over remaining balance to a new cycle.',
      },
    ],
    icon: RefreshCw,
  },
  {
    id: 'ledger-actions',
    tab: 'ledger',
    tabLabel: 'Ledger · Actions',
    targetSelector: '[data-tour="ledger-action-buttons"]',
    title: 'Ledger Actions: Add Entry, Import & Export',
    summary:
      'On the right side of the Ledger header, four action buttons handle data entry, spreadsheet migration, and reporting:',
    highlights: [
      {
        label: 'Add Entry',
        detail: 'Log a new Income, Expense, or Savings entry into the selected cycle (a sticky Add Entry bar also appears when scrolling).',
      },
      {
        label: 'Import Sheet',
        detail: 'Upload .csv, .xlsx, or .ods expense sheets directly into the selected cycle in seconds.',
      },
      {
        label: 'Export CSV & Print PDF',
        detail: 'Download the filtered ledger table as CSV or print a clean formatted statement.',
      },
    ],
    icon: BookOpen,
  },
  {
    id: 'ledger-pace',
    tab: 'ledger',
    tabLabel: 'Ledger · Pace',
    targetSelector: '[data-tour="ledger-pace-section"]',
    title: 'Ledger Summary, Good Days & Pace Mode',
    summary:
      'At the top of each Ledger, FinPulse turns your entries into live discipline and budget-pace metrics:',
    highlights: [
      {
        label: 'Cycle Summary & Good Days',
        detail: 'View Total Income, Total Expense, Remaining balance, Total Days, Expense Days, and Good Days (zero-spend days).',
      },
      {
        label: 'Pace: With Savings / Consumption Only',
        detail: 'Use the toggle to include or exclude Savings transfers when comparing Salary Usage % against Spent Days %.',
      },
    ],
    icon: CalendarCheck2,
  },
  {
    id: 'ledger-graphs',
    tab: 'ledger',
    tabLabel: 'Ledger · Graphs',
    targetSelector: '[data-tour="ledger-graphs-section"]',
    title: 'Ledger Graphs & Collapsible Chart Switchers',
    summary:
      'Each Ledger includes Type-wise Pivot, Type-wise Share, Type-wise Expenses, and Date-wise Expenses cards right below the summary:',
    highlights: [
      {
        label: 'Click Title Bar to Expand',
        detail: 'Graphs start collapsed for a clean view—click any card title bar (or the eye icon) to show or hide its table/chart.',
      },
      {
        label: 'Switch Graph Styles Inline',
        detail: 'Once expanded, use the small Donut, Bar, Line, or Area buttons inside the card header to change visualization types.',
      },
    ],
    icon: PieChart,
  },
  {
    id: 'ledger-filters',
    tab: 'ledger',
    tabLabel: 'Ledger · Filters',
    targetSelector: '[data-tour="ledger-filter-bar"]',
    title: 'Ledger Search, Filtrations & Table Sorting',
    summary:
      'Use the highlighted filter bar right above the transactions table to slice your cycle entries instantly:',
    highlights: [
      {
        label: 'Search Box & Nature Tabs',
        detail: 'Search by description, note, or category, and click All, Income, Expense, or Savings to isolate cashflow types.',
      },
      {
        label: 'Category Dropdown & Sort Arrows',
        detail: 'Filter to a single category via All Categories, and click small arrows on any table column header to sort.',
      },
    ],
    icon: Filter,
  },
  {
    id: 'matrix-controls',
    tab: 'matrix',
    tabLabel: 'Matrix · Setup',
    targetSelector: '[data-tour="matrix-toolbar"]',
    title: 'To-Do Matrix: Recurring Monthly Obligations',
    summary:
      'Use the To-Do Matrix to track fixed monthly commitments (Savings, Home Bills, Rent, Subscriptions) across rolling months using the toolbar buttons:',
    highlights: [
      {
        label: 'Add Item & Add Month',
        detail: 'Create fixed obligations with a monthly Planned Value, and click Add Month to append any upcoming month column.',
      },
      {
        label: 'Import Matrix & Show Archived',
        detail: 'Upload matrix data from .csv/.xlsx/.ods sheets or reveal archived obligations you previously paused.',
      },
    ],
    icon: ListChecks,
  },
  {
    id: 'matrix-grid',
    tab: 'matrix',
    tabLabel: 'Matrix · Grid',
    targetSelector: '[data-tour="matrix-grid"]',
    title: 'To-Do Matrix: One-Tap Checkoffs, Partials & History',
    summary:
      'Every row tracks an obligation alongside monthly Paid/Unpaid status cells and live column/row totals:',
    highlights: [
      {
        label: 'Tap Paid / Unpaid & ✎ Partial Edit',
        detail: 'Click a month cell to toggle Paid instantly, or click the pencil icon (✎) to enter an actual partial or variable payment without changing the planned baseline.',
      },
      {
        label: 'Item History, Sorting & Archive',
        detail: 'Click any item name to open its full multi-month history page, use column arrows to sort, or archive/delete rows.',
      },
    ],
    icon: CalendarCheck2,
  },
  {
    id: 'customize-formats-theme',
    tab: 'customize',
    tabLabel: 'Customize · Look & Pace',
    targetSelector: '[data-tour="customize-formats"], [data-tour="customize-theme"]',
    title: 'Customize: Currency, Dates, Theme & Pace Engine',
    summary:
      'Personalize how FinPulse formats numbers, dates, colors, and budget pace across every screen:',
    highlights: [
      {
        label: 'Currency & Date Presets',
        detail: 'Pick LKR, USD, EUR, GBP, JPY or custom symbols, Prefix/Suffix placement, decimals, Ledger Date format, and Matrix Month format.',
      },
      {
        label: 'Theme, Accent Color & Pace Engine',
        detail: 'Switch Dark/Light/System mode, pick an accent color, restore default Overview widgets, or toggle whether Savings count toward Salary Usage %.',
      },
    ],
    icon: SlidersHorizontal,
  },
  {
    id: 'customize-types',
    tab: 'customize',
    tabLabel: 'Customize · Types',
    targetSelector: '[data-tour="customize-types"]',
    title: 'Customize: Transaction Types, Icons & Colors',
    summary:
      'Build your own financial categories so Ledgers, Charts, and To-Do Matrix match your lifestyle:',
    highlights: [
      {
        label: 'Create Custom Types',
        detail: 'Add new categories with a name, Nature (Income, Expense, or Savings), Lucide icon, and custom color swatch.',
      },
      {
        label: 'Inline Edit & Reorder',
        detail: 'Rename types inline, change their color/icon/nature anytime, reorder display priority with ↑/↓ arrows, or delete unused categories.',
      },
    ],
    icon: Palette,
  },
  {
    id: 'other-modules',
    tab: 'analytics',
    tabLabel: 'Wrap Up',
    targetSelector: '[data-tour="side-nav"]',
    title: 'Analytics, Financial Plans & Help Manual',
    summary:
      'You are ready to run FinPulse! Every change saves automatically to PostgreSQL, and you can jump between modules anytime via the Side Menu:',
    highlights: [
      {
        label: 'Cross-Cycle Analytics & Plans',
        detail: 'Compare pay cycles side-by-side, inspect Year-over-Year trends, review Smart Suggestions, and track Savings Plans.',
      },
      {
        label: 'Help & Manual',
        detail: 'Open Help & Manual anytime for complete documentation, developer contact details, user feedback, or to replay this tour.',
      },
    ],
    icon: BarChart3,
  },
];

interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface GuidedTourModalProps {
  open: boolean;
  isFirstTime: boolean;
  onNavigateTab: (tab: TourTargetTab) => void;
  onClose: (markCompleted: boolean) => void;
}

export function GuidedTourModal({
  open,
  isFirstTime,
  onNavigateTab,
  onClose,
}: GuidedTourModalProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<TargetRect | null>(null);

  const currentStep = TOUR_STEPS[stepIndex] || TOUR_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  useEffect(() => {
    if (open) {
      setStepIndex(0);
    } else {
      setTargetRect(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    onNavigateTab(currentStep.tab);
  }, [open, currentStep.tab, onNavigateTab]);

  const measureTarget = useCallback(
    (shouldScroll = false) => {
      if (!open || !currentStep.targetSelector) {
        setTargetRect(null);
        return;
      }

      const candidates = Array.from(
        document.querySelectorAll<HTMLElement>(currentStep.targetSelector)
      );
      const visible = candidates.find((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });

      if (!visible) {
        setTargetRect(null);
        return;
      }

      if (shouldScroll) {
        const rect = visible.getBoundingClientRect();
        const inView =
          rect.top >= 64 && rect.bottom <= window.innerHeight - 64;
        if (!inView) {
          visible.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        }
      }

      const rect = visible.getBoundingClientRect();
      const pad = 6;
      setTargetRect({
        top: Math.max(4, rect.top - pad),
        left: Math.max(4, rect.left - pad),
        width: Math.min(window.innerWidth - 8, rect.width + pad * 2),
        height: Math.min(window.innerHeight - 8, rect.height + pad * 2),
      });
    },
    [open, currentStep.targetSelector]
  );

  useEffect(() => {
    if (!open) return;
    setTargetRect(null);
    const t1 = window.setTimeout(() => measureTarget(true), 220);
    const t2 = window.setTimeout(() => measureTarget(false), 520);

    const handleReposition = () => measureTarget(false);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, stepIndex, currentStep.tab, measureTarget]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose(true);
      } else if (e.key === 'ArrowRight') {
        setStepIndex((prev) => (prev < TOUR_STEPS.length - 1 ? prev + 1 : prev));
      } else if (e.key === 'ArrowLeft') {
        setStepIndex((prev) => (prev > 0 ? prev - 1 : prev));
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const handleFinish = () => onClose(true);
  const handleSkip = () => onClose(true);

  const Icon = currentStep.icon;

  // Smart card placement so it avoids covering the spotlighted button/section
  const targetInBottomHalf =
    targetRect !== null &&
    targetRect.top + targetRect.height / 2 > (typeof window !== 'undefined' ? window.innerHeight * 0.52 : 400);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 pointer-events-none"
          role="dialog"
          aria-modal="false"
          aria-label="FinPulse Guided Tour"
        >
          {/* Click-outside skip layer */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={handleSkip}
            className={`fixed inset-0 pointer-events-auto transition-colors ${
              targetRect ? 'bg-transparent' : 'bg-slate-950/35'
            }`}
          />

          {/* Spotlight Cutout Frame */}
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
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="fixed z-10 pointer-events-none rounded-xl border-2 border-emerald-400 shadow-[0_0_0_9999px_rgba(2,6,23,0.48)]"
            />
          )}

          {/* Smartly Positioned Tutorial Card */}
          <div
            className={`fixed inset-x-3 sm:inset-x-auto sm:right-6 z-20 flex justify-end pointer-events-none ${
              targetInBottomHalf ? 'top-16 sm:top-16' : 'bottom-4 sm:bottom-6'
            }`}
          >
            <motion.div
              key={currentStep.id}
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-lg pointer-events-auto rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] shadow-2xl overflow-hidden"
            >
              {/* Progress bar */}
              <div className="h-1 w-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${((stepIndex + 1) / TOUR_STEPS.length) * 100}%` }}
                />
              </div>

              <div className="p-4 sm:p-5 space-y-3.5">
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <Icon className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono tabular-nums">
                          Step {stepIndex + 1} of {TOUR_STEPS.length}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{currentStep.tabLabel}</span>
                        {targetRect ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                              Highlighted on screen
                            </span>
                          </>
                        ) : isFirstTime && stepIndex === 0 ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Quick Start</span>
                          </>
                        ) : null}
                      </div>
                      <h2 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
                        {currentStep.title}
                      </h2>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleSkip}
                    aria-label="Close tour"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Description */}
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {currentStep.summary}
                </p>

                {/* Highlighted Key Controls / Explanations */}
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 max-h-48 overflow-y-auto pr-1">
                  {currentStep.highlights.map((item, idx) => (
                    <div key={idx} className="text-xs leading-relaxed">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {item.label}:{' '}
                      </span>
                      <span className="text-slate-600 dark:text-slate-400">{item.detail}</span>
                    </div>
                  ))}
                </div>

                {/* Footer Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-1" role="tablist" aria-label="Tour steps">
                    {TOUR_STEPS.map((s, idx) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setStepIndex(idx)}
                        aria-label={`Go to step ${idx + 1}: ${s.title}`}
                        className={`h-2 rounded-full transition-all cursor-pointer ${
                          idx === stepIndex
                            ? 'w-5 bg-emerald-500'
                            : 'w-2 bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600'
                        }`}
                      />
                    ))}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleSkip}
                      className="px-2.5 py-2 rounded-lg text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer whitespace-nowrap"
                    >
                      Skip Tour
                    </button>

                    {!isFirst && (
                      <button
                        type="button"
                        onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back</span>
                      </button>
                    )}

                    {isLast ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onClose(true);
                            onNavigateTab('manual');
                          }}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                        >
                          <HelpCircle className="w-3.5 h-3.5" />
                          <span>Manual</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleFinish}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:opacity-95 cursor-pointer whitespace-nowrap"
                        >
                          <span>Finish Tour</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:opacity-95 cursor-pointer whitespace-nowrap"
                      >
                        <span>Next</span>
                        <ArrowRight className="w-3.5 h-3.5" />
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
