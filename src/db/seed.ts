import { and, eq } from "drizzle-orm";
import { db } from "./index.ts";
import {
  customTypes,
  dashboardWidgets,
  fixedMatrixItems,
  userPreferences,
} from "./schema.ts";

const DEFAULT_TYPES = [
  {
    kind: "INCOME",
    name: "Main",
    color: "#10b981",
    icon: "Briefcase",
    sortOrder: 1,
    budgetBucket: null,
  },
  {
    kind: "INCOME",
    name: "Class",
    color: "#06b6d4",
    icon: "GraduationCap",
    sortOrder: 2,
    budgetBucket: null,
  },
  {
    kind: "INCOME",
    name: "Others",
    color: "#8b5cf6",
    icon: "PlusCircle",
    sortOrder: 3,
    budgetBucket: null,
  },
  {
    kind: "SAVINGS",
    name: "Savings",
    color: "#3b82f6",
    icon: "PiggyBank",
    sortOrder: 4,
    budgetBucket: "SAVINGS_DEBT",
  },
  {
    kind: "EXPENSE",
    name: "Food and Groceries",
    color: "#f59e0b",
    icon: "ShoppingBasket",
    sortOrder: 5,
    budgetBucket: "NEEDS",
  },
  {
    kind: "EXPENSE",
    name: "Housing and Utilities",
    color: "#ec4899",
    icon: "Home",
    sortOrder: 6,
    budgetBucket: "NEEDS",
  },
  {
    kind: "EXPENSE",
    name: "Transport",
    color: "#6366f1",
    icon: "Car",
    sortOrder: 7,
    budgetBucket: "NEEDS",
  },
  {
    kind: "EXPENSE",
    name: "Healthcare",
    color: "#ef4444",
    icon: "HeartPulse",
    sortOrder: 8,
    budgetBucket: "NEEDS",
  },
  {
    kind: "EXPENSE",
    name: "Personal Care",
    color: "#a855f7",
    icon: "Sparkles",
    sortOrder: 9,
    budgetBucket: "WANTS",
  },
  {
    kind: "EXPENSE",
    name: "Leisure",
    color: "#14b8a6",
    icon: "Coffee",
    sortOrder: 10,
    budgetBucket: "WANTS",
  },
  {
    kind: "EXPENSE",
    name: "Donations",
    color: "#84cc16",
    icon: "HandHeart",
    sortOrder: 11,
    budgetBucket: "WANTS",
  },
  {
    kind: "EXPENSE",
    name: "Others",
    color: "#64748b",
    icon: "Tag",
    sortOrder: 12,
    budgetBucket: "WANTS",
  },
  {
    kind: "INCOME",
    name: "Debt",
    color: "#f59e0b",
    icon: "Coins",
    sortOrder: 13,
    budgetBucket: null,
  },
  {
    kind: "EXPENSE",
    name: "Debt Repayment",
    color: "#f43f5e",
    icon: "CreditCard",
    sortOrder: 14,
    budgetBucket: "SAVINGS_DEBT",
  },
];

