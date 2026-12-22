export type TypeNature = 'INCOME' | 'EXPENSE' | 'SAVINGS';
export type BudgetBucket = 'NEEDS' | 'WANTS' | 'SAVINGS_DEBT';
export type WidgetPage = 'overview' | 'ledger' | 'analytics';
export type BudgetRuleStatus = 'ACHIEVED' | 'GOOD' | 'OVER' | 'BAD' | 'NO_DATA';
export type CycleStatus = 'RUNNING' | 'CLOSED';
export type ChartVariant = 'bar' | 'stacked_bar' | 'line' | 'area' | 'donut';
export type ThemeMode = 'dark' | 'light' | 'system';

export type BuilderTableName =
  | 'cycle_entries'
  | 'billing_cycles'
  | 'fixed_matrix'
  | 'financial_plans';

export type BuilderAggregation = 'SUM' | 'AVG' | 'COUNT' | 'MIN' | 'MAX' | 'PCT_OF_INCOME';

export type BuilderGroupBy = 'none' | 'type' | 'kind' | 'date' | 'cycle' | 'month';

export interface SafeCardConfig {
  source?: 'preset' | 'builder';
  metric?: string;
  dataset?: string;
  typeId?: number;
  note?: string;
  // Visual Card Builder fields (whitelisted, zero SQL)
  table?: BuilderTableName;
  field?: string;
  aggregation?: BuilderAggregation;
  filterKind?: 'ALL' | TypeNature;
  filterTypeId?: number | 'ALL';
  scope?: 'ALL_CYCLES' | 'ACTIVE_CYCLE';
  groupBy?: BuilderGroupBy;
  valueFormat?: 'currency' | 'number' | 'percent';
  valueColor?: string;
}

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  name: string;
  avatarUrl: string;
  isAdmin: boolean;
  isDev: boolean;
  rolesConfiguredInEnv: boolean;
  canClaimInitialRoles: boolean;
}

export interface AdminUserReportRow {
  id: number;
  name: string;
  email: string;
  avatarUrl: string;
  isAdmin: boolean;
  isDev: boolean;
  isTestAccount: boolean;
  cyclesCount: number;
  entriesCount: number;
  totalIncome: number;
  totalOutflow: number;
  matrixItemsCount: number;
  plansCount: number;
  createdAt: string;
  lastActivityDate: string | null;
}

export interface AdminSiteReportPayload {
  summary: {
    totalUsers: number;
    activeUsers: number;
    totalCycles: number;
    totalEntries: number;
    totalTrackedVolume: number;
    totalMatrixItems: number;
    totalPlans: number;
  };
  users: AdminUserReportRow[];
}

export interface AdminUserDetailsPayload {
  user: {
    id: number;
    name: string;
    email: string;
    avatarUrl: string;
    isAdmin: boolean;
    isDev: boolean;
    isTestAccount: boolean;
    createdAt: string;
    lastActivityDate: string | null;
  };
  preferences: UserPreferences;
  summary: {
    totalIncome: number;
    totalOutflow: number;
    totalConsumption: number;
    totalSavings: number;
    netRemaining: number;
    cyclesCount: number;
    entriesCount: number;
    matrixItemsCount: number;
    plansCount: number;
  };
  types: CustomTypeItem[];
  cycles: Array<
    BillingCycleItem & {
      income: number;
      outflow: number;
      consumption: number;
      savings: number;
      remaining: number;
      entriesCount: number;
    }
  >;
  entries: Array<
    CycleEntryItem & {
      typeName: string;
      typeColor: string;
      cycleTitle: string;
    }
  >;
  matrix: MatrixPayload;
  plans: FinancialPlanItem[];
}

export interface DevTestAccountSummary {
  id: number;
  name: string;
  email: string;
  cyclesCount: number;
  entriesCount: number;
  matrixItemsCount: number;
  plansCount: number;
  totalIncome: number;
  totalOutflow: number;
  createdAt: string;
}

export interface DevDiagnosticsPayload {
  dbLatencyMs: number;
  nodeEnv: string;
  envRolesActive: {
    adminEnvSet: boolean;
    devEnvSet: boolean;
  };
  targetUserId: number;
  targetUserEmail: string;
  targetUserName: string;
  counts: {
    cycles: number;
    entries: number;
    customTypes: number;
    matrixItems: number;
    widgets: number;
    plans: number;
  };
}

