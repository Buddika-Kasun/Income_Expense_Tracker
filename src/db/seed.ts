import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  billingCycles,
  customTypes,
  cycleEntries,
  dashboardWidgets,
  financialPlans,
  fixedCheckoffs,
  fixedMatrixItems,
  userPreferences,
} from './schema.ts';

const DEFAULT_TYPES = [
  { kind: 'INCOME', name: 'Main', color: '#10b981', icon: 'Briefcase', sortOrder: 1 },
  { kind: 'INCOME', name: 'Class', color: '#06b6d4', icon: 'GraduationCap', sortOrder: 2 },
  { kind: 'INCOME', name: 'Others', color: '#8b5cf6', icon: 'PlusCircle', sortOrder: 3 },
  { kind: 'SAVINGS', name: 'Savings', color: '#3b82f6', icon: 'PiggyBank', sortOrder: 4 },
  { kind: 'EXPENSE', name: 'Food and Groceries', color: '#f59e0b', icon: 'ShoppingBasket', sortOrder: 5 },
  { kind: 'EXPENSE', name: 'Housing and Utilities', color: '#ec4899', icon: 'Home', sortOrder: 6 },
  { kind: 'EXPENSE', name: 'Transport', color: '#6366f1', icon: 'Car', sortOrder: 7 },
  { kind: 'EXPENSE', name: 'Healthcare', color: '#ef4444', icon: 'HeartPulse', sortOrder: 8 },
  { kind: 'EXPENSE', name: 'Personal Care', color: '#a855f7', icon: 'Sparkles', sortOrder: 9 },
  { kind: 'EXPENSE', name: 'Leisure', color: '#14b8a6', icon: 'Coffee', sortOrder: 10 },
  { kind: 'EXPENSE', name: 'Donations', color: '#84cc16', icon: 'HandHeart', sortOrder: 11 },
  { kind: 'EXPENSE', name: 'Others', color: '#64748b', icon: 'Tag', sortOrder: 12 },
];

export const DEFAULT_WIDGETS = [
  {
    widgetKey: 'overall_income',
    kind: 'KPI',
    title: 'Overall Income',
    chartType: 'bar',
    colSpan: 1,
    sortOrder: 0,
    isVisible: true,
    config: { source: 'preset', metric: 'overall_income' },
  },
  {
    widgetKey: 'overall_outflow',
    kind: 'KPI',
    title: 'Overall Outflow',
    chartType: 'bar',
    colSpan: 1,
    sortOrder: 1,
    isVisible: true,
    config: { source: 'preset', metric: 'overall_outflow' },
  },
  {
    widgetKey: 'overall_consumption',
    kind: 'KPI',
    title: 'Core Consumption',
    chartType: 'bar',
    colSpan: 1,
    sortOrder: 2,
    isVisible: true,
    config: { source: 'preset', metric: 'overall_consumption' },
  },
  {
    widgetKey: 'overall_savings',
    kind: 'KPI',
    title: 'Overall Savings & Rate',
    chartType: 'bar',
    colSpan: 1,
    sortOrder: 3,
    isVisible: true,
    config: { source: 'preset', metric: 'overall_savings' },
  },
  {
    widgetKey: 'overall_balance',
    kind: 'KPI',
    title: 'Cumulative Net Balance',
    chartType: 'bar',
    colSpan: 1,
    sortOrder: 4,
    isVisible: true,
    config: { source: 'preset', metric: 'overall_balance' },
  },
  {
    widgetKey: 'overall_good_days',
    kind: 'KPI',
    title: 'Overall Good-Day Discipline',
    chartType: 'bar',
    colSpan: 1,
    sortOrder: 5,
    isVisible: true,
    config: { source: 'preset', metric: 'overall_good_days' },
  },
  {
    widgetKey: 'overall_matrix',
    kind: 'KPI',
    title: 'TODO Obligations Status',
    chartType: 'bar',
    colSpan: 1,
    sortOrder: 6,
    isVisible: true,
    config: { source: 'preset', metric: 'overall_matrix' },
  },
  {
    widgetKey: 'overall_plans',
    kind: 'KPI',
    title: 'Financial Goals Progress',
    chartType: 'bar',
    colSpan: 1,
    sortOrder: 7,
    isVisible: true,
    config: { source: 'preset', metric: 'overall_plans' },
  },
  {
    widgetKey: 'chart_cycle_comparison',
    kind: 'CHART',
    title: 'Cycle-over-Cycle Income, Consumption & Savings',
    chartType: 'bar',
    colSpan: 2,
    sortOrder: 8,
    isVisible: true,
    config: { source: 'preset', dataset: 'cycle_comparison' },
  },
  {
    widgetKey: 'chart_overall_categories',
    kind: 'CHART',
    title: 'Overall Category Breakdown (All Cycles)',
    chartType: 'donut',
    colSpan: 2,
    sortOrder: 9,
    isVisible: true,
    config: { source: 'preset', dataset: 'overall_categories' },
  },
  {
    widgetKey: 'chart_monthly_trend',
    kind: 'CHART',
    title: 'Monthly Cashflow Trend (Overall)',
    chartType: 'area',
    colSpan: 2,
    sortOrder: 10,
    isVisible: true,
    config: { source: 'preset', dataset: 'monthly_trend' },
  },
  {
    widgetKey: 'chart_income_vs_outflow',
    kind: 'CHART',
    title: 'Income vs Consumption & Savings Mix',
    chartType: 'stacked_bar',
    colSpan: 2,
    sortOrder: 11,
    isVisible: true,
    config: { source: 'preset', dataset: 'income_vs_outflow' },
  },
];

