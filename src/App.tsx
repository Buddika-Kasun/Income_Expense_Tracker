import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from "firebase/auth";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import {
  FINPULSE_EASE,
  LOGO_PULSE_ANIMATE,
  LOGO_PULSE_TRANSITION,
  SPRING_PILL,
} from "./lib/motion";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarCheck2,
  CheckCircle2,
  Coins,
  Download,
  HelpCircle,
  LayoutDashboard,
  Lock,
  LogOut,
  Moon,
  Plus,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Snowflake,
  Sun,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AdminView } from "./components/AdminView";
import { AnalyticsPlansView } from "./components/AnalyticsPlansView";
import { AuthGate } from "./components/AuthGate";
import { CustomizeView } from "./components/CustomizeView";
import { DevView } from "./components/DevView";
import { GuidedTourModal, TourTargetTab } from "./components/GuidedTourModal";
import { LedgerView } from "./components/LedgerView";
import { ManualView } from "./components/ManualView";
import { TermsConditionsView } from "./components/TermsConditionsView";
import { CoachStepId, OnboardingCoach } from "./components/OnboardingCoach";
import { OverviewView } from "./components/OverviewView";
import { SheetImporterModal } from "./components/SheetImporterModal";
import {
  CreateTodoPayload,
  CreateTodoResult,
  PayTodoPayload,
  UpdateTodoPayload,
} from "./components/TodoSection";
import { TodoDetailTarget } from "./components/TodoItemDetailView";
import { TodoWorkspaceView } from "./components/TodoWorkspaceView";
import { WelcomeSplashScreen } from "./components/WelcomeSplashScreen";
import {
  apiRequest,
  setAuthTokenProvider,
  setDevTestAccountId,
} from "./lib/api";
import { auth, googleAuthProvider } from "./lib/firebase";
import { formatCurrency, getTodayIsoInTimezone } from "./lib/formatters";
import {
  EntryFormMode,
  findDebtIncomeType,
  getTypesForMode,
} from "./shared/debt";
import {
  BudgetBucket,
  ChartVariant,
  CustomTypeItem,
  CycleStatus,
  DashboardWidgetItem,
  FinancialPlanItem,
  ImportBatchItem,
  SafeCardConfig,
  ThemeMode,
  TypeNature,
  UpdateTodoSchedulePayload,
  UserPreferences,
  WidgetPage,
  WorkspaceBootstrap,
  isImportUndoAvailable,
} from "./shared/types";
import { usePullToRefresh } from "./lib/usePullToRefresh";
import { PullToRefreshSpinner } from "./components/PullToRefreshSpinner";
import { ConfirmProvider, useConfirm } from "./components/ConfirmDialog";
import { usePWAInstall } from "./lib/usePWAInstall";
import {
  PWAAppModal,
  PWAHeaderButton,
  PWAModalMode,
} from "./components/PWAInstallControl";
import { OfflineIndicator } from "./components/OfflineIndicator";

function ConfirmUndoImportButton({
  batch,
  disabled,
  isUndoing,
  onConfirmUndo,
}: {
  batch: ImportBatchItem;
  disabled: boolean;
  isUndoing: boolean;
  onConfirmUndo: (batchId: number) => Promise<void>;
}) {
  const confirm = useConfirm();
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={async () => {
        const ok = await confirm({
          title: "Undo Spreadsheet Import?",
          description: `Revert "${batch.fileName}" (${batch.summary})? All entries or items created by this import will be removed.`,
          confirmText: "Undo Import",
          tone: "warning",
        });
        if (ok) await onConfirmUndo(batch.id);
      }}
      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-200 font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
    >
      <RotateCcw className={`w-3 h-3 ${isUndoing ? "animate-spin" : ""}`} />
      <span>{isUndoing ? "Undoing..." : "Undo Import"}</span>
    </button>
  );
}

