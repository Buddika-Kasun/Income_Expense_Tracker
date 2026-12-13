import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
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
  userFeedbacks,
  userPreferences,
  users,
} from '../db/schema.ts';
import {
  DEFAULT_WIDGETS,
  PREBUILT_ANALYTICS_WIDGETS,
  PREBUILT_LEDGER_WIDGETS,
  ensureScopedPredefinedWidgets,
  ensureUserWorkspaceSeeded,
  seedSampleDataset,
} from '../db/seed.ts';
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
  MatrixPayload,
  MatrixRowItem,
  UserFeedbackItem,
  UserPreferences,
} from '../shared/types.ts';
import { addOneMonthSameDay, computeCycleAnalytics, computeOverallAnalytics } from './analytics.ts';
import {
  AuthRequest,
  getEnvRoleAllowlists,
  requireAdmin,
  requireAuth,
  requireDev,
} from './auth.ts';

export const apiRouter = Router();

apiRouter.use(requireAuth);

function getWorkspaceUserId(req: AuthRequest): number {
  return req.effectiveUserId ?? req.dbUser!.id;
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
    includeSavingsInPace: p.includeSavingsInPace,
    hasCompletedTour: p.hasCompletedTour,
    activeMonths: Array.isArray(p.activeMonths) ? p.activeMonths : ['Oct -2026', 'Nov -2026', 'Dec -2026'],
  };
}

// Bootstrap / Me
apiRouter.get('/auth/me', async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const workspaceUserId = getWorkspaceUserId(req);
    const cycleIdParam = req.query.cycleId ? Number(req.query.cycleId) : null;

    const [prefs, types, cycles, entries, widgets, plans, recentImportBatches] = await Promise.all([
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
        .orderBy(desc(cycleEntries.date), desc(cycleEntries.id)),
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
    ]);

    const matrix = await loadMatrixForUser(workspaceUserId, prefs.activeMonths);

    const typedCycles = cycles as BillingCycleItem[];
    const typedTypes = types as CustomTypeItem[];
    const typedEntries = entries as CycleEntryItem[];
    const typedPlans = plans as FinancialPlanItem[];

    const insertedScopedWidgets = await ensureScopedPredefinedWidgets(workspaceUserId);

    let finalWidgets = insertedScopedWidgets
      ? await db
          .select()
          .from(dashboardWidgets)
          .where(eq(dashboardWidgets.userId, workspaceUserId))
          .orderBy(asc(dashboardWidgets.sortOrder), asc(dashboardWidgets.id))
      : widgets;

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
        })
      : null;

    const overall = computeOverallAnalytics({
      allCycles: typedCycles,
      allEntries: typedEntries,
      types: typedTypes,
      matrix,
      plans: typedPlans,
    });

    res.json({
      user,
      activeTestAccount: req.activeTestAccount ?? null,
      preferences: prefs,
      types: typedTypes,
      cycles: typedCycles,
      entries: typedEntries,
      matrix,
      widgets: normalizedWidgets,
      plans: typedPlans,
      analytics,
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
    const { title, startDate, endDate, expectedEnd, status } = req.body || {};
    if (!startDate || typeof startDate !== 'string') {
      return res.status(400).json({ error: 'Start date is required.' });
    }
    const cleanStart = String(startDate).slice(0, 10);
    const cycleStatus = status === 'CLOSED' ? 'CLOSED' : 'RUNNING';

    let cleanExpectedEnd =
      typeof expectedEnd === 'string' && /^\d{4}-\d{2}-\d{2}/.test(expectedEnd.trim())
        ? expectedEnd.trim().slice(0, 10)
        : '';
    if (!cleanExpectedEnd) {
      if (cycleStatus === 'CLOSED' && endDate) {
        cleanExpectedEnd = String(endDate).slice(0, 10);
      } else {
        cleanExpectedEnd = addOneMonthSameDay(cleanStart);
      }
    }

    const cleanEnd =
      cycleStatus === 'CLOSED'
        ? String(endDate || cleanExpectedEnd).slice(0, 10)
        : null;

    const cleanTitle =
      typeof title === 'string' && title.trim()
        ? title.trim()
        : cycleStatus === 'CLOSED'
          ? `${cleanStart} to ${cleanEnd}`
          : `${cleanStart} to Current`;

    const [created] = await db
      .insert(billingCycles)
      .values({
        userId: getWorkspaceUserId(req),
        title: cleanTitle,
        startDate: cleanStart,
        expectedEnd: cleanExpectedEnd,
        status: cycleStatus,
        endDate: cleanEnd,
      })
      .returning();
    res.status(201).json(created);
  } catch (error) {
    console.error('Create cycle error:', error);
    res.status(500).json({ error: 'Failed to create billing cycle' });
  }
});