export const DEFAULT_WIDGETS = [
  {
    widgetKey: "overall_income",
    kind: "KPI",
    title: "Overall Income",
    chartType: "bar",
    colSpan: 1,
    sortOrder: 0,
    isVisible: true,
    config: { source: "preset", metric: "overall_income" },
  },
  {
    widgetKey: "overall_outflow",
    kind: "KPI",
    title: "Overall Outflow",
    chartType: "bar",
    colSpan: 1,
    sortOrder: 1,
    isVisible: true,
    config: { source: "preset", metric: "overall_outflow" },
  },
  {
    widgetKey: "overall_consumption",
    kind: "KPI",
    title: "Core Consumption",
    chartType: "bar",
    colSpan: 1,
    sortOrder: 2,
    isVisible: true,
    config: { source: "preset", metric: "overall_consumption" },
  },
  {
    widgetKey: "overall_savings",
    kind: "KPI",
    title: "Overall Savings & Rate",
    chartType: "bar",
    colSpan: 1,
    sortOrder: 3,
    isVisible: true,
    config: { source: "preset", metric: "overall_savings" },
  },
  {
    widgetKey: "overall_balance",
    kind: "KPI",
    title: "Cumulative Net Balance",
    chartType: "bar",
    colSpan: 1,
    sortOrder: 4,
    isVisible: true,
    config: { source: "preset", metric: "overall_balance" },
  },
  {
    widgetKey: "overall_good_days",
    kind: "KPI",
    title: "Overall Good-Day Discipline",
    chartType: "bar",
    colSpan: 1,
    sortOrder: 5,
    isVisible: true,
    config: { source: "preset", metric: "overall_good_days" },
  },
  {
    widgetKey: "overall_matrix",
    kind: "KPI",
    title: "To-Do Obligations Status",
    chartType: "bar",
    colSpan: 1,
    sortOrder: 6,
    isVisible: true,
    config: { source: "preset", metric: "overall_matrix" },
  },
  {
    widgetKey: "overall_plans",
    kind: "KPI",
    title: "Financial Goals Progress",
    chartType: "bar",
    colSpan: 1,
    sortOrder: 7,
    isVisible: true,
    config: { source: "preset", metric: "overall_plans" },
  },
  {
    widgetKey: "chart_cycle_comparison",
    kind: "CHART",
    title: "Cycle-over-Cycle Income, Consumption & Savings",
    chartType: "bar",
    colSpan: 2,
    sortOrder: 8,
    isVisible: true,
    config: { source: "preset", dataset: "cycle_comparison" },
  },
  {
    widgetKey: "chart_overall_categories",
    kind: "CHART",
    title: "Overall Category Breakdown (All Cycles)",
    chartType: "donut",
    colSpan: 2,
    sortOrder: 9,
    isVisible: true,
    config: { source: "preset", dataset: "overall_categories" },
  },
  {
    widgetKey: "chart_monthly_trend",
    kind: "CHART",
    title: "Monthly Cashflow Trend (Overall)",
    chartType: "area",
    colSpan: 2,
    sortOrder: 10,
    isVisible: true,
    config: { source: "preset", dataset: "monthly_trend" },
  },
  {
    widgetKey: "chart_income_vs_outflow",
    kind: "CHART",
    title: "Income vs Consumption & Savings Mix",
    chartType: "stacked_bar",
    colSpan: 2,
    sortOrder: 11,
    isVisible: true,
    page: "overview",
    isPredefined: true,
    config: { source: "preset", dataset: "income_vs_outflow" },
  },
];

export const PREBUILT_LEDGER_WIDGETS = [
  {
    widgetKey: "ledger_daily_allowance",
    kind: "KPI",
    title: "Daily Spend Allowance",
    chartType: "bar",
    colSpan: 1,
    sortOrder: 0,
    isVisible: false,
    page: "ledger",
    isPredefined: true,
    config: {
      source: "preset",
      metric: "ledger_daily_allowance",
      note: "Safe remaining budget divided by remaining days in this cycle.",
    },
  },
  {
    widgetKey: "ledger_daily_spent",
    kind: "KPI",
    title: "Already Spent Per Day",
    chartType: "bar",
    colSpan: 1,
    sortOrder: 1,
    isVisible: false,
    page: "ledger",
    isPredefined: true,
    config: {
      source: "preset",
      metric: "ledger_daily_spent",
      note: "Your actual daily burn rate across elapsed cycle days.",
    },
  },
  {
    widgetKey: "ledger_daily_remain",
    kind: "KPI",
    title: "Daily Budget Margin (Remain)",
    chartType: "bar",
    colSpan: 1,
    sortOrder: 2,
    isVisible: false,
    page: "ledger",
    isPredefined: true,
    config: {
      source: "preset",
      metric: "ledger_daily_remain",
      note: "Difference between safe daily allowance and actual spent per day.",
    },
  },
  {
    widgetKey: "ledger_projected_closing",
    kind: "KPI",
    title: "Projected Cycle Closing",
    chartType: "bar",
    colSpan: 1,
    sortOrder: 3,
    isVisible: false,
    page: "ledger",
    isPredefined: true,
    config: {
      source: "preset",
      metric: "ledger_projected_closing",
      note: "Estimated closing balance factoring current burn rate & unpaid matrix bills.",
    },
  },
  {
    widgetKey: "ledger_503020_health",
    kind: "KPI",
    title: "Cycle 50/30/20 Rule Status",
    chartType: "bar",
    colSpan: 2,
    sortOrder: 4,
    isVisible: false,
    page: "ledger",
    isPredefined: true,
    config: {
      source: "preset",
      metric: "ledger_503020_health",
      note: "How Needs (50%), Wants (30%), and Savings & Debt (20%) perform in this cycle.",
    },
  },
  {
    widgetKey: "ledger_daily_burn_chart",
    kind: "CHART",
    title: "Daily Spend vs Ideal Pace (Cycle)",
    chartType: "area",
    colSpan: 2,
    sortOrder: 5,
    isVisible: false,
    page: "ledger",
    isPredefined: true,
    config: {
      source: "preset",
      dataset: "daily_velocity",
      note: "Cumulative cycle spend compared against ideal linear pace.",
    },
  },
];

