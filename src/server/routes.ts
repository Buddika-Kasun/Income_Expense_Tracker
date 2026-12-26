import { and, asc, desc, eq, gte, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { Router } from 'express';
import { db } from '../db/index.ts';
import {
  billingCycles,
  customTypes,
  cycleEntries,
  dashboardWidgets,
  financialPlans,
  fixedCheckoffs,
  fixedMatrixItems,
  importBatches,
  todoItems,
  todoSchedules,
  userFeedbacks,
  userPreferences,
  users,
} from '../db/schema.ts';
import {
  DEFAULT_WIDGETS,
  PREBUILT_ANALYTICS_WIDGETS,
  PREBUILT_LEDGER_WIDGETS,
  ensureDebtTypesForUser,
  ensureScopedPredefinedWidgets,
  ensureUserWorkspaceSeeded,
  invalidateUserSeedCache,
  seedSampleDataset,
} from '../db/seed.ts';
import {
  findDebtIncomeType,
  findDebtRepaymentType,
  isAnyDebtType,
  isDebtIncomeType,
  isDebtRepaymentType,
} from '../shared/debt.ts';
import {
  AdminFeedbackRow,
  AdminUserDetailsPayload,
  AdminUserReportRow,
  BillingCycleItem,
  CustomTypeItem,
  CycleEntryItem,
  DevTestAccountSummary,
  FeedbackCategory,
  FeedbackStatus,
  FinancialPlanItem,
  IMPORT_UNDO_WINDOW_DAYS,
  MatrixPayload,
  MatrixRowItem,
  TodoFrequency,
  TodoItemRecord,
  TodoScheduleItem,
  TodoScheduleType,
  UserFeedbackItem,
  UserPreferences,
  isImportUndoAvailable,
} from '../shared/types.ts';
import {
  addOneMonthSameDay,
  computeCycleAnalytics,
  computeOverallAnalytics,
  getTodayIsoInTimezone,
} from './analytics.ts';
import {
  AuthRequest,
  getEnvRoleAllowlists,
  markInitialRolesClaimed,
  requireAdmin,
  requireAuth,
  requireDev,
} from './auth.ts';

export const apiRouter = Router();

apiRouter.use(requireAuth);

function getWorkspaceUserId(req: AuthRequest): number {
  return req.effectiveUserId ?? req.dbUser!.id;
}

function parsePositiveInt(val: unknown): number | null {
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

const DISALLOWED_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function sanitizeActiveMonthsList(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim().slice(0, 32);
    if (!trimmed || DISALLOWED_OBJECT_KEYS.has(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    cleaned.push(trimmed);
    if (cleaned.length >= 120) break;
  }
  return cleaned;
}

type DbReader = Pick<typeof db, 'select'>;

async function getNextCycleEntrySortOrder(
  reader: DbReader,
  userId: number,
  cycleId: number,
): Promise<number> {
  const [row] = await reader
    .select({ maxSort: sql<number>`COALESCE(MAX(${cycleEntries.sortOrder}), 0)` })
    .from(cycleEntries)
    .where(and(eq(cycleEntries.userId, userId), eq(cycleEntries.cycleId, cycleId)));
  return Number(row?.maxSort || 0) + 1;
}

async function getNextTodoSortOrder(reader: DbReader, userId: number): Promise<number> {
  const [row] = await reader
    .select({ maxSort: sql<number>`COALESCE(MAX(${todoItems.sortOrder}), 0)` })
    .from(todoItems)
    .where(eq(todoItems.userId, userId));
  return Number(row?.maxSort || 0) + 1;
}

async function getNextMatrixSortOrder(reader: DbReader, userId: number): Promise<number> {
  const [row] = await reader
    .select({ maxSort: sql<number>`COALESCE(MAX(${fixedMatrixItems.sortOrder}), 0)` })
    .from(fixedMatrixItems)
    .where(eq(fixedMatrixItems.userId, userId));
  return Number(row?.maxSort || 0) + 1;
}

function sanitizeOrderedIds(raw: unknown, maxLen = 5000): number[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const cleaned: number[] = [];
  for (const v of raw) {
    const id = parsePositiveInt(v);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    cleaned.push(id);
    if (cleaned.length >= maxLen) break;
  }
  return cleaned;
}

function computeSlotPreservingOrder(
  allOrderedIds: number[],
  requestedIds: number[],
): number[] {
  const allSet = new Set(allOrderedIds);
  const validRequested = requestedIds.filter((id) => allSet.has(id));
  if (validRequested.length === 0) return allOrderedIds;
  const reqSet = new Set(validRequested);
  const result = [...allOrderedIds];
  let cursor = 0;
  for (let i = 0; i < result.length; i++) {
    if (reqSet.has(result[i])) {
      result[i] = validRequested[cursor++];
    }
  }
  return result;
}

async function ensureRowOrdersForUser(userId: number): Promise<void> {
  const [missingEntries, missingTodos, matrixRows] = await Promise.all([
    db
      .select({ id: cycleEntries.id })
      .from(cycleEntries)
      .where(and(eq(cycleEntries.userId, userId), sql`${cycleEntries.sortOrder} <= 0`))
      .limit(1),
    db
      .select({ id: todoItems.id })
      .from(todoItems)
      .where(and(eq(todoItems.userId, userId), sql`${todoItems.sortOrder} <= 0`))
      .limit(1),
    db
      .select({ id: fixedMatrixItems.id, sortOrder: fixedMatrixItems.sortOrder })
      .from(fixedMatrixItems)
      .where(eq(fixedMatrixItems.userId, userId))
      .orderBy(asc(fixedMatrixItems.sortOrder), asc(fixedMatrixItems.id)),
  ]);

  if (missingEntries.length > 0) {
    const allEntries = await db
      .select({
        id: cycleEntries.id,
        cycleId: cycleEntries.cycleId,
        sortOrder: cycleEntries.sortOrder,
      })
      .from(cycleEntries)
      .where(eq(cycleEntries.userId, userId))
      .orderBy(asc(cycleEntries.date), asc(cycleEntries.createdAt), asc(cycleEntries.id));

    const byCycle = new Map<number, typeof allEntries>();
    for (const e of allEntries) {
      const list = byCycle.get(e.cycleId) || [];
      list.push(e);
      byCycle.set(e.cycleId, list);
    }
    const updates: Array<Promise<unknown>> = [];
    for (const list of byCycle.values()) {
      const sorted = [...list].sort((a, b) => {
        const ao = a.sortOrder > 0 ? a.sortOrder : Number.MAX_SAFE_INTEGER;
        const bo = b.sortOrder > 0 ? b.sortOrder : Number.MAX_SAFE_INTEGER;
        return ao - bo;
      });
      for (let i = 0; i < sorted.length; i++) {
        const targetOrder = i + 1;
        if (sorted[i].sortOrder !== targetOrder) {
          updates.push(
            db
              .update(cycleEntries)
              .set({ sortOrder: targetOrder })
              .where(and(eq(cycleEntries.id, sorted[i].id), eq(cycleEntries.userId, userId))),
          );
        }
      }
    }
    if (updates.length > 0) await Promise.all(updates);
  }

  if (missingTodos.length > 0) {
    const allTodos = await db
      .select({ id: todoItems.id, sortOrder: todoItems.sortOrder })
      .from(todoItems)
      .where(eq(todoItems.userId, userId))
      .orderBy(asc(todoItems.plannedDate), asc(todoItems.id));

    const sorted = [...allTodos].sort((a, b) => {
      const ao = a.sortOrder > 0 ? a.sortOrder : Number.MAX_SAFE_INTEGER;
      const bo = b.sortOrder > 0 ? b.sortOrder : Number.MAX_SAFE_INTEGER;
      return ao - bo;
    });
    const updates: Array<Promise<unknown>> = [];
    for (let i = 0; i < sorted.length; i++) {
      const targetOrder = i + 1;
      if (sorted[i].sortOrder !== targetOrder) {
        updates.push(
          db
            .update(todoItems)
            .set({ sortOrder: targetOrder })
            .where(and(eq(todoItems.id, sorted[i].id), eq(todoItems.userId, userId))),
        );
      }
    }
    if (updates.length > 0) await Promise.all(updates);
  }

  if (matrixRows.some((m) => m.sortOrder <= 0)) {
    const updates: Array<Promise<unknown>> = [];
    for (let i = 0; i < matrixRows.length; i++) {
      const targetOrder = i + 1;
      if (matrixRows[i].sortOrder !== targetOrder) {
        updates.push(
          db
            .update(fixedMatrixItems)
            .set({ sortOrder: targetOrder })
            .where(and(eq(fixedMatrixItems.id, matrixRows[i].id), eq(fixedMatrixItems.userId, userId))),
        );
      }
    }
    if (updates.length > 0) await Promise.all(updates);
  }
}

async function loadMatrixForUser(userId: number, activeMonths: string[]): Promise<MatrixPayload> {
  const items = await db
    .select()
    .from(fixedMatrixItems)
    .where(eq(fixedMatrixItems.userId, userId))
    .orderBy(asc(fixedMatrixItems.sortOrder), asc(fixedMatrixItems.id));

  const checkoffs = await db
    .select()
    .from(fixedCheckoffs)
    .where(eq(fixedCheckoffs.userId, userId));

  const checkoffMap = new Map<string, (typeof checkoffs)[number]>();
  for (const c of checkoffs) {
    checkoffMap.set(`${c.itemId}:${c.monthKey}`, c);
  }

  const monthlyTotals: Record<string, number> = {};
  for (const m of activeMonths) {
    monthlyTotals[m] = 0;
  }

  let plannedMonthlyTotal = 0;
  let grandTotalPaid = 0;

  const rowItems: MatrixRowItem[] = items.map((item) => {
    if (item.isActive) {
      plannedMonthlyTotal += item.plannedValue;
    }
    const rowCheckoffs: MatrixRowItem['checkoffs'] = {};
    let rowTotalPaid = 0;

    for (const m of activeMonths) {
      const cell = checkoffMap.get(`${item.id}:${m}`);
      const isSkipped = cell ? Boolean(cell.isSkipped) : false;
      const isPaid = !isSkipped && cell ? cell.isPaid : false;
      const actualAmount = !isSkipped && cell ? cell.actualAmount : null;
      const effectivePaid = isSkipped
        ? 0
        : isPaid
          ? (actualAmount ?? item.plannedValue)
          : actualAmount && actualAmount > 0
            ? actualAmount
            : 0;

      if (effectivePaid > 0 && item.isActive) {
        monthlyTotals[m] = (monthlyTotals[m] || 0) + effectivePaid;
        rowTotalPaid += effectivePaid;
        grandTotalPaid += effectivePaid;
      }

      rowCheckoffs[m] = {
        id: cell?.id,
        itemId: item.id,
        monthKey: m,
        isPaid,
        isSkipped,
        actualAmount,
      };
    }

    return {
      id: item.id,
      userId: item.userId,
      typeId: item.typeId,
      name: item.name,
      plannedValue: item.plannedValue,
      isActive: item.isActive,
      sortOrder: item.sortOrder,
      checkoffs: rowCheckoffs,
      rowTotalPaid,
    };
  });

  return {
    activeMonths,
    items: rowItems,
    monthlyTotals,
    plannedMonthlyTotal,
    grandTotalPaid,
  };
}

async function getUserPrefs(userId: number): Promise<UserPreferences> {
  const rows = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId));

  const p = rows[0];
  if (!p) {
    return {
      id: 0,
      userId,
      theme: 'dark',
      accentColor: '#10b981',
      currencyCode: 'LKR',
      currencySymbol: 'Rs',
      currencyPlacement: 'prefix',
      decimalPlaces: 2,
      dateFormat: 'yyyy-MMM-dd',
      matrixDateFormat: 'MMM -yyyy',
      country: 'Sri Lanka',
      timezone: 'Asia/Colombo',
      includeSavingsInPace: true,
      hasCompletedTour: false,
      activeMonths: ['Oct -2026', 'Nov -2026', 'Dec -2026'],
    };
  }
  return {
    id: p.id,
    userId: p.userId,
    theme: p.theme as UserPreferences['theme'],
    accentColor: p.accentColor,
    currencyCode: p.currencyCode,
    currencySymbol: p.currencySymbol,
    currencyPlacement: p.currencyPlacement as UserPreferences['currencyPlacement'],
    decimalPlaces: p.decimalPlaces,
    dateFormat: p.dateFormat as UserPreferences['dateFormat'],
    matrixDateFormat: p.matrixDateFormat as UserPreferences['matrixDateFormat'],
    country: p.country || 'Sri Lanka',
    timezone: p.timezone || 'Asia/Colombo',
    includeSavingsInPace: p.includeSavingsInPace,
    hasCompletedTour: p.hasCompletedTour,
    activeMonths: Array.isArray(p.activeMonths) ? p.activeMonths : ['Oct -2026', 'Nov -2026', 'Dec -2026'],
  };
}

function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function isValidIsoDate(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function addMonthsClampedIso(startIso: string, monthsToAdd: number): string {
  const [y, m, d] = startIso.split('-').map(Number);
  const totalMonths = (m || 1) - 1 + monthsToAdd;
  const targetYear = y + Math.floor(totalMonths / 12);
  const targetMonth = ((totalMonths % 12) + 12) % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d || 1, daysInTargetMonth);
  return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

function resolveCycleWindowEnd(c: typeof billingCycles.$inferSelect): string {
  if (c.status === 'CLOSED' && c.endDate) return c.endDate;
  if (c.expectedEnd && c.expectedEnd >= c.startDate) return c.expectedEnd;
  return addOneMonthSameDay(c.startDate);
}

function findCoveringCycle(
  cycles: Array<typeof billingCycles.$inferSelect>,
  dateIso: string
): typeof billingCycles.$inferSelect | null {
  const matching = cycles.filter((c) => {
    const end = resolveCycleWindowEnd(c);
    return dateIso >= c.startDate && dateIso <= end;
  });
  if (matching.length === 0) return null;
  matching.sort((a, b) => {
    // Prefer RUNNING cycles, then latest startDate, then latest id
    if (a.status !== b.status) {
      return a.status === 'RUNNING' ? -1 : 1;
    }
    if (a.startDate !== b.startDate) {
      return b.startDate.localeCompare(a.startDate);
    }
    return b.id - a.id;
  });
  return matching[0];
}

function computeNextRepeatDate(
  startDate: string,
  stepIndex: number,
  frequency: TodoFrequency,
  customIntervalDays: number | null
): string {
  if (stepIndex <= 0) return startDate;
  switch (frequency) {
    case 'DAILY':
      return addDaysIso(startDate, stepIndex);
    case 'WEEKLY':
      return addDaysIso(startDate, stepIndex * 7);
    case 'MONTHLY':
      return addMonthsClampedIso(startDate, stepIndex);
    case 'CUSTOM': {
      const interval = Math.max(1, customIntervalDays || 1);
      return addDaysIso(startDate, stepIndex * interval);
    }
  }
}

async function syncRecurringTodosForUserCycles(userId: number): Promise<number> {
  const [cycles, schedules, unlinkedTodos] = await Promise.all([
    db.select().from(billingCycles).where(eq(billingCycles.userId, userId)),
    db
      .select()
      .from(todoSchedules)
      .where(
        and(
          eq(todoSchedules.userId, userId),
          eq(todoSchedules.isActive, true),
          eq(todoSchedules.scheduleType, 'REPEAT'),
        ),
      ),
    db
      .select({ id: todoItems.id, plannedDate: todoItems.plannedDate })
      .from(todoItems)
      .where(and(eq(todoItems.userId, userId), isNull(todoItems.cycleId))),
  ]);

  if (cycles.length === 0) return 0;

  if (unlinkedTodos.length > 0) {
    const linkUpdates: Array<Promise<unknown>> = [];
    for (const item of unlinkedTodos) {
      const covering = findCoveringCycle(cycles, item.plannedDate);
      if (covering) {
        linkUpdates.push(
          db
            .update(todoItems)
            .set({ cycleId: covering.id })
            .where(and(eq(todoItems.id, item.id), eq(todoItems.userId, userId))),
        );
      }
    }
    if (linkUpdates.length > 0) {
      await Promise.all(linkUpdates);
    }
  }

  if (schedules.length === 0) return 0;

  let maxCycleEnd = '';
  for (const c of cycles) {
    const end = resolveCycleWindowEnd(c);
    if (!maxCycleEnd || end > maxCycleEnd) {
      maxCycleEnd = end;
    }
  }
  if (!maxCycleEnd) return 0;

  const scheduleIds = schedules.map((s) => s.id);
  const items = await db
    .select({ scheduleId: todoItems.scheduleId, plannedDate: todoItems.plannedDate })
    .from(todoItems)
    .where(and(eq(todoItems.userId, userId), inArray(todoItems.scheduleId, scheduleIds)));

  const existingBySchedule = new Map<number, Set<string>>();
  for (const item of items) {
    if (item.scheduleId !== null) {
      const set = existingBySchedule.get(item.scheduleId) || new Set<string>();
      set.add(item.plannedDate);
      existingBySchedule.set(item.scheduleId, set);
    }
  }

  const toInsert: Array<typeof todoItems.$inferInsert> = [];

  for (const sched of schedules) {
    if (!sched.isActive || sched.scheduleType !== 'REPEAT') continue;
    const freq = sched.frequency as TodoFrequency | null;
    if (!freq || !['DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM'].includes(freq)) continue;

    const existingDates = existingBySchedule.get(sched.id) || new Set<string>();
    const excludedDates = new Set<string>(
      Array.isArray(sched.excludedDates) ? sched.excludedDates : []
    );
    const hardLimit =
      sched.repeatEndDate && sched.repeatEndDate < maxCycleEnd
        ? sched.repeatEndDate
        : maxCycleEnd;

    for (let step = 0; step < 500; step++) {
      const occDate = computeNextRepeatDate(
        sched.startDate,
        step,
        freq,
        sched.customIntervalDays
      );
      if (occDate > hardLimit) break;
      if (excludedDates.has(occDate) || existingDates.has(occDate)) continue;

      const covering = findCoveringCycle(cycles, occDate);
      if (!covering) continue; // Only create occurrence if a billing cycle covers it

      existingDates.add(occDate);
      toInsert.push({
        userId,
        scheduleId: sched.id,
        cycleId: covering.id,
        typeId: sched.typeId,
        name: sched.name,
        description: sched.description,
        plannedDate: occDate,
        plannedAmount: sched.plannedAmount,
        actualDate: null,
        actualAmount: null,
        isPaid: false,
        isFrozen: sched.isFrozen,
        ledgerEntryId: null,
      });
    }
  }

  if (toInsert.length > 0) {
    let nextTodoSort = await getNextTodoSortOrder(db, userId);
    await db.insert(todoItems).values(
      toInsert.map((row) => ({
        ...row,
        sortOrder: nextTodoSort++,
      })),
    );
  }
  return toInsert.length;
}

async function loadTodosForUser(userId: number): Promise<{
  todos: TodoItemRecord[];
  todoSchedules: TodoScheduleItem[];
}> {
  const [itemRows, schedRows] = await Promise.all([
    db
      .select()
      .from(todoItems)
      .where(eq(todoItems.userId, userId))
      .orderBy(asc(todoItems.sortOrder), asc(todoItems.plannedDate), asc(todoItems.id)),
    db
      .select()
      .from(todoSchedules)
      .where(eq(todoSchedules.userId, userId))
      .orderBy(desc(todoSchedules.createdAt), desc(todoSchedules.id)),
  ]);

  const schedMap = new Map(schedRows.map((s) => [s.id, s]));

  const todos: TodoItemRecord[] = itemRows.map((r) => {
    const sched = r.scheduleId ? schedMap.get(r.scheduleId) : undefined;
    return {
      id: r.id,
      userId: r.userId,
      scheduleId: r.scheduleId,
      cycleId: r.cycleId,
      typeId: r.typeId,
      name: r.name,
      description: r.description,
      plannedDate: r.plannedDate,
      plannedAmount: r.plannedAmount,
      actualDate: r.actualDate,
      actualAmount: r.actualAmount,
      isPaid: r.isPaid,
      isFrozen: r.isFrozen,
      ledgerEntryId: r.ledgerEntryId,
      sourceEntryId: r.sourceEntryId ?? null,
      sortOrder: r.sortOrder,
      scheduleType: (sched?.scheduleType === 'REPEAT' ? 'REPEAT' : 'ONCE') as TodoScheduleType,
      frequency: (sched?.frequency as TodoFrequency | null) ?? null,
      customIntervalDays: sched?.customIntervalDays ?? null,
      repeatEndDate: sched?.repeatEndDate ?? null,
    };
  });

  const schedules: TodoScheduleItem[] = schedRows.map((s) => ({
    id: s.id,
    userId: s.userId,
    typeId: s.typeId,
    name: s.name,
    description: s.description,
    plannedAmount: s.plannedAmount,
    isFrozen: s.isFrozen,
    startDate: s.startDate,
    scheduleType: (s.scheduleType === 'REPEAT' ? 'REPEAT' : 'ONCE') as TodoScheduleType,
    frequency: (s.frequency as TodoFrequency | null) ?? null,
    customIntervalDays: s.customIntervalDays ?? null,
    repeatEndDate: s.repeatEndDate ?? null,
    excludedDates: Array.isArray(s.excludedDates) ? s.excludedDates : [],
    isActive: s.isActive,
  }));

  return { todos, todoSchedules: schedules };
}

// Bootstrap / Me
apiRouter.get('/auth/me', async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const workspaceUserId = getWorkspaceUserId(req);
    const cycleIdParam = req.query.cycleId ? Number(req.query.cycleId) : null;

    await Promise.all([
      syncRecurringTodosForUserCycles(workspaceUserId),
      ensureScopedPredefinedWidgets(workspaceUserId),
      ensureRowOrdersForUser(workspaceUserId),
    ]);

    const [prefs, types, cycles, entries, widgets, plans, recentImportBatches, todoData] = await Promise.all([
      getUserPrefs(workspaceUserId),
      db
        .select()
        .from(customTypes)
        .where(eq(customTypes.userId, workspaceUserId))
        .orderBy(asc(customTypes.sortOrder), asc(customTypes.id)),
      db
        .select()
        .from(billingCycles)
        .where(eq(billingCycles.userId, workspaceUserId))
        .orderBy(desc(billingCycles.startDate), desc(billingCycles.id)),
      db
        .select()
        .from(cycleEntries)
        .where(eq(cycleEntries.userId, workspaceUserId))
        .orderBy(asc(cycleEntries.sortOrder), asc(cycleEntries.date), asc(cycleEntries.id)),
      db
        .select()
        .from(dashboardWidgets)
        .where(eq(dashboardWidgets.userId, workspaceUserId))
        .orderBy(asc(dashboardWidgets.sortOrder), asc(dashboardWidgets.id)),
      db
        .select()
        .from(financialPlans)
        .where(eq(financialPlans.userId, workspaceUserId))
        .orderBy(asc(financialPlans.targetDate), asc(financialPlans.id)),
      db
        .select()
        .from(importBatches)
        .where(eq(importBatches.userId, workspaceUserId))
        .orderBy(desc(importBatches.createdAt), desc(importBatches.id))
        .limit(12),
      loadTodosForUser(workspaceUserId),
    ]);

    const matrix = await loadMatrixForUser(workspaceUserId, prefs.activeMonths);

    const typedCycles = cycles as BillingCycleItem[];
    let typedTypes = types as CustomTypeItem[];
    if (!findDebtIncomeType(typedTypes) || !findDebtRepaymentType(typedTypes)) {
      await ensureDebtTypesForUser(workspaceUserId);
      const refreshedTypes = await db
        .select()
        .from(customTypes)
        .where(eq(customTypes.userId, workspaceUserId))
        .orderBy(asc(customTypes.sortOrder), asc(customTypes.id));
      typedTypes = refreshedTypes as CustomTypeItem[];
    }
    const typedEntries = entries as CycleEntryItem[];
    const typedPlans = plans as FinancialPlanItem[];

    let finalWidgets = widgets;

    const overviewWidgets = finalWidgets.filter((w) => w.page === 'overview');
    const legacyKeys = new Set([
      'kpi_income',
      'kpi_outflow',
      'kpi_balance',
      'kpi_pace',
      'chart_daily_velocity',
      'chart_category_pivot',
      'chart_cycle_comparison',
      'chart_income_vs_outflow',
    ]);
    if (
      overviewWidgets.length === 8 &&
      overviewWidgets.every((w) => legacyKeys.has(w.widgetKey))
    ) {
      await db
        .delete(dashboardWidgets)
        .where(and(eq(dashboardWidgets.userId, workspaceUserId), eq(dashboardWidgets.page, 'overview')));
      await db.insert(dashboardWidgets).values(
        DEFAULT_WIDGETS.map((w) => ({
          userId: workspaceUserId,
          widgetKey: w.widgetKey,
          kind: w.kind,
          title: w.title,
          chartType: w.chartType,
          colSpan: w.colSpan,
          sortOrder: w.sortOrder,
          isVisible: w.isVisible,
          page: 'overview',
          isPredefined: true,
          config: w.config,
        }))
      );
      finalWidgets = await db
        .select()
        .from(dashboardWidgets)
        .where(eq(dashboardWidgets.userId, workspaceUserId))
        .orderBy(asc(dashboardWidgets.sortOrder), asc(dashboardWidgets.id));
    }

    // Backfill isPredefined=true on known preset keys if older rows had false
    const presetOverviewKeys = new Set(DEFAULT_WIDGETS.map((w) => w.widgetKey));
    const normalizedWidgets = finalWidgets.map((w) => ({
      ...w,
      isPredefined: w.isPredefined || (w.page === 'overview' && presetOverviewKeys.has(w.widgetKey)),
    }));

    const selectedCycle =
      (cycleIdParam ? typedCycles.find((c) => c.id === cycleIdParam) : null) ||
      typedCycles.find((c) => c.status === 'RUNNING') ||
      typedCycles[0] ||
      null;

    const analytics = selectedCycle
      ? computeCycleAnalytics({
          cycle: selectedCycle,
          allCycles: typedCycles,
          allEntries: typedEntries,
          types: typedTypes,
          preferences: prefs,
          matrix,
          todos: todoData.todos,
        })
      : null;

    const latestRunningCycle = typedCycles.find((c) => c.status === 'RUNNING') || null;
    const runningAnalytics = !latestRunningCycle
      ? null
      : selectedCycle && selectedCycle.id === latestRunningCycle.id
        ? analytics
        : computeCycleAnalytics({
            cycle: latestRunningCycle,
            allCycles: typedCycles,
            allEntries: typedEntries,
            types: typedTypes,
            preferences: prefs,
            matrix,
            todos: todoData.todos,
          });

    const overall = computeOverallAnalytics({
      allCycles: typedCycles,
      allEntries: typedEntries,
      types: typedTypes,
      matrix,
      plans: typedPlans,
      timezone: prefs.timezone,
    });

    res.json({
      user,
      activeTestAccount: req.activeTestAccount ?? null,
      preferences: prefs,
      types: typedTypes,
      cycles: typedCycles,
      entries: typedEntries,
      matrix,
      todos: todoData.todos,
      todoSchedules: todoData.todoSchedules,
      widgets: normalizedWidgets,
      plans: typedPlans,
      analytics,
      runningAnalytics,
      overall,
      importBatches: recentImportBatches.map((b) => ({
        id: b.id,
        target: b.target === 'matrix' ? 'matrix' : 'entries',
        fileName: b.fileName,
        cycleId: b.cycleId,
        summary: b.summary,
        importedCount: b.importedCount,
        isUndone: b.isUndone,
        createdAt: b.createdAt.toISOString(),
        undoneAt: b.undoneAt ? b.undoneAt.toISOString() : null,
      })),
    });
  } catch (error) {
    console.error('Bootstrap error:', error);
    res.status(500).json({ error: 'Failed to load workspace data' });
  }
});

