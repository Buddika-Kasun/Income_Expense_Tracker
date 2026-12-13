import { SafeCardConfig } from '../shared/types';

export interface CardInfoSpec {
  title: string;
  summary: string;
  howCalculated?: string;
  tip?: string;
}

const CARD_INFO_MAP: Record<string, CardInfoSpec> = {
  daily_budget_pace: {
    title: 'Daily Smart Budget Limit',
    summary:
      'Calculates your live daily spending allowance using 98% of your cycle income as a safe ceiling, leaving a 2% safety buffer and reserving any Frozen To-Do amounts.',
    howCalculated:
      'Daily Discretionary Pool = (98% of Cycle Income) − Frozen Scheduled To-Dos. Unspent daily money carries forward; overspending today trims future daily limits. Warnings trigger at 95% and 100% of total income.',
    tip: 'Mark planned bills as Frozen on the To-Do page or Ledger so paying them never shrinks your daily spending allowance.',
  },
  todo_scheduled: {
    title: 'Scheduled To-Do Payments',
    summary:
      'Tracks one-time and repeating scheduled bills linked directly to your pay cycles and Ledger.',
    howCalculated:
      'Pay records your actual payment date/amount and syncs a transaction into the Ledger; Unpay deletes that Ledger entry and restores the original planned date. Frozen items reserve money out of your 98% Smart Budget Pool.',
    tip: 'Editing or deleting an individual record only changes that specific occurrence—past and future schedules stay untouched.',
  },
  cycle_summary: {
    title: 'Cycle Summary',
    summary:
      'Shows the headline cashflow totals for the selected pay cycle from its start date through today (or its closed end date).',
    howCalculated:
      'Remaining = Total Income − Total Outflow (Expenses + Savings entries in this cycle).',
    tip: 'Switch cycles from the top dropdown to compare past pay periods.',
  },
  ledger_no_of_days: {
    title: 'No of Days',
    summary:
      'Counts how many days have elapsed in this pay cycle from the cycle Start Date up to today (or the End Date if closed).',
    howCalculated: 'Elapsed calendar days inclusive of the cycle Start Date.',
  },
  ledger_expense_days: {
    title: 'No of Expenses Days',
    summary:
      'Counts how many unique calendar days in this cycle had at least one outflow or expense entry recorded.',
    howCalculated:
      'Distinct dates with Expense (or Outflow, based on Pace Mode) entries inside the selected cycle.',
  },
  ledger_good_days: {
    title: 'Good Days',
    summary:
      'Tracks zero-spend days inside the pay cycle where no outflow transactions were recorded.',
    howCalculated: 'Good Days = Elapsed Cycle Days − Expense Days.',
    tip: 'More Good Days preserve your remaining pool and raise tomorrow’s daily budget limit.',
  },
  ledger_spent_days: {
    title: 'Spent Days',
    summary:
      'Compares how far you are through the pay cycle timeline against the expected cycle duration.',
    howCalculated:
      'Spent Days % = Elapsed Days ÷ Expected Cycle Days (defaults to the same day next month unless a custom end date is set).',
  },
  ledger_salary_usage: {
    title: 'Salary / Consumption Usage',
    summary:
      'Shows the percentage of this cycle’s income already spent. Respects the Pace toggle (With Savings vs. Consumption Only).',
    howCalculated:
      'With Savings = Total Outflow ÷ Total Income. Consumption Only = Expenses (excluding Savings) ÷ Total Income.',
  },
  ledger_budget_status: {
    title: 'Budget Pace Status',
    summary:
      'Checks whether your spending percentage is moving faster or slower than the percentage of days elapsed in the cycle.',
    howCalculated:
      'Compares Usage % against Spent Days %. Under Budget means you are spending slower than time is passing; Over Budget means you are ahead of pace.',
  },
  ledger_type_pivot: {
    title: 'Type wise Expenses (Table)',
    summary:
      'Summarizes total outflow in the selected cycle grouped by each transaction category.',
    howCalculated: 'Sum of outflow entries per custom category for the active pay cycle.',
    tip: 'Click any column header to sort alphabetically or by highest spend.',
  },
  ledger_type_share: {
    title: 'Type wise Share',
    summary:
      'Visualizes what share each spending category represents out of your total cycle outflow.',
    tip: 'Use the small icon switcher in the header to toggle between Donut and Horizontal Bar views.',
  },
  ledger_type_bar: {
    title: 'Type wise Expenses (Chart)',
    summary:
      'Compares category spending amounts side by side so top cost drivers stand out immediately.',
    tip: 'Switch between Bar, Line, and Area styles using the controls in the card header.',
  },
  ledger_date_pivot: {
    title: 'Date wise Expenses (Table)',
    summary:
      'Lists your total outflow for each day that had spending inside the selected pay cycle.',
    howCalculated: 'Grouped sum of outflow entries by entry date.',
  },
  ledger_date_chart: {
    title: 'Date wise Expenses (Chart)',
    summary:
      'Plots your day-by-day spending timeline across the cycle to spotlight high-spend days and zero-spend streaks.',
    tip: 'Switch between Bar, Line, and Area chart modes inline.',
  },
  ledger_daily_allowance: {
    title: 'Daily Spend Allowance',
    summary:
      'Displays how much you can safely spend per remaining day in the cycle without exceeding your remaining balance.',
    howCalculated:
      'Remaining Balance ÷ Remaining Days left in the cycle (compared against Ideal Daily Spend = Income ÷ Expected Days).',
  },
  ledger_daily_spent: {
    title: 'Already Spent Per Day',
    summary:
      'Shows your average daily outflow across the days elapsed so far in the selected cycle.',
    howCalculated: 'Total Cycle Outflow ÷ Elapsed Days in Cycle.',
  },
  ledger_daily_remain: {
    title: 'Daily Budget Margin',
    summary:
      'Measures the daily gap between your safe daily allowance and your current average daily spending.',
    howCalculated: 'Safe Daily Allowance − Average Daily Outflow.',
  },
  ledger_projected_closing: {
    title: 'Projected Cycle Closing',
    summary:
      'Estimates how much balance you will finish the cycle with if your current spending pace continues and unpaid Matrix bills are paid.',
    howCalculated:
      'Remaining Balance − Projected Future Pace Spend − Unpaid Fixed Matrix Bills.',
  },
  ledger_503020_health: {
    title: '50/30/20 Health',
    summary:
      'Summarizes how your cycle spending splits across Needs (50%), Wants (30%), and Savings & Debt (20%).',
    tip: 'Customize which categories belong to each bucket on the Analytics page.',
  },
  overall_income: {
    title: 'Overall Income',
    summary:
      'Total income recorded across all pay cycles in your account, along with the average per cycle.',
    howCalculated: 'Sum of all INCOME entries across every pay cycle.',
  },
  overall_outflow: {
    title: 'Overall Outflow',
    summary:
      'Total money flowing out across all cycles, combining both everyday expenses and savings transfers.',
    howCalculated: 'Sum of all EXPENSE and SAVINGS entries across all pay cycles.',
  },
  overall_consumption: {
    title: 'Core Consumption',
    summary:
      'Measures pure spending across all cycles while excluding money moved into Savings categories.',
    howCalculated: 'Sum of all EXPENSE entries across all pay cycles (excludes SAVINGS).',
  },
  overall_savings: {
    title: 'Overall Savings',
    summary:
      'Tracks total contributions logged under Savings categories and your overall savings rate as a share of income.',
    howCalculated: 'Savings Rate % = Total Savings ÷ Total Income × 100.',
  },
  overall_balance: {
    title: 'Net Balance',
    summary:
      'Your cumulative net position across all running and closed pay cycles combined.',
    howCalculated: 'Overall Income − Overall Outflow.',
  },
  overall_good_days: {
    title: 'Good-Day Discipline',
    summary:
      'Percentage of all tracked days across every pay cycle where you had zero spending.',
    howCalculated: 'Total Good Days ÷ Total Tracked Days across all cycles × 100.',
  },
  overall_matrix: {
    title: 'To-Do Matrix Paid',
    summary:
      'Total recurring fixed obligations marked Paid in the To-Do Matrix, plus what remains unpaid this month.',
    howCalculated: 'Sum of all paid Matrix checkoffs (using actual paid amounts where adjusted).',
  },
  overall_plans: {
    title: 'Financial Plans Progress',
    summary:
      'Aggregate completion percentage across all active long-term Financial Plans.',
    howCalculated: 'Total Saved Across Plans ÷ Total Target Amounts × 100.',
  },
  overall_leaderboard: {
    title: 'Overall Category Leaderboard',
    summary:
      'Ranks every spending category across all pay cycles by total spend, share of outflow, and share of income.',
    tip: 'Click any column header to sort by amount or percentage.',
  },
  smart_suggestions: {
    title: 'Smart Suggestions',
    summary:
      'Automated insights highlighting spending pace alerts, top categories, savings rate progress, and unpaid fixed bills.',
  },
  daily_velocity: {
    title: 'Daily Spend Pace & Velocity',
    summary:
      'Compares your day-by-day spending (or cumulative outflow) against an even linear budget pace across the cycle.',
    tip: 'Use the header switcher to inspect Cumulative Line/Area pace vs. Daily Bar spikes.',
  },
  cycle_comparison: {
    title: 'Pay Cycle Comparison',
    summary:
      'Compares Income, Consumption, and Savings side by side across your pay cycles.',
  },
  income_vs_outflow: {
    title: 'Income vs. Outflow Breakdown',
    summary:
      'Visualizes how total income is distributed across Consumption, Savings, and Net Remaining balance.',
  },
  overall_categories: {
    title: 'Category Spend Breakdown',
    summary:
      'Shows cumulative spending per category across all cycles (or the selected cycle).',
  },
  category_pivot: {
    title: 'Cycle Category Breakdown',
    summary:
      'Shows spending by category for the currently selected pay cycle.',
  },
  monthly_trend: {
    title: 'Monthly Cashflow Trend',
    summary:
      'Tracks Income, Consumption, and Savings month over month across your recorded history.',
  },
  budget_503020: {
    title: '50 / 30 / 20 Target vs. Actual',
    summary:
      'Compares your actual allocation for Needs, Wants, and Savings & Debt against the 50/30/20 benchmark.',
  },
  matrix_planned_total: {
    title: 'Planned Monthly Total',
    summary:
      'Combined baseline monthly cost of all active recurring obligations in your To-Do Matrix.',
    howCalculated: 'Sum of Planned Monthly Values for all non-archived Matrix items.',
  },
  matrix_latest_paid: {
    title: 'Paid (Latest Month)',
    summary:
      'Total amount already checked off as Paid for the most recent visible month in your To-Do Matrix.',
    howCalculated: 'Uses actual adjusted amounts where entered, or the planned baseline value.',
  },
  matrix_latest_pending: {
    title: 'Unpaid Pending (Latest Month)',
    summary:
      'Remaining planned obligations for the latest month that are not yet marked Paid (excluding skipped/removed cells).',
    howCalculated: 'Sum of planned values for active unpaid, non-skipped items in the latest month.',
  },
  analytics_503020_rule: {
    title: '50 / 30 / 20 Budget Rule & Achievement',
    summary:
      'Benchmarks your real income against 50% Needs, 30% Wants, and 20% Savings & Debt, showing unallocated buffer and category mappings.',
    tip: 'Click Customize Category Mapping to assign any category to Needs, Wants, or Savings & Debt.',
  },
  analytics_503020_needs: {
    title: '50% Needs Pillar',
    summary:
      'Measures essential living expenses (rent, groceries, utilities, transport) against the recommended 50% cap of income.',
  },
  analytics_503020_wants: {
    title: '30% Wants Pillar',
    summary:
      'Measures lifestyle and discretionary spending against the recommended 30% cap of income.',
  },
  analytics_503020_savings: {
    title: '20% Savings & Debt Pillar',
    summary:
      'Measures savings contributions and debt repayments against the recommended minimum 20% goal.',
  },
  analytics_503020_score: {
    title: '50/30/20 Score',
    summary:
      'Shows how many of the three 50/30/20 pillars are currently meeting their benchmark targets.',
  },
  analytics_behavior_section: {
    title: 'Spending Behavior & Category Benchmarking',
    summary:
      'Uncovers transaction sizing, weekday vs. weekend habits, fixed bill load, and how each category drifts from your all-time average.',
  },
  analytics_avg_median: {
    title: 'Avg / Median Transaction',
    summary:
      'Shows both the mean and median outflow transaction size. A big gap between average and median signals occasional large purchases.',
  },
  analytics_weekend_ratio: {
    title: 'Weekend Spend Share',
    summary:
      'Percentage of total outflow spent on Saturdays and Sundays compared to Monday–Friday spending.',
  },
  analytics_fixed_coverage: {
    title: 'Fixed Matrix Coverage',
    summary:
      'Percentage of income committed to recurring monthly To-Do Matrix bills, alongside remaining discretionary room.',
  },
  analytics_top_category: {
    title: 'Top Category & Largest Item',
    summary:
      'Highlights your highest-spending category share and single largest outflow entry in the current view.',
  },
  analytics_cycle_comparison: {
    title: 'Cycle-over-Cycle Comparison',
    summary:
      'Compares Income, Consumption, Savings Rate, Good Days %, and Remaining Balance across every pay cycle.',
  },
  analytics_yoy: {
    title: 'Year-over-Year (YoY) Comparison',
    summary:
      'Compares spending in matching calendar months across consecutive years once multi-year history is available.',
  },
  analytics_insights: {
    title: 'Actionable Improvements & Alerts',
    summary:
      'Highlights pace risks, category spikes, savings milestones, and pending obligations detected from your data.',
  },
  analytics_plans: {
    title: 'Financial Plans & Targets',
    summary:
      'Tracks long-term savings goals and computes the required monthly savings pace to hit each target date.',
  },
  analytics_monthly_cashflow: {
    title: 'Monthly Cashflow & Savings Rate',
    summary:
      'Tracks monthly Income, Consumption, and Savings side by side alongside your monthly Savings Rate percentage across all recorded cycles.',
    howCalculated:
      'Savings Rate % = Monthly Savings ÷ Monthly Income × 100 for each calendar month.',
  },
  analytics_statement: {
    title: 'Official Financial & Cashflow Statement',
    summary:
      'Produces a formal, verifiable account statement across Day, Week, Month, 3 Months, Year, or Custom date ranges with running balances and category summaries.',
    howCalculated:
      'Aggregates all verified Ledger entries within the selected date bounds in your configured timezone and exports A4 PDF or CSV files.',
    tip: 'Click Download PDF Statement to export an official A4 document suitable for utility, landlord, or institutional review.',
  },
};

