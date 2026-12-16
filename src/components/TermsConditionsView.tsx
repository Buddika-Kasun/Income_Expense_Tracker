import { motion } from 'motion/react';
import { ArrowLeft, FileText, Mail, Moon, ShieldCheck, Sun } from 'lucide-react';
import { FINPULSE_EASE } from '../lib/motion';

interface TermsConditionsViewProps {
  onBack: () => void;
  backLabel?: string;
  standalone?: boolean;
  isDark?: boolean;
  onToggleTheme?: () => void;
  onOpenFeedback?: () => void;
}

interface TermsSection {
  id: string;
  number: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
}

const TERMS_SECTIONS: TermsSection[] = [
  {
    id: 'acceptance',
    number: '01',
    title: 'Acceptance of Terms',
    paragraphs: [
      'By accessing, creating an account in, or continuing to use FinPulse, you agree to be bound by these Terms & Conditions. If you do not agree with any part of these terms, please discontinue use of the application.',
      'These terms govern your use of all FinPulse workspaces, including Pay-Cycle Ledgers, Scheduled To-Do planning, Analytics, Financial Plans, Official Statements, and Customization settings.',
    ],
  },
  {
    id: 'purpose-not-advice',
    number: '02',
    title: 'Service Purpose & No Financial Advice',
    paragraphs: [
      'FinPulse is a personal budgeting, cashflow tracking, and planning workspace designed to help you organize your income, expenses, savings goals, and recurring obligations across custom pay cycles.',
      'All metrics, daily budget limits, Good-Day indicators, 50/30/20 rule scores, forecasts, and downloadable statements are generated strictly from the numbers and schedules you enter. FinPulse does not provide licensed financial, investment, tax, accounting, or legal advice.',
    ],
  },
  {
    id: 'accounts-preferences',
    number: '03',
    title: 'User Accounts & Regional Preferences',
    paragraphs: [
      'You are responsible for maintaining the security of your sign-in account and any device used to access FinPulse, as well as all entries, edits, and deletions performed under your session.',
      'For accurate daily limits, overdue checks, and statement timestamps, please keep your Country, Timezone, Currency, and Date Format preferences up to date in the Customize section.',
    ],
  },
  {
    id: 'data-ownership',
    number: '04',
    title: 'Your Financial Records & Ownership',
    paragraphs: [
      'You retain full ownership of all financial records you create or import into FinPulse, including pay cycles, ledger entries, custom categories, scheduled To-Dos, financial plans, and dashboard layouts.',
      'You may export your ledger data or financial statements in CSV or PDF format at any time for personal archiving or offline review.',
    ],
  },
  {
    id: 'privacy-handling',
    number: '05',
    title: 'Privacy & Data Protection',
    paragraphs: [
      'FinPulse collects and stores only the profile details and personal finance records required to run your workspace, synchronize your sessions across devices, and respond to feedback you choose to submit.',
    ],
    bullets: [
      'Your personal financial entries are private to your account and are never sold or rented to third parties.',
      'Optional feedback messages or ratings you submit may be reviewed by workspace administrators solely to improve product quality and resolve reported issues.',
      'You may request clarification or report privacy concerns anytime through the contact details listed below.',
    ],
  },
  {
    id: 'acceptable-use',
    number: '06',
    title: 'Acceptable Use',
    paragraphs: [
      'You agree to use FinPulse only for lawful personal or authorized evaluation purposes. You must not:',
    ],
    bullets: [
      'Attempt to access another user’s workspace, records, or restricted administrative areas without authorization.',
      'Disrupt, overload, or interfere with the normal operation or availability of the service.',
      'Upload malformed or misleading spreadsheets intended to impair application behavior or misrepresent records.',
    ],
  },
  {
    id: 'imports-statements',
    number: '07',
    title: 'Imported Spreadsheets & Exported Statements',
    paragraphs: [
      'When importing external spreadsheets or exporting PDF and CSV statements, you are responsible for reviewing categories, dates, currency amounts, and totals for completeness and accuracy before relying on them or submitting them to external parties.',
      'Generated statements reflect only the entries recorded inside FinPulse for the chosen date range and timezone.',
    ],
  },
  {
    id: 'availability-updates',
    number: '08',
    title: 'Service Availability & Feature Changes',
    paragraphs: [
      'We continually refine FinPulse to improve speed, reliability, and usability. Features, layouts, or calculation helpers may evolve or be updated over time, and brief maintenance windows may occasionally occur.',
    ],
  },
  {
    id: 'liability',
    number: '09',
    title: 'Disclaimer & Limitation of Liability',
    paragraphs: [
      'FinPulse is provided on an "as is" and "as available" basis without warranties of any kind, whether express or implied, including uninterrupted availability or suitability for a particular financial or regulatory purpose.',
      'To the fullest extent permitted by applicable law, FinPulse and its creator shall not be liable for any indirect, incidental, consequential, or financial losses arising from reliance on self-entered budgets, forecasts, or temporary service interruptions.',
    ],
  },
  {
    id: 'changes-contact',
    number: '10',
    title: 'Updates to Terms & Contact Information',
    paragraphs: [
      'These Terms & Conditions may be updated periodically to reflect product improvements or policy clarifications. Continued use of FinPulse after an update constitutes acceptance of the revised terms.',
      'If you have questions regarding these Terms & Conditions, please contact Buddika Kasun at buddikakasun80@gmail.com or reach out via the feedback form in Help & Manual.',
    ],
  },
];

