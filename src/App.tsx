import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from "firebase/auth";
import { AnimatePresence, motion } from "motion/react";
import {
  BarChart3,
  BookOpen,
  CalendarCheck2,
  LayoutDashboard,
  LogOut,
  Moon,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Terminal,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminView } from "./components/AdminView";
import { AnalyticsPlansView } from "./components/AnalyticsPlansView";
import { AuthGate } from "./components/AuthGate";
import { CustomizeView } from "./components/CustomizeView";
import { DevView } from "./components/DevView";
import { LedgerView } from "./components/LedgerView";
import { MatrixView } from "./components/MatrixView";
import { OverviewView } from "./components/OverviewView";
import { SheetImporterModal } from "./components/SheetImporterModal";
import {
  apiRequest,
  setAuthTokenProvider,
  setDevTestAccountId,
} from "./lib/api";
import { auth, googleAuthProvider } from "./lib/firebase";
import {
  ChartVariant,
  CustomTypeItem,
  CycleStatus,
  DashboardWidgetItem,
  FinancialPlanItem,
  SafeCardConfig,
  ThemeMode,
  TypeNature,
  UserPreferences,
  WorkspaceBootstrap,
} from "./shared/types";
import { MatrixItemDetailView } from "./components/MatrixItemDetailView";
import { usePullToRefresh } from "./lib/usePullToRefresh";
import { PullToRefreshSpinner } from "./components/PullToRefreshSpinner";

type ActiveTab =
  | "overview"
  | "ledger"
  | "matrix"
  | "analytics"
  | "customize"
  | "admin"
  | "dev";

interface NavItem {
  id: ActiveTab;
  label: string;
  mobileLabel: string;
  icon: typeof LayoutDashboard;
}

