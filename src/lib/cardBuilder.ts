import { formatCurrency } from './formatters';
import {
  BillingCycleItem,
  BuilderAggregation,
  BuilderGroupBy,
  BuilderTableName,
  CustomTypeItem,
  CycleAnalyticsPayload,
  CycleEntryItem,
  FinancialPlanItem,
  MatrixPayload,
  OverallAnalyticsPayload,
  SafeCardConfig,
  UserPreferences,
} from '../shared/types';

export interface TableFieldSpec {
  key: string;
  label: string;
  defaultFormat: 'currency' | 'number' | 'percent';
}

export interface TableSchemaSpec {
  table: BuilderTableName;
  label: string;
  description: string;
  fields: TableFieldSpec[];
  groupOptions: Array<{ key: BuilderGroupBy; label: string }>;
  supportsKindFilter: boolean;
  supportsScope: boolean;
}

export const BUILDER_TABLES: TableSchemaSpec[] = [
  {
    table: 'cycle_entries',
    label: 'Ledger Transactions',
    description: 'Income, expenses, and savings entries from your pay cycles',
    fields: [{ key: 'value', label: 'Transaction Amount', defaultFormat: 'currency' }],
    groupOptions: [
      { key: 'none', label: 'Single Summary Value' },
      { key: 'type', label: 'Group by Type / Category' },
      { key: 'kind', label: 'Group by Nature (Income / Expense / Savings)' },
      { key: 'date', label: 'Group by Date' },
      { key: 'cycle', label: 'Group by Billing Cycle' },
      { key: 'month', label: 'Group by Month' },
    ],
    supportsKindFilter: true,
    supportsScope: true,
  },
  {
    table: 'billing_cycles',
    label: 'Pay-Cycle Analytics',
    description: 'Computed cycle totals, remaining balance, savings rate, and good-day discipline',
    fields: [
      { key: 'income', label: 'Cycle Income', defaultFormat: 'currency' },
      { key: 'outflow', label: 'Cycle Total Outflow', defaultFormat: 'currency' },
      { key: 'consumption', label: 'Cycle Core Consumption', defaultFormat: 'currency' },
      { key: 'savings', label: 'Cycle Savings', defaultFormat: 'currency' },
      { key: 'remaining', label: 'Cycle Remaining Balance', defaultFormat: 'currency' },
      { key: 'savingsRatePct', label: 'Savings Rate (%)', defaultFormat: 'percent' },
      { key: 'goodDaysPct', label: 'Good Days (%)', defaultFormat: 'percent' },
    ],
    groupOptions: [
      { key: 'none', label: 'Single Summary Value' },
      { key: 'cycle', label: 'Compare Across Cycles' },
    ],
    supportsKindFilter: false,
    supportsScope: false,
  },
  {
    table: 'fixed_matrix',
    label: 'To-Do Fixed Matrix',
    description: 'Recurring fixed monthly obligations and paid history',
    fields: [
      { key: 'plannedValue', label: 'Monthly Planned Value', defaultFormat: 'currency' },
      { key: 'rowTotalPaid', label: 'Total Paid Across Months', defaultFormat: 'currency' },
    ],
    groupOptions: [
      { key: 'none', label: 'Single Summary Value' },
      { key: 'type', label: 'Group by Type / Category' },
      { key: 'month', label: 'Group by Month Paid' },
    ],
    supportsKindFilter: false,
    supportsScope: false,
  },
  {
    table: 'financial_plans',
    label: 'Financial Plans & Goals',
    description: 'Long-term savings targets, current progress, and remaining gap',
    fields: [
      { key: 'targetAmount', label: 'Target Goal Amount', defaultFormat: 'currency' },
      { key: 'currentAmount', label: 'Current Saved Amount', defaultFormat: 'currency' },
      { key: 'remainingGap', label: 'Remaining to Target', defaultFormat: 'currency' },
    ],
    groupOptions: [
      { key: 'none', label: 'Single Summary Value' },
      { key: 'type', label: 'Compare by Goal' },
    ],
    supportsKindFilter: false,
    supportsScope: false,
  },
];

export const AGGREGATION_OPTIONS: Array<{ value: BuilderAggregation; label: string }> = [
  { value: 'SUM', label: 'Sum (Total)' },
  { value: 'AVG', label: 'Average' },
  { value: 'COUNT', label: 'Count of Records' },
  { value: 'MAX', label: 'Maximum' },
  { value: 'MIN', label: 'Minimum' },
  { value: 'PCT_OF_INCOME', label: '% of Total Income' },
];