// Cycles CRUD
apiRouter.get('/cycles', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(billingCycles)
      .where(eq(billingCycles.userId, getWorkspaceUserId(req)))
      .orderBy(desc(billingCycles.startDate), desc(billingCycles.id));
    res.json(rows);
  } catch (error) {
    console.error('List cycles error:', error);
    res.status(500).json({ error: 'Failed to fetch cycles' });
  }
});

apiRouter.post('/cycles', async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    const existingRunning = await db
      .select({ id: billingCycles.id, title: billingCycles.title })
      .from(billingCycles)
      .where(and(eq(billingCycles.userId, userId), eq(billingCycles.status, 'RUNNING')))
      .limit(1);

    if (existingRunning[0]) {
      return res.status(409).json({
        error: `Cannot create a new cycle until the current running cycle ("${existingRunning[0].title}") is closed.`,
      });
    }

    const { title, startDate, endDate, expectedEnd, status } = req.body || {};
    if (!isValidIsoDate(startDate)) {
      return res.status(400).json({ error: 'Valid start date (YYYY-MM-DD) is required.' });
    }
    const cleanStart = startDate.trim();
    const cycleStatus = status === 'CLOSED' ? 'CLOSED' : 'RUNNING';

    let cleanExpectedEnd =
      isValidIsoDate(expectedEnd) ? expectedEnd.trim() : '';
    if (!cleanExpectedEnd) {
      if (cycleStatus === 'CLOSED' && isValidIsoDate(endDate)) {
        cleanExpectedEnd = endDate.trim();
      } else {
        cleanExpectedEnd = addOneMonthSameDay(cleanStart);
      }
    }

    let cleanEnd: string | null = null;
    if (cycleStatus === 'CLOSED') {
      cleanEnd = isValidIsoDate(endDate) ? endDate.trim() : cleanExpectedEnd;
    }

    const cleanTitle =
      typeof title === 'string' && title.trim()
        ? title.trim().slice(0, 120)
        : cycleStatus === 'CLOSED'
          ? `${cleanStart} to ${cleanEnd}`
          : `${cleanStart} to Current`;

    const [created] = await db
      .insert(billingCycles)
      .values({
        userId,
        title: cleanTitle,
        startDate: cleanStart,
        expectedEnd: cleanExpectedEnd,
        status: cycleStatus,
        endDate: cleanEnd,
      })
      .returning();
    await syncRecurringTodosForUserCycles(userId);
    res.status(201).json(created);
  } catch (error) {
    console.error('Create cycle error:', error);
    res.status(500).json({ error: 'Failed to create billing cycle' });
  }
});

apiRouter.patch('/cycles/:id', async (req: AuthRequest, res) => {
  try {
    const cycleId = parsePositiveInt(req.params.id);
    if (!cycleId) {
      return res.status(400).json({ error: 'Invalid billing cycle ID' });
    }
    const userId = getWorkspaceUserId(req);
    const { title, startDate, endDate, expectedEnd, status } = req.body || {};

    const [existing] = await db
      .select()
      .from(billingCycles)
      .where(and(eq(billingCycles.id, cycleId), eq(billingCycles.userId, userId)));
    if (!existing) {
      return res.status(404).json({ error: 'Billing cycle not found' });
    }

    const nextStatus =
      status === 'CLOSED' ? 'CLOSED' : status === 'RUNNING' ? 'RUNNING' : existing.status;
    if (nextStatus === 'RUNNING') {
      const otherRunning = await db
        .select({ id: billingCycles.id, title: billingCycles.title })
        .from(billingCycles)
        .where(
          and(
            eq(billingCycles.userId, userId),
            eq(billingCycles.status, 'RUNNING'),
            ne(billingCycles.id, cycleId),
          ),
        )
        .limit(1);
      if (otherRunning[0]) {
        return res.status(409).json({
          error: `Only one running cycle is allowed. Close "${otherRunning[0].title}" before setting another cycle to Running.`,
        });
      }
    }
    const nextStart =
      isValidIsoDate(startDate) ? startDate.trim() : existing.startDate;

    const hasExplicitExpected = isValidIsoDate(expectedEnd);
    let nextExpected = hasExplicitExpected
      ? expectedEnd.trim()
      : existing.expectedEnd;

    let nextEnd: string | null = existing.endDate;
    if (nextStatus === 'RUNNING') {
      nextEnd = null;
      if (!hasExplicitExpected) {
        nextExpected = addOneMonthSameDay(nextStart);
      }
    } else {
      nextEnd = isValidIsoDate(endDate)
        ? endDate.trim()
        : existing.endDate || nextExpected;
      if (nextEnd && (nextEnd !== existing.endDate || existing.status !== 'CLOSED')) {
        const [latestEntryRow] = await db
          .select({ maxDate: sql<string | null>`MAX(${cycleEntries.date})` })
          .from(cycleEntries)
          .where(and(eq(cycleEntries.userId, userId), eq(cycleEntries.cycleId, cycleId)));
        const lastRecordDate = latestEntryRow?.maxDate || null;
        const minAllowedCloseDate =
          lastRecordDate && lastRecordDate > nextStart ? lastRecordDate : nextStart;
        if (nextEnd < minAllowedCloseDate) {
          return res.status(400).json({
            error:
              lastRecordDate && lastRecordDate >= nextStart
                ? `Closing date (${nextEnd}) cannot be earlier than the last record date (${lastRecordDate}).`
                : `Closing date (${nextEnd}) cannot be earlier than the cycle start date (${nextStart}).`,
          });
        }
      }
      if (expectedEnd === undefined && nextEnd) {
        nextExpected = nextEnd;
      }
    }

    const nextTitle =
      typeof title === 'string' && title.trim()
        ? title.trim().slice(0, 120)
        : existing.title;

    const [updated] = await db
      .update(billingCycles)
      .set({
        title: nextTitle,
        startDate: nextStart,
        endDate: nextEnd,
        expectedEnd: nextExpected,
        status: nextStatus,
      })
      .where(and(eq(billingCycles.id, cycleId), eq(billingCycles.userId, userId)))
      .returning();

    await syncRecurringTodosForUserCycles(userId);
    res.json(updated);
  } catch (error) {
    console.error('Update cycle error:', error);
    res.status(500).json({ error: 'Failed to update billing cycle' });
  }
});

apiRouter.patch('/cycles/:id/close', async (req: AuthRequest, res) => {
  try {
    const cycleId = Number(req.params.id);
    if (!Number.isInteger(cycleId) || cycleId <= 0) {
      return res.status(400).json({ error: 'Invalid cycle ID' });
    }
    const {
      endDate,
      createNextCycle,
      nextTitle,
      rolloverBalance,
      closingAction,
      savingAmount,
      savingTypeId,
    } = req.body || {};
    const userId = getWorkspaceUserId(req);

    const existing = await db
      .select()
      .from(billingCycles)
      .where(and(eq(billingCycles.id, cycleId), eq(billingCycles.userId, userId)));

    if (!existing[0]) {
      return res.status(404).json({ error: 'Billing cycle not found' });
    }

    if (endDate !== undefined && endDate !== null && endDate !== '' && !isValidIsoDate(endDate)) {
      return res.status(400).json({ error: 'Valid closing date (YYYY-MM-DD) is required.' });
    }

    const prefs = await getUserPrefs(userId);
    const closeDate = isValidIsoDate(endDate)
      ? endDate.trim()
      : getTodayIsoInTimezone(prefs.timezone);

    const [latestEntryRow] = await db
      .select({ maxDate: sql<string | null>`MAX(${cycleEntries.date})` })
      .from(cycleEntries)
      .where(and(eq(cycleEntries.userId, userId), eq(cycleEntries.cycleId, cycleId)));
    const lastRecordDate = latestEntryRow?.maxDate || null;
    const minAllowedCloseDate =
      lastRecordDate && lastRecordDate > existing[0].startDate
        ? lastRecordDate
        : existing[0].startDate;
    if (closeDate < minAllowedCloseDate) {
      return res.status(400).json({
        error:
          lastRecordDate && lastRecordDate >= existing[0].startDate
            ? `Closing date (${closeDate}) cannot be earlier than the last record date (${lastRecordDate}).`
            : `Closing date (${closeDate}) cannot be earlier than the cycle start date (${existing[0].startDate}).`,
      });
    }

    const resolvedAction: 'CARRY_FORWARD' | 'SAVING' | 'NONE' =
      closingAction === 'SAVING' || closingAction === 'CARRY_FORWARD' || closingAction === 'NONE'
        ? closingAction
        : typeof rolloverBalance === 'number' && rolloverBalance > 0
          ? 'CARRY_FORWARD'
          : 'NONE';

    if (createNextCycle) {
      const otherRunning = await db
        .select({ id: billingCycles.id, title: billingCycles.title })
        .from(billingCycles)
        .where(
          and(
            eq(billingCycles.userId, userId),
            eq(billingCycles.status, 'RUNNING'),
            ne(billingCycles.id, cycleId),
          ),
        )
        .limit(1);
      if (otherRunning[0]) {
        return res.status(409).json({
          error: `Cannot start next running cycle while "${otherRunning[0].title}" is still running.`,
        });
      }
    }

    const userTypes = await db
      .select()
      .from(customTypes)
      .where(eq(customTypes.userId, userId))
      .orderBy(asc(customTypes.sortOrder), asc(customTypes.id));

    const trimmedExistingTitle = existing[0].title.trim();
    const updatedClosedTitle = /\bcurrent$/i.test(trimmedExistingTitle)
      ? trimmedExistingTitle.replace(/\bcurrent$/i, closeDate).slice(0, 120)
      : existing[0].title;

    const cleanNextTitle =
      typeof nextTitle === 'string' && nextTitle.trim()
        ? nextTitle.trim().slice(0, 120)
        : `${closeDate} to Current`;

    const roundedRollover =
      typeof rolloverBalance === 'number' &&
      Number.isFinite(rolloverBalance) &&
      rolloverBalance > 0
        ? Math.round(rolloverBalance * 100) / 100
        : 0;

    const { updated, createdNext } = await db.transaction(async (tx) => {
      if (resolvedAction === 'SAVING') {
        const requestedAmt =
          typeof savingAmount === 'number' && Number.isFinite(savingAmount)
            ? savingAmount
            : roundedRollover;
        const roundedSaving = Math.round(requestedAmt * 100) / 100;

        if (roundedSaving > 0) {
          let targetSavingType =
            savingTypeId !== undefined && savingTypeId !== null
              ? userTypes.find((t) => t.id === Number(savingTypeId) && t.kind === 'SAVINGS')
              : undefined;

          if (!targetSavingType) {
            targetSavingType =
              userTypes.find((t) => t.kind === 'SAVINGS' && t.name.toLowerCase().includes('saving')) ||
              userTypes.find((t) => t.kind === 'SAVINGS');
          }

          if (!targetSavingType) {
            const [createdType] = await tx
              .insert(customTypes)
              .values({
                userId,
                name: 'Savings',
                kind: 'SAVINGS',
                icon: 'PiggyBank',
                color: '#0ea5e9',
                budgetBucket: 'SAVINGS_DEBT',
                sortOrder: userTypes.length + 1,
                isActive: true,
              })
              .returning();
            targetSavingType = createdType;
          }

          const nextClosingSort = await getNextCycleEntrySortOrder(tx, userId, cycleId);
          await tx.insert(cycleEntries).values({
            userId,
            cycleId,
            typeId: targetSavingType.id,
            entryKind: 'SAVINGS',
            date: closeDate,
            name: 'Cycle Closing Savings',
            value: roundedSaving,
            note: `Saved remaining balance on close of ${updatedClosedTitle}`.slice(0, 400),
            sortOrder: nextClosingSort,
          });
        }
      }

      if (resolvedAction === 'CARRY_FORWARD' && createNextCycle && roundedRollover > 0) {
        let targetCarryType = userTypes.find(
          (t) => t.kind !== 'INCOME' && t.name.trim().toLowerCase() === 'carry forward',
        );
        if (!targetCarryType) {
          const [createdCarryType] = await tx
            .insert(customTypes)
            .values({
              userId,
              name: 'Carry Forward',
              kind: 'SAVINGS',
              icon: 'Wallet',
              color: '#14b8a6',
              budgetBucket: 'SAVINGS_DEBT',
              sortOrder: userTypes.length + 1,
              isActive: true,
            })
            .returning();
          targetCarryType = createdCarryType;
        }

        const nextCarrySort = await getNextCycleEntrySortOrder(tx, userId, cycleId);
        await tx.insert(cycleEntries).values({
          userId,
          cycleId,
          typeId: targetCarryType.id,
          entryKind: targetCarryType.kind === 'EXPENSE' ? 'EXPENSE' : 'SAVINGS',
          date: closeDate,
          name: 'Carry Forward to Next Cycle',
          value: roundedRollover,
          note: `Carried forward from ${updatedClosedTitle} to ${cleanNextTitle}`.slice(0, 400),
          sortOrder: nextCarrySort,
        });
      }

      const [closedRow] = await tx
        .update(billingCycles)
        .set({
          title: updatedClosedTitle,
          status: 'CLOSED',
          endDate: closeDate,
          expectedEnd: closeDate,
        })
        .where(and(eq(billingCycles.id, cycleId), eq(billingCycles.userId, userId)))
        .returning();

      let nextRow = null;
      if (createNextCycle) {
        const nextStart = closeDate;
        const nextExpectedEnd = addOneMonthSameDay(nextStart);

        const [nextCycle] = await tx
          .insert(billingCycles)
          .values({
            userId,
            title: cleanNextTitle,
            startDate: nextStart,
            expectedEnd: nextExpectedEnd,
            endDate: null,
            status: 'RUNNING',
          })
          .returning();
        nextRow = nextCycle;

        if (resolvedAction === 'CARRY_FORWARD' && roundedRollover > 0) {
          const incomeType =
            userTypes.find((t) => t.kind === 'INCOME' && t.name === 'Others') ||
            userTypes.find((t) => t.kind === 'INCOME');
          if (incomeType) {
            await tx.insert(cycleEntries).values({
              userId,
              cycleId: nextCycle.id,
              typeId: incomeType.id,
              entryKind: 'INCOME',
              date: nextStart,
              name: 'Previous Cycle Rollover',
              value: roundedRollover,
              note: `Carried forward from ${updatedClosedTitle}`.slice(0, 400),
              sortOrder: 1,
            });
          }
        }
      }

      return { updated: closedRow, createdNext: nextRow };
    });

    await syncRecurringTodosForUserCycles(userId);
    res.json({ closedCycle: updated, nextCycle: createdNext });
  } catch (error) {
    console.error('Close cycle error:', error);
    res.status(500).json({ error: 'Failed to close billing cycle' });
  }
});