export interface UserPreferences {
  id: number;
  userId: number;
  theme: ThemeMode;
  accentColor: string;
  currencyCode: string;
  currencySymbol: string;
  currencyPlacement: 'prefix' | 'suffix';
  decimalPlaces: number;
  dateFormat: 'yyyy-MMM-dd' | 'dd/MM/yyyy' | 'yyyy-MM-dd' | 'MMM d, yyyy';
  matrixDateFormat: 'MMM -yyyy' | 'MM/yyyy';
  country: string;
  timezone: string;
  includeSavingsInPace: boolean;
  hasCompletedTour: boolean;
  activeMonths: string[];
}

export interface CustomTypeItem {
  id: number;
  userId: number;
  kind: TypeNature;
  name: string;
  color: string;
  icon: string;
  sortOrder: number;
  isActive: boolean;
  budgetBucket: BudgetBucket | null;
}

export interface BillingCycleItem {
  id: number;
  userId: number;
  title: string;
  startDate: string;
  endDate: string | null;
  expectedEnd: string;
  status: CycleStatus;
}

export interface CycleEntryItem {
  id: number;
  userId: number;
  cycleId: number;
  typeId: number;
  entryKind: TypeNature;
  date: string;
  name: string;
  value: number;
  note: string;
  sortOrder?: number;
}

export interface MatrixCheckoffCell {
  id?: number;
  itemId: number;
  monthKey: string;
  isPaid: boolean;
  isSkipped?: boolean;
  actualAmount: number | null;
}

export interface MatrixRowItem {
  id: number;
  userId: number;
  typeId: number;
  name: string;
  plannedValue: number;
  isActive: boolean;
  sortOrder: number;
  checkoffs: Record<string, MatrixCheckoffCell>;
  rowTotalPaid: number;
}

export interface MatrixPayload {
  activeMonths: string[];
  items: MatrixRowItem[];
  monthlyTotals: Record<string, number>;
  plannedMonthlyTotal: number;
  grandTotalPaid: number;
}

export type TodoScheduleType = 'ONCE' | 'REPEAT';
export type TodoFrequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM';

export interface TodoScheduleItem {
  id: number;
  userId: number;
  typeId: number;
  name: string;
  description: string;
  plannedAmount: number;
  isFrozen: boolean;
  startDate: string;
  scheduleType: TodoScheduleType;
  frequency: TodoFrequency | null;
  customIntervalDays: number | null;
  repeatEndDate: string | null;
  excludedDates: string[];
  isActive: boolean;
}

export interface UpdateTodoSchedulePayload {
  name: string;
  description: string;
  typeId: number;
  isFrozen: boolean;
  startDate: string;
  frequency: TodoFrequency;
  customIntervalDays: number | null;
  repeatEndDate: string | null;
}

export interface TodoItemRecord {
  id: number;
  userId: number;
  scheduleId: number | null;
  cycleId: number | null;
  typeId: number;
  name: string;
  description: string;
  plannedDate: string;
  plannedAmount: number;
  actualDate: string | null;
  actualAmount: number | null;
  isPaid: boolean;
  isFrozen: boolean;
  ledgerEntryId: number | null;
  sourceEntryId?: number | null;
  sortOrder?: number;
  scheduleType?: TodoScheduleType;
  frequency?: TodoFrequency | null;
  customIntervalDays?: number | null;
  repeatEndDate?: string | null;
}

export interface DashboardWidgetItem {
  id: number;
  userId: number;
  widgetKey: string;
  kind: 'KPI' | 'CHART' | 'INSIGHTS';
  title: string;
  chartType: ChartVariant;
  colSpan: number;
  sortOrder: number;
  isVisible: boolean;
  page: WidgetPage;
  isPredefined: boolean;
  config: SafeCardConfig & Record<string, unknown>;
}

export interface FinancialPlanItem {
  id: number;
  userId: number;
  title: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: string;
  color: string;
  note: string;
}

export interface CategoryPivotRow {
  typeId: number;
  name: string;
  kind: TypeNature;
  color: string;
  amount: number;
  shareOfOutflowPct: number;
  shareOfIncomePct: number;
  entryCount: number;
  prevCycleAmount: number | null;
  deltaAmount: number | null;
  deltaPct: number | null;
}