export const PREBUILT_ANALYTICS_WIDGETS = [
  {
    widgetKey: "analytics_503020_needs",
    kind: "KPI",
    title: "50% Needs Status",
    chartType: "bar",
    colSpan: 1,
    sortOrder: 0,
    isVisible: false,
    page: "analytics",
    isPredefined: true,
    config: {
      source: "preset",
      metric: "analytics_503020_needs",
      note: "Housing/rent, utilities, groceries, healthcare, basic transport & min debt.",
    },
  },
  {
    widgetKey: "analytics_503020_wants",
    kind: "KPI",
    title: "30% Wants Status",
    chartType: "bar",
    colSpan: 1,
    sortOrder: 1,
    isVisible: false,
    page: "analytics",
    isPredefined: true,
    config: {
      source: "preset",
      metric: "analytics_503020_wants",
      note: "Dining out, entertainment, subscriptions, hobbies, shopping & vacations.",
    },
  },
  {
    widgetKey: "analytics_503020_savings",
    kind: "KPI",
    title: "20% Savings & Debt Status",
    chartType: "bar",
    colSpan: 1,
    sortOrder: 2,
    isVisible: false,
    page: "analytics",
    isPredefined: true,
    config: {
      source: "preset",
      metric: "analytics_503020_savings",
      note: "Emergency funds, investments, retirement savings & extra loan repayments.",
    },
  },
  {
    widgetKey: "analytics_503020_score",
    kind: "KPI",
    title: "50/30/20 Rule Achievement",
    chartType: "bar",
    colSpan: 1,
    sortOrder: 3,
    isVisible: false,
    page: "analytics",
    isPredefined: true,
    config: {
      source: "preset",
      metric: "analytics_503020_score",
      note: "Overall rule adherence across Needs, Wants, and Savings & Debt.",
    },
  },
  {
    widgetKey: "analytics_weekend_ratio",
    kind: "KPI",
    title: "Weekend vs Weekday Spend",
    chartType: "bar",
    colSpan: 1,
    sortOrder: 4,
    isVisible: false,
    page: "analytics",
    isPredefined: true,
    config: {
      source: "preset",
      metric: "analytics_weekend_ratio",
      note: "Share of expenses occurring on Saturdays & Sundays.",
    },
  },
  {
    widgetKey: "analytics_fixed_coverage",
    kind: "KPI",
    title: "Fixed Obligations Load",
    chartType: "bar",
    colSpan: 1,
    sortOrder: 5,
    isVisible: false,
    page: "analytics",
    isPredefined: true,
    config: {
      source: "preset",
      metric: "analytics_fixed_coverage",
      note: "Percentage of cycle income committed to monthly To-Do obligations.",
    },
  },
  {
    widgetKey: "analytics_503020_chart",
    kind: "CHART",
    title: "50/30/20 Standard vs Actual Mix",
    chartType: "bar",
    colSpan: 2,
    sortOrder: 6,
    isVisible: false,
    page: "analytics",
    isPredefined: true,
    config: {
      source: "preset",
      dataset: "budget_503020",
      note: "Visual comparison of Needs, Wants, and Savings & Debt against 50/30/20.",
    },
  },
];

/**
 * Default recurring obligations shown on the To-Do Matrix.
 * Referenced by (kind, name) so they don't depend on hard-coded type IDs.
 */