apiRouter.delete('/cycles/:id', async (req: AuthRequest, res) => {
  try {
    const cycleId = parsePositiveInt(req.params.id);
    if (!cycleId) {
      return res.status(400).json({ error: 'Invalid cycle ID' });
    }
    const userId = getWorkspaceUserId(req);

    const [existingCycle] = await db
      .select({ id: billingCycles.id })
      .from(billingCycles)
      .where(and(eq(billingCycles.id, cycleId), eq(billingCycles.userId, userId)));
    if (!existingCycle) return res.status(404).json({ error: 'Cycle not found' });

    const deleted = await db.transaction(async (tx) => {
      const [cycleTodoRows, cycleEntryRows, userTypeRows] = await Promise.all([
        tx
          .select({
            id: todoItems.id,
            typeId: todoItems.typeId,
            isPaid: todoItems.isPaid,
            ledgerEntryId: todoItems.ledgerEntryId,
            sourceEntryId: todoItems.sourceEntryId,
          })
          .from(todoItems)
          .where(and(eq(todoItems.cycleId, cycleId), eq(todoItems.userId, userId))),
        tx
          .select({ id: cycleEntries.id })
          .from(cycleEntries)
          .where(and(eq(cycleEntries.cycleId, cycleId), eq(cycleEntries.userId, userId))),
        tx.select().from(customTypes).where(eq(customTypes.userId, userId)),
      ]);

      const cycleEntryIdSet = new Set(cycleEntryRows.map((r) => r.id));
      const typeMap = new Map(userTypeRows.map((t) => [t.id, t]));

      const sourceIds = Array.from(
        new Set(
          cycleTodoRows
            .map((r) => r.sourceEntryId)
            .filter((id): id is number => typeof id === 'number' && id > 0),
        ),
      );
      const sourceEntryCycleMap = new Map<number, number>();
      if (sourceIds.length > 0) {
        const sourceRows = await tx
          .select({ id: cycleEntries.id, cycleId: cycleEntries.cycleId })
          .from(cycleEntries)
          .where(and(eq(cycleEntries.userId, userId), inArray(cycleEntries.id, sourceIds)));
        for (const s of sourceRows) {
          sourceEntryCycleMap.set(s.id, s.cycleId);
        }
      }

      const preserveResetPaidIds: number[] = [];
      const preserveDetachOnlyIds: number[] = [];
      const deleteTodoIds: number[] = [];
      const deleteLinkedEntryIds: number[] = [];

      for (const todo of cycleTodoRows) {
        const hasSurvivingSourceEntry =
          todo.sourceEntryId !== null &&
          sourceEntryCycleMap.has(todo.sourceEntryId) &&
          sourceEntryCycleMap.get(todo.sourceEntryId) !== cycleId;
        const isUnpaidStandaloneDebt =
          todo.sourceEntryId === null &&
          !todo.isPaid &&
          isDebtRepaymentType(typeMap.get(todo.typeId));

        if (hasSurvivingSourceEntry || isUnpaidStandaloneDebt) {
          if (todo.ledgerEntryId !== null && cycleEntryIdSet.has(todo.ledgerEntryId)) {
            preserveResetPaidIds.push(todo.id);
          } else {
            preserveDetachOnlyIds.push(todo.id);
          }
        } else {
          deleteTodoIds.push(todo.id);
          if (todo.ledgerEntryId !== null && cycleEntryIdSet.has(todo.ledgerEntryId)) {
            deleteLinkedEntryIds.push(todo.ledgerEntryId);
          }
        }
      }

      if (preserveResetPaidIds.length > 0) {
        await tx
          .update(todoItems)
          .set({
            cycleId: null,
            isPaid: false,
            actualDate: null,
            actualAmount: null,
            ledgerEntryId: null,
          })
          .where(and(eq(todoItems.userId, userId), inArray(todoItems.id, preserveResetPaidIds)));
      }

      if (preserveDetachOnlyIds.length > 0) {
        await tx
          .update(todoItems)
          .set({ cycleId: null })
          .where(and(eq(todoItems.userId, userId), inArray(todoItems.id, preserveDetachOnlyIds)));
      }

      if (deleteTodoIds.length > 0) {
        await tx
          .delete(todoItems)
          .where(and(eq(todoItems.userId, userId), inArray(todoItems.id, deleteTodoIds)));
      }

      if (deleteLinkedEntryIds.length > 0) {
        await tx
          .delete(cycleEntries)
          .where(
            and(
              eq(cycleEntries.userId, userId),
              eq(cycleEntries.cycleId, cycleId),
              inArray(cycleEntries.id, deleteLinkedEntryIds),
            ),
          );
      }

      return tx
        .delete(billingCycles)
        .where(and(eq(billingCycles.id, cycleId), eq(billingCycles.userId, userId)))
        .returning();
    });

    if (!deleted[0]) return res.status(404).json({ error: 'Cycle not found' });
    await syncRecurringTodosForUserCycles(userId);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete cycle error:', error);
    res.status(500).json({ error: 'Failed to delete cycle' });
  }
});

apiRouter.get('/cycles/:id/analytics', async (req: AuthRequest, res) => {
  try {
    const cycleId = parsePositiveInt(req.params.id);
    if (!cycleId) {
      return res.status(400).json({ error: 'Invalid cycle ID' });
    }
    const userId = getWorkspaceUserId(req);
    const [prefs, types, cycles, entries, todoData] = await Promise.all([
      getUserPrefs(userId),
      db.select().from(customTypes).where(eq(customTypes.userId, userId)),
      db.select().from(billingCycles).where(eq(billingCycles.userId, userId)),
      db.select().from(cycleEntries).where(eq(cycleEntries.userId, userId)),
      loadTodosForUser(userId),
    ]);
    const matrix = await loadMatrixForUser(userId, prefs.activeMonths);
    const cycle = cycles.find((c) => c.id === cycleId);
    if (!cycle) return res.status(404).json({ error: 'Cycle not found' });

    const analytics = computeCycleAnalytics({
      cycle: cycle as BillingCycleItem,
      allCycles: cycles as BillingCycleItem[],
      allEntries: entries as CycleEntryItem[],
      types: types as CustomTypeItem[],
      preferences: prefs,
      matrix,
      todos: todoData.todos,
    });
    res.json(analytics);
  } catch (error) {
    console.error('Cycle analytics error:', error);
    res.status(500).json({ error: 'Failed to compute analytics' });
  }
});

// Entries CRUD
apiRouter.post('/cycles/:id/entries', async (req: AuthRequest, res) => {
  try {
    const cycleId = parsePositiveInt(req.params.id);
    if (!cycleId) {
      return res.status(400).json({ error: 'Invalid cycle ID' });
    }
    const userId = getWorkspaceUserId(req);
    const {
      typeId,
      date,
      name,
      value,
      note,
      mode,
      isDebt,
      scheduleRepayment,
      repayDate,
      repayFrozen,
      repayTitle,
    } = req.body || {};

    const debtMode = Boolean(isDebt || mode === 'DEBT');
    const cleanName = typeof name === 'string' ? name.trim().slice(0, 120) : '';
    const numVal = Math.round(Number(value) * 100) / 100;
    if (!isValidIsoDate(date) || !cleanName || !Number.isFinite(numVal) || numVal <= 0) {
      return res.status(400).json({ error: 'Valid date, name, and positive value are required.' });
    }
    const cleanDate = date.trim();
    const cleanNote = typeof note === 'string' ? note.trim().slice(0, 400) : '';

    const shouldScheduleRepay = debtMode && Boolean(scheduleRepayment);
    let cleanRepayDate = '';
    if (shouldScheduleRepay) {
      if (!isValidIsoDate(repayDate)) {
        return res.status(400).json({ error: 'Valid repay date (YYYY-MM-DD) is required when scheduling debt repayment.' });
      }
      cleanRepayDate = repayDate.trim();
      if (cleanRepayDate < cleanDate) {
        return res.status(400).json({ error: 'Repay date cannot be earlier than the borrowed date.' });
      }
    }

    const [cycleRow] = await db
      .select()
      .from(billingCycles)
      .where(and(eq(billingCycles.id, cycleId), eq(billingCycles.userId, userId)));
    if (!cycleRow) return res.status(404).json({ error: 'Cycle not found' });

    let resolvedTypeRow: typeof customTypes.$inferSelect | undefined;
    let repaymentTypeId: number | null = null;
    let coveringRepayCycleId: number | null = null;

    if (debtMode) {
      const [{ debtIncomeType, debtRepaymentType }, userCycles] = await Promise.all([
        ensureDebtTypesForUser(userId),
        shouldScheduleRepay
          ? db.select().from(billingCycles).where(eq(billingCycles.userId, userId))
          : Promise.resolve([]),
      ]);
      resolvedTypeRow = debtIncomeType;
      if (shouldScheduleRepay) {
        repaymentTypeId = debtRepaymentType.id;
        coveringRepayCycleId = findCoveringCycle(userCycles, cleanRepayDate)?.id ?? null;
      }
    } else {
      const cleanTypeId = parsePositiveInt(typeId);
      if (!cleanTypeId) {
        return res.status(400).json({ error: 'Valid type, date, name, and positive value are required.' });
      }
      const [typeRow] = await db
        .select()
        .from(customTypes)
        .where(and(eq(customTypes.id, cleanTypeId), eq(customTypes.userId, userId)));
      if (!typeRow) return res.status(400).json({ error: 'Selected type not found' });
      resolvedTypeRow = typeRow;
    }

    const { created, scheduledTodo } = await db.transaction(async (tx) => {
      const nextEntrySort = await getNextCycleEntrySortOrder(tx, userId, cycleId);
      const [entry] = await tx
        .insert(cycleEntries)
        .values({
          userId,
          cycleId,
          typeId: resolvedTypeRow!.id,
          entryKind: resolvedTypeRow!.kind,
          date: cleanDate,
          name: cleanName,
          value: numVal,
          note: cleanNote,
          sortOrder: nextEntrySort,
        })
        .returning();

      let todo: typeof todoItems.$inferSelect | null = null;
      if (shouldScheduleRepay && repaymentTypeId) {
        const cleanRepayName =
          typeof repayTitle === 'string' && repayTitle.trim()
            ? repayTitle.trim().slice(0, 120)
            : `Repay: ${cleanName}`.slice(0, 120);
        const repayDesc = cleanNote
          ? `Debt repayment (${cleanDate}) · ${cleanNote}`.slice(0, 400)
          : `Debt repayment for ${cleanName} (borrowed ${cleanDate})`.slice(0, 400);
        const nextTodoSort = await getNextTodoSortOrder(tx, userId);

        const [insertedTodo] = await tx
          .insert(todoItems)
          .values({
            userId,
            scheduleId: null,
            cycleId: coveringRepayCycleId,
            typeId: repaymentTypeId,
            name: cleanRepayName,
            description: repayDesc,
            plannedDate: cleanRepayDate,
            plannedAmount: numVal,
            actualDate: null,
            actualAmount: null,
            isPaid: false,
            isFrozen: repayFrozen !== false,
            ledgerEntryId: null,
            sourceEntryId: entry.id,
            sortOrder: nextTodoSort,
          })
          .returning();
        todo = insertedTodo;
      }

      return { created: entry, scheduledTodo: todo };
    });

    res.status(201).json({ ...created, scheduledTodo });
  } catch (error) {
    console.error('Create entry error:', error);
    res.status(500).json({ error: 'Failed to save entry' });
  }
});

apiRouter.patch('/entries/:entryId', async (req: AuthRequest, res) => {
  try {
    const entryId = parsePositiveInt(req.params.entryId);
    if (!entryId) {
      return res.status(400).json({ error: 'Invalid entry ID' });
    }
    const userId = getWorkspaceUserId(req);
    const {
      typeId,
      date,
      name,
      value,
      note,
      mode,
      isDebt,
      scheduleRepayment,
      repayDate,
      repayFrozen,
      repayTitle,
    } = req.body || {};

    const [existing] = await db
      .select()
      .from(cycleEntries)
      .where(and(eq(cycleEntries.id, entryId), eq(cycleEntries.userId, userId)));
    if (!existing) return res.status(404).json({ error: 'Entry not found' });

    const nextValue = value !== undefined ? Math.round(Number(value) * 100) / 100 : existing.value;
    if (!Number.isFinite(nextValue) || nextValue <= 0) {
      return res.status(400).json({ error: 'Value must be a positive number' });
    }

    if (date !== undefined && !isValidIsoDate(date)) {
      return res.status(400).json({ error: 'Invalid entry date' });
    }
    const nextDate = isValidIsoDate(date) ? date.trim() : existing.date;

    const debtModeRequested = Boolean(isDebt || mode === 'DEBT');
    let nextTypeId = existing.typeId;
    let nextKind = existing.entryKind;
    let isResultDebtEntry = debtModeRequested;

    if (debtModeRequested) {
      const { debtIncomeType } = await ensureDebtTypesForUser(userId);
      nextTypeId = debtIncomeType.id;
      nextKind = debtIncomeType.kind;
      isResultDebtEntry = true;
    } else if (typeId !== undefined) {
      const cleanTypeId = parsePositiveInt(typeId);
      if (!cleanTypeId) return res.status(400).json({ error: 'Invalid type' });
      const [typeRow] = await db
        .select()
        .from(customTypes)
        .where(and(eq(customTypes.id, cleanTypeId), eq(customTypes.userId, userId)));
      if (!typeRow) return res.status(400).json({ error: 'Invalid type' });
      nextTypeId = typeRow.id;
      nextKind = typeRow.kind;
      isResultDebtEntry = isDebtIncomeType(typeRow);
    } else {
      const [existingTypeRow] = await db
        .select()
        .from(customTypes)
        .where(and(eq(customTypes.id, existing.typeId), eq(customTypes.userId, userId)));
      isResultDebtEntry = isDebtIncomeType(existingTypeRow);
    }

    let cleanRepayDate: string | null = null;
    if (repayDate !== undefined && repayDate !== null && repayDate !== '') {
      if (!isValidIsoDate(repayDate)) {
        return res.status(400).json({ error: 'Valid repay date (YYYY-MM-DD) is required.' });
      }
      cleanRepayDate = repayDate.trim();
      if (cleanRepayDate < nextDate) {
        return res.status(400).json({ error: 'Repay date cannot be earlier than the borrowed date.' });
      }
    }

    const existingSourceTodos = await db
      .select()
      .from(todoItems)
      .where(and(eq(todoItems.sourceEntryId, entryId), eq(todoItems.userId, userId)));
    const hasUnpaidSourceTodo = existingSourceTodos.some((t) => !t.isPaid);
    const shouldCreateNewRepay =
      isResultDebtEntry && existingSourceTodos.length === 0 && Boolean(scheduleRepayment);

    if (shouldCreateNewRepay && !cleanRepayDate) {
      return res.status(400).json({
        error: 'Valid repay date (YYYY-MM-DD) is required when scheduling debt repayment.',
      });
    }

    let debtRepaymentTypeId: number | null = null;
    let coveringRepayCycleId: number | null = null;
    if (isResultDebtEntry && (hasUnpaidSourceTodo || shouldCreateNewRepay)) {
      const [{ debtRepaymentType }, userCycles] = await Promise.all([
        ensureDebtTypesForUser(userId),
        cleanRepayDate
          ? db.select().from(billingCycles).where(eq(billingCycles.userId, userId))
          : Promise.resolve([]),
      ]);
      debtRepaymentTypeId = debtRepaymentType.id;
      if (cleanRepayDate) {
        coveringRepayCycleId = findCoveringCycle(userCycles, cleanRepayDate)?.id ?? null;
      }
    }

    const { updated, updatedTodos } = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(cycleEntries)
        .set({
          typeId: nextTypeId,
          entryKind: nextKind,
          date: nextDate,
          name: typeof name === 'string' && name.trim() ? name.trim().slice(0, 120) : existing.name,
          value: nextValue,
          note: typeof note === 'string' ? note.trim().slice(0, 400) : existing.note,
        })
        .where(and(eq(cycleEntries.id, entryId), eq(cycleEntries.userId, userId)))
        .returning();

      await tx
        .update(todoItems)
        .set({
          typeId: row.typeId,
          name: row.name,
          actualDate: row.date,
          actualAmount: row.value,
        })
        .where(and(eq(todoItems.ledgerEntryId, entryId), eq(todoItems.userId, userId)));

      const syncedTodos: (typeof todoItems.$inferSelect)[] = [];
      const linkedTodos = await tx
        .select()
        .from(todoItems)
        .where(and(eq(todoItems.sourceEntryId, entryId), eq(todoItems.userId, userId)));

      if (isResultDebtEntry) {
        const defaultOldRepayName = `Repay: ${existing.name}`.slice(0, 120);
        const defaultNewRepayName = `Repay: ${row.name}`.slice(0, 120);
        const defaultNewRepayDesc = row.note
          ? `Debt repayment (${row.date}) · ${row.note}`.slice(0, 400)
          : `Debt repayment for ${row.name} (borrowed ${row.date})`.slice(0, 400);

        for (const todo of linkedTodos) {
          if (todo.isPaid) continue;
          const nextTodoName =
            typeof repayTitle === 'string' && repayTitle.trim()
              ? repayTitle.trim().slice(0, 120)
              : !todo.name.trim() ||
                  todo.name === defaultOldRepayName ||
                  todo.name.startsWith('Repay: ')
                ? defaultNewRepayName
                : todo.name;
          const nextTodoDesc =
            !todo.description || todo.description.startsWith('Debt repayment')
              ? defaultNewRepayDesc
              : todo.description;

          const updatePatch: Partial<typeof todoItems.$inferInsert> = {
            name: nextTodoName,
            description: nextTodoDesc,
            plannedAmount: row.value,
          };
          if (debtRepaymentTypeId) {
            updatePatch.typeId = debtRepaymentTypeId;
          }
          if (cleanRepayDate) {
            updatePatch.plannedDate = cleanRepayDate;
            updatePatch.cycleId = coveringRepayCycleId;
          }
          if (typeof repayFrozen === 'boolean') {
            updatePatch.isFrozen = repayFrozen;
          }

          const [updatedTodo] = await tx
            .update(todoItems)
            .set(updatePatch)
            .where(and(eq(todoItems.id, todo.id), eq(todoItems.userId, userId)))
            .returning();
          if (updatedTodo) syncedTodos.push(updatedTodo);
        }

        if (linkedTodos.length === 0 && shouldCreateNewRepay && cleanRepayDate && debtRepaymentTypeId) {
          const cleanRepayName =
            typeof repayTitle === 'string' && repayTitle.trim()
              ? repayTitle.trim().slice(0, 120)
              : defaultNewRepayName;
          const nextTodoSort = await getNextTodoSortOrder(tx, userId);
          const [insertedTodo] = await tx
            .insert(todoItems)
            .values({
              userId,
              scheduleId: null,
              cycleId: coveringRepayCycleId,
              typeId: debtRepaymentTypeId,
              name: cleanRepayName,
              description: defaultNewRepayDesc,
              plannedDate: cleanRepayDate,
              plannedAmount: row.value,
              actualDate: null,
              actualAmount: null,
              isPaid: false,
              isFrozen: repayFrozen !== false,
              ledgerEntryId: null,
              sourceEntryId: row.id,
              sortOrder: nextTodoSort,
            })
            .returning();
          if (insertedTodo) syncedTodos.push(insertedTodo);
        }
      } else if (linkedTodos.length > 0) {
        // Entry was converted away from Debt: detach unpaid auto-linked repayment items
        await tx
          .update(todoItems)
          .set({ sourceEntryId: null })
          .where(
            and(
              eq(todoItems.sourceEntryId, entryId),
              eq(todoItems.userId, userId),
              eq(todoItems.isPaid, false),
            ),
          );
      }

      return { updated: row, updatedTodos: syncedTodos };
    });

    res.json({ ...updated, updatedTodos });
  } catch (error) {
    console.error('Update entry error:', error);
    res.status(500).json({ error: 'Failed to update entry' });
  }
});

apiRouter.delete('/entries/:entryId', async (req: AuthRequest, res) => {
  try {
    const entryId = parsePositiveInt(req.params.entryId);
    if (!entryId) {
      return res.status(400).json({ error: 'Invalid entry ID' });
    }
    const userId = getWorkspaceUserId(req);

    const deleted = await db.transaction(async (tx) => {
      await tx
        .update(todoItems)
        .set({
          isPaid: false,
          actualDate: null,
          actualAmount: null,
          ledgerEntryId: null,
        })
        .where(and(eq(todoItems.ledgerEntryId, entryId), eq(todoItems.userId, userId)));

      return tx
        .delete(cycleEntries)
        .where(and(eq(cycleEntries.id, entryId), eq(cycleEntries.userId, userId)))
        .returning();
    });
    if (!deleted[0]) return res.status(404).json({ error: 'Entry not found' });
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete entry error:', error);
    res.status(500).json({ error: 'Failed to delete entry' });
  }
});

apiRouter.post('/entries/bulk-delete', async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    const rawIds: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids: number[] = Array.from(
      new Set<number>(
        rawIds
          .map((id) => Number(id))
          .filter((id): id is number => Number.isInteger(id) && id > 0),
      ),
    ).slice(0, 1000);
    if (ids.length === 0) {
      return res.status(400).json({ error: 'At least one valid entry ID is required.' });
    }

    const deleted = await db.transaction(async (tx) => {
      await tx
        .update(todoItems)
        .set({
          isPaid: false,
          actualDate: null,
          actualAmount: null,
          ledgerEntryId: null,
        })
        .where(and(eq(todoItems.userId, userId), inArray(todoItems.ledgerEntryId, ids)));

      return tx
        .delete(cycleEntries)
        .where(and(eq(cycleEntries.userId, userId), inArray(cycleEntries.id, ids)))
        .returning({ id: cycleEntries.id });
    });
    res.json({ ok: true, deletedCount: deleted.length });
  } catch (error) {
    console.error('Bulk delete entries error:', error);
    res.status(500).json({ error: 'Failed to delete selected entries' });
  }
});