export interface DateExpenseRow {
  date: string;
  label: string;
  amount: number;
  consumptionAmount: number;
  entryCount: number;
}

export interface DailyVelocityPoint {
  date: string;
  label: string;
  dailyOutflow: number;
  dailyConsumption: number;
  dailyIncome: number;
  cumulativeOutflow: number;
  cumulativeConsumption: number;
  idealPace: number;
}

export interface CycleComparisonPoint {
  cycleId: number;
  title: string;
  shortLabel: string;
  startDate: string;
  status: CycleStatus;
  income: number;
  outflow: number;
  consumption: number;
  savings: number;
  savingsRatePct: number;
  goodDaysPct: number;
  remaining: number;
}

export interface SmartInsight {
  id: string;
  severity: 'info' | 'warning' | 'positive' | 'alert';
  category: 'pace' | 'matrix' | 'category' | 'discipline' | 'forecast';
  title: string;
  message: string;
  metricLabel?: string;
}

export interface BudgetBucketSummary {
  bucket: BudgetBucket;
  label: string;
  covers: string;
  targetPct: number;
  targetAmount: number;
  actualAmount: number;
  actualPct: number;
  variancePct: number;
  varianceAmount: number;
  achievementPct: number;
  status: BudgetRuleStatus;
  statusLabel: string;
  entryCount: number;
  categories: Array<{ typeId: number; name: string; color: string; amount: number }>;
}

export interface Budget503020Payload {
  totalIncome: number;
  totalAllocated: number;
  unallocatedAmount: number;
  unallocatedPct: number;
  achievedCount: number;
  overallStatus: BudgetRuleStatus;
  overallLabel: string;
  buckets: BudgetBucketSummary[];
}

export interface UserBehaviorInsights {
  avgTransactionAmount: number;
  medianTransactionAmount: number;
  largestExpense: { name: string; amount: number; date: string; typeName: string } | null;
  weekdaySpend: number;
  weekendSpend: number;
  weekdayCount: number;
  weekendCount: number;
  weekendSharePct: number;
  fixedCoveragePct: number;
  discretionaryRemaining: number;
  topExpenseCategory: { name: string; amount: number; sharePct: number; color: string } | null;
  categoryDrift: Array<{
    typeId: number;
    name: string;
    color: string;
    bucket: BudgetBucket;
    currentAmount: number;
    prevAmount: number | null;
    allTimeAvgPerCycle: number;
    deltaVsPrevPct: number | null;
    deltaVsAvgPct: number | null;
    trend: 'UP' | 'DOWN' | 'FLAT';
  }>;
}

export interface DailyBudgetPace {
  todayIso: string;
  safeIncomeRatio: number;
  warningIncomeRatio: number;
  safeBudgetCap: number;
  frozenBudgetTotal: number;
  frozenPaidTotal: number;
  frozenUnpaidTotal: number;
  discretionarySafeCap: number;
  cycleActiveSpend: number;
  cycleRemainingSafePool: number;
  cycleIncomeUsedPct: number;
  safeBudgetUsedPct: number;
  incomeWarningLevel: 'NONE' | 'NEAR_LIMIT' | 'EXCEEDED';
  baselineDailyLimit: number;
  todayLimit: number;
  todaySpend: number;
  todayRemaining: number;
  todayOverAmount: number;
  todayUsagePct: number;
  carryDeltaFromBaseline: number;
  projectedFutureDailyLimit: number;
  futureDeltaFromToday: number;
  remainingDaysIncludingToday: number;
  remainingDaysAfterToday: number;
  isCycleClosed: boolean;
}

