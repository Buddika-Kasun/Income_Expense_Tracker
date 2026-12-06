import {
  BillingCycleItem,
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
  UserPreferences,
} from '../shared/types.ts';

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

export function getTodayIsoInColombo(): string {
  const now = new Date();
  const colomboMs = now.getTime() + 5.5 * 3600 * 1000;
  return formatUtcIso(colomboMs);
}

export function computeCycleAnalytics(params: {
  cycle: BillingCycleItem;
  allCycles: BillingCycleItem[];
  allEntries: CycleEntryItem[];
  types: CustomTypeItem[];
  preferences: UserPreferences;
  matrix: MatrixPayload;
}): CycleAnalyticsPayload {
  const { cycle, allCycles, allEntries, types, preferences, matrix } = params;
  const typeById = new Map(types.map((t) => [t.id, t]));

  const entries = allEntries.filter((e) => e.cycleId === cycle.id);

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

  const todayIso = getTodayIsoInColombo();
  const effectiveEnd =
    cycle.status === 'CLOSED' && cycle.endDate
      ? cycle.endDate
      : todayIso < cycle.startDate
        ? cycle.startDate
        : todayIso;

  const expectedCycleDays = diffDaysSpan(cycle.startDate, cycle.expectedEnd);
  const totalDays =
    cycle.status === 'CLOSED' && cycle.endDate
      ? Math.min(expectedCycleDays, diffDaysSpan(cycle.startDate, cycle.endDate))
      : Math.min(expectedCycleDays, diffDaysInclusive(cycle.startDate, effectiveEnd));

  const expenseDays = expenseDateSet.size;
  const goodDays = Math.max(0, totalDays - expenseDays);
  const goodDaysPct = totalDays > 0 ? Math.round((goodDays / totalDays) * 100) : 0;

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
  const remainingDaysInCycle = Math.max(0, expectedCycleDays - totalDays);

  const latestMonthKey = matrix.activeMonths[matrix.activeMonths.length - 1];
  let unpaidMatrixTotal = 0;
  if (latestMonthKey) {
    for (const item of matrix.items) {
      if (!item.isActive) continue;
      const cell = item.checkoffs[latestMonthKey];
      if (!cell || !cell.isPaid) {
        unpaidMatrixTotal += item.plannedValue;
      }
    }
  }

  const projectedClosingBalance =
    cycle.status === 'CLOSED'
      ? remainingBalance
      : Math.round((remainingBalance - avgDailyConsumption * remainingDaysInCycle - unpaidMatrixTotal) * 100) / 100;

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
    const cExpDays = diffDaysSpan(c.startDate, c.expectedEnd);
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
      expenseDays,
      goodDays,
      goodDaysPct,
      spentDaysPct,
      salaryUsagePct,
      consumptionUsagePct,
      budgetStatus,
      variancePct,
      varianceAmount,
      avgDailyConsumption,
      unpaidMatrixTotal,
      projectedClosingBalance,
    },
    categoryPivot,
    typeWiseBreakdown,
    dateWiseExpenses,
    dailyVelocity,
    cycleComparisons,
    yoyComparisons,
    insights,
  };
}

export function computeOverallAnalytics(params: {
  allCycles: BillingCycleItem[];
  allEntries: CycleEntryItem[];
  types: CustomTypeItem[];
  matrix: MatrixPayload;
  plans: FinancialPlanItem[];
}): OverallAnalyticsPayload {
  const { allCycles, allEntries, types, matrix, plans } = params;
  const typeById = new Map(types.map((t) => [t.id, t]));
  const todayIso = getTodayIsoInColombo();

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
    const cExpDays = diffDaysSpan(c.startDate, c.expectedEnd);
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
  const matrixUnpaidCurrentMonth = Math.max(0, matrix.plannedMonthlyTotal - latestPaid);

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
    overallCategoryPivot,
    monthlyTrend,
  };
}