type ActiveTab =
  | "overview"
  | "ledger"
  | "matrix"
  | "analytics"
  | "customize"
  | "manual"
  | "terms"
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
    label: "To-Do",
    mobileLabel: "To-Do",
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
  {
    id: "manual",
    label: "Help & Manual",
    mobileLabel: "Manual",
    icon: HelpCircle,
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
  const [qeMode, setQeMode] = useState<EntryFormMode>("EXPENSE");
  const [qeDate, setQeDate] = useState(() =>
    getTodayIsoInTimezone(workspace?.preferences.timezone),
  );
  const [qeName, setQeName] = useState("");
  const [qeValue, setQeValue] = useState("");
  const [qeTypeId, setQeTypeId] = useState<number>(0);
  const [qeNote, setQeNote] = useState("");
  const [qeScheduleRepayment, setQeScheduleRepayment] = useState(true);
  const [qeRepayDate, setQeRepayDate] = useState(() =>
    getTodayIsoInTimezone(workspace?.preferences.timezone),
  );
  const [qeRepayFrozen, setQeRepayFrozen] = useState(true);
  const [qeSubmitting, setQeSubmitting] = useState(false);
  const [qeError, setQeError] = useState<string | null>(null);

  const loadSeqRef = useRef(0);
  const skipNextCycleEffectRef = useRef(false);
  const qeInFlightRef = useRef(false);
  const undoInFlightRef = useRef(false);

  const [importerOpen, setImporterOpen] = useState(false);
  const [importBanner, setImportBanner] = useState<{
    batch: ImportBatchItem | null;
    message: string;
    isUndoNotice?: boolean;
  } | null>(null);
  const [undoingBatchId, setUndoingBatchId] = useState<number | null>(null);
  const [dismissedIncomeWarnKey, setDismissedIncomeWarnKey] = useState<
    string | null
  >(null);

  // ← NEW: flag that asks LedgerView to auto-open its cycle modal
  const [requestCycleModal, setRequestCycleModal] = useState(false);
  const [matrixDetailItemId, setMatrixDetailItemId] = useState<number | null>(
    null,
  );
  const [todoDetailTarget, setTodoDetailTarget] =
    useState<TodoDetailTarget | null>(null);

  // Guided Tour state (auto-launches once for first-time users, replayable anytime from Help & Manual)
  const [tourOpen, setTourOpen] = useState(false);
  const [tourAutoTriggered, setTourAutoTriggered] = useState(false);
  const [tourIsFirstTime, setTourIsFirstTime] = useState(false);

  // Interactive New-User Setup Coach state
  const [setupCoachOpen, setSetupCoachOpen] = useState(false);
  const [coachStepId, setCoachStepId] = useState<CoachStepId>("click-nav-ledger");
  const [setupCoachMandatory, setSetupCoachMandatory] = useState(false);

  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  const pwa = usePWAInstall();
  const [pwaModal, setPwaModal] = useState<{
    open: boolean;
    mode: PWAModalMode;
  }>({ open: false, mode: "install" });

  useEffect(() => {
    if (!profileMenuOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(e.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setProfileMenuOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [profileMenuOpen]);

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
    const seq = ++loadSeqRef.current;
    setLoadingWorkspace(true);
    setBannerError(null);
    try {
      const qs = cycleId ? `?cycleId=${cycleId}` : "";
      const data = await apiRequest<WorkspaceBootstrap>(`/api/auth/me${qs}`);
      if (seq !== loadSeqRef.current) return;
      setWorkspace(data);
      if (data.analytics?.cycle.id && !cycleId) {
        skipNextCycleEffectRef.current = true;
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
      if (seq !== loadSeqRef.current) return;
      setBannerError(
        err instanceof Error ? err.message : "Unable to load workspace",
      );
    } finally {
      if (seq === loadSeqRef.current) {
        setLoadingWorkspace(false);
      }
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
    if (activeTab !== "matrix") {
      setMatrixDetailItemId(null);
      setTodoDetailTarget(null);
    }
  }, [activeTab]);

  useEffect(() => {
    if (firebaseUser) {
      if (skipNextCycleEffectRef.current) {
        skipNextCycleEffectRef.current = false;
        return;
      }
      loadWorkspace(selectedCycleId);
    }
  }, [firebaseUser, selectedCycleId, loadWorkspace]);

  // Trigger optional onboarding tour automatically on first login,
  // or resume interactive setup coach if tour finished with 0 cycles
  useEffect(() => {
    if (!workspace || workspace.activeTestAccount || tourAutoTriggered) return;
    setTourAutoTriggered(true);
    if (workspace.preferences.hasCompletedTour === false) {
      setTourIsFirstTime(true);
      setTourOpen(true);
    } else if (workspace.cycles.length === 0) {
      setSetupCoachMandatory(true);
      setSetupCoachOpen(true);
    }
  }, [workspace, tourAutoTriggered]);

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
    setProfileMenuOpen(false);
    setDevTestAccountId(null);
    setTourOpen(false);
    setSetupCoachOpen(false);
    setTourAutoTriggered(false);
    await signOut(auth);
    setSelectedCycleId(null);
  };

  const handleSwitchToTestAccount = async (
    testUserId: number,
    navigateToOverview = false,
  ) => {
    setMatrixDetailItemId(null);
    setTodoDetailTarget(null);
    setDevTestAccountId(testUserId);
    if (selectedCycleId !== null) {
      skipNextCycleEffectRef.current = true;
      setSelectedCycleId(null);
    }
    await loadWorkspace(null);
    if (navigateToOverview) {
      setActiveTab("overview");
    }
  };

  const handleExitTestAccount = async () => {
    setMatrixDetailItemId(null);
    setTodoDetailTarget(null);
    setDevTestAccountId(null);
    if (selectedCycleId !== null) {
      skipNextCycleEffectRef.current = true;
      setSelectedCycleId(null);
    }
    await loadWorkspace(null);
  };

  const handleUpdatePreferences = async (patch: Partial<UserPreferences>) => {
    if (!workspace) return;
    const prevPreferences = workspace.preferences;
    const needsAnalyticsReload =
      patch.includeSavingsInPace !== undefined ||
      patch.timezone !== undefined ||
      patch.country !== undefined;
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            preferences: { ...prev.preferences, ...patch },
          }
        : prev,
    );
    try {
      const updatedPrefs = await apiRequest<UserPreferences>("/api/preferences", {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      setWorkspace((prev) =>
        prev ? { ...prev, preferences: updatedPrefs } : prev,
      );
      if (needsAnalyticsReload) {
        await loadWorkspace(selectedCycleId);
      }
    } catch (err) {
      setWorkspace((prev) =>
        prev ? { ...prev, preferences: prevPreferences } : prev,
      );
      throw err;
    }
  };

  const handleToggleTheme = () => {
    const nextTheme: ThemeMode = resolvedDark ? "light" : "dark";
    setLocalTheme(nextTheme);
    if (workspace) {
      setWorkspace((prev) =>
        prev
          ? {
              ...prev,
              preferences: { ...prev.preferences, theme: nextTheme },
            }
          : prev,
      );
      apiRequest<UserPreferences>("/api/preferences", {
        method: "PATCH",
        body: JSON.stringify({ theme: nextTheme }),
      }).catch(() => {
        // Keep responsive local toggle even if transient error occurs
      });
    }
  };

  const handleUpdateWidgets = async (nextWidgets: DashboardWidgetItem[]) => {
    if (!workspace) return;
    const prevWidgets = workspace.widgets;
    setWorkspace((prev) => (prev ? { ...prev, widgets: nextWidgets } : prev));
    try {
      const saved = await apiRequest<DashboardWidgetItem[]>("/api/widgets/layout", {
        method: "PUT",
        body: JSON.stringify({ widgets: nextWidgets }),
      });
      if (Array.isArray(saved)) {
        setWorkspace((prev) => (prev ? { ...prev, widgets: saved } : prev));
      }
    } catch (err) {
      setWorkspace((prev) => (prev ? { ...prev, widgets: prevWidgets } : prev));
      throw err;
    }
  };

  const handleAddWidget = async (payload: {
    kind: "KPI" | "CHART";
    title: string;
    chartType: ChartVariant;
    colSpan: number;
    page?: WidgetPage;
    config: SafeCardConfig;
  }) => {
    const created = await apiRequest<DashboardWidgetItem>("/api/widgets", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setWorkspace((prev) =>
      prev ? { ...prev, widgets: [...prev.widgets, created] } : prev,
    );
  };

  const handlePatchWidget = async (
    id: number,
    patch: {
      title?: string;
      chartType?: ChartVariant;
      colSpan?: number;
      isVisible?: boolean;
      config?: SafeCardConfig;
    },
  ) => {
    const updated = await apiRequest<DashboardWidgetItem>(`/api/widgets/${id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            widgets: prev.widgets.map((w) => (w.id === id ? updated : w)),
          }
        : prev,
    );
  };

  const handleDeleteWidget = async (id: number) => {
    await apiRequest(`/api/widgets/${id}`, { method: "DELETE" });
    setWorkspace((prev) =>
      prev
        ? { ...prev, widgets: prev.widgets.filter((w) => w.id !== id) }
        : prev,
    );
  };

  const handleResetWidgets = async () => {
    const inserted = await apiRequest<DashboardWidgetItem[]>("/api/widgets/reset", {
      method: "POST",
      body: JSON.stringify({ page: "overview" }),
    });
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            widgets: [
              ...inserted,
              ...prev.widgets.filter((w) => w.page !== "overview"),
            ],
          }
        : prev,
    );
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
    if (selectedCycleId !== created.id) {
      skipNextCycleEffectRef.current = true;
      setSelectedCycleId(created.id);
    }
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
    if (selectedCycleId !== cycleId) {
      skipNextCycleEffectRef.current = true;
      setSelectedCycleId(cycleId);
    }
    await loadWorkspace(cycleId);
  };

  const handleDeleteCycle = async (cycleId: number) => {
    await apiRequest(`/api/cycles/${cycleId}`, { method: "DELETE" });
    const remainingCycles = (workspace?.cycles || []).filter(
      (c) => c.id !== cycleId,
    );
    const fallbackCycle =
      remainingCycles.find((c) => c.status === "RUNNING") ||
      remainingCycles[0] ||
      null;
    const nextId = fallbackCycle ? fallbackCycle.id : null;
    if (selectedCycleId !== nextId) {
      skipNextCycleEffectRef.current = true;
      setSelectedCycleId(nextId);
    }
    await loadWorkspace(nextId);
  };

  const handleCloseCycle = async (
    cycleId: number,
    payload: {
      endDate: string;
      createNextCycle: boolean;
      nextTitle: string;
      rolloverBalance: number;
      closingAction?: 'CARRY_FORWARD' | 'SAVING' | 'NONE';
      savingAmount?: number;
      savingTypeId?: number;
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
    if (selectedCycleId !== nextId) {
      skipNextCycleEffectRef.current = true;
      setSelectedCycleId(nextId);
    }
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
      mode?: EntryFormMode;
      isDebt?: boolean;
      scheduleRepayment?: boolean;
      repayDate?: string;
      repayFrozen?: boolean;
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

  const handleBulkDeleteEntries = async (entryIds: number[]) => {
    if (entryIds.length === 0) return;
    await apiRequest("/api/entries/bulk-delete", {
      method: "POST",
      body: JSON.stringify({ ids: entryIds }),
    });
    await loadWorkspace(selectedCycleId);
  };

  const handleReorderEntries = async (cycleId: number, entryIds: number[]) => {
    if (entryIds.length === 0) return;
    await apiRequest(`/api/cycles/${cycleId}/entries/reorder`, {
      method: "PATCH",
      body: JSON.stringify({ entryIds }),
    });
    await loadWorkspace(selectedCycleId);
  };

  const handleToggleCheckoff = async (
    itemId: number,
    monthKey: string,
    isPaid: boolean,
    actualAmount: number | null,
    isSkipped?: boolean,
  ) => {
    await apiRequest(
      `/api/matrix/${itemId}/checkoff/${encodeURIComponent(monthKey)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ isPaid, actualAmount, isSkipped }),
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

  const handleBulkDeleteMatrixItems = async (itemIds: number[]) => {
    if (itemIds.length === 0) return;
    await apiRequest("/api/matrix/bulk-delete", {
      method: "POST",
      body: JSON.stringify({ ids: itemIds }),
    });
    await loadWorkspace(selectedCycleId);
  };

  const handleReorderMatrix = async (itemIds: number[]) => {
    if (itemIds.length === 0) return;
    await apiRequest("/api/matrix/reorder", {
      method: "PATCH",
      body: JSON.stringify({ itemIds }),
    });
    await loadWorkspace(selectedCycleId);
  };

  const handleCreateTodo = async (
    payload: CreateTodoPayload,
  ): Promise<CreateTodoResult> => {
    const res = await apiRequest<CreateTodoResult>("/api/todos", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await loadWorkspace(selectedCycleId);
    return res;
  };

  const handleUpdateTodo = async (
    todoId: number,
    payload: UpdateTodoPayload,
  ) => {
    await apiRequest(`/api/todos/${todoId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    await loadWorkspace(selectedCycleId);
  };

  const handlePayTodo = async (todoId: number, payload: PayTodoPayload) => {
    await apiRequest(`/api/todos/${todoId}/pay`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    await loadWorkspace(selectedCycleId);
  };

  const handleDeleteTodo = async (todoId: number) => {
    await apiRequest(`/api/todos/${todoId}`, { method: "DELETE" });
    await loadWorkspace(selectedCycleId);
  };

  const handleReorderTodos = async (todoIds: number[]) => {
    if (todoIds.length === 0) return;
    await apiRequest("/api/todos/reorder", {
      method: "PATCH",
      body: JSON.stringify({ todoIds }),
    });
    await loadWorkspace(selectedCycleId);
  };

  const handleUpdateTodoSchedule = async (
    scheduleId: number,
    payload: UpdateTodoSchedulePayload,
  ) => {
    await apiRequest(`/api/todo-schedules/${scheduleId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    await loadWorkspace(selectedCycleId);
  };

  const handleStopTodoSchedule = async (
    scheduleId: number,
    deleteUnpaid: boolean,
  ) => {
    await apiRequest(
      `/api/todo-schedules/${scheduleId}?deleteUnpaid=${deleteUnpaid ? "true" : "false"}`,
      { method: "DELETE" },
    );
    await loadWorkspace(selectedCycleId);
  };

  const resolvedTodayIso = useMemo(() => {
    if (workspace?.analytics?.dailyBudgetPace?.todayIso) {
      return workspace.analytics.dailyBudgetPace.todayIso;
    }
    return getTodayIsoInTimezone(workspace?.preferences.timezone);
  }, [
    workspace?.analytics?.dailyBudgetPace?.todayIso,
    workspace?.preferences.timezone,
  ]);

  const handleCreateType = async (payload: {
    kind: TypeNature;
    name: string;
    color: string;
    icon: string;
    budgetBucket?: BudgetBucket | null;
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

  const applyPlanStateUpdate = (nextPlans: FinancialPlanItem[]) => {
    const sorted = [...nextPlans].sort(
      (a, b) => a.targetDate.localeCompare(b.targetDate) || a.id - b.id,
    );
    const plansTotalTarget = sorted.reduce((acc, p) => acc + p.targetAmount, 0);
    const plansTotalSaved = sorted.reduce((acc, p) => acc + p.currentAmount, 0);
    const plansCompletionPct =
      plansTotalTarget > 0
        ? Math.min(100, Math.round((plansTotalSaved / plansTotalTarget) * 100))
        : 0;
    setWorkspace((prev) =>
      prev
        ? {
            ...prev,
            plans: sorted,
            overall: {
              ...prev.overall,
              plansTotalTarget,
              plansTotalSaved,
              plansCompletionPct,
            },
          }
        : prev,
    );
  };

  const handleCreatePlan = async (payload: {
    title: string;
    targetAmount: number;
    currentAmount: number;
    targetDate: string;
    color: string;
    note: string;
  }) => {
    const created = await apiRequest<FinancialPlanItem>("/api/plans", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    applyPlanStateUpdate([...(workspace?.plans || []), created]);
  };

  const handleUpdatePlan = async (
    id: number,
    payload: Partial<FinancialPlanItem>,
  ) => {
    const updated = await apiRequest<FinancialPlanItem>(`/api/plans/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    applyPlanStateUpdate(
      (workspace?.plans || []).map((p) => (p.id === id ? updated : p)),
    );
  };

  const handleDeletePlan = async (id: number) => {
    await apiRequest(`/api/plans/${id}`, { method: "DELETE" });
    applyPlanStateUpdate(
      (workspace?.plans || []).filter((p) => p.id !== id),
    );
  };

  const handleClaimInitialRoles = async () => {
    await apiRequest("/api/roles/claim-initial", { method: "POST" });
    await loadWorkspace(selectedCycleId);
  };

  const handleUndoImportBatch = async (batchId: number) => {
    if (undoInFlightRef.current || undoingBatchId !== null) return;
    undoInFlightRef.current = true;
    setUndoingBatchId(batchId);
    setBannerError(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        removedCount: number;
        target: string;
        batch: ImportBatchItem;
      }>(`/api/import/batches/${batchId}/undo`, { method: "POST" });
      setImportBanner({
        batch: null,
        isUndoNotice: true,
        message: `Undid import "${res.batch.fileName}" — removed ${res.removedCount} imported ${
          res.target === "matrix" ? "matrix item" : "ledger entr"
        }${res.target === "matrix" ? (res.removedCount === 1 ? "" : "s") : res.removedCount === 1 ? "y" : "ies"}.`,
      });
      await loadWorkspace(selectedCycleId);
    } catch (err) {
      setBannerError(
        err instanceof Error ? err.message : "Failed to undo import batch",
      );
    } finally {
      undoInFlightRef.current = false;
      setUndoingBatchId(null);
    }
  };

  const latestLedgerImportBatch = useMemo(
    () =>
      (workspace?.importBatches || []).find(
        (b) =>
          !b.isUndone &&
          b.target === "entries" &&
          isImportUndoAvailable(b.createdAt),
      ) || null,
    [workspace?.importBatches],
  );

  const latestMatrixImportBatch = useMemo(
    () =>
      (workspace?.importBatches || []).find(
        (b) =>
          !b.isUndone &&
          b.target === "matrix" &&
          isImportUndoAvailable(b.createdAt),
      ) || null,
    [workspace?.importBatches],
  );

  const handleTourNavigate = useCallback((tab: TourTargetTab) => {
    setActiveTab(tab);
  }, []);

  const handleCloseTour = useCallback(
    async (markCompleted: boolean) => {
      setTourOpen(false);
      if (
        markCompleted &&
        workspace &&
        !workspace.activeTestAccount &&
        !workspace.preferences.hasCompletedTour
      ) {
        try {
          setWorkspace((prev) =>
            prev
              ? {
                  ...prev,
                  preferences: { ...prev.preferences, hasCompletedTour: true },
                }
              : prev,
          );
          await apiRequest("/api/preferences", {
            method: "PATCH",
            body: JSON.stringify({ hasCompletedTour: true }),
          });
        } catch {
          // Non-blocking: tour still dismisses cleanly
        }
      }
      // Force first-cycle & first-entry interactive coach if account has no cycles yet
      if (workspace && !workspace.activeTestAccount && workspace.cycles.length === 0) {
        setSetupCoachMandatory(true);
        setSetupCoachOpen(true);
      }
    },
    [workspace],
  );

  const handleStartManualTour = useCallback(() => {
    setTourIsFirstTime(false);
    setTourOpen(true);
  }, []);

  const handleStartSetupCoach = useCallback(() => {
    setTourOpen(false);
    setSetupCoachMandatory(false);
    setSetupCoachOpen(true);
  }, []);

  if (!authReady) {
    return (
      <MotionConfig reducedMotion="user">
        <WelcomeSplashScreen statusMessage="Welcome! Checking your session..." />
      </MotionConfig>
    );
  }

  if (!firebaseUser) {
    return (
      <MotionConfig reducedMotion="user">
        <AuthGate
          onSignIn={handleGoogleSignIn}
          loading={authLoading}
          error={authError}
          isDark={resolvedDark}
          onToggleTheme={handleToggleTheme}
        />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
    <ConfirmProvider>
    <div className="min-h-screen bg-slate-50 dark:bg-[#090d14] text-slate-900 dark:text-slate-100 flex">

      <PullToRefreshSpinner
        pullDistance={pullDistance}
        refreshing={refreshing}
      />

      <aside className="hidden md:flex md:w-60 lg:w-64 shrink-0 flex-col justify-between border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0d121c] p-4 sticky top-0 h-screen no-print">
        <div className="space-y-6">
          <motion.div
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.3, ease: FINPULSE_EASE }}
            className="px-2 pt-1"
          >
            <div className="flex items-center gap-1.5 shrink-0">
              <motion.img
                src="/android-chrome-512x512.png"
                alt="FinPulse logo"
                animate={LOGO_PULSE_ANIMATE}
                transition={LOGO_PULSE_TRANSITION}
                whileHover={{ scale: 1.12, rotate: -4 }}
                className="w-8 h-8 rounded object-contain shrink-0 will-change-transform"
              />
              <span className="font-display text-base font-bold tracking-tight whitespace-nowrap">
                FinPulse
              </span>
            </div>
          </motion.div>

          <nav data-tour="side-nav" className="space-y-1">
            {visibleNavItems.map((item, idx) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <motion.button
                  key={item.id}
                  type="button"
                  data-coach={
                    item.id === "ledger"
                      ? "nav-ledger"
                      : item.id === "matrix"
                        ? "nav-todo"
                        : undefined
                  }
                  initial={{ opacity: 0, x: -22 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{
                    duration: 0.28,
                    delay: 0.04 * idx,
                    ease: FINPULSE_EASE,
                  }}
                  whileHover={{ x: 3 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => {
                    if (item.id === "matrix") {
                      setMatrixDetailItemId(null);
                      setTodoDetailTarget(null);
                    }
                    setActiveTab(item.id);
                  }}
                  className={`relative w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? "text-white"
                      : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-slate-100"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="desktop-nav-active"
                      transition={SPRING_PILL}
                      className="absolute inset-0 rounded-lg bg-slate-900 dark:bg-slate-800"
                      aria-hidden="true"
                    />
                  )}
                  <Icon className="w-4 h-4 shrink-0 relative z-10" />
                  <span className="relative z-10">{item.label}</span>
                </motion.button>
              );
            })}
          </nav>
        </div>

        <motion.div
          initial={{ opacity: 0, x: -12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.3, delay: 0.22, ease: FINPULSE_EASE }}
          className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800"
        >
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
        </motion.div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col pb-20 md:pb-8">
        <header className="sticky top-0 z-40 h-14 px-3 sm:px-6 border-b border-slate-200 dark:border-slate-800/80 bg-white/90 dark:bg-[#090d14]/90 backdrop-blur-md grid grid-cols-[1fr_auto_1fr] md:flex md:items-center md:gap-2 no-print">
          <div className="flex items-center min-w-0 justify-self-start">
            <motion.div
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.28, ease: FINPULSE_EASE }}
              className="flex items-center gap-0 shrink-0 md:hidden"
            >
              <motion.img
                src="/android-chrome-512x512.png"
                alt="FinPulse logo"
                animate={LOGO_PULSE_ANIMATE}
                transition={LOGO_PULSE_TRANSITION}
                className="w-7 h-7 rounded object-contain shrink-0 will-change-transform"
              />
              <span className="-ml-0.5 font-display text-[15px] font-bold tracking-tight whitespace-nowrap">
                FinPulse
              </span>
            </motion.div>
            <span className="hidden md:inline text-sm font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
              {activeTab === "terms"
                ? "Terms & Conditions"
                : visibleNavItems.find((i) => i.id === activeTab)?.label ||
                  "Overview"}
            </span>
          </div>

          <div className="justify-self-center md:justify-self-auto md:ml-auto flex items-center">
            {workspace && workspace.cycles.length > 0 && (
              <motion.button
                type="button"
                data-tour="quick-entry"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => {
                  setQeDate(resolvedTodayIso);
                  setQuickEntryOpen(true);
                }}
                className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg bg-emerald-500 text-slate-950 text-[11px] sm:text-xs font-semibold hover:opacity-95 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Quick Entry</span>
              </motion.button>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 justify-self-end">
            <PWAHeaderButton
              pwa={pwa}
              onOpenModal={(mode) => setPwaModal({ open: true, mode })}
            />
            <motion.button
              type="button"
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.92 }}
              onClick={handleToggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
            >
              {resolvedDark ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </motion.button>

            <div ref={profileMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                aria-label="Open account menu"
                aria-expanded={profileMenuOpen}
                className={`flex items-center justify-center rounded-full p-0.5 border transition-colors cursor-pointer ${
                  profileMenuOpen
                    ? "border-emerald-500"
                    : "border-slate-200 dark:border-slate-800 hover:border-emerald-500"
                }`}
              >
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
              </button>

              <AnimatePresence>
                {profileMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -4, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -4, scale: 0.97 }}
                    transition={{ duration: 0.15 }}
                    className="absolute right-0 mt-2 w-64 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-xl p-3.5 space-y-3 z-50"
                  >
                    <div className="flex items-center gap-2.5">
                      {firebaseUser.photoURL ? (
                        <img
                          src={firebaseUser.photoURL}
                          alt={firebaseUser.displayName || "User avatar"}
                          referrerPolicy="no-referrer"
                          className="w-10 h-10 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-500 flex items-center justify-center text-sm font-bold shrink-0">
                          {(firebaseUser.displayName ||
                            firebaseUser.email ||
                            "U")[0].toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {firebaseUser.displayName || "FinPulse User"}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {firebaseUser.email}
                        </div>
                        {workspace &&
                          (workspace.user.isAdmin || workspace.user.isDev) && (
                            <div className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 mt-0.5">
                              {[
                                workspace.user.isAdmin ? "Admin" : null,
                                workspace.user.isDev ? "Developer" : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                          )}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                      {!pwa.isInstalled && (
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            setPwaModal({ open: true, mode: "install" });
                          }}
                          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 shrink-0" />
                          <span>Install Desktop / Mobile App</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          setPwaModal({ open: true, mode: "uninstall" });
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Uninstall / Remove App</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSignOut}
                        className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-5 space-y-4">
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

          {(() => {
            const warnAnalytics = workspace?.runningAnalytics;
            const pace = warnAnalytics?.dailyBudgetPace;
            const warnLevel = pace?.incomeWarningLevel;
            if (
              !warnAnalytics ||
              warnAnalytics.cycle.status === "CLOSED" ||
              !pace ||
              pace.isCycleClosed ||
              !warnLevel ||
              warnLevel === "NONE"
            ) {
              return null;
            }
            const warnKey = `${warnAnalytics.cycle.id}:${warnLevel}`;
            if (dismissedIncomeWarnKey === warnKey) return null;
            const isExceeded = warnLevel === "EXCEEDED";
            return (
              <div
                role="alert"
                className={`p-3.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2.5 no-print ${
                  isExceeded
                    ? "border-red-300 dark:border-red-800/70 bg-red-50 dark:bg-red-950/35 text-red-800 dark:text-red-200"
                    : "border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/35 text-amber-900 dark:text-amber-200"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    {isExceeded ? (
                      <>
                        <strong>Income Ceiling Exceeded:</strong>{" "}
                        {warnAnalytics.cycle.title} has used{" "}
                        <strong className="font-mono tabular-nums">
                          {pace.cycleIncomeUsedPct}%
                        </strong>{" "}
                        of total income (
                        <span className="font-mono tabular-nums">
                          {formatCurrency(
                            warnAnalytics.summary.totalOutflow,
                            workspace.preferences,
                          )}
                        </span>{" "}
                        /{" "}
                        <span className="font-mono tabular-nums">
                          {formatCurrency(
                            warnAnalytics.summary.totalIncome,
                            workspace.preferences,
                          )}
                        </span>
                        ).
                      </>
                    ) : (
                      <>
                        <strong>95% Total Income Warning:</strong>{" "}
                        {warnAnalytics.cycle.title} has reached{" "}
                        <strong className="font-mono tabular-nums">
                          {pace.cycleIncomeUsedPct}%
                        </strong>{" "}
                        of total income —{" "}
                        <span className="font-mono tabular-nums font-semibold">
                          {formatCurrency(
                            Math.max(0, warnAnalytics.summary.remainingBalance),
                            workspace.preferences,
                          )}
                        </span>{" "}
                        remaining (98% safe cap:{" "}
                        <span className="font-mono tabular-nums">
                          {formatCurrency(pace.safeBudgetCap, workspace.preferences)}
                        </span>
                        ).
                      </>
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {activeTab !== "ledger" && (
                    <button
                      type="button"
                      onClick={() => setActiveTab("ledger")}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer whitespace-nowrap ${
                        isExceeded
                          ? "bg-red-600 text-white"
                          : "bg-amber-600 text-white"
                      }`}
                    >
                      Review Ledger
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDismissedIncomeWarnKey(warnKey)}
                    aria-label="Dismiss income warning"
                    className="p-1 opacity-75 hover:opacity-100 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })()}

          <AnimatePresence>
            {importBanner && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18, ease: FINPULSE_EASE }}
                className="p-3 rounded-xl border border-emerald-300 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/30 text-xs flex flex-wrap items-center justify-between gap-2 no-print"
              >
                <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{importBanner.message}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {importBanner.batch &&
                    !importBanner.batch.isUndone &&
                    isImportUndoAvailable(importBanner.batch.createdAt) && (
                    <ConfirmUndoImportButton
                      batch={importBanner.batch}
                      disabled={undoingBatchId !== null}
                      isUndoing={undoingBatchId === importBanner.batch.id}
                      onConfirmUndo={handleUndoImportBatch}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setImportBanner(null)}
                    aria-label="Dismiss import notice"
                    className="p-1 text-emerald-700 dark:text-emerald-300 hover:opacity-75 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {loadingWorkspace && !workspace ? (
            <WelcomeSplashScreen
              compact={true}
              userName={firebaseUser.displayName}
              statusMessage="Loading your pay cycles, ledger entries, and analytics..."
            />
          ) : workspace ? (
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: FINPULSE_EASE }}
                className="min-w-0"
              >
                {activeTab === "overview" && (
                  <OverviewView
                    analytics={workspace.analytics}
                    runningAnalytics={workspace.runningAnalytics}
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
                    onPatchWidget={handlePatchWidget}
                    onDeleteWidget={handleDeleteWidget}
                    onResetWidgets={handleResetWidgets}
                    onOpenQuickEntry={() => {
                      const today = resolvedTodayIso;
                      const activeCycleObj =
                        workspace.cycles.find((c) => c.id === selectedCycleId) ||
                        workspace.cycles.find((c) => c.status === "RUNNING") ||
                        workspace.cycles[0];
                      const expTypes = getTypesForMode(workspace.types, "EXPENSE", "ledger");
                      setQeMode("EXPENSE");
                      setQeDate(today);
                      setQeName("");
                      setQeValue("");
                      setQeNote("");
                      setQeTypeId(expTypes[0]?.id || workspace.types[0]?.id || 0);
                      setQeScheduleRepayment(true);
                      setQeRepayDate(
                        activeCycleObj?.expectedEnd && activeCycleObj.expectedEnd >= today
                          ? activeCycleObj.expectedEnd
                          : today,
                      );
                      setQeRepayFrozen(true);
                      setQeError(null);
                      setQuickEntryOpen(true);
                    }}
                    onCreateFirstCycle={handleCreateFirstCycle}
                    onInspectLedger={() => setActiveTab("ledger")}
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
                    onDeleteCycle={handleDeleteCycle}
                    onCloseCycle={handleCloseCycle}
                    onSaveEntry={handleSaveEntry}
                    onDeleteEntry={handleDeleteEntry}
                    onBulkDeleteEntries={handleBulkDeleteEntries}
                    onReorderEntries={handleReorderEntries}
                    onOpenImporter={() => setImporterOpen(true)}
                    openCycleModalOnMount={requestCycleModal}
                    onCycleModalOpened={() => setRequestCycleModal(false)}
                    overall={workspace.overall}
                    matrix={workspace.matrix}
                    plans={workspace.plans}
                    widgets={workspace.widgets}
                    onAddWidget={handleAddWidget}
                    onPatchWidget={handlePatchWidget}
                    onUpdateWidgets={handleUpdateWidgets}
                    onDeleteWidget={handleDeleteWidget}
                    latestImportBatch={latestLedgerImportBatch}
                    onUndoImport={handleUndoImportBatch}
                    undoingImport={undoingBatchId !== null}
                    todos={workspace.todos || []}
                    todayIso={resolvedTodayIso}
                    disableCloseConfirm={
                      setupCoachOpen &&
                      (coachStepId === "inspect-close-options" ||
                        coachStepId === "force-cancel-close")
                    }
                    onCreateTodo={handleCreateTodo}
                    onUpdateTodo={handleUpdateTodo}
                    onPayTodo={handlePayTodo}
                    onDeleteTodo={handleDeleteTodo}
                    onReorderTodos={handleReorderTodos}
                  />
                )}

                {activeTab === "matrix" && (
                  <TodoWorkspaceView
                    todos={workspace.todos || []}
                    todoSchedules={workspace.todoSchedules || []}
                    cycles={workspace.cycles}
                    todayIso={resolvedTodayIso}
                    types={workspace.types}
                    preferences={workspace.preferences}
                    todoDetailTarget={todoDetailTarget}
                    onSelectTodoDetail={setTodoDetailTarget}
                    onCreateTodo={handleCreateTodo}
                    onUpdateTodo={handleUpdateTodo}
                    onPayTodo={handlePayTodo}
                    onDeleteTodo={handleDeleteTodo}
                    onReorderTodos={handleReorderTodos}
                    onUpdateTodoSchedule={handleUpdateTodoSchedule}
                    onStopTodoSchedule={handleStopTodoSchedule}
                    matrix={workspace.matrix}
                    matrixDetailItemId={matrixDetailItemId}
                    onSelectMatrixDetailItem={(id) => setMatrixDetailItemId(id)}
                    onToggleCheckoff={handleToggleCheckoff}
                    onAddMonth={handleAddMonth}
                    onRemoveMonth={handleRemoveMonth}
                    onCreateMatrixItem={handleCreateMatrixItem}
                    onUpdateMatrixItem={handleUpdateMatrixItem}
                    onDeleteMatrixItem={handleDeleteMatrixItem}
                    onBulkDeleteMatrixItems={handleBulkDeleteMatrixItems}
                    onReorderMatrix={handleReorderMatrix}
                    onOpenImporter={() => setImporterOpen(true)}
                    latestImportBatch={latestMatrixImportBatch}
                    onUndoImport={handleUndoImportBatch}
                    undoingImport={undoingBatchId !== null}
                  />
                )}

                {activeTab === "analytics" && (
                  <AnalyticsPlansView
                    analytics={workspace.analytics}
                    overall={workspace.overall}
                    cycles={workspace.cycles}
                    selectedCycleId={selectedCycleId}
                    onSelectCycle={(id) => setSelectedCycleId(id)}
                    entries={workspace.entries}
                    types={workspace.types}
                    matrix={workspace.matrix}
                    plans={workspace.plans}
                    widgets={workspace.widgets}
                    preferences={workspace.preferences}
                    user={workspace.user}
                    todayIso={resolvedTodayIso}
                    isDark={resolvedDark}
                    onAddWidget={handleAddWidget}
                    onPatchWidget={handlePatchWidget}
                    onUpdateWidgets={handleUpdateWidgets}
                    onDeleteWidget={handleDeleteWidget}
                    onUpdateType={handleUpdateType}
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
                    isAppInstalled={pwa.isInstalled}
                    onOpenAppModal={(mode) => setPwaModal({ open: true, mode })}
                  />
                )}

                {activeTab === "manual" && (
                  <ManualView
                    user={workspace.user}
                    preferences={workspace.preferences}
                    onStartTour={handleStartManualTour}
                    onStartSetupCoach={handleStartSetupCoach}
                    onNavigateTab={(tab) => setActiveTab(tab)}
                    onOpenTerms={() => {
                      setActiveTab("terms");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  />
                )}

                {activeTab === "terms" && (
                  <TermsConditionsView
                    backLabel="Back to Help & Manual"
                    onBack={() => {
                      setActiveTab("manual");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    onOpenFeedback={() => {
                      setActiveTab("manual");
                      setTimeout(() => {
                        document
                          .getElementById("user-feedback")
                          ?.scrollIntoView({ behavior: "smooth" });
                      }, 220);
                    }}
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
        data-tour="side-nav"
        className={`md:hidden fixed bottom-0 inset-x-0 z-40 h-14 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0d121c]/95 backdrop-blur-md grid no-print ${
          visibleNavItems.length >= 8
            ? "grid-cols-8"
            : visibleNavItems.length === 7
              ? "grid-cols-7"
              : visibleNavItems.length === 6
                ? "grid-cols-6"
                : "grid-cols-5"
        }`}
      >
        {visibleNavItems.map((item, idx) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <motion.button
              key={item.id}
              type="button"
              data-coach={
                item.id === "ledger"
                  ? "nav-ledger"
                  : item.id === "matrix"
                    ? "nav-todo"
                    : undefined
              }
              initial={{ opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{
                duration: 0.24,
                delay: 0.03 * idx,
                ease: FINPULSE_EASE,
              }}
              whileTap={{ scale: 0.9 }}
              onClick={() => {
                if (item.id === "matrix") {
                  setMatrixDetailItemId(null);
                  setTodoDetailTarget(null);
                }
                setActiveTab(item.id);
              }}
              className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer min-w-0 ${
                active
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="mobile-nav-active"
                  transition={SPRING_PILL}
                  className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-emerald-500"
                  aria-hidden="true"
                />
              )}
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-full px-0.5 whitespace-nowrap">
                {item.mobileLabel}
              </span>
            </motion.button>
          );
        })}
      </nav>

      <AnimatePresence>
      {quickEntryOpen && workspace && (() => {
        const qeDebtType = findDebtIncomeType(workspace.types);
        const qeRelevantTypes = getTypesForMode(workspace.types, qeMode, "ledger");
        const handleSelectQeMode = (nextMode: EntryFormMode) => {
          setQeMode(nextMode);
          setQeError(null);
          const list = getTypesForMode(workspace.types, nextMode, "ledger");
          if (list.length > 0 && !list.some((t) => t.id === qeTypeId)) {
            setQeTypeId(list[0].id);
          }
          if (nextMode === "DEBT" && (!qeRepayDate || qeRepayDate < qeDate)) {
            setQeRepayDate(qeDate);
          }
        };
        return (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.18, ease: FINPULSE_EASE }}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-4 shadow-xl"
          >
            <h3 className="font-display text-base font-semibold">
              Quick Ledger Entry
            </h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (qeSubmitting || qeInFlightRef.current) return;
                if (!workspace.cycles.length) {
                  setBannerError(
                    "Create a pay cycle first before logging an entry.",
                  );
                  setQuickEntryOpen(false);
                  return;
                }
                const cycleId = selectedCycleId || workspace.cycles[0]?.id;
                const val = Number(qeValue);
                const resolvedTypeId =
                  qeMode === "DEBT" ? (qeDebtType?.id || qeTypeId) : qeTypeId;
                if (
                  !cycleId ||
                  !qeName.trim() ||
                  !Number.isFinite(val) ||
                  val <= 0 ||
                  (qeMode !== "DEBT" && !resolvedTypeId)
                ) {
                  setQeError("Please fill all required fields with a positive amount.");
                  return;
                }
                if (qeMode === "DEBT" && qeScheduleRepayment) {
                  if (!qeRepayDate) {
                    setQeError("Select a repay date to schedule repayment.");
                    return;
                  }
                  if (qeRepayDate < qeDate) {
                    setQeError("Repay date cannot be earlier than the borrowed date.");
                    return;
                  }
                }
                qeInFlightRef.current = true;
                setQeSubmitting(true);
                setQeError(null);
                try {
                  await handleSaveEntry(cycleId, {
                    typeId: resolvedTypeId,
                    date: qeDate,
                    name: qeName.trim(),
                    value: val,
                    note: qeNote.trim(),
                    mode: qeMode,
                    isDebt: qeMode === "DEBT",
                    scheduleRepayment: qeMode === "DEBT" ? qeScheduleRepayment : false,
                    repayDate: qeMode === "DEBT" && qeScheduleRepayment ? qeRepayDate : undefined,
                    repayFrozen: qeMode === "DEBT" && qeScheduleRepayment ? qeRepayFrozen : undefined,
                  });
                  setQeName("");
                  setQeValue("");
                  setQeNote("");
                  setQuickEntryOpen(false);
                } catch (err: unknown) {
                  setQeError(
                    err instanceof Error ? err.message : "Failed to save entry",
                  );
                } finally {
                  qeInFlightRef.current = false;
                  setQeSubmitting(false);
                }
              }}
              className="space-y-3.5 min-w-0"
            >
              {/* Top 3 filter buttons: Income, Expense (default), Debt */}
              <div className="space-y-1 min-w-0">
                <label className="block text-xs font-medium text-slate-500">
                  Entry Type
                </label>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  {(
                    [
                      { value: "INCOME", label: "Income" },
                      { value: "EXPENSE", label: "Expense" },
                      { value: "DEBT", label: "Debt" },
                    ] as const
                  ).map((opt) => {
                    const active = qeMode === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleSelectQeMode(opt.value)}
                        className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                          active
                            ? opt.value === "INCOME"
                              ? "bg-emerald-500 text-slate-950 shadow-xs"
                              : opt.value === "DEBT"
                                ? "bg-amber-500 text-slate-950 shadow-xs"
                                : "bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs"
                            : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={qeDate}
                    onChange={(e) => setQeDate(e.target.value)}
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  />
                </div>
                <div className="space-y-1 min-w-0">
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
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1 min-w-0">
                <label className="block text-xs font-medium text-slate-500">
                  Description
                </label>
                <input
                  type="text"
                  required
                  value={qeName}
                  onChange={(e) => setQeName(e.target.value)}
                  placeholder={
                    qeMode === "DEBT"
                      ? "e.g., Friend Loan, Salary Advance, Emergency Borrow"
                      : qeMode === "INCOME"
                        ? "e.g., Salary, Class Income, Bonus"
                        : "e.g., Groceries, Fuel, Utilities"
                  }
                  className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                />
              </div>

              <div className="space-y-1 min-w-0">
                <label className="block text-xs font-medium text-slate-500">
                  Type &amp; Nature
                </label>
                {qeMode === "DEBT" ? (
                  <div className="w-full px-3 py-2 rounded-lg border border-amber-300/70 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/25 text-xs flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-200">
                      <Coins className="w-3.5 h-3.5 shrink-0" />
                      <span>{qeDebtType?.name || "Debt"} (INCOME)</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300">
                      <Lock className="w-3 h-3" />
                      <span>Fixed · Added to cycle income</span>
                    </span>
                  </div>
                ) : (
                  <select
                    value={qeTypeId}
                    onChange={(e) => setQeTypeId(Number(e.target.value))}
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  >
                    {qeRelevantTypes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.kind})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {qeMode === "DEBT" && (
                <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/15 space-y-2.5 min-w-0">
                  <label className="flex items-start gap-2 cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={qeScheduleRepayment}
                      onChange={(e) => setQeScheduleRepayment(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 dark:border-slate-700 accent-amber-500 cursor-pointer shrink-0"
                    />
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        Schedule repayment date in To-Do
                      </span>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Adds an unpaid Debt Repayment reminder to To-Do (works even if the future cycle is not created yet).
                      </p>
                    </div>
                  </label>
                  {qeScheduleRepayment && (
                    <div className="space-y-2 pt-1">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-500">
                          Repay Date
                        </label>
                        <input
                          type="date"
                          required
                          min={qeDate}
                          value={qeRepayDate}
                          onChange={(e) => setQeRepayDate(e.target.value)}
                          className="w-full min-w-0 max-w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm"
                        />
                      </div>
                      <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={qeRepayFrozen}
                          onChange={(e) => setQeRepayFrozen(e.target.checked)}
                          className="rounded border-slate-300 dark:border-slate-700 accent-sky-500 cursor-pointer"
                        />
                        <Snowflake className="w-3 h-3 text-sky-500 shrink-0" />
                        <span>Freeze repayment from Smart Budget Limit</span>
                      </label>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1 min-w-0">
                <label className="block text-xs font-medium text-slate-500">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  value={qeNote}
                  onChange={(e) => setQeNote(e.target.value)}
                  className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                />
              </div>

              {qeError && (
                <div className="p-2.5 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                  {qeError}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={qeSubmitting}
                  onClick={() => {
                    setQeError(null);
                    setQuickEntryOpen(false);
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={qeSubmitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {qeSubmitting && (
                    <span className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>{qeSubmitting ? "Saving..." : "Save Entry"}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
        );
      })()}
      </AnimatePresence>

      <AnimatePresence>
        {importerOpen && workspace && (
          <SheetImporterModal
            cycles={workspace.cycles}
            defaultCycleId={selectedCycleId}
            preferredDateFormat={workspace.preferences.dateFormat}
            importBatches={workspace.importBatches || []}
            onClose={() => setImporterOpen(false)}
            onUndoBatch={handleUndoImportBatch}
            onImportEntries={async (cycleId, rows, fileName) => {
              const res = await apiRequest<{
                importedCount: number;
                target: string;
                batch?: ImportBatchItem | null;
              }>("/api/import/sheet", {
                method: "POST",
                body: JSON.stringify({
                  target: "entries",
                  cycleId,
                  rows,
                  fileName,
                }),
              });
              if (selectedCycleId !== cycleId) {
                skipNextCycleEffectRef.current = true;
                setSelectedCycleId(cycleId);
              }
              await loadWorkspace(cycleId);
              if (res.batch) {
                setImportBanner({
                  batch: res.batch,
                  message: `${res.batch.summary} (${res.batch.fileName})`,
                });
              }
              return res;
            }}
            onImportMatrix={async (months, matrixRows, fileName) => {
              const res = await apiRequest<{
                importedCount: number;
                target: string;
                batch?: ImportBatchItem | null;
              }>("/api/import/sheet", {
                method: "POST",
                body: JSON.stringify({
                  target: "matrix",
                  months,
                  matrixRows,
                  fileName,
                }),
              });
              await loadWorkspace(selectedCycleId);
              if (res.batch) {
                setImportBanner({
                  batch: res.batch,
                  message: `${res.batch.summary} (${res.batch.fileName})`,
                });
              }
              return res;
            }}
          />
        )}
      </AnimatePresence>

      {workspace && (
        <GuidedTourModal
          open={tourOpen}
          isFirstTime={tourIsFirstTime}
          hasCycles={workspace.cycles.length > 0}
          onNavigateTab={handleTourNavigate}
          onClose={handleCloseTour}
        />
      )}

      {workspace && (
        <OnboardingCoach
          open={setupCoachOpen}
          activeTab={activeTab}
          cyclesCount={workspace.cycles.length}
          entriesCount={workspace.entries.length}
          todosCount={(workspace.todos || []).length}
          schedulesCount={(workspace.todoSchedules || []).length}
          requireMandatoryFirstEntry={setupCoachMandatory}
          onStepChange={setCoachStepId}
          onFinish={() => {
            setSetupCoachOpen(false);
            setSetupCoachMandatory(false);
          }}
        />
      )}

      <PWAAppModal
        open={pwaModal.open}
        initialMode={pwaModal.mode}
        onClose={() => setPwaModal((prev) => ({ ...prev, open: false }))}
        pwa={pwa}
      />

      <OfflineIndicator />
    </div>
    </ConfirmProvider>
    </MotionConfig>
  );
}