const DEFAULT_MATRIX_ITEMS = [
  {
    typeKind: "SAVINGS",
    typeName: "Savings",
    name: "Savings",
    plannedValue: 20000,
    sortOrder: 1,
  },
  {
    typeKind: "SAVINGS",
    typeName: "Savings",
    name: "Other - Saving",
    plannedValue: 2000,
    sortOrder: 2,
  },
  {
    typeKind: "EXPENSE",
    typeName: "Housing and Utilities",
    name: "Home Bills",
    plannedValue: 15000,
    sortOrder: 3,
  },
  {
    typeKind: "EXPENSE",
    typeName: "Housing and Utilities",
    name: "Home",
    plannedValue: 20000,
    sortOrder: 4,
  },
  {
    typeKind: "EXPENSE",
    typeName: "Transport",
    name: "Fuel",
    plannedValue: 10000,
    sortOrder: 5,
  },
  {
    typeKind: "EXPENSE",
    typeName: "Food and Groceries",
    name: "Groceries",
    plannedValue: 25000,
    sortOrder: 6,
  },
];

/**
 * Seeds the *structural* defaults a new user needs:
 *  - category types
 *  - dashboard widget layout
 *  - user preferences
 *  - example recurring obligations (To-Do matrix items)
 *
 * Does NOT insert sample cycles, entries, plans, or checkoffs.
 */
const seededWorkspaceUserIds = new Set<number>();
const seededScopedWidgetUserIds = new Set<number>();

export function invalidateUserSeedCache(userId: number) {
  seededWorkspaceUserIds.delete(userId);
  seededScopedWidgetUserIds.delete(userId);
}

export async function ensureUserWorkspaceSeeded(userId: number) {
  if (seededWorkspaceUserIds.has(userId)) {
    return;
  }

  // 1. Preferences
  const existingPrefs = await db
    .select({ id: userPreferences.id })
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId));

  if (existingPrefs.length === 0) {
    await db.insert(userPreferences).values({
      userId,
      theme: "dark",
      accentColor: "#10b981",
      currencyCode: "LKR",
      currencySymbol: "Rs",
      currencyPlacement: "prefix",
      decimalPlaces: 2,
      dateFormat: "yyyy-MMM-dd",
      matrixDateFormat: "MMM -yyyy",
      country: "Sri Lanka",
      timezone: "Asia/Colombo",
      includeSavingsInPace: true,
      hasCompletedTour: false,
      activeMonths: [],
    });
  }

  // 2. Category types
  let existingTypes = await db
    .select()
    .from(customTypes)
    .where(eq(customTypes.userId, userId));

  if (existingTypes.length === 0) {
    existingTypes = await db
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
          budgetBucket: t.budgetBucket,
        })),
      )
      .returning();
  }

  // Build a quick lookup: "KIND:name" -> typeId
  const typeIdByKey = new Map<string, number>();
  for (const t of existingTypes) {
    typeIdByKey.set(`${t.kind}:${t.name}`, t.id);
  }
  const resolveTypeId = (kind: string, name: string): number | undefined => {
    return typeIdByKey.get(`${kind}:${name}`);
  };

  // 3. Dashboard widgets (overview + unadded prebuilt ledger/analytics catalogs)
  const existingOverviewWidgets = await db
    .select({ id: dashboardWidgets.id })
    .from(dashboardWidgets)
    .where(and(eq(dashboardWidgets.userId, userId), eq(dashboardWidgets.page, "overview")));

  if (existingOverviewWidgets.length === 0) {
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
        page: "overview",
        isPredefined: true,
        config: w.config,
      })),
    );
  }

  await ensureScopedPredefinedWidgets(userId);

  // 4. Example To-Do matrix items (recurring obligations)
  const existingMatrix = await db
    .select({ id: fixedMatrixItems.id })
    .from(fixedMatrixItems)
    .where(eq(fixedMatrixItems.userId, userId));

  if (existingMatrix.length === 0) {
    const rows = DEFAULT_MATRIX_ITEMS.map((item) => {
      const typeId = resolveTypeId(item.typeKind, item.typeName);
      if (!typeId) return null;
      return {
        userId,
        typeId,
        name: item.name,
        plannedValue: item.plannedValue,
        sortOrder: item.sortOrder,
        isActive: true,
      };
    }).filter((r): r is NonNullable<typeof r> => r !== null);

    if (rows.length > 0) {
      await db.insert(fixedMatrixItems).values(rows);
    }
  }

  seededWorkspaceUserIds.add(userId);

  // Intentionally NOT seeding:
  //   billingCycles, cycleEntries, fixedCheckoffs, financialPlans
  // A fresh user starts with an empty ledger and no checkoff history.
}