export interface CycleAnalyticsPayload {
  cycle: BillingCycleItem;
  summary: {
    totalIncome: number;
    totalOutflow: number;
    totalSavings: number;
    consumptionSpend: number;
    remainingBalance: number;
    savingsRatePct: number;
    totalDays: number;
    expectedCycleDays: number;
    remainingDaysInCycle: number;
    expenseDays: number;
    goodDays: number;
    goodDayDates: string[];
    goodDaysPct: number;
    spentDaysPct: number;
    salaryUsagePct: number;
    consumptionUsagePct: number;
    budgetStatus: 'ON_TRACK' | 'OVER_BUDGET' | 'UNDER_BUDGET';
    variancePct: number;
    varianceAmount: number;
    avgDailyConsumption: number;
    avgDailyOutflow: number;
    idealDailySpend: number;
    safeDailyAllowance: number;
    dailyAllowanceRemaining: number;
    unpaidMatrixTotal: number;
    projectedClosingBalance: number;
  };
  dailyBudgetPace: DailyBudgetPace;
  budget503020: Budget503020Payload;
  behavior: UserBehaviorInsights;
  categoryPivot: CategoryPivotRow[];
  typeWiseBreakdown: CategoryPivotRow[];
  dateWiseExpenses: DateExpenseRow[];
  dailyVelocity: DailyVelocityPoint[];
  cycleComparisons: CycleComparisonPoint[];
  yoyComparisons: Array<{
    monthLabel: string;
    currentYearAmount: number;
    previousYearAmount: number;
    deltaPct: number;
  }>;
  insights: SmartInsight[];
}

export interface OverallAnalyticsPayload {
  totalIncome: number;
  totalOutflow: number;
  totalSavings: number;
  totalConsumption: number;
  netRemaining: number;
  overallSavingsRatePct: number;
  avgCycleIncome: number;
  avgCycleOutflow: number;
  avgCycleConsumption: number;
  totalCycles: number;
  runningCycles: number;
  closedCycles: number;
  totalEntries: number;
  overallTotalDays: number;
  overallExpenseDays: number;
  overallGoodDays: number;
  overallGoodDaysPct: number;
  matrixPlannedMonthly: number;
  matrixGrandTotalPaid: number;
  matrixUnpaidCurrentMonth: number;
  plansTotalTarget: number;
  plansTotalSaved: number;
  plansCompletionPct: number;
  budget503020: Budget503020Payload;
  behavior: UserBehaviorInsights;
  overallCategoryPivot: CategoryPivotRow[];
  monthlyTrend: Array<{
    month: string;
    income: number;
    outflow: number;
    consumption: number;
    savings: number;
  }>;
}

export interface ImportBatchItem {
  id: number;
  target: 'entries' | 'matrix';
  fileName: string;
  cycleId: number | null;
  summary: string;
  importedCount: number;
  isUndone: boolean;
  createdAt: string;
  undoneAt: string | null;
}

export const IMPORT_UNDO_WINDOW_DAYS = 7;
export const IMPORT_UNDO_WINDOW_MS = IMPORT_UNDO_WINDOW_DAYS * 24 * 60 * 60 * 1000;

export function isImportUndoAvailable(
  createdAt: string | Date,
  nowMs: number = Date.now(),
): boolean {
  const createdMs =
    createdAt instanceof Date ? createdAt.getTime() : Date.parse(createdAt);
  if (!Number.isFinite(createdMs)) return false;
  return nowMs - createdMs <= IMPORT_UNDO_WINDOW_MS;
}

export interface WorkspaceBootstrap {
  user: UserProfile;
  activeTestAccount: {
    id: number;
    name: string;
    email: string;
  } | null;
  preferences: UserPreferences;
  types: CustomTypeItem[];
  cycles: BillingCycleItem[];
  entries: CycleEntryItem[];
  matrix: MatrixPayload;
  todos: TodoItemRecord[];
  todoSchedules: TodoScheduleItem[];
  widgets: DashboardWidgetItem[];
  plans: FinancialPlanItem[];
  analytics: CycleAnalyticsPayload | null;
  runningAnalytics: CycleAnalyticsPayload | null;
  overall: OverallAnalyticsPayload;
  importBatches: ImportBatchItem[];
}

export type FeedbackCategory = 'BUG' | 'FEATURE' | 'IMPROVEMENT' | 'GENERAL';
export type FeedbackStatus = 'NEW' | 'REVIEWED' | 'PLANNED' | 'RESOLVED';

export interface UserFeedbackItem {
  id: number;
  userId: number;
  category: FeedbackCategory;
  rating: number;
  subject: string;
  message: string;
  status: FeedbackStatus;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminFeedbackRow extends UserFeedbackItem {
  userName: string;
  userEmail: string;
  userAvatarUrl: string;
}

