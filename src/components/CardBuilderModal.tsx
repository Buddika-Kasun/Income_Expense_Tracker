import { motion } from 'motion/react';
import { ShieldCheck, Sparkles, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useConfirm } from './ConfirmDialog';
import {
  AGGREGATION_OPTIONS,
  BUILDER_TABLES,
  CardEvalContext,
  evaluateBuilderChart,
  evaluateBuilderKpi,
} from '../lib/cardBuilder';
import {
  BuilderAggregation,
  BuilderGroupBy,
  BuilderTableName,
  ChartVariant,
  DashboardWidgetItem,
  SafeCardConfig,
  TypeNature,
} from '../shared/types';

interface CardBuilderModalProps {
  ctx: CardEvalContext;
  defaultScope?: 'ALL_CYCLES' | 'ACTIVE_CYCLE';
  initialWidget?: DashboardWidgetItem | null;
  onClose: () => void;
  onSave: (payload: {
    id?: number;
    kind: 'KPI' | 'CHART';
    title: string;
    chartType: ChartVariant;
    colSpan: number;
    config: SafeCardConfig;
  }) => Promise<void>;
}

export function CardBuilderModal({
  ctx,
  defaultScope = 'ALL_CYCLES',
  initialWidget = null,
  onClose,
  onSave,
}: CardBuilderModalProps) {
  const isEditing = Boolean(initialWidget);
  const isEditingPredefined = Boolean(initialWidget?.isPredefined);

  const [kind, setKind] = useState<'KPI' | 'CHART'>(
    initialWidget?.kind === 'CHART' ? 'CHART' : 'KPI'
  );
  const [title, setTitle] = useState(initialWidget?.title || '');
  const [note, setNote] = useState(
    typeof initialWidget?.config?.note === 'string' ? initialWidget.config.note : ''
  );
  const [table, setTable] = useState<BuilderTableName>(
    initialWidget?.config?.table || 'cycle_entries'
  );
  const [field, setField] = useState<string>(initialWidget?.config?.field || 'value');
  const [aggregation, setAggregation] = useState<BuilderAggregation>(
    initialWidget?.config?.aggregation || 'SUM'
  );
  const [filterKind, setFilterKind] = useState<'ALL' | TypeNature>(
    initialWidget?.config?.filterKind || 'EXPENSE'
  );
  const [filterTypeId, setFilterTypeId] = useState<number | 'ALL'>(
    initialWidget?.config?.filterTypeId ?? 'ALL'
  );
  const [scope, setScope] = useState<'ALL_CYCLES' | 'ACTIVE_CYCLE'>(
    initialWidget?.config?.scope || defaultScope
  );
  const [groupBy, setGroupBy] = useState<BuilderGroupBy>(
    initialWidget?.config?.groupBy || 'type'
  );
  const [chartType, setChartType] = useState<ChartVariant>(
    initialWidget?.chartType || 'bar'
  );
  const [colSpan, setColSpan] = useState<number>(initialWidget?.colSpan || 1);
  const [valueColor, setValueColor] = useState<string>(
    typeof initialWidget?.config?.valueColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(initialWidget.config.valueColor)
      ? initialWidget.config.valueColor
      : '#ffffff'
  );
  const [saving, setSaving] = useState(false);
  const confirm = useConfirm();
  const inFlightRef = useRef(false);

  const schemaSpec = useMemo(
    () => BUILDER_TABLES.find((t) => t.table === table) || BUILDER_TABLES[0],
    [table]
  );

  const currentFieldSpec =
    schemaSpec.fields.find((f) => f.key === field) || schemaSpec.fields[0];

  const previewConfig: SafeCardConfig = useMemo(() => {
    if (isEditingPredefined && initialWidget) {
      return {
        ...initialWidget.config,
        valueColor: kind === 'KPI' ? valueColor : undefined,
        note: note.trim() || undefined,
      };
    }
    return {
      source: 'builder',
      table,
      field: currentFieldSpec.key,
      aggregation,
      filterKind,
      filterTypeId,
      scope,
      groupBy: kind === 'KPI' ? 'none' : groupBy === 'none' ? 'type' : groupBy,
      valueFormat:
        aggregation === 'COUNT'
          ? 'number'
          : aggregation === 'PCT_OF_INCOME'
            ? 'percent'
            : currentFieldSpec.defaultFormat,
      valueColor: kind === 'KPI' ? valueColor : undefined,
      note: note.trim() || undefined,
    };
  }, [
    isEditingPredefined,
    initialWidget,
    note,
    valueColor,
    table,
    currentFieldSpec,
    aggregation,
    filterKind,
    filterTypeId,
    scope,
    kind,
    groupBy,
  ]);

  const kpiPreview = useMemo(
    () =>
      !isEditingPredefined && kind === 'KPI' ? evaluateBuilderKpi(previewConfig, ctx) : null,
    [isEditingPredefined, kind, previewConfig, ctx]
  );

  const chartPreview = useMemo(
    () =>
      !isEditingPredefined && kind === 'CHART' ? evaluateBuilderChart(previewConfig, ctx) : [],
    [isEditingPredefined, kind, previewConfig, ctx]
  );

  const autoTitle = useMemo(() => {
    if (title.trim()) return title.trim();
    const tName =
      filterTypeId !== 'ALL'
        ? ctx.types.find((t) => t.id === Number(filterTypeId))?.name
        : filterKind !== 'ALL' && schemaSpec.supportsKindFilter
          ? filterKind.charAt(0) + filterKind.slice(1).toLowerCase()
          : '';
    return `${tName ? `${tName} ` : ''}${currentFieldSpec.label} (${aggregation})`;
  }, [title, filterTypeId, filterKind, schemaSpec, currentFieldSpec, aggregation, ctx.types]);

  const handleTableChange = (nextTable: BuilderTableName) => {
    setTable(nextTable);
    const nextSpec = BUILDER_TABLES.find((t) => t.table === nextTable) || BUILDER_TABLES[0];
    setField(nextSpec.fields[0].key);
    setGroupBy(nextSpec.groupOptions[1]?.key || 'none');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current || saving) return;
    if (isEditing) {
      const ok = await confirm({
        title: 'Save Card Changes?',
        description: `Update "${autoTitle}" display and configuration?`,
        confirmText: 'Save Changes',
        tone: 'warning',
      });
      if (!ok) return;
    }
    inFlightRef.current = true;
    setSaving(true);
    try {
      await onSave({
        id: initialWidget?.id,
        kind,
        title: autoTitle,
        chartType,
        colSpan: kind === 'KPI' ? colSpan : Math.max(2, colSpan),
        config: previewConfig,
      });
      onClose();
    } finally {
      inFlightRef.current = false;
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-6 space-y-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-500" />
              <h3 className="font-display text-base font-semibold">
                {isEditingPredefined
                  ? 'Edit Pre-built Card Display'
                  : isEditing
                    ? 'Edit Custom Analytics Card'
                    : 'Create Custom Analytics Card'}
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>
                {isEditingPredefined
                  ? 'Customize title, width, chart style, or subtitle note. Pre-built metric logic stays protected.'
                  : 'Visual card builder — pick verified data sources, fields, and aggregations without writing formulas.'}
              </span>
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close card builder"
            className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 min-w-0">
          {/* Card Mode & Title */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 min-w-0">
            {!isEditingPredefined && (
              <div className="sm:col-span-5 grid grid-cols-2 gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setKind('KPI');
                    setColSpan(1);
                  }}
                  className={`py-2 px-2 rounded-lg border text-xs font-medium cursor-pointer ${
                    kind === 'KPI'
                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  KPI Metric Card
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setKind('CHART');
                    setColSpan(2);
                  }}
                  className={`py-2 px-2 rounded-lg border text-xs font-medium cursor-pointer ${
                    kind === 'CHART'
                      ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Chart Widget
                </button>
              </div>
            )}
            <div className={isEditingPredefined ? 'sm:col-span-12 min-w-0' : 'sm:col-span-7 min-w-0'}>
              <label className="block text-xs font-medium text-slate-500 mb-1 sm:hidden">
                Card Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={`Card title (default: ${autoTitle})`}
                className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
              />
            </div>
          </div>

          {!isEditingPredefined && (
            <>
              {/* Source Table & Field */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">
                    1. Data Source Table
                  </label>
                  <select
                    value={table}
                    onChange={(e) => handleTableChange(e.target.value as BuilderTableName)}
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  >
                    {BUILDER_TABLES.map((t) => (
                      <option key={t.table} value={t.table}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">
                    2. Field / Metric
                  </label>
                  <select
                    value={currentFieldSpec.key}
                    onChange={(e) => setField(e.target.value)}
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  >
                    {schemaSpec.fields.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">
                    3. Aggregation
                  </label>
                  <select
                    value={aggregation}
                    onChange={(e) => setAggregation(e.target.value as BuilderAggregation)}
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  >
                    {AGGREGATION_OPTIONS.map((a) => (
                      <option key={a.value} value={a.value}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Filters & Scope */}
              {schemaSpec.supportsKindFilter && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
                  <div className="space-y-1 min-w-0">
                    <label className="block text-xs font-medium text-slate-500">
                      Filter by Nature
                    </label>
                    <select
                      value={filterKind}
                      onChange={(e) => setFilterKind(e.target.value as 'ALL' | TypeNature)}
                      className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                    >
                      <option value="ALL">All Natures</option>
                      <option value="INCOME">Income Only</option>
                      <option value="EXPENSE">Expense Only</option>
                      <option value="SAVINGS">Savings Only</option>
                    </select>
                  </div>

                  <div className="space-y-1 min-w-0">
                    <label className="block text-xs font-medium text-slate-500">
                      Filter by Type
                    </label>
                    <select
                      value={String(filterTypeId)}
                      onChange={(e) =>
                        setFilterTypeId(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))
                      }
                      className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                    >
                      <option value="ALL">All Categories</option>
                      {ctx.types.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.kind})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1 min-w-0">
                    <label className="block text-xs font-medium text-slate-500">
                      Cycle Scope
                    </label>
                    <select
                      value={scope}
                      onChange={(e) => setScope(e.target.value as 'ALL_CYCLES' | 'ACTIVE_CYCLE')}
                      className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                    >
                      <option value="ALL_CYCLES">All Cycles (Overall)</option>
                      <option value="ACTIVE_CYCLE">Selected Cycle Only</option>
                    </select>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Chart & Display Options */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
            {kind === 'CHART' && (
              <>
                {!isEditingPredefined && (
                  <div className="space-y-1 min-w-0">
                    <label className="block text-xs font-medium text-slate-500">Group By</label>
                    <select
                      value={groupBy}
                      onChange={(e) => setGroupBy(e.target.value as BuilderGroupBy)}
                      className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                    >
                      {schemaSpec.groupOptions
                        .filter((g) => g.key !== 'none')
                        .map((g) => (
                          <option key={g.key} value={g.key}>
                            {g.label}
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                <div className="space-y-1 min-w-0">
                  <label className="block text-xs font-medium text-slate-500">Chart Style</label>
                  <select
                    value={chartType}
                    onChange={(e) => setChartType(e.target.value as ChartVariant)}
                    className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
                  >
                    <option value="bar">Bar Chart</option>
                    <option value="line">Line Chart</option>
                    <option value="area">Area Chart</option>
                    <option value="donut">Donut / Pie</option>
                  </select>
                </div>
              </>
            )}

            <div className="space-y-1 min-w-0">
              <label className="block text-xs font-medium text-slate-500">Grid Width</label>
              <select
                value={colSpan}
                onChange={(e) => setColSpan(Number(e.target.value))}
                className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
              >
                <option value={1}>1 Column</option>
                <option value={2}>2 Columns</option>
                <option value={3}>3 Columns</option>
                <option value={4}>Full Width (4 Columns)</option>
              </select>
            </div>

            <div className={kind === 'KPI' ? 'sm:col-span-2 space-y-1 min-w-0' : 'space-y-1 min-w-0'}>
              <label className="block text-xs font-medium text-slate-500">
                Custom Note / Label (Optional)
              </label>
              <input
                type="text"
                maxLength={120}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional note shown under this card"
                className="w-full min-w-0 max-w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm"
              />
            </div>
          </div>

          {kind === 'KPI' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-slate-500">
                  Value Text Color (Default White)
                </label>
                <span className="text-[11px] font-mono text-slate-400">
                  {valueColor.toLowerCase() === '#ffffff' ? 'Default White (#ffffff)' : valueColor}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { color: '#ffffff', label: 'Default White' },
                  { color: '#10b981', label: 'Emerald' },
                  { color: '#38bdf8', label: 'Sky' },
                  { color: '#f59e0b', label: 'Amber' },
                  { color: '#ec4899', label: 'Pink' },
                  { color: '#a855f7', label: 'Purple' },
                  { color: '#ef4444', label: 'Red' },
                ].map((sw) => (
                  <button
                    key={sw.color}
                    type="button"
                    title={sw.label}
                    aria-label={`Select value color ${sw.label}`}
                    onClick={() => setValueColor(sw.color)}
                    className={`w-7 h-7 rounded-full border-2 cursor-pointer transition-transform ${
                      valueColor.toLowerCase() === sw.color.toLowerCase()
                        ? 'border-emerald-500 scale-110 ring-2 ring-emerald-500/30'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                    style={{ backgroundColor: sw.color }}
                  />
                ))}
                <input
                  type="color"
                  value={valueColor}
                  onChange={(e) => setValueColor(e.target.value)}
                  aria-label="Custom card value color"
                  className="w-8 h-8 rounded cursor-pointer bg-transparent"
                />
              </div>
            </div>
          )}

          {/* Live Preview Box */}
          {!isEditingPredefined && (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-2">
              <div className="text-[11px] font-medium text-slate-500">Live Card Preview</div>
              {kind === 'KPI' && kpiPreview ? (
                <div>
                  <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    {autoTitle}
                  </div>
                  <div
                    className={`font-mono text-2xl font-bold tabular-nums mt-1 ${
                      valueColor.toLowerCase() === '#ffffff'
                        ? 'text-slate-900 dark:text-white'
                        : ''
                    }`}
                    style={
                      valueColor.toLowerCase() === '#ffffff'
                        ? undefined
                        : { color: valueColor }
                    }
                  >
                    {kpiPreview.formattedValue}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {note.trim() || kpiPreview.subtitle}
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="text-xs font-semibold">{autoTitle}</div>
                  <div className="text-xs text-slate-500">
                    {chartPreview.length} grouped data points ready (
                    {chartPreview
                      .slice(0, 3)
                      .map((p) => `${p.label}: ${p.value}`)
                      .join(' · ')}
                    {chartPreview.length > 3 ? ' ...' : ''})
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {saving && (
                <span className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
              )}
              <span>
                {saving
                  ? 'Saving...'
                  : isEditing
                    ? 'Save Changes'
                    : 'Create Analytics Card'}
              </span>
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