apiRouter.patch('/cycles/:id', async (req: AuthRequest, res) => {
  try {
    const cycleId = Number(req.params.id);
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
    const nextStart =
      typeof startDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(startDate)
        ? startDate.slice(0, 10)
        : existing.startDate;

    const hasExplicitExpected =
      typeof expectedEnd === 'string' && /^\d{4}-\d{2}-\d{2}/.test(expectedEnd.trim());
    let nextExpected = hasExplicitExpected
      ? expectedEnd.trim().slice(0, 10)
      : existing.expectedEnd;

    let nextEnd: string | null = existing.endDate;
    if (nextStatus === 'RUNNING') {
      nextEnd = null;
      if (!hasExplicitExpected) {
        nextExpected = addOneMonthSameDay(nextStart);
      }
    } else {
      nextEnd =
        typeof endDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(endDate)
          ? endDate.slice(0, 10)
          : existing.endDate || nextExpected;
      if (expectedEnd === undefined && nextEnd) {
        nextExpected = nextEnd;
      }
    }

    const nextTitle =
      typeof title === 'string' && title.trim() ? title.trim() : existing.title;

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

    const closeDate = String(endDate || new Date().toISOString().slice(0, 10)).slice(0, 10);

    const resolvedAction: 'CARRY_FORWARD' | 'SAVING' | 'NONE' =
      closingAction === 'SAVING' || closingAction === 'CARRY_FORWARD' || closingAction === 'NONE'
        ? closingAction
        : typeof rolloverBalance === 'number' && rolloverBalance > 0
          ? 'CARRY_FORWARD'
          : 'NONE';

    const userTypes = await db
      .select()
      .from(customTypes)
      .where(eq(customTypes.userId, userId))
      .orderBy(asc(customTypes.sortOrder), asc(customTypes.id));

    if (resolvedAction === 'SAVING') {
      const requestedAmt =
        typeof savingAmount === 'number' && Number.isFinite(savingAmount)
          ? savingAmount
          : typeof rolloverBalance === 'number' && Number.isFinite(rolloverBalance)
            ? rolloverBalance
            : 0;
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
          const [createdType] = await db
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

        await db.insert(cycleEntries).values({
          userId,
          cycleId,
          typeId: targetSavingType.id,
          entryKind: 'SAVINGS',
          date: closeDate,
          name: 'Cycle Closing Savings',
          value: roundedSaving,
          note: `Saved remaining balance on close of ${existing[0].title}`,
        });
      }
    }

    const [updated] = await db
      .update(billingCycles)
      .set({
        status: 'CLOSED',
        endDate: closeDate,
      })
      .where(and(eq(billingCycles.id, cycleId), eq(billingCycles.userId, userId)))
      .returning();

    let createdNext = null;
    if (createNextCycle) {
      const nextStart = closeDate;
      const nextExpectedEnd = addOneMonthSameDay(nextStart);
      const title =
        typeof nextTitle === 'string' && nextTitle.trim()
          ? nextTitle.trim()
          : `${nextStart} to Current`;

      const [nextCycle] = await db
        .insert(billingCycles)
        .values({
          userId,
          title,
          startDate: nextStart,
          expectedEnd: nextExpectedEnd,
          endDate: null,
          status: 'RUNNING',
        })
        .returning();
      createdNext = nextCycle;

      if (
        resolvedAction === 'CARRY_FORWARD' &&
        typeof rolloverBalance === 'number' &&
        rolloverBalance > 0
      ) {
        const incomeType =
          userTypes.find((t) => t.kind === 'INCOME' && t.name === 'Others') ||
          userTypes.find((t) => t.kind === 'INCOME');
        if (incomeType) {
          await db.insert(cycleEntries).values({
            userId,
            cycleId: nextCycle.id,
            typeId: incomeType.id,
            entryKind: 'INCOME',
            date: nextStart,
            name: 'Previous Cycle Rollover',
            value: Math.round(rolloverBalance * 100) / 100,
            note: `Carried forward from ${existing[0].title}`,
          });
        }
      }
    }

    res.json({ closedCycle: updated, nextCycle: createdNext });
  } catch (error) {
    console.error('Close cycle error:', error);
    res.status(500).json({ error: 'Failed to close billing cycle' });
  }
});