apiRouter.patch('/cycles/:id/entries/reorder', async (req: AuthRequest, res) => {
  try {
    const cycleId = parsePositiveInt(req.params.id);
    if (!cycleId) {
      return res.status(400).json({ error: 'Invalid cycle ID' });
    }
    const userId = getWorkspaceUserId(req);
    const orderedIds = sanitizeOrderedIds(req.body?.entryIds);
    if (orderedIds.length === 0) {
      return res.status(400).json({ error: 'Valid entryIds array is required.' });
    }

    const [cycleRow] = await db
      .select({ id: billingCycles.id })
      .from(billingCycles)
      .where(and(eq(billingCycles.id, cycleId), eq(billingCycles.userId, userId)));
    if (!cycleRow) return res.status(404).json({ error: 'Cycle not found' });

    await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: cycleEntries.id })
        .from(cycleEntries)
        .where(and(eq(cycleEntries.userId, userId), eq(cycleEntries.cycleId, cycleId)))
        .orderBy(asc(cycleEntries.sortOrder), asc(cycleEntries.date), asc(cycleEntries.id));

      const finalOrder = computeSlotPreservingOrder(
        existing.map((e) => e.id),
        orderedIds,
      );

      await Promise.all(
        finalOrder.map((id, idx) =>
          tx
            .update(cycleEntries)
            .set({ sortOrder: idx + 1 })
            .where(
              and(
                eq(cycleEntries.id, id),
                eq(cycleEntries.userId, userId),
                eq(cycleEntries.cycleId, cycleId),
              ),
            ),
        ),
      );
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('Reorder entries error:', error);
    res.status(500).json({ error: 'Failed to save entry row order' });
  }
});

// Bulk Sheet Import (entries or To-Do matrix) with undo batch recording
apiRouter.post('/import/sheet', async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    const { target, cycleId, rows, matrixRows, months, fileName } = req.body || {};
    const cleanFileName =
      typeof fileName === 'string' && fileName.trim()
        ? fileName.trim().slice(0, 140)
        : 'Spreadsheet Import';

    const userTypes = await db
      .select()
      .from(customTypes)
      .where(eq(customTypes.userId, userId));

    const findOrDefaultType = (typeName: string | undefined, kindHint?: string) => {
      const normalized = (typeName || '').trim().toLowerCase();
      const matched = userTypes.find((t) => t.name.toLowerCase() === normalized);
      if (matched) return matched;
      const hintKind =
        kindHint === 'INCOME' || kindHint === 'SAVINGS' || kindHint === 'EXPENSE'
          ? kindHint
          : 'EXPENSE';
      return (
        userTypes.find((t) => t.kind === hintKind && t.name === 'Others') ||
        userTypes.find((t) => t.kind === hintKind) ||
        userTypes[0]
      );
    };

    if (target === 'matrix' && Array.isArray(matrixRows)) {
      if (matrixRows.length > 2500) {
        return res.status(400).json({ error: 'Spreadsheet import exceeds maximum 2,500 rows limit.' });
      }
      const prefs = await getUserPrefs(userId);
      const incomingMonths = sanitizeActiveMonthsList(months) ?? [];
      const addedMonths = incomingMonths.filter((m) => !prefs.activeMonths.includes(m));
      const mergedMonths = Array.from(new Set([...prefs.activeMonths, ...incomingMonths])).slice(0, 120);

      const itemsToInsert: Array<{
        userId: number;
        typeId: number;
        name: string;
        plannedValue: number;
        isActive: boolean;
        sortOrder: number;
        checks: Record<string, unknown> | null;
      }> = [];

      for (let i = 0; i < matrixRows.length; i++) {
        const row = matrixRows[i];
        if (!row || typeof row !== 'object') continue;
        const name = String(row.name || '').trim().slice(0, 120);
        const plannedValue = Math.round(Number(row.plannedValue) * 100) / 100;
        if (!name || !Number.isFinite(plannedValue) || plannedValue <= 0) continue;

        const t = findOrDefaultType(
          typeof row.typeName === 'string' ? row.typeName : (name.toLowerCase().includes('saving') ? 'Savings' : 'Housing and Utilities'),
        );
        itemsToInsert.push({
          userId,
          typeId: t.id,
          name,
          plannedValue,
          isActive: true,
          sortOrder: 100 + i,
          checks: row.checks && typeof row.checks === 'object' && !Array.isArray(row.checks) ? row.checks : null,
        });
      }

      const { createdItemIds, batchPayload } = await db.transaction(async (tx) => {
        await tx
          .update(userPreferences)
          .set({ activeMonths: mergedMonths, updatedAt: new Date() })
          .where(eq(userPreferences.userId, userId));

        let itemIds: number[] = [];
        let checkoffIds: number[] = [];

        if (itemsToInsert.length > 0) {
          const nextMatrixSort = await getNextMatrixSortOrder(tx, userId);
          const insertedItems = await tx
            .insert(fixedMatrixItems)
            .values(
              itemsToInsert.map(({ checks: _c, ...rest }, idx) => ({
                ...rest,
                sortOrder: nextMatrixSort + idx,
              })),
            )
            .returning({ id: fixedMatrixItems.id });
          itemIds = insertedItems.map((it) => it.id);

          const checkoffsToInsert: Array<{
            userId: number;
            itemId: number;
            monthKey: string;
            isPaid: boolean;
            actualAmount: number | null;
          }> = [];

          for (let i = 0; i < insertedItems.length; i++) {
            const checksObj = itemsToInsert[i]?.checks;
            if (!checksObj) continue;
            for (const [mKey, val] of Object.entries(checksObj)) {
              const cleanKey = mKey.trim().slice(0, 32);
              if (!cleanKey || DISALLOWED_OBJECT_KEYS.has(cleanKey)) continue;
              checkoffsToInsert.push({
                userId,
                itemId: insertedItems[i].id,
                monthKey: cleanKey,
                isPaid: Boolean(val),
                actualAmount: null,
              });
            }
          }

          if (checkoffsToInsert.length > 0) {
            const insertedCheckoffs = await tx
              .insert(fixedCheckoffs)
              .values(checkoffsToInsert)
              .returning({ id: fixedCheckoffs.id });
            checkoffIds = insertedCheckoffs.map((c) => c.id);
          }
        }

        let createdBatch = null;
        if (itemIds.length > 0 || addedMonths.length > 0) {
          const [batch] = await tx
            .insert(importBatches)
            .values({
              userId,
              target: 'matrix',
              fileName: cleanFileName,
              cycleId: null,
              summary: `${itemIds.length} matrix item${itemIds.length === 1 ? '' : 's'} imported`,
              importedCount: itemIds.length,
              createdEntryIds: [],
              matrixSnapshot: {
                createdItemIds: itemIds,
                createdCheckoffIds: checkoffIds,
                addedMonths,
              },
            })
            .returning();
          createdBatch = {
            id: batch.id,
            target: 'matrix' as const,
            fileName: batch.fileName,
            cycleId: batch.cycleId,
            summary: batch.summary,
            importedCount: batch.importedCount,
            isUndone: batch.isUndone,
            createdAt: batch.createdAt.toISOString(),
            undoneAt: null,
          };
        }

        return { createdItemIds: itemIds, batchPayload: createdBatch };
      });

      return res.json({ importedCount: createdItemIds.length, target: 'matrix', batch: batchPayload });
    }

    if (target === 'entries' && Array.isArray(rows) && cycleId) {
      if (rows.length > 2500) {
        return res.status(400).json({ error: 'Spreadsheet import exceeds maximum 2,500 rows limit.' });
      }
      const cleanCycleId = parsePositiveInt(cycleId);
      if (!cleanCycleId) return res.status(400).json({ error: 'Invalid target cycle ID' });
      const [cycleRow] = await db
        .select()
        .from(billingCycles)
        .where(and(eq(billingCycles.id, cleanCycleId), eq(billingCycles.userId, userId)));
      if (!cycleRow) return res.status(404).json({ error: 'Target cycle not found' });

      const toInsert: Array<{
        userId: number;
        cycleId: number;
        typeId: number;
        entryKind: string;
        date: string;
        name: string;
        value: number;
        note: string;
      }> = [];

      for (const r of rows) {
        if (!r || typeof r !== 'object') continue;
        const val = Math.round(Number(r.value) * 100) / 100;
        const name = String(r.name || '').trim().slice(0, 120);
        const rawDate = typeof r.date === 'string' ? r.date.trim() : '';
        const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
          ? rawDate
          : cycleRow.startDate;
        if (!name || !Number.isFinite(val) || val <= 0) continue;
        const t = findOrDefaultType(
          typeof r.typeName === 'string' ? r.typeName : undefined,
          typeof r.entryKind === 'string' ? r.entryKind : undefined,
        );
        toInsert.push({
          userId,
          cycleId: cycleRow.id,
          typeId: t.id,
          entryKind: t.kind,
          date,
          name,
          value: val,
          note: String(r.note || '').trim().slice(0, 400),
        });
      }

      let insertedIds: number[] = [];
      let batchPayload = null;
      if (toInsert.length > 0) {
        const result = await db.transaction(async (tx) => {
          const nextEntrySort = await getNextCycleEntrySortOrder(tx, userId, cycleRow.id);
          const inserted = await tx
            .insert(cycleEntries)
            .values(
              toInsert.map((item, idx) => ({
                ...item,
                sortOrder: nextEntrySort + idx,
              })),
            )
            .returning({ id: cycleEntries.id });
          const ids = inserted.map((x) => x.id);

          const [batch] = await tx
            .insert(importBatches)
            .values({
              userId,
              target: 'entries',
              fileName: cleanFileName,
              cycleId: cycleRow.id,
              summary: `${ids.length} entr${ids.length === 1 ? 'y' : 'ies'} imported into ${cycleRow.title}`,
              importedCount: ids.length,
              createdEntryIds: ids,
              matrixSnapshot: null,
            })
            .returning();

          return {
            ids,
            batch: {
              id: batch.id,
              target: 'entries' as const,
              fileName: batch.fileName,
              cycleId: batch.cycleId,
              summary: batch.summary,
              importedCount: batch.importedCount,
              isUndone: batch.isUndone,
              createdAt: batch.createdAt.toISOString(),
              undoneAt: null,
            },
          };
        });
        insertedIds = result.ids;
        batchPayload = result.batch;
      }
      return res.json({ importedCount: insertedIds.length, target: 'entries', batch: batchPayload });
    }

    return res.status(400).json({ error: 'Invalid import payload' });
  } catch (error) {
    console.error('Import error:', error);
    res.status(500).json({ error: 'Failed to import sheet rows' });
  }
});

apiRouter.get('/import/batches', async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    const rows = await db
      .select()
      .from(importBatches)
      .where(eq(importBatches.userId, userId))
      .orderBy(desc(importBatches.createdAt), desc(importBatches.id))
      .limit(15);

    res.json(
      rows.map((b) => ({
        id: b.id,
        target: b.target === 'matrix' ? 'matrix' : 'entries',
        fileName: b.fileName,
        cycleId: b.cycleId,
        summary: b.summary,
        importedCount: b.importedCount,
        isUndone: b.isUndone,
        createdAt: b.createdAt.toISOString(),
        undoneAt: b.undoneAt ? b.undoneAt.toISOString() : null,
      }))
    );
  } catch (error) {
    console.error('List import batches error:', error);
    res.status(500).json({ error: 'Failed to load import history' });
  }
});

apiRouter.post('/import/batches/:batchId/undo', async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    const batchId = parsePositiveInt(req.params.batchId);
    if (!batchId) {
      return res.status(400).json({ error: 'Invalid import batch ID' });
    }

    const [batch] = await db
      .select()
      .from(importBatches)
      .where(and(eq(importBatches.id, batchId), eq(importBatches.userId, userId)));

    if (!batch) {
      return res.status(404).json({ error: 'Import batch not found' });
    }
    if (batch.isUndone) {
      return res.status(409).json({ error: 'This import has already been undone.' });
    }
    if (!isImportUndoAvailable(batch.createdAt)) {
      return res.status(409).json({
        error: `Undo is only available for ${IMPORT_UNDO_WINDOW_DAYS} days after importing.`,
      });
    }

    const { removedCount, updated } = await db.transaction(async (tx) => {
      let count = 0;

      if (batch.target === 'entries') {
        const entryIds = Array.isArray(batch.createdEntryIds) ? batch.createdEntryIds : [];
        if (entryIds.length > 0) {
          const deleted = await tx
            .delete(cycleEntries)
            .where(and(eq(cycleEntries.userId, userId), inArray(cycleEntries.id, entryIds)))
            .returning({ id: cycleEntries.id });
          count = deleted.length;
        }
      } else if (batch.target === 'matrix') {
        const snap = batch.matrixSnapshot;
        if (snap?.createdCheckoffIds?.length) {
          await tx
            .delete(fixedCheckoffs)
            .where(and(eq(fixedCheckoffs.userId, userId), inArray(fixedCheckoffs.id, snap.createdCheckoffIds)));
        }
        if (snap?.createdItemIds?.length) {
          const deletedItems = await tx
            .delete(fixedMatrixItems)
            .where(and(eq(fixedMatrixItems.userId, userId), inArray(fixedMatrixItems.id, snap.createdItemIds)))
            .returning({ id: fixedMatrixItems.id });
          count = deletedItems.length;
        }
        if (snap?.addedMonths?.length) {
          const prefs = await getUserPrefs(userId);
          const remainingCheckoffs = await tx
            .select({ monthKey: fixedCheckoffs.monthKey })
            .from(fixedCheckoffs)
            .where(eq(fixedCheckoffs.userId, userId));
          const usedMonths = new Set(remainingCheckoffs.map((c) => c.monthKey));
          const addedSet = new Set(
            snap.addedMonths.filter((m) => !usedMonths.has(m))
          );
          const nextMonths = prefs.activeMonths.filter((m) => !addedSet.has(m));
          await tx
            .update(userPreferences)
            .set({ activeMonths: nextMonths, updatedAt: new Date() })
            .where(eq(userPreferences.userId, userId));
        }
      }

      const [batchRow] = await tx
        .update(importBatches)
        .set({ isUndone: true, undoneAt: new Date() })
        .where(and(eq(importBatches.id, batchId), eq(importBatches.userId, userId)))
        .returning();

      return { removedCount: count, updated: batchRow };
    });

    res.json({
      ok: true,
      target: batch.target,
      removedCount,
      batch: {
        id: updated.id,
        target: updated.target === 'matrix' ? 'matrix' : 'entries',
        fileName: updated.fileName,
        cycleId: updated.cycleId,
        summary: updated.summary,
        importedCount: updated.importedCount,
        isUndone: updated.isUndone,
        createdAt: updated.createdAt.toISOString(),
        undoneAt: updated.undoneAt ? updated.undoneAt.toISOString() : null,
      },
    });
  } catch (error) {
    console.error('Undo import error:', error);
    res.status(500).json({ error: 'Failed to undo import batch' });
  }
});

// Matrix endpoints
apiRouter.get('/matrix', async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    const prefs = await getUserPrefs(userId);
    const matrix = await loadMatrixForUser(userId, prefs.activeMonths);
    res.json(matrix);
  } catch (error) {
    console.error('Matrix fetch error:', error);
    res.status(500).json({ error: 'Failed to load matrix' });
  }
});

apiRouter.post('/matrix', async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    const { name, plannedValue, typeId } = req.body || {};
    const cleanTypeId = parsePositiveInt(typeId);
    const cleanName = typeof name === 'string' ? name.trim().slice(0, 120) : '';
    const numVal = Math.round(Number(plannedValue) * 100) / 100;
    if (!cleanName || !cleanTypeId || !Number.isFinite(numVal) || numVal <= 0) {
      return res.status(400).json({ error: 'Item name, type, and positive planned value are required.' });
    }
    const [typeRow] = await db
      .select()
      .from(customTypes)
      .where(and(eq(customTypes.id, cleanTypeId), eq(customTypes.userId, userId)));
    if (!typeRow) return res.status(400).json({ error: 'Type not found' });

    const nextMatrixSort = await getNextMatrixSortOrder(db, userId);

    const [created] = await db
      .insert(fixedMatrixItems)
      .values({
        userId,
        typeId: typeRow.id,
        name: cleanName,
        plannedValue: numVal,
        isActive: true,
        sortOrder: nextMatrixSort,
      })
      .returning();

    res.status(201).json(created);
  } catch (error) {
    console.error('Create matrix item error:', error);
    res.status(500).json({ error: 'Failed to add matrix item' });
  }
});

apiRouter.patch('/matrix/reorder', async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    const orderedIds = sanitizeOrderedIds(req.body?.itemIds);
    if (orderedIds.length === 0) {
      return res.status(400).json({ error: 'Valid itemIds array is required.' });
    }

    await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: fixedMatrixItems.id })
        .from(fixedMatrixItems)
        .where(eq(fixedMatrixItems.userId, userId))
        .orderBy(asc(fixedMatrixItems.sortOrder), asc(fixedMatrixItems.id));

      const finalOrder = computeSlotPreservingOrder(
        existing.map((m) => m.id),
        orderedIds,
      );

      await Promise.all(
        finalOrder.map((id, idx) =>
          tx
            .update(fixedMatrixItems)
            .set({ sortOrder: idx + 1 })
            .where(and(eq(fixedMatrixItems.id, id), eq(fixedMatrixItems.userId, userId))),
        ),
      );
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('Reorder matrix error:', error);
    res.status(500).json({ error: 'Failed to save matrix row order' });
  }
});

apiRouter.patch('/matrix/:itemId', async (req: AuthRequest, res) => {
  try {
    const itemId = parsePositiveInt(req.params.itemId);
    if (!itemId) return res.status(400).json({ error: 'Invalid matrix item ID' });
    const userId = getWorkspaceUserId(req);
    const { name, plannedValue, isActive, typeId } = req.body || {};

    const [existing] = await db
      .select()
      .from(fixedMatrixItems)
      .where(and(eq(fixedMatrixItems.id, itemId), eq(fixedMatrixItems.userId, userId)));
    if (!existing) return res.status(404).json({ error: 'Matrix item not found' });

    let nextTypeId = existing.typeId;
    if (typeId !== undefined) {
      const cleanTypeId = parsePositiveInt(typeId);
      if (!cleanTypeId) return res.status(400).json({ error: 'Invalid category type' });
      const [typeRow] = await db
        .select({ id: customTypes.id })
        .from(customTypes)
        .where(and(eq(customTypes.id, cleanTypeId), eq(customTypes.userId, userId)));
      if (!typeRow) return res.status(400).json({ error: 'Selected category type not found' });
      nextTypeId = typeRow.id;
    }

    const [updated] = await db
      .update(fixedMatrixItems)
      .set({
        name: typeof name === 'string' && name.trim() ? name.trim().slice(0, 120) : existing.name,
        plannedValue:
          plannedValue !== undefined && Number.isFinite(Number(plannedValue)) && Number(plannedValue) > 0
            ? Math.round(Number(plannedValue) * 100) / 100
            : existing.plannedValue,
        isActive: typeof isActive === 'boolean' ? isActive : existing.isActive,
        typeId: nextTypeId,
      })
      .where(and(eq(fixedMatrixItems.id, itemId), eq(fixedMatrixItems.userId, userId)))
      .returning();

    res.json(updated);
  } catch (error) {
    console.error('Update matrix item error:', error);
    res.status(500).json({ error: 'Failed to update matrix item' });
  }
});

apiRouter.delete('/matrix/:itemId', async (req: AuthRequest, res) => {
  try {
    const itemId = parsePositiveInt(req.params.itemId);
    if (!itemId) return res.status(400).json({ error: 'Invalid matrix item ID' });
    const deleted = await db
      .delete(fixedMatrixItems)
      .where(and(eq(fixedMatrixItems.id, itemId), eq(fixedMatrixItems.userId, getWorkspaceUserId(req))))
      .returning();
    if (!deleted[0]) return res.status(404).json({ error: 'Matrix item not found' });
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete matrix item error:', error);
    res.status(500).json({ error: 'Failed to delete matrix item' });
  }
});

apiRouter.post('/matrix/bulk-delete', async (req: AuthRequest, res) => {
  try {
    const rawIds: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids: number[] = Array.from(
      new Set<number>(
        rawIds
          .map((id) => Number(id))
          .filter((id): id is number => Number.isInteger(id) && id > 0),
      ),
    ).slice(0, 1000);
    if (ids.length === 0) {
      return res.status(400).json({ error: 'At least one valid matrix item ID is required.' });
    }
    const deleted = await db
      .delete(fixedMatrixItems)
      .where(and(eq(fixedMatrixItems.userId, getWorkspaceUserId(req)), inArray(fixedMatrixItems.id, ids)))
      .returning({ id: fixedMatrixItems.id });
    res.json({ ok: true, deletedCount: deleted.length });
  } catch (error) {
    console.error('Bulk delete matrix items error:', error);
    res.status(500).json({ error: 'Failed to delete selected matrix items' });
  }
});

apiRouter.delete("/matrix/months/:monthKey", async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    const monthKey = decodeURIComponent(req.params.monthKey).trim().slice(0, 32);
    if (!monthKey) return res.status(400).json({ error: 'Invalid month key' });

    const [prefs] = await db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, userId));

    if (!prefs) {
      return res.status(404).json({ error: "Preferences not found" });
    }

    const next = (prefs.activeMonths ?? []).filter((m) => m !== monthKey);
    await db.transaction(async (tx) => {
      await tx
        .update(userPreferences)
        .set({ activeMonths: next, updatedAt: new Date() })
        .where(eq(userPreferences.userId, userId));

      await tx
        .delete(fixedCheckoffs)
        .where(
          and(
            eq(fixedCheckoffs.userId, userId),
            eq(fixedCheckoffs.monthKey, monthKey),
          ),
        );
    });

    res.json({ ok: true, activeMonths: next });
  } catch (error) {
    console.error("Remove month error:", error);
    res.status(500).json({ error: "Failed to remove month column" });
  }
});