export async function seedSampleDataset(userId: number) {
  const existingTypes = await db
    .select()
    .from(customTypes)
    .where(eq(customTypes.userId, userId));

  let typeMap = new Map<string, number>();

  if (existingTypes.length === 0) {
    const insertedTypes = await db
      .insert(customTypes)
      .values(
        DEFAULT_TYPES.map((t) => ({
          userId,
          kind: t.kind,
          name: t.name,
          color: t.color,
          icon: t.icon,
          sortOrder: t.sortOrder,
          isActive: true,
        }))
      )
      .returning();

    for (const t of insertedTypes) {
      typeMap.set(`${t.kind}:${t.name}`, t.id);
    }
  } else {
    for (const t of existingTypes) {
      typeMap.set(`${t.kind}:${t.name}`, t.id);
    }
  }

  const getTypeId = (kind: string, name: string): number => {
    return (
      typeMap.get(`${kind}:${name}`) ??
      typeMap.get(`${kind}:Others`) ??
      Array.from(typeMap.values())[0]
    );
  };

  // Seed cycles if none exist
  const existingCycles = await db
    .select()
    .from(billingCycles)
    .where(eq(billingCycles.userId, userId));

  if (existingCycles.length === 0) {
    const [cycle1, cycle2] = await db
      .insert(billingCycles)
      .values([
        {
          userId,
          title: '2026-Oct-22 to 2026-Nov-23',
          startDate: '2026-10-22',
          endDate: '2026-11-23',
          expectedEnd: '2026-11-23',
          status: 'CLOSED',
        },
        {
          userId,
          title: '2026-Nov-23 to 2026-Dec-',
          startDate: '2026-11-23',
          endDate: null,
          expectedEnd: '2026-12-23',
          status: 'RUNNING',
        },
      ])
      .returning();

    // Cycle 1 entries: Rs 116,000.00 Income, Rs 116,000.00 Outflow (balanced to Rs 0.00)
    await db.insert(cycleEntries).values([
      {
        userId,
        cycleId: cycle1.id,
        typeId: getTypeId('INCOME', 'Main'),
        entryKind: 'INCOME',
        date: '2026-10-22',
        name: 'Monthly Base Salary',
        value: 96000,
        note: 'Primary payroll deposit',
      },
      {
        userId,
        cycleId: cycle1.id,
        typeId: getTypeId('INCOME', 'Class'),
        entryKind: 'INCOME',
        date: '2026-10-28',
        name: 'Weekend Class Honorarium',
        value: 20000,
        note: 'October sessions',
      },
      {
        userId,
        cycleId: cycle1.id,
        typeId: getTypeId('SAVINGS', 'Savings'),
        entryKind: 'SAVINGS',
        date: '2026-10-23',
        name: 'Savings',
        value: 20000,
        note: 'Fixed monthly savings transfer',
      },
      {
        userId,
        cycleId: cycle1.id,
        typeId: getTypeId('SAVINGS', 'Savings'),
        entryKind: 'SAVINGS',
        date: '2026-10-23',
        name: 'Manika - Saving',
        value: 2000,
        note: 'Dedicated saving commitment',
      },
      {
        userId,
        cycleId: cycle1.id,
        typeId: getTypeId('EXPENSE', 'Housing and Utilities'),
        entryKind: 'EXPENSE',
        date: '2026-10-24',
        name: 'Home bills',
        value: 15000,
        note: 'Electricity, water & broadband',
      },
      {
        userId,
        cycleId: cycle1.id,
        typeId: getTypeId('EXPENSE', 'Food and Groceries'),
        entryKind: 'EXPENSE',
        date: '2026-10-26',
        name: 'Monthly Pantry & Groceries',
        value: 14800,
        note: 'Supermarket stockup',
      },
      {
        userId,
        cycleId: cycle1.id,
        typeId: getTypeId('EXPENSE', 'Housing and Utilities'),
        entryKind: 'EXPENSE',
        date: '2026-11-01',
        name: 'Home Maintenance & Gas',
        value: 16500,
        note: 'Household upkeep',
      },
      {
        userId,
        cycleId: cycle1.id,
        typeId: getTypeId('EXPENSE', 'Transport'),
        entryKind: 'EXPENSE',
        date: '2026-11-04',
        name: 'Fuel & Highway Tolls',
        value: 11800,
        note: 'Commute fuel',
      },
      {
        userId,
        cycleId: cycle1.id,
        typeId: getTypeId('EXPENSE', 'Food and Groceries'),
        entryKind: 'EXPENSE',
        date: '2026-11-08',
        name: 'Fresh Produce & Dining',
        value: 13600,
        note: 'Mid-cycle groceries',
      },
      {
        userId,
        cycleId: cycle1.id,
        typeId: getTypeId('EXPENSE', 'Healthcare'),
        entryKind: 'EXPENSE',
        date: '2026-11-11',
        name: 'Dental & Pharmacy',
        value: 4500,
        note: 'Routine checkup',
      },
      {
        userId,
        cycleId: cycle1.id,
        typeId: getTypeId('EXPENSE', 'Personal Care'),
        entryKind: 'EXPENSE',
        date: '2026-11-14',
        name: 'Apparel & Grooming',
        value: 6200,
        note: 'Personal essentials',
      },
      {
        userId,
        cycleId: cycle1.id,
        typeId: getTypeId('EXPENSE', 'Leisure'),
        entryKind: 'EXPENSE',
        date: '2026-11-18',
        name: 'Weekend Outing & Books',
        value: 8600,
        note: 'Family dinner & books',
      },
      {
        userId,
        cycleId: cycle1.id,
        typeId: getTypeId('EXPENSE', 'Donations'),
        entryKind: 'EXPENSE',
        date: '2026-11-21',
        name: 'Community Contribution',
        value: 3000,
        note: 'Monthly charity',
      },
    ]);

    // Cycle 2 entries: Rs 130,000.00 Income, Rs 49,440.00 Outflow (8 expense days out of 11 elapsed days)
    await db.insert(cycleEntries).values([
      {
        userId,
        cycleId: cycle2.id,
        typeId: getTypeId('INCOME', 'Main'),
        entryKind: 'INCOME',
        date: '2026-11-23',
        name: 'Monthly Base Salary',
        value: 105000,
        note: 'November payroll deposit',
      },
      {
        userId,
        cycleId: cycle2.id,
        typeId: getTypeId('INCOME', 'Class'),
        entryKind: 'INCOME',
        date: '2026-11-26',
        name: 'Evening Class Sessions',
        value: 25000,
        note: 'Tuition batch income',
      },
      {
        userId,
        cycleId: cycle2.id,
        typeId: getTypeId('SAVINGS', 'Savings'),
        entryKind: 'SAVINGS',
        date: '2026-11-23',
        name: 'Savings',
        value: 20000,
        note: 'Fixed monthly savings transfer',
      },
      {
        userId,
        cycleId: cycle2.id,
        typeId: getTypeId('EXPENSE', 'Food and Groceries'),
        entryKind: 'EXPENSE',
        date: '2026-11-24',
        name: 'Keells Super Groceries',
        value: 6850,
        note: 'Weekly essentials & pantry',
      },
      {
        userId,
        cycleId: cycle2.id,
        typeId: getTypeId('EXPENSE', 'Transport'),
        entryKind: 'EXPENSE',
        date: '2026-11-25',
        name: 'Fuel Top-up',
        value: 3400,
        note: 'City commute',
      },
      {
        userId,
        cycleId: cycle2.id,
        typeId: getTypeId('EXPENSE', 'Housing and Utilities'),
        entryKind: 'EXPENSE',
        date: '2026-11-27',
        name: 'Electricity & Fiber Bill',
        value: 7250,
        note: 'Utility settlement',
      },
      {
        userId,
        cycleId: cycle2.id,
        typeId: getTypeId('EXPENSE', 'Healthcare'),
        entryKind: 'EXPENSE',
        date: '2026-11-29',
        name: 'Pharmacy & Vitamins',
        value: 3840,
        note: 'Clinic & supplements',
      },
      {
        userId,
        cycleId: cycle2.id,
        typeId: getTypeId('EXPENSE', 'Personal Care'),
        entryKind: 'EXPENSE',
        date: '2026-11-30',
        name: 'Haircut & Skincare',
        value: 2600,
        note: 'Monthly grooming',
      },
      {
        userId,
        cycleId: cycle2.id,
        typeId: getTypeId('EXPENSE', 'Leisure'),
        entryKind: 'EXPENSE',
        date: '2026-12-01',
        name: 'Coffee & Dinner',
        value: 3100,
        note: 'Evening hangout',
      },
      {
        userId,
        cycleId: cycle2.id,
        typeId: getTypeId('EXPENSE', 'Food and Groceries'),
        entryKind: 'EXPENSE',
        date: '2026-12-02',
        name: 'Fresh Produce & Dairy',
        value: 2400,
        note: 'Local market',
      },
    ]);
  }

  // Seed TODO matrix items matching BK_EXPENSES.ods
  const existingMatrix = await db
    .select()
    .from(fixedMatrixItems)
    .where(eq(fixedMatrixItems.userId, userId));

  if (existingMatrix.length === 0) {
    const insertedItems = await db
      .insert(fixedMatrixItems)
      .values([
        {
          userId,
          typeId: getTypeId('SAVINGS', 'Savings'),
          name: 'Savings',
          plannedValue: 20000,
          isActive: true,
          sortOrder: 1,
        },
        {
          userId,
          typeId: getTypeId('SAVINGS', 'Savings'),
          name: 'Manika - Saving',
          plannedValue: 2000,
          isActive: true,
          sortOrder: 2,
        },
        {
          userId,
          typeId: getTypeId('EXPENSE', 'Housing and Utilities'),
          name: 'Home bills',
          plannedValue: 15000,
          isActive: true,
          sortOrder: 3,
        },
        {
          userId,
          typeId: getTypeId('EXPENSE', 'Housing and Utilities'),
          name: 'Home',
          plannedValue: 20000,
          isActive: true,
          sortOrder: 4,
        },
      ])
      .returning();

    const checkoffRows: Array<{
      userId: number;
      itemId: number;
      monthKey: string;
      isPaid: boolean;
      actualAmount: number | null;
    }> = [];

    const schedule: Record<string, Record<string, boolean>> = {
      Savings: { 'Oct -2026': true, 'Nov -2026': true, 'Dec -2026': false },
      'Manika - Saving': { 'Oct -2026': true, 'Nov -2026': false, 'Dec -2026': false },
      'Home bills': { 'Oct -2026': true, 'Nov -2026': false, 'Dec -2026': false },
      Home: { 'Oct -2026': false, 'Nov -2026': false, 'Dec -2026': false },
    };

    for (const item of insertedItems) {
      const months = schedule[item.name] || {};
      for (const [monthKey, isPaid] of Object.entries(months)) {
        checkoffRows.push({
          userId,
          itemId: item.id,
          monthKey,
          isPaid,
          actualAmount: null,
        });
      }
    }

    if (checkoffRows.length > 0) {
      await db.insert(fixedCheckoffs).values(checkoffRows);
    }
  }
}

