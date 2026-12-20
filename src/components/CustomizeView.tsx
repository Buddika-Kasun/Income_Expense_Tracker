import { ArrowDown, ArrowUp, Check, Download, Globe, Plus, RotateCcw, Smartphone, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  AVAILABLE_ICON_NAMES,
  COUNTRY_TIMEZONE_PRESETS,
  CURATED_COLORS,
  formatTimestampInTimezone,
  getTodayIsoInTimezone,
  getTypeIcon,
} from '../lib/formatters';
import { isAnyDebtType } from '../shared/debt';
import {
  BudgetBucket,
  CustomTypeItem,
  TypeNature,
  UserPreferences,
  UserProfile,
} from '../shared/types';
import { useConfirm } from './ConfirmDialog';

interface CustomizeViewProps {
  user: UserProfile;
  preferences: UserPreferences;
  types: CustomTypeItem[];
  onUpdatePreferences: (patch: Partial<UserPreferences>) => Promise<void>;
  onCreateType: (payload: {
    kind: TypeNature;
    name: string;
    color: string;
    icon: string;
    budgetBucket?: BudgetBucket | null;
  }) => Promise<void>;
  onUpdateType: (id: number, patch: Partial<CustomTypeItem>) => Promise<void>;
  onDeleteType: (id: number) => Promise<void>;
  onResetWidgets: () => Promise<void>;
  onClaimInitialRoles?: () => Promise<void>;
  isAppInstalled?: boolean;
  onOpenAppModal?: (mode: 'install' | 'uninstall') => void;
}

interface TypeDraft {
  name: string;
  kind: TypeNature;
  budgetBucket: BudgetBucket | null;
  icon: string;
  color: string;
}

