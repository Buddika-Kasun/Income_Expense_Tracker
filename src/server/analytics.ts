import {
  BillingCycleItem,
  Budget503020Payload,
  BudgetBucket,
  BudgetBucketSummary,
  BudgetRuleStatus,
  CategoryPivotRow,
  CustomTypeItem,
  CycleAnalyticsPayload,
  CycleComparisonPoint,
  CycleEntryItem,
  DailyVelocityPoint,
  DateExpenseRow,
  FinancialPlanItem,
  MatrixPayload,
  OverallAnalyticsPayload,
  SmartInsight,
  TodoItemRecord,
  UserBehaviorInsights,
  UserPreferences,
} from '../shared/types.ts';

export function resolveTypeBudgetBucket(t?: CustomTypeItem | null): BudgetBucket {
  if (t?.budgetBucket === 'NEEDS' || t?.budgetBucket === 'WANTS' || t?.budgetBucket === 'SAVINGS_DEBT') {
    return t.budgetBucket;
  }
  if (t?.kind === 'SAVINGS') return 'SAVINGS_DEBT';
  const name = (t?.name || '').toLowerCase();
  if (
    /saving|invest|emerg|retire|extra loan|fd|deposit|plan/.test(name)
  ) {
    return 'SAVINGS_DEBT';
  }
  if (
    /housing|rent|home|utilit|food|grocer|health|medic|transport|fuel|bill|debt|loan|edu|school|insur|tax|basic|essential/.test(
      name
    )
  ) {
    return 'NEEDS';
  }
  return 'WANTS';
}

function evaluateBucketStatus(
  bucket: BudgetBucket,
  actualPct: number,
  targetPct: number,
  totalIncome: number
): { status: BudgetRuleStatus; statusLabel: string } {
  if (totalIncome <= 0) {
    return { status: 'NO_DATA', statusLabel: 'No Income' };
  }
  if (bucket === 'NEEDS') {
    if (actualPct <= targetPct - 5) return { status: 'GOOD', statusLabel: 'Good' };
    if (actualPct <= targetPct + 2) return { status: 'ACHIEVED', statusLabel: 'Achieved' };
    if (actualPct <= targetPct + 10) return { status: 'OVER', statusLabel: 'Over' };
    return { status: 'BAD', statusLabel: 'Bad' };
  }
  if (bucket === 'WANTS') {
    if (actualPct <= targetPct - 5) return { status: 'GOOD', statusLabel: 'Good' };
    if (actualPct <= targetPct + 2) return { status: 'ACHIEVED', statusLabel: 'Achieved' };
    if (actualPct <= targetPct + 8) return { status: 'OVER', statusLabel: 'Over' };
    return { status: 'BAD', statusLabel: 'Bad' };
  }
  // SAVINGS_DEBT: >= 20% is target
  if (actualPct >= targetPct + 5) return { status: 'GOOD', statusLabel: 'Good' };
  if (actualPct >= targetPct - 1) return { status: 'ACHIEVED', statusLabel: 'Achieved' };
  if (actualPct >= targetPct - 8) return { status: 'OVER', statusLabel: 'Below Target' };
  return { status: 'BAD', statusLabel: 'Bad' };
}

export function computeBudget503020(params: {
  entries: CycleEntryItem[];
  typeById: Map<number, CustomTypeItem>;
  totalIncome: number;
}): Budget503020Payload {
  const { entries, typeById, totalIncome } = params;

  const bucketDefs: Array<{ bucket: BudgetBucket; label: string; targetPct: number; covers: string }> = [
    {
      bucket: 'NEEDS',
      label: 'Needs',
      targetPct: 50,
      covers: 'Housing/rent, utilities, groceries, healthcare, basic transport & minimum debt payments.',
    },
    {
      bucket: 'WANTS',
      label: 'Wants',
      targetPct: 30,
      covers: 'Dining out, entertainment, subscriptions, hobbies, shopping & vacations.',
    },
    {
      bucket: 'SAVINGS_DEBT',
      label: 'Savings & Debt',
      targetPct: 20,
      covers: 'Emergency funds, investments, retirement savings & extra loan repayments above minimum.',
    },
  ];

  const accum = new Map<
    BudgetBucket,
    {
      amount: number;
      count: number;
      catMap: Map<number, { typeId: number; name: string; color: string; amount: number }>;
    }
  >();

  for (const def of bucketDefs) {
    accum.set(def.bucket, { amount: 0, count: 0, catMap: new Map() });
  }

  for (const e of entries) {
    if (e.entryKind === 'INCOME') continue;
    const t = typeById.get(e.typeId);
    const bucket = resolveTypeBudgetBucket(t);
    const rec = accum.get(bucket)!;
    rec.amount += e.value;
    rec.count += 1;
    const existingCat = rec.catMap.get(e.typeId) || {
      typeId: e.typeId,
      name: t?.name || 'Other',
      color: t?.color || '#64748b',
      amount: 0,
    };
    existingCat.amount += e.value;
    rec.catMap.set(e.typeId, existingCat);
  }

  let totalAllocated = 0;
  const buckets: BudgetBucketSummary[] = bucketDefs.map((def) => {
    const rec = accum.get(def.bucket)!;
    const actualAmount = Math.round(rec.amount * 100) / 100;
    totalAllocated += actualAmount;
    const targetAmount = Math.round(((def.targetPct / 100) * totalIncome) * 100) / 100;
    const actualPct = totalIncome > 0 ? Math.round((actualAmount / totalIncome) * 1000) / 10 : 0;
    const variancePct = Math.round((actualPct - def.targetPct) * 10) / 10;
    const varianceAmount = Math.round((actualAmount - targetAmount) * 100) / 100;

    // Achievement % (100% = spot on or beating target)
    let achievementPct = 0;
    if (totalIncome > 0) {
      if (def.bucket === 'SAVINGS_DEBT') {
        achievementPct = Math.min(150, Math.round((actualPct / def.targetPct) * 100));
      } else {
        achievementPct =
          actualPct <= def.targetPct
            ? 100
            : Math.max(0, Math.round((1 - (actualPct - def.targetPct) / def.targetPct) * 100));
      }
    }

    const { status, statusLabel } = evaluateBucketStatus(def.bucket, actualPct, def.targetPct, totalIncome);

    return {
      bucket: def.bucket,
      label: def.label,
      covers: def.covers,
      targetPct: def.targetPct,
      targetAmount,
      actualAmount,
      actualPct,
      variancePct,
      varianceAmount,
      achievementPct,
      status,
      statusLabel,
      entryCount: rec.count,
      categories: Array.from(rec.catMap.values()).sort((a, b) => b.amount - a.amount),
    };
  });

  const unallocatedAmount = Math.round((totalIncome - totalAllocated) * 100) / 100;
  const unallocatedPct =
    totalIncome > 0 ? Math.round((unallocatedAmount / totalIncome) * 1000) / 10 : 0;

  const achievedCount = buckets.filter((b) => b.status === 'ACHIEVED' || b.status === 'GOOD').length;
  let overallStatus: BudgetRuleStatus = 'NO_DATA';
  let overallLabel = 'No Income Yet';
  if (totalIncome > 0) {
    if (achievedCount === 3) {
      overallStatus = 'ACHIEVED';
      overallLabel = 'All 3 Pillars Achieved';
    } else if (achievedCount === 2) {
      overallStatus = 'GOOD';
      overallLabel = 'Good (2/3 Pillars)';
    } else if (achievedCount === 1) {
      overallStatus = 'OVER';
      overallLabel = 'Needs Rebalance (1/3)';
    } else {
      overallStatus = 'BAD';
      overallLabel = 'Off Target (0/3)';
    }
  }

  return {
    totalIncome: Math.round(totalIncome * 100) / 100,
    totalAllocated: Math.round(totalAllocated * 100) / 100,
    unallocatedAmount,
    unallocatedPct,
    achievedCount,
    overallStatus,
    overallLabel,
    buckets,
  };
}

