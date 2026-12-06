import { eq } from "drizzle-orm";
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
  },
  {
    kind: "INCOME",
    name: "Class",
    color: "#06b6d4",
    icon: "GraduationCap",
    sortOrder: 2,
  },
  {
    kind: "INCOME",
    name: "Others",
    color: "#8b5cf6",
    icon: "PlusCircle",
    sortOrder: 3,
  },
  {
    kind: "SAVINGS",
    name: "Savings",
    color: "#3b82f6",
    icon: "PiggyBank",
    sortOrder: 4,
  },
  {
    kind: "EXPENSE",
    name: "Food and Groceries",
    color: "#f59e0b",
    icon: "ShoppingBasket",
    sortOrder: 5,
  },
  {
    kind: "EXPENSE",
    name: "Housing and Utilities",
    color: "#ec4899",
    icon: "Home",
    sortOrder: 6,
  },
  {
    kind: "EXPENSE",
    name: "Transport",
    color: "#6366f1",
    icon: "Car",
    sortOrder: 7,
  },
  {
    kind: "EXPENSE",
    name: "Healthcare",
    color: "#ef4444",
    icon: "HeartPulse",
    sortOrder: 8,
  },
  {
    kind: "EXPENSE",
    name: "Personal Care",
    color: "#a855f7",
    icon: "Sparkles",
    sortOrder: 9,
  },
  {
    kind: "EXPENSE",
    name: "Leisure",
    color: "#14b8a6",
    icon: "Coffee",
    sortOrder: 10,
  },
  {
    kind: "EXPENSE",
    name: "Donations",
    color: "#84cc16",
    icon: "HandHeart",
    sortOrder: 11,
  },
  {
    kind: "EXPENSE",
    name: "Others",
    color: "#64748b",
    icon: "Tag",
    sortOrder: 12,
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
    config: { source: "preset", dataset: "income_vs_outflow" },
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
export async function ensureUserWorkspaceSeeded(userId: number) {
  // 1. Preferences
  const existingPrefs = await db
    .select()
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
      includeSavingsInPace: true,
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

  // 3. Dashboard widgets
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
      })),
    );
  }

  // 4. Example To-Do matrix items (recurring obligations)
  const existingMatrix = await db
    .select()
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

  // Intentionally NOT seeding:
  //   billingCycles, cycleEntries, fixedCheckoffs, financialPlans
  // A fresh user starts with an empty ledger and no checkoff history.
}

/** Optional: kept for explicit `npm run db:seed` demo runs. Not called on login. */
export async function seedSampleDataset(userId: number) {
  await ensureUserWorkspaceSeeded(userId);
  // If you ever want a demo dataset (cycles, entries, etc.), add it here.
}