apiRouter.patch('/matrix/:itemId/checkoff/:monthKey', async (req: AuthRequest, res) => {
  try {
    const itemId = parsePositiveInt(req.params.itemId);
    if (!itemId) return res.status(400).json({ error: 'Invalid matrix item ID' });
    const monthKey = decodeURIComponent(req.params.monthKey).trim().slice(0, 32);
    if (!monthKey) return res.status(400).json({ error: 'Invalid month key' });
    const userId = getWorkspaceUserId(req);
    const { isPaid, actualAmount, isSkipped } = req.body || {};

    const [item] = await db
      .select()
      .from(fixedMatrixItems)
      .where(and(eq(fixedMatrixItems.id, itemId), eq(fixedMatrixItems.userId, userId)));
    if (!item) return res.status(404).json({ error: 'Matrix item not found' });

    const skippedFlag = Boolean(isSkipped);
    const paidFlag = skippedFlag ? false : Boolean(isPaid);
    const parsedActual =
      skippedFlag || actualAmount === null || actualAmount === undefined || actualAmount === ''
        ? null
        : Number(actualAmount);
    const safeActual =
      parsedActual !== null && Number.isFinite(parsedActual) && parsedActual >= 0
        ? Math.round(parsedActual * 100) / 100
        : null;

    const [upserted] = await db
      .insert(fixedCheckoffs)
      .values({
        userId,
        itemId,
        monthKey,
        isPaid: paidFlag,
        isSkipped: skippedFlag,
        actualAmount: safeActual,
      })
      .onConflictDoUpdate({
        target: [fixedCheckoffs.itemId, fixedCheckoffs.monthKey],
        set: {
          isPaid: paidFlag,
          isSkipped: skippedFlag,
          actualAmount: safeActual,
        },
      })
      .returning();

    res.json(upserted);
  } catch (error) {
    console.error('Checkoff toggle error:', error);
    res.status(500).json({ error: 'Failed to update checkoff status' });
  }
});

apiRouter.post('/matrix/months', async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    const { monthKey } = req.body || {};
    const prefs = await getUserPrefs(userId);

    let nextMonth = typeof monthKey === 'string' && monthKey.trim() ? monthKey.trim().slice(0, 32) : '';
    if (!nextMonth) {
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const last = prefs.activeMonths[prefs.activeMonths.length - 1] || 'Dec -2026';
      const match = last.match(/^([A-Za-z]{3})\s*-?\s*(\d{4})$/);
      if (match) {
        const idx = monthNames.findIndex((m) => m.toLowerCase() === match[1].toLowerCase());
        const year = Number(match[2]);
        const nextIdx = (idx + 1) % 12;
        const nextYear = idx === 11 ? year + 1 : year;
        nextMonth = `${monthNames[nextIdx]} -${nextYear}`;
      } else {
        nextMonth = 'Jan -2027';
      }
    }

    if (prefs.activeMonths.includes(nextMonth)) {
      return res.json({ activeMonths: prefs.activeMonths });
    }
    if (prefs.activeMonths.length >= 120) {
      return res.status(400).json({ error: 'Maximum number of active month columns reached.' });
    }

    const updatedMonths = [...prefs.activeMonths, nextMonth];
    await db
      .update(userPreferences)
      .set({ activeMonths: updatedMonths, updatedAt: new Date() })
      .where(eq(userPreferences.userId, userId));

    res.json({ activeMonths: updatedMonths });
  } catch (error) {
    console.error('Add month error:', error);
    res.status(500).json({ error: 'Failed to add month column' });
  }
});

// Custom Types CRUD
apiRouter.get('/types', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(customTypes)
      .where(eq(customTypes.userId, getWorkspaceUserId(req)))
      .orderBy(asc(customTypes.sortOrder), asc(customTypes.id));
    res.json(rows);
  } catch (error) {
    console.error('Types fetch error:', error);
    res.status(500).json({ error: 'Failed to fetch types' });
  }
});

apiRouter.post('/types', async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    const { kind, name, color, icon, budgetBucket } = req.body || {};
    const cleanName = typeof name === 'string' ? name.trim().slice(0, 80) : '';
    if (!cleanName || !['INCOME', 'EXPENSE', 'SAVINGS'].includes(kind)) {
      return res.status(400).json({ error: 'Valid name and nature (INCOME/EXPENSE/SAVINGS) are required.' });
    }
    const existing = await db
      .select({ id: customTypes.id })
      .from(customTypes)
      .where(eq(customTypes.userId, userId));

    const validBucket =
      budgetBucket === 'NEEDS' || budgetBucket === 'WANTS' || budgetBucket === 'SAVINGS_DEBT'
        ? budgetBucket
        : kind === 'SAVINGS'
          ? 'SAVINGS_DEBT'
          : null;

    const [created] = await db
      .insert(customTypes)
      .values({
        userId,
        kind,
        name: cleanName,
        color: typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#3b82f6',
        icon: typeof icon === 'string' && icon.trim() ? icon.trim().slice(0, 40) : 'Tag',
        sortOrder: existing.length + 1,
        isActive: true,
        budgetBucket: validBucket,
      })
      .returning();

    res.status(201).json(created);
  } catch (error) {
    console.error('Create type error:', error);
    res.status(500).json({ error: 'Failed to create type' });
  }
});

apiRouter.patch('/types/:id', async (req: AuthRequest, res) => {
  try {
    const typeId = parsePositiveInt(req.params.id);
    if (!typeId) return res.status(400).json({ error: 'Invalid type ID' });
    const userId = getWorkspaceUserId(req);
    const { name, color, icon, kind, sortOrder, isActive, budgetBucket } = req.body || {};

    const [existing] = await db
      .select()
      .from(customTypes)
      .where(and(eq(customTypes.id, typeId), eq(customTypes.userId, userId)));
    if (!existing) return res.status(404).json({ error: 'Type not found' });

    const nextBucket =
      budgetBucket === null
        ? null
        : budgetBucket === 'NEEDS' || budgetBucket === 'WANTS' || budgetBucket === 'SAVINGS_DEBT'
          ? budgetBucket
          : existing.budgetBucket;

    const nextSortOrder =
      typeof sortOrder === 'number' && Number.isInteger(sortOrder) && sortOrder >= 0 && sortOrder <= 10000
        ? sortOrder
        : existing.sortOrder;

    const systemDebt = isAnyDebtType({
      kind: existing.kind as 'INCOME' | 'EXPENSE' | 'SAVINGS',
      name: existing.name,
    });

    const updated = await db.transaction(async (tx) => {
      const nextKind = systemDebt
        ? existing.kind
        : ['INCOME', 'EXPENSE', 'SAVINGS'].includes(kind)
          ? kind
          : existing.kind;
      const nextName = systemDebt
        ? existing.name
        : typeof name === 'string' && name.trim()
          ? name.trim().slice(0, 80)
          : existing.name;

      const [row] = await tx
        .update(customTypes)
        .set({
          name: nextName,
          color: typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : existing.color,
          icon: typeof icon === 'string' && icon.trim() ? icon.trim().slice(0, 40) : existing.icon,
          kind: nextKind,
          sortOrder: nextSortOrder,
          isActive: typeof isActive === 'boolean' ? isActive : existing.isActive,
          budgetBucket: nextBucket,
        })
        .where(and(eq(customTypes.id, typeId), eq(customTypes.userId, userId)))
        .returning();

      if (!systemDebt && kind && ['INCOME', 'EXPENSE', 'SAVINGS'].includes(kind) && kind !== existing.kind) {
        await tx
          .update(cycleEntries)
          .set({ entryKind: kind })
          .where(and(eq(cycleEntries.typeId, typeId), eq(cycleEntries.userId, userId)));
      }

      return row;
    });

    res.json(updated);
  } catch (error) {
    console.error('Update type error:', error);
    res.status(500).json({ error: 'Failed to update type' });
  }
});

apiRouter.delete('/types/:id', async (req: AuthRequest, res) => {
  try {
    const typeId = parsePositiveInt(req.params.id);
    if (!typeId) return res.status(400).json({ error: 'Invalid type ID' });
    const userId = getWorkspaceUserId(req);

    const [usedInEntries, usedInMatrix, usedInTodos, usedInSchedules] = await Promise.all([
      db
        .select({ id: cycleEntries.id })
        .from(cycleEntries)
        .where(and(eq(cycleEntries.typeId, typeId), eq(cycleEntries.userId, userId)))
        .limit(1),
      db
        .select({ id: fixedMatrixItems.id })
        .from(fixedMatrixItems)
        .where(and(eq(fixedMatrixItems.typeId, typeId), eq(fixedMatrixItems.userId, userId)))
        .limit(1),
      db
        .select({ id: todoItems.id })
        .from(todoItems)
        .where(and(eq(todoItems.typeId, typeId), eq(todoItems.userId, userId)))
        .limit(1),
      db
        .select({ id: todoSchedules.id })
        .from(todoSchedules)
        .where(and(eq(todoSchedules.typeId, typeId), eq(todoSchedules.userId, userId)))
        .limit(1),
    ]);

    if (
      usedInEntries.length > 0 ||
      usedInMatrix.length > 0 ||
      usedInTodos.length > 0 ||
      usedInSchedules.length > 0
    ) {
      return res.status(409).json({
        error: 'This type is currently used by ledger entries, matrix items, or scheduled To-Do items.',
      });
    }

    const deleted = await db
      .delete(customTypes)
      .where(and(eq(customTypes.id, typeId), eq(customTypes.userId, userId)))
      .returning({ id: customTypes.id });
    if (!deleted[0]) return res.status(404).json({ error: 'Type not found' });
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete type error:', error);
    res.status(500).json({ error: 'Failed to delete type' });
  }
});

// Preferences
apiRouter.patch('/preferences', async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    const current = await getUserPrefs(userId);
    const body = req.body || {};

    const nextCountry =
      typeof body.country === 'string' && body.country.trim()
        ? body.country.trim().slice(0, 80)
        : current.country;
    const nextTimezone =
      typeof body.timezone === 'string' && body.timezone.trim() && isValidTimeZone(body.timezone.trim())
        ? body.timezone.trim().slice(0, 64)
        : current.timezone;
    const nextActiveMonths = sanitizeActiveMonthsList(body.activeMonths) ?? current.activeMonths;

    const [updated] = await db
      .update(userPreferences)
      .set({
        theme: ['dark', 'light', 'system'].includes(body.theme) ? body.theme : current.theme,
        accentColor:
          typeof body.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.accentColor)
            ? body.accentColor
            : current.accentColor,
        currencyCode:
          typeof body.currencyCode === 'string' && body.currencyCode.trim()
            ? body.currencyCode.trim().slice(0, 8)
            : current.currencyCode,
        currencySymbol:
          typeof body.currencySymbol === 'string' && body.currencySymbol.trim()
            ? body.currencySymbol.trim().slice(0, 8)
            : current.currencySymbol,
        currencyPlacement: ['prefix', 'suffix'].includes(body.currencyPlacement)
          ? body.currencyPlacement
          : current.currencyPlacement,
        decimalPlaces: body.decimalPlaces === 0 || body.decimalPlaces === 2 ? body.decimalPlaces : current.decimalPlaces,
        dateFormat: ['yyyy-MMM-dd', 'dd/MM/yyyy', 'yyyy-MM-dd', 'MMM d, yyyy'].includes(body.dateFormat)
          ? body.dateFormat
          : current.dateFormat,
        matrixDateFormat: ['MMM -yyyy', 'MM/yyyy'].includes(body.matrixDateFormat)
          ? body.matrixDateFormat
          : current.matrixDateFormat,
        country: nextCountry,
        timezone: nextTimezone,
        includeSavingsInPace:
          typeof body.includeSavingsInPace === 'boolean'
            ? body.includeSavingsInPace
            : current.includeSavingsInPace,
        hasCompletedTour:
          typeof body.hasCompletedTour === 'boolean'
            ? body.hasCompletedTour
            : current.hasCompletedTour,
        activeMonths: nextActiveMonths,
        updatedAt: new Date(),
      })
      .where(eq(userPreferences.userId, userId))
      .returning();

    res.json(updated);
  } catch (error) {
    console.error('Update preferences error:', error);
    res.status(500).json({ error: 'Failed to save preferences' });
  }
});

// Dashboard Widgets Layout & Customization
apiRouter.get('/widgets', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(dashboardWidgets)
      .where(eq(dashboardWidgets.userId, getWorkspaceUserId(req)))
      .orderBy(asc(dashboardWidgets.sortOrder), asc(dashboardWidgets.id));
    res.json(rows);
  } catch (error) {
    console.error('Widgets fetch error:', error);
    res.status(500).json({ error: 'Failed to load dashboard widgets' });
  }
});

apiRouter.put('/widgets/layout', async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    const { widgets } = req.body || {};
    if (!Array.isArray(widgets) || widgets.length > 100) {
      return res.status(400).json({ error: 'Invalid widgets layout payload' });
    }

    const updated = await db.transaction(async (tx) => {
      const updates: Array<Promise<unknown>> = [];
      for (let i = 0; i < widgets.length; i++) {
        const w = widgets[i];
        const wId = parsePositiveInt(w?.id);
        if (!w || !wId) continue;
        updates.push(
          tx
            .update(dashboardWidgets)
            .set({
              title: typeof w.title === 'string' && w.title.trim() ? w.title.trim().slice(0, 80) : undefined,
              chartType: ['bar', 'stacked_bar', 'line', 'area', 'donut'].includes(w.chartType)
                ? w.chartType
                : undefined,
              colSpan: [1, 2, 3, 4].includes(w.colSpan) ? w.colSpan : undefined,
              sortOrder: i,
              isVisible: typeof w.isVisible === 'boolean' ? w.isVisible : undefined,
              config: w.config && typeof w.config === 'object' ? sanitizeWidgetConfig(w.config) : undefined,
            })
            .where(and(eq(dashboardWidgets.id, wId), eq(dashboardWidgets.userId, userId))),
        );
      }
      if (updates.length > 0) {
        await Promise.all(updates);
      }

      return tx
        .select()
        .from(dashboardWidgets)
        .where(eq(dashboardWidgets.userId, userId))
        .orderBy(asc(dashboardWidgets.sortOrder), asc(dashboardWidgets.id));
    });

    res.json(updated);
  } catch (error) {
    console.error('Save widget layout error:', error);
    res.status(500).json({ error: 'Failed to save widget layout' });
  }
});

const ALLOWED_TABLES = new Set([
  'cycle_entries',
  'billing_cycles',
  'fixed_matrix',
  'financial_plans',
]);
const ALLOWED_AGGS = new Set(['SUM', 'AVG', 'COUNT', 'MIN', 'MAX', 'PCT_OF_INCOME']);
const ALLOWED_GROUPS = new Set(['none', 'type', 'kind', 'date', 'cycle', 'month']);
const ALLOWED_FORMATS = new Set(['currency', 'number', 'percent']);

function sanitizeWidgetConfig(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const safe: Record<string, unknown> = {};

  if (obj.source === 'preset' || obj.source === 'builder') safe.source = obj.source;
  if (typeof obj.metric === 'string') safe.metric = obj.metric.slice(0, 48);
  if (typeof obj.dataset === 'string') safe.dataset = obj.dataset.slice(0, 48);
  if (typeof obj.typeId === 'number' && Number.isFinite(obj.typeId)) safe.typeId = obj.typeId;

  if (typeof obj.table === 'string' && ALLOWED_TABLES.has(obj.table)) safe.table = obj.table;
  if (typeof obj.field === 'string') safe.field = obj.field.replace(/[^a-zA-Z0-9_]/g, '').slice(0, 40);
  if (typeof obj.aggregation === 'string' && ALLOWED_AGGS.has(obj.aggregation)) {
    safe.aggregation = obj.aggregation;
  }
  if (obj.filterKind === 'ALL' || obj.filterKind === 'INCOME' || obj.filterKind === 'EXPENSE' || obj.filterKind === 'SAVINGS') {
    safe.filterKind = obj.filterKind;
  }
  if (obj.filterTypeId === 'ALL' || (typeof obj.filterTypeId === 'number' && Number.isFinite(obj.filterTypeId))) {
    safe.filterTypeId = obj.filterTypeId;
  }
  if (obj.scope === 'ALL_CYCLES' || obj.scope === 'ACTIVE_CYCLE') {
    safe.scope = obj.scope;
  }
  if (typeof obj.groupBy === 'string' && ALLOWED_GROUPS.has(obj.groupBy)) {
    safe.groupBy = obj.groupBy;
  }
  if (typeof obj.valueFormat === 'string' && ALLOWED_FORMATS.has(obj.valueFormat)) {
    safe.valueFormat = obj.valueFormat;
  }
  if (typeof obj.valueColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.valueColor)) {
    safe.valueColor = obj.valueColor;
  }
  if (typeof obj.note === 'string') {
    safe.note = obj.note.trim().slice(0, 160);
  }

  return safe;
}

apiRouter.post('/widgets', async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    const { widgetKey, kind, title, chartType, colSpan, config, page } = req.body || {};
    if (!kind || !title) {
      return res.status(400).json({ error: 'Widget kind and title are required' });
    }
    const targetPage =
      page === 'ledger' || page === 'analytics' || page === 'overview' ? page : 'overview';
    const existing = await db
      .select({ id: dashboardWidgets.id })
      .from(dashboardWidgets)
      .where(and(eq(dashboardWidgets.userId, userId), eq(dashboardWidgets.page, targetPage)));

    const [created] = await db
      .insert(dashboardWidgets)
      .values({
        userId,
        widgetKey:
          typeof widgetKey === 'string' && widgetKey.trim()
            ? widgetKey.trim().slice(0, 64)
            : `custom_${Date.now()}`,
        kind: ['KPI', 'CHART', 'INSIGHTS'].includes(kind) ? kind : 'KPI',
        title: String(title).trim().slice(0, 80),
        chartType: ['bar', 'stacked_bar', 'line', 'area', 'donut'].includes(chartType)
          ? chartType
          : 'bar',
        colSpan: [1, 2, 3, 4].includes(Number(colSpan)) ? Number(colSpan) : 1,
        sortOrder: existing.length,
        isVisible: true,
        page: targetPage,
        isPredefined: false,
        config: sanitizeWidgetConfig(config),
      })
      .returning();

    res.status(201).json(created);
  } catch (error) {
    console.error('Add widget error:', error);
    res.status(500).json({ error: 'Failed to add widget' });
  }
});

apiRouter.patch('/widgets/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid card ID' });
    const userId = getWorkspaceUserId(req);
    const { title, chartType, colSpan, isVisible, config, sortOrder } = req.body || {};

    const [existing] = await db
      .select()
      .from(dashboardWidgets)
      .where(and(eq(dashboardWidgets.id, id), eq(dashboardWidgets.userId, userId)));
    if (!existing) return res.status(404).json({ error: 'Card not found' });

    const nextConfig =
      config && typeof config === 'object'
        ? existing.isPredefined
          ? { ...existing.config, ...sanitizeWidgetConfig(config), source: 'preset', metric: existing.config?.metric, dataset: existing.config?.dataset }
          : sanitizeWidgetConfig(config)
        : existing.config;

    const nextSortOrder =
      typeof sortOrder === 'number' && Number.isInteger(sortOrder) && sortOrder >= 0 && sortOrder <= 10000
        ? sortOrder
        : existing.sortOrder;

    const [updated] = await db
      .update(dashboardWidgets)
      .set({
        title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 80) : existing.title,
        chartType: ['bar', 'stacked_bar', 'line', 'area', 'donut'].includes(chartType)
          ? chartType
          : existing.chartType,
        colSpan: [1, 2, 3, 4].includes(Number(colSpan)) ? Number(colSpan) : existing.colSpan,
        isVisible: typeof isVisible === 'boolean' ? isVisible : existing.isVisible,
        sortOrder: nextSortOrder,
        config: nextConfig,
      })
      .where(and(eq(dashboardWidgets.id, id), eq(dashboardWidgets.userId, userId)))
      .returning();

    res.json(updated);
  } catch (error) {
    console.error('Update widget error:', error);
    res.status(500).json({ error: 'Failed to update card' });
  }
});

apiRouter.delete('/widgets/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid card ID' });
    const userId = getWorkspaceUserId(req);
    const [existing] = await db
      .select()
      .from(dashboardWidgets)
      .where(and(eq(dashboardWidgets.id, id), eq(dashboardWidgets.userId, userId)));
    if (!existing) return res.status(404).json({ error: 'Card not found' });

    const isBuiltIn =
      existing.isPredefined ||
      (!existing.widgetKey.startsWith('custom_') && existing.config?.source !== 'builder');
    if (isBuiltIn) {
      return res.status(403).json({
        error: 'Predefined cards cannot be permanently deleted. Remove them from the page instead.',
      });
    }

    await db
      .delete(dashboardWidgets)
      .where(and(eq(dashboardWidgets.id, id), eq(dashboardWidgets.userId, userId)));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete widget error:', error);
    res.status(500).json({ error: 'Failed to remove widget' });
  }
});

