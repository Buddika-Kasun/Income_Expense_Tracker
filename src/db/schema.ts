import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  name: text('name').notNull().default(''),
  avatarUrl: text('avatar_url').notNull().default(''),
  isAdminClaimed: boolean('is_admin_claimed').notNull().default(false),
  isDevClaimed: boolean('is_dev_claimed').notNull().default(false),
  isTestAccount: boolean('is_test_account').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const userPreferences = pgTable('user_preferences', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  theme: text('theme').notNull().default('dark'),
  accentColor: text('accent_color').notNull().default('#10b981'),
  currencyCode: text('currency_code').notNull().default('LKR'),
  currencySymbol: text('currency_symbol').notNull().default('Rs'),
  currencyPlacement: text('currency_placement').notNull().default('prefix'),
  decimalPlaces: integer('decimal_places').notNull().default(2),
  dateFormat: text('date_format').notNull().default('yyyy-MMM-dd'),
  matrixDateFormat: text('matrix_date_format').notNull().default('MMM -yyyy'),
  country: text('country').notNull().default('Sri Lanka'),
  timezone: text('timezone').notNull().default('Asia/Colombo'),
  includeSavingsInPace: boolean('include_savings_in_pace').notNull().default(true),
  hasCompletedTour: boolean('has_completed_tour').notNull().default(false),
  activeMonths: jsonb('active_months')
    .$type<string[]>()
    .notNull()
    .default(['Oct -2026', 'Nov -2026', 'Dec -2026']),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const customTypes = pgTable(
  'custom_types',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    kind: text('kind').notNull(), // 'INCOME' | 'EXPENSE' | 'SAVINGS'
    name: text('name').notNull(),
    color: text('color').notNull(),
    icon: text('icon').notNull().default('CircleDot'),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    budgetBucket: text('budget_bucket'), // 'NEEDS' | 'WANTS' | 'SAVINGS_DEBT' | null
  },
  (table) => [index('custom_types_user_idx').on(table.userId)]
);

export const billingCycles = pgTable(
  'billing_cycles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    startDate: text('start_date').notNull(), // YYYY-MM-DD
    endDate: text('end_date'), // YYYY-MM-DD or null
    expectedEnd: text('expected_end').notNull(), // YYYY-MM-DD
    status: text('status').notNull().default('RUNNING'), // 'RUNNING' | 'CLOSED'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('billing_cycles_user_start_idx').on(table.userId, table.startDate)]
);

export const cycleEntries = pgTable(
  'cycle_entries',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    cycleId: integer('cycle_id')
      .references(() => billingCycles.id, { onDelete: 'cascade' })
      .notNull(),
    typeId: integer('type_id')
      .references(() => customTypes.id, { onDelete: 'restrict' })
      .notNull(),
    entryKind: text('entry_kind').notNull(), // 'INCOME' | 'EXPENSE' | 'SAVINGS'
    date: text('date').notNull(), // YYYY-MM-DD
    name: text('name').notNull(),
    value: doublePrecision('value').notNull(),
    note: text('note').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('cycle_entries_cycle_date_idx').on(table.cycleId, table.date)]
);

export const fixedMatrixItems = pgTable(
  'fixed_matrix_items',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    typeId: integer('type_id')
      .references(() => customTypes.id, { onDelete: 'restrict' })
      .notNull(),
    name: text('name').notNull(),
    plannedValue: doublePrecision('planned_value').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [index('fixed_matrix_items_user_idx').on(table.userId)]
);

export const fixedCheckoffs = pgTable(
  'fixed_checkoffs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    itemId: integer('item_id')
      .references(() => fixedMatrixItems.id, { onDelete: 'cascade' })
      .notNull(),
    monthKey: text('month_key').notNull(),
    isPaid: boolean('is_paid').notNull().default(false),
    isSkipped: boolean('is_skipped').notNull().default(false),
    actualAmount: doublePrecision('actual_amount'),
  },
  (table) => [uniqueIndex('fixed_checkoffs_item_month_uidx').on(table.itemId, table.monthKey)]
);