export interface CardEvalContext {
  cycles: BillingCycleItem[];
  entries: CycleEntryItem[];
  types: CustomTypeItem[];
  matrix: MatrixPayload;
  plans: FinancialPlanItem[];
  analytics: CycleAnalyticsPayload | null;
  overall: OverallAnalyticsPayload;
  preferences: UserPreferences;
}

function aggregateValues(
  nums: number[],
  agg: BuilderAggregation,
  incomeDenominator: number
): number {
  if (agg === 'COUNT') return nums.length;
  if (nums.length === 0) return 0;
  const sum = nums.reduce((a, b) => a + b, 0);
  if (agg === 'SUM') return sum;
  if (agg === 'AVG') return sum / nums.length;
  if (agg === 'MAX') return Math.max(...nums);
  if (agg === 'MIN') return Math.min(...nums);
  if (agg === 'PCT_OF_INCOME') {
    return incomeDenominator > 0 ? Math.round((sum / incomeDenominator) * 1000) / 10 : 0;
  }
  return sum;
}

export function evaluateBuilderKpi(
  config: SafeCardConfig,
  ctx: CardEvalContext
): { formattedValue: string; subtitle: string } {
  const table = config.table || 'cycle_entries';
  const field = config.field || 'value';
  const agg: BuilderAggregation = config.aggregation || 'SUM';
  const format = config.valueFormat || (agg === 'COUNT' ? 'number' : agg === 'PCT_OF_INCOME' ? 'percent' : 'currency');

  let nums: number[] = [];
  let incomeDenom = ctx.overall.totalIncome;
  let subtitleParts: string[] = [];

  if (table === 'cycle_entries') {
    const activeCycleId = ctx.analytics?.cycle.id;
    const scopeFiltered =
      config.scope === 'ACTIVE_CYCLE' && activeCycleId
        ? ctx.entries.filter((e) => e.cycleId === activeCycleId)
        : ctx.entries;

    if (config.scope === 'ACTIVE_CYCLE' && ctx.analytics) {
      incomeDenom = ctx.analytics.summary.totalIncome;
      subtitleParts.push(ctx.analytics.cycle.title);
    } else {
      subtitleParts.push('All cycles');
    }

    const filtered = scopeFiltered.filter((e) => {
      if (config.filterKind && config.filterKind !== 'ALL' && e.entryKind !== config.filterKind) {
        return false;
      }
      if (
        config.filterTypeId &&
        config.filterTypeId !== 'ALL' &&
        e.typeId !== Number(config.filterTypeId)
      ) {
        return false;
      }
      return true;
    });

    nums = filtered.map((e) => e.value);
    if (config.filterTypeId && config.filterTypeId !== 'ALL') {
      const t = ctx.types.find((x) => x.id === Number(config.filterTypeId));
      if (t) subtitleParts.push(t.name);
    } else if (config.filterKind && config.filterKind !== 'ALL') {
      subtitleParts.push(config.filterKind.toLowerCase());
    }
    subtitleParts.push(`${filtered.length} entries`);
  } else if (table === 'billing_cycles') {
    const comps = ctx.analytics?.cycleComparisons || [];
    nums = comps.map((c) => {
      switch (field) {
        case 'income':
          return c.income;
        case 'outflow':
          return c.outflow;
        case 'consumption':
          return c.consumption;
        case 'savings':
          return c.savings;
        case 'remaining':
          return c.remaining;
        case 'savingsRatePct':
          return c.savingsRatePct;
        case 'goodDaysPct':
          return c.goodDaysPct;
        default:
          return c.outflow;
      }
    });
    subtitleParts.push(`${comps.length} cycles · ${agg.toLowerCase()}`);
  } else if (table === 'fixed_matrix') {
    const activeItems = ctx.matrix.items.filter((i) => i.isActive);
    nums = activeItems.map((i) => (field === 'rowTotalPaid' ? i.rowTotalPaid : i.plannedValue));
    subtitleParts.push(`${activeItems.length} obligations`);
  } else if (table === 'financial_plans') {
    nums = ctx.plans.map((p) => {
      if (field === 'currentAmount') return p.currentAmount;
      if (field === 'remainingGap') return Math.max(0, p.targetAmount - p.currentAmount);
      return p.targetAmount;
    });
    subtitleParts.push(`${ctx.plans.length} plans`);
  }

  const raw = aggregateValues(nums, agg, incomeDenom);
  const formattedValue =
    format === 'percent' || agg === 'PCT_OF_INCOME'
      ? `${Math.round(raw * 10) / 10}%`
      : format === 'number' || agg === 'COUNT'
        ? Math.round(raw * 100) / 100 + ''
        : formatCurrency(raw, ctx.preferences);

  return {
    formattedValue,
    subtitle: subtitleParts.join(' · '),
  };
}