export function getCardInfo(key: string): CardInfoSpec | null {
  return CARD_INFO_MAP[key] || null;
}

export function getBuilderCardInfo(title: string, config?: SafeCardConfig): CardInfoSpec {
  const tableLabelMap: Record<string, string> = {
    entries: 'Ledger Entries',
    cycles: 'Billing Cycles',
    matrix: 'To-Do Matrix Items',
    plans: 'Financial Plans',
  };
  const aggLabelMap: Record<string, string> = {
    SUM: 'Sum',
    COUNT: 'Count',
    AVG: 'Average',
    MAX: 'Maximum',
    MIN: 'Minimum',
    PCT_OF_INCOME: '% of Income',
  };
  const table = tableLabelMap[String(config?.table || 'entries')] || 'Ledger Entries';
  const agg = aggLabelMap[String(config?.aggregation || 'SUM')] || 'Sum';
  const scope =
    config?.scope === 'ACTIVE_CYCLE' ? 'Selected Pay Cycle only' : 'All Cycles combined';
  const kindFilter =
    config?.filterKind && config.filterKind !== 'ALL'
      ? `filtered to ${String(config.filterKind).toLowerCase()} entries`
      : 'across all entry natures';

  return {
    title: title || 'Custom Card',
    summary:
      typeof config?.note === 'string' && config.note.trim()
        ? config.note.trim()
        : `Custom card calculating the ${agg.toLowerCase()} from ${table} (${scope}).`,
    howCalculated: `Source: ${table} · Aggregation: ${agg} · Scope: ${scope}, ${kindFilter}.`,
    tip: 'Click Edit Card in Layout mode or the Card Library to adjust filters, grouping, or chart style.',
  };
}
