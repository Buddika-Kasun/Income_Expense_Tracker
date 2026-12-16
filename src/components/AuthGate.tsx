import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, BarChart3, CalendarCheck2, Moon, SlidersHorizontal, Sun } from 'lucide-react';
import {
  CARD_HOVER,
  FINPULSE_EASE,
  LOGO_PULSE_ANIMATE,
  LOGO_PULSE_TRANSITION,
} from '../lib/motion';
import { TermsConditionsView } from './TermsConditionsView';

interface AuthGateProps {
  onSignIn: () => Promise<void>;
  loading: boolean;
  error: string | null;
  isDark: boolean;
  onToggleTheme: () => void;
}

export function AuthGate({ onSignIn, loading, error, isDark, onToggleTheme }: AuthGateProps) {
  const [showTerms, setShowTerms] = useState(false);

  const openTermsPage = () => {
    setShowTerms(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (showTerms) {
    return (
      <TermsConditionsView
        standalone
        backLabel="Back to Sign In"
        isDark={isDark}
        onToggleTheme={onToggleTheme}
        onBack={() => {
          setShowTerms(false);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
    );
  }

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-[#090d14] text-slate-900 dark:text-slate-100 flex flex-col justify-between px-4 py-4 sm:px-8">
      <header className="max-w-6xl w-full mx-auto flex items-center justify-between gap-8">
        <motion.div
          initial={{ opacity: 0, x: -14 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.28, ease: FINPULSE_EASE }}
          className="flex items-center gap-1.5 shrink-0"
        >
          <motion.img
            src="/android-chrome-512x512.png"
            alt="FinPulse logo"
            animate={LOGO_PULSE_ANIMATE}
            transition={LOGO_PULSE_TRANSITION}
            whileHover={{ scale: 1.1, rotate: -4 }}
            className="w-8 h-8 rounded object-contain shrink-0 will-change-transform"
          />
          <span className="font-display text-base font-bold tracking-tight whitespace-nowrap">
            FinPulse
          </span>
        </motion.div>
        <motion.button
          type="button"
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.96 }}
          onClick={onToggleTheme}
          aria-label="Toggle color theme"
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          <span>{isDark ? "Light mode" : "Dark mode"}</span>
        </motion.button>
      </header>

      <main className="max-w-5xl w-full mx-auto py-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: FINPULSE_EASE }}
          className="lg:col-span-7 space-y-6"
        >
          <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400 tracking-wide">
            Personal Pay-Cycle & Analytics Workspace
          </p>
          <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
            Replace manual expense spreadsheets with live cycle intelligence.
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-400 max-w-xl leading-relaxed">
            Track salary-to-salary cycles, recurring monthly obligations,
            Good-Day discipline, and cross-cycle comparisons—with full control
            over categories, colors, currencies, chart types, and dashboard
            layout.
          </p>

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-4">
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              onClick={onSignIn}
              disabled={loading}
              className="inline-flex items-center justify-center gap-3 px-6 py-3.5 rounded-xl bg-slate-900 dark:bg-emerald-500 text-white dark:text-slate-950 font-semibold text-sm hover:opacity-95 transition-opacity disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <svg
                className="w-4 h-4 shrink-0"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
              <span>{loading ? "Signing in..." : "Continue with Google"}</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </motion.button>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Includes pre-loaded salary cycle & To-Do matrix starter workspace
            </span>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            By continuing, you agree to our{' '}
            <button
              type="button"
              onClick={openTermsPage}
              className="text-slate-700 dark:text-slate-300 hover:text-emerald-600 dark:hover:text-emerald-400 underline underline-offset-2 font-medium cursor-pointer"
            >
              Terms &amp; Conditions
            </button>
            .
          </p>

          {error && (
            <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
        </motion.div>

        <div className="lg:col-span-5 space-y-3">
          <motion.div
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.3, delay: 0.06, ease: FINPULSE_EASE }}
            whileHover={CARD_HOVER}
            className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"
          >
            <div className="flex items-start gap-3.5">
              <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                <CalendarCheck2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-sm font-semibold">
                  Pay-Cycle & To-Do Matrix
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Combine salary-to-salary ledgers with a cross-month recurring
                  commitments grid supporting full, unpaid, and partial actual
                  payments.
                </p>
              </div>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.3, delay: 0.13, ease: FINPULSE_EASE }}
            whileHover={CARD_HOVER}
            className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"
          >
            <div className="flex items-start gap-3.5">
              <div className="p-2 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 shrink-0">
                <BarChart3 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-sm font-semibold">
                  Pace, Good Days & Forecasting
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Track elapsed cycle days vs. total usage, toggle savings out
                  of pace alerts, and compare spending across cycles and months.
                </p>
              </div>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.3, delay: 0.2, ease: FINPULSE_EASE }}
            whileHover={CARD_HOVER}
            className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"
          >
            <div className="flex items-start gap-3.5">
              <div className="p-2 rounded-lg bg-violet-500/10 text-violet-600 dark:text-violet-400 shrink-0">
                <SlidersHorizontal className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-sm font-semibold">
                  Complete Layout Freedom
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Customize types, colors, currency & date formats, add KPI
                  cards, switch chart types inline, and arrange your dashboard
                  freely.
                </p>
              </div>
            </div>
          </motion.div>
        </div>
      </main>

      <footer className="max-w-6xl w-full mx-auto text-xs text-slate-500 dark:text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>FinPulse Personal Finance</span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={openTermsPage}
            className="text-slate-600 dark:text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 underline-offset-2 hover:underline transition-colors cursor-pointer"
          >
            Terms &amp; Conditions
          </button>
        </div>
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