export const dashboardWidgets = pgTable(
  'dashboard_widgets',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    widgetKey: text('widget_key').notNull(),
    kind: text('kind').notNull(), // 'KPI' | 'CHART' | 'INSIGHTS'
    title: text('title').notNull(),
    chartType: text('chart_type').notNull().default('bar'), // 'bar' | 'stacked_bar' | 'line' | 'area' | 'donut'
    colSpan: integer('col_span').notNull().default(2),
    sortOrder: integer('sort_order').notNull().default(0),
    isVisible: boolean('is_visible').notNull().default(true),
    page: text('page').notNull().default('overview'), // 'overview' | 'ledger' | 'analytics'
    isPredefined: boolean('is_predefined').notNull().default(false),
    config: jsonb('config').$type<Record<string, unknown>>().notNull().default({}),
  },
  (table) => [index('dashboard_widgets_user_order_idx').on(table.userId, table.sortOrder)]
);

export const financialPlans = pgTable(
  'financial_plans',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    targetAmount: doublePrecision('target_amount').notNull(),
    currentAmount: doublePrecision('current_amount').notNull().default(0),
    targetDate: text('target_date').notNull(),
    color: text('color').notNull().default('#10b981'),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('financial_plans_user_idx').on(table.userId)]
);

export const userFeedbacks = pgTable(
  'user_feedbacks',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    category: text('category').notNull().default('GENERAL'), // 'BUG' | 'FEATURE' | 'IMPROVEMENT' | 'GENERAL'
    rating: integer('rating').notNull().default(5),
    subject: text('subject').notNull(),
    message: text('message').notNull(),
    status: text('status').notNull().default('NEW'), // 'NEW' | 'REVIEWED' | 'PLANNED' | 'RESOLVED'
    adminNote: text('admin_note').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('user_feedbacks_user_idx').on(table.userId),
    index('user_feedbacks_status_idx').on(table.status),
  ]
);

export const importBatches = pgTable(
  'import_batches',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    target: text('target').notNull(), // 'entries' | 'matrix'
    fileName: text('file_name').notNull().default('Spreadsheet Import'),
    cycleId: integer('cycle_id').references(() => billingCycles.id, {
      onDelete: 'set null',
    }),
    summary: text('summary').notNull().default(''),
    importedCount: integer('imported_count').notNull().default(0),
    createdEntryIds: jsonb('created_entry_ids').$type<number[]>().notNull().default([]),
    matrixSnapshot: jsonb('matrix_snapshot')
      .$type<{
        createdItemIds: number[];
        createdCheckoffIds: number[];
        addedMonths: string[];
      } | null>()
      .default(null),
    isUndone: boolean('is_undone').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    undoneAt: timestamp('undone_at'),
  },
  (table) => [index('import_batches_user_created_idx').on(table.userId, table.createdAt)]
);

export const todoSchedules = pgTable(
  'todo_schedules',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    typeId: integer('type_id')
      .references(() => customTypes.id, { onDelete: 'restrict' })
      .notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    plannedAmount: doublePrecision('planned_amount').notNull(),
    isFrozen: boolean('is_frozen').notNull().default(true),
    startDate: text('start_date').notNull(), // YYYY-MM-DD
    scheduleType: text('schedule_type').notNull().default('ONCE'), // 'ONCE' | 'REPEAT'
    frequency: text('frequency'), // 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'CUSTOM' | null
    customIntervalDays: integer('custom_interval_days'),
    repeatEndDate: text('repeat_end_date'), // YYYY-MM-DD or null
    excludedDates: jsonb('excluded_dates').$type<string[]>().notNull().default([]),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('todo_schedules_user_idx').on(table.userId)]
);