/**
 * Seeds predefined Ledger and Analytics card catalogs for existing or new users.
 * Initial pre-built cards start with `isVisible: false` so users explicitly choose
 * which cards to add to their Ledger or Analytics views.
 */
export async function ensureScopedPredefinedWidgets(userId: number): Promise<boolean> {
  if (seededScopedWidgetUserIds.has(userId)) {
    return false;
  }

  const existing = await db
    .select({
      widgetKey: dashboardWidgets.widgetKey,
      page: dashboardWidgets.page,
    })
    .from(dashboardWidgets)
    .where(eq(dashboardWidgets.userId, userId));

  const existingKeys = new Set(existing.map((w) => `${w.page}:${w.widgetKey}`));
  const toInsert = [...PREBUILT_LEDGER_WIDGETS, ...PREBUILT_ANALYTICS_WIDGETS]
    .filter((w) => !existingKeys.has(`${w.page}:${w.widgetKey}`))
    .map((w) => ({
      userId,
      widgetKey: w.widgetKey,
      kind: w.kind,
      title: w.title,
      chartType: w.chartType,
      colSpan: w.colSpan,
      sortOrder: w.sortOrder,
      isVisible: w.isVisible,
      page: w.page,
      isPredefined: true,
      config: w.config,
    }));

  if (toInsert.length > 0) {
    await db.insert(dashboardWidgets).values(toInsert);
  }

  seededScopedWidgetUserIds.add(userId);
  return toInsert.length > 0;
}

/**
 * Ensures every user (new or pre-existing) has the two fixed Debt system categories:
 *  - "Debt" (INCOME): records borrowed funds into a cycle as Income.
 *  - "Debt Repayment" (EXPENSE): schedules and records debt repayments as Expense.
 */
export async function ensureDebtTypesForUser(userId: number) {
  const existing = await db
    .select()
    .from(customTypes)
    .where(eq(customTypes.userId, userId));

  let debtIncomeType = existing.find(
    (t) => t.kind === "INCOME" && t.name.trim().toLowerCase() === "debt",
  );
  let debtRepaymentType =
    existing.find(
      (t) =>
        t.kind !== "INCOME" &&
        t.name.trim().toLowerCase() === "debt repayment",
    ) ||
    existing.find(
      (t) => t.kind !== "INCOME" && t.name.trim().toLowerCase() === "debt",
    );

  let maxSort = existing.reduce((max, t) => Math.max(max, t.sortOrder), 0);

  if (!debtIncomeType) {
    maxSort += 1;
    const [inserted] = await db
      .insert(customTypes)
      .values({
        userId,
        kind: "INCOME",
        name: "Debt",
        color: "#f59e0b",
        icon: "Coins",
        sortOrder: maxSort,
        isActive: true,
        budgetBucket: null,
      })
      .returning();
    debtIncomeType = inserted;
  }

  if (!debtRepaymentType) {
    maxSort += 1;
    const [inserted] = await db
      .insert(customTypes)
      .values({
        userId,
        kind: "EXPENSE",
        name: "Debt Repayment",
        color: "#f43f5e",
        icon: "CreditCard",
        sortOrder: maxSort,
        isActive: true,
        budgetBucket: "SAVINGS_DEBT",
      })
      .returning();
    debtRepaymentType = inserted;
  }

  return { debtIncomeType, debtRepaymentType };
}

/** Optional: kept for explicit `npm run db:seed` demo runs. Not called on login. */
export async function seedSampleDataset(userId: number) {
  await ensureUserWorkspaceSeeded(userId);
  // If you ever want a demo dataset (cycles, entries, etc.), add it here.
}