function computeUserBehaviorInsights(params: {
  scopeEntries: CycleEntryItem[];
  allEntries: CycleEntryItem[];
  allCyclesCount: number;
  prevEntries: CycleEntryItem[] | null;
  typeById: Map<number, CustomTypeItem>;
  totalIncome: number;
  totalOutflow: number;
  plannedMatrixMonthly: number;
}): UserBehaviorInsights {
  const {
    scopeEntries,
    allEntries,
    allCyclesCount,
    prevEntries,
    typeById,
    totalIncome,
    totalOutflow,
    plannedMatrixMonthly,
  } = params;

  const outflows = scopeEntries.filter((e) => e.entryKind !== 'INCOME');
  const values = outflows.map((e) => e.value).sort((a, b) => a - b);
  const avgTransactionAmount =
    values.length > 0 ? Math.round((values.reduce((s, v) => s + v, 0) / values.length) * 100) / 100 : 0;
  const medianTransactionAmount =
    values.length === 0
      ? 0
      : values.length % 2 === 1
        ? values[Math.floor(values.length / 2)]
        : Math.round(((values[values.length / 2 - 1] + values[values.length / 2]) / 2) * 100) / 100;

  let largest: CycleEntryItem | null = null;
  let weekdaySpend = 0;
  let weekendSpend = 0;
  let weekdayCount = 0;
  let weekendCount = 0;

  const curByType = new Map<number, number>();
  for (const e of outflows) {
    if (!largest || e.value > largest.value) largest = e;
    const dt = new Date(`${e.date}T00:00:00Z`);
    const day = dt.getUTCDay(); // 0 = Sun, 6 = Sat
    if (day === 0 || day === 6) {
      weekendSpend += e.value;
      weekendCount++;
    } else {
      weekdaySpend += e.value;
      weekdayCount++;
    }
    curByType.set(e.typeId, (curByType.get(e.typeId) || 0) + e.value);
  }

  const prevByType = new Map<number, number>();
  if (prevEntries) {
    for (const e of prevEntries) {
      if (e.entryKind !== 'INCOME') {
        prevByType.set(e.typeId, (prevByType.get(e.typeId) || 0) + e.value);
      }
    }
  }

  const allByType = new Map<number, number>();
  for (const e of allEntries) {
    if (e.entryKind !== 'INCOME') {
      allByType.set(e.typeId, (allByType.get(e.typeId) || 0) + e.value);
    }
  }

  const cycleDivisor = Math.max(1, allCyclesCount);
  const categoryIds = new Set<number>([...curByType.keys(), ...(prevEntries ? prevByType.keys() : [])]);

  const categoryDrift = Array.from(categoryIds)
    .map((typeId) => {
      const t = typeById.get(typeId);
      const currentAmount = Math.round((curByType.get(typeId) || 0) * 100) / 100;
      const prevAmount = prevEntries ? Math.round((prevByType.get(typeId) || 0) * 100) / 100 : null;
      const allTimeAvgPerCycle = Math.round(((allByType.get(typeId) || 0) / cycleDivisor) * 100) / 100;
      const deltaVsPrevPct =
        prevAmount !== null && prevAmount > 0
          ? Math.round(((currentAmount - prevAmount) / prevAmount) * 1000) / 10
          : null;
      const deltaVsAvgPct =
        allTimeAvgPerCycle > 0
          ? Math.round(((currentAmount - allTimeAvgPerCycle) / allTimeAvgPerCycle) * 1000) / 10
          : null;
      const refDelta = deltaVsPrevPct ?? deltaVsAvgPct ?? 0;
      const trend: 'UP' | 'DOWN' | 'FLAT' = refDelta >= 5 ? 'UP' : refDelta <= -5 ? 'DOWN' : 'FLAT';

      return {
        typeId,
        name: t?.name || 'Other',
        color: t?.color || '#64748b',
        bucket: resolveTypeBudgetBucket(t),
        currentAmount,
        prevAmount,
        allTimeAvgPerCycle,
        deltaVsPrevPct,
        deltaVsAvgPct,
        trend,
      };
    })
    .sort((a, b) => b.currentAmount - a.currentAmount);

  const topExpEntry = Array.from(curByType.entries())
    .filter(([typeId]) => typeById.get(typeId)?.kind !== 'SAVINGS')
    .sort((a, b) => b[1] - a[1])[0];

  const topExpenseCategory = topExpEntry
    ? {
        name: typeById.get(topExpEntry[0])?.name || 'Other',
        amount: Math.round(topExpEntry[1] * 100) / 100,
        sharePct: totalOutflow > 0 ? Math.round((topExpEntry[1] / totalOutflow) * 1000) / 10 : 0,
        color: typeById.get(topExpEntry[0])?.color || '#64748b',
      }
    : null;

  const weekendSharePct =
    weekdaySpend + weekendSpend > 0
      ? Math.round((weekendSpend / (weekdaySpend + weekendSpend)) * 1000) / 10
      : 0;

  const fixedCoveragePct =
    totalIncome > 0 ? Math.round((plannedMatrixMonthly / totalIncome) * 1000) / 10 : 0;

  const discretionaryRemaining = Math.round((totalIncome - plannedMatrixMonthly) * 100) / 100;

  return {
    avgTransactionAmount,
    medianTransactionAmount,
    largestExpense: largest
      ? {
          name: largest.name,
          amount: largest.value,
          date: largest.date,
          typeName: typeById.get(largest.typeId)?.name || 'Other',
        }
      : null,
    weekdaySpend: Math.round(weekdaySpend * 100) / 100,
    weekendSpend: Math.round(weekendSpend * 100) / 100,
    weekdayCount,
    weekendCount,
    weekendSharePct,
    fixedCoveragePct,
    discretionaryRemaining,
    topExpenseCategory,
    categoryDrift,
  };
}

