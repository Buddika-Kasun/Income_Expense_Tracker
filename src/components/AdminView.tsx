import {
  ArrowLeft,
  ChevronRight,
  Download,
  MessageSquare,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest } from '../lib/api';
import { formatCurrency, formatDisplayDate, formatMatrixMonthLabel } from '../lib/formatters';
import { SortButton, SortValue, useTableSort } from '../lib/tableSort';
import {
  AdminFeedbackRow,
  AdminSiteReportPayload,
  AdminUserDetailsPayload,
  AdminUserReportRow,
  CustomTypeItem,
  FeedbackCategory,
  FeedbackStatus,
  FinancialPlanItem,
  MatrixRowItem,
  UserPreferences,
} from '../shared/types';
import { useConfirm } from './ConfirmDialog';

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
type AdminSection = 'users' | 'feedbacks';

const FEEDBACK_CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  FEATURE: 'Feature Request',
  IMPROVEMENT: 'Improvement',
  BUG: 'Bug Report',
  GENERAL: 'General',
};

const FEEDBACK_STATUS_LABELS: Record<FeedbackStatus, { label: string; className: string }> = {
  NEW: { label: 'New', className: 'text-sky-600 dark:text-sky-400' },
  REVIEWED: { label: 'Reviewed', className: 'text-amber-600 dark:text-amber-400' },
  PLANNED: { label: 'Planned', className: 'text-violet-600 dark:text-violet-400' },
  RESOLVED: { label: 'Resolved', className: 'text-emerald-600 dark:text-emerald-400' },
};

function sanitizeCsvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function AdminView({ preferences }: AdminViewProps) {
  const [adminSection, setAdminSection] = useState<AdminSection>('users');

  const [report, setReport] = useState<AdminSiteReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // User Feedbacks state
  const [feedbacks, setFeedbacks] = useState<AdminFeedbackRow[]>([]);
  const [feedbacksLoading, setFeedbacksLoading] = useState(false);
  const [feedbacksError, setFeedbacksError] = useState<string | null>(null);
  const [feedbackSearch, setFeedbackSearch] = useState('');
  const [feedbackStatusFilter, setFeedbackStatusFilter] = useState<'ALL' | FeedbackStatus>('ALL');
  const [feedbackCategoryFilter, setFeedbackCategoryFilter] = useState<'ALL' | FeedbackCategory>('ALL');
  const [selectedFeedback, setSelectedFeedback] = useState<AdminFeedbackRow | null>(null);
  const [editStatus, setEditStatus] = useState<FeedbackStatus>('REVIEWED');
  const [editAdminNote, setEditAdminNote] = useState('');
  const [savingFeedback, setSavingFeedback] = useState(false);
  const [deletingFeedbackId, setDeletingFeedbackId] = useState<number | null>(null);
  const [selectedFeedbackIds, setSelectedFeedbackIds] = useState<number[]>([]);
  const [bulkDeletingFeedbacks, setBulkDeletingFeedbacks] = useState(false);
  const feedbackInFlightRef = useRef(false);
  const bulkInFlightRef = useRef(false);
  const confirm = useConfirm();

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

  const loadFeedbacks = useCallback(async () => {
    setFeedbacksLoading(true);
    setFeedbacksError(null);
    try {
      const data = await apiRequest<{ feedbacks: AdminFeedbackRow[] }>('/api/admin/feedbacks');
      setFeedbacks(data.feedbacks || []);
    } catch (err: unknown) {
      setFeedbacksError(err instanceof Error ? err.message : 'Unable to load user feedbacks');
    } finally {
      setFeedbacksLoading(false);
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
    loadFeedbacks();
  }, [loadReport, loadFeedbacks]);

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

  // Feedback filtering & sorting hooks
  const filteredFeedbacks = useMemo(() => {
    const q = feedbackSearch.trim().toLowerCase();
    return feedbacks.filter((f) => {
      if (feedbackStatusFilter !== 'ALL' && f.status !== feedbackStatusFilter) return false;
      if (feedbackCategoryFilter !== 'ALL' && f.category !== feedbackCategoryFilter) return false;
      if (!q) return true;
      return (
        f.userName.toLowerCase().includes(q) ||
        f.userEmail.toLowerCase().includes(q) ||
        f.subject.toLowerCase().includes(q) ||
        f.message.toLowerCase().includes(q)
      );
    });
  }, [feedbacks, feedbackSearch, feedbackStatusFilter, feedbackCategoryFilter]);

  const feedbackAccessors = useMemo(
    () => ({
      createdAt: (f: AdminFeedbackRow) => f.createdAt,
      userName: (f: AdminFeedbackRow) => f.userName,
      category: (f: AdminFeedbackRow) => f.category,
      rating: (f: AdminFeedbackRow) => f.rating,
      subject: (f: AdminFeedbackRow) => f.subject,
      status: (f: AdminFeedbackRow) => f.status,
    }),
    []
  );

  const {
    sortedRows: sortedFeedbacks,
    sortKey: fbSortKey,
    sortDir: fbSortDir,
    toggleSort: toggleFbSort,
  } = useTableSort(filteredFeedbacks, feedbackAccessors, 'createdAt', 'desc');

  const openFeedbackModal = (fb: AdminFeedbackRow) => {
    setSelectedFeedback(fb);
    setEditStatus(fb.status);
    setEditAdminNote(fb.adminNote || '');
  };

  const handleSaveFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFeedback || feedbackInFlightRef.current || savingFeedback) return;
    const ok = await confirm({
      title: 'Update Feedback Status?',
      description: `Save status (${FEEDBACK_STATUS_LABELS[editStatus]?.label || editStatus}) and reply note for "${selectedFeedback.subject}"?`,
      confirmText: 'Save Update',
      tone: 'warning',
    });
    if (!ok) return;
    feedbackInFlightRef.current = true;
    setSavingFeedback(true);
    try {
      await apiRequest(`/api/admin/feedbacks/${selectedFeedback.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: editStatus,
          adminNote: editAdminNote,
        }),
      });
      setSelectedFeedback(null);
      await loadFeedbacks();
    } catch (err: unknown) {
      setFeedbacksError(err instanceof Error ? err.message : 'Unable to update feedback');
    } finally {
      feedbackInFlightRef.current = false;
      setSavingFeedback(false);
    }
  };

  const visibleFeedbackIds = useMemo(
    () => filteredFeedbacks.map((f) => f.id),
    [filteredFeedbacks]
  );
  const selectedFeedbackSet = useMemo(
    () => new Set(selectedFeedbackIds),
    [selectedFeedbackIds]
  );
  const allVisibleFeedbacksSelected =
    visibleFeedbackIds.length > 0 &&
    visibleFeedbackIds.every((id) => selectedFeedbackSet.has(id));

  useEffect(() => {
    const visibleSet = new Set(visibleFeedbackIds);
    setSelectedFeedbackIds((prev) => {
      const next = prev.filter((id) => visibleSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [visibleFeedbackIds]);

  const toggleSelectFeedback = (id: number) => {
    setSelectedFeedbackIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAllFeedbacks = () => {
    if (allVisibleFeedbacksSelected) {
      setSelectedFeedbackIds([]);
    } else {
      setSelectedFeedbackIds(visibleFeedbackIds);
    }
  };

  const handleDeleteFeedback = async (id: number, subject?: string) => {
    if (feedbackInFlightRef.current || deletingFeedbackId !== null) return;
    const ok = await confirm({
      title: 'Delete User Feedback?',
      description: subject
        ? `Are you sure you want to permanently delete "${subject}"? This action cannot be undone.`
        : 'Are you sure you want to permanently delete this feedback submission? This action cannot be undone.',
      confirmText: 'Delete Feedback',
    });
    if (!ok) return;
    feedbackInFlightRef.current = true;
    setDeletingFeedbackId(id);
    try {
      await apiRequest(`/api/admin/feedbacks/${id}`, { method: 'DELETE' });
      if (selectedFeedback?.id === id) setSelectedFeedback(null);
      await loadFeedbacks();
    } catch (err: unknown) {
      setFeedbacksError(err instanceof Error ? err.message : 'Unable to delete feedback');
    } finally {
      feedbackInFlightRef.current = false;
      setDeletingFeedbackId(null);
    }
  };

  const handleBulkDeleteFeedbacks = async () => {
    if (selectedFeedbackIds.length === 0 || bulkInFlightRef.current || bulkDeletingFeedbacks) return;
    const count = selectedFeedbackIds.length;
    const ok = await confirm({
      title: `Delete ${count} Selected Feedback${count === 1 ? '' : 's'}?`,
      description: `This will permanently delete ${count} selected feedback submission${count === 1 ? '' : 's'}. This action cannot be undone.`,
      confirmText: `Delete ${count}`,
    });
    if (!ok) return;
    bulkInFlightRef.current = true;
    setBulkDeletingFeedbacks(true);
    try {
      await apiRequest('/api/admin/feedbacks/bulk-delete', {
        method: 'POST',
        body: JSON.stringify({ ids: selectedFeedbackIds }),
      });
      if (selectedFeedback && selectedFeedbackSet.has(selectedFeedback.id)) {
        setSelectedFeedback(null);
      }
      setSelectedFeedbackIds([]);
      await loadFeedbacks();
    } catch (err: unknown) {
      setFeedbacksError(
        err instanceof Error ? err.message : 'Unable to delete selected feedbacks'
      );
    } finally {
      bulkInFlightRef.current = false;
      setBulkDeletingFeedbacks(false);
    }
  };

  const exportFeedbacksCsv = () => {
    const headers = ['ID', 'Date', 'User', 'Email', 'Category', 'Rating', 'Subject', 'Message', 'Status', 'Admin Note'];
    const rows = sortedFeedbacks.map((f) => [
      sanitizeCsvCell(f.id),
      sanitizeCsvCell(f.createdAt.slice(0, 10)),
      sanitizeCsvCell(f.userName),
      sanitizeCsvCell(f.userEmail),
      sanitizeCsvCell(f.category),
      sanitizeCsvCell(f.rating),
      sanitizeCsvCell(f.subject),
      sanitizeCsvCell(f.message),
      sanitizeCsvCell(f.status),
      sanitizeCsvCell(f.adminNote),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `finpulse_feedbacks_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const newFeedbackCount = useMemo(
    () => feedbacks.filter((f) => f.status === 'NEW').length,
    [feedbacks]
  );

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
      sanitizeCsvCell(u.id),
      sanitizeCsvCell(u.name),
      sanitizeCsvCell(u.email),
      sanitizeCsvCell(formatRolesLabel(u)),
      sanitizeCsvCell(u.cyclesCount),
      sanitizeCsvCell(u.entriesCount),
      sanitizeCsvCell(u.totalIncome),
      sanitizeCsvCell(u.totalOutflow),
      sanitizeCsvCell(u.matrixItemsCount),
      sanitizeCsvCell(u.plansCount),
      sanitizeCsvCell(u.lastActivityDate || ''),
      sanitizeCsvCell(u.createdAt.slice(0, 10)),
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
      sanitizeCsvCell(e.date),
      sanitizeCsvCell(e.cycleTitle),
      sanitizeCsvCell(e.name),
      sanitizeCsvCell(e.typeName),
      sanitizeCsvCell(e.entryKind),
      sanitizeCsvCell(e.value),
      sanitizeCsvCell(e.note),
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
                      <th className="py-3 pl-4 pr-2 w-10 text-slate-400 font-medium">#</th>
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
                        <td colSpan={9} className="py-8 text-center text-slate-500">
                          No pay cycles recorded for this user.
                        </td>
                      </tr>
                    ) : (
                      sortedDetailCycles.map((c, idx) => (
                        <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                          <td className="py-2.5 pl-4 pr-2 font-mono tabular-nums text-slate-400">
                            {idx + 1}
                          </td>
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
                        <th className="py-3 pl-4 pr-2 w-10 text-slate-400 font-medium">#</th>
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
                          <td colSpan={8} className="py-8 text-center text-slate-500">
                            No ledger entries found.
                          </td>
                        </tr>
                      ) : (
                        sortedDetailEntries.map((e, idx) => (
                          <tr key={e.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                            <td className="py-2.5 pl-4 pr-2 font-mono tabular-nums text-slate-400">
                              {idx + 1}
                            </td>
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
                        <th className="py-2.5 pl-4 pr-2 w-10 text-slate-400 font-medium">#</th>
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
                            colSpan={4 + detailActiveMonths.length}
                            className="py-6 text-center text-slate-500"
                          >
                            No recurring matrix items.
                          </td>
                        </tr>
                      ) : (
                        sortedDetailMatrix.map((item, idx) => (
                          <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                            <td className="py-2.5 pl-4 pr-2 font-mono tabular-nums text-slate-400">
                              {idx + 1}
                            </td>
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
                        <th className="py-2.5 pl-4 pr-2 w-10 text-slate-400 font-medium">#</th>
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
                          <td colSpan={6} className="py-6 text-center text-slate-500">
                            No financial plans created.
                          </td>
                        </tr>
                      ) : (
                        sortedDetailPlans.map((p, idx) => (
                          <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                            <td className="py-2.5 pl-4 pr-2 font-mono tabular-nums text-slate-400">
                              {idx + 1}
                            </td>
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
                      <th className="py-3 pl-4 pr-2 w-10 text-slate-400 font-medium">#</th>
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
                    {sortedDetailTypes.map((t, idx) => (
                      <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                        <td className="py-2.5 pl-4 pr-2 font-mono tabular-nums text-slate-400">
                          {idx + 1}
                        </td>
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
            Inspect site-wide metrics, user-wise financial records, and submitted user feedbacks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <div className="inline-flex items-center p-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setAdminSection('users')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                adminSection === 'users'
                  ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Users & Reports
            </button>
            <button
              type="button"
              onClick={() => setAdminSection('feedbacks')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer transition-colors whitespace-nowrap ${
                adminSection === 'feedbacks'
                  ? 'bg-white dark:bg-[#111827] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>
                User Feedbacks ({feedbacks.length}
                {newFeedbackCount > 0 ? ` · ${newFeedbackCount} new` : ''})
              </span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              loadReport();
              loadFeedbacks();
            }}
            disabled={loading || feedbacksLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading || feedbacksLoading ? 'animate-spin' : ''}`}
            />
            <span>Refresh</span>
          </button>

          {adminSection === 'users' ? (
            <>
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
            </>
          ) : (
            <button
              type="button"
              onClick={exportFeedbacksCsv}
              disabled={sortedFeedbacks.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Feedbacks CSV</span>
            </button>
          )}
        </div>
      </div>

      {adminSection === 'users' && error && (
        <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {adminSection === 'users' && report && (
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
            <div className="relative w-full sm:flex-1 sm:min-w-[220px] max-w-md min-w-0 no-print">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter users by name or Gmail..."
                className="w-full min-w-0 max-w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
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
                    <th className="py-3 pl-4 pr-2 w-10 text-slate-400 font-medium">#</th>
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
                  {sortedRows.map((u, idx) => (
                    <tr
                      key={u.id}
                      onClick={() => loadUserDetails(u.id)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/30 cursor-pointer"
                    >
                      <td className="py-2.5 pl-4 pr-2 font-mono tabular-nums text-slate-400">
                        {idx + 1}
                      </td>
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

      {/* User Feedbacks Management Tab */}
      {adminSection === 'feedbacks' && (
        <div className="space-y-5">
          {feedbacksError && (
            <div className="p-4 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
              {feedbacksError}
            </div>
          )}

          {/* Feedback KPI Summary */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Total Feedbacks</div>
              <div className="font-mono text-2xl font-bold tabular-nums mt-1">
                {feedbacks.length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">New / Unreviewed</div>
              <div className="font-mono text-2xl font-bold tabular-nums text-sky-600 dark:text-sky-400 mt-1">
                {feedbacks.filter((f) => f.status === 'NEW').length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Reviewed / Planned</div>
              <div className="font-mono text-2xl font-bold tabular-nums text-violet-600 dark:text-violet-400 mt-1">
                {feedbacks.filter((f) => f.status === 'REVIEWED' || f.status === 'PLANNED').length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Resolved</div>
              <div className="font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {feedbacks.filter((f) => f.status === 'RESOLVED').length}
              </div>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 w-full sm:flex-1 sm:min-w-[260px] min-w-0">
              <div className="relative w-full sm:flex-1 sm:min-w-[200px] max-w-sm min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={feedbackSearch}
                  onChange={(e) => setFeedbackSearch(e.target.value)}
                  placeholder="Search user, subject, or message..."
                  className="w-full min-w-0 max-w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                />
              </div>
              <select
                value={feedbackCategoryFilter}
                onChange={(e) =>
                  setFeedbackCategoryFilter(e.target.value as 'ALL' | FeedbackCategory)
                }
                aria-label="Filter by category"
                className="w-full sm:w-auto min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs"
              >
                <option value="ALL">All Categories</option>
                <option value="FEATURE">Feature Request</option>
                <option value="IMPROVEMENT">Improvement</option>
                <option value="BUG">Bug Report</option>
                <option value="GENERAL">General</option>
              </select>
              <select
                value={feedbackStatusFilter}
                onChange={(e) =>
                  setFeedbackStatusFilter(e.target.value as 'ALL' | FeedbackStatus)
                }
                aria-label="Filter by status"
                className="w-full sm:w-auto min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="NEW">New</option>
                <option value="REVIEWED">Reviewed</option>
                <option value="PLANNED">Planned</option>
                <option value="RESOLVED">Resolved</option>
              </select>
            </div>

            <span className="text-xs text-slate-500 dark:text-slate-400">
              Showing {sortedFeedbacks.length} of {feedbacks.length} submissions
            </span>
          </div>

          {/* Feedbacks Table */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden">
            {selectedFeedbackIds.length > 0 && (
              <div className="px-4 py-2.5 border-b border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 flex flex-wrap items-center justify-between gap-2 no-print">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  <strong className="font-mono tabular-nums">
                    {selectedFeedbackIds.length}
                  </strong>{' '}
                  {selectedFeedbackIds.length === 1 ? 'feedback' : 'feedbacks'} selected
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={bulkDeletingFeedbacks || deletingFeedbackId !== null}
                    onClick={() => setSelectedFeedbackIds([])}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer disabled:opacity-50"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={bulkDeletingFeedbacks || deletingFeedbackId !== null}
                    onClick={handleBulkDeleteFeedbacks}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                  >
                    {bulkDeletingFeedbacks ? (
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {bulkDeletingFeedbacks
                        ? 'Deleting...'
                        : `Delete Selected (${selectedFeedbackIds.length})`}
                    </span>
                  </button>
                </div>
              </div>
            )}

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
                    <th className="py-3 pl-4 pr-2 w-9 no-print">
                      <input
                        type="checkbox"
                        checked={allVisibleFeedbacksSelected}
                        onChange={toggleSelectAllFeedbacks}
                        aria-label="Select all feedbacks"
                        className="rounded border-slate-300 dark:border-slate-700 accent-emerald-500 cursor-pointer"
                      />
                    </th>
                    <th className="py-3 px-2 w-10 text-slate-400 font-medium">#</th>
                    <th className="py-3 px-4">
                      <SortButton
                        label="Date"
                        active={fbSortKey === 'createdAt'}
                        direction={fbSortDir}
                        onClick={() => toggleFbSort('createdAt')}
                      />
                    </th>
                    <th className="py-3 px-3">
                      <SortButton
                        label="User"
                        active={fbSortKey === 'userName'}
                        direction={fbSortDir}
                        onClick={() => toggleFbSort('userName')}
                      />
                    </th>
                    <th className="py-3 px-3">
                      <SortButton
                        label="Category"
                        active={fbSortKey === 'category'}
                        direction={fbSortDir}
                        onClick={() => toggleFbSort('category')}
                      />
                    </th>
                    <th className="py-3 px-3 text-center">
                      <SortButton
                        label="Rating"
                        align="center"
                        active={fbSortKey === 'rating'}
                        direction={fbSortDir}
                        onClick={() => toggleFbSort('rating')}
                      />
                    </th>
                    <th className="py-3 px-3">
                      <SortButton
                        label="Subject & Message"
                        active={fbSortKey === 'subject'}
                        direction={fbSortDir}
                        onClick={() => toggleFbSort('subject')}
                      />
                    </th>
                    <th className="py-3 px-3">
                      <SortButton
                        label="Status"
                        active={fbSortKey === 'status'}
                        direction={fbSortDir}
                        onClick={() => toggleFbSort('status')}
                      />
                    </th>
                    <th className="py-3 px-4 text-right no-print">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {sortedFeedbacks.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-slate-500">
                        {feedbacksLoading
                          ? 'Loading user feedbacks...'
                          : 'No user feedback submissions match your filters.'}
                      </td>
                    </tr>
                  ) : (
                    sortedFeedbacks.map((fb, idx) => {
                      const st = FEEDBACK_STATUS_LABELS[fb.status] || FEEDBACK_STATUS_LABELS.NEW;
                      const isSelected = selectedFeedbackSet.has(fb.id);
                      return (
                        <tr
                          key={fb.id}
                          onClick={() => openFeedbackModal(fb)}
                          className={`cursor-pointer align-top ${
                            isSelected
                              ? 'bg-emerald-50/60 dark:bg-emerald-950/20'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                          }`}
                        >
                          <td
                            className="py-3 pl-4 pr-2 no-print"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelectFeedback(fb.id)}
                              aria-label={`Select feedback ${fb.subject}`}
                              className="rounded border-slate-300 dark:border-slate-700 accent-emerald-500 cursor-pointer"
                            />
                          </td>
                          <td className="py-3 px-2 font-mono tabular-nums text-slate-400">
                            {idx + 1}
                          </td>
                          <td className="py-3 px-4 font-mono whitespace-nowrap text-slate-500">
                            {formatDisplayDate(fb.createdAt.slice(0, 10), preferences.dateFormat)}
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {fb.userName}
                            </div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {fb.userEmail}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                            {FEEDBACK_CATEGORY_LABELS[fb.category] || fb.category}
                          </td>
                          <td className="py-3 px-3 text-center font-mono tabular-nums whitespace-nowrap">
                            <span className="inline-flex items-center gap-1">
                              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                              <span>{fb.rating}/5</span>
                            </span>
                          </td>
                          <td className="py-3 px-3 max-w-md">
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {fb.subject}
                            </div>
                            <div className="text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                              {fb.message}
                            </div>
                            {fb.adminNote && (
                              <div className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 truncate">
                                Reply: {fb.adminNote}
                              </div>
                            )}
                          </td>
                          <td className={`py-3 px-3 font-semibold whitespace-nowrap ${st.className}`}>
                            {st.label}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap no-print">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openFeedbackModal(fb);
                                }}
                                className="text-emerald-600 dark:text-emerald-400 font-medium hover:underline cursor-pointer"
                              >
                                Review
                              </button>
                              <button
                                type="button"
                                disabled={deletingFeedbackId !== null || bulkDeletingFeedbacks || savingFeedback}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteFeedback(fb.id, fb.subject);
                                }}
                                aria-label={`Delete feedback ${fb.subject}`}
                                className="p-1 rounded text-slate-400 hover:text-red-500 cursor-pointer disabled:opacity-50"
                              >
                                {deletingFeedbackId === fb.id ? (
                                  <span className="w-3.5 h-3.5 border-2 border-red-500 border-t-transparent rounded-full animate-spin block" />
                                ) : (
                                  <Trash2 className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Mobile Feedback Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800/80">
              {sortedFeedbacks.length > 0 && (
                <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-900/40 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 no-print">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allVisibleFeedbacksSelected}
                      onChange={toggleSelectAllFeedbacks}
                      className="rounded border-slate-300 dark:border-slate-700 accent-emerald-500 cursor-pointer"
                    />
                    <span>Select all ({sortedFeedbacks.length})</span>
                  </label>
                  <span className="font-mono text-[11px]">#1–{sortedFeedbacks.length}</span>
                </div>
              )}
              {sortedFeedbacks.length === 0 ? (
                <div className="py-8 px-4 text-center text-xs text-slate-500">
                  {feedbacksLoading
                    ? 'Loading user feedbacks...'
                    : 'No user feedback submissions match your filters.'}
                </div>
              ) : (
                sortedFeedbacks.map((fb, idx) => {
                  const st = FEEDBACK_STATUS_LABELS[fb.status] || FEEDBACK_STATUS_LABELS.NEW;
                  const isSelected = selectedFeedbackSet.has(fb.id);
                  return (
                    <div
                      key={fb.id}
                      className={`p-4 flex items-start gap-2.5 ${
                        isSelected ? 'bg-emerald-50/50 dark:bg-emerald-950/20' : ''
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectFeedback(fb.id)}
                        aria-label={`Select feedback ${fb.subject}`}
                        className="mt-1 rounded border-slate-300 dark:border-slate-700 accent-emerald-500 cursor-pointer shrink-0 no-print"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <button
                          type="button"
                          onClick={() => openFeedbackModal(fb)}
                          className="w-full text-left space-y-1.5 cursor-pointer"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                              <span className="font-mono text-xs text-slate-400 mr-1.5 tabular-nums">
                                #{idx + 1}
                              </span>
                              {fb.subject}
                            </div>
                            <span className={`text-xs font-semibold shrink-0 ${st.className}`}>
                              {st.label}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500">
                            {fb.userName} · {FEEDBACK_CATEGORY_LABELS[fb.category]} · {fb.rating}/5 ·{' '}
                            {formatDisplayDate(fb.createdAt.slice(0, 10), preferences.dateFormat)}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                            {fb.message}
                          </p>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Feedback Inspection & Reply Modal */}
      {selectedFeedback && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {FEEDBACK_CATEGORY_LABELS[selectedFeedback.category]} ·{' '}
                  {selectedFeedback.rating}/5 stars ·{' '}
                  {formatDisplayDate(
                    selectedFeedback.createdAt.slice(0, 10),
                    preferences.dateFormat
                  )}
                </div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white mt-0.5">
                  {selectedFeedback.subject}
                </h3>
                <div className="text-xs text-slate-500 font-mono truncate">
                  {selectedFeedback.userName} ({selectedFeedback.userEmail})
                </div>
              </div>
              <button
                type="button"
                disabled={savingFeedback || deletingFeedbackId !== null}
                onClick={() => setSelectedFeedback(null)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0 disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 text-xs sm:text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto">
              {selectedFeedback.message}
            </div>

            <form onSubmit={handleSaveFeedback} className="space-y-3.5 min-w-0">
              <div className="space-y-1 min-w-0">
                <label className="block text-xs font-medium text-slate-500">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as FeedbackStatus)}
                  className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                >
                  <option value="NEW">New</option>
                  <option value="REVIEWED">Reviewed</option>
                  <option value="PLANNED">Planned</option>
                  <option value="RESOLVED">Resolved</option>
                </select>
              </div>

              <div className="space-y-1 min-w-0">
                <label className="block text-xs font-medium text-slate-500">
                  Admin / Developer Reply Note (visible to the user)
                </label>
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={editAdminNote}
                  onChange={(e) => setEditAdminNote(e.target.value)}
                  placeholder="Write a status note or reply for the user..."
                  className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm resize-y"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  disabled={savingFeedback || deletingFeedbackId !== null}
                  onClick={() => handleDeleteFeedback(selectedFeedback.id, selectedFeedback.subject)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 dark:border-red-900/50 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer disabled:opacity-50"
                >
                  {deletingFeedbackId === selectedFeedback.id ? (
                    <span className="w-3.5 h-3.5 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>{deletingFeedbackId === selectedFeedback.id ? 'Deleting...' : 'Delete'}</span>
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={savingFeedback || deletingFeedbackId !== null}
                    onClick={() => setSelectedFeedback(null)}
                    className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingFeedback || deletingFeedbackId !== null}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {savingFeedback && (
                      <span className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    )}
                    <span>{savingFeedback ? 'Saving...' : 'Save Update'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
