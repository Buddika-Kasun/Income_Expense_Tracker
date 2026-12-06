import {
  ArrowLeft,
  ChevronRight,
  Download,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../lib/api';
import { formatCurrency, formatDisplayDate, formatMatrixMonthLabel } from '../lib/formatters';
import { SortButton, SortValue, useTableSort } from '../lib/tableSort';
import {
  AdminSiteReportPayload,
  AdminUserDetailsPayload,
  AdminUserReportRow,
  CustomTypeItem,
  FinancialPlanItem,
  MatrixRowItem,
  UserPreferences,
} from '../shared/types';

interface AdminViewProps {
  preferences: UserPreferences;
}

type AdminSortKey =
  | 'name'
  | 'email'
  | 'roles'
  | 'cyclesCount'
  | 'entriesCount'
  | 'totalIncome'
  | 'totalOutflow'
  | 'lastActivityDate'
  | 'createdAt';

type DetailTab = 'cycles' | 'entries' | 'matrix' | 'types';

export function AdminView({ preferences }: AdminViewProps) {
  const [report, setReport] = useState<AdminSiteReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // User-wise full detail state
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [userDetails, setUserDetails] = useState<AdminUserDetailsPayload | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('cycles');
  const [entrySearch, setEntrySearch] = useState('');

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<AdminSiteReportPayload>('/api/admin/report');
      setReport(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load admin site report');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadUserDetails = useCallback(async (userId: number) => {
    setSelectedUserId(userId);
    setDetailsLoading(true);
    setDetailsError(null);
    setEntrySearch('');
    try {
      const data = await apiRequest<AdminUserDetailsPayload>(
        `/api/admin/users/${userId}/details`
      );
      setUserDetails(data);
    } catch (err: unknown) {
      setDetailsError(err instanceof Error ? err.message : 'Unable to load user details');
    } finally {
      setDetailsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const filteredUsers = useMemo(() => {
    const users = report?.users || [];
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    );
  }, [report?.users, search]);

  const formatRolesLabel = (u: { isAdmin: boolean; isDev: boolean; isTestAccount?: boolean }) => {
    const roles: string[] = [];
    if (u.isTestAccount) roles.push('QA Test');
    if (u.isAdmin) roles.push('Admin');
    if (u.isDev) roles.push('Dev');
    return roles.length > 0 ? roles.join(' · ') : 'User';
  };

  const accessors = useMemo(
    (): Record<AdminSortKey, (row: AdminUserReportRow) => string | number | null> => ({
      name: (r) => r.name,
      email: (r) => r.email,
      roles: (r) => (r.isAdmin ? 4 : 0) + (r.isDev ? 2 : 0) + (r.isTestAccount ? 1 : 0),
      cyclesCount: (r) => r.cyclesCount,
      entriesCount: (r) => r.entriesCount,
      totalIncome: (r) => r.totalIncome,
      totalOutflow: (r) => r.totalOutflow,
      lastActivityDate: (r) => r.lastActivityDate || '',
      createdAt: (r) => r.createdAt,
    }),
    []
  );

  const { sortedRows, sortKey, sortDir, toggleSort } = useTableSort(
    filteredUsers,
    accessors,
    'entriesCount',
    'desc'
  );

  // Detail-view table sorting hooks (always called unconditionally)
  const detailCycles = userDetails?.cycles || [];
  const cycleAccessors = useMemo(
    () => ({
      title: (c: AdminUserDetailsPayload['cycles'][number]) => c.title,
      status: (c: AdminUserDetailsPayload['cycles'][number]) => c.status,
      startDate: (c: AdminUserDetailsPayload['cycles'][number]) => c.startDate,
      entriesCount: (c: AdminUserDetailsPayload['cycles'][number]) => c.entriesCount,
      income: (c: AdminUserDetailsPayload['cycles'][number]) => c.income,
      consumption: (c: AdminUserDetailsPayload['cycles'][number]) => c.consumption,
      savings: (c: AdminUserDetailsPayload['cycles'][number]) => c.savings,
      remaining: (c: AdminUserDetailsPayload['cycles'][number]) => c.remaining,
    }),
    []
  );
  const {
    sortedRows: sortedDetailCycles,
    sortKey: cycleSortKey,
    sortDir: cycleSortDir,
    toggleSort: toggleCycleSort,
  } = useTableSort(detailCycles, cycleAccessors, 'startDate', 'desc');

  const filteredDetailEntries = useMemo(() => {
    const list = userDetails?.entries || [];
    const q = entrySearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.typeName.toLowerCase().includes(q) ||
        e.cycleTitle.toLowerCase().includes(q) ||
        e.note.toLowerCase().includes(q)
    );
  }, [userDetails?.entries, entrySearch]);

  const entryAccessors = useMemo(
    () => ({
      date: (e: AdminUserDetailsPayload['entries'][number]) => e.date,
      cycleTitle: (e: AdminUserDetailsPayload['entries'][number]) => e.cycleTitle,
      name: (e: AdminUserDetailsPayload['entries'][number]) => e.name,
      typeName: (e: AdminUserDetailsPayload['entries'][number]) => e.typeName,
      entryKind: (e: AdminUserDetailsPayload['entries'][number]) => e.entryKind,
      note: (e: AdminUserDetailsPayload['entries'][number]) => e.note,
      value: (e: AdminUserDetailsPayload['entries'][number]) => e.value,
    }),
    []
  );
  const {
    sortedRows: sortedDetailEntries,
    sortKey: entrySortKey,
    sortDir: entrySortDir,
    toggleSort: toggleEntrySort,
  } = useTableSort(filteredDetailEntries, entryAccessors, 'date', 'desc');

  const detailMatrixItems = userDetails?.matrix.items || [];
  const detailActiveMonths = userDetails?.matrix.activeMonths || [];
  const matrixAccessors = useMemo(() => {
    const map: Record<string, (r: MatrixRowItem) => SortValue> = {
      name: (r) => r.name,
      plannedValue: (r) => r.plannedValue,
      rowTotalPaid: (r) => r.rowTotalPaid,
    };
    for (const m of detailActiveMonths) {
      map[`month:${m}`] = (r) => {
        const cell = r.checkoffs[m];
        if (!cell) return 0;
        if (cell.isPaid) return cell.actualAmount ?? r.plannedValue;
        return cell.actualAmount ?? 0;
      };
    }
    return map;
  }, [detailActiveMonths]);
  const {
    sortedRows: sortedDetailMatrix,
    sortKey: matrixSortKey,
    sortDir: matrixSortDir,
    toggleSort: toggleMatrixSort,
  } = useTableSort(detailMatrixItems, matrixAccessors);

  const detailPlans = userDetails?.plans || [];
  const planAccessors = useMemo(
    () => ({
      title: (p: FinancialPlanItem) => p.title,
      currentAmount: (p: FinancialPlanItem) => p.currentAmount,
      targetAmount: (p: FinancialPlanItem) => p.targetAmount,
      targetDate: (p: FinancialPlanItem) => p.targetDate,
    }),
    []
  );
  const {
    sortedRows: sortedDetailPlans,
    sortKey: planSortKey,
    sortDir: planSortDir,
    toggleSort: togglePlanSort,
  } = useTableSort(detailPlans, planAccessors);

  const detailTypes = userDetails?.types || [];
  const typeAccessors = useMemo(
    () => ({
      name: (t: CustomTypeItem) => t.name,
      kind: (t: CustomTypeItem) => t.kind,
      isActive: (t: CustomTypeItem) => t.isActive,
    }),
    []
  );
  const {
    sortedRows: sortedDetailTypes,
    sortKey: typeSortKey,
    sortDir: typeSortDir,
    toggleSort: toggleTypeSort,
  } = useTableSort(detailTypes, typeAccessors);

  const exportCsv = () => {
    const headers = [
      'ID',
      'Name',
      'Email',
      'Roles',
      'Cycles',
      'Entries',
      'Total Income',
      'Total Outflow',
      'Matrix Items',
      'Plans',
      'Last Active',
      'Joined',
    ];
    const rows = sortedRows.map((u) => [
      String(u.id),
      `"${u.name.replace(/"/g, '""')}"`,
      `"${u.email.replace(/"/g, '""')}"`,
      `"${formatRolesLabel(u)}"`,
      String(u.cyclesCount),
      String(u.entriesCount),
      String(u.totalIncome),
      String(u.totalOutflow),
      String(u.matrixItemsCount),
      String(u.plansCount),
      u.lastActivityDate || '',
      u.createdAt.slice(0, 10),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `finpulse_site_usage_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportUserDetailsCsv = () => {
    if (!userDetails) return;
    const headers = ['Date', 'Cycle', 'Description', 'Type', 'Nature', 'Value', 'Note'];
    const rows = sortedDetailEntries.map((e) => [
      e.date,
      `"${e.cycleTitle.replace(/"/g, '""')}"`,
      `"${e.name.replace(/"/g, '""')}"`,
      `"${e.typeName.replace(/"/g, '""')}"`,
      e.entryKind,
      String(e.value),
      `"${e.note.replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = userDetails.user.email.replace(/[^a-zA-Z0-9_-]/g, '_');
    a.download = `finpulse_user_${slug}_entries.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // User-Wise Full Details View
  if (selectedUserId !== null) {
    const userPrefs = userDetails?.preferences || preferences;
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                setSelectedUserId(null);
                setUserDetails(null);
                setDetailsError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All Users</span>
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-lg font-semibold truncate">
                {userDetails?.user.name || 'Loading User...'}
              </h1>
              {userDetails && (
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  <span className="font-mono">{userDetails.user.email}</span> ·{' '}
                  {formatRolesLabel(userDetails.user)} · Joined{' '}
                  {formatDisplayDate(userDetails.user.createdAt.slice(0, 10), preferences.dateFormat)}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <button
              type="button"
              onClick={() => loadUserDetails(selectedUserId)}
              disabled={detailsLoading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-medium cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${detailsLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={exportUserDetailsCsv}
              disabled={!userDetails || sortedDetailEntries.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export User CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!userDetails}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print User Report</span>
            </button>
          </div>
        </div>

        {detailsError && (
          <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
            {detailsError}
          </div>
        )}

        {detailsLoading && !userDetails ? (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="h-24 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] animate-pulse"
              />
            ))}
          </div>
        ) : userDetails ? (
          <>
            {/* User Financial Summary */}
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Total Income</div>
                <div className="font-mono text-lg font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                  {formatCurrency(userDetails.summary.totalIncome, userPrefs)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Total Outflow</div>
                <div className="font-mono text-lg font-bold tabular-nums mt-1">
                  {formatCurrency(userDetails.summary.totalOutflow, userPrefs)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Consumption</div>
                <div className="font-mono text-lg font-bold tabular-nums text-pink-600 dark:text-pink-400 mt-1">
                  {formatCurrency(userDetails.summary.totalConsumption, userPrefs)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Total Savings</div>
                <div className="font-mono text-lg font-bold tabular-nums text-sky-600 dark:text-sky-400 mt-1">
                  {formatCurrency(userDetails.summary.totalSavings, userPrefs)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">Net Remaining</div>
                <div
                  className={`font-mono text-lg font-bold tabular-nums mt-1 ${
                    userDetails.summary.netRemaining >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatCurrency(userDetails.summary.netRemaining, userPrefs)}
                </div>
              </div>
            </div>

            {/* User Preferences Strip */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              <span>
                Currency:{' '}
                <strong className="font-mono">
                  {userPrefs.currencySymbol} ({userPrefs.currencyCode})
                </strong>
              </span>
              <span>
                Date Format: <strong className="font-mono">{userPrefs.dateFormat}</strong>
              </span>
              <span>
                Theme: <strong className="capitalize">{userPrefs.theme}</strong>
              </span>
              <span>
                Pace Mode:{' '}
                <strong>{userPrefs.includeSavingsInPace ? 'With Savings' : 'Consumption Only'}</strong>
              </span>
              <span>
                Last Activity:{' '}
                <strong className="font-mono">
                  {userDetails.user.lastActivityDate
                    ? formatDisplayDate(userDetails.user.lastActivityDate, userPrefs.dateFormat)
                    : 'None'}
                </strong>
              </span>
            </div>

            {/* Detail Sub-tabs */}
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
              {(
                [
                  { id: 'cycles', label: `Pay Cycles (${userDetails.cycles.length})` },
                  { id: 'entries', label: `Ledger Entries (${userDetails.entries.length})` },
                  {
                    id: 'matrix',
                    label: `To-Do Matrix (${userDetails.matrix.items.length}) & Plans (${userDetails.plans.length})`,
                  },
                  { id: 'types', label: `Custom Types (${userDetails.types.length})` },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDetailTab(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                    detailTab === t.id
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Tab 1: Pay Cycles */}
            {detailTab === 'cycles' && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                      <th className="py-3 px-4">
                        <SortButton
                          label="Cycle"
                          active={cycleSortKey === 'title'}
                          direction={cycleSortDir}
                          onClick={() => toggleCycleSort('title')}
                        />
                      </th>
                      <th className="py-3 px-3">
                        <SortButton
                          label="Status"
                          active={cycleSortKey === 'status'}
                          direction={cycleSortDir}
                          onClick={() => toggleCycleSort('status')}
                        />
                      </th>
                      <th className="py-3 px-3">
                        <SortButton
                          label="Start Date"
                          active={cycleSortKey === 'startDate'}
                          direction={cycleSortDir}
                          onClick={() => toggleCycleSort('startDate')}
                        />
                      </th>
                      <th className="py-3 px-3 text-right">
                        <SortButton
                          label="Entries"
                          align="right"
                          active={cycleSortKey === 'entriesCount'}
                          direction={cycleSortDir}
                          onClick={() => toggleCycleSort('entriesCount')}
                        />
                      </th>
                      <th className="py-3 px-3 text-right">
                        <SortButton
                          label="Income"
                          align="right"
                          active={cycleSortKey === 'income'}
                          direction={cycleSortDir}
                          onClick={() => toggleCycleSort('income')}
                        />
                      </th>
                      <th className="py-3 px-3 text-right">
                        <SortButton
                          label="Consumption"
                          align="right"
                          active={cycleSortKey === 'consumption'}
                          direction={cycleSortDir}
                          onClick={() => toggleCycleSort('consumption')}
                        />
                      </th>
                      <th className="py-3 px-3 text-right">
                        <SortButton
                          label="Savings"
                          align="right"
                          active={cycleSortKey === 'savings'}
                          direction={cycleSortDir}
                          onClick={() => toggleCycleSort('savings')}
                        />
                      </th>
                      <th className="py-3 px-4 text-right">
                        <SortButton
                          label="Remaining"
                          align="right"
                          active={cycleSortKey === 'remaining'}
                          direction={cycleSortDir}
                          onClick={() => toggleCycleSort('remaining')}
                        />
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {sortedDetailCycles.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-slate-500">
                          No pay cycles recorded for this user.
                        </td>
                      </tr>
                    ) : (
                      sortedDetailCycles.map((c) => (
                        <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                          <td className="py-2.5 px-4 font-medium whitespace-nowrap">{c.title}</td>
                          <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {c.status}
                          </td>
                          <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                            {formatDisplayDate(c.startDate, userPrefs.dateFormat)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {c.entriesCount}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                            {formatCurrency(c.income, userPrefs)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            {formatCurrency(c.consumption, userPrefs)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-sky-600 dark:text-sky-400 whitespace-nowrap">
                            {formatCurrency(c.savings, userPrefs)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                            {formatCurrency(c.remaining, userPrefs)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* Tab 2: All Ledger Entries */}
            {detailTab === 'entries' && (
              <div className="space-y-3">
                <div className="relative max-w-md no-print">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={entrySearch}
                    onChange={(e) => setEntrySearch(e.target.value)}
                    placeholder="Filter user entries by description, type, cycle, or note..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                        <th className="py-3 px-4">
                          <SortButton
                            label="Date"
                            active={entrySortKey === 'date'}
                            direction={entrySortDir}
                            onClick={() => toggleEntrySort('date')}
                          />
                        </th>
                        <th className="py-3 px-3">
                          <SortButton
                            label="Cycle"
                            active={entrySortKey === 'cycleTitle'}
                            direction={entrySortDir}
                            onClick={() => toggleEntrySort('cycleTitle')}
                          />
                        </th>
                        <th className="py-3 px-3">
                          <SortButton
                            label="Description"
                            active={entrySortKey === 'name'}
                            direction={entrySortDir}
                            onClick={() => toggleEntrySort('name')}
                          />
                        </th>
                        <th className="py-3 px-3">
                          <SortButton
                            label="Type"
                            active={entrySortKey === 'typeName'}
                            direction={entrySortDir}
                            onClick={() => toggleEntrySort('typeName')}
                          />
                        </th>
                        <th className="py-3 px-3">
                          <SortButton
                            label="Nature"
                            active={entrySortKey === 'entryKind'}
                            direction={entrySortDir}
                            onClick={() => toggleEntrySort('entryKind')}
                          />
                        </th>
                        <th className="py-3 px-3">
                          <SortButton
                            label="Note"
                            active={entrySortKey === 'note'}
                            direction={entrySortDir}
                            onClick={() => toggleEntrySort('note')}
                          />
                        </th>
                        <th className="py-3 px-4 text-right">
                          <SortButton
                            label="Amount"
                            align="right"
                            active={entrySortKey === 'value'}
                            direction={entrySortDir}
                            onClick={() => toggleEntrySort('value')}
                          />
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {sortedDetailEntries.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-slate-500">
                            No ledger entries found.
                          </td>
                        </tr>
                      ) : (
                        sortedDetailEntries.map((e) => (
                          <tr key={e.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                            <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                              {formatDisplayDate(e.date, userPrefs.dateFormat)}
                            </td>
                            <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                              {e.cycleTitle}
                            </td>
                            <td className="py-2.5 px-3 font-medium">{e.name}</td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5">
                                <span
                                  className="w-2 h-2 rounded-xs shrink-0"
                                  style={{ backgroundColor: e.typeColor }}
                                />
                                <span>{e.typeName}</span>
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                              {e.entryKind}
                            </td>
                            <td className="py-2.5 px-3 text-slate-500 max-w-xs truncate">
                              {e.note || '—'}
                            </td>
                            <td
                              className={`py-2.5 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                                e.entryKind === 'INCOME'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : e.entryKind === 'SAVINGS'
                                    ? 'text-sky-600 dark:text-sky-400'
                                    : ''
                              }`}
                            >
                              {e.entryKind === 'INCOME' ? '+' : '-'}
                              {formatCurrency(e.value, userPrefs)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Tab 3: Matrix & Financial Plans */}
            {detailTab === 'matrix' && (
              <div className="space-y-5">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-x-auto">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
                    <span className="font-display font-semibold">To-Do Recurring Matrix</span>
                    <span className="font-mono text-slate-500">
                      Grand Total Paid: {formatCurrency(userDetails.matrix.grandTotalPaid, userPrefs)}
                    </span>
                  </div>
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                        <th className="py-2.5 px-4">
                          <SortButton
                            label="Obligation"
                            active={matrixSortKey === 'name'}
                            direction={matrixSortDir}
                            onClick={() => toggleMatrixSort('name')}
                          />
                        </th>
                        <th className="py-2.5 px-3 text-right">
                          <SortButton
                            label="Planned"
                            align="right"
                            active={matrixSortKey === 'plannedValue'}
                            direction={matrixSortDir}
                            onClick={() => toggleMatrixSort('plannedValue')}
                          />
                        </th>
                        {detailActiveMonths.map((m) => (
                          <th key={m} className="py-2.5 px-3 text-center whitespace-nowrap">
                            <SortButton
                              label={formatMatrixMonthLabel(m, userPrefs.matrixDateFormat)}
                              align="center"
                              active={matrixSortKey === `month:${m}`}
                              direction={matrixSortDir}
                              onClick={() => toggleMatrixSort(`month:${m}`)}
                            />
                          </th>
                        ))}
                        <th className="py-2.5 px-4 text-right">
                          <SortButton
                            label="Total Paid"
                            align="right"
                            active={matrixSortKey === 'rowTotalPaid'}
                            direction={matrixSortDir}
                            onClick={() => toggleMatrixSort('rowTotalPaid')}
                          />
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {sortedDetailMatrix.length === 0 ? (
                        <tr>
                          <td
                            colSpan={3 + detailActiveMonths.length}
                            className="py-6 text-center text-slate-500"
                          >
                            No recurring matrix items.
                          </td>
                        </tr>
                      ) : (
                        sortedDetailMatrix.map((item) => (
                          <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                            <td className="py-2.5 px-4 font-medium">
                              {item.name} {!item.isActive ? '· Archived' : ''}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                              {formatCurrency(item.plannedValue, userPrefs)}
                            </td>
                            {detailActiveMonths.map((m) => {
                              const cell = item.checkoffs[m];
                              const paid = cell?.isPaid;
                              return (
                                <td key={m} className="py-2.5 px-3 text-center font-mono whitespace-nowrap">
                                  {paid
                                    ? cell?.actualAmount != null
                                      ? formatCurrency(cell.actualAmount, userPrefs)
                                      : 'Paid'
                                    : 'Unpaid'}
                                </td>
                              );
                            })}
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                              {formatCurrency(item.rowTotalPaid, userPrefs)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-x-auto">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-display font-semibold">
                    Financial Plans & Targets
                  </div>
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                        <th className="py-2.5 px-4">
                          <SortButton
                            label="Goal Title"
                            active={planSortKey === 'title'}
                            direction={planSortDir}
                            onClick={() => togglePlanSort('title')}
                          />
                        </th>
                        <th className="py-2.5 px-3 text-right">
                          <SortButton
                            label="Saved"
                            align="right"
                            active={planSortKey === 'currentAmount'}
                            direction={planSortDir}
                            onClick={() => togglePlanSort('currentAmount')}
                          />
                        </th>
                        <th className="py-2.5 px-3 text-right">
                          <SortButton
                            label="Target"
                            align="right"
                            active={planSortKey === 'targetAmount'}
                            direction={planSortDir}
                            onClick={() => togglePlanSort('targetAmount')}
                          />
                        </th>
                        <th className="py-2.5 px-3">
                          <SortButton
                            label="Target Date"
                            active={planSortKey === 'targetDate'}
                            direction={planSortDir}
                            onClick={() => togglePlanSort('targetDate')}
                          />
                        </th>
                        <th className="py-2.5 px-4">Note</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                      {sortedDetailPlans.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-slate-500">
                            No financial plans created.
                          </td>
                        </tr>
                      ) : (
                        sortedDetailPlans.map((p) => (
                          <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                            <td className="py-2.5 px-4 font-medium">{p.title}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                              {formatCurrency(p.currentAmount, userPrefs)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                              {formatCurrency(p.targetAmount, userPrefs)}
                            </td>
                            <td className="py-2.5 px-3 font-mono">
                              {formatDisplayDate(p.targetDate, userPrefs.dateFormat)}
                            </td>
                            <td className="py-2.5 px-4 text-slate-500">{p.note || '—'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Tab 4: Custom Types */}
            {detailTab === 'types' && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                      <th className="py-3 px-4">
                        <SortButton
                          label="Type Name"
                          active={typeSortKey === 'name'}
                          direction={typeSortDir}
                          onClick={() => toggleTypeSort('name')}
                        />
                      </th>
                      <th className="py-3 px-3">
                        <SortButton
                          label="Nature"
                          active={typeSortKey === 'kind'}
                          direction={typeSortDir}
                          onClick={() => toggleTypeSort('kind')}
                        />
                      </th>
                      <th className="py-3 px-3">Color</th>
                      <th className="py-3 px-4 text-right">
                        <SortButton
                          label="Status"
                          align="right"
                          active={typeSortKey === 'isActive'}
                          direction={typeSortDir}
                          onClick={() => toggleTypeSort('isActive')}
                        />
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {sortedDetailTypes.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                        <td className="py-2.5 px-4 font-medium">{t.name}</td>
                        <td className="py-2.5 px-3 text-slate-500">{t.kind}</td>
                        <td className="py-2.5 px-3 font-mono">
                          <span className="inline-flex items-center gap-2">
                            <span
                              className="w-3 h-3 rounded-xs shrink-0"
                              style={{ backgroundColor: t.color }}
                            />
                            <span>{t.color}</span>
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          {t.isActive ? 'Active' : 'Archived'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <h1 className="font-display text-lg font-semibold">Admin Site Usage & User Reports</h1>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Click any user to inspect their full pay cycles, ledger entries, matrix obligations,
            plans, and preferences.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={loadReport}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={!report || sortedRows.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={!report}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold hover:opacity-95 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {report && (
        <>
          {/* Site Summary KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Total Users</div>
              <div className="font-mono text-2xl font-bold tabular-nums mt-1">
                {report.summary.totalUsers}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Active Users</div>
              <div className="font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {report.summary.activeUsers}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Pay Cycles</div>
              <div className="font-mono text-2xl font-bold tabular-nums mt-1">
                {report.summary.totalCycles}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Ledger Entries</div>
              <div className="font-mono text-2xl font-bold tabular-nums mt-1">
                {report.summary.totalEntries}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Tracked Volume</div>
              <div className="font-mono text-lg font-bold tabular-nums text-sky-600 dark:text-sky-400 mt-1 truncate">
                {formatCurrency(report.summary.totalTrackedVolume, preferences)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Matrix & Plans</div>
              <div className="font-mono text-2xl font-bold tabular-nums mt-1">
                {report.summary.totalMatrixItems + report.summary.totalPlans}
              </div>
            </div>
          </div>

          {/* Search Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md no-print">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter users by name or Gmail..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
              />
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Showing {sortedRows.length} of {report.users.length} accounts
            </span>
          </div>

          {/* Users & Usage Table */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                    <th className="py-3 px-4">
                      <SortButton
                        label="User"
                        active={sortKey === 'name'}
                        direction={sortDir}
                        onClick={() => toggleSort('name')}
                      />
                    </th>
                    <th className="py-3 px-4">
                      <SortButton
                        label="Email"
                        active={sortKey === 'email'}
                        direction={sortDir}
                        onClick={() => toggleSort('email')}
                      />
                    </th>
                    <th className="py-3 px-3">
                      <SortButton
                        label="Roles"
                        active={sortKey === 'roles'}
                        direction={sortDir}
                        onClick={() => toggleSort('roles')}
                      />
                    </th>
                    <th className="py-3 px-3 text-right">
                      <SortButton
                        label="Cycles"
                        align="right"
                        active={sortKey === 'cyclesCount'}
                        direction={sortDir}
                        onClick={() => toggleSort('cyclesCount')}
                      />
                    </th>
                    <th className="py-3 px-3 text-right">
                      <SortButton
                        label="Entries"
                        align="right"
                        active={sortKey === 'entriesCount'}
                        direction={sortDir}
                        onClick={() => toggleSort('entriesCount')}
                      />
                    </th>
                    <th className="py-3 px-3 text-right">
                      <SortButton
                        label="Income"
                        align="right"
                        active={sortKey === 'totalIncome'}
                        direction={sortDir}
                        onClick={() => toggleSort('totalIncome')}
                      />
                    </th>
                    <th className="py-3 px-3 text-right">
                      <SortButton
                        label="Outflow"
                        align="right"
                        active={sortKey === 'totalOutflow'}
                        direction={sortDir}
                        onClick={() => toggleSort('totalOutflow')}
                      />
                    </th>
                    <th className="py-3 px-3 text-right">
                      <SortButton
                        label="Last Active"
                        align="right"
                        active={sortKey === 'lastActivityDate'}
                        direction={sortDir}
                        onClick={() => toggleSort('lastActivityDate')}
                      />
                    </th>
                    <th className="py-3 px-4 text-right">
                      <SortButton
                        label="Joined"
                        align="right"
                        active={sortKey === 'createdAt'}
                        direction={sortDir}
                        onClick={() => toggleSort('createdAt')}
                      />
                    </th>
                    <th className="py-3 px-4 text-right no-print">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {sortedRows.map((u) => (
                    <tr
                      key={u.id}
                      onClick={() => loadUserDetails(u.id)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/30 cursor-pointer"
                    >
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          {u.avatarUrl ? (
                            <img
                              src={u.avatarUrl}
                              alt={u.name}
                              referrerPolicy="no-referrer"
                              className="w-6 h-6 rounded-full object-cover shrink-0"
                            />
                          ) : (
                            <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center text-[11px] font-bold shrink-0">
                              {(u.name || u.email || 'U')[0].toUpperCase()}
                            </div>
                          )}
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {u.name}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {u.email}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatRolesLabel(u)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {u.cyclesCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {u.entriesCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {formatCurrency(u.totalIncome, preferences)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatCurrency(u.totalOutflow, preferences)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {u.lastActivityDate
                          ? formatDisplayDate(u.lastActivityDate, preferences.dateFormat)
                          : '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatDisplayDate(u.createdAt.slice(0, 10), preferences.dateFormat)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap no-print">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            loadUserDetails(u.id);
                          }}
                          className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium hover:underline cursor-pointer"
                        >
                          <span>Inspect</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
              {sortedRows.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => loadUserDetails(u.id)}
                  className="w-full text-left p-4 space-y-2 hover:bg-slate-50 dark:hover:bg-slate-800/30 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-sm truncate">{u.name}</div>
                      <div className="text-xs font-mono text-slate-500 truncate">{u.email}</div>
                    </div>
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium shrink-0 inline-flex items-center gap-0.5">
                      <span>{formatRolesLabel(u)}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                    <div>
                      <span className="text-slate-500">Cycles / Entries: </span>
                      <span className="font-mono tabular-nums font-medium">
                        {u.cyclesCount} / {u.entriesCount}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-slate-500">Outflow: </span>
                      <span className="font-mono tabular-nums font-medium">
                        {formatCurrency(u.totalOutflow, preferences)}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