apiRouter.post('/widgets/reset', async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    const page =
      req.body?.page === 'ledger' || req.body?.page === 'analytics' ? req.body.page : 'overview';

    const sourceList =
      page === 'ledger'
        ? PREBUILT_LEDGER_WIDGETS
        : page === 'analytics'
          ? PREBUILT_ANALYTICS_WIDGETS
          : DEFAULT_WIDGETS;

    const inserted = await db.transaction(async (tx) => {
      await tx
        .delete(dashboardWidgets)
        .where(and(eq(dashboardWidgets.userId, userId), eq(dashboardWidgets.page, page)));

      return tx
        .insert(dashboardWidgets)
        .values(
          sourceList.map((w) => ({
            userId,
            widgetKey: w.widgetKey,
            kind: w.kind,
            title: w.title,
            chartType: w.chartType,
            colSpan: w.colSpan,
            sortOrder: w.sortOrder,
            isVisible: w.isVisible,
            page,
            isPredefined: true,
            config: w.config,
          }))
        )
        .returning();
    });
    res.json(inserted);
  } catch (error) {
    console.error('Reset widgets error:', error);
    res.status(500).json({ error: 'Failed to reset widgets' });
  }
});

// Financial Plans CRUD
apiRouter.get('/plans', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(financialPlans)
      .where(eq(financialPlans.userId, getWorkspaceUserId(req)))
      .orderBy(asc(financialPlans.targetDate), asc(financialPlans.id));
    res.json(rows);
  } catch (error) {
    console.error('Plans fetch error:', error);
    res.status(500).json({ error: 'Failed to load financial plans' });
  }
});

apiRouter.post('/plans', async (req: AuthRequest, res) => {
  try {
    const { title, targetAmount, currentAmount, targetDate, color, note } = req.body || {};
    const cleanTitle = typeof title === 'string' ? title.trim().slice(0, 120) : '';
    const targetNum = Math.round(Number(targetAmount) * 100) / 100;
    const currentNum = Math.round(Number(currentAmount || 0) * 100) / 100;
    if (!cleanTitle || !Number.isFinite(targetNum) || targetNum <= 0 || !isValidIsoDate(targetDate)) {
      return res.status(400).json({ error: 'Title, positive target amount, and valid target date are required' });
    }
    const [created] = await db
      .insert(financialPlans)
      .values({
        userId: getWorkspaceUserId(req),
        title: cleanTitle,
        targetAmount: targetNum,
        currentAmount: Number.isFinite(currentNum) && currentNum >= 0 ? currentNum : 0,
        targetDate: targetDate.trim(),
        color: typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#10b981',
        note: typeof note === 'string' ? note.trim().slice(0, 400) : '',
      })
      .returning();
    res.status(201).json(created);
  } catch (error) {
    console.error('Create plan error:', error);
    res.status(500).json({ error: 'Failed to create financial plan' });
  }
});

apiRouter.patch('/plans/:id', async (req: AuthRequest, res) => {
  try {
    const planId = parsePositiveInt(req.params.id);
    if (!planId) return res.status(400).json({ error: 'Invalid financial plan ID' });
    const userId = getWorkspaceUserId(req);
    const { title, targetAmount, currentAmount, targetDate, color, note } = req.body || {};

    const [existing] = await db
      .select()
      .from(financialPlans)
      .where(and(eq(financialPlans.id, planId), eq(financialPlans.userId, userId)));
    if (!existing) return res.status(404).json({ error: 'Financial plan not found' });

    const parsedTarget = targetAmount !== undefined ? Math.round(Number(targetAmount) * 100) / 100 : existing.targetAmount;
    const parsedCurrent = currentAmount !== undefined ? Math.round(Number(currentAmount) * 100) / 100 : existing.currentAmount;
    if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) {
      return res.status(400).json({ error: 'Target amount must be a positive number.' });
    }
    if (!Number.isFinite(parsedCurrent) || parsedCurrent < 0) {
      return res.status(400).json({ error: 'Saved amount must be zero or positive.' });
    }
    if (targetDate !== undefined && !isValidIsoDate(targetDate)) {
      return res.status(400).json({ error: 'Invalid target date' });
    }

    const [updated] = await db
      .update(financialPlans)
      .set({
        title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : existing.title,
        targetAmount: parsedTarget,
        currentAmount: parsedCurrent,
        targetDate: isValidIsoDate(targetDate) ? targetDate.trim() : existing.targetDate,
        color: typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : existing.color,
        note: typeof note === 'string' ? note.trim().slice(0, 400) : existing.note,
      })
      .where(and(eq(financialPlans.id, planId), eq(financialPlans.userId, userId)))
      .returning();

    res.json(updated);
  } catch (error) {
    console.error('Update plan error:', error);
    res.status(500).json({ error: 'Failed to update plan' });
  }
});

apiRouter.delete('/plans/:id', async (req: AuthRequest, res) => {
  try {
    const planId = parsePositiveInt(req.params.id);
    if (!planId) return res.status(400).json({ error: 'Invalid financial plan ID' });
    const deleted = await db
      .delete(financialPlans)
      .where(and(eq(financialPlans.id, planId), eq(financialPlans.userId, getWorkspaceUserId(req))))
      .returning({ id: financialPlans.id });
    if (!deleted[0]) return res.status(404).json({ error: 'Financial plan not found' });
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete plan error:', error);
    res.status(500).json({ error: 'Failed to delete plan' });
  }
});

// Optional sample dataset re-loader
apiRouter.post('/workspace/load-sample', async (req: AuthRequest, res) => {
  try {
    await seedSampleDataset(getWorkspaceUserId(req));
    res.json({ ok: true });
  } catch (error) {
    console.error('Sample load error:', error);
    res.status(500).json({ error: 'Failed to load sample dataset' });
  }
});

// One-time initial Admin & Dev role claim when ADMIN_EMAILS & DEV_EMAILS env vars are unset
apiRouter.post('/roles/claim-initial', async (req: AuthRequest, res) => {
  try {
    const { adminEnvSet, devEnvSet } = getEnvRoleAllowlists();
    if (adminEnvSet || devEnvSet) {
      return res.status(409).json({
        error: 'Role access is managed via environment configuration.',
      });
    }

    const claimed = await db.transaction(async (tx) => {
      const existingClaimed = await tx
        .select({ id: users.id })
        .from(users)
        .where(or(eq(users.isAdminClaimed, true), eq(users.isDevClaimed, true)))
        .limit(1);

      if (existingClaimed.length > 0) {
        return false;
      }

      await tx
        .update(users)
        .set({ isAdminClaimed: true, isDevClaimed: true })
        .where(eq(users.id, req.dbUser!.id));
      return true;
    });

    if (!claimed) {
      markInitialRolesClaimed();
      return res.status(409).json({
        error: 'Initial preview Admin/Dev roles have already been claimed.',
      });
    }

    markInitialRolesClaimed();
    res.json({ ok: true, isAdmin: true, isDev: true });
  } catch (error) {
    console.error('Claim initial roles error:', error);
    res.status(500).json({ error: 'Failed to claim preview roles' });
  }
});

// Admin Portal: Site usage & user details report
apiRouter.get('/admin/report', requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const [allUsers, allCycles, allEntries, allMatrix, allPlans] = await Promise.all([
      db.select().from(users).orderBy(desc(users.createdAt)),
      db.select().from(billingCycles),
      db.select().from(cycleEntries),
      db.select().from(fixedMatrixItems),
      db.select().from(financialPlans),
    ]);

    const { adminEmails, devEmails, adminEnvSet, devEnvSet } = getEnvRoleAllowlists();

    let totalTrackedVolume = 0;
    const userRows: AdminUserReportRow[] = allUsers.map((u) => {
      const uCycles = allCycles.filter((c) => c.userId === u.id);
      const uEntries = allEntries.filter((e) => e.userId === u.id);
      const uMatrix = allMatrix.filter((m) => m.userId === u.id);
      const uPlans = allPlans.filter((p) => p.userId === u.id);

      let totalIncome = 0;
      let totalOutflow = 0;
      let lastActivityDate: string | null = null;

      for (const e of uEntries) {
        if (e.entryKind === 'INCOME') totalIncome += e.value;
        else totalOutflow += e.value;
        if (!lastActivityDate || e.date > lastActivityDate) {
          lastActivityDate = e.date;
        }
      }
      totalTrackedVolume += totalIncome + totalOutflow;

      const emailLower = u.email.trim().toLowerCase();
      return {
        id: u.id,
        name: u.name || u.email.split('@')[0] || 'User',
        email: u.email,
        avatarUrl: u.avatarUrl,
        isAdmin: adminEnvSet ? adminEmails.has(emailLower) : u.isAdminClaimed,
        isDev: devEnvSet ? devEmails.has(emailLower) : u.isDevClaimed,
        isTestAccount: u.isTestAccount,
        cyclesCount: uCycles.length,
        entriesCount: uEntries.length,
        totalIncome: Math.round(totalIncome * 100) / 100,
        totalOutflow: Math.round(totalOutflow * 100) / 100,
        matrixItemsCount: uMatrix.length,
        plansCount: uPlans.length,
        createdAt: u.createdAt.toISOString(),
        lastActivityDate,
      };
    });

    const activeUsers = userRows.filter((u) => u.cyclesCount > 0 || u.entriesCount > 0).length;

    res.json({
      summary: {
        totalUsers: userRows.length,
        activeUsers,
        totalCycles: allCycles.length,
        totalEntries: allEntries.length,
        totalTrackedVolume: Math.round(totalTrackedVolume * 100) / 100,
        totalMatrixItems: allMatrix.length,
        totalPlans: allPlans.length,
      },
      users: userRows,
    });
  } catch (error) {
    console.error('Admin report error:', error);
    res.status(500).json({ error: 'Failed to load site usage report' });
  }
});

// Admin Portal: User-wise full details drill-down
apiRouter.get('/admin/users/:userId/details', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const targetUserId = Number(req.params.userId);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID' });
    }

    const [targetUser] = await db.select().from(users).where(eq(users.id, targetUserId));
    if (!targetUser) {
      return res.status(404).json({ error: 'User not found' });
    }

    const [prefs, types, cycles, entries, plans] = await Promise.all([
      getUserPrefs(targetUserId),
      db
        .select()
        .from(customTypes)
        .where(eq(customTypes.userId, targetUserId))
        .orderBy(asc(customTypes.sortOrder), asc(customTypes.id)),
      db
        .select()
        .from(billingCycles)
        .where(eq(billingCycles.userId, targetUserId))
        .orderBy(desc(billingCycles.startDate), desc(billingCycles.id)),
      db
        .select()
        .from(cycleEntries)
        .where(eq(cycleEntries.userId, targetUserId))
        .orderBy(asc(cycleEntries.sortOrder), desc(cycleEntries.date), desc(cycleEntries.id)),
      db
        .select()
        .from(financialPlans)
        .where(eq(financialPlans.userId, targetUserId))
        .orderBy(asc(financialPlans.targetDate), asc(financialPlans.id)),
    ]);

    const matrix = await loadMatrixForUser(targetUserId, prefs.activeMonths);
    const { adminEmails, devEmails, adminEnvSet, devEnvSet } = getEnvRoleAllowlists();
    const emailLower = targetUser.email.trim().toLowerCase();

    const typeMap = new Map(types.map((t) => [t.id, t]));
    const cycleMap = new Map(cycles.map((c) => [c.id, c]));

    let totalIncome = 0;
    let totalOutflow = 0;
    let totalConsumption = 0;
    let totalSavings = 0;
    let lastActivityDate: string | null = null;

    const cycleStats = new Map<
      number,
      { income: number; outflow: number; consumption: number; savings: number; entriesCount: number }
    >();
    for (const c of cycles) {
      cycleStats.set(c.id, { income: 0, outflow: 0, consumption: 0, savings: 0, entriesCount: 0 });
    }

    for (const e of entries) {
      if (!lastActivityDate || e.date > lastActivityDate) {
        lastActivityDate = e.date;
      }
      const cs = cycleStats.get(e.cycleId);
      if (e.entryKind === 'INCOME') {
        totalIncome += e.value;
        if (cs) cs.income += e.value;
      } else {
        totalOutflow += e.value;
        if (cs) cs.outflow += e.value;
        if (e.entryKind === 'SAVINGS') {
          totalSavings += e.value;
          if (cs) cs.savings += e.value;
        } else {
          totalConsumption += e.value;
          if (cs) cs.consumption += e.value;
        }
      }
      if (cs) cs.entriesCount += 1;
    }

    const round2 = (n: number) => Math.round(n * 100) / 100;

    const payload: AdminUserDetailsPayload = {
      user: {
        id: targetUser.id,
        name: targetUser.name || targetUser.email.split('@')[0] || 'User',
        email: targetUser.email,
        avatarUrl: targetUser.avatarUrl,
        isAdmin: adminEnvSet ? adminEmails.has(emailLower) : targetUser.isAdminClaimed,
        isDev: devEnvSet ? devEmails.has(emailLower) : targetUser.isDevClaimed,
        isTestAccount: targetUser.isTestAccount,
        createdAt: targetUser.createdAt.toISOString(),
        lastActivityDate,
      },
      preferences: prefs,
      summary: {
        totalIncome: round2(totalIncome),
        totalOutflow: round2(totalOutflow),
        totalConsumption: round2(totalConsumption),
        totalSavings: round2(totalSavings),
        netRemaining: round2(totalIncome - totalOutflow),
        cyclesCount: cycles.length,
        entriesCount: entries.length,
        matrixItemsCount: matrix.items.length,
        plansCount: plans.length,
      },
      types: types as CustomTypeItem[],
      cycles: (cycles as BillingCycleItem[]).map((c) => {
        const s = cycleStats.get(c.id) || {
          income: 0,
          outflow: 0,
          consumption: 0,
          savings: 0,
          entriesCount: 0,
        };
        return {
          ...c,
          income: round2(s.income),
          outflow: round2(s.outflow),
          consumption: round2(s.consumption),
          savings: round2(s.savings),
          remaining: round2(s.income - s.outflow),
          entriesCount: s.entriesCount,
        };
      }),
      entries: (entries as CycleEntryItem[]).map((e) => {
        const t = typeMap.get(e.typeId);
        const c = cycleMap.get(e.cycleId);
        return {
          ...e,
          typeName: t?.name || 'Other',
          typeColor: t?.color || '#64748b',
          cycleTitle: c?.title || `Cycle #${e.cycleId}`,
        };
      }),
      matrix,
      plans: plans as FinancialPlanItem[],
    };

    res.json(payload);
  } catch (error) {
    console.error('Admin user details error:', error);
    res.status(500).json({ error: 'Failed to load user details' });
  }
});

// Helper: Ensure at least one isolated QA Test Account exists so Dev tools never touch personal accounts
async function ensureDefaultTestAccount() {
  const existing = await db
    .select()
    .from(users)
    .where(eq(users.isTestAccount, true))
    .orderBy(asc(users.id));
  if (existing.length > 0) {
    await ensureUserWorkspaceSeeded(existing[0].id);
    return existing[0];
  }

  const [created] = await db
    .insert(users)
    .values({
      uid: 'qa_test_account_1',
      email: 'qa-sandbox-1@finpulse.local',
      name: 'QA Test Account 1',
      avatarUrl: '',
      isTestAccount: true,
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: { isTestAccount: true },
    })
    .returning();

  await ensureUserWorkspaceSeeded(created.id);
  return created;
}

async function resolveDevTestAccount(requestedId?: unknown) {
  const parsed = Number(requestedId);
  if (requestedId !== undefined && requestedId !== null && requestedId !== '') {
    if (!Number.isInteger(parsed) || parsed <= 0) {
      return { error: 'Invalid QA test account ID', status: 400 as const, account: null };
    }
    const [row] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, parsed), eq(users.isTestAccount, true)));
    if (!row) {
      return {
        error: 'Forbidden: Only isolated QA test accounts can be modified by Dev tools.',
        status: 403 as const,
        account: null,
      };
    }
    await ensureUserWorkspaceSeeded(row.id);
    return { error: null, status: 200 as const, account: row };
  }
  const fallback = await ensureDefaultTestAccount();
  return { error: null, status: 200 as const, account: fallback };
}

// Developer QA Test Accounts Management
apiRouter.get('/dev/test-accounts', requireDev, async (_req: AuthRequest, res) => {
  try {
    await ensureDefaultTestAccount();
    const testUsers = await db
      .select()
      .from(users)
      .where(eq(users.isTestAccount, true))
      .orderBy(asc(users.id));

    const summaries: DevTestAccountSummary[] = await Promise.all(
      testUsers.map(async (u) => {
        const [cycles, entries, matrixItems, plans] = await Promise.all([
          db.select({ id: billingCycles.id }).from(billingCycles).where(eq(billingCycles.userId, u.id)),
          db
            .select({ entryKind: cycleEntries.entryKind, value: cycleEntries.value })
            .from(cycleEntries)
            .where(eq(cycleEntries.userId, u.id)),
          db.select({ id: fixedMatrixItems.id }).from(fixedMatrixItems).where(eq(fixedMatrixItems.userId, u.id)),
          db.select({ id: financialPlans.id }).from(financialPlans).where(eq(financialPlans.userId, u.id)),
        ]);

        let totalIncome = 0;
        let totalOutflow = 0;
        for (const e of entries) {
          if (e.entryKind === 'INCOME') totalIncome += e.value;
          else totalOutflow += e.value;
        }

        return {
          id: u.id,
          name: u.name || 'QA Test Account',
          email: u.email,
          cyclesCount: cycles.length,
          entriesCount: entries.length,
          matrixItemsCount: matrixItems.length,
          plansCount: plans.length,
          totalIncome: Math.round(totalIncome * 100) / 100,
          totalOutflow: Math.round(totalOutflow * 100) / 100,
          createdAt: u.createdAt.toISOString(),
        };
      })
    );

    res.json({ accounts: summaries });
  } catch (error) {
    console.error('List QA test accounts error:', error);
    res.status(500).json({ error: 'Failed to load QA test accounts' });
  }
});

apiRouter.post('/dev/test-accounts', requireDev, async (req: AuthRequest, res) => {
  try {
    const { name, seedSample } = req.body || {};
    const cleanName =
      typeof name === 'string' && name.trim()
        ? name.trim().slice(0, 60)
        : `QA Test Account ${Date.now().toString().slice(-4)}`;
    const slug =
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 24) || 'sandbox';
    const suffix = Math.random().toString(36).slice(2, 6);

    const [created] = await db
      .insert(users)
      .values({
        uid: `qa_test_${Date.now()}_${suffix}`,
        email: `qa-${slug}-${suffix}@finpulse.local`,
        name: cleanName,
        avatarUrl: '',
        isTestAccount: true,
      })
      .returning();

    await ensureUserWorkspaceSeeded(created.id);

    if (seedSample === false) {
      await db.transaction(async (tx) => {
        await tx.delete(todoItems).where(eq(todoItems.userId, created.id));
        await tx.delete(todoSchedules).where(eq(todoSchedules.userId, created.id));
        await tx.delete(cycleEntries).where(eq(cycleEntries.userId, created.id));
        await tx.delete(billingCycles).where(eq(billingCycles.userId, created.id));
        await tx.delete(fixedCheckoffs).where(eq(fixedCheckoffs.userId, created.id));
        await tx.delete(fixedMatrixItems).where(eq(fixedMatrixItems.userId, created.id));
        await tx.delete(financialPlans).where(eq(financialPlans.userId, created.id));
      });
    }

    res.status(201).json(created);
  } catch (error) {
    console.error('Create QA test account error:', error);
    res.status(500).json({ error: 'Failed to create QA test account' });
  }
});

apiRouter.delete('/dev/test-accounts/:id', requireDev, async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return res.status(400).json({ error: 'Invalid QA test account ID' });
    }
    const deleted = await db
      .delete(users)
      .where(and(eq(users.id, id), eq(users.isTestAccount, true)))
      .returning();
    if (!deleted[0]) {
      return res.status(404).json({ error: 'QA test account not found' });
    }
    invalidateUserSeedCache(id);
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete QA test account error:', error);
    res.status(500).json({ error: 'Failed to delete QA test account' });
  }
});

// Developer Testing & Diagnostics Portal (scoped exclusively to isolated QA Test Accounts)
apiRouter.get('/dev/diagnostics', requireDev, async (req: AuthRequest, res) => {
  try {
    const requestedId = req.query.testUserId ?? req.activeTestAccount?.id;
    const resolved = await resolveDevTestAccount(requestedId);
    if (resolved.error || !resolved.account) {
      return res.status(resolved.status).json({ error: resolved.error || 'Test account unavailable' });
    }
    const targetUser = resolved.account;

    const t0 = Date.now();
    await db.execute(sql`SELECT 1`);
    const dbLatencyMs = Date.now() - t0;

    const [cycles, entries, types, matrixItems, widgets, plans] = await Promise.all([
      db.select({ id: billingCycles.id }).from(billingCycles).where(eq(billingCycles.userId, targetUser.id)),
      db.select({ id: cycleEntries.id }).from(cycleEntries).where(eq(cycleEntries.userId, targetUser.id)),
      db.select({ id: customTypes.id }).from(customTypes).where(eq(customTypes.userId, targetUser.id)),
      db.select({ id: fixedMatrixItems.id }).from(fixedMatrixItems).where(eq(fixedMatrixItems.userId, targetUser.id)),
      db.select({ id: dashboardWidgets.id }).from(dashboardWidgets).where(eq(dashboardWidgets.userId, targetUser.id)),
      db.select({ id: financialPlans.id }).from(financialPlans).where(eq(financialPlans.userId, targetUser.id)),
    ]);

    const { adminEnvSet, devEnvSet } = getEnvRoleAllowlists();

    res.json({
      dbLatencyMs,
      nodeEnv: process.env.NODE_ENV || 'development',
      envRolesActive: { adminEnvSet, devEnvSet },
      targetUserId: targetUser.id,
      targetUserEmail: targetUser.email,
      targetUserName: targetUser.name,
      counts: {
        cycles: cycles.length,
        entries: entries.length,
        customTypes: types.length,
        matrixItems: matrixItems.length,
        widgets: widgets.length,
        plans: plans.length,
      },
    });
  } catch (error) {
    console.error('Dev diagnostics error:', error);
    res.status(500).json({ error: 'Failed to collect diagnostics' });
  }
});