export async function ensureUserWorkspaceSeeded(userId: number) {
  const existingPrefs = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId));

  if (existingPrefs.length === 0) {
    await db.insert(userPreferences).values({
      userId,
      theme: 'dark',
      accentColor: '#10b981',
      currencyCode: 'LKR',
      currencySymbol: 'Rs',
      currencyPlacement: 'prefix',
      decimalPlaces: 2,
      dateFormat: 'yyyy-MMM-dd',
      matrixDateFormat: 'MMM -yyyy',
      includeSavingsInPace: true,
      activeMonths: ['Oct -2026', 'Nov -2026', 'Dec -2026'],
    });
  }

  const existingWidgets = await db
    .select()
    .from(dashboardWidgets)
    .where(eq(dashboardWidgets.userId, userId));

  if (existingWidgets.length === 0) {
    await db.insert(dashboardWidgets).values(
      DEFAULT_WIDGETS.map((w) => ({
        userId,
        widgetKey: w.widgetKey,
        kind: w.kind,
        title: w.title,
        chartType: w.chartType,
        colSpan: w.colSpan,
        sortOrder: w.sortOrder,
        isVisible: w.isVisible,
        config: w.config,
      }))
    );
  }

  const existingPlans = await db
    .select()
    .from(financialPlans)
    .where(eq(financialPlans.userId, userId));

  if (existingPlans.length === 0) {
    await db.insert(financialPlans).values([
      {
        userId,
        title: 'Emergency Reserve (6 Months)',
        targetAmount: 500000,
        currentAmount: 185000,
        targetDate: '2027-06-30',
        color: '#10b981',
        note: 'Core liquid safety buffer',
      },
      {
        userId,
        title: 'Annual Wealth & Index Portfolio',
        targetAmount: 250000,
        currentAmount: 82000,
        targetDate: '2026-12-31',
        color: '#3b82f6',
        note: 'Monthly Rs 20,000 savings allocation',
      },
    ]);
  }

  const existingCycles = await db
    .select()
    .from(billingCycles)
    .where(eq(billingCycles.userId, userId));

  if (existingCycles.length === 0) {
    await seedSampleDataset(userId);
  }
}