export function TermsConditionsView({
  onBack,
  backLabel = 'Back',
  standalone = false,
  isDark = false,
  onToggleTheme,
  onOpenFeedback,
}: TermsConditionsViewProps) {
  const content = (
    <div className="space-y-6 max-w-4xl mx-auto w-full">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: FINPULSE_EASE }}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{backLabel}</span>
          </button>

          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>FinPulse Service Policy</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">Effective Dec 2026</span>
          </div>
        </div>

        <div className="space-y-2 pt-1">
          <div className="flex items-center gap-2 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span>Legal & Service Terms</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white [text-wrap:balance]">
            Terms & Conditions
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
            Clear terms explaining how FinPulse works for personal pay-cycle budgeting, how your
            financial records remain yours, and the guidelines for safe use of the service.
          </p>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-1.5">
          {TERMS_SECTIONS.map((sec) => (
            <a
              key={sec.id}
              href={`#terms-${sec.id}`}
              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors whitespace-nowrap"
            >
              <span className="font-mono text-emerald-600 dark:text-emerald-400 mr-1">
                {sec.number}
              </span>
              {sec.title}
            </a>
          ))}
        </div>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, delay: 0.04, ease: FINPULSE_EASE }}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-5 sm:px-6 divide-y divide-slate-100 dark:divide-slate-800/80"
      >
        {TERMS_SECTIONS.map((sec) => (
          <section
            key={sec.id}
            id={`terms-${sec.id}`}
            className="py-5 sm:py-6 space-y-2.5 scroll-mt-20"
          >
            <h2 className="font-display text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
              <span className="font-mono text-emerald-600 dark:text-emerald-400 mr-2">
                {sec.number}.
              </span>
              {sec.title}
            </h2>

            {sec.paragraphs.map((p, idx) => (
              <p
                key={idx}
                className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed"
              >
                {p}
              </p>
            ))}

            {sec.bullets && sec.bullets.length > 0 && (
              <ul className="space-y-1.5 pt-1 pl-1">
                {sec.bullets.map((bullet, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed"
                  >
                    <span className="text-slate-400 font-mono shrink-0">•</span>
                    <span>{bullet}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </motion.div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2.5 text-xs text-slate-600 dark:text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5 sm:mt-0" />
          <span>
            Questions about these Terms & Conditions? Contact{' '}
            <a
              href="mailto:buddikakasun80@gmail.com"
              className="font-mono text-slate-800 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-400 underline-offset-2 hover:underline"
            >
              buddikakasun80@gmail.com
            </a>
            .
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenFeedback && (
            <button
              type="button"
              onClick={onOpenFeedback}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Help & Feedback</span>
            </button>
          )}
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:opacity-95 cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{backLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );

  if (!standalone) {
    return content;
  }

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-[#090d14] text-slate-900 dark:text-slate-100 flex flex-col justify-between px-4 py-4 sm:px-8">
      <header className="max-w-4xl w-full mx-auto flex items-center justify-between gap-4 pb-6">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 shrink-0 cursor-pointer group"
        >
          <img
            src="/android-chrome-512x512.png"
            alt="FinPulse logo"
            className="w-8 h-8 rounded object-contain shrink-0"
          />
          <span className="font-display text-base font-bold tracking-tight whitespace-nowrap group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
            FinPulse
          </span>
        </button>

        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle color theme"
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span>{isDark ? 'Light mode' : 'Dark mode'}</span>
          </button>
        )}
      </header>

      <main className="flex-1 py-2">{content}</main>

      <footer className="max-w-4xl w-full mx-auto pt-8 text-xs text-slate-500 dark:text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <span>FinPulse Personal Finance</span>
        <span>
          Developed by &nbsp;
          <a
            href="https://www.linkedin.com/in/buddika-kasun/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-emerald-600 hover:text-emerald-600 dark:hover:text-emerald-400 underline-offset-2 hover:underline transition-colors font-bold"
          >
            Buddika Kasun
          </a>
        </span>
      </footer>
    </div>
  );
}