apiRouter.delete('/cycles/:id', async (req: AuthRequest, res) => {
  try {
    const cycleId = Number(req.params.id);
    if (!Number.isInteger(cycleId) || cycleId <= 0) {
      return res.status(400).json({ error: 'Invalid cycle ID' });
    }
    const deleted = await db
      .delete(billingCycles)
      .where(and(eq(billingCycles.id, cycleId), eq(billingCycles.userId, getWorkspaceUserId(req))))
      .returning();
    if (!deleted[0]) return res.status(404).json({ error: 'Cycle not found' });
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete cycle error:', error);
    res.status(500).json({ error: 'Failed to delete cycle' });
  }
});

apiRouter.get('/cycles/:id/analytics', async (req: AuthRequest, res) => {
  try {
    const cycleId = Number(req.params.id);
    const userId = getWorkspaceUserId(req);
    const [prefs, types, cycles, entries] = await Promise.all([
      getUserPrefs(userId),
      db.select().from(customTypes).where(eq(customTypes.userId, userId)),
      db.select().from(billingCycles).where(eq(billingCycles.userId, userId)),
      db.select().from(cycleEntries).where(eq(cycleEntries.userId, userId)),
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
    const cycleId = Number(req.params.id);
    const userId = getWorkspaceUserId(req);
    const { typeId, date, name, value, note } = req.body || {};

    const numVal = Number(value);
    if (!typeId || !date || !name || !Number.isFinite(numVal) || numVal <= 0) {
      return res.status(400).json({ error: 'Valid type, date, name, and positive value are required.' });
    }

    const [cycleRow] = await db
      .select()
      .from(billingCycles)
      .where(and(eq(billingCycles.id, cycleId), eq(billingCycles.userId, userId)));
    if (!cycleRow) return res.status(404).json({ error: 'Cycle not found' });

    const [typeRow] = await db
      .select()
      .from(customTypes)
      .where(and(eq(customTypes.id, Number(typeId)), eq(customTypes.userId, userId)));
    if (!typeRow) return res.status(400).json({ error: 'Selected type not found' });

    const [created] = await db
      .insert(cycleEntries)
      .values({
        userId,
        cycleId,
        typeId: typeRow.id,
        entryKind: typeRow.kind,
        date: String(date).slice(0, 10),
        name: String(name).trim(),
        value: numVal,
        note: typeof note === 'string' ? note.trim() : '',
      })
      .returning();

    res.status(201).json(created);
  } catch (error) {
    console.error('Create entry error:', error);
    res.status(500).json({ error: 'Failed to save entry' });
  }
});

apiRouter.patch('/entries/:entryId', async (req: AuthRequest, res) => {
  try {
    const entryId = Number(req.params.entryId);
    const userId = getWorkspaceUserId(req);
    const { typeId, date, name, value, note } = req.body || {};

    const [existing] = await db
      .select()
      .from(cycleEntries)
      .where(and(eq(cycleEntries.id, entryId), eq(cycleEntries.userId, userId)));
    if (!existing) return res.status(404).json({ error: 'Entry not found' });

    let nextTypeId = existing.typeId;
    let nextKind = existing.entryKind;
    if (typeId !== undefined) {
      const [typeRow] = await db
        .select()
        .from(customTypes)
        .where(and(eq(customTypes.id, Number(typeId)), eq(customTypes.userId, userId)));
      if (!typeRow) return res.status(400).json({ error: 'Invalid type' });
      nextTypeId = typeRow.id;
      nextKind = typeRow.kind;
    }

    const nextValue = value !== undefined ? Number(value) : existing.value;
    if (!Number.isFinite(nextValue) || nextValue <= 0) {
      return res.status(400).json({ error: 'Value must be a positive number' });
    }

    const [updated] = await db
      .update(cycleEntries)
      .set({
        typeId: nextTypeId,
        entryKind: nextKind,
        date: date ? String(date).slice(0, 10) : existing.date,
        name: typeof name === 'string' && name.trim() ? name.trim() : existing.name,
        value: nextValue,
        note: typeof note === 'string' ? note.trim() : existing.note,
      })
      .where(and(eq(cycleEntries.id, entryId), eq(cycleEntries.userId, userId)))
      .returning();

    res.json(updated);
  } catch (error) {
    console.error('Update entry error:', error);
    res.status(500).json({ error: 'Failed to update entry' });
  }
});

apiRouter.delete('/entries/:entryId', async (req: AuthRequest, res) => {
  try {
    const entryId = Number(req.params.entryId);
    const deleted = await db
      .delete(cycleEntries)
      .where(and(eq(cycleEntries.id, entryId), eq(cycleEntries.userId, getWorkspaceUserId(req))))
      .returning();
    if (!deleted[0]) return res.status(404).json({ error: 'Entry not found' });
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete entry error:', error);
    res.status(500).json({ error: 'Failed to delete entry' });
  }
});

apiRouter.post('/entries/bulk-delete', async (req: AuthRequest, res) => {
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
      return res.status(400).json({ error: 'At least one valid entry ID is required.' });
    }
    const deleted = await db
      .delete(cycleEntries)
      .where(and(eq(cycleEntries.userId, getWorkspaceUserId(req)), inArray(cycleEntries.id, ids)))
      .returning({ id: cycleEntries.id });
    res.json({ ok: true, deletedCount: deleted.length });
  } catch (error) {
    console.error('Bulk delete entries error:', error);
    res.status(500).json({ error: 'Failed to delete selected entries' });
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
      const prefs = await getUserPrefs(userId);
      const incomingMonths = Array.isArray(months)
        ? months.map((m) => String(m).trim()).filter(Boolean)
        : [];
      const addedMonths = incomingMonths.filter((m) => !prefs.activeMonths.includes(m));
      const mergedMonths = Array.from(new Set([...prefs.activeMonths, ...incomingMonths]));
      await db
        .update(userPreferences)
        .set({ activeMonths: mergedMonths, updatedAt: new Date() })
        .where(eq(userPreferences.userId, userId));

      const createdItemIds: number[] = [];
      const createdCheckoffIds: number[] = [];
      for (let i = 0; i < matrixRows.length; i++) {
        const row = matrixRows[i];
        const name = String(row.name || '').trim();
        const plannedValue = Number(row.plannedValue);
        if (!name || !Number.isFinite(plannedValue) || plannedValue <= 0) continue;

        const t = findOrDefaultType(row.typeName || (name.toLowerCase().includes('saving') ? 'Savings' : 'Housing and Utilities'));
        const [item] = await db
          .insert(fixedMatrixItems)
          .values({
            userId,
            typeId: t.id,
            name,
            plannedValue,
            isActive: true,
            sortOrder: 100 + i,
          })
          .returning();
        createdItemIds.push(item.id);

        if (row.checks && typeof row.checks === 'object') {
          for (const [mKey, val] of Object.entries(row.checks)) {
            const [checkoff] = await db
              .insert(fixedCheckoffs)
              .values({
                userId,
                itemId: item.id,
                monthKey: mKey,
                isPaid: Boolean(val),
                actualAmount: null,
              })
              .returning({ id: fixedCheckoffs.id });
            if (checkoff) createdCheckoffIds.push(checkoff.id);
          }
        }
      }

      let batchPayload = null;
      if (createdItemIds.length > 0 || addedMonths.length > 0) {
        const [batch] = await db
          .insert(importBatches)
          .values({
            userId,
            target: 'matrix',
            fileName: cleanFileName,
            cycleId: null,
            summary: `${createdItemIds.length} matrix item${createdItemIds.length === 1 ? '' : 's'} imported`,
            importedCount: createdItemIds.length,
            createdEntryIds: [],
            matrixSnapshot: {
              createdItemIds,
              createdCheckoffIds,
              addedMonths,
            },
          })
          .returning();
        batchPayload = {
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

      return res.json({ importedCount: createdItemIds.length, target: 'matrix', batch: batchPayload });
    }

    if (target === 'entries' && Array.isArray(rows) && cycleId) {
      const [cycleRow] = await db
        .select()
        .from(billingCycles)
        .where(and(eq(billingCycles.id, Number(cycleId)), eq(billingCycles.userId, userId)));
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
        const val = Number(r.value);
        const name = String(r.name || '').trim();
        const rawDate = typeof r.date === 'string' ? r.date.trim() : '';
        const date = /^\d{4}-\d{2}-\d{2}/.test(rawDate)
          ? rawDate.slice(0, 10)
          : cycleRow.startDate;
        if (!name || !Number.isFinite(val) || val <= 0) continue;
        const t = findOrDefaultType(r.typeName, r.entryKind);
        toInsert.push({
          userId,
          cycleId: cycleRow.id,
          typeId: t.id,
          entryKind: t.kind,
          date,
          name,
          value: val,
          note: String(r.note || '').trim(),
        });
      }

      let insertedIds: number[] = [];
      let batchPayload = null;
      if (toInsert.length > 0) {
        const inserted = await db
          .insert(cycleEntries)
          .values(toInsert)
          .returning({ id: cycleEntries.id });
        insertedIds = inserted.map((x) => x.id);

        const [batch] = await db
          .insert(importBatches)
          .values({
            userId,
            target: 'entries',
            fileName: cleanFileName,
            cycleId: cycleRow.id,
            summary: `${insertedIds.length} entr${insertedIds.length === 1 ? 'y' : 'ies'} imported into ${cycleRow.title}`,
            importedCount: insertedIds.length,
            createdEntryIds: insertedIds,
            matrixSnapshot: null,
          })
          .returning();

        batchPayload = {
          id: batch.id,
          target: 'entries' as const,
          fileName: batch.fileName,
          cycleId: batch.cycleId,
          summary: batch.summary,
          importedCount: batch.importedCount,
          isUndone: batch.isUndone,
          createdAt: batch.createdAt.toISOString(),
          undoneAt: null,
        };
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
    const batchId = Number(req.params.batchId);
    if (!Number.isFinite(batchId)) {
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

    let removedCount = 0;

    if (batch.target === 'entries') {
      const entryIds = Array.isArray(batch.createdEntryIds) ? batch.createdEntryIds : [];
      if (entryIds.length > 0) {
        const deleted = await db
          .delete(cycleEntries)
          .where(and(eq(cycleEntries.userId, userId), inArray(cycleEntries.id, entryIds)))
          .returning({ id: cycleEntries.id });
        removedCount = deleted.length;
      }
    } else if (batch.target === 'matrix') {
      const snap = batch.matrixSnapshot;
      if (snap?.createdCheckoffIds?.length) {
        await db
          .delete(fixedCheckoffs)
          .where(and(eq(fixedCheckoffs.userId, userId), inArray(fixedCheckoffs.id, snap.createdCheckoffIds)));
      }
      if (snap?.createdItemIds?.length) {
        const deletedItems = await db
          .delete(fixedMatrixItems)
          .where(and(eq(fixedMatrixItems.userId, userId), inArray(fixedMatrixItems.id, snap.createdItemIds)))
          .returning({ id: fixedMatrixItems.id });
        removedCount = deletedItems.length;
      }
      if (snap?.addedMonths?.length) {
        const prefs = await getUserPrefs(userId);
        const remainingCheckoffs = await db
          .select({ monthKey: fixedCheckoffs.monthKey })
          .from(fixedCheckoffs)
          .where(eq(fixedCheckoffs.userId, userId));
        const usedMonths = new Set(remainingCheckoffs.map((c) => c.monthKey));
        const addedSet = new Set(
          snap.addedMonths.filter((m) => !usedMonths.has(m))
        );
        const nextMonths = prefs.activeMonths.filter((m) => !addedSet.has(m));
        await db
          .update(userPreferences)
          .set({ activeMonths: nextMonths, updatedAt: new Date() })
          .where(eq(userPreferences.userId, userId));
      }
    }

    const [updated] = await db
      .update(importBatches)
      .set({ isUndone: true, undoneAt: new Date() })
      .where(and(eq(importBatches.id, batchId), eq(importBatches.userId, userId)))
      .returning();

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
    const numVal = Number(plannedValue);
    if (!name || !typeId || !Number.isFinite(numVal) || numVal <= 0) {
      return res.status(400).json({ error: 'Item name, type, and positive planned value are required.' });
    }
    const [typeRow] = await db
      .select()
      .from(customTypes)
      .where(and(eq(customTypes.id, Number(typeId)), eq(customTypes.userId, userId)));
    if (!typeRow) return res.status(400).json({ error: 'Type not found' });

    const existing = await db
      .select()
      .from(fixedMatrixItems)
      .where(eq(fixedMatrixItems.userId, userId));

    const [created] = await db
      .insert(fixedMatrixItems)
      .values({
        userId,
        typeId: typeRow.id,
        name: String(name).trim(),
        plannedValue: numVal,
        isActive: true,
        sortOrder: existing.length + 1,
      })
      .returning();

    res.status(201).json(created);
  } catch (error) {
    console.error('Create matrix item error:', error);
    res.status(500).json({ error: 'Failed to add matrix item' });
  }
});

apiRouter.patch('/matrix/:itemId', async (req: AuthRequest, res) => {
  try {
    const itemId = Number(req.params.itemId);
    const userId = getWorkspaceUserId(req);
    const { name, plannedValue, isActive, typeId } = req.body || {};

    const [existing] = await db
      .select()
      .from(fixedMatrixItems)
      .where(and(eq(fixedMatrixItems.id, itemId), eq(fixedMatrixItems.userId, userId)));
    if (!existing) return res.status(404).json({ error: 'Matrix item not found' });

    const [updated] = await db
      .update(fixedMatrixItems)
      .set({
        name: typeof name === 'string' && name.trim() ? name.trim() : existing.name,
        plannedValue:
          plannedValue !== undefined && Number.isFinite(Number(plannedValue)) && Number(plannedValue) > 0
            ? Number(plannedValue)
            : existing.plannedValue,
        isActive: typeof isActive === 'boolean' ? isActive : existing.isActive,
        typeId: typeId !== undefined ? Number(typeId) : existing.typeId,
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
    const itemId = Number(req.params.itemId);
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
    );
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
    const monthKey = decodeURIComponent(req.params.monthKey);

    const [prefs] = await db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, userId));

    if (!prefs) {
      return res.status(404).json({ error: "Preferences not found" });
    }

    const next = (prefs.activeMonths ?? []).filter((m) => m !== monthKey);
    await db
      .update(userPreferences)
      .set({ activeMonths: next, updatedAt: new Date() })
      .where(eq(userPreferences.userId, userId));

    // Also purge checkoffs for this month so they don't reappear if the
    // month is added back later.
    await db
      .delete(fixedCheckoffs)
      .where(
        and(
          eq(fixedCheckoffs.userId, userId),
          eq(fixedCheckoffs.monthKey, monthKey),
        ),
      );

    res.json({ ok: true, activeMonths: next });
  } catch (error) {
    console.error("Remove month error:", error);
    res.status(500).json({ error: "Failed to remove month column" });
  }
});

apiRouter.patch('/matrix/:itemId/checkoff/:monthKey', async (req: AuthRequest, res) => {
  try {
    const itemId = Number(req.params.itemId);
    const monthKey = decodeURIComponent(req.params.monthKey);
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
      parsedActual !== null && Number.isFinite(parsedActual) ? parsedActual : null;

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

    let nextMonth = typeof monthKey === 'string' && monthKey.trim() ? monthKey.trim() : '';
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
    if (!name || !['INCOME', 'EXPENSE', 'SAVINGS'].includes(kind)) {
      return res.status(400).json({ error: 'Valid name and nature (INCOME/EXPENSE/SAVINGS) are required.' });
    }
    const existing = await db
      .select()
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
        name: String(name).trim(),
        color: typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#3b82f6',
        icon: typeof icon === 'string' && icon.trim() ? icon.trim() : 'Tag',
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
    const typeId = Number(req.params.id);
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

    const [updated] = await db
      .update(customTypes)
      .set({
        name: typeof name === 'string' && name.trim() ? name.trim() : existing.name,
        color: typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : existing.color,
        icon: typeof icon === 'string' && icon.trim() ? icon.trim() : existing.icon,
        kind: ['INCOME', 'EXPENSE', 'SAVINGS'].includes(kind) ? kind : existing.kind,
        sortOrder: typeof sortOrder === 'number' ? sortOrder : existing.sortOrder,
        isActive: typeof isActive === 'boolean' ? isActive : existing.isActive,
        budgetBucket: nextBucket,
      })
      .where(and(eq(customTypes.id, typeId), eq(customTypes.userId, userId)))
      .returning();

    if (kind && kind !== existing.kind) {
      await db
        .update(cycleEntries)
        .set({ entryKind: kind })
        .where(and(eq(cycleEntries.typeId, typeId), eq(cycleEntries.userId, userId)));
    }

    res.json(updated);
  } catch (error) {
    console.error('Update type error:', error);
    res.status(500).json({ error: 'Failed to update type' });
  }
});

apiRouter.delete('/types/:id', async (req: AuthRequest, res) => {
  try {
    const typeId = Number(req.params.id);
    const userId = getWorkspaceUserId(req);

    const usedInEntries = await db
      .select()
      .from(cycleEntries)
      .where(and(eq(cycleEntries.typeId, typeId), eq(cycleEntries.userId, userId)));

    const usedInMatrix = await db
      .select()
      .from(fixedMatrixItems)
      .where(and(eq(fixedMatrixItems.typeId, typeId), eq(fixedMatrixItems.userId, userId)));

    if (usedInEntries.length > 0 || usedInMatrix.length > 0) {
      return res.status(409).json({
        error: 'This type is currently used by ledger entries or matrix items. Reassign or archive it instead.',
      });
    }

    await db
      .delete(customTypes)
      .where(and(eq(customTypes.id, typeId), eq(customTypes.userId, userId)));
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
        includeSavingsInPace:
          typeof body.includeSavingsInPace === 'boolean'
            ? body.includeSavingsInPace
            : current.includeSavingsInPace,
        hasCompletedTour:
          typeof body.hasCompletedTour === 'boolean'
            ? body.hasCompletedTour
            : current.hasCompletedTour,
        activeMonths: Array.isArray(body.activeMonths) ? body.activeMonths : current.activeMonths,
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
    if (!Array.isArray(widgets)) {
      return res.status(400).json({ error: 'Invalid widgets layout payload' });
    }

    for (let i = 0; i < widgets.length; i++) {
      const w = widgets[i];
      if (!w || typeof w.id !== 'number') continue;
      await db
        .update(dashboardWidgets)
        .set({
          title: typeof w.title === 'string' && w.title.trim() ? w.title.trim() : undefined,
          chartType: ['bar', 'stacked_bar', 'line', 'area', 'donut'].includes(w.chartType)
            ? w.chartType
            : undefined,
          colSpan: [1, 2, 3, 4].includes(w.colSpan) ? w.colSpan : undefined,
          sortOrder: i,
          isVisible: typeof w.isVisible === 'boolean' ? w.isVisible : undefined,
          config: w.config && typeof w.config === 'object' ? w.config : undefined,
        })
        .where(and(eq(dashboardWidgets.id, w.id), eq(dashboardWidgets.userId, userId)));
    }

    const updated = await db
      .select()
      .from(dashboardWidgets)
      .where(eq(dashboardWidgets.userId, userId))
      .orderBy(asc(dashboardWidgets.sortOrder), asc(dashboardWidgets.id));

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
      .select()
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
    const id = Number(req.params.id);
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

    const [updated] = await db
      .update(dashboardWidgets)
      .set({
        title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 80) : existing.title,
        chartType: ['bar', 'stacked_bar', 'line', 'area', 'donut'].includes(chartType)
          ? chartType
          : existing.chartType,
        colSpan: [1, 2, 3, 4].includes(Number(colSpan)) ? Number(colSpan) : existing.colSpan,
        isVisible: typeof isVisible === 'boolean' ? isVisible : existing.isVisible,
        sortOrder: typeof sortOrder === 'number' ? sortOrder : existing.sortOrder,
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
    const id = Number(req.params.id);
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

    await db
      .delete(dashboardWidgets)
      .where(and(eq(dashboardWidgets.userId, userId), eq(dashboardWidgets.page, page)));

    const sourceList =
      page === 'ledger'
        ? PREBUILT_LEDGER_WIDGETS
        : page === 'analytics'
          ? PREBUILT_ANALYTICS_WIDGETS
          : DEFAULT_WIDGETS;

    const inserted = await db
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
    const targetNum = Number(targetAmount);
    const currentNum = Number(currentAmount || 0);
    if (!title || !Number.isFinite(targetNum) || targetNum <= 0 || !targetDate) {
      return res.status(400).json({ error: 'Title, positive target amount, and target date are required' });
    }
    const [created] = await db
      .insert(financialPlans)
      .values({
        userId: getWorkspaceUserId(req),
        title: String(title).trim(),
        targetAmount: targetNum,
        currentAmount: Number.isFinite(currentNum) && currentNum >= 0 ? currentNum : 0,
        targetDate: String(targetDate).slice(0, 10),
        color: typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#10b981',
        note: typeof note === 'string' ? note.trim() : '',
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
    const planId = Number(req.params.id);
    const userId = getWorkspaceUserId(req);
    const { title, targetAmount, currentAmount, targetDate, color, note } = req.body || {};

    const [existing] = await db
      .select()
      .from(financialPlans)
      .where(and(eq(financialPlans.id, planId), eq(financialPlans.userId, userId)));
    if (!existing) return res.status(404).json({ error: 'Financial plan not found' });

    const [updated] = await db
      .update(financialPlans)
      .set({
        title: typeof title === 'string' && title.trim() ? title.trim() : existing.title,
        targetAmount:
          targetAmount !== undefined && Number(targetAmount) > 0
            ? Number(targetAmount)
            : existing.targetAmount,
        currentAmount:
          currentAmount !== undefined && Number(currentAmount) >= 0
            ? Number(currentAmount)
            : existing.currentAmount,
        targetDate: targetDate ? String(targetDate).slice(0, 10) : existing.targetDate,
        color: typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : existing.color,
        note: typeof note === 'string' ? note.trim() : existing.note,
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
    const planId = Number(req.params.id);
    await db
      .delete(financialPlans)
      .where(and(eq(financialPlans.id, planId), eq(financialPlans.userId, getWorkspaceUserId(req))));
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

    const existingClaimed = await db
      .select({ id: users.id })
      .from(users)
      .where(or(eq(users.isAdminClaimed, true), eq(users.isDevClaimed, true)));

    if (existingClaimed.length > 0) {
      return res.status(409).json({
        error: 'Initial preview Admin/Dev roles have already been claimed.',
      });
    }

    await db
      .update(users)
      .set({ isAdminClaimed: true, isDevClaimed: true })
      .where(eq(users.id, req.dbUser!.id));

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
        .orderBy(desc(cycleEntries.date), desc(cycleEntries.id)),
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
      await db.delete(cycleEntries).where(eq(cycleEntries.userId, created.id));
      await db.delete(billingCycles).where(eq(billingCycles.userId, created.id));
      await db.delete(fixedCheckoffs).where(eq(fixedCheckoffs.userId, created.id));
      await db.delete(fixedMatrixItems).where(eq(fixedMatrixItems.userId, created.id));
      await db.delete(financialPlans).where(eq(financialPlans.userId, created.id));
    }

    res.status(201).json(created);
  } catch (error) {
    console.error('Create QA test account error:', error);
    res.status(500).json({ error: 'Failed to create QA test account' });
  }
});

apiRouter.delete('/dev/test-accounts/:id', requireDev, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid QA test account ID' });
    }
    const deleted = await db
      .delete(users)
      .where(and(eq(users.id, id), eq(users.isTestAccount, true)))
      .returning();
    if (!deleted[0]) {
      return res.status(404).json({ error: 'QA test account not found' });
    }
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

    await db.delete(cycleEntries).where(eq(cycleEntries.userId, targetUserId));
    await db.delete(billingCycles).where(eq(billingCycles.userId, targetUserId));
    await db.delete(fixedCheckoffs).where(eq(fixedCheckoffs.userId, targetUserId));
    await db.delete(fixedMatrixItems).where(eq(fixedMatrixItems.userId, targetUserId));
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

    await db.delete(cycleEntries).where(eq(cycleEntries.userId, targetUserId));
    await db.delete(billingCycles).where(eq(billingCycles.userId, targetUserId));
    await db.delete(fixedCheckoffs).where(eq(fixedCheckoffs.userId, targetUserId));
    await db.delete(fixedMatrixItems).where(eq(fixedMatrixItems.userId, targetUserId));
    await db.delete(financialPlans).where(eq(financialPlans.userId, targetUserId));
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