function parseIsoDateUtc(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

function formatUtcIso(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatShortLabel(dateStr: string): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const [, m, d] = dateStr.split('-').map(Number);
  return `${months[(m || 1) - 1]} ${d}`;
}

function diffDaysInclusive(startStr: string, endStr: string): number {
  const diff = Math.floor((parseIsoDateUtc(endStr) - parseIsoDateUtc(startStr)) / 86400000);
  return Math.max(1, diff + 1);
}

function diffDaysSpan(startStr: string, endStr: string): number {
  const diff = Math.floor((parseIsoDateUtc(endStr) - parseIsoDateUtc(startStr)) / 86400000);
  return Math.max(1, diff);
}

export function addOneMonthSameDay(startIso: string): string {
  const [y, m, d] = startIso.split('-').map(Number);
  if (!y || !m || !d) return startIso;
  const targetYear = y + Math.floor(m / 12);
  const targetMonth = m % 12; // 0-indexed next month
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, daysInTargetMonth);
  return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

function resolveExpectedCycleEnd(cycle: BillingCycleItem): string {
  if (cycle.status === 'RUNNING' && !cycle.endDate) {
    if (cycle.expectedEnd && cycle.expectedEnd > cycle.startDate) {
      return cycle.expectedEnd;
    }
    return addOneMonthSameDay(cycle.startDate);
  }
  if (cycle.expectedEnd && cycle.expectedEnd > cycle.startDate) {
    return cycle.expectedEnd;
  }
  return cycle.endDate && cycle.endDate > cycle.startDate
    ? cycle.endDate
    : addOneMonthSameDay(cycle.startDate);
}

export function getTodayIsoInTimezone(timezone?: string): string {
  const tz = timezone && timezone.trim() ? timezone.trim() : 'Asia/Colombo';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to Asia/Colombo if timezone string is invalid
  }
  const now = new Date();
  const colomboMs = now.getTime() + 5.5 * 3600 * 1000;
  return formatUtcIso(colomboMs);
}

export function getTodayIsoInColombo(): string {
  return getTodayIsoInTimezone('Asia/Colombo');
}