export function evaluateBuilderChart(
  config: SafeCardConfig,
  ctx: CardEvalContext
): Array<{ label: string; value: number; color: string }> {
  const table = config.table || 'cycle_entries';
  const field = config.field || 'value';
  const agg: BuilderAggregation = config.aggregation || 'SUM';
  const groupBy: BuilderGroupBy = config.groupBy || 'type';
  const typeMap = new Map(ctx.types.map((t) => [t.id, t]));
  const cycleMap = new Map(ctx.cycles.map((c) => [c.id, c]));
  const palette = ['#10b981', '#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#14b8a6'];

  if (table === 'cycle_entries') {
    const activeCycleId = ctx.analytics?.cycle.id;
    const scopeFiltered =
      config.scope === 'ACTIVE_CYCLE' && activeCycleId
        ? ctx.entries.filter((e) => e.cycleId === activeCycleId)
        : ctx.entries;

    const filtered = scopeFiltered.filter((e) => {
      if (config.filterKind && config.filterKind !== 'ALL' && e.entryKind !== config.filterKind) {
        return false;
      }
      if (
        config.filterTypeId &&
        config.filterTypeId !== 'ALL' &&
        e.typeId !== Number(config.filterTypeId)
      ) {
        return false;
      }
      return true;
    });

    const buckets = new Map<string, { nums: number[]; color: string; sortKey: string }>();
    for (const e of filtered) {
      let label = 'All';
      let color = ctx.preferences.accentColor || '#10b981';
      let sortKey = '0';

      if (groupBy === 'type') {
        const t = typeMap.get(e.typeId);
        label = t?.name || 'Other';
        color = t?.color || color;
        sortKey = label;
      } else if (groupBy === 'kind') {
        label = e.entryKind;
        color =
          e.entryKind === 'INCOME' ? '#10b981' : e.entryKind === 'SAVINGS' ? '#3b82f6' : '#ec4899';
        sortKey = label;
      } else if (groupBy === 'date') {
        label = e.date;
        sortKey = e.date;
      } else if (groupBy === 'month') {
        label = e.date.slice(0, 7);
        sortKey = label;
      } else if (groupBy === 'cycle') {
        const c = cycleMap.get(e.cycleId);
        label = c ? c.startDate.slice(0, 7) : `Cycle ${e.cycleId}`;
        sortKey = c?.startDate || String(e.cycleId);
      }

      const cur = buckets.get(label) || { nums: [], color, sortKey };
      cur.nums.push(e.value);
      buckets.set(label, cur);
    }

    const denom =
      config.scope === 'ACTIVE_CYCLE' && ctx.analytics
        ? ctx.analytics.summary.totalIncome
        : ctx.overall.totalIncome;

    return Array.from(buckets.entries())
      .sort((a, b) => a[1].sortKey.localeCompare(b[1].sortKey))
      .map(([label, b], i) => ({
        label,
        value: Math.round(aggregateValues(b.nums, agg, denom) * 100) / 100,
        color: groupBy === 'type' || groupBy === 'kind' ? b.color : palette[i % palette.length],
      }));
  }

  if (table === 'billing_cycles') {
    const comps = ctx.analytics?.cycleComparisons || [];
    return comps.map((c, i) => {
      let value = c.outflow;
      if (field === 'income') value = c.income;
      else if (field === 'consumption') value = c.consumption;
      else if (field === 'savings') value = c.savings;
      else if (field === 'remaining') value = c.remaining;
      else if (field === 'savingsRatePct') value = c.savingsRatePct;
      else if (field === 'goodDaysPct') value = c.goodDaysPct;
      return {
        label: c.shortLabel,
        value,
        color: palette[i % palette.length],
      };
    });
  }

  if (table === 'fixed_matrix') {
    if (groupBy === 'month') {
      return ctx.matrix.activeMonths.map((m, i) => ({
        label: m,
        value: ctx.matrix.monthlyTotals[m] || 0,
        color: palette[i % palette.length],
      }));
    }
    return ctx.matrix.items
      .filter((it) => it.isActive)
      .map((it, i) => ({
        label: it.name,
        value: field === 'rowTotalPaid' ? it.rowTotalPaid : it.plannedValue,
        color: typeMap.get(it.typeId)?.color || palette[i % palette.length],
      }));
  }

  if (table === 'financial_plans') {
    return ctx.plans.map((p) => ({
      label: p.title,
      value:
        field === 'currentAmount'
          ? p.currentAmount
          : field === 'remainingGap'
            ? Math.max(0, p.targetAmount - p.currentAmount)
            : p.targetAmount,
      color: p.color,
    }));
  }

  return [];
}