apiRouter.post('/dev/seed-yoy', requireDev, async (req: AuthRequest, res) => {
  try {
    const requestedId = req.body?.testUserId ?? req.activeTestAccount?.id;
    const resolved = await resolveDevTestAccount(requestedId);
    if (resolved.error || !resolved.account) {
      return res.status(resolved.status).json({ error: resolved.error || 'Test account unavailable' });
    }
    const targetUserId = resolved.account.id;

    const userTypes = await db.select().from(customTypes).where(eq(customTypes.userId, targetUserId));
    const incomeType = userTypes.find((t) => t.kind === 'INCOME') || userTypes[0];
    const savingsType = userTypes.find((t) => t.kind === 'SAVINGS') || userTypes[0];
    const foodType =
      userTypes.find((t) => t.name.toLowerCase().includes('food')) ||
      userTypes.find((t) => t.kind === 'EXPENSE') ||
      userTypes[0];
    const housingType =
      userTypes.find((t) => t.name.toLowerCase().includes('housing')) || foodType;

    const historicalTemplates = [
      { title: '2025-Oct-22 to 2025-Nov-23', start: '2025-10-22', end: '2025-11-23', income: 108000, food: 22500, housing: 18500, savings: 15000 },
      { title: '2025-Nov-23 to 2025-Dec-23', start: '2025-11-23', end: '2025-12-23', income: 112000, food: 24200, housing: 19000, savings: 16000 },
    ];

    let createdCycles = 0;
    const existingCycles = await db
      .select()
      .from(billingCycles)
      .where(eq(billingCycles.userId, targetUserId));
    const existingTitles = new Set(existingCycles.map((c) => c.title));

    for (const tpl of historicalTemplates) {
      if (existingTitles.has(tpl.title)) continue;
      const [c] = await db
        .insert(billingCycles)
        .values({
          userId: targetUserId,
          title: tpl.title,
          startDate: tpl.start,
          endDate: tpl.end,
          expectedEnd: tpl.end,
          status: 'CLOSED',
        })
        .returning();

      await db.insert(cycleEntries).values([
        {
          userId: targetUserId,
          cycleId: c.id,
          typeId: incomeType.id,
          entryKind: incomeType.kind,
          date: tpl.start,
          name: 'Historical Payroll (Test)',
          value: tpl.income,
          note: 'Dev YoY test seed',
          sortOrder: 1,
        },
        {
          userId: targetUserId,
          cycleId: c.id,
          typeId: savingsType.id,
          entryKind: savingsType.kind,
          date: tpl.start,
          name: 'Historical Savings (Test)',
          value: tpl.savings,
          note: 'Dev YoY test seed',
          sortOrder: 2,
        },
        {
          userId: targetUserId,
          cycleId: c.id,
          typeId: foodType.id,
          entryKind: foodType.kind,
          date: tpl.start.slice(0, 8) + '28',
          name: 'Historical Groceries (Test)',
          value: tpl.food,
          note: 'Dev YoY test seed',
          sortOrder: 3,
        },
        {
          userId: targetUserId,
          cycleId: c.id,
          typeId: housingType.id,
          entryKind: housingType.kind,
          date: tpl.end,
          name: 'Historical Utilities (Test)',
          value: tpl.housing,
          note: 'Dev YoY test seed',
          sortOrder: 4,
        },
      ]);
      createdCycles++;
    }

    res.json({ ok: true, createdCycles, targetUserId });
  } catch (error) {
    console.error('Dev seed YoY error:', error);
    res.status(500).json({ error: 'Failed to generate test history' });
  }
});

apiRouter.post('/dev/reset-sample', requireDev, async (req: AuthRequest, res) => {
  try {
    const requestedId = req.body?.testUserId ?? req.activeTestAccount?.id;
    const resolved = await resolveDevTestAccount(requestedId);
    if (resolved.error || !resolved.account) {
      return res.status(resolved.status).json({ error: resolved.error || 'Test account unavailable' });
    }
    const targetUserId = resolved.account.id;

    await db.transaction(async (tx) => {
      await tx.delete(cycleEntries).where(eq(cycleEntries.userId, targetUserId));
      await tx.delete(billingCycles).where(eq(billingCycles.userId, targetUserId));
      await tx.delete(fixedCheckoffs).where(eq(fixedCheckoffs.userId, targetUserId));
      await tx.delete(fixedMatrixItems).where(eq(fixedMatrixItems.userId, targetUserId));
    });
    invalidateUserSeedCache(targetUserId);
    await seedSampleDataset(targetUserId);
    res.json({ ok: true, targetUserId });
  } catch (error) {
    console.error('Dev reset sample error:', error);
    res.status(500).json({ error: 'Failed to reset sample dataset' });
  }
});

apiRouter.post('/dev/wipe-data', requireDev, async (req: AuthRequest, res) => {
  try {
    const requestedId = req.body?.testUserId ?? req.activeTestAccount?.id;
    const resolved = await resolveDevTestAccount(requestedId);
    if (resolved.error || !resolved.account) {
      return res.status(resolved.status).json({ error: resolved.error || 'Test account unavailable' });
    }
    const targetUserId = resolved.account.id;

    await db.transaction(async (tx) => {
      await tx.delete(todoItems).where(eq(todoItems.userId, targetUserId));
      await tx.delete(todoSchedules).where(eq(todoSchedules.userId, targetUserId));
      await tx.delete(cycleEntries).where(eq(cycleEntries.userId, targetUserId));
      await tx.delete(billingCycles).where(eq(billingCycles.userId, targetUserId));
      await tx.delete(fixedCheckoffs).where(eq(fixedCheckoffs.userId, targetUserId));
      await tx.delete(fixedMatrixItems).where(eq(fixedMatrixItems.userId, targetUserId));
      await tx.delete(financialPlans).where(eq(financialPlans.userId, targetUserId));
    });
    invalidateUserSeedCache(targetUserId);
    res.json({ ok: true, targetUserId });
  } catch (error) {
    console.error('Dev wipe data error:', error);
    res.status(500).json({ error: 'Failed to wipe test data' });
  }
});

// User Feedback Submission & History
const ALLOWED_FEEDBACK_CATEGORIES = new Set<FeedbackCategory>([
  'BUG',
  'FEATURE',
  'IMPROVEMENT',
  'GENERAL',
]);
const ALLOWED_FEEDBACK_STATUSES = new Set<FeedbackStatus>([
  'NEW',
  'REVIEWED',
  'PLANNED',
  'RESOLVED',
]);

apiRouter.get('/feedback/mine', async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    const rows = await db
      .select()
      .from(userFeedbacks)
      .where(eq(userFeedbacks.userId, userId))
      .orderBy(desc(userFeedbacks.createdAt), desc(userFeedbacks.id));

    const formatted: UserFeedbackItem[] = rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      category: (ALLOWED_FEEDBACK_CATEGORIES.has(r.category as FeedbackCategory)
        ? r.category
        : 'GENERAL') as FeedbackCategory,
      rating: r.rating,
      subject: r.subject,
      message: r.message,
      status: (ALLOWED_FEEDBACK_STATUSES.has(r.status as FeedbackStatus)
        ? r.status
        : 'NEW') as FeedbackStatus,
      adminNote: r.adminNote,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));

    res.json({ feedbacks: formatted });
  } catch (error) {
    console.error('Fetch user feedbacks error:', error);
    res.status(500).json({ error: 'Failed to load your feedback submissions' });
  }
});

apiRouter.post('/feedback', async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    const { category, rating, subject, message } = req.body || {};

    const cleanSubject = typeof subject === 'string' ? subject.trim().slice(0, 120) : '';
    const cleanMessage = typeof message === 'string' ? message.trim().slice(0, 2000) : '';
    if (!cleanSubject || !cleanMessage) {
      return res.status(400).json({ error: 'Subject and message are required.' });
    }

    const cleanCategory: FeedbackCategory = ALLOWED_FEEDBACK_CATEGORIES.has(category)
      ? category
      : 'GENERAL';
    const rawRating = Number(rating);
    const cleanRating =
      Number.isInteger(rawRating) && rawRating >= 1 && rawRating <= 5 ? rawRating : 5;

    const [created] = await db
      .insert(userFeedbacks)
      .values({
        userId,
        category: cleanCategory,
        rating: cleanRating,
        subject: cleanSubject,
        message: cleanMessage,
        status: 'NEW',
        adminNote: '',
      })
      .returning();

    res.status(201).json({
      id: created.id,
      userId: created.userId,
      category: created.category as FeedbackCategory,
      rating: created.rating,
      subject: created.subject,
      message: created.message,
      status: created.status as FeedbackStatus,
      adminNote: created.adminNote,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    });
  } catch (error) {
    console.error('Create feedback error:', error);
    res.status(500).json({ error: 'Failed to submit feedback' });
  }
});

// Admin Portal: User Feedback Management
apiRouter.get('/admin/feedbacks', requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const rows = await db
      .select({
        id: userFeedbacks.id,
        userId: userFeedbacks.userId,
        category: userFeedbacks.category,
        rating: userFeedbacks.rating,
        subject: userFeedbacks.subject,
        message: userFeedbacks.message,
        status: userFeedbacks.status,
        adminNote: userFeedbacks.adminNote,
        createdAt: userFeedbacks.createdAt,
        updatedAt: userFeedbacks.updatedAt,
        userName: users.name,
        userEmail: users.email,
        userAvatarUrl: users.avatarUrl,
      })
      .from(userFeedbacks)
      .leftJoin(users, eq(userFeedbacks.userId, users.id))
      .orderBy(desc(userFeedbacks.createdAt), desc(userFeedbacks.id));

    const formatted: AdminFeedbackRow[] = rows.map((r) => ({
      id: r.id,
      userId: r.userId,
      category: (ALLOWED_FEEDBACK_CATEGORIES.has(r.category as FeedbackCategory)
        ? r.category
        : 'GENERAL') as FeedbackCategory,
      rating: r.rating,
      subject: r.subject,
      message: r.message,
      status: (ALLOWED_FEEDBACK_STATUSES.has(r.status as FeedbackStatus)
        ? r.status
        : 'NEW') as FeedbackStatus,
      adminNote: r.adminNote,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      userName: r.userName || r.userEmail?.split('@')[0] || 'User',
      userEmail: r.userEmail || 'unknown',
      userAvatarUrl: r.userAvatarUrl || '',
    }));

    res.json({ feedbacks: formatted });
  } catch (error) {
    console.error('Admin feedbacks fetch error:', error);
    res.status(500).json({ error: 'Failed to load user feedbacks' });
  }
});

apiRouter.patch('/admin/feedbacks/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid feedback ID' });
    }
    const { status, adminNote } = req.body || {};

    const [existing] = await db
      .select()
      .from(userFeedbacks)
      .where(eq(userFeedbacks.id, id));
    if (!existing) {
      return res.status(404).json({ error: 'Feedback not found' });
    }

    const nextStatus =
      typeof status === 'string' && ALLOWED_FEEDBACK_STATUSES.has(status as FeedbackStatus)
        ? status
        : existing.status;
    const nextAdminNote =
      typeof adminNote === 'string' ? adminNote.trim().slice(0, 1000) : existing.adminNote;

    const [updated] = await db
      .update(userFeedbacks)
      .set({
        status: nextStatus,
        adminNote: nextAdminNote,
        updatedAt: new Date(),
      })
      .where(eq(userFeedbacks.id, id))
      .returning();

    res.json({
      ...updated,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    });
  } catch (error) {
    console.error('Admin update feedback error:', error);
    res.status(500).json({ error: 'Failed to update feedback' });
  }
});

apiRouter.delete('/admin/feedbacks/:id', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid feedback ID' });
    }
    const deleted = await db
      .delete(userFeedbacks)
      .where(eq(userFeedbacks.id, id))
      .returning();
    if (!deleted[0]) {
      return res.status(404).json({ error: 'Feedback not found' });
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('Admin delete feedback error:', error);
    res.status(500).json({ error: 'Failed to delete feedback' });
  }
});

apiRouter.post('/admin/feedbacks/bulk-delete', requireAdmin, async (req: AuthRequest, res) => {
  try {
    const rawIds: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids: number[] = Array.from(
      new Set<number>(
        rawIds
          .map((id) => Number(id))
          .filter((id): id is number => Number.isInteger(id) && id > 0),
      ),
    );
    if (ids.length === 0) {
      return res.status(400).json({ error: 'At least one valid feedback ID is required.' });
    }
    const deleted = await db
      .delete(userFeedbacks)
      .where(inArray(userFeedbacks.id, ids))
      .returning({ id: userFeedbacks.id });
    res.json({ ok: true, deletedCount: deleted.length });
  } catch (error) {
    console.error('Admin bulk delete feedbacks error:', error);
    res.status(500).json({ error: 'Failed to delete selected feedbacks' });
  }
});

// Scheduled To-Do Items & Recurring Schedules (Cycle-coupled + Freeze + Ledger Integration)
apiRouter.get('/todos', async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    await syncRecurringTodosForUserCycles(userId);
    const data = await loadTodosForUser(userId);
    res.json(data);
  } catch (error) {
    console.error('Fetch todos error:', error);
    res.status(500).json({ error: 'Failed to fetch To-Do items' });
  }
});

apiRouter.post('/todos', async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    const {
      name,
      description,
      plannedAmount,
      typeId,
      plannedDate,
      scheduleType,
      frequency,
      customIntervalDays,
      repeatEndDate,
      isFrozen,
      entryMode,
      isDebt,
    } = req.body || {};

    const cleanName = typeof name === 'string' ? name.trim().slice(0, 120) : '';
    const numAmount = Number(plannedAmount);
    if (!cleanName || !Number.isFinite(numAmount) || numAmount <= 0) {
      return res.status(400).json({ error: 'Valid item name and positive amount are required.' });
    }
    if (!isValidIsoDate(plannedDate)) {
      return res.status(400).json({ error: 'Valid expected pay date (YYYY-MM-DD) is required.' });
    }
    const cleanPlannedDate = plannedDate.trim();
    const cleanDesc = typeof description === 'string' ? description.trim().slice(0, 400) : '';
    const cleanFrozen = typeof isFrozen === 'boolean' ? isFrozen : true;

    const debtMode = Boolean(isDebt || entryMode === 'DEBT');
    let typeRow: typeof customTypes.$inferSelect | undefined;
    if (debtMode) {
      const { debtRepaymentType } = await ensureDebtTypesForUser(userId);
      typeRow = debtRepaymentType;
    } else {
      const [found] = await db
        .select()
        .from(customTypes)
        .where(and(eq(customTypes.id, Number(typeId)), eq(customTypes.userId, userId)));
      typeRow = found;
    }
    if (!typeRow) {
      return res.status(400).json({ error: 'Selected category was not found.' });
    }

    const mode: TodoScheduleType = scheduleType === 'REPEAT' ? 'REPEAT' : 'ONCE';
    const userCycles = await db
      .select()
      .from(billingCycles)
      .where(eq(billingCycles.userId, userId));

    if (mode === 'ONCE') {
      const covering = findCoveringCycle(userCycles, cleanPlannedDate);
      const nextTodoSort = await getNextTodoSortOrder(db, userId);

      const [created] = await db
        .insert(todoItems)
        .values({
          userId,
          scheduleId: null,
          cycleId: covering ? covering.id : null,
          typeId: typeRow.id,
          name: cleanName,
          description: cleanDesc,
          plannedDate: cleanPlannedDate,
          plannedAmount: Math.round(numAmount * 100) / 100,
          actualDate: null,
          actualAmount: null,
          isPaid: false,
          isFrozen: cleanFrozen,
          ledgerEntryId: null,
          sortOrder: nextTodoSort,
        })
        .returning();

      return res.status(201).json({ item: created, createdCount: 1 });
    }

    // REPEAT schedule
    const validFreqs = new Set<TodoFrequency>(['DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM']);
    if (!validFreqs.has(frequency)) {
      return res.status(400).json({ error: 'Select a valid repeat frequency.' });
    }
    const freq = frequency as TodoFrequency;
    const intervalNum =
      freq === 'CUSTOM' ? Math.floor(Number(customIntervalDays)) : null;
    if (freq === 'CUSTOM' && (!intervalNum || !Number.isFinite(intervalNum) || intervalNum < 1 || intervalNum > 3650)) {
      return res.status(400).json({ error: 'Custom repeat days must be between 1 and 3650.' });
    }

    let cleanEndDate: string | null = null;
    if (repeatEndDate !== undefined && repeatEndDate !== null && String(repeatEndDate).trim() !== '') {
      if (!isValidIsoDate(repeatEndDate)) {
        return res.status(400).json({ error: 'Repeat end date must be a valid date.' });
      }
      cleanEndDate = String(repeatEndDate).trim();
      if (cleanEndDate < cleanPlannedDate) {
        return res.status(400).json({ error: 'Repeat end date cannot be before the expected pay date.' });
      }
    }

    const [schedule] = await db
      .insert(todoSchedules)
      .values({
        userId,
        typeId: typeRow.id,
        name: cleanName,
        description: cleanDesc,
        plannedAmount: Math.round(numAmount * 100) / 100,
        isFrozen: cleanFrozen,
        startDate: cleanPlannedDate,
        scheduleType: 'REPEAT',
        frequency: freq,
        customIntervalDays: intervalNum,
        repeatEndDate: cleanEndDate,
        excludedDates: [],
        isActive: true,
      })
      .returning();

    const createdCount = await syncRecurringTodosForUserCycles(userId);
    res.status(201).json({ schedule, createdCount });
  } catch (error) {
    console.error('Create todo error:', error);
    res.status(500).json({ error: 'Failed to create To-Do item' });
  }
});

apiRouter.patch('/todos/reorder', async (req: AuthRequest, res) => {
  try {
    const userId = getWorkspaceUserId(req);
    const orderedIds = sanitizeOrderedIds(req.body?.todoIds);
    if (orderedIds.length === 0) {
      return res.status(400).json({ error: 'Valid todoIds array is required.' });
    }

    await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: todoItems.id })
        .from(todoItems)
        .where(eq(todoItems.userId, userId))
        .orderBy(asc(todoItems.sortOrder), asc(todoItems.plannedDate), asc(todoItems.id));

      const finalOrder = computeSlotPreservingOrder(
        existing.map((t) => t.id),
        orderedIds,
      );

      await Promise.all(
        finalOrder.map((id, idx) =>
          tx
            .update(todoItems)
            .set({ sortOrder: idx + 1 })
            .where(and(eq(todoItems.id, id), eq(todoItems.userId, userId))),
        ),
      );
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('Reorder todos error:', error);
    res.status(500).json({ error: 'Failed to save To-Do row order' });
  }
});