export function computeCycleAnalytics(params: {
  cycle: BillingCycleItem;
  allCycles: BillingCycleItem[];
  allEntries: CycleEntryItem[];
  types: CustomTypeItem[];
  preferences: UserPreferences;
  matrix: MatrixPayload;
  todos?: TodoItemRecord[];
}): CycleAnalyticsPayload {
  const { cycle, allCycles, allEntries, types, preferences, matrix, todos = [] } = params;
  const typeById = new Map(types.map((t) => [t.id, t]));

  const entries = allEntries.filter((e) => e.cycleId === cycle.id);
  const cycleTodos = todos.filter((t) => t.cycleId === cycle.id);

  let totalIncome = 0;
  let totalOutflow = 0;
  let totalSavings = 0;

  const expenseDateSet = new Set<string>();
  const dateExpenseMap = new Map<
    string,
    { amount: number; consumptionAmount: number; entryCount: number }
  >();

  for (const e of entries) {
    if (e.entryKind === 'INCOME') {
      totalIncome += e.value;
    } else {
      totalOutflow += e.value;
      if (e.entryKind === 'SAVINGS') {
        totalSavings += e.value;
      }
      expenseDateSet.add(e.date);
      const curD = dateExpenseMap.get(e.date) || {
        amount: 0,
        consumptionAmount: 0,
        entryCount: 0,
      };
      curD.amount += e.value;
      if (e.entryKind !== 'SAVINGS') {
        curD.consumptionAmount += e.value;
      }
      curD.entryCount += 1;
      dateExpenseMap.set(e.date, curD);
    }
  }

  const consumptionSpend = Math.max(0, totalOutflow - totalSavings);
  const remainingBalance = totalIncome - totalOutflow;
  const savingsRatePct = totalIncome > 0 ? Math.round((totalSavings / totalIncome) * 1000) / 10 : 0;

  const todayIso = getTodayIsoInTimezone(preferences.timezone);
  const effectiveEnd =
    cycle.status === 'CLOSED' && cycle.endDate
      ? cycle.endDate
      : todayIso < cycle.startDate
        ? cycle.startDate
        : todayIso;

  const resolvedExpectedEnd = resolveExpectedCycleEnd(cycle);
  const expectedCycleDays = diffDaysSpan(cycle.startDate, resolvedExpectedEnd);
  const totalDays =
    cycle.status === 'CLOSED' && cycle.endDate
      ? Math.min(expectedCycleDays, diffDaysSpan(cycle.startDate, cycle.endDate))
      : Math.min(expectedCycleDays, diffDaysInclusive(cycle.startDate, effectiveEnd));

  const expenseDays = expenseDateSet.size;
  const goodDays = Math.max(0, totalDays - expenseDays);
  const goodDaysPct = totalDays > 0 ? Math.round((goodDays / totalDays) * 100) : 0;
  const startUtcMs = parseIsoDateUtc(cycle.startDate);
  const goodDayDates: string[] = [];
  for (let offset = 0; offset < totalDays; offset++) {
    const dayIso = formatUtcIso(startUtcMs + offset * 86400000);
    if (!expenseDateSet.has(dayIso)) {
      goodDayDates.push(dayIso);
    }
  }

  const spentDaysPct = Math.min(100, Math.round((totalDays / expectedCycleDays) * 100));
  const salaryUsagePct = totalIncome > 0 ? Math.round((totalOutflow / totalIncome) * 100) : 0;
  const consumptionUsagePct = totalIncome > 0 ? Math.round((consumptionSpend / totalIncome) * 100) : 0;

  const activeUsagePct = preferences.includeSavingsInPace ? salaryUsagePct : consumptionUsagePct;
  const activeSpend = preferences.includeSavingsInPace ? totalOutflow : consumptionSpend;
  const expectedSpendAtPace = (spentDaysPct / 100) * totalIncome;
  const varianceAmount = Math.round((activeSpend - expectedSpendAtPace) * 100) / 100;
  const variancePct = activeUsagePct - spentDaysPct;

  let budgetStatus: 'ON_TRACK' | 'OVER_BUDGET' | 'UNDER_BUDGET' = 'ON_TRACK';
  if (Math.abs(variancePct) <= 1 && Math.abs(varianceAmount) < 500) {
    budgetStatus = 'ON_TRACK';
  } else if (varianceAmount > 0) {
    budgetStatus = 'OVER_BUDGET';
  } else if (varianceAmount < 0) {
    budgetStatus = 'UNDER_BUDGET';
  }

  const avgDailyConsumption = totalDays > 0 ? Math.round((consumptionSpend / totalDays) * 100) / 100 : 0;
  const avgDailyOutflow = totalDays > 0 ? Math.round((activeSpend / totalDays) * 100) / 100 : 0;
  const remainingDaysInCycle = Math.max(0, expectedCycleDays - totalDays);
  const idealDailySpend =
    expectedCycleDays > 0 ? Math.round((totalIncome / expectedCycleDays) * 100) / 100 : 0;
  const safeDailyAllowance =
    cycle.status === 'CLOSED'
      ? avgDailyOutflow
      : remainingDaysInCycle > 0
        ? Math.round((Math.max(0, remainingBalance) / remainingDaysInCycle) * 100) / 100
        : Math.max(0, Math.round(remainingBalance * 100) / 100);
  const dailyAllowanceRemaining =
    Math.round((safeDailyAllowance - avgDailyOutflow) * 100) / 100;

  // Dynamic Daily Smart Budget Pace (98% safe margin of total income minus frozen To-Do reservations + daily rollover)
  const SAFE_INCOME_RATIO = 0.98;
  const WARNING_INCOME_RATIO = 0.95;
  const safeBudgetCap = Math.round(totalIncome * SAFE_INCOME_RATIO * 100) / 100;

  const frozenLedgerEntryIds = new Set<number>();
  let frozenPaidTotal = 0;
  let frozenUnpaidTotal = 0;
  let unpaidTodoTotal = 0;

  for (const t of cycleTodos) {
    const tType = typeById.get(t.typeId);
    if (tType?.kind === 'INCOME') continue;
    const effectiveAmt =
      t.isPaid && t.actualAmount !== null && t.actualAmount !== undefined
        ? t.actualAmount
        : t.plannedAmount;
    if (!t.isPaid) {
      unpaidTodoTotal += t.plannedAmount;
    }
    if (!t.isFrozen) continue;
    if (t.isPaid) {
      frozenPaidTotal += effectiveAmt;
      if (t.ledgerEntryId) {
        frozenLedgerEntryIds.add(t.ledgerEntryId);
      }
    } else {
      frozenUnpaidTotal += effectiveAmt;
    }
  }

  frozenPaidTotal = Math.round(frozenPaidTotal * 100) / 100;
  frozenUnpaidTotal = Math.round(frozenUnpaidTotal * 100) / 100;
  const frozenBudgetTotal = Math.round((frozenPaidTotal + frozenUnpaidTotal) * 100) / 100;
  const discretionarySafeCap = Math.max(
    0,
    Math.round((safeBudgetCap - frozenBudgetTotal) * 100) / 100
  );

  const isCycleClosed = cycle.status === 'CLOSED';
  const focusDateIso = isCycleClosed
    ? cycle.endDate || resolvedExpectedEnd
    : todayIso < cycle.startDate
      ? cycle.startDate
      : todayIso;

  let spentBeforeFocus = 0;
  let focusDaySpend = 0;
  let spentAfterFocus = 0;

  for (const e of entries) {
    if (e.entryKind === 'INCOME') continue;
    if (!preferences.includeSavingsInPace && e.entryKind === 'SAVINGS') continue;
    if (frozenLedgerEntryIds.has(e.id)) continue;
    if (e.date < focusDateIso) {
      spentBeforeFocus += e.value;
    } else if (e.date === focusDateIso) {
      focusDaySpend += e.value;
    } else {
      spentAfterFocus += e.value;
    }
  }

  const remainingDaysIncludingToday = isCycleClosed
    ? 1
    : todayIso < cycle.startDate
      ? expectedCycleDays
      : Math.max(1, expectedCycleDays - (totalDays - 1));

  const remainingDaysAfterToday = isCycleClosed
    ? 0
    : todayIso < cycle.startDate
      ? Math.max(0, expectedCycleDays - 1)
      : Math.max(0, expectedCycleDays - totalDays);

  const baselineDailyLimit =
    expectedCycleDays > 0
      ? Math.round((discretionarySafeCap / expectedCycleDays) * 100) / 100
      : 0;

  const poolBeforeFocus = Math.max(
    0,
    discretionarySafeCap - spentBeforeFocus - spentAfterFocus
  );
  const todayLimit =
    totalIncome > 0
      ? Math.round((poolBeforeFocus / remainingDaysIncludingToday) * 100) / 100
      : 0;

  const todaySpend = Math.round(focusDaySpend * 100) / 100;
  const todayRemaining = Math.max(0, Math.round((todayLimit - todaySpend) * 100) / 100);
  const todayOverAmount = Math.max(0, Math.round((todaySpend - todayLimit) * 100) / 100);
  const todayUsagePct =
    todayLimit > 0
      ? Math.round((todaySpend / todayLimit) * 1000) / 10
      : todaySpend > 0
        ? 100
        : 0;
  const carryDeltaFromBaseline = Math.round((todayLimit - baselineDailyLimit) * 100) / 100;

  const discretionaryActiveSpend =
    Math.round((spentBeforeFocus + focusDaySpend + spentAfterFocus) * 100) / 100;
  const cycleRemainingSafePool =
    Math.round((discretionarySafeCap - discretionaryActiveSpend) * 100) / 100;
  const projectedFutureDailyLimit =
    totalIncome <= 0
      ? 0
      : remainingDaysAfterToday > 0
        ? Math.round((Math.max(0, cycleRemainingSafePool) / remainingDaysAfterToday) * 100) / 100
        : Math.max(0, cycleRemainingSafePool);
  const futureDeltaFromToday =
    remainingDaysAfterToday > 0
      ? Math.round((projectedFutureDailyLimit - todayLimit) * 100) / 100
      : 0;

  const cycleIncomeUsedPct =
    totalIncome > 0 ? Math.round((totalOutflow / totalIncome) * 1000) / 10 : 0;
  const safeBudgetUsedPct =
    discretionarySafeCap > 0
      ? Math.round((discretionaryActiveSpend / discretionarySafeCap) * 1000) / 10
      : safeBudgetCap > 0
        ? Math.round((frozenBudgetTotal / safeBudgetCap) * 1000) / 10
        : 0;

  const incomeWarningLevel: 'NONE' | 'NEAR_LIMIT' | 'EXCEEDED' =
    isCycleClosed || totalIncome <= 0
      ? 'NONE'
      : totalOutflow >= totalIncome
        ? 'EXCEEDED'
        : totalOutflow >= totalIncome * WARNING_INCOME_RATIO
          ? 'NEAR_LIMIT'
          : 'NONE';

  const dailyBudgetPace = {
    todayIso: focusDateIso,
    safeIncomeRatio: SAFE_INCOME_RATIO,
    warningIncomeRatio: WARNING_INCOME_RATIO,
    safeBudgetCap,
    frozenBudgetTotal,
    frozenPaidTotal,
    frozenUnpaidTotal,
    discretionarySafeCap,
    cycleActiveSpend: discretionaryActiveSpend,
    cycleRemainingSafePool,
    cycleIncomeUsedPct,
    safeBudgetUsedPct,
    incomeWarningLevel,
    baselineDailyLimit,
    todayLimit,
    todaySpend,
    todayRemaining,
    todayOverAmount,
    todayUsagePct,
    carryDeltaFromBaseline,
    projectedFutureDailyLimit,
    futureDeltaFromToday,
    remainingDaysIncludingToday,
    remainingDaysAfterToday,
    isCycleClosed,
  };

  const latestMonthKey = matrix.activeMonths[matrix.activeMonths.length - 1];
  let unpaidMatrixTotal = 0;
  if (latestMonthKey) {
    for (const item of matrix.items) {
      if (!item.isActive) continue;
      const cell = item.checkoffs[latestMonthKey];
      if (cell?.isSkipped) continue;
      if (!cell || !cell.isPaid) {
        unpaidMatrixTotal += item.plannedValue;
      }
    }
  }

  const projectedClosingBalance =
    cycle.status === 'CLOSED'
      ? remainingBalance
      : Math.round(
          (remainingBalance -
            avgDailyConsumption * remainingDaysInCycle -
            unpaidMatrixTotal -
            unpaidTodoTotal) *
            100
        ) / 100;

  const sortedCycles = [...allCycles].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const currentIdx = sortedCycles.findIndex((c) => c.id === cycle.id);
  const prevCycle = currentIdx > 0 ? sortedCycles[currentIdx - 1] : null;
  const prevCycleEntries = prevCycle ? allEntries.filter((e) => e.cycleId === prevCycle.id) : [];

  const prevSpendByType = new Map<number, number>();
  for (const e of prevCycleEntries) {
    if (e.entryKind !== 'INCOME') {
      prevSpendByType.set(e.typeId, (prevSpendByType.get(e.typeId) || 0) + e.value);
    }
  }

  const currentByType = new Map<number, { amount: number; count: number }>();
  for (const e of entries) {
    if (e.entryKind === 'INCOME') continue;
    const cur = currentByType.get(e.typeId) || { amount: 0, count: 0 };
    cur.amount += e.value;
    cur.count += 1;
    currentByType.set(e.typeId, cur);
  }

  const categoryPivot: CategoryPivotRow[] = Array.from(currentByType.entries())
    .map(([typeId, info]) => {
      const t = typeById.get(typeId);
      const prevAmt = prevCycle ? prevSpendByType.get(typeId) ?? 0 : null;
      const deltaAmount = prevAmt !== null ? info.amount - prevAmt : null;
      const deltaPct =
        prevAmt !== null && prevAmt > 0
          ? Math.round(((info.amount - prevAmt) / prevAmt) * 1000) / 10
          : null;

      return {
        typeId,
        name: t?.name || 'Uncategorized',
        kind: t?.kind || 'EXPENSE',
        color: t?.color || '#64748b',
        amount: info.amount,
        shareOfOutflowPct: totalOutflow > 0 ? Math.round((info.amount / totalOutflow) * 1000) / 10 : 0,
        shareOfIncomePct: totalIncome > 0 ? Math.round((info.amount / totalIncome) * 1000) / 10 : 0,
        entryCount: info.count,
        prevCycleAmount: prevAmt,
        deltaAmount,
        deltaPct,
      };
    })
    .sort((a, b) => b.amount - a.amount);

  // Include ALL Expense & Savings types (including Rs 0.00 types, sorted ascending like spreadsheet)
  const typeWiseBreakdown: CategoryPivotRow[] = types
    .filter((t) => t.kind !== 'INCOME' && t.isActive)
    .map((t) => {
      const info = currentByType.get(t.id) || { amount: 0, count: 0 };
      const prevAmt = prevCycle ? prevSpendByType.get(t.id) ?? 0 : null;
      const deltaAmount = prevAmt !== null ? info.amount - prevAmt : null;
      const deltaPct =
        prevAmt !== null && prevAmt > 0
          ? Math.round(((info.amount - prevAmt) / prevAmt) * 1000) / 10
          : null;

      return {
        typeId: t.id,
        name: t.name,
        kind: t.kind,
        color: t.color,
        amount: info.amount,
        shareOfOutflowPct: totalOutflow > 0 ? Math.round((info.amount / totalOutflow) * 1000) / 10 : 0,
        shareOfIncomePct: totalIncome > 0 ? Math.round((info.amount / totalIncome) * 1000) / 10 : 0,
        entryCount: info.count,
        prevCycleAmount: prevAmt,
        deltaAmount,
        deltaPct,
      };
    })
    .sort((a, b) => a.amount - b.amount);

  // Date-wise Expenses table + chart (dates that had outflow entries, chronological)
  const dateWiseExpenses: DateExpenseRow[] = Array.from(dateExpenseMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, info]) => ({
      date,
      label: formatShortLabel(date),
      amount: info.amount,
      consumptionAmount: info.consumptionAmount,
      entryCount: info.entryCount,
    }));

  // Daily Velocity series
  const dailyMap = new Map<
    string,
    { outflow: number; consumption: number; income: number }
  >();
  for (const e of entries) {
    const cur = dailyMap.get(e.date) || { outflow: 0, consumption: 0, income: 0 };
    if (e.entryKind === 'INCOME') {
      cur.income += e.value;
    } else {
      cur.outflow += e.value;
      if (e.entryKind !== 'SAVINGS') {
        cur.consumption += e.value;
      }
    }
    dailyMap.set(e.date, cur);
  }

  const velocityEndMs = parseIsoDateUtc(
    cycle.status === 'CLOSED' && cycle.endDate ? cycle.endDate : effectiveEnd
  );
  const startMs = parseIsoDateUtc(cycle.startDate);
  const dailyVelocity: DailyVelocityPoint[] = [];
  let runningOutflow = 0;
  let runningConsumption = 0;
  const spanDays = Math.max(1, Math.floor((velocityEndMs - startMs) / 86400000) + 1);

  for (let i = 0; i < spanDays && i <= 90; i++) {
    const dIso = formatUtcIso(startMs + i * 86400000);
    const dayStats = dailyMap.get(dIso) || { outflow: 0, consumption: 0, income: 0 };
    runningOutflow += dayStats.outflow;
    runningConsumption += dayStats.consumption;
    const idealPace = Math.round(((i + 1) / expectedCycleDays) * totalIncome);

    dailyVelocity.push({
      date: dIso,
      label: formatShortLabel(dIso),
      dailyOutflow: dayStats.outflow,
      dailyConsumption: dayStats.consumption,
      dailyIncome: dayStats.income,
      cumulativeOutflow: runningOutflow,
      cumulativeConsumption: runningConsumption,
      idealPace,
    });
  }

  const cycleComparisons: CycleComparisonPoint[] = sortedCycles.map((c) => {
    const cEntries = allEntries.filter((e) => e.cycleId === c.id);
    let inc = 0;
    let out = 0;
    let sav = 0;
    const expDates = new Set<string>();
    for (const e of cEntries) {
      if (e.entryKind === 'INCOME') inc += e.value;
      else {
        out += e.value;
        if (e.entryKind === 'SAVINGS') sav += e.value;
        expDates.add(e.date);
      }
    }
    const cExpDays = diffDaysSpan(c.startDate, resolveExpectedCycleEnd(c));
    const cEnd =
      c.status === 'CLOSED' && c.endDate
        ? c.endDate
        : todayIso < c.startDate
          ? c.startDate
          : todayIso;
    const cTotalDays =
      c.status === 'CLOSED' && c.endDate
        ? Math.min(cExpDays, diffDaysSpan(c.startDate, c.endDate))
        : Math.min(cExpDays, diffDaysInclusive(c.startDate, cEnd));
    const cGoodDays = Math.max(0, cTotalDays - expDates.size);

    return {
      cycleId: c.id,
      title: c.title,
      shortLabel: c.startDate.slice(0, 7),
      startDate: c.startDate,
      status: c.status,
      income: inc,
      outflow: out,
      consumption: Math.max(0, out - sav),
      savings: sav,
      savingsRatePct: inc > 0 ? Math.round((sav / inc) * 1000) / 10 : 0,
      goodDaysPct: cTotalDays > 0 ? Math.round((cGoodDays / cTotalDays) * 100) : 0,
      remaining: inc - out,
    };
  });

  const monthBuckets = new Map<string, number>();
  for (const e of allEntries) {
    if (e.entryKind === 'INCOME') continue;
    const ym = e.date.slice(0, 7);
    monthBuckets.set(ym, (monthBuckets.get(ym) || 0) + e.value);
  }
  const yoyComparisons: CycleAnalyticsPayload['yoyComparisons'] = [];
  const sortedMonths = Array.from(monthBuckets.keys()).sort();
  for (const ym of sortedMonths) {
    const [yStr, mStr] = ym.split('-');
    const prevYm = `${Number(yStr) - 1}-${mStr}`;
    if (monthBuckets.has(prevYm)) {
      const curAmt = monthBuckets.get(ym) || 0;
      const prevAmt = monthBuckets.get(prevYm) || 0;
      yoyComparisons.push({
        monthLabel: ym,
        currentYearAmount: curAmt,
        previousYearAmount: prevAmt,
        deltaPct: prevAmt > 0 ? Math.round(((curAmt - prevAmt) / prevAmt) * 1000) / 10 : 0,
      });
    }
  }

  const insights: SmartInsight[] = [];

  if (
    totalIncome > 0 &&
    totalSavings > 0 &&
    preferences.includeSavingsInPace &&
    salaryUsagePct > spentDaysPct &&
    consumptionUsagePct < spentDaysPct
  ) {
    insights.push({
      id: 'savings-skewed-pace',
      severity: 'info',
      category: 'pace',
      title: 'Savings Allocation Skewed Pace Alert',
      message: `Your overall outflow is ${salaryUsagePct}% vs ${spentDaysPct}% cycle days elapsed, but core consumption is only ${consumptionUsagePct}%. Front-loaded savings of ${preferences.currencySymbol} ${totalSavings.toLocaleString()} accounts for the pace variance.`,
      metricLabel: `${consumptionUsagePct}% consumption`,
    });
  } else if (budgetStatus === 'OVER_BUDGET') {
    insights.push({
      id: 'pace-warning',
      severity: 'warning',
      category: 'pace',
      title: 'Spending Pace Ahead of Elapsed Days',
      message: `Outflows are ${Math.abs(variancePct)}% ahead of your cycle timeline. Moderating daily variable spend by ${preferences.currencySymbol} ${Math.round(Math.abs(varianceAmount) / Math.max(1, remainingDaysInCycle)).toLocaleString()}/day will realign your cycle pace.`,
      metricLabel: `+${Math.abs(variancePct)}% pace`,
    });
  } else if (budgetStatus === 'UNDER_BUDGET' && totalIncome > 0) {
    insights.push({
      id: 'pace-healthy',
      severity: 'positive',
      category: 'pace',
      title: 'Strong Under-Budget Margin',
      message: `Your spending pace is ${Math.abs(variancePct)}% below the elapsed cycle timeline, leaving healthy headroom for goals or unexpected expenses.`,
      metricLabel: `${Math.abs(variancePct)}% buffer`,
    });
  }

  for (const item of matrix.items) {
    if (!item.isActive) continue;
    let unpaidCount = 0;
    for (const m of matrix.activeMonths) {
      const cell = item.checkoffs[m];
      if (!cell || !cell.isPaid) unpaidCount++;
    }
    if (unpaidCount >= 2) {
      insights.push({
        id: `matrix-unpaid-${item.id}`,
        severity: unpaidCount >= 3 ? 'alert' : 'warning',
        category: 'matrix',
        title: `Recurring Obligation Pending: ${item.name}`,
        message: `"${item.name}" (${preferences.currencySymbol} ${item.plannedValue.toLocaleString()}/mo) is marked unpaid across ${unpaidCount} of ${matrix.activeMonths.length} active months in your To-Do matrix.`,
        metricLabel: `${unpaidCount} months unpaid`,
      });
    }
  }

  if (prevCycle) {
    const biggestSpike = categoryPivot.find(
      (c) =>
        c.kind === 'EXPENSE' &&
        c.deltaPct !== null &&
        c.deltaPct >= 25 &&
        (c.deltaAmount || 0) >= 1000
    );
    if (biggestSpike) {
      insights.push({
        id: `spike-${biggestSpike.typeId}`,
        severity: 'warning',
        category: 'category',
        title: `${biggestSpike.name} Trending Higher`,
        message: `${biggestSpike.name} is up ${biggestSpike.deltaPct}% (${preferences.currencySymbol} ${Math.round(biggestSpike.deltaAmount || 0).toLocaleString()}) compared to the previous cycle.`,
        metricLabel: `+${biggestSpike.deltaPct}%`,
      });
    }
  }

  if (totalDays >= 3) {
    insights.push({
      id: 'good-days-discipline',
      severity: goodDaysPct >= 25 ? 'positive' : 'info',
      category: 'discipline',
      title: `${goodDays} Zero-Spend Good Days Recorded`,
      message: `You maintained ${goodDaysPct}% zero-outflow days (${goodDays} of ${totalDays} cycle days). Keeping non-essential purchases batched boosts Good Days.`,
      metricLabel: `${goodDaysPct}% Good Days`,
    });
  }

  const budget503020 = computeBudget503020({
    entries,
    typeById,
    totalIncome,
  });

  const behavior = computeUserBehaviorInsights({
    scopeEntries: entries,
    allEntries,
    allCyclesCount: allCycles.length,
    prevEntries: prevCycle ? prevCycleEntries : null,
    typeById,
    totalIncome,
    totalOutflow,
    plannedMatrixMonthly: matrix.plannedMonthlyTotal,
  });

  // Add 50/30/20 & behavioral insights
  if (totalIncome > 0) {
    const needsB = budget503020.buckets.find((b) => b.bucket === 'NEEDS');
    const wantsB = budget503020.buckets.find((b) => b.bucket === 'WANTS');
    const savB = budget503020.buckets.find((b) => b.bucket === 'SAVINGS_DEBT');
    if (wantsB && (wantsB.status === 'OVER' || wantsB.status === 'BAD')) {
      insights.push({
        id: 'wants-503020-alert',
        severity: wantsB.status === 'BAD' ? 'alert' : 'warning',
        category: 'category',
        title: `Wants Above 30% Rule (${wantsB.actualPct}%)`,
        message: `Discretionary Wants sit at ${wantsB.actualPct}% of income vs the 30% benchmark (${preferences.currencySymbol} ${Math.round(Math.abs(wantsB.varianceAmount)).toLocaleString()} over).`,
        metricLabel: `${wantsB.statusLabel}`,
      });
    }
    if (needsB && (needsB.status === 'OVER' || needsB.status === 'BAD')) {
      insights.push({
        id: 'needs-503020-alert',
        severity: 'warning',
        category: 'category',
        title: `Needs Load Above 50% (${needsB.actualPct}%)`,
        message: `Essential Needs consume ${needsB.actualPct}% of income (target ≤ 50%). Reviewing fixed utilities or recurring subscriptions can restore balance.`,
        metricLabel: `${needsB.statusLabel}`,
      });
    }
    if (savB && (savB.status === 'GOOD' || savB.status === 'ACHIEVED')) {
      insights.push({
        id: 'savings-503020-good',
        severity: 'positive',
        category: 'pace',
        title: `20% Savings Rule ${savB.statusLabel} (${savB.actualPct}%)`,
        message: `You allocated ${savB.actualPct}% of cycle income toward Savings & Debt goals, meeting the 50/30/20 savings pillar.`,
        metricLabel: `${savB.actualPct}% saved`,
      });
    }
  }

  if (behavior.weekendSharePct >= 42 && behavior.weekendCount >= 2) {
    insights.push({
      id: 'weekend-spend-pattern',
      severity: 'info',
      category: 'discipline',
      title: `Weekend Spending Concentration (${behavior.weekendSharePct}%)`,
      message: `${behavior.weekendSharePct}% of this cycle's outflows happened on weekends (${behavior.weekendCount} entries). Planning weekend caps can boost your Good Days.`,
      metricLabel: `${behavior.weekendSharePct}% Sat/Sun`,
    });
  }

  if (!isCycleClosed && incomeWarningLevel !== 'NONE') {
    insights.unshift({
      id: 'income-threshold-warning',
      severity: incomeWarningLevel === 'EXCEEDED' ? 'alert' : 'warning',
      category: 'pace',
      title:
        incomeWarningLevel === 'EXCEEDED'
          ? `Cycle Income Exceeded (${cycleIncomeUsedPct}%)`
          : `Approaching Total Income Limit (${cycleIncomeUsedPct}%)`,
      message:
        incomeWarningLevel === 'EXCEEDED'
          ? `Total outflows have reached ${cycleIncomeUsedPct}% of this cycle's income, exceeding your 100% income ceiling.`
          : `You have used ${cycleIncomeUsedPct}% of this cycle's total income (95% alert threshold reached). Stay within your 98% safe margin.`,
      metricLabel: `${cycleIncomeUsedPct}% of income`,
    });
  }

  const finalInsights = isCycleClosed
    ? insights.filter((ins) => ins.severity !== 'warning' && ins.severity !== 'alert')
    : insights;

  return {
    cycle,
    summary: {
      totalIncome,
      totalOutflow,
      totalSavings,
      consumptionSpend,
      remainingBalance,
      savingsRatePct,
      totalDays,
      expectedCycleDays,
      remainingDaysInCycle,
      expenseDays,
      goodDays,
      goodDayDates,
      goodDaysPct,
      spentDaysPct,
      salaryUsagePct,
      consumptionUsagePct,
      budgetStatus,
      variancePct,
      varianceAmount,
      avgDailyConsumption,
      avgDailyOutflow,
      idealDailySpend,
      safeDailyAllowance,
      dailyAllowanceRemaining,
      unpaidMatrixTotal,
      projectedClosingBalance,
    },
    dailyBudgetPace,
    budget503020,
    behavior,
    categoryPivot,
    typeWiseBreakdown,
    dateWiseExpenses,
    dailyVelocity,
    cycleComparisons,
    yoyComparisons,
    insights: finalInsights,
  };
}

