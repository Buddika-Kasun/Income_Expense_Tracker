import {
  ArrowRight,
  Database,
  Download,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Terminal,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useConfirm } from './ConfirmDialog';
import { apiRequest } from '../lib/api';
import { formatCurrency } from '../lib/formatters';
import {
  DevDiagnosticsPayload,
  DevTestAccountSummary,
  WorkspaceBootstrap,
} from '../shared/types';

interface DevViewProps {
  workspace: WorkspaceBootstrap;
  onReloadWorkspace: () => Promise<void>;
  onSwitchToTestAccount: (testUserId: number, navigateToOverview?: boolean) => Promise<void>;
  onExitTestAccount: () => Promise<void>;
}

export function DevView({
  workspace,
  onReloadWorkspace,
  onSwitchToTestAccount,
  onExitTestAccount,
}: DevViewProps) {
  const [testAccounts, setTestAccounts] = useState<DevTestAccountSummary[]>([]);
  const [selectedTestId, setSelectedTestId] = useState<number | null>(
    workspace.activeTestAccount?.id ?? null
  );
  const [diag, setDiag] = useState<DevDiagnosticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'reset' | 'wipe' | null>(null);
  const [deletingAccountId, setDeletingAccountId] = useState<number | null>(null);
  const inFlightRef = useRef(false);
  const confirm = useConfirm();

  // Create QA Test Account form
  const [newAccName, setNewAccName] = useState('');
  const [newAccSeed, setNewAccSeed] = useState(true);

  const loadDevData = useCallback(
    async (explicitTargetId?: number | null) => {
      setLoading(true);
      setError(null);
      try {
        const listRes = await apiRequest<{ accounts: DevTestAccountSummary[] }>(
          '/api/dev/test-accounts'
        );
        setTestAccounts(listRes.accounts);

        const targetId =
          explicitTargetId ??
          workspace.activeTestAccount?.id ??
          selectedTestId ??
          listRes.accounts[0]?.id ??
          null;

        if (targetId && listRes.accounts.some((a) => a.id === targetId)) {
          setSelectedTestId(targetId);
          const d = await apiRequest<DevDiagnosticsPayload>(
            `/api/dev/diagnostics?testUserId=${targetId}`
          );
          setDiag(d);
        } else if (listRes.accounts[0]) {
          const firstId = listRes.accounts[0].id;
          setSelectedTestId(firstId);
          const d = await apiRequest<DevDiagnosticsPayload>(
            `/api/dev/diagnostics?testUserId=${firstId}`
          );
          setDiag(d);
        }
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load Dev QA environment');
      } finally {
        setLoading(false);
      }
    },
    [selectedTestId, workspace.activeTestAccount?.id]
  );

  useEffect(() => {
    loadDevData();
  }, [loadDevData]);

  const handleSelectTarget = async (id: number) => {
    setSelectedTestId(id);
    setConfirmAction(null);
    await loadDevData(id);
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current || actionBusy !== null) return;
    inFlightRef.current = true;
    setActionBusy('create-account');
    setError(null);
    setFeedback(null);
    try {
      const created = await apiRequest<{ id: number; name: string }>('/api/dev/test-accounts', {
        method: 'POST',
        body: JSON.stringify({
          name: newAccName.trim() || undefined,
          seedSample: newAccSeed,
        }),
      });
      setNewAccName('');
      await loadDevData(created.id);
      setFeedback(`Created isolated QA test account "${created.name}".`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create QA test account');
    } finally {
      inFlightRef.current = false;
      setActionBusy(null);
    }
  };

  const handleDeleteAccount = async (id: number) => {
    if (inFlightRef.current || actionBusy !== null) return;
    inFlightRef.current = true;
    setActionBusy(`del-${id}`);
    setError(null);
    setFeedback(null);
    try {
      if (workspace.activeTestAccount?.id === id) {
        await onExitTestAccount();
      }
      await apiRequest(`/api/dev/test-accounts/${id}`, { method: 'DELETE' });
      setDeletingAccountId(null);
      await loadDevData(null);
      setFeedback('Deleted QA test account.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete QA test account');
    } finally {
      inFlightRef.current = false;
      setActionBusy(null);
    }
  };

  const handleSwitchAccount = async (accId: number) => {
    if (inFlightRef.current || actionBusy !== null) return;
    inFlightRef.current = true;
    setActionBusy(`switch-${accId}`);
    setError(null);
    try {
      await onSwitchToTestAccount(accId, true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to switch QA account');
    } finally {
      inFlightRef.current = false;
      setActionBusy(null);
    }
  };

  const handleExitMode = async () => {
    if (inFlightRef.current || actionBusy !== null) return;
    inFlightRef.current = true;
    setActionBusy('exit-test');
    setError(null);
    try {
      await onExitTestAccount();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to exit QA test mode');
    } finally {
      inFlightRef.current = false;
      setActionBusy(null);
    }
  };

  const runQaAction = async (
    key: string,
    endpoint: string,
    successMessage: string
  ) => {
    if (!selectedTestId || inFlightRef.current || actionBusy !== null) return;
    inFlightRef.current = true;
    setActionBusy(key);
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(endpoint, {
        method: 'POST',
        body: JSON.stringify({ testUserId: selectedTestId }),
      });
      setConfirmAction(null);
      if (workspace.activeTestAccount?.id === selectedTestId) {
        await onReloadWorkspace();
      }
      await loadDevData(selectedTestId);
      setFeedback(successMessage);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      inFlightRef.current = false;
      setActionBusy(null);
    }
  };

  const downloadSnapshot = () => {
    const safeSnapshot = {
      exportedAt: new Date().toISOString(),
      mode: workspace.activeTestAccount ? 'QA_TEST_ACCOUNT' : 'PERSONAL_ACCOUNT',
      account: workspace.activeTestAccount || {
        id: workspace.user.id,
        name: workspace.user.name,
        email: workspace.user.email,
      },
      preferences: workspace.preferences,
      counts: {
        types: workspace.types.length,
        cycles: workspace.cycles.length,
        entries: workspace.entries.length,
        matrixItems: workspace.matrix.items.length,
        widgets: workspace.widgets.length,
        plans: workspace.plans.length,
      },
      cycles: workspace.cycles,
      types: workspace.types,
      entries: workspace.entries,
      matrix: workspace.matrix,
      plans: workspace.plans,
      overall: workspace.overall,
    };

    const blob = new Blob([JSON.stringify(safeSnapshot, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `finpulse_qa_snapshot_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Terminal className="w-4 h-4 text-emerald-500" />
            <h1 className="font-display text-lg font-semibold">Developer Sandbox & QA Accounts</h1>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Your personal account (<span className="font-mono">{workspace.user.email}</span>) stays
            protected for normal personal use. Switch into an isolated QA Test Account below to test
            the full site freely.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadDevData(selectedTestId)}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh QA State</span>
        </button>
      </div>

      {/* Active Mode Banner */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            {workspace.activeTestAccount
              ? `Currently Using QA Test Account: ${workspace.activeTestAccount.name}`
              : `Currently Using Personal Account: ${workspace.user.name}`}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {workspace.activeTestAccount
              ? `All Overview, Ledger, Matrix, Analytics, and Customize actions are isolated inside ${workspace.activeTestAccount.email}. Your personal finances are untouched.`
              : 'You are viewing your own personal workspace. Pick any QA Test Account below to test the full site as a test user.'}
          </div>
        </div>

        {workspace.activeTestAccount && (
          <button
            type="button"
            disabled={actionBusy !== null}
            onClick={() => void handleExitMode()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            {actionBusy === 'exit-test' ? (
              <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
            ) : (
              <LogOut className="w-3.5 h-3.5" />
            )}
            <span>{actionBusy === 'exit-test' ? 'Returning...' : 'Return to Personal Account'}</span>
          </button>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {feedback && (
        <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-700 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      {/* Isolated QA Test Accounts Manager */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold">QA Test Accounts</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Open any test account to use the full FinPulse interface (add entries, cycles, matrix
              checks, cards, and settings) completely separate from your personal account.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleCreateAccount}
          className="flex flex-wrap items-center gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800"
        >
          <input
            type="text"
            value={newAccName}
            onChange={(e) => setNewAccName(e.target.value)}
            placeholder="New QA test account name (e.g. QA Empty State, QA High Spend)"
            className="w-full sm:flex-1 sm:min-w-[220px] min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
          />
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={newAccSeed}
              onChange={(e) => setNewAccSeed(e.target.checked)}
            />
            <span>Seed starter sample data</span>
          </label>
          <button
            type="submit"
            disabled={actionBusy !== null}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{actionBusy === 'create-account' ? 'Creating...' : 'Create Test Account'}</span>
          </button>
        </form>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {testAccounts.map((acc) => {
            const isActiveInSite = workspace.activeTestAccount?.id === acc.id;
            const isSelectedForTools = selectedTestId === acc.id;

            return (
              <div
                key={acc.id}
                className={`p-4 rounded-xl border transition-colors space-y-3 ${
                  isSelectedForTools
                    ? 'border-emerald-500/70 bg-emerald-500/5'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-semibold truncate">{acc.name}</span>
                      {isActiveInSite && (
                        <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          · Active in App
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 truncate">{acc.email}</div>
                  </div>

                  {testAccounts.length > 1 && (
                    deletingAccountId === acc.id ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDeleteAccount(acc.id)}
                          disabled={actionBusy !== null}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-red-600 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                        >
                          {actionBusy === `del-${acc.id}` && (
                            <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          )}
                          <span>{actionBusy === `del-${acc.id}` ? 'Deleting...' : 'Confirm'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy !== null}
                          onClick={() => setDeletingAccountId(null)}
                          className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] cursor-pointer disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={actionBusy !== null}
                        onClick={() => setDeletingAccountId(acc.id)}
                        aria-label={`Delete ${acc.name}`}
                        className="p-1.5 rounded text-slate-400 hover:text-red-500 cursor-pointer shrink-0 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div>
                    <div className="text-slate-500 text-[11px]">Cycles</div>
                    <div className="font-mono font-semibold tabular-nums">{acc.cyclesCount}</div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-[11px]">Entries</div>
                    <div className="font-mono font-semibold tabular-nums">{acc.entriesCount}</div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-[11px]">Income</div>
                    <div className="font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatCurrency(acc.totalIncome, workspace.preferences)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-[11px]">Outflow</div>
                    <div className="font-mono font-semibold tabular-nums">
                      {formatCurrency(acc.totalOutflow, workspace.preferences)}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {isActiveInSite ? (
                    <button
                      type="button"
                      disabled={actionBusy !== null}
                      onClick={() => void handleExitMode()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer disabled:opacity-60"
                    >
                      {actionBusy === 'exit-test' ? (
                        <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                      ) : (
                        <LogOut className="w-3.5 h-3.5" />
                      )}
                      <span>{actionBusy === 'exit-test' ? 'Exiting...' : 'Exit Test Mode'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={actionBusy !== null}
                      onClick={() => void handleSwitchAccount(acc.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {actionBusy === `switch-${acc.id}` ? (
                        <>
                          <span className="w-3.5 h-3.5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                          <span>Opening...</span>
                        </>
                      ) : (
                        <>
                          <span>Open Site as Test User</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  )}

                  {!isSelectedForTools && (
                    <button
                      type="button"
                      disabled={actionBusy !== null || loading}
                      onClick={() => handleSelectTarget(acc.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-50"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>Select for QA Tools</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {diag && (
        <>
          {/* Runtime & Env Diagnostics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-1">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <Database className="w-3.5 h-3.5" />
                <span>Database Latency</span>
              </div>
              <div className="font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {diag.dbLatencyMs} ms
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">Server Runtime</div>
              <div className="font-mono text-xl font-bold">{diag.nodeEnv}</div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">ADMIN_EMAILS Env</div>
              <div className="text-sm font-semibold">
                {diag.envRolesActive.adminEnvSet
                  ? 'Configured in Secrets'
                  : 'Not Set (Preview Fallback)'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 space-y-1">
              <div className="text-xs text-slate-500 dark:text-slate-400">DEV_EMAILS Env</div>
              <div className="text-sm font-semibold">
                {diag.envRolesActive.devEnvSet
                  ? 'Configured in Secrets'
                  : 'Not Set (Preview Fallback)'}
              </div>
            </div>
          </div>

          {/* Record Counts for Selected QA Test Account */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
            <h2 className="font-display text-sm font-semibold">
              Selected QA Account Counts ({diag.targetUserName})
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              {[
                { label: 'Pay Cycles', val: diag.counts.cycles },
                { label: 'Ledger Entries', val: diag.counts.entries },
                { label: 'Custom Types', val: diag.counts.customTypes },
                { label: 'Matrix Items', val: diag.counts.matrixItems },
                { label: 'Dashboard Cards', val: diag.counts.widgets },
                { label: 'Financial Plans', val: diag.counts.plans },
              ].map((item) => (
                <div
                  key={item.label}
                  className="p-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40"
                >
                  <div className="text-slate-500 dark:text-slate-400">{item.label}</div>
                  <div className="font-mono text-lg font-bold tabular-nums mt-0.5">{item.val}</div>
                </div>
              ))}
            </div>
          </div>

          {/* QA Generators & Tools targeting ONLY the selected QA Test Account */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
            <div>
              <h2 className="font-display text-sm font-semibold">
                QA Dataset Generators ({diag.targetUserName})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                All actions below apply strictly to{' '}
                <span className="font-mono">{diag.targetUserEmail}</span> and never modify your
                personal account.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
                <div>
                  <h3 className="text-xs font-semibold">Seed 2025 Historical Cycles</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Generates closed 2025 pay cycles in this QA test account to test Year-over-Year
                    (YoY) and multi-cycle charts.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={actionBusy !== null}
                  onClick={async () => {
                    const ok = await confirm({
                      title: 'Seed 2025 Historical Data?',
                      description: `Generate closed 2025 pay cycles inside QA test account "${diag.targetUserName}"?`,
                      confirmText: 'Seed Data',
                      tone: 'warning',
                    });
                    if (ok) {
                      await runQaAction(
                        'yoy',
                        '/api/dev/seed-yoy',
                        `Seeded 2025 historical cycles into ${diag.targetUserName}.`
                      );
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-50 self-start"
                >
                  {actionBusy === 'yoy' ? (
                    <span className="w-3.5 h-3.5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>{actionBusy === 'yoy' ? 'Seeding...' : 'Seed 2025 YoY Data'}</span>
                </button>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
                <div>
                  <h3 className="text-xs font-semibold">Download Active Workspace JSON</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Exports the currently active workspace (cycles, entries, matrix, plans, totals)
                    as a JSON snapshot for QA checks.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={downloadSnapshot}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer self-start"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download JSON Snapshot</span>
                </button>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
                <div>
                  <h3 className="text-xs font-semibold">Reset QA Account to Starter Sample</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Restores {diag.targetUserName} back to the clean starter dataset with default
                    cycles and entries.
                  </p>
                </div>
                {confirmAction === 'reset' ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={actionBusy !== null}
                      onClick={() =>
                        runQaAction(
                          'reset',
                          '/api/dev/reset-sample',
                          `Restored ${diag.targetUserName} to starter sample.`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {actionBusy === 'reset' && (
                        <span className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                      )}
                      <span>{actionBusy === 'reset' ? 'Resetting...' : 'Confirm Reset'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy !== null}
                      onClick={() => setConfirmAction(null)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={actionBusy !== null}
                    onClick={() => setConfirmAction('reset')}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-300 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 text-xs font-medium cursor-pointer self-start disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Sample Data</span>
                  </button>
                )}
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3">
                <div>
                  <h3 className="text-xs font-semibold">Wipe QA Account (Test Empty States)</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Clears cycles, entries, matrix items, and plans inside {diag.targetUserName} to
                    verify zero-data states.
                  </p>
                </div>
                {confirmAction === 'wipe' ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={actionBusy !== null}
                      onClick={() =>
                        runQaAction(
                          'wipe',
                          '/api/dev/wipe-data',
                          `Cleared all test records inside ${diag.targetUserName}.`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {actionBusy === 'wipe' && (
                        <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      )}
                      <span>{actionBusy === 'wipe' ? 'Wiping...' : 'Confirm Wipe'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy !== null}
                      onClick={() => setConfirmAction(null)}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={actionBusy !== null}
                    onClick={() => setConfirmAction('wipe')}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 text-xs font-medium hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer self-start disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Wipe QA Account Data</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