export const todoItems = pgTable(
  'todo_items',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    scheduleId: integer('schedule_id').references(() => todoSchedules.id, {
      onDelete: 'set null',
    }),
    cycleId: integer('cycle_id').references(() => billingCycles.id, {
      onDelete: 'set null',
    }),
    typeId: integer('type_id')
      .references(() => customTypes.id, { onDelete: 'restrict' })
      .notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    plannedDate: text('planned_date').notNull(), // YYYY-MM-DD
    plannedAmount: doublePrecision('planned_amount').notNull(),
    actualDate: text('actual_date'), // YYYY-MM-DD or null
    actualAmount: doublePrecision('actual_amount'),
    isPaid: boolean('is_paid').notNull().default(false),
    isFrozen: boolean('is_frozen').notNull().default(true),
    ledgerEntryId: integer('ledger_entry_id').references(() => cycleEntries.id, {
      onDelete: 'set null',
    }),
    sourceEntryId: integer('source_entry_id').references(() => cycleEntries.id, {
      onDelete: 'set null',
    }),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('todo_items_user_date_idx').on(table.userId, table.plannedDate),
    index('todo_items_cycle_idx').on(table.cycleId),
    index('todo_items_schedule_date_idx').on(table.scheduleId, table.plannedDate),
  ]
);

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  preferences: one(userPreferences, {
    fields: [users.id],
    references: [userPreferences.userId],
  }),
  customTypes: many(customTypes),
  billingCycles: many(billingCycles),
  cycleEntries: many(cycleEntries),
  fixedMatrixItems: many(fixedMatrixItems),
  dashboardWidgets: many(dashboardWidgets),
  financialPlans: many(financialPlans),
  feedbacks: many(userFeedbacks),
  importBatches: many(importBatches),
  todoSchedules: many(todoSchedules),
  todoItems: many(todoItems),
}));

export const userFeedbacksRelations = relations(userFeedbacks, ({ one }) => ({
  user: one(users, {
    fields: [userFeedbacks.userId],
    references: [users.id],
  }),
}));

export const customTypesRelations = relations(customTypes, ({ one, many }) => ({
  user: one(users, {
    fields: [customTypes.userId],
    references: [users.id],
  }),
  entries: many(cycleEntries),
  matrixItems: many(fixedMatrixItems),
  todoSchedules: many(todoSchedules),
  todoItems: many(todoItems),
}));

export const billingCyclesRelations = relations(billingCycles, ({ one, many }) => ({
  user: one(users, {
    fields: [billingCycles.userId],
    references: [users.id],
  }),
  entries: many(cycleEntries),
  todoItems: many(todoItems),
}));

export const cycleEntriesRelations = relations(cycleEntries, ({ one }) => ({
  user: one(users, {
    fields: [cycleEntries.userId],
    references: [users.id],
  }),
  cycle: one(billingCycles, {
    fields: [cycleEntries.cycleId],
    references: [billingCycles.id],
  }),
  type: one(customTypes, {
    fields: [cycleEntries.typeId],
    references: [customTypes.id],
  }),
}));

export const fixedMatrixItemsRelations = relations(fixedMatrixItems, ({ one, many }) => ({
  user: one(users, {
    fields: [fixedMatrixItems.userId],
    references: [users.id],
  }),
  type: one(customTypes, {
    fields: [fixedMatrixItems.typeId],
    references: [customTypes.id],
  }),
  checkoffs: many(fixedCheckoffs),
}));

export const fixedCheckoffsRelations = relations(fixedCheckoffs, ({ one }) => ({
  item: one(fixedMatrixItems, {
    fields: [fixedCheckoffs.itemId],
    references: [fixedMatrixItems.id],
  }),
}));

export const todoSchedulesRelations = relations(todoSchedules, ({ one, many }) => ({
  user: one(users, {
    fields: [todoSchedules.userId],
    references: [users.id],
  }),
  type: one(customTypes, {
    fields: [todoSchedules.typeId],
    references: [customTypes.id],
  }),
  items: many(todoItems),
}));

export const todoItemsRelations = relations(todoItems, ({ one }) => ({
  user: one(users, {
    fields: [todoItems.userId],
    references: [users.id],
  }),
  schedule: one(todoSchedules, {
    fields: [todoItems.scheduleId],
    references: [todoSchedules.id],
  }),
  cycle: one(billingCycles, {
    fields: [todoItems.cycleId],
    references: [billingCycles.id],
  }),
  type: one(customTypes, {
    fields: [todoItems.typeId],
    references: [customTypes.id],
  }),
  ledgerEntry: one(cycleEntries, {
    fields: [todoItems.ledgerEntryId],
    references: [cycleEntries.id],
    relationName: 'todo_ledger_entry',
  }),
  sourceEntry: one(cycleEntries, {
    fields: [todoItems.sourceEntryId],
    references: [cycleEntries.id],
    relationName: 'todo_source_entry',
  }),
}));
