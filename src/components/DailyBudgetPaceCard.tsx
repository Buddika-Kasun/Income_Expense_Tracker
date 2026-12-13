import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  Gauge,
  Plus,
  Snowflake,
} from 'lucide-react';
import { formatCurrency, formatDisplayDate } from '../lib/formatters';
import { CARD_HOVER, FINPULSE_EASE } from '../lib/motion';
import { CycleAnalyticsPayload, UserPreferences } from '../shared/types';
import { CardInfoButton } from './CardInfoButton';

interface DailyBudgetPaceCardProps {
  analytics: CycleAnalyticsPayload;
  preferences: UserPreferences;
  context?: 'overview' | 'ledger';
  dataTour?: string;
  onOpenQuickEntry?: () => void;
  onInspectLedger?: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
}

function ResponsiveMetricAmount({
  amount,
  preferences,
  prefix = '',
  suffix = '',
  mobileIntClass = 'text-base',
}: {
  amount: number;
  preferences: UserPreferences;
  prefix?: string;
  suffix?: string;
  mobileIntClass?: string;
}) {
  const safe = Number.isFinite(amount) ? amount : 0;
  const isNegative = safe < 0;
  const sign = isNegative ? '-' : '';
  const flooredInt = Math.floor(Math.abs(safe)).toLocaleString('en-US', {
    maximumFractionDigits: 0,
  });

  return (
    <>
      <span className="inline-flex items-baseline flex-wrap sm:hidden">
        {(sign || prefix) && (
          <span className="text-[13px] font-bold">
            {sign}
            {prefix}
          </span>
        )}
        {preferences.currencyPlacement === 'suffix' ? (
          <>
            <span className={`${mobileIntClass} font-bold`}>{flooredInt}</span>
            <span className="text-[10px] font-medium opacity-75 ml-0.5">
              {preferences.currencySymbol}
            </span>
          </>
        ) : (
          <>
            <span className="text-[10px] font-medium opacity-75 mr-0.5">
              {preferences.currencySymbol}
            </span>
            <span className={`${mobileIntClass} font-bold`}>{flooredInt}</span>
          </>
        )}
        {suffix && (
          <span className="text-[11px] font-semibold opacity-80">{suffix}</span>
        )}
      </span>
      <span className="hidden sm:inline">
        {prefix}
        {formatCurrency(safe, preferences)}
        {suffix}
      </span>
    </>
  );
}

function formatMobileFloorCurrency(
  amount: number,
  preferences: UserPreferences,
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? '-' : '';
  const flooredInt = Math.floor(Math.abs(safe)).toLocaleString('en-US', {
    maximumFractionDigits: 0,
  });
  return preferences.currencyPlacement === 'suffix'
    ? `${sign}${flooredInt} ${preferences.currencySymbol}`
    : `${sign}${preferences.currencySymbol} ${flooredInt}`;
}