export function CustomizeView({
  preferences,
  types,
  onUpdatePreferences,
  onCreateType,
  onUpdateType,
  onDeleteType,
  onResetWidgets,
  isAppInstalled,
  onOpenAppModal,
}: CustomizeViewProps) {
  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState<TypeNature>('EXPENSE');
  const [newBucket, setNewBucket] = useState<BudgetBucket | 'AUTO'>('AUTO');
  const [newColor, setNewColor] = useState('#10b981');
  const [newIcon, setNewIcon] = useState('Tag');
  const [typeError, setTypeError] = useState<string | null>(null);

  const [drafts, setDrafts] = useState<Record<number, TypeDraft>>({});
  const [savingTypeId, setSavingTypeId] = useState<number | null>(null);

  const [symbol, setSymbol] = useState(preferences.currencySymbol);
  const [code, setCode] = useState(preferences.currencyCode);
  const [placement, setPlacement] = useState(preferences.currencyPlacement);
  const [decimals, setDecimals] = useState(preferences.decimalPlaces);
  const [dateFormat, setDateFormat] = useState(preferences.dateFormat);
  const [matrixDateFormat, setMatrixDateFormat] = useState(preferences.matrixDateFormat);
  const [country, setCountry] = useState(preferences.country || 'Sri Lanka');
  const [timezone, setTimezone] = useState(preferences.timezone || 'Asia/Colombo');
  const [savingRegional, setSavingRegional] = useState(false);

  const [themeDraft, setThemeDraft] = useState(preferences.theme);
  const [accentDraft, setAccentDraft] = useState(preferences.accentColor);
  const [paceSavingsDraft, setPaceSavingsDraft] = useState(preferences.includeSavingsInPace);
  const [savingAppearance, setSavingAppearance] = useState(false);
  const [addingType, setAddingType] = useState(false);
  const [deletingTypeId, setDeletingTypeId] = useState<number | null>(null);
  const [reorderingTypeId, setReorderingTypeId] = useState<number | null>(null);
  const [resettingWidgets, setResettingWidgets] = useState(false);
  const inFlightRef = useRef(false);

  const confirm = useConfirm();

  useEffect(() => {
    setSymbol(preferences.currencySymbol);
    setCode(preferences.currencyCode);
    setPlacement(preferences.currencyPlacement);
    setDecimals(preferences.decimalPlaces);
    setDateFormat(preferences.dateFormat);
    setMatrixDateFormat(preferences.matrixDateFormat);
    setCountry(preferences.country || 'Sri Lanka');
    setTimezone(preferences.timezone || 'Asia/Colombo');
  }, [
    preferences.currencySymbol,
    preferences.currencyCode,
    preferences.currencyPlacement,
    preferences.decimalPlaces,
    preferences.dateFormat,
    preferences.matrixDateFormat,
    preferences.country,
    preferences.timezone,
  ]);

  useEffect(() => {
    setThemeDraft(preferences.theme);
    setAccentDraft(preferences.accentColor);
    setPaceSavingsDraft(preferences.includeSavingsInPace);
  }, [preferences.theme, preferences.accentColor, preferences.includeSavingsInPace]);

  useEffect(() => {
    setDrafts((prev) => {
      const next: Record<number, TypeDraft> = {};
      for (const t of types) {
        const existing = prev[t.id];
        next[t.id] = existing
          ? existing
          : {
              name: t.name,
              kind: t.kind,
              budgetBucket: t.budgetBucket ?? null,
              icon: t.icon,
              color: t.color,
            };
      }
      return next;
    });
  }, [types]);

  const isRegionalDirty =
    symbol.trim() !== preferences.currencySymbol ||
    code.trim() !== preferences.currencyCode ||
    placement !== preferences.currencyPlacement ||
    decimals !== preferences.decimalPlaces ||
    dateFormat !== preferences.dateFormat ||
    matrixDateFormat !== preferences.matrixDateFormat ||
    country !== (preferences.country || 'Sri Lanka') ||
    timezone !== (preferences.timezone || 'Asia/Colombo');

  const handleSaveRegional = async () => {
    if (!symbol.trim() || !code.trim() || savingRegional || inFlightRef.current) return;
    const ok = await confirm({
      title: 'Save Country, Timezone & Formatting?',
      description: `Apply updated regional formatting (${country}, ${timezone}, ${code.trim().toUpperCase()}) across your workspace?`,
      confirmText: 'Save Changes',
      tone: 'warning',
    });
    if (!ok) return;
    inFlightRef.current = true;
    setSavingRegional(true);
    try {
      await onUpdatePreferences({
        currencySymbol: symbol.trim(),
        currencyCode: code.trim().toUpperCase(),
        currencyPlacement: placement,
        decimalPlaces: decimals,
        dateFormat,
        matrixDateFormat,
        country,
        timezone,
      });
    } finally {
      inFlightRef.current = false;
      setSavingRegional(false);
    }
  };

  const handleResetRegional = () => {
    setSymbol(preferences.currencySymbol);
    setCode(preferences.currencyCode);
    setPlacement(preferences.currencyPlacement);
    setDecimals(preferences.decimalPlaces);
    setDateFormat(preferences.dateFormat);
    setMatrixDateFormat(preferences.matrixDateFormat);
    setCountry(preferences.country || 'Sri Lanka');
    setTimezone(preferences.timezone || 'Asia/Colombo');
  };

  const isAppearanceDirty =
    themeDraft !== preferences.theme ||
    accentDraft.toLowerCase() !== preferences.accentColor.toLowerCase() ||
    paceSavingsDraft !== preferences.includeSavingsInPace;

  const handleSaveAppearance = async () => {
    if (savingAppearance || inFlightRef.current) return;
    const ok = await confirm({
      title: 'Save Appearance & Pace Changes?',
      description: 'Apply the updated theme, accent color, and cycle pace preference?',
      confirmText: 'Save Changes',
      tone: 'warning',
    });
    if (!ok) return;
    inFlightRef.current = true;
    setSavingAppearance(true);
    try {
      await onUpdatePreferences({
        theme: themeDraft,
        accentColor: accentDraft,
        includeSavingsInPace: paceSavingsDraft,
      });
    } finally {
      inFlightRef.current = false;
      setSavingAppearance(false);
    }
  };

  const handleResetAppearance = () => {
    setThemeDraft(preferences.theme);
    setAccentDraft(preferences.accentColor);
    setPaceSavingsDraft(preferences.includeSavingsInPace);
  };

  const getDraft = (t: CustomTypeItem): TypeDraft =>
    drafts[t.id] || {
      name: t.name,
      kind: t.kind,
      budgetBucket: t.budgetBucket ?? null,
      icon: t.icon,
      color: t.color,
    };

  const setDraftField = <K extends keyof TypeDraft>(
    t: CustomTypeItem,
    field: K,
    value: TypeDraft[K],
  ) => {
    setDrafts((prev) => {
      const current = prev[t.id] || {
        name: t.name,
        kind: t.kind,
        budgetBucket: t.budgetBucket ?? null,
        icon: t.icon,
        color: t.color,
      };
      return {
        ...prev,
        [t.id]: { ...current, [field]: value },
      };
    });
  };

  const isTypeDirty = (t: CustomTypeItem): boolean => {
    const d = drafts[t.id];
    if (!d) return false;
    return (
      d.name.trim() !== t.name ||
      d.kind !== t.kind ||
      (d.kind === 'INCOME' ? null : d.budgetBucket) !== (t.budgetBucket ?? null) ||
      d.icon !== t.icon ||
      d.color.toLowerCase() !== t.color.toLowerCase()
    );
  };

  const handleConfirmSaveType = async (t: CustomTypeItem) => {
    const d = getDraft(t);
    if (!d.name.trim() || savingTypeId === t.id || inFlightRef.current) return;
    const ok = await confirm({
      title: 'Update Transaction Type?',
      description: `Save your edits to "${d.name.trim()}" (${d.kind})? Existing entries using this category will reflect the updated label, color, and icon.`,
      confirmText: 'Save Type',
      tone: 'warning',
    });
    if (!ok) return;
    inFlightRef.current = true;
    setSavingTypeId(t.id);
    setTypeError(null);
    try {
      await onUpdateType(t.id, {
        name: d.name.trim(),
        kind: d.kind,
        budgetBucket: d.kind === 'INCOME' ? null : d.budgetBucket,
        icon: d.icon,
        color: d.color,
      });
      setDrafts((prev) => ({
        ...prev,
        [t.id]: {
          name: d.name.trim(),
          kind: d.kind,
          budgetBucket: d.kind === 'INCOME' ? null : d.budgetBucket,
          icon: d.icon,
          color: d.color,
        },
      }));
    } catch (err: unknown) {
      setTypeError(err instanceof Error ? err.message : 'Failed to save type changes');
    } finally {
      inFlightRef.current = false;
      setSavingTypeId(null);
    }
  };

  const handleResetDraft = (t: CustomTypeItem) => {
    setDrafts((prev) => ({
      ...prev,
      [t.id]: {
        name: t.name,
        kind: t.kind,
        budgetBucket: t.budgetBucket ?? null,
        icon: t.icon,
        color: t.color,
      },
    }));
  };

  const handleAddType = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || addingType || inFlightRef.current) return;
    inFlightRef.current = true;
    setAddingType(true);
    setTypeError(null);
    try {
      await onCreateType({
        kind: newKind,
        name: newName.trim(),
        color: newColor,
        icon: newIcon,
        budgetBucket:
          newKind === 'INCOME' ? null : newBucket === 'AUTO' ? null : newBucket,
      });
      setNewName('');
      setNewBucket('AUTO');
    } catch (err: unknown) {
      setTypeError(err instanceof Error ? err.message : 'Failed to create type');
    } finally {
      inFlightRef.current = false;
      setAddingType(false);
    }
  };

  const handleDeleteType = async (id: number, name: string) => {
    if (deletingTypeId !== null || inFlightRef.current) return;
    const ok = await confirm({
      title: 'Delete Transaction Type?',
      description: `Are you sure you want to delete "${name}"? Types currently used in ledger entries or matrix items cannot be deleted.`,
      confirmText: 'Delete Type',
    });
    if (!ok) return;
    inFlightRef.current = true;
    setDeletingTypeId(id);
    setTypeError(null);
    try {
      await onDeleteType(id);
    } catch (err: unknown) {
      setTypeError(err instanceof Error ? err.message : 'Cannot delete type in use');
    } finally {
      inFlightRef.current = false;
      setDeletingTypeId(null);
    }
  };

  const handleReorderType = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= types.length || reorderingTypeId !== null || inFlightRef.current) return;
    const current = types[idx];
    const swap = types[target];
    const ok = await confirm({
      title: 'Reorder Transaction Type?',
      description: `Move "${current.name}" ${dir < 0 ? 'up' : 'down'} past "${swap.name}"?`,
      confirmText: 'Reorder',
      tone: 'warning',
    });
    if (!ok) return;
    inFlightRef.current = true;
    setReorderingTypeId(current.id);
    try {
      await Promise.all([
        onUpdateType(current.id, { sortOrder: swap.sortOrder }),
        onUpdateType(swap.id, { sortOrder: current.sortOrder }),
      ]);
    } finally {
      inFlightRef.current = false;
      setReorderingTypeId(null);
    }
  };

  const handleResetOverviewLayout = async () => {
    if (resettingWidgets || inFlightRef.current) return;
    const ok = await confirm({
      title: 'Restore Default Dashboard Layout?',
      description: 'Reset your Overview cards and chart positions back to the default FinPulse layout?',
      confirmText: 'Restore Default',
      tone: 'warning',
    });
    if (!ok) return;
    inFlightRef.current = true;
    setResettingWidgets(true);
    try {
      await onResetWidgets();
    } finally {
      inFlightRef.current = false;
      setResettingWidgets(false);
    }
  };

  const NewPreviewIcon = getTypeIcon(newIcon);

  return (
    <div className="space-y-6 min-w-0">
      {/* Regional Formats, Theme & Pace Preferences */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 min-w-0">
        <div
          data-tour="customize-formats"
          className="min-w-0 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold">
              Country, Timezone &amp; Formatting
            </h2>
            {isRegionalDirty && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={savingRegional || !symbol.trim() || !code.trim()}
                  onClick={handleSaveRegional}
                  title="Confirm & save regional formatting changes"
                  aria-label="Confirm and save regional formatting changes"
                  className="p-1.5 rounded-md bg-emerald-500 text-slate-950 hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                </button>
                <button
                  type="button"
                  disabled={savingRegional}
                  onClick={handleResetRegional}
                  title="Discard unsaved regional formatting changes"
                  aria-label="Discard regional formatting changes"
                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <div className="space-y-1 min-w-0">
              <label className="block text-xs font-medium text-slate-500">Country / Region</label>
              <select
                value={country}
                onChange={(e) => {
                  const selectedCountry = e.target.value;
                  setCountry(selectedCountry);
                  const matched = COUNTRY_TIMEZONE_PRESETS.find(
                    (p) => p.country === selectedCountry,
                  );
                  if (matched) setTimezone(matched.timezone);
                }}
                aria-label="Select country"
                className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
              >
                {COUNTRY_TIMEZONE_PRESETS.map((p) => (
                  <option key={p.country} value={p.country}>
                    {p.country}
                  </option>
                ))}
                {!COUNTRY_TIMEZONE_PRESETS.some((p) => p.country === country) && (
                  <option value={country}>{country}</option>
                )}
              </select>
            </div>

            <div className="space-y-1 min-w-0">
              <label className="block text-xs font-medium text-slate-500">
                Active Timezone
              </label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                aria-label="Select timezone"
                className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-mono"
              >
                {COUNTRY_TIMEZONE_PRESETS.map((p) => (
                  <option key={p.timezone} value={p.timezone}>
                    {p.label}
                  </option>
                ))}
                {!COUNTRY_TIMEZONE_PRESETS.some((p) => p.timezone === timezone) && (
                  <option value={timezone}>{timezone}</option>
                )}
              </select>
            </div>
          </div>

          <div className="px-3 py-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <Globe className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>Today in {timezone}:</span>
            </span>
            <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
              {getTodayIsoInTimezone(timezone)} · {formatTimestampInTimezone(new Date(), timezone)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <div className="space-y-1 min-w-0">
              <label className="block text-xs font-medium text-slate-500">Currency Symbol</label>
              <input
                type="text"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && isRegionalDirty) {
                    e.preventDefault();
                    handleSaveRegional();
                  }
                }}
                maxLength={8}
                className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-mono"
              />
            </div>

            <div className="space-y-1 min-w-0">
              <label className="block text-xs font-medium text-slate-500">Currency Code</label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && isRegionalDirty) {
                    e.preventDefault();
                    handleSaveRegional();
                  }
                }}
                maxLength={8}
                className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { code: 'LKR', sym: 'Rs' },
              { code: 'USD', sym: '$' },
              { code: 'EUR', sym: '€' },
              { code: 'GBP', sym: '£' },
              { code: 'JPY', sym: '¥' },
            ].map((preset) => (
              <button
                key={preset.code}
                type="button"
                onClick={() => {
                  setCode(preset.code);
                  setSymbol(preset.sym);
                }}
                className={`px-2.5 py-1 rounded-md border text-xs font-mono hover:border-emerald-500 cursor-pointer ${
                  code === preset.code && symbol === preset.sym
                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                {preset.sym} {preset.code}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <div className="space-y-1 min-w-0">
              <label className="block text-xs font-medium text-slate-500">Symbol Placement</label>
              <select
                value={placement}
                onChange={(e) => setPlacement(e.target.value as 'prefix' | 'suffix')}
                className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
              >
                <option value="prefix">Prefix ({symbol || preferences.currencySymbol} 1,250)</option>
                <option value="suffix">Suffix (1,250 {symbol || preferences.currencySymbol})</option>
              </select>
            </div>

            <div className="space-y-1 min-w-0">
              <label className="block text-xs font-medium text-slate-500">Decimal Precision</label>
              <select
                value={decimals}
                onChange={(e) => setDecimals(Number(e.target.value))}
                className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
              >
                <option value={2}>2 decimals (.00)</option>
                <option value={0}>Whole numbers (0 decimals)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
            <div className="space-y-1 min-w-0">
              <label className="block text-xs font-medium text-slate-500">Ledger Date Format</label>
              <select
                value={dateFormat}
                onChange={(e) => setDateFormat(e.target.value as UserPreferences['dateFormat'])}
                className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
              >
                <option value="yyyy-MMM-dd">2026-Dec-03</option>
                <option value="dd/MM/yyyy">03/12/2026</option>
                <option value="yyyy-MM-dd">2026-12-03</option>
                <option value="MMM d, yyyy">Dec 3, 2026</option>
              </select>
            </div>

            <div className="space-y-1 min-w-0">
              <label className="block text-xs font-medium text-slate-500">Matrix Month Format</label>
              <select
                value={matrixDateFormat}
                onChange={(e) =>
                  setMatrixDateFormat(e.target.value as UserPreferences['matrixDateFormat'])
                }
                className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
              >
                <option value="MMM -yyyy">Oct -2026</option>
                <option value="MM/yyyy">10/2026</option>
              </select>
            </div>
          </div>
        </div>

        {/* Appearance & Behavior */}
        <div
          data-tour="customize-theme"
          className="min-w-0 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold">Theme, Accent &amp; Pace Engine</h2>
            {isAppearanceDirty && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={savingAppearance}
                  onClick={handleSaveAppearance}
                  title="Confirm & save appearance and pace changes"
                  aria-label="Confirm and save appearance and pace changes"
                  className="p-1.5 rounded-md bg-emerald-500 text-slate-950 hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                </button>
                <button
                  type="button"
                  disabled={savingAppearance}
                  onClick={handleResetAppearance}
                  title="Discard unsaved appearance changes"
                  aria-label="Discard appearance changes"
                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-500">Color Theme</label>
            <div className="grid grid-cols-3 gap-2">
              {(['dark', 'light', 'system'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setThemeDraft(mode)}
                  className={`py-2 rounded-lg border text-xs font-medium capitalize cursor-pointer ${
                    themeDraft === mode
                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-500">Primary Accent Color</label>
            <div className="flex flex-wrap items-center gap-2">
              {CURATED_COLORS.slice(0, 8).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setAccentDraft(c)}
                  className={`w-7 h-7 rounded-full border-2 cursor-pointer transition-transform ${
                    accentDraft.toLowerCase() === c.toLowerCase()
                      ? 'border-slate-900 dark:border-white scale-110'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
              <input
                type="color"
                value={accentDraft}
                onChange={(e) => setAccentDraft(e.target.value)}
                aria-label="Custom accent color"
                className="w-8 h-8 rounded cursor-pointer bg-transparent"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={paceSavingsDraft}
                onChange={(e) => setPaceSavingsDraft(e.target.checked)}
                className="mt-1 rounded"
              />
              <div>
                <div className="text-xs font-semibold">Include Savings in Cycle Pace</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  When enabled, fixed savings transfers count toward Total Usage %. Turn off for
                  Consumption-Only pace tracking.
                </div>
              </div>
            </label>

            <button
              type="button"
              disabled={resettingWidgets}
              onClick={handleResetOverviewLayout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${resettingWidgets ? 'animate-spin' : ''}`} />
              <span>
                {resettingWidgets ? 'Restoring Layout...' : 'Restore Default Dashboard Layout'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Custom Types, Colors & Natures Manager */}
      <div
        data-tour="customize-types"
        className="min-w-0 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-4"
      >
        <div>
          <h2 className="font-display text-base font-semibold">Custom Transaction Types & Colors</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Create, rename, recolor, assign icons, and classify categories as Income, Expense, or
            Savings.
          </p>
        </div>

        <form
          onSubmit={handleAddType}
          className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800 min-w-0"
        >
          <input
            type="text"
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New type name (e.g. Investments, Freelance)"
            className="w-full min-w-0 max-w-full sm:col-span-3 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm"
          />
          <select
            value={newKind}
            onChange={(e) => setNewKind(e.target.value as TypeNature)}
            className="w-full min-w-0 max-w-full sm:col-span-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm"
          >
            <option value="EXPENSE">Expense</option>
            <option value="INCOME">Income</option>
            <option value="SAVINGS">Savings</option>
          </select>
          <select
            value={newKind === 'INCOME' ? 'AUTO' : newBucket}
            disabled={newKind === 'INCOME'}
            onChange={(e) => setNewBucket(e.target.value as BudgetBucket | 'AUTO')}
            aria-label="50/30/20 Rule Bucket"
            className="w-full min-w-0 max-w-full sm:col-span-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm disabled:opacity-50"
          >
            <option value="AUTO">50/30/20: Auto</option>
            <option value="NEEDS">Needs (50%)</option>
            <option value="WANTS">Wants (30%)</option>
            <option value="SAVINGS_DEBT">Savings & Debt (20%)</option>
          </select>
          <div className="sm:col-span-3 flex items-center gap-2 min-w-0">
            <div
              title={`Preview: ${newIcon}`}
              aria-label={`Icon preview: ${newIcon}`}
              className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0 transition-colors"
              style={{ backgroundColor: `${newColor}20`, color: newColor }}
            >
              <NewPreviewIcon className="w-4 h-4" />
            </div>
            <select
              value={newIcon}
              onChange={(e) => setNewIcon(e.target.value)}
              aria-label="New type icon"
              className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm"
            >
              {AVAILABLE_ICON_NAMES.map((icon) => (
                <option key={icon} value={icon}>
                  {icon}
                </option>
              ))}
            </select>
            <input
              type="color"
              value={newColor}
              onChange={(e) => setNewColor(e.target.value)}
              aria-label="New type color"
              className="w-9 h-9 rounded cursor-pointer bg-transparent shrink-0"
            />
          </div>
          <button
            type="submit"
            disabled={addingType || !newName.trim()}
            className="w-full sm:w-auto sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {addingType ? (
              <span className="w-3.5 h-3.5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            <span>{addingType ? 'Adding...' : 'Add Type'}</span>
          </button>
        </form>

        {typeError && (
          <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
            {typeError}
          </div>
        )}

        <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
          {types.map((t, idx) => {
            const d = getDraft(t);
            const dirty = isTypeDirty(t);
            const saving = savingTypeId === t.id;
            const isSystemDebt = isAnyDebtType(t);
            const Icon = getTypeIcon(d.icon);
            return (
              <div
                key={t.id}
                className={`py-3 flex flex-wrap items-center justify-between gap-3 min-w-0 transition-colors ${
                  dirty ? 'bg-emerald-50/40 dark:bg-emerald-950/15 -mx-2 px-2 rounded-lg' : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 w-full sm:w-auto sm:min-w-[200px] sm:flex-1">
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${d.color}20`, color: d.color }}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    value={d.name}
                    disabled={isSystemDebt}
                    onChange={(e) => setDraftField(t, 'name', e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && dirty) {
                        e.preventDefault();
                        handleConfirmSaveType(t);
                      } else if (e.key === 'Escape' && dirty) {
                        handleResetDraft(t);
                      }
                    }}
                    className="min-w-0 flex-1 px-2.5 py-1 rounded-md border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-emerald-500 bg-transparent text-sm font-medium focus:outline-none disabled:opacity-80 disabled:hover:border-transparent"
                  />
                  {isSystemDebt && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-[10px] font-semibold text-amber-700 dark:text-amber-300 shrink-0">
                      Fixed Debt
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap min-w-0 max-w-full">
                  <select
                    value={d.kind}
                    disabled={isSystemDebt}
                    onChange={(e) => setDraftField(t, 'kind', e.target.value as TypeNature)}
                    aria-label={`Nature for ${t.name}`}
                    className="max-w-full px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs disabled:opacity-60"
                  >
                    <option value="INCOME">INCOME</option>
                    <option value="EXPENSE">EXPENSE</option>
                    <option value="SAVINGS">SAVINGS</option>
                  </select>

                  {d.kind !== 'INCOME' && (
                    <select
                      value={d.budgetBucket || 'AUTO'}
                      onChange={(e) =>
                        setDraftField(
                          t,
                          'budgetBucket',
                          e.target.value === 'AUTO'
                            ? null
                            : (e.target.value as BudgetBucket),
                        )
                      }
                      aria-label={`50/30/20 bucket for ${t.name}`}
                      className="max-w-full px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs"
                    >
                      <option value="AUTO">50/30/20: Auto</option>
                      <option value="NEEDS">Needs (50%)</option>
                      <option value="WANTS">Wants (30%)</option>
                      <option value="SAVINGS_DEBT">Savings & Debt (20%)</option>
                    </select>
                  )}

                  <select
                    value={d.icon}
                    onChange={(e) => setDraftField(t, 'icon', e.target.value)}
                    aria-label={`Icon for ${t.name}`}
                    className="max-w-full px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs"
                  >
                    {AVAILABLE_ICON_NAMES.map((ic) => (
                      <option key={ic} value={ic}>
                        {ic}
                      </option>
                    ))}
                  </select>

                  <input
                    type="color"
                    value={d.color}
                    onChange={(e) => setDraftField(t, 'color', e.target.value)}
                    aria-label={`Color for ${t.name}`}
                    className="w-7 h-7 rounded cursor-pointer bg-transparent"
                  />

                  {dirty && (
                    <>
                      <button
                        type="button"
                        disabled={saving || !d.name.trim()}
                        onClick={() => handleConfirmSaveType(t)}
                        title={`Confirm & save changes to ${t.name}`}
                        aria-label={`Confirm and save ${t.name}`}
                        className="p-1.5 rounded-md bg-emerald-500 text-slate-950 hover:opacity-95 disabled:opacity-50 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleResetDraft(t)}
                        title={`Discard unsaved changes to ${t.name}`}
                        aria-label={`Discard changes to ${t.name}`}
                        className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => handleReorderType(idx, -1)}
                    disabled={idx === 0 || reorderingTypeId !== null || deletingTypeId === t.id || saving}
                    aria-label={`Move ${t.name} up`}
                    className="p-1.5 rounded border border-slate-200 dark:border-slate-800 text-slate-500 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReorderType(idx, 1)}
                    disabled={idx === types.length - 1 || reorderingTypeId !== null || deletingTypeId === t.id || saving}
                    aria-label={`Move ${t.name} down`}
                    className="p-1.5 rounded border border-slate-200 dark:border-slate-800 text-slate-500 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={isSystemDebt || deletingTypeId !== null || saving || reorderingTypeId !== null}
                    onClick={() => handleDeleteType(t.id, t.name)}
                    aria-label={`Delete ${t.name}`}
                    title={isSystemDebt ? 'Fixed system Debt category cannot be deleted' : `Delete ${t.name}`}
                    className="p-1.5 rounded border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-red-500 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {deletingTypeId === t.id ? (
                      <span className="inline-block w-3.5 h-3.5 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Admin & Developer Account Access */}
      {/* <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <h2 className="font-display text-base font-semibold">Admin & Developer Access</h2>
          </div>
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
            {[user.isAdmin ? 'Admin' : null, user.isDev ? 'Developer' : null]
              .filter(Boolean)
              .join(' · ') || 'Standard User'}
          </span>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          Signed in as <span className="font-mono text-slate-700 dark:text-slate-200">{user.email}</span>.
          Admin and Dev tabs appear automatically in both the sidebar and mobile bottom navigation
          when your Gmail is listed in the server <span className="font-mono">ADMIN_EMAILS</span>{' '}
          or <span className="font-mono">DEV_EMAILS</span> environment variables.
        </p>

        {claimError && (
          <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
            {claimError}
          </div>
        )}

        {user.canClaimInitialRoles && onClaimInitialRoles && (
          <div className="pt-1 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              No environment allowlists are configured yet. You can claim one-time preview Admin &
              Dev access for testing.
            </span>
            <button
              type="button"
              disabled={claimingRoles}
              onClick={async () => {
                setClaimingRoles(true);
                setClaimError(null);
                try {
                  await onClaimInitialRoles();
                } catch (err: unknown) {
                  setClaimError(err instanceof Error ? err.message : 'Unable to claim roles');
                } finally {
                  setClaimingRoles(false);
                }
              }}
              className="px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {claimingRoles ? 'Activating...' : 'Claim Preview Admin & Dev Access'}
            </button>
          </div>
        )}
      </div> */}

      {onOpenAppModal && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-emerald-500" />
              <h2 className="font-display text-base font-semibold">
                Desktop &amp; Mobile App Shortcut
              </h2>
              {isAppInstalled && (
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-semibold">
                  Installed
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Install FinPulse as a standalone desktop or mobile shortcut app, or
              uninstall and clear offline app cache anytime.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenAppModal('install')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold hover:opacity-95 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isAppInstalled ? 'App Status' : 'Install App'}</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenAppModal('uninstall')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Uninstall / Remove</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