const BASE_NAV_ITEMS: NavItem[] = [
  {
    id: "overview",
    label: "Overview",
    mobileLabel: "Overview",
    icon: LayoutDashboard,
  },
  { id: "ledger", label: "Ledger", mobileLabel: "Ledger", icon: BookOpen },
  {
    id: "matrix",
    label: "To-Do Matrix",
    mobileLabel: "Matrix",
    icon: CalendarCheck2,
  },
  {
    id: "analytics",
    label: "Analytics",
    mobileLabel: "Analytics",
    icon: BarChart3,
  },
  {
    id: "customize",
    label: "Customize",
    mobileLabel: "Setup",
    icon: SlidersHorizontal,
  },
];

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [workspace, setWorkspace] = useState<WorkspaceBootstrap | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [selectedCycleId, setSelectedCycleId] = useState<number | null>(null);
  const [localTheme, setLocalTheme] = useState<ThemeMode>("dark");

  const [quickEntryOpen, setQuickEntryOpen] = useState(false);
  const [qeDate, setQeDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [qeName, setQeName] = useState("");
  const [qeValue, setQeValue] = useState("");
  const [qeTypeId, setQeTypeId] = useState<number>(0);
  const [qeNote, setQeNote] = useState("");

  const [importerOpen, setImporterOpen] = useState(false);

  // ← NEW: flag that asks LedgerView to auto-open its cycle modal
  const [requestCycleModal, setRequestCycleModal] = useState(false);
  const [matrixDetailItemId, setMatrixDetailItemId] = useState<number | null>(
    null,
  );

  const resolvedDark = (() => {
    const mode = workspace?.preferences.theme || localTheme;
    if (mode === "system") {
      return typeof window !== "undefined"
        ? window.matchMedia("(prefers-color-scheme: dark)").matches
        : true;
    }
    return mode === "dark";
  })();

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedDark) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    if (workspace?.preferences.accentColor) {
      root.style.setProperty(
        "--accent-color",
        workspace.preferences.accentColor,
      );
    }
  }, [resolvedDark, workspace?.preferences.accentColor]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (user) {
        setAuthTokenProvider(() => user.getIdToken());
      } else {
        setAuthTokenProvider(async () => null);
        setWorkspace(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const loadWorkspace = useCallback(async (cycleId?: number | null) => {
    setLoadingWorkspace(true);
    setBannerError(null);
    try {
      const qs = cycleId ? `?cycleId=${cycleId}` : "";
      const data = await apiRequest<WorkspaceBootstrap>(`/api/auth/me${qs}`);
      setWorkspace(data);
      if (data.analytics?.cycle.id && !cycleId) {
        setSelectedCycleId(data.analytics.cycle.id);
      } else if (!data.analytics && !cycleId) {
        setSelectedCycleId(null);
      }
      if (data.types.length > 0) {
        setQeTypeId((prev) =>
          prev && data.types.some((t) => t.id === prev)
            ? prev
            : data.types.find((t) => t.kind === "EXPENSE")?.id ||
              data.types[0].id,
        );
      }
    } catch (err: unknown) {
      setBannerError(
        err instanceof Error ? err.message : "Unable to load workspace",
      );
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  const { pullDistance, refreshing } = usePullToRefresh({
    onRefresh: async () => {
      if (firebaseUser) {
        await loadWorkspace(selectedCycleId);
      }
    },
  });

  const visibleNavItems = useMemo<NavItem[]>(() => {
    const items = [...BASE_NAV_ITEMS];
    if (workspace?.user.isAdmin) {
      items.push({
        id: "admin",
        label: "Admin",
        mobileLabel: "Admin",
        icon: ShieldCheck,
      });
    }
    if (workspace?.user.isDev) {
      items.push({
        id: "dev",
        label: "Dev Tools",
        mobileLabel: "Dev",
        icon: Terminal,
      });
    }
    return items;
  }, [workspace?.user.isAdmin, workspace?.user.isDev]);

  useEffect(() => {
    if (!workspace) return;
    if (activeTab === "admin" && !workspace.user.isAdmin) {
      setActiveTab("overview");
    } else if (activeTab === "dev" && !workspace.user.isDev) {
      setActiveTab("overview");
    }
  }, [activeTab, workspace]);

  useEffect(() => {
    if (firebaseUser) {
      loadWorkspace(selectedCycleId);
    }
  }, [firebaseUser, selectedCycleId, loadWorkspace]);

  const handleGoogleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: unknown) {
      setAuthError(
        err instanceof Error
          ? err.message
          : "Google Sign-In was cancelled or failed.",
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setDevTestAccountId(null);
    await signOut(auth);
    setSelectedCycleId(null);
  };

  const handleSwitchToTestAccount = async (
    testUserId: number,
    navigateToOverview = false,
  ) => {
    setDevTestAccountId(testUserId);
    if (selectedCycleId === null) {
      await loadWorkspace(null);
    } else {
      setSelectedCycleId(null);
    }
    if (navigateToOverview) {
      setActiveTab("overview");
    }
  };

  const handleExitTestAccount = async () => {
    setDevTestAccountId(null);
    if (selectedCycleId === null) {
      await loadWorkspace(null);
    } else {
      setSelectedCycleId(null);
    }
  };

  const handleUpdatePreferences = async (patch: Partial<UserPreferences>) => {
    if (!workspace) return;
    setWorkspace({
      ...workspace,
      preferences: { ...workspace.preferences, ...patch },
    });
    await apiRequest("/api/preferences", {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    await loadWorkspace(selectedCycleId);
  };

  const handleToggleTheme = () => {
    const nextTheme: ThemeMode = resolvedDark ? "light" : "dark";
    setLocalTheme(nextTheme);
    if (workspace) {
      handleUpdatePreferences({ theme: nextTheme });
    }
  };

  const handleUpdateWidgets = async (nextWidgets: DashboardWidgetItem[]) => {
    if (!workspace) return;
    setWorkspace({ ...workspace, widgets: nextWidgets });
    await apiRequest("/api/widgets/layout", {
      method: "PUT",
      body: JSON.stringify({ widgets: nextWidgets }),
    });
  };

  const handleAddWidget = async (payload: {
    kind: "KPI" | "CHART";
    title: string;
    chartType: ChartVariant;
    colSpan: number;
    config: SafeCardConfig;
  }) => {
    await apiRequest("/api/widgets", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await loadWorkspace(selectedCycleId);
  };

  const handleDeleteWidget = async (id: number) => {
    await apiRequest(`/api/widgets/${id}`, { method: "DELETE" });
    await loadWorkspace(selectedCycleId);
  };

  const handleResetWidgets = async () => {
    await apiRequest("/api/widgets/reset", { method: "POST" });
    await loadWorkspace(selectedCycleId);
  };

  const handleCreateCycle = async (payload: {
    title: string;
    startDate: string;
    endDate?: string;
    expectedEnd?: string;
    status: CycleStatus;
  }) => {
    const created = await apiRequest<{ id: number }>("/api/cycles", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setSelectedCycleId(created.id);
    await loadWorkspace(created.id);
  };

  // ← NEW: jump to Ledger tab and request its cycle-creation modal
  const handleCreateFirstCycle = () => {
    setActiveTab("ledger");
    setRequestCycleModal(true);
  };

  const handleUpdateCycle = async (
    cycleId: number,
    payload: {
      title: string;
      startDate: string;
      endDate?: string | null;
      expectedEnd?: string;
      status: CycleStatus;
    },
  ) => {
    await apiRequest(`/api/cycles/${cycleId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    await loadWorkspace(cycleId);
  };

  const handleCloseCycle = async (
    cycleId: number,
    payload: {
      endDate: string;
      createNextCycle: boolean;
      nextTitle: string;
      rolloverBalance: number;
    },
  ) => {
    const res = await apiRequest<{ nextCycle?: { id: number } | null }>(
      `/api/cycles/${cycleId}/close`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      },
    );
    const nextId = res.nextCycle?.id ?? cycleId;
    setSelectedCycleId(nextId);
    await loadWorkspace(nextId);
  };

  const handleSaveEntry = async (
    cycleId: number,
    payload: {
      id?: number;
      typeId: number;
      date: string;
      name: string;
      value: number;
      note: string;
    },
  ) => {
    if (payload.id) {
      await apiRequest(`/api/entries/${payload.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
    } else {
      await apiRequest(`/api/cycles/${cycleId}/entries`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
    }
    await loadWorkspace(selectedCycleId);
  };

  const handleDeleteEntry = async (entryId: number) => {
    await apiRequest(`/api/entries/${entryId}`, { method: "DELETE" });
    await loadWorkspace(selectedCycleId);
  };

  const handleToggleCheckoff = async (
    itemId: number,
    monthKey: string,
    isPaid: boolean,
    actualAmount: number | null,
  ) => {
    await apiRequest(
      `/api/matrix/${itemId}/checkoff/${encodeURIComponent(monthKey)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ isPaid, actualAmount }),
      },
    );
    await loadWorkspace(selectedCycleId);
  };

  const handleAddMonth = async (monthKey?: string) => {
    await apiRequest("/api/matrix/months", {
      method: "POST",
      body: JSON.stringify({ monthKey }),
    });
    await loadWorkspace(selectedCycleId);
  };

  const handleRemoveMonth = async (monthKey: string) => {
    await apiRequest(`/api/matrix/months/${encodeURIComponent(monthKey)}`, {
      method: "DELETE",
    });
    await loadWorkspace(selectedCycleId);
  };

  const handleCreateMatrixItem = async (payload: {
    name: string;
    plannedValue: number;
    typeId: number;
  }) => {
    await apiRequest("/api/matrix", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await loadWorkspace(selectedCycleId);
  };

  const handleUpdateMatrixItem = async (
    itemId: number,
    payload: {
      name?: string;
      plannedValue?: number;
      isActive?: boolean;
      typeId?: number;
    },
  ) => {
    await apiRequest(`/api/matrix/${itemId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    await loadWorkspace(selectedCycleId);
  };

  const handleDeleteMatrixItem = async (itemId: number) => {
    await apiRequest(`/api/matrix/${itemId}`, { method: "DELETE" });
    await loadWorkspace(selectedCycleId);
  };

  const handleCreateType = async (payload: {
    kind: TypeNature;
    name: string;
    color: string;
    icon: string;
  }) => {
    await apiRequest("/api/types", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await loadWorkspace(selectedCycleId);
  };

  const handleUpdateType = async (
    id: number,
    patch: Partial<CustomTypeItem>,
  ) => {
    await apiRequest(`/api/types/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    await loadWorkspace(selectedCycleId);
  };

  const handleDeleteType = async (id: number) => {
    await apiRequest(`/api/types/${id}`, { method: "DELETE" });
    await loadWorkspace(selectedCycleId);
  };

  const handleCreatePlan = async (payload: {
    title: string;
    targetAmount: number;
    currentAmount: number;
    targetDate: string;
    color: string;
    note: string;
  }) => {
    await apiRequest("/api/plans", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await loadWorkspace(selectedCycleId);
  };

  const handleUpdatePlan = async (
    id: number,
    payload: Partial<FinancialPlanItem>,
  ) => {
    await apiRequest(`/api/plans/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    await loadWorkspace(selectedCycleId);
  };

  const handleDeletePlan = async (id: number) => {
    await apiRequest(`/api/plans/${id}`, { method: "DELETE" });
    await loadWorkspace(selectedCycleId);
  };

  const handleClaimInitialRoles = async () => {
    await apiRequest("/api/roles/claim-initial", { method: "POST" });
    await loadWorkspace(selectedCycleId);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#090d14] flex items-center justify-center">
        <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <AuthGate
        onSignIn={handleGoogleSignIn}
        loading={authLoading}
        error={authError}
        isDark={resolvedDark}
        onToggleTheme={handleToggleTheme}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090d14] text-slate-900 dark:text-slate-100 flex">

      <PullToRefreshSpinner
        pullDistance={pullDistance}
        refreshing={refreshing}
      />

      <aside className="hidden md:flex md:w-60 lg:w-64 shrink-0 flex-col justify-between border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0d121c] p-4 sticky top-0 h-screen no-print">
        <div className="space-y-6">
          <div className="px-2 pt-1">
            <div className="flex items-center gap-1.5 shrink-0">
              <img
                src="/android-chrome-512x512.png"
                alt="FinPulse logo"
                className="w-8 h-8 rounded object-contain shrink-0"
              />
              <span className="font-display text-base font-bold tracking-tight whitespace-nowrap">
                FinPulse
              </span>
            </div>
          </div>

          <nav className="space-y-1">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? "bg-slate-900 text-white dark:bg-slate-800 dark:text-white"
                      : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-slate-100"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5 px-2">
            {firebaseUser.photoURL ? (
              <img
                src={firebaseUser.photoURL}
                alt={firebaseUser.displayName || "User avatar"}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-500 flex items-center justify-center text-xs font-bold shrink-0">
                {(firebaseUser.displayName ||
                  firebaseUser.email ||
                  "U")[0].toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">
                {firebaseUser.displayName || "FinPulse User"}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {firebaseUser.email}
              </div>
            </div>
          </div>

          {/* <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label="Toggle color theme"
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {resolvedDark ? (
                <Sun className="w-3.5 h-3.5" />
              ) : (
                <Moon className="w-3.5 h-3.5" />
              )}
              <span>{resolvedDark ? "Light" : "Dark"}</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-500 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div> */}
          <span className="block text-[9px] text-slate-500 dark:text-slate-400 text-center border-t border-slate-200 dark:border-slate-800 pt-2">
            Developed by &nbsp;
            <a
              href="https://www.linkedin.com/in/buddika-kasun/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-emerald-600 hover:text-emerald-600 dark:hover:text-emerald-400 underline-offset-2 hover:underline transition-colors font-bold"
            >
              Buddika Kasun
            </a>
          </span>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col pb-20 md:pb-8">
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800/80 bg-white/90 dark:bg-[#090d14]/90 backdrop-blur-md flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center gap-1.5 shrink-0 md:hidden">
              <img
                src="/android-chrome-512x512.png"
                alt="FinPulse logo"
                className="w-8 h-8 rounded object-contain shrink-0"
              />
              <span className="font-display text-base font-bold tracking-tight whitespace-nowrap">
                FinPulse
              </span>
            </div>
            <span className="hidden md:inline text-sm font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
              {visibleNavItems.find((i) => i.id === activeTab)?.label ||
                "Overview"}
            </span>
          </div>

          <div className="flex items-center gap-0 md:gap-2 shrink-0">
            {/* ← CHANGED: redirect to cycle creation if no cycles exist */}
            {workspace && workspace.cycles.length > 0 && (
              <button
                type="button"
                onClick={() => setQuickEntryOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:opacity-95 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Quick Entry</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
            >
              {resolvedDark ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
            <div className="flex md:hidden items-center px-2">
              {firebaseUser.photoURL ? (
                <img
                  src={firebaseUser.photoURL}
                  alt={firebaseUser.displayName || "User avatar"}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-500 flex items-center justify-center text-xs font-bold shrink-0">
                  {(firebaseUser.displayName ||
                    firebaseUser.email ||
                    "U")[0].toUpperCase()}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-red-500 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-5 space-y-4">
          {workspace?.activeTestAccount && (
            <div className="px-4 py-2.5 rounded-xl border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 text-xs flex flex-wrap items-center justify-between gap-2 no-print">
              <div className="text-amber-900 dark:text-amber-200">
                Testing as QA Account:{" "}
                <strong className="font-semibold">
                  {workspace.activeTestAccount.name}
                </strong>{" "}
                <span className="font-mono opacity-80">
                  ({workspace.activeTestAccount.email})
                </span>{" "}
                · Personal data untouched
              </div>
              <button
                type="button"
                onClick={handleExitTestAccount}
                className="px-2.5 py-1 rounded-md bg-amber-600 text-white font-semibold hover:opacity-95 cursor-pointer whitespace-nowrap"
              >
                Exit Test Account
              </button>
            </div>
          )}

          {bannerError && (
            <div className="p-3.5 rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 flex items-center justify-between">
              <span>{bannerError}</span>
              <button
                type="button"
                onClick={() => loadWorkspace(selectedCycleId)}
                className="underline font-semibold cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {loadingWorkspace && !workspace ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-28 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] animate-pulse"
                />
              ))}
            </div>
          ) : workspace ? (
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
              >
                {activeTab === "overview" && (
                  <OverviewView
                    analytics={workspace.analytics}
                    overall={workspace.overall}
                    cycles={workspace.cycles}
                    entries={workspace.entries}
                    types={workspace.types}
                    matrix={workspace.matrix}
                    plans={workspace.plans}
                    preferences={workspace.preferences}
                    widgets={workspace.widgets}
                    isDark={resolvedDark}
                    onUpdateWidgets={handleUpdateWidgets}
                    onAddWidget={handleAddWidget}
                    onDeleteWidget={handleDeleteWidget}
                    onResetWidgets={handleResetWidgets}
                    onOpenQuickEntry={() => setQuickEntryOpen(true)}
                    onCreateFirstCycle={handleCreateFirstCycle} // ← FIXED
                  />
                )}

                {activeTab === "ledger" && (
                  <LedgerView
                    cycles={workspace.cycles}
                    selectedCycleId={selectedCycleId}
                    onSelectCycle={(id) => setSelectedCycleId(id)}
                    analytics={workspace.analytics}
                    entries={workspace.entries}
                    types={workspace.types}
                    preferences={workspace.preferences}
                    isDark={resolvedDark}
                    onTogglePaceMode={(inc) =>
                      handleUpdatePreferences({ includeSavingsInPace: inc })
                    }
                    onCreateCycle={handleCreateCycle}
                    onUpdateCycle={handleUpdateCycle}
                    onCloseCycle={handleCloseCycle}
                    onSaveEntry={handleSaveEntry}
                    onDeleteEntry={handleDeleteEntry}
                    onOpenImporter={() => setImporterOpen(true)}
                    openCycleModalOnMount={requestCycleModal} // ← NEW
                    onCycleModalOpened={() => setRequestCycleModal(false)} // ← NEW
                  />
                )}

                {activeTab === "matrix" &&
                  (matrixDetailItemId !== null ? (
                    (() => {
                      const item = workspace.matrix.items.find(
                        (i) => i.id === matrixDetailItemId,
                      );
                      if (!item) {
                        // Item was deleted — fall back to the matrix list
                        return (
                          <MatrixView
                            matrix={workspace.matrix}
                            types={workspace.types}
                            preferences={workspace.preferences}
                            onToggleCheckoff={handleToggleCheckoff}
                            onAddMonth={handleAddMonth}
                            onRemoveMonth={handleRemoveMonth}
                            onCreateItem={handleCreateMatrixItem}
                            onUpdateItem={handleUpdateMatrixItem}
                            onDeleteItem={handleDeleteMatrixItem}
                            onOpenImporter={() => setImporterOpen(true)}
                            onOpenItemDetail={(id) => setMatrixDetailItemId(id)}
                          />
                        );
                      }
                      return (
                        <MatrixItemDetailView
                          item={item}
                          allMonths={workspace.matrix.activeMonths}
                          types={workspace.types}
                          preferences={workspace.preferences}
                          onBack={() => setMatrixDetailItemId(null)}
                          onToggleCheckoff={handleToggleCheckoff}
                        />
                      );
                    })()
                  ) : (
                    <MatrixView
                      matrix={workspace.matrix}
                      types={workspace.types}
                      preferences={workspace.preferences}
                      onToggleCheckoff={handleToggleCheckoff}
                      onAddMonth={handleAddMonth}
                      onRemoveMonth={handleRemoveMonth}
                      onCreateItem={handleCreateMatrixItem}
                      onUpdateItem={handleUpdateMatrixItem}
                      onDeleteItem={handleDeleteMatrixItem}
                      onOpenImporter={() => setImporterOpen(true)}
                      onOpenItemDetail={(id) => setMatrixDetailItemId(id)}
                    />
                  ))}

                {activeTab === "analytics" && (
                  <AnalyticsPlansView
                    analytics={workspace.analytics}
                    plans={workspace.plans}
                    preferences={workspace.preferences}
                    isDark={resolvedDark}
                    onCreatePlan={handleCreatePlan}
                    onUpdatePlan={handleUpdatePlan}
                    onDeletePlan={handleDeletePlan}
                  />
                )}

                {activeTab === "customize" && (
                  <CustomizeView
                    user={workspace.user}
                    preferences={workspace.preferences}
                    types={workspace.types}
                    onUpdatePreferences={handleUpdatePreferences}
                    onCreateType={handleCreateType}
                    onUpdateType={handleUpdateType}
                    onDeleteType={handleDeleteType}
                    onResetWidgets={handleResetWidgets}
                    onClaimInitialRoles={handleClaimInitialRoles}
                  />
                )}

                {activeTab === "admin" && workspace.user.isAdmin && (
                  <AdminView preferences={workspace.preferences} />
                )}

                {activeTab === "dev" && workspace.user.isDev && (
                  <DevView
                    workspace={workspace}
                    onReloadWorkspace={() => loadWorkspace(selectedCycleId)}
                    onSwitchToTestAccount={handleSwitchToTestAccount}
                    onExitTestAccount={handleExitTestAccount}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          ) : null}
        </main>
      </div>

      <nav
        className={`md:hidden fixed bottom-0 inset-x-0 z-40 h-14 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0d121c]/95 backdrop-blur-md grid no-print ${
          visibleNavItems.length >= 7
            ? "grid-cols-7"
            : visibleNavItems.length === 6
              ? "grid-cols-6"
              : "grid-cols-5"
        }`}
      >
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer min-w-0 ${
                active
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full px-0.5 whitespace-nowrap">
                {item.mobileLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {quickEntryOpen && workspace && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-base font-semibold">
              Quick Ledger Entry
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                // ← NEW: guard when no cycles exist
                if (!workspace.cycles.length) {
                  setBannerError(
                    "Create a pay cycle first before logging an entry.",
                  );
                  setQuickEntryOpen(false);
                  return;
                }
                const cycleId = selectedCycleId || workspace.cycles[0]?.id;
                const val = Number(qeValue);
                if (
                  !cycleId ||
                  !qeName.trim() ||
                  !Number.isFinite(val) ||
                  val <= 0 ||
                  !qeTypeId
                )
                  return;
                await handleSaveEntry(cycleId, {
                  typeId: qeTypeId,
                  date: qeDate,
                  name: qeName.trim(),
                  value: val,
                  note: qeNote.trim(),
                });
                setQeName("");
                setQeValue("");
                setQeNote("");
                setQuickEntryOpen(false);
              }}
              className="space-y-3.5"
            >
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-500">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={qeDate}
                    onChange={(e) => setQeDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-500">
                    Amount ({workspace.preferences.currencySymbol})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={qeValue}
                    onChange={(e) => setQeValue(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-500">
                  Description
                </label>
                <input
                  type="text"
                  required
                  value={qeName}
                  onChange={(e) => setQeName(e.target.value)}
                  placeholder="e.g., Groceries, Fuel, Class Income"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-500">
                  Type & Nature
                </label>
                <select
                  value={qeTypeId}
                  onChange={(e) => setQeTypeId(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                >
                  {workspace.types.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.kind})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-500">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  value={qeNote}
                  onChange={(e) => setQeNote(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setQuickEntryOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer"
                >
                  Save Entry
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}

      {importerOpen && workspace && (
        <SheetImporterModal
          cycles={workspace.cycles}
          defaultCycleId={selectedCycleId}
          onClose={() => setImporterOpen(false)}
          onImportEntries={async (cycleId, rows) => {
            await apiRequest("/api/import/sheet", {
              method: "POST",
              body: JSON.stringify({ target: "entries", cycleId, rows }),
            });
            await loadWorkspace(cycleId);
          }}
          onImportMatrix={async (months, matrixRows) => {
            await apiRequest("/api/import/sheet", {
              method: "POST",
              body: JSON.stringify({ target: "matrix", months, matrixRows }),
            });
            await loadWorkspace(selectedCycleId);
          }}
        />
      )}
    </div>
  );
}
