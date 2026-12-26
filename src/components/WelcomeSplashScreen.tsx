import { motion } from 'motion/react';
import { BarChart3, CalendarCheck2, SlidersHorizontal } from 'lucide-react';
import {
  FINPULSE_EASE,
  LOGO_PULSE_ANIMATE,
  LOGO_PULSE_TRANSITION,
} from '../lib/motion';

interface WelcomeSplashScreenProps {
  userName?: string | null;
  statusMessage?: string;
  compact?: boolean;
}

export function WelcomeSplashScreen({
  userName,
  statusMessage = 'Preparing your FinPulse workspace...',
  compact = false,
}: WelcomeSplashScreenProps) {
  const firstName = userName?.trim().split(/\s+/)[0] || '';

  return (
    <div
      className={`${
        compact ? 'min-h-[68dvh] py-4 sm:py-6' : 'min-h-dvh px-4 py-5 sm:px-8'
      } bg-slate-50 dark:bg-[#090d14] text-slate-900 dark:text-slate-100 flex flex-col justify-between`}
    >
      {/* Minimal mobile loading view — no extra cards or verbose copy */}
      <div className="sm:hidden flex-1 flex flex-col items-center justify-center px-6 py-8 text-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.22, ease: FINPULSE_EASE }}
          className="w-full max-w-xs flex flex-col items-center space-y-5"
        >
          <div className="w-16 h-16 rounded-2xl bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center">
            <motion.img
              src="/android-chrome-512x512.png"
              alt="FinPulse logo"
              animate={LOGO_PULSE_ANIMATE}
              transition={LOGO_PULSE_TRANSITION}
              className="w-10 h-10 rounded object-contain will-change-transform"
            />
          </div>

          <div className="space-y-1">
            <div className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              FinPulse
            </div>
            {firstName && (
              <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                Welcome back, {firstName}
              </p>
            )}
          </div>

          <div className="w-48 space-y-2.5">
            <div className="relative h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <motion.div
                initial={{ x: '-100%' }}
                animate={{ x: '200%' }}
                transition={{
                  duration: 1.4,
                  repeat: Infinity,
                  repeatType: 'loop',
                  ease: 'linear',
                }}
                className="h-full w-1/2 rounded-full bg-gradient-to-r from-emerald-400 via-emerald-500 to-sky-500 will-change-transform"
              />
            </div>
            <div className="inline-flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="w-3.5 h-3.5 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin shrink-0" />
              <span>{compact ? 'Loading workspace...' : 'Loading...'}</span>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Tablet & Desktop Welcome Splash */}
      {!compact && (
        <header className="hidden sm:flex max-w-5xl w-full mx-auto items-center justify-between gap-4">
          <motion.div
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.25, ease: FINPULSE_EASE }}
            className="flex items-center gap-2 shrink-0"
          >
            <motion.img
              src="/android-chrome-512x512.png"
              alt="FinPulse logo"
              animate={LOGO_PULSE_ANIMATE}
              transition={LOGO_PULSE_TRANSITION}
              className="w-8 h-8 rounded object-contain shrink-0 will-change-transform"
            />
            <span className="font-display text-base font-bold tracking-tight whitespace-nowrap">
              FinPulse
            </span>
          </motion.div>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Personal Finance Workspace
          </span>
        </header>
      )}

      <main className="hidden sm:block max-w-4xl w-full mx-auto my-auto py-8">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: FINPULSE_EASE }}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-8 lg:p-10 shadow-sm space-y-7"
        >
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/12 border border-emerald-500/25 flex items-center justify-center shrink-0">
              <motion.img
                src="/android-chrome-512x512.png"
                alt="FinPulse"
                animate={LOGO_PULSE_ANIMATE}
                transition={LOGO_PULSE_TRANSITION}
                className="w-8 h-8 rounded object-contain will-change-transform"
              />
            </div>
            <div className="space-y-1 min-w-0">
              <p className="text-xs font-semibold tracking-wide text-emerald-600 dark:text-emerald-400">
                {firstName ? `Welcome back, ${firstName}` : 'Welcome to FinPulse'}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white leading-snug">
                Smart pay-cycle clarity, built around your salary rhythm.
              </h1>
            </div>
          </div>

          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
            Organize income, expenses, and savings per pay cycle, stay on top of
            recurring obligations with Smart Budget Freeze, and track your
            Good-Day discipline at a glance.
          </p>

          <div className="grid grid-cols-3 gap-3">
            <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <CalendarCheck2 className="w-4 h-4" />
              </div>
              <h2 className="font-display text-xs font-semibold text-slate-900 dark:text-white">
                Pay-Cycle Ledger
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Salary-to-salary tracking with cycle rollovers and closing
                summaries.
              </p>
            </div>

            <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1.5">
              <div className="w-8 h-8 rounded-lg bg-sky-500/12 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                <BarChart3 className="w-4 h-4" />
              </div>
              <h2 className="font-display text-xs font-semibold text-slate-900 dark:text-white">
                Daily Pace &amp; Good Days
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Live daily spending allowance, frozen To-Do reserves, and zero-spend
                streaks.
              </p>
            </div>

            <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-1.5">
              <div className="w-8 h-8 rounded-lg bg-violet-500/12 text-violet-600 dark:text-violet-400 flex items-center justify-center">
                <SlidersHorizontal className="w-4 h-4" />
              </div>
              <h2 className="font-display text-xs font-semibold text-slate-900 dark:text-white">
                Analytics &amp; Statements
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                50/30/20 allocation insights, custom cards, and printable statements.
              </p>
            </div>
          </div>

          <div className="pt-2 space-y-2">
            <div className="flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-2.5">
                <span className="w-4 h-4 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin shrink-0" />
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {statusMessage}
                </span>
              </div>
            </div>
            <div className="relative h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <motion.div
                initial={{ x: '-100%' }}
                animate={{ x: '200%' }}
                transition={{
                  duration: 1.5,
                  repeat: Infinity,
                  repeatType: 'loop',
                  ease: 'linear',
                }}
                className="h-full w-1/2 rounded-full bg-gradient-to-r from-emerald-400 via-emerald-500 to-sky-500 will-change-transform"
              />
            </div>
          </div>
        </motion.div>
      </main>

      {!compact && (
        <footer className="hidden sm:flex max-w-5xl w-full mx-auto text-xs text-slate-500 dark:text-slate-500 items-center justify-between">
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
      )}
    </div>
  );
}