export function computeOverallAnalytics(params: {
  allCycles: BillingCycleItem[];
  allEntries: CycleEntryItem[];
  types: CustomTypeItem[];
  matrix: MatrixPayload;
  plans: FinancialPlanItem[];
  timezone?: string;
}): OverallAnalyticsPayload {
  const { allCycles, allEntries, types, matrix, plans, timezone } = params;
  const typeById = new Map(types.map((t) => [t.id, t]));
  const todayIso = getTodayIsoInTimezone(timezone);

  let totalIncome = 0;
  let totalOutflow = 0;
  let totalSavings = 0;

  const byType = new Map<number, { amount: number; count: number }>();
  const monthlyMap = new Map<
    string,
    { income: number; outflow: number; consumption: number; savings: number }
  >();

  for (const e of allEntries) {
    const ym = e.date.slice(0, 7);
    const mCur = monthlyMap.get(ym) || { income: 0, outflow: 0, consumption: 0, savings: 0 };

    if (e.entryKind === 'INCOME') {
      totalIncome += e.value;
      mCur.income += e.value;
    } else {
      totalOutflow += e.value;
      mCur.outflow += e.value;
      if (e.entryKind === 'SAVINGS') {
        totalSavings += e.value;
        mCur.savings += e.value;
      } else {
        mCur.consumption += e.value;
      }

      const tCur = byType.get(e.typeId) || { amount: 0, count: 0 };
      tCur.amount += e.value;
      tCur.count += 1;
      byType.set(e.typeId, tCur);
    }

    monthlyMap.set(ym, mCur);
  }

  const totalConsumption = Math.max(0, totalOutflow - totalSavings);
  const netRemaining = totalIncome - totalOutflow;
  const overallSavingsRatePct =
    totalIncome > 0 ? Math.round((totalSavings / totalIncome) * 1000) / 10 : 0;

  const cycleCount = Math.max(1, allCycles.length);
  const avgCycleIncome = Math.round((totalIncome / cycleCount) * 100) / 100;
  const avgCycleOutflow = Math.round((totalOutflow / cycleCount) * 100) / 100;
  const avgCycleConsumption = Math.round((totalConsumption / cycleCount) * 100) / 100;

  let overallTotalDays = 0;
  let overallExpenseDays = 0;
  for (const c of allCycles) {
    const cEntries = allEntries.filter((e) => e.cycleId === c.id);
    const expDates = new Set(cEntries.filter((e) => e.entryKind !== 'INCOME').map((e) => e.date));
    const cExpDays = diffDaysSpan(c.startDate, resolveExpectedCycleEnd(c));
    const cEnd =
      c.status === 'CLOSED' && c.endDate
        ? c.endDate
        : todayIso < c.startDate
          ? c.startDate
          : todayIso;
    const cTotalDays =
      c.status === 'CLOSED' && c.endDate
        ? Math.min(cExpDays, diffDaysSpan(c.startDate, c.endDate))
        : Math.min(cExpDays, diffDaysInclusive(c.startDate, cEnd));
    overallTotalDays += cTotalDays;
    overallExpenseDays += Math.min(cTotalDays, expDates.size);
  }
  const overallGoodDays = Math.max(0, overallTotalDays - overallExpenseDays);
  const overallGoodDaysPct =
    overallTotalDays > 0 ? Math.round((overallGoodDays / overallTotalDays) * 100) : 0;

  const latestMonth = matrix.activeMonths[matrix.activeMonths.length - 1];
  const latestPaid = latestMonth ? matrix.monthlyTotals[latestMonth] || 0 : 0;
  const latestPlanned = latestMonth
    ? matrix.items.reduce((acc, item) => {
        if (!item.isActive) return acc;
        if (item.checkoffs[latestMonth]?.isSkipped) return acc;
        return acc + item.plannedValue;
      }, 0)
    : matrix.plannedMonthlyTotal;
  const matrixUnpaidCurrentMonth = Math.max(0, latestPlanned - latestPaid);

  const plansTotalTarget = plans.reduce((acc, p) => acc + p.targetAmount, 0);
  const plansTotalSaved = plans.reduce((acc, p) => acc + p.currentAmount, 0);
  const plansCompletionPct =
    plansTotalTarget > 0 ? Math.min(100, Math.round((plansTotalSaved / plansTotalTarget) * 100)) : 0;

  const overallCategoryPivot: CategoryPivotRow[] = Array.from(byType.entries())
    .map(([typeId, info]) => {
      const t = typeById.get(typeId);
      return {
        typeId,
        name: t?.name || 'Uncategorized',
        kind: t?.kind || 'EXPENSE',
        color: t?.color || '#64748b',
        amount: info.amount,
        shareOfOutflowPct:
          totalOutflow > 0 ? Math.round((info.amount / totalOutflow) * 1000) / 10 : 0,
        shareOfIncomePct:
          totalIncome > 0 ? Math.round((info.amount / totalIncome) * 1000) / 10 : 0,
        entryCount: info.count,
        prevCycleAmount: null,
        deltaAmount: null,
        deltaPct: null,
      };
    })
    .sort((a, b) => b.amount - a.amount);

  const monthlyTrend = Array.from(monthlyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, vals]) => ({
      month,
      ...vals,
    }));

  const budget503020 = computeBudget503020({
    entries: allEntries,
    typeById,
    totalIncome,
  });

  const behavior = computeUserBehaviorInsights({
    scopeEntries: allEntries,
    allEntries,
    allCyclesCount: allCycles.length,
    prevEntries: null,
    typeById,
    totalIncome,
    totalOutflow,
    plannedMatrixMonthly: matrix.plannedMonthlyTotal,
  });

  return {
    totalIncome,
    totalOutflow,
    totalSavings,
    totalConsumption,
    netRemaining,
    overallSavingsRatePct,
    avgCycleIncome,
    avgCycleOutflow,
    avgCycleConsumption,
    totalCycles: allCycles.length,
    runningCycles: allCycles.filter((c) => c.status === 'RUNNING').length,
    closedCycles: allCycles.filter((c) => c.status === 'CLOSED').length,
    totalEntries: allEntries.length,
    overallTotalDays,
    overallExpenseDays,
    overallGoodDays,
    overallGoodDaysPct,
    matrixPlannedMonthly: matrix.plannedMonthlyTotal,
    matrixGrandTotalPaid: matrix.grandTotalPaid,
    matrixUnpaidCurrentMonth,
    plansTotalTarget,
    plansTotalSaved,
    plansCompletionPct,
    budget503020,
    behavior,
    overallCategoryPivot,
    monthlyTrend,
  };
}
