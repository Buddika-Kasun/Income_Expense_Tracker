import { motion } from 'motion/react';
import {
  ArrowUpRight,
  Check,
  Compass,
  Copy,
  ExternalLink,
  Mail,
  MessageSquarePlus,
  Search,
  Send,
  Star,
  UserCheck,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../lib/api';
import { formatDisplayDate } from '../lib/formatters';
import {
  FeedbackCategory,
  FeedbackStatus,
  UserFeedbackItem,
  UserPreferences,
  UserProfile,
} from '../shared/types';

type ManualTargetTab = 'overview' | 'ledger' | 'matrix' | 'analytics' | 'customize';

interface ManualViewProps {
  user: UserProfile;
  preferences: UserPreferences;
  onStartTour: () => void;
  onNavigateTab: (tab: ManualTargetTab) => void;
}

interface ManualSection {
  id: string;
  number: string;
  title: string;
  targetTab?: ManualTargetTab;
  targetLabel?: string;
  summary: string;
  steps: string[];
  keywords: string;
}

const MANUAL_SECTIONS: ManualSection[] = [
  {
    id: 'side-menu-navigation',
    number: '01',
    title: 'Side Menu & Navigation Bar Guide',
    targetTab: 'overview',
    targetLabel: 'Open Overview',
    summary:
      'Use the left sidebar on desktop (or the pinned bottom bar on mobile) to jump between every workspace module:',
    steps: [
      'Overview: Overall cross-cycle KPI totals, multi-cycle comparison charts, customizable layout, and the Visual Card Builder.',
      'Ledger: Your primary day-to-day workspace for creating salary pay cycles, logging Income/Expense/Savings, filtering entries, and expanding per-cycle charts.',
      'To-Do Matrix: Rolling monthly checklist for fixed recurring obligations (Savings, Home Bills, Rent, Fuel) with Paid, Unpaid, and Partial payment support.',
      'Analytics: Side-by-side cycle comparisons, Year-over-Year trends, Smart Suggestions, and long-term Financial Plans.',
      'Customize (Setup): Manage custom categories, icons, colors, currency symbols, date formats, Light/Dark theme, and accent color.',
      'Help & Manual: Complete instructions, Start Guided Tour replay button, developer details, and the User Feedback form (Admin & Dev Tools tabs appear automatically when configured).',
    ],
    keywords: 'side menu navigation sidebar bottom bar tabs overview ledger matrix analytics setup manual admin dev',
  },
  {
    id: 'important-buttons',
    number: '02',
    title: 'Important Buttons & Quick Actions Reference',
    targetTab: 'ledger',
    targetLabel: 'Open Ledger',
    summary:
      'Key action buttons across the top header, Overview, and Ledger keep daily tracking fast:',
    steps: [
      '+ New Cycle (Ledger) / Create First Cycle (Overview): Starts a new salary pay cycle. Enter a Start Date and Status (RUNNING needs no End Date until closed).',
      'Quick Entry (Top Header): Always pinned once a cycle exists—lets you record any Income, Expense, or Savings entry from any screen.',
      'Add Entry (Ledger): Logs a transaction directly into the currently selected cycle (also appears in a sticky top bar as you scroll down).',
      'Edit Cycle & Close Cycle (Ledger): Adjust cycle dates/status anytime, or close a running cycle with optional Remaining Balance rollover into a new cycle.',
      'Create Card & Customize Layout (Overview): Reorder/resize dashboard cards or build custom KPI/chart cards safely without SQL.',
      'Import Sheet, Export CSV & Print PDF (Ledger): Migrate .csv/.xlsx/.ods spreadsheets into a cycle or export clean statements.',
    ],
    keywords: 'buttons new cycle create cycle quick entry add entry edit close import export print create card customize layout',
  },
  {
    id: 'ledger-intro-filters-graphs',
    number: '03',
    title: 'Ledger Page Intro: Daily Smart Budget, Pace & Graphs',
    targetTab: 'ledger',
    targetLabel: 'Open Ledger',
    summary:
      'The Ledger page combines daily budget guardrails, cycle-level KPIs, collapsible charts, and multi-layered table filtrations in one place:',
    steps: [
      'Daily Smart Budget Limit (Live Rollover): Uses 98% of cycle income as a safe pool—leftover today rolls forward to boost tomorrow, overspending trims future daily limits, and warnings appear at 95% and 100% of total income. Starts hidden on Ledger while highlighting your Remaining Today amount (click Show to expand).',
      'Clickable Card Info (i): Every KPI card, chart, and table across FinPulse includes a small (i) icon—tap it anytime to view what the card shows and how it is calculated.',
      'Cycle Summary & Good Days: Tracks Total Income, Total Expense, Remaining Balance, Total Days, Expense Days, Good Days (zero-outflow days), Spent Days %, and Salary Usage %.',
      'Pre-built Cards Library & Create Card: Open Pre-built Cards to add daily budget cards or click Create Card to build your own custom cards.',
      'Pace Mode Toggle (Pace: With Savings vs. Consumption Only): Switch whether savings transfers count toward your budget-pace percentage.',
      'Collapsible Graphs & Tables: Type wise Expenses, Type wise Share, and Date wise Expenses cards start collapsed for a clean layout—click any card header (or eye icon) to expand or hide it.',
      'Inline Graph Type Switchers: Inside expanded chart headers, click the Donut, Bar, Line, or Area icon buttons to switch chart visualizations immediately.',
      'Search & Filtrations: Above the transactions table, combine the Search box (description, note, category), Nature tabs (All, Income, Expense, Savings), and the All Categories dropdown.',
      'Column Sorting: Click the small sort arrows in any table column header (Date, Description, Type, Note, Amount, or Type/Date pivots) to sort ascending or descending.',
    ],
    keywords: 'ledger intro daily smart budget remaining today rollover 98% 95% card info icon pace good days daily spend allowance prebuilt card builder graphs charts donut bar line area collapse eye filter search nature category sort arrows',
  },
  {
    id: 'overview-builder',
    number: '04',
    title: 'Overview Dashboard, Daily Budget & Visual Card Builder',
    targetTab: 'overview',
    targetLabel: 'Open Overview',
    summary:
      'The Overview tab features your live Daily Smart Budget Limit card at the top followed by cross-cycle totals—Overall Income, Outflow, Core Consumption, Savings & Rate, Net Balance, and Good-Day Discipline.',
    steps: [
      'Tap the small (i) icon on any Overview card, leaderboard, or chart to see its exact formula and usage tips.',
      'Click Customize Layout to rearrange cards with left/right arrows, resize any widget between 1 and 4 columns, hide cards, or Reset Layout.',
      'Switch chart styles directly on any chart card between Bar, Stacked Bar, Line, Area, and Donut views.',
      'Click Create Card to build custom KPI or chart cards from Ledger Entries, Billing Cycles, To-Do Matrix, or Financial Plans using safe visual filters and aggregations.',
    ],
    keywords: 'overview dashboard daily smart budget card info icon widgets chart bar donut line area card builder layout',
  },
  {
    id: 'todo-matrix',
    number: '05',
    title: 'To-Do Matrix (Recurring Monthly Obligations)',
    targetTab: 'matrix',
    targetLabel: 'Open Matrix',
    summary:
      'Manage fixed monthly obligations (Savings, Home Bills, Rent, Fuel, Subscriptions) in a rolling month-by-month checklist with live totals and partial payment tracking:',
    steps: [
      'Summary Cards: See Planned Monthly Total, Paid amount for the latest month, and Unpaid Pending balance at a glance.',
      'Add Item & Add Month: Click Add Item to create a recurring obligation with a Planned Monthly Value and category (Expense or Savings). Click Add Month to append any calendar month column.',
      'One-Tap Paid/Unpaid & Partial Payments (✎): Click any month cell to toggle Paid/Unpaid immediately, or click the pencil (✎) icon to log an actual partial/adjusted amount without altering the planned baseline.',
      'Show All Months & Sortable Columns: Toggle between Latest 3 months and All months, remove unwanted month columns (×), and click column header arrows to sort by Name, Planned Value, any Month, or Total Paid.',
      'Item Detail Page & Archive: Click any obligation name to open its dedicated multi-month payment history page, use Archive to pause old items (or Show Archived to view them), or click Import Matrix to load spreadsheets.',
    ],
    keywords: 'matrix todo bills fixed monthly recurring paid unpaid partial archive import month detail history sort',
  },
  {
    id: 'analytics-plans',
    number: '06',
    title: 'Cross-Cycle Analytics, Smart Insights & Financial Plans',
    targetTab: 'analytics',
    targetLabel: 'Open Analytics',
    summary:
      'Compare spending discipline across cycles, inspect Year-over-Year comparisons, review automated Smart Suggestions, and manage long-term savings targets.',
    steps: [
      '50 / 30 / 20 Budget Rule & Achievement: Automatically scores your spending against 50% Needs, 30% Wants, and 20% Savings & Debt with Achieved, Good, Over, or Bad status badges, plus customizable category-to-bucket mapping.',
      'Spending Behavior & Category Benchmarking: Inspect Average/Median transaction sizes, Weekday vs. Weekend spending split, Fixed Matrix coverage, and a sortable Category Drift table comparing your selected cycle against your all-time average.',
      'Analytics Card Library: Add pre-built 50/30/20 or behavioral cards from the Pre-built Cards drawer, or click Create Card to build custom cycle/all-time analytics cards.',
      'Use the Cycle Comparison chart and table to track whether your savings rate and Good-Day percentage are improving cycle over cycle.',
      'Review Smart Suggestions for early warnings when a category spikes, pace runs hot, or recurring obligations remain unpaid.',
      'Create Financial Plans with target amounts and target dates—FinPulse calculates the required monthly savings pace and lets you log contributions quickly.',
    ],
    keywords: 'analytics 50 30 20 needs wants savings debt insights suggestions plans goals savings rate yoy comparison behavior weekend drift',
  },
  {
    id: 'customization',
    number: '07',
    title: 'Customization: Currencies, Dates, Theme, Pace & Custom Types',
    targetTab: 'customize',
    targetLabel: 'Open Customize',
    summary:
      'Personalize regional formats, visual appearance, budget pace calculation rules, and your full library of transaction categories:',
    steps: [
      'Currency & Presets: Enter any Currency Symbol and Code (then click Apply) or pick quick presets (Rs LKR, $ USD, € EUR, £ GBP, ¥ JPY), plus Symbol Placement (Prefix/Suffix) and Decimal Precision (2 decimals or whole numbers).',
      'Date & Matrix Formats: Independently choose how dates appear in Ledgers (e.g. 2026-Dec-03, 03/12/2026, yyyy-MM-dd) and how month columns display in the To-Do Matrix (Oct -2026 or 10/2026).',
      'Theme, Accent & Pace Engine: Switch between Dark, Light, or System theme, pick a Primary Accent Color, toggle Include Savings in Cycle Pace (vs. Consumption-Only tracking), or click Restore Default Dashboard Layout.',
      'Create Custom Transaction Types: Add categories with a Name, Nature (Income, Expense, or Savings), Icon, and custom Hex Color—immediately available across Ledgers, Quick Entry, Charts, and Matrix.',
      'Edit, Reorder & Delete Types: Rename any existing category inline, change its Nature/Icon/Color, move priority up or down (↑/↓), or delete unused types.',
    ],
    keywords: 'customize setup theme dark light system accent currency symbol code prefix suffix decimals date format matrix month pace engine restore layout icons colors types reorder',
  },
];

const CATEGORY_OPTIONS: Array<{ value: FeedbackCategory; label: string }> = [
  { value: 'FEATURE', label: 'Feature Request' },
  { value: 'IMPROVEMENT', label: 'Improvement' },
  { value: 'BUG', label: 'Bug Report' },
  { value: 'GENERAL', label: 'General Feedback' },
];

const STATUS_LABELS: Record<FeedbackStatus, { label: string; className: string }> = {
  NEW: {
    label: 'Submitted',
    className: 'text-sky-600 dark:text-sky-400',
  },
  REVIEWED: {
    label: 'Reviewed',
    className: 'text-amber-600 dark:text-amber-400',
  },
  PLANNED: {
    label: 'Planned',
    className: 'text-violet-600 dark:text-violet-400',
  },
  RESOLVED: {
    label: 'Resolved',
    className: 'text-emerald-600 dark:text-emerald-400',
  },
};

export function ManualView({
  user,
  preferences,
  onStartTour,
  onNavigateTab,
}: ManualViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedEmail, setCopiedEmail] = useState(false);

  // Feedback form state
  const [category, setCategory] = useState<FeedbackCategory>('IMPROVEMENT');
  const [rating, setRating] = useState<number>(5);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  const [myFeedbacks, setMyFeedbacks] = useState<UserFeedbackItem[]>([]);
  const [loadingFeedbacks, setLoadingFeedbacks] = useState(true);

  const developerEmail = 'buddikakasun80@gmail.com';
  const developerLinkedIn = 'https://www.linkedin.com/in/buddika-kasun/';

  const loadMyFeedbacks = useCallback(async () => {
    setLoadingFeedbacks(true);
    try {
      const data = await apiRequest<{ feedbacks: UserFeedbackItem[] }>('/api/feedback/mine');
      setMyFeedbacks(data.feedbacks || []);
    } catch {
      // Keep quiet on initial load if offline
    } finally {
      setLoadingFeedbacks(false);
    }
  }, []);

  useEffect(() => {
    loadMyFeedbacks();
  }, [loadMyFeedbacks]);

  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return MANUAL_SECTIONS;
    return MANUAL_SECTIONS.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.summary.toLowerCase().includes(q) ||
        s.keywords.toLowerCase().includes(q) ||
        s.steps.some((st) => st.toLowerCase().includes(q))
    );
  }, [searchQuery]);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(developerEmail);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) return;
    setSubmitting(true);
    setSubmitError(null);
    setSubmitSuccess(null);
    try {
      await apiRequest<UserFeedbackItem>('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({
          category,
          rating,
          subject: subject.trim(),
          message: message.trim(),
        }),
      });
      setSubject('');
      setMessage('');
      setRating(5);
      setSubmitSuccess('Thank you! Your feedback has been sent to the Admin & Developer team.');
      await loadMyFeedbacks();
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error ? err.message : 'Unable to submit feedback right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner: Help & Manual Header + Replay Tour Button */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5"
      >
        <div className="space-y-2 max-w-2xl">
          <div className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
            Help Center · User Manual · Developer Support
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
            FinPulse User Manual & Support Guide
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Learn how every module works—from salary pay-cycle tracking and Good-Day pace analytics
            to recurring To-Do matrices, custom cards, and spreadsheet imports. Need a live
            walkthrough? Launch the guided assistant tour anytime.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onStartTour}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:opacity-95 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Compass className="w-4 h-4" />
            <span>Start Guided Tour</span>
          </button>
          <a
            href="#user-feedback"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>Send Feedback</span>
          </a>
        </div>
      </motion.div>

      {/* Section 1: About FinPulse & Developer Details */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3 flex flex-col justify-between">
          <div className="space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              About FinPulse & Why It Was Developed
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              FinPulse is an animated, database-backed personal finance and pay-cycle command center
              designed for individuals who manage money from payday to payday rather than rigid
              1st-to-30th calendar months.
            </p>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              <strong className="font-semibold text-slate-800 dark:text-slate-200">
                Development Purpose:
              </strong>{' '}
              Created to replace manual multi-tab expense spreadsheets that require repetitive
              formulas, fragile copy-pasting, and static charts. FinPulse turns those workflows into
              real-time pay-cycle ledgers, automated Good-Day & Pace insights, recurring To-Do
              obligation matrices, and a fully customizable dashboard—accessible securely across
              desktop and mobile with your Google account.
            </p>
          </div>
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>React + TypeScript</span>
            <span aria-hidden="true">·</span>
            <span>Tailwind CSS</span>
            <span aria-hidden="true">·</span>
            <span>PostgreSQL + Drizzle ORM</span>
            <span aria-hidden="true">·</span>
            <span>Firebase Google Auth</span>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Developer & Contact Details
            </h2>

            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-display font-bold text-sm shrink-0">
                BK
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  Buddika Kasun
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Creator & Full-Stack Developer
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-1 text-xs">
              <div className="flex items-center justify-between gap-2 py-2 border-y border-slate-100 dark:border-slate-800">
                <a
                  href={`mailto:${developerEmail}`}
                  className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-400 font-mono truncate"
                >
                  <Mail className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  <span className="truncate">{developerEmail}</span>
                </a>
                <button
                  type="button"
                  onClick={handleCopyEmail}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 text-[11px] font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  {copiedEmail ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-500" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              <a
                href={developerLinkedIn}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 py-1.5 text-slate-700 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-400"
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <UserCheck className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  <span className="truncate">linkedin.com/in/buddika-kasun</span>
                </span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              </a>
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Reach out directly for bug reports, workflow suggestions, spreadsheet import help, or
            collaboration.
          </p>
        </div>
      </div>

      {/* Section 2: Searchable Step-by-Step User Manual */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Complete Feature Manual
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Browse instructions by module or jump directly to any workspace screen.
            </p>
          </div>

          <div className="relative w-full sm:w-72 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search manual (e.g. rollover, matrix)..."
              className="w-full min-w-0 max-w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>
        </div>

        {filteredSections.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
            <p>No manual sections matched "{searchQuery}".</p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-emerald-600 dark:text-emerald-400 font-semibold underline cursor-pointer"
            >
              Show all sections
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {filteredSections.map((section) => (
              <div key={section.id} className="py-5 first:pt-2 last:pb-1 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 max-w-3xl">
                    <h3 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
                      <span className="font-mono text-emerald-600 dark:text-emerald-400 mr-2">
                        {section.number}.
                      </span>
                      {section.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {section.summary}
                    </p>
                  </div>

                  {section.targetTab && section.targetLabel && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab(section.targetTab!)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>{section.targetLabel}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <ul className="space-y-1.5 pl-1">
                  {section.steps.map((step, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed"
                    >
                      <span className="text-slate-400 font-mono shrink-0">•</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Section 3: User Feedback Submission & History */}
      <div
        id="user-feedback"
        className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start"
      >
        <form
          onSubmit={handleFeedbackSubmit}
          className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-4 min-w-0 overflow-hidden"
        >
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Submit User Feedback
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 break-words">
              Sending as <span className="font-mono">{user.email}</span>. All submissions are
              reviewed in the Admin Portal.
            </p>
          </div>

          <div className="space-y-1.5 min-w-0">
            <label className="block text-xs font-medium text-slate-500">Feedback Type</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 min-w-0">
              {CATEGORY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setCategory(opt.value)}
                  className={`px-2 py-2 rounded-lg border text-xs font-medium text-center cursor-pointer transition-colors sm:whitespace-nowrap ${
                    category === opt.value
                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 min-w-0">
            <label className="block text-xs font-medium text-slate-500">
              Experience Rating ({rating} / 5)
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((starVal) => (
                <button
                  key={starVal}
                  type="button"
                  onClick={() => setRating(starVal)}
                  aria-label={`Rate ${starVal} out of 5`}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-amber-400 cursor-pointer"
                >
                  <Star
                    className={`w-4 h-4 ${
                      starVal <= rating
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-slate-300 dark:text-slate-700'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1 min-w-0">
            <label className="block text-xs font-medium text-slate-500">Subject</label>
            <input
              type="text"
              required
              maxLength={120}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Short summary (e.g., Add export for To-Do Matrix)"
              className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
            />
          </div>

          <div className="space-y-1 min-w-0">
            <label className="block text-xs font-medium text-slate-500">Details / Message</label>
            <textarea
              required
              rows={4}
              maxLength={2000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe your suggestion, issue, or how FinPulse can work better for you..."
              className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40 resize-y"
            />
          </div>

          {submitError && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
              {submitError}
            </div>
          )}

          {submitSuccess && (
            <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-700 dark:text-emerald-300">
              {submitSuccess}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:opacity-95 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submitting ? 'Sending...' : 'Submit Feedback'}</span>
            </button>
          </div>
        </form>

        {/* Submitted Feedbacks History */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Your Submitted Feedback
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Track status updates and developer replies.
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {myFeedbacks.length} {myFeedbacks.length === 1 ? 'item' : 'items'}
            </span>
          </div>

          {loadingFeedbacks ? (
            <div className="space-y-2.5">
              {Array.from({ length: 2 }).map((_, i) => (
                <div
                  key={i}
                  className="h-20 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 animate-pulse"
                />
              ))}
            </div>
          ) : myFeedbacks.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl px-4">
              You have not submitted any feedback yet. Share an idea or issue on the left and it
              will appear here.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[420px] overflow-y-auto pr-1">
              {myFeedbacks.map((fb) => {
                const st = STATUS_LABELS[fb.status] || STATUS_LABELS.NEW;
                return (
                  <div key={fb.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {fb.subject}
                      </div>
                      <span className={`text-xs font-semibold shrink-0 ${st.className}`}>
                        {st.label}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{CATEGORY_OPTIONS.find((c) => c.value === fb.category)?.label || fb.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{fb.rating}/5 stars</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">
                        {formatDisplayDate(fb.createdAt.slice(0, 10), preferences.dateFormat)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                      {fb.message}
                    </p>
                    {fb.adminNote && (
                      <div className="pt-1.5 text-xs text-emerald-700 dark:text-emerald-300">
                        <span className="font-semibold">Admin Reply: </span>
                        <span>{fb.adminNote}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