export function DailyBudgetPaceCard({
  analytics,
  preferences,
  context = 'overview',
  dataTour,
  onOpenQuickEntry,
  onInspectLedger,
  isCollapsed = false,
  onToggleCollapse,
}: DailyBudgetPaceCardProps) {
  const { cycle, summary, dailyBudgetPace: pace } = analytics;

  const hasIncome = summary.totalIncome > 0;
  const isOverToday = pace.todayOverAmount > 0;
  const isExceededIncome = pace.incomeWarningLevel === 'EXCEEDED';
  const isNearIncome = pace.incomeWarningLevel === 'NEAR_LIMIT';

  const cardSurfaceClass = isExceededIncome
    ? 'border-red-500/45 bg-gradient-to-br from-red-50/75 via-white to-white dark:from-red-950/25 dark:via-[#111827] dark:to-[#111827]'
    : isNearIncome || isOverToday
      ? 'border-amber-500/45 bg-gradient-to-br from-amber-50/75 via-white to-white dark:from-amber-950/25 dark:via-[#111827] dark:to-[#111827]'
      : 'border-emerald-500/40 bg-gradient-to-br from-emerald-50/70 via-white to-white dark:from-emerald-950/20 dark:via-[#111827] dark:to-[#111827]';

  const todayBarPct = Math.min(100, Math.max(0, pace.todayUsagePct));
  const todayBarColor = isOverToday
    ? 'bg-red-500'
    : pace.todayUsagePct >= 85
      ? 'bg-amber-500'
      : 'bg-emerald-500';

  // For the 98% Safe Envelope bar, map 0..100% of Total Income with 95% & 98% markers
  const incomeBarPct = Math.min(100, Math.max(0, pace.cycleIncomeUsedPct));
  const incomeBarColor = isExceededIncome
    ? 'bg-red-500'
    : isNearIncome || pace.cycleIncomeUsedPct >= 95
      ? 'bg-amber-500'
      : pace.cycleIncomeUsedPct >= 85
        ? 'bg-sky-500'
        : 'bg-emerald-500';

  const statusInfo = !hasIncome
    ? {
        label: 'Add cycle income to activate limit',
        tone: 'text-slate-600 dark:text-slate-300',
        Icon: Gauge,
      }
    : isExceededIncome
      ? {
          label: `Income Exceeded (${pace.cycleIncomeUsedPct}%)`,
          tone: 'text-red-600 dark:text-red-400',
          Icon: AlertTriangle,
        }
      : isNearIncome
        ? {
            label: `Near Income Limit (${pace.cycleIncomeUsedPct}%)`,
            tone: 'text-amber-600 dark:text-amber-400',
            Icon: AlertTriangle,
          }
        : isOverToday
          ? {
              label: `Over Today's Cap (${pace.todayUsagePct}%)`,
              tone: 'text-red-600 dark:text-red-400',
              Icon: Flame,
            }
          : {
              label: `On Safe Pace (${pace.todayUsagePct}% today)`,
              tone: 'text-emerald-600 dark:text-emerald-400',
              Icon: CheckCircle2,
            };

  const StatusIcon = statusInfo.Icon;

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: FINPULSE_EASE }}
      whileHover={isCollapsed ? undefined : CARD_HOVER}
      data-tour={dataTour}
      aria-label="Daily Smart Budget Limit"
      className={`w-full max-w-full min-w-0 overflow-hidden rounded-xl border ${
        isCollapsed ? 'px-3.5 py-3 sm:px-5 sm:py-3.5' : 'p-3.5 sm:p-5 space-y-4'
      } ${cardSurfaceClass}`}
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 sm:gap-3 min-w-0">
        <div
          onClick={onToggleCollapse}
          role={onToggleCollapse ? 'button' : undefined}
          tabIndex={onToggleCollapse ? 0 : undefined}
          onKeyDown={
            onToggleCollapse
              ? (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onToggleCollapse();
                  }
                }
              : undefined
          }
          className={`space-y-1 min-w-0 w-full sm:w-auto flex-1 ${onToggleCollapse ? 'cursor-pointer select-none' : ''}`}
        >
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            <Gauge className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h2 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
              Daily Smart Budget Limit
            </h2>
            <CardInfoButton infoKey="daily_budget_pace" />
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 min-w-0">
            <span className="font-medium text-slate-700 dark:text-slate-200 truncate max-w-full">
              {cycle.title}
            </span>
            <span aria-hidden="true">·</span>
            <span>98% Safe Income Margin</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Day {summary.totalDays} of {summary.expectedCycleDays}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {preferences.includeSavingsInPace ? 'With Savings' : 'Consumption Only'}
            </span>
            {pace.frozenBudgetTotal > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-sky-600 dark:text-sky-400 font-medium">
                  <Snowflake className="w-3 h-3 shrink-0" />
                  <span>
                    Frozen{' '}
                    <span className="sm:hidden">
                      {formatMobileFloorCurrency(pace.frozenBudgetTotal, preferences)}
                    </span>
                    <span className="hidden sm:inline">
                      {formatCurrency(pace.frozenBudgetTotal, preferences)}
                    </span>
                  </span>
                </span>
              </>
            )}
          </div>

          {isCollapsed && (
            <div
              className={`mt-2.5 flex w-full items-baseline justify-between flex-wrap gap-x-2.5 gap-y-1 px-3.5 py-2.5 rounded-2xl border sm:inline-flex sm:w-auto sm:justify-start ${
                isOverToday
                  ? 'border-red-500/30 bg-red-500/10 dark:bg-red-500/15'
                  : 'border-emerald-500/30 bg-emerald-500/10 dark:bg-emerald-500/15'
              }`}
            >
              <span className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200">
                {isOverToday ? 'Over Today:' : 'Remaining Today:'}
              </span>
              <strong
                className={`font-mono tabular-nums text-lg sm:text-xl font-bold tracking-tight ${
                  isOverToday
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                <ResponsiveMetricAmount
                  amount={isOverToday ? pace.todayOverAmount : pace.todayRemaining}
                  preferences={preferences}
                  prefix={isOverToday ? '+' : ''}
                  mobileIntClass="text-[20px]"
                />
              </strong>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-3 flex-wrap w-full sm:w-auto min-w-0 sm:shrink-0">
          <div className={`inline-flex items-center gap-1.5 text-xs font-semibold min-w-0 ${statusInfo.tone}`}>
            <StatusIcon className="w-4 h-4 shrink-0" />
            <span className="font-mono tabular-nums break-words">
              {statusInfo.label}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {context === 'overview' && onInspectLedger && (
              <button
                type="button"
                onClick={onInspectLedger}
                className="px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer whitespace-nowrap"
              >
                Open Ledger
              </button>
            )}

            {onOpenQuickEntry && !isCollapsed && (
              <button
                type="button"
                onClick={onOpenQuickEntry}
                className="inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:opacity-95 transition-opacity cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Log Spend</span>
              </button>
            )}

            {onToggleCollapse && (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-expanded={!isCollapsed}
                aria-label={isCollapsed ? 'Show Daily Smart Budget Limit' : 'Hide Daily Smart Budget Limit'}
                title={isCollapsed ? 'Show Daily Smart Budget Limit' : 'Hide Daily Smart Budget Limit'}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                {isCollapsed ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Show</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    <span>Hide</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {!isCollapsed && (
        <>
          {/* 4-Column Dynamic Rollover Metrics Strip (2 cols on mobile with small currency & floored ints) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-y-2.5 lg:gap-y-0 lg:gap-x-3 border-y border-slate-200/80 dark:border-slate-800/80 py-3 min-w-0">
            {/* 1. Today's Limit */}
            <div className="min-w-0 pr-2.5 pb-3 border-b border-slate-200/70 dark:border-slate-800/70 sm:pr-4 lg:border-b-0 lg:pb-0 lg:pr-3 space-y-1 flex flex-col justify-center">
              <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                {pace.isCycleClosed ? 'Final Day Limit' : "Today's Usage Limit"}
              </div>
              <div className="font-mono sm:text-xl xl:text-2xl font-bold tabular-nums text-slate-900 dark:text-white break-words">
                <ResponsiveMetricAmount
                  amount={pace.todayLimit}
                  preferences={preferences}
                />
              </div>
              <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 flex-wrap">
                <span className="font-mono tabular-nums">
                  Base{' '}
                  <span className="sm:hidden">
                    {formatMobileFloorCurrency(pace.baselineDailyLimit, preferences)}
                  </span>
                  <span className="hidden sm:inline">
                    {formatCurrency(pace.baselineDailyLimit, preferences)}
                  </span>
                </span>
                {Math.abs(pace.carryDeltaFromBaseline) >= 0.01 && hasIncome && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-mono tabular-nums font-medium ${
                        pace.carryDeltaFromBaseline > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {pace.carryDeltaFromBaseline > 0 ? '+' : '-'}
                      <span className="sm:hidden">
                        {formatMobileFloorCurrency(
                          Math.abs(pace.carryDeltaFromBaseline),
                          preferences,
                        )}
                      </span>
                      <span className="hidden sm:inline">
                        {formatCurrency(Math.abs(pace.carryDeltaFromBaseline), preferences)}
                      </span>{' '}
                      carry
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* 2. Current Today Usage */}
            <div className="min-w-0 pl-2.5 pb-3 border-b border-l border-slate-200/70 dark:border-slate-800/70 sm:pl-4 lg:border-b-0 lg:pb-0 lg:px-3 space-y-1 flex flex-col justify-center">
              <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                {pace.isCycleClosed ? 'Final Day Spend' : 'Used Today'}
              </div>
              <div className="font-mono sm:text-xl xl:text-2xl font-bold tabular-nums text-sky-600 dark:text-sky-400 break-words">
                <ResponsiveMetricAmount
                  amount={pace.todaySpend}
                  preferences={preferences}
                />
              </div>
              <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums break-words">
                {pace.todayUsagePct}% of limit · {formatDisplayDate(pace.todayIso, preferences.dateFormat)}
              </div>
            </div>

            {/* 3. Remaining Today or Over Amount */}
            <div
              className={`min-w-0 px-2.5 py-2 sm:px-3.5 sm:py-2.5 lg:px-4 lg:py-2.5 rounded-2xl space-y-1 flex flex-col justify-center ${
                isOverToday
                  ? 'bg-red-500/[0.08] dark:bg-red-500/[0.11]'
                  : 'bg-emerald-500/[0.08] dark:bg-emerald-500/[0.11]'
              }`}
            >
              <div className="text-[11px] sm:text-xs font-semibold text-slate-700 dark:text-slate-200">
                {isOverToday ? 'Over Daily Limit' : 'Remaining Today'}
              </div>
              <div
                className={`font-mono sm:text-2xl xl:text-[26px] font-bold tabular-nums break-words ${
                  isOverToday
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                <ResponsiveMetricAmount
                  amount={isOverToday ? pace.todayOverAmount : pace.todayRemaining}
                  preferences={preferences}
                  prefix={isOverToday ? '+' : ''}
                  mobileIntClass="text-lg"
                />
              </div>
              <div className="text-[10px] sm:text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {!hasIncome
                  ? 'No income logged'
                  : isOverToday
                    ? `${Math.max(0, pace.todayUsagePct - 100).toFixed(1)}% over today's cap`
                    : `${Math.max(0, 100 - pace.todayUsagePct).toFixed(1)}% available today`}
              </div>
            </div>

            {/* 4. Future Days Adjustment */}
            <div className="min-w-0 pl-3 py-2 sm:pl-4 lg:py-0 lg:pl-2 space-y-1 flex flex-col justify-center">
              <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
                {pace.isCycleClosed
                  ? 'Safe Pool Closing'
                  : pace.remainingDaysAfterToday > 0
                    ? `Future Pace (${pace.remainingDaysAfterToday}d left)`
                    : 'Safe Pool Left'}
              </div>
              <div className="font-mono sm:text-xl xl:text-2xl font-bold tabular-nums text-slate-900 dark:text-white break-words">
                {pace.isCycleClosed || pace.remainingDaysAfterToday === 0 ? (
                  <ResponsiveMetricAmount
                    amount={pace.cycleRemainingSafePool}
                    preferences={preferences}
                  />
                ) : (
                  <ResponsiveMetricAmount
                    amount={pace.projectedFutureDailyLimit}
                    preferences={preferences}
                    suffix="/d"
                  />
                )}
              </div>
              <div className="text-[10px] sm:text-[11px] flex items-center gap-1 flex-wrap min-w-0">
                {pace.isCycleClosed ? (
                  <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    98% cap{' '}
                    <span className="sm:hidden">
                      {formatMobileFloorCurrency(pace.safeBudgetCap, preferences)}
                    </span>
                    <span className="hidden sm:inline">
                      {formatCurrency(pace.safeBudgetCap, preferences)}
                    </span>
                  </span>
                ) : pace.remainingDaysAfterToday > 0 && hasIncome ? (
                  pace.futureDeltaFromToday >= 0.01 ? (
                    <span className="inline-flex flex-wrap items-center gap-0.5 font-mono tabular-nums font-medium text-emerald-600 dark:text-emerald-400">
                      <ArrowUpRight className="w-3 h-3 shrink-0" />
                      <span>
                        Carries +
                        <span className="sm:hidden">
                          {formatMobileFloorCurrency(
                            pace.futureDeltaFromToday,
                            preferences,
                          )}
                        </span>
                        <span className="hidden sm:inline">
                          {formatCurrency(pace.futureDeltaFromToday, preferences)}
                        </span>
                        /d forward
                      </span>
                    </span>
                  ) : pace.futureDeltaFromToday <= -0.01 ? (
                    <span className="inline-flex flex-wrap items-center gap-0.5 font-mono tabular-nums font-medium text-red-600 dark:text-red-400">
                      <ArrowDownRight className="w-3 h-3 shrink-0" />
                      <span>
                        Reduces future -
                        <span className="sm:hidden">
                          {formatMobileFloorCurrency(
                            Math.abs(pace.futureDeltaFromToday),
                            preferences,
                          )}
                        </span>
                        <span className="hidden sm:inline">
                          {formatCurrency(
                            Math.abs(pace.futureDeltaFromToday),
                            preferences,
                          )}
                        </span>
                        /d
                      </span>
                    </span>
                  ) : (
                    <span className="text-slate-500 dark:text-slate-400">
                      Steady daily allocation
                    </span>
                  )
                ) : (
                  <span className="text-slate-500 dark:text-slate-400">
                    Final day of pay cycle
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Dual Progress Lines (Line + Percentage + Amount) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
            {/* Line 1: Today's Daily Limit Meter */}
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs min-w-0">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Today&apos;s Usage vs Daily Limit
                </span>
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    isOverToday
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {pace.todayUsagePct}%{' '}
                  <span className="sm:hidden">
                    {isOverToday
                      ? `(Over +${formatMobileFloorCurrency(pace.todayOverAmount, preferences)})`
                      : `(Left ${formatMobileFloorCurrency(pace.todayRemaining, preferences)})`}
                  </span>
                  <span className="hidden sm:inline">
                    {isOverToday
                      ? `(Over +${formatCurrency(pace.todayOverAmount, preferences)})`
                      : `(Left ${formatCurrency(pace.todayRemaining, preferences)})`}
                  </span>
                </span>
              </div>

              <div
                className="relative h-2.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden"
                role="progressbar"
                aria-valuenow={Math.round(pace.todayUsagePct)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Today's daily budget usage"
              >
                <div
                  className={`h-full rounded-full transition-all duration-300 ${todayBarColor}`}
                  style={{ width: `${todayBarPct}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 min-w-0">
                <span>
                  Spent:{' '}
                  <span className="sm:hidden">
                    {formatMobileFloorCurrency(pace.todaySpend, preferences)}
                  </span>
                  <span className="hidden sm:inline">
                    {formatCurrency(pace.todaySpend, preferences)}
                  </span>
                </span>
                <span>
                  Daily Limit:{' '}
                  <span className="sm:hidden">
                    {formatMobileFloorCurrency(pace.todayLimit, preferences)}
                  </span>
                  <span className="hidden sm:inline">
                    {formatCurrency(pace.todayLimit, preferences)}
                  </span>
                </span>
              </div>
            </div>

            {/* Line 2: Cycle 98% Safe Margin & 95% Warning Marker */}
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs min-w-0">
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  Cycle Income Used (98% Safe Cap · 95% Warn)
                </span>
                <span
                  className={`font-mono tabular-nums font-semibold ${
                    isExceededIncome
                      ? 'text-red-600 dark:text-red-400'
                      : isNearIncome
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {pace.cycleIncomeUsedPct}% of income
                </span>
              </div>

              <div
                className="relative h-2.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden"
                role="progressbar"
                aria-valuenow={Math.round(pace.cycleIncomeUsedPct)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Total cycle income usage against 95% warning and 98% safe cap"
              >
                <div
                  className={`h-full rounded-full transition-all duration-300 ${incomeBarColor}`}
                  style={{ width: `${incomeBarPct}%` }}
                />
                {/* 95% Warning Marker */}
                <span
                  title="95% Income Warning Threshold"
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-600 dark:bg-amber-400"
                  style={{ left: '95%' }}
                />
                {/* 98% Safe Cap Marker */}
                <span
                  title="98% Safe Budget Cap"
                  className="absolute top-0 bottom-0 w-0.5 bg-slate-900 dark:bg-white"
                  style={{ left: '98%' }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 min-w-0">
                <span className="flex flex-wrap items-center gap-x-1.5">
                  <span>
                    98% Safe Cap:{' '}
                    <span className="sm:hidden">
                      {formatMobileFloorCurrency(pace.safeBudgetCap, preferences)}
                    </span>
                    <span className="hidden sm:inline">
                      {formatCurrency(pace.safeBudgetCap, preferences)}
                    </span>
                  </span>
                  {pace.frozenBudgetTotal > 0 && (
                    <span className="text-sky-600 dark:text-sky-400">
                      · Frozen -
                      <span className="sm:hidden">
                        {formatMobileFloorCurrency(pace.frozenBudgetTotal, preferences)}
                      </span>
                      <span className="hidden sm:inline">
                        {formatCurrency(pace.frozenBudgetTotal, preferences)}
                      </span>
                      {' '}= Daily Pool{' '}
                      <span className="sm:hidden">
                        {formatMobileFloorCurrency(pace.discretionarySafeCap, preferences)}
                      </span>
                      <span className="hidden sm:inline">
                        {formatCurrency(pace.discretionarySafeCap, preferences)}
                      </span>
                    </span>
                  )}
                </span>
                <span
                  className={
                    pace.cycleRemainingSafePool < 0
                      ? 'text-red-600 dark:text-red-400 font-semibold'
                      : ''
                  }
                >
                  <span className="sm:hidden">
                    {pace.cycleRemainingSafePool >= 0
                      ? `Safe Left: ${formatMobileFloorCurrency(pace.cycleRemainingSafePool, preferences)}`
                      : `Over Safe Cap: +${formatMobileFloorCurrency(Math.abs(pace.cycleRemainingSafePool), preferences)}`}
                  </span>
                  <span className="hidden sm:inline">
                    {pace.cycleRemainingSafePool >= 0
                      ? `Safe Left: ${formatCurrency(pace.cycleRemainingSafePool, preferences)}`
                      : `Over Safe Cap: +${formatCurrency(Math.abs(pace.cycleRemainingSafePool), preferences)}`}
                  </span>
                </span>
              </div>
            </div>
          </div>

          {/* Inline 95%+ Income Warning Row */}
          {hasIncome && pace.incomeWarningLevel !== 'NONE' && (
            <div
              className={`pt-3 border-t flex flex-wrap items-center justify-between gap-2 text-xs min-w-0 ${
                isExceededIncome
                  ? 'border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-300'
                  : 'border-amber-200 dark:border-amber-900/60 text-amber-800 dark:text-amber-200'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="break-words min-w-0">
                  {isExceededIncome ? (
                    <>
                      <strong>Income Limit Exceeded:</strong> Total cycle outflow is{' '}
                      <strong className="font-mono tabular-nums">
                        {pace.cycleIncomeUsedPct}%
                      </strong>{' '}
                      of income ({formatCurrency(summary.totalOutflow, preferences)} /{' '}
                      {formatCurrency(summary.totalIncome, preferences)}).
                    </>
                  ) : (
                    <>
                      <strong>95% Income Warning:</strong> You have reached{' '}
                      <strong className="font-mono tabular-nums">
                        {pace.cycleIncomeUsedPct}%
                      </strong>{' '}
                      of total cycle income — only{' '}
                      <strong className="font-mono tabular-nums">
                        {formatCurrency(Math.max(0, summary.remainingBalance), preferences)}
                      </strong>{' '}
                      total remaining.
                    </>
                  )}
                </span>
              </div>
            </div>
          )}
        </>
      )}
    </motion.section>
  );
}