apiRouter.patch('/todos/:id', async (req: AuthRequest, res) => {
  try {
    const todoId = Number(req.params.id);
    if (!Number.isInteger(todoId) || todoId <= 0) {
      return res.status(400).json({ error: 'Invalid To-Do item ID' });
    }
    const userId = getWorkspaceUserId(req);

    const [existing] = await db
      .select()
      .from(todoItems)
      .where(and(eq(todoItems.id, todoId), eq(todoItems.userId, userId)));
    if (!existing) {
      return res.status(404).json({ error: 'To-Do item not found' });
    }

    const {
      name,
      description,
      typeId,
      plannedDate,
      plannedAmount,
      actualDate,
      actualAmount,
      isFrozen,
      updateScope,
    } = req.body || {};

    const applyFutureScope =
      updateScope === 'THIS_AND_FUTURE' && existing.scheduleId !== null;

    let nextTypeId = existing.typeId;
    let nextKind: string | null = null;
    if (typeId !== undefined) {
      const [typeRow] = await db
        .select()
        .from(customTypes)
        .where(and(eq(customTypes.id, Number(typeId)), eq(customTypes.userId, userId)));
      if (!typeRow) return res.status(400).json({ error: 'Selected category not found' });
      nextTypeId = typeRow.id;
      nextKind = typeRow.kind;
    } else {
      const [typeRow] = await db
        .select()
        .from(customTypes)
        .where(and(eq(customTypes.id, existing.typeId), eq(customTypes.userId, userId)));
      nextKind = typeRow?.kind || 'EXPENSE';
    }

    const nextName =
      typeof name === 'string' && name.trim() ? name.trim().slice(0, 120) : existing.name;
    const nextDescription =
      typeof description === 'string' ? description.trim().slice(0, 400) : existing.description;

    const nextPlannedDate =
      plannedDate !== undefined && isValidIsoDate(plannedDate)
        ? plannedDate.trim()
        : existing.plannedDate;

    const nextPlannedAmount =
      plannedAmount !== undefined
        ? Math.round(Number(plannedAmount) * 100) / 100
        : existing.plannedAmount;
    if (!Number.isFinite(nextPlannedAmount) || nextPlannedAmount <= 0) {
      return res.status(400).json({ error: 'Amount must be a positive number.' });
    }

    let nextActualDate = existing.actualDate;
    if (actualDate !== undefined) {
      if (actualDate === null || actualDate === '') {
        nextActualDate = existing.isPaid ? existing.actualDate : null;
      } else if (isValidIsoDate(actualDate)) {
        nextActualDate = actualDate.trim();
      } else {
        return res.status(400).json({ error: 'Invalid actual payment date.' });
      }
    }

    let nextActualAmount = existing.actualAmount;
    if (actualAmount !== undefined) {
      if (actualAmount === null || actualAmount === '') {
        nextActualAmount = null;
      } else {
        const parsedActual = Math.round(Number(actualAmount) * 100) / 100;
        if (!Number.isFinite(parsedActual) || parsedActual <= 0) {
          return res.status(400).json({ error: 'Paid amount must be a positive number.' });
        }
        nextActualAmount = parsedActual;
      }
    }

    const nextFrozen = typeof isFrozen === 'boolean' ? isFrozen : existing.isFrozen;

    let nextCycleId = existing.cycleId;
    if (nextPlannedDate !== existing.plannedDate) {
      const userCycles = await db
        .select()
        .from(billingCycles)
        .where(eq(billingCycles.userId, userId));
      const cov = findCoveringCycle(userCycles, nextPlannedDate);
      nextCycleId = cov ? cov.id : null;
    }

    const dateShiftedOnUnpaid =
      !existing.isPaid && nextPlannedDate !== existing.plannedDate;

    if (applyFutureScope && existing.scheduleId !== null) {
      const [parentSched] = await db
        .select()
        .from(todoSchedules)
        .where(
          and(eq(todoSchedules.id, existing.scheduleId), eq(todoSchedules.userId, userId)),
        );

      if (
        dateShiftedOnUnpaid &&
        parentSched?.repeatEndDate &&
        nextPlannedDate > parentSched.repeatEndDate
      ) {
        return res.status(400).json({
          error: 'Expected date cannot be after the schedule repeat end date.',
        });
      }

      const seriesPlannedAmount =
        plannedAmount !== undefined
          ? nextPlannedAmount
          : parentSched?.plannedAmount ?? existing.plannedAmount;
      const noteText = nextDescription ? `[To-Do] ${nextDescription}` : '[To-Do]';

      const updated = await db.transaction(async (tx) => {
        const [selfUpdated] = await tx
          .update(todoItems)
          .set({
            typeId: nextTypeId,
            name: nextName,
            description: nextDescription,
            plannedDate: nextPlannedDate,
            plannedAmount: existing.isPaid ? existing.plannedAmount : nextPlannedAmount,
            actualDate: nextActualDate,
            actualAmount: nextActualAmount,
            isFrozen: nextFrozen,
            cycleId: nextCycleId,
          })
          .where(and(eq(todoItems.id, todoId), eq(todoItems.userId, userId)))
          .returning();

        if (selfUpdated.isPaid && selfUpdated.ledgerEntryId) {
          const entryAmount = selfUpdated.actualAmount ?? selfUpdated.plannedAmount;
          const entryDate = selfUpdated.actualDate || selfUpdated.plannedDate;
          await tx
            .update(cycleEntries)
            .set({
              typeId: selfUpdated.typeId,
              entryKind: nextKind || 'EXPENSE',
              name: selfUpdated.name,
              date: entryDate,
              value: entryAmount,
              note: noteText,
            })
            .where(
              and(
                eq(cycleEntries.id, selfUpdated.ledgerEntryId),
                eq(cycleEntries.userId, userId),
              ),
            );
        }

        const futureSiblings = await tx
          .select()
          .from(todoItems)
          .where(
            and(
              eq(todoItems.userId, userId),
              eq(todoItems.scheduleId, existing.scheduleId!),
              gte(todoItems.plannedDate, existing.plannedDate),
              ne(todoItems.id, todoId),
            ),
          );

        const futurePaidLedgerIds = futureSiblings
          .filter((it) => it.isPaid && typeof it.ledgerEntryId === 'number' && it.ledgerEntryId > 0)
          .map((it) => it.ledgerEntryId as number);
        const futureUnpaidIds = futureSiblings
          .filter((it) => !it.isPaid)
          .map((it) => it.id);
        const futurePaidIds = futureSiblings
          .filter((it) => it.isPaid)
          .map((it) => it.id);

        if (dateShiftedOnUnpaid) {
          if (futureUnpaidIds.length > 0) {
            await tx
              .delete(todoItems)
              .where(and(eq(todoItems.userId, userId), inArray(todoItems.id, futureUnpaidIds)));
          }
          if (futurePaidIds.length > 0) {
            await tx
              .update(todoItems)
              .set({
                typeId: nextTypeId,
                name: nextName,
                description: nextDescription,
                isFrozen: nextFrozen,
              })
              .where(and(eq(todoItems.userId, userId), inArray(todoItems.id, futurePaidIds)));
          }
        } else {
          if (futureUnpaidIds.length > 0) {
            await tx
              .update(todoItems)
              .set({
                typeId: nextTypeId,
                name: nextName,
                description: nextDescription,
                plannedAmount: seriesPlannedAmount,
                isFrozen: nextFrozen,
              })
              .where(and(eq(todoItems.userId, userId), inArray(todoItems.id, futureUnpaidIds)));
          }
          if (futurePaidIds.length > 0) {
            await tx
              .update(todoItems)
              .set({
                typeId: nextTypeId,
                name: nextName,
                description: nextDescription,
                isFrozen: nextFrozen,
              })
              .where(and(eq(todoItems.userId, userId), inArray(todoItems.id, futurePaidIds)));
          }
        }

        if (futurePaidLedgerIds.length > 0) {
          await tx
            .update(cycleEntries)
            .set({
              typeId: nextTypeId,
              entryKind: nextKind || 'EXPENSE',
              name: nextName,
              note: noteText,
            })
            .where(
              and(
                eq(cycleEntries.userId, userId),
                inArray(cycleEntries.id, futurePaidLedgerIds),
              ),
            );
        }

        if (parentSched) {
          await tx
            .update(todoSchedules)
            .set({
              typeId: nextTypeId,
              name: nextName,
              description: nextDescription,
              plannedAmount: seriesPlannedAmount,
              isFrozen: nextFrozen,
              ...(dateShiftedOnUnpaid
                ? {
                    startDate: nextPlannedDate,
                    excludedDates: [],
                  }
                : {}),
            })
            .where(and(eq(todoSchedules.id, parentSched.id), eq(todoSchedules.userId, userId)));
        }

        return selfUpdated;
      });

      if (dateShiftedOnUnpaid) {
        await syncRecurringTodosForUserCycles(userId);
      }

      return res.json(updated);
    }

    // Update ONLY this single occurrence — never modifies todoSchedules or sibling items
    const [updated] = await db
      .update(todoItems)
      .set({
        typeId: nextTypeId,
        name: nextName,
        description: nextDescription,
        plannedDate: nextPlannedDate,
        plannedAmount: nextPlannedAmount,
        actualDate: nextActualDate,
        actualAmount: nextActualAmount,
        isFrozen: nextFrozen,
        cycleId: nextCycleId,
      })
      .where(and(eq(todoItems.id, todoId), eq(todoItems.userId, userId)))
      .returning();

    // Keep linked ledger entry synchronized if paid
    if (updated.isPaid && updated.ledgerEntryId) {
      const entryAmount = updated.actualAmount ?? updated.plannedAmount;
      const entryDate = updated.actualDate || updated.plannedDate;
      const noteText = updated.description ? `[To-Do] ${updated.description}` : '[To-Do]';
      await db
        .update(cycleEntries)
        .set({
          typeId: updated.typeId,
          entryKind: nextKind || 'EXPENSE',
          name: updated.name,
          date: entryDate,
          value: entryAmount,
          note: noteText,
        })
        .where(and(eq(cycleEntries.id, updated.ledgerEntryId), eq(cycleEntries.userId, userId)));
    }

    res.json(updated);
  } catch (error) {
    console.error('Update todo error:', error);
    res.status(500).json({ error: 'Failed to update To-Do item' });
  }
});

apiRouter.patch('/todos/:id/pay', async (req: AuthRequest, res) => {
  try {
    const todoId = Number(req.params.id);
    if (!Number.isInteger(todoId) || todoId <= 0) {
      return res.status(400).json({ error: 'Invalid To-Do item ID' });
    }
    const userId = getWorkspaceUserId(req);
    const { isPaid, actualDate, actualAmount } = req.body || {};
    const payFlag = Boolean(isPaid);

    const [existing] = await db
      .select()
      .from(todoItems)
      .where(and(eq(todoItems.id, todoId), eq(todoItems.userId, userId)));
    if (!existing) {
      return res.status(404).json({ error: 'To-Do item not found' });
    }

    if (!payFlag) {
      // Unpay: delete linked ledger entry and revert display back to plannedDate / plannedAmount
      if (existing.ledgerEntryId) {
        await db
          .delete(cycleEntries)
          .where(and(eq(cycleEntries.id, existing.ledgerEntryId), eq(cycleEntries.userId, userId)));
      }
      const [updated] = await db
        .update(todoItems)
        .set({
          isPaid: false,
          actualDate: null,
          actualAmount: null,
          ledgerEntryId: null,
        })
        .where(and(eq(todoItems.id, todoId), eq(todoItems.userId, userId)))
        .returning();
      return res.json(updated);
    }

    // Pay: record actual payment date & amount and sync into Ledger
    const prefs = await getUserPrefs(userId);
    const resolvedActualDate = isValidIsoDate(actualDate)
      ? actualDate.trim()
      : getTodayIsoInTimezone(prefs.timezone);
    const resolvedActualAmount =
      actualAmount !== undefined && actualAmount !== null && actualAmount !== ''
        ? Math.round(Number(actualAmount) * 100) / 100
        : existing.plannedAmount;

    if (!Number.isFinite(resolvedActualAmount) || resolvedActualAmount <= 0) {
      return res.status(400).json({ error: 'Paid amount must be a positive number.' });
    }

    const [userCycles, [typeRow]] = await Promise.all([
      db.select().from(billingCycles).where(eq(billingCycles.userId, userId)),
      db
        .select()
        .from(customTypes)
        .where(and(eq(customTypes.id, existing.typeId), eq(customTypes.userId, userId))),
    ]);

    if (!typeRow) {
      return res.status(400).json({ error: 'Associated category not found.' });
    }

    const targetCycle =
      findCoveringCycle(userCycles, resolvedActualDate) ||
      (existing.cycleId ? userCycles.find((c) => c.id === existing.cycleId) : null) ||
      userCycles.find((c) => c.status === 'RUNNING') ||
      userCycles[0];

    if (!targetCycle) {
      return res.status(400).json({
        error: 'Create a pay cycle first before marking a scheduled To-Do item paid.',
      });
    }

    const noteText = existing.description ? `[To-Do] ${existing.description}` : '[To-Do]';
    let ledgerEntryId = existing.ledgerEntryId;

    if (ledgerEntryId) {
      const [updatedEntry] = await db
        .update(cycleEntries)
        .set({
          cycleId: targetCycle.id,
          typeId: typeRow.id,
          entryKind: typeRow.kind,
          date: resolvedActualDate,
          name: existing.name,
          value: resolvedActualAmount,
          note: noteText,
        })
        .where(and(eq(cycleEntries.id, ledgerEntryId), eq(cycleEntries.userId, userId)))
        .returning({ id: cycleEntries.id });
      if (!updatedEntry) ledgerEntryId = null;
    }

    if (!ledgerEntryId) {
      const nextEntrySort = await getNextCycleEntrySortOrder(db, userId, targetCycle.id);
      const [insertedEntry] = await db
        .insert(cycleEntries)
        .values({
          userId,
          cycleId: targetCycle.id,
          typeId: typeRow.id,
          entryKind: typeRow.kind,
          date: resolvedActualDate,
          name: existing.name,
          value: resolvedActualAmount,
          note: noteText,
          sortOrder: nextEntrySort,
        })
        .returning({ id: cycleEntries.id });
      ledgerEntryId = insertedEntry.id;
    }

    const [updated] = await db
      .update(todoItems)
      .set({
        isPaid: true,
        actualDate: resolvedActualDate,
        actualAmount: resolvedActualAmount,
        ledgerEntryId,
        cycleId: existing.cycleId ?? targetCycle.id,
      })
      .where(and(eq(todoItems.id, todoId), eq(todoItems.userId, userId)))
      .returning();

    res.json(updated);
  } catch (error) {
    console.error('Pay/unpay todo error:', error);
    res.status(500).json({ error: 'Failed to update To-Do payment status' });
  }
});

apiRouter.delete('/todos/:id', async (req: AuthRequest, res) => {
  try {
    const todoId = Number(req.params.id);
    if (!Number.isInteger(todoId) || todoId <= 0) {
      return res.status(400).json({ error: 'Invalid To-Do item ID' });
    }
    const userId = getWorkspaceUserId(req);

    const [existing] = await db
      .select()
      .from(todoItems)
      .where(and(eq(todoItems.id, todoId), eq(todoItems.userId, userId)));
    if (!existing) {
      return res.status(404).json({ error: 'To-Do item not found' });
    }

    if (existing.ledgerEntryId) {
      await db
        .delete(cycleEntries)
        .where(and(eq(cycleEntries.id, existing.ledgerEntryId), eq(cycleEntries.userId, userId)));
    }

    if (existing.scheduleId) {
      const [sched] = await db
        .select()
        .from(todoSchedules)
        .where(and(eq(todoSchedules.id, existing.scheduleId), eq(todoSchedules.userId, userId)));
      if (sched) {
        const currentExcluded = Array.isArray(sched.excludedDates) ? sched.excludedDates : [];
        if (!currentExcluded.includes(existing.plannedDate)) {
          await db
            .update(todoSchedules)
            .set({ excludedDates: [...currentExcluded, existing.plannedDate] })
            .where(and(eq(todoSchedules.id, sched.id), eq(todoSchedules.userId, userId)));
        }
      }
    }

    await db
      .delete(todoItems)
      .where(and(eq(todoItems.id, todoId), eq(todoItems.userId, userId)));

    res.json({ ok: true });
  } catch (error) {
    console.error('Delete todo error:', error);
    res.status(500).json({ error: 'Failed to delete To-Do item' });
  }
});

apiRouter.patch('/todo-schedules/:id', async (req: AuthRequest, res) => {
  try {
    const scheduleId = Number(req.params.id);
    if (!Number.isInteger(scheduleId) || scheduleId <= 0) {
      return res.status(400).json({ error: 'Invalid schedule ID' });
    }
    const userId = getWorkspaceUserId(req);

    const [existing] = await db
      .select()
      .from(todoSchedules)
      .where(and(eq(todoSchedules.id, scheduleId), eq(todoSchedules.userId, userId)));
    if (!existing) {
      return res.status(404).json({ error: 'Schedule not found' });
    }

    const {
      name,
      description,
      typeId,
      isFrozen,
      startDate,
      frequency,
      customIntervalDays,
      repeatEndDate,
      plannedAmount,
    } = req.body || {};

    if (
      plannedAmount !== undefined &&
      Math.abs(Number(plannedAmount) - existing.plannedAmount) >= 0.01
    ) {
      return res.status(400).json({
        error: 'Amount cannot be edited on a main schedule record.',
      });
    }

    const cleanName = typeof name === 'string' ? name.trim().slice(0, 120) : existing.name;
    if (!cleanName) {
      return res.status(400).json({ error: 'Valid item name is required.' });
    }

    const cleanDesc =
      typeof description === 'string' ? description.trim().slice(0, 400) : existing.description;
    const cleanFrozen = typeof isFrozen === 'boolean' ? isFrozen : existing.isFrozen;

    const targetTypeId = typeId !== undefined ? Number(typeId) : existing.typeId;
    const [typeRow] = await db
      .select()
      .from(customTypes)
      .where(and(eq(customTypes.id, targetTypeId), eq(customTypes.userId, userId)));
    if (!typeRow) {
      return res.status(400).json({ error: 'Selected category was not found.' });
    }

    const nextStartDate =
      startDate !== undefined ? String(startDate).trim() : existing.startDate;
    if (!isValidIsoDate(nextStartDate)) {
      return res.status(400).json({ error: 'Valid start date (YYYY-MM-DD) is required.' });
    }

    const validFreqs = new Set<TodoFrequency>(['DAILY', 'WEEKLY', 'MONTHLY', 'CUSTOM']);
    const nextFreq = (frequency !== undefined ? frequency : existing.frequency) as TodoFrequency;
    if (!validFreqs.has(nextFreq)) {
      return res.status(400).json({ error: 'Select a valid repeat frequency.' });
    }

    const nextInterval =
      nextFreq === 'CUSTOM'
        ? Math.floor(
            Number(
              customIntervalDays !== undefined
                ? customIntervalDays
                : existing.customIntervalDays,
            ),
          )
        : null;
    if (
      nextFreq === 'CUSTOM' &&
      (!nextInterval || !Number.isFinite(nextInterval) || nextInterval < 1 || nextInterval > 3650)
    ) {
      return res.status(400).json({ error: 'Custom repeat days must be between 1 and 3650.' });
    }

    let nextEndDate: string | null = existing.repeatEndDate;
    if (repeatEndDate !== undefined) {
      if (repeatEndDate === null || String(repeatEndDate).trim() === '') {
        nextEndDate = null;
      } else {
        if (!isValidIsoDate(repeatEndDate)) {
          return res.status(400).json({ error: 'Repeat end date must be a valid date.' });
        }
        nextEndDate = String(repeatEndDate).trim();
      }
    }
    if (nextEndDate && nextEndDate < nextStartDate) {
      return res.status(400).json({
        error: 'Repeat end date cannot be before the schedule start date.',
      });
    }

    const cadenceOrStartChanged =
      nextStartDate !== existing.startDate ||
      nextFreq !== existing.frequency ||
      nextInterval !== existing.customIntervalDays;
    const timingChanged =
      cadenceOrStartChanged || nextEndDate !== existing.repeatEndDate;

    const existingExcluded = Array.isArray(existing.excludedDates)
      ? existing.excludedDates
      : [];

    const updatedSchedule = await db.transaction(async (tx) => {
      const [schedRow] = await tx
        .update(todoSchedules)
        .set({
          typeId: typeRow.id,
          name: cleanName,
          description: cleanDesc,
          isFrozen: cleanFrozen,
          startDate: nextStartDate,
          frequency: nextFreq,
          customIntervalDays: nextInterval,
          repeatEndDate: nextEndDate,
          excludedDates: cadenceOrStartChanged ? [] : existingExcluded,
        })
        .where(and(eq(todoSchedules.id, scheduleId), eq(todoSchedules.userId, userId)))
        .returning();

      const scheduleItems = await tx
        .select({ id: todoItems.id, isPaid: todoItems.isPaid, ledgerEntryId: todoItems.ledgerEntryId })
        .from(todoItems)
        .where(and(eq(todoItems.scheduleId, scheduleId), eq(todoItems.userId, userId)));

      await tx
        .update(todoItems)
        .set({
          typeId: typeRow.id,
          name: cleanName,
          description: cleanDesc,
          isFrozen: cleanFrozen,
        })
        .where(and(eq(todoItems.scheduleId, scheduleId), eq(todoItems.userId, userId)));

      const linkedEntryIds = scheduleItems
        .filter((it) => it.isPaid && typeof it.ledgerEntryId === 'number' && it.ledgerEntryId > 0)
        .map((it) => it.ledgerEntryId as number);

      if (linkedEntryIds.length > 0) {
        const noteText = cleanDesc ? `[To-Do] ${cleanDesc}` : '[To-Do]';
        await tx
          .update(cycleEntries)
          .set({
            typeId: typeRow.id,
            entryKind: typeRow.kind,
            name: cleanName,
            note: noteText,
          })
          .where(and(eq(cycleEntries.userId, userId), inArray(cycleEntries.id, linkedEntryIds)));
      }

      if (timingChanged) {
        await tx
          .delete(todoItems)
          .where(
            and(
              eq(todoItems.scheduleId, scheduleId),
              eq(todoItems.userId, userId),
              eq(todoItems.isPaid, false),
            ),
          );
      }

      return schedRow;
    });

    if (timingChanged) {
      await syncRecurringTodosForUserCycles(userId);
    }

    res.json({ schedule: updatedSchedule });
  } catch (error) {
    console.error('Update schedule error:', error);
    res.status(500).json({ error: 'Failed to update main schedule' });
  }
});

apiRouter.delete('/todo-schedules/:id', async (req: AuthRequest, res) => {
  try {
    const scheduleId = Number(req.params.id);
    if (!Number.isInteger(scheduleId) || scheduleId <= 0) {
      return res.status(400).json({ error: 'Invalid schedule ID' });
    }
    const userId = getWorkspaceUserId(req);
    const deleteUnpaid = req.query.deleteUnpaid === 'true';

    const [existing] = await db
      .select()
      .from(todoSchedules)
      .where(and(eq(todoSchedules.id, scheduleId), eq(todoSchedules.userId, userId)));
    if (!existing) {
      return res.status(404).json({ error: 'Schedule not found' });
    }

    if (deleteUnpaid) {
      await db
        .delete(todoItems)
        .where(
          and(
            eq(todoItems.scheduleId, scheduleId),
            eq(todoItems.userId, userId),
            eq(todoItems.isPaid, false),
          ),
        );
    }

    await db
      .update(todoSchedules)
      .set({ isActive: false })
      .where(and(eq(todoSchedules.id, scheduleId), eq(todoSchedules.userId, userId)));

    res.json({ ok: true });
  } catch (error) {
    console.error('Stop schedule error:', error);
    res.status(500).json({ error: 'Failed to stop repeating schedule' });
  }
});
