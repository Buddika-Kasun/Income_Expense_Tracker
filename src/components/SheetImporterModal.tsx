import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Calendar,
  FileSpreadsheet,
  History,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  DateOrderMode,
  inferColumnDateOrder,
  normalizeMatrixMonthHeader,
  parseSpreadsheetDate,
} from '../lib/dateImport';
import { FINPULSE_EASE } from '../lib/motion';
import {
  BillingCycleItem,
  IMPORT_UNDO_WINDOW_DAYS,
  ImportBatchItem,
  isImportUndoAvailable,
} from '../shared/types';
import { useConfirm } from './ConfirmDialog';

const MAX_SPREADSHEET_BYTES = 5 * 1024 * 1024;
const MAX_PARSED_ROWS = 2500;
const DISALLOWED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

interface ParsedPreviewEntry {
  date: string;
  rawDateValue: unknown;
  formattedDateValue: string;
  rawDateLabel: string;
  dateUnrecognized: boolean;
  manualDateEdited?: boolean;
  name: string;
  value: number;
  typeName?: string;
  entryKind?: string;
  note?: string;
}

interface SheetImporterModalProps {
  cycles: BillingCycleItem[];
  defaultCycleId: number | null;
  preferredDateFormat?: string;
  importBatches: ImportBatchItem[];
  onClose: () => void;
  onImportEntries: (
    cycleId: number,
    rows: Array<{
      date: string;
      name: string;
      value: number;
      typeName?: string;
      entryKind?: string;
      note?: string;
    }>,
    fileName: string
  ) => Promise<{ importedCount: number; batch?: ImportBatchItem | null } | void>;
  onImportMatrix: (
    months: string[],
    matrixRows: Array<{
      name: string;
      plannedValue: number;
      checks: Record<string, boolean>;
    }>,
    fileName: string
  ) => Promise<{ importedCount: number; batch?: ImportBatchItem | null } | void>;
  onUndoBatch: (batchId: number) => Promise<void>;
}

function parseNumeric(val: unknown): number {
  if (typeof val === 'number') return val;
  if (typeof val !== 'string') return NaN;
  const cleaned = val.replace(/[^0-9.-]/g, '');
  return Number(cleaned);
}

function findColumnKey(
  keys: string[],
  exactCandidates: string[],
  partialCandidates: string[]
): string | undefined {
  const exact = keys.find((k) => exactCandidates.includes(k.trim().toLowerCase()));
  if (exact) return exact;
  return keys.find((k) => {
    const low = k.trim().toLowerCase();
    return partialCandidates.some((cand) => low.includes(cand));
  });
}

function formatBatchTimestamp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SheetImporterModal({
  cycles,
  defaultCycleId,
  preferredDateFormat,
  importBatches,
  onClose,
  onImportEntries,
  onImportMatrix,
  onUndoBatch,
}: SheetImporterModalProps) {
  const [target, setTarget] = useState<'entries' | 'matrix'>('entries');
  const [cycleId, setCycleId] = useState<number>(defaultCycleId || cycles[0]?.id || 0);
  const [fileName, setFileName] = useState('');
  const [dateOrder, setDateOrder] = useState<DateOrderMode>('AUTO');
  const [inferredOrder, setInferredOrder] = useState<'DMY' | 'MDY'>('DMY');
  const [previewEntries, setPreviewEntries] = useState<ParsedPreviewEntry[]>([]);
  const [previewMatrix, setPreviewMatrix] = useState<{
    months: string[];
    rows: Array<{ name: string; plannedValue: number; checks: Record<string, boolean> }>;
  }>({ months: [], rows: [] });
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();
  const [importing, setImporting] = useState(false);
  const [undoingBatchId, setUndoingBatchId] = useState<number | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const importInFlightRef = useRef(false);
  const undoInFlightRef = useRef(false);

  const selectedCycleStartDate = useMemo(() => {
    const found = cycles.find((c) => c.id === cycleId) || cycles[0];
    return found?.startDate || new Date().toISOString().slice(0, 10);
  }, [cycles, cycleId]);

  const effectiveOrder: 'DMY' | 'MDY' =
    dateOrder === 'AUTO' ? inferredOrder : dateOrder;

  // Re-evaluate parsed dates smoothly whenever the user changes Date Order or target Cycle
  useEffect(() => {
    setPreviewEntries((prev) => {
      if (prev.length === 0) return prev;
      return prev.map((row) => {
        if (row.manualDateEdited) return row;
        const primary = parseSpreadsheetDate(row.rawDateValue, effectiveOrder);
        const backup =
          !primary.isoDate && row.formattedDateValue
            ? parseSpreadsheetDate(row.formattedDateValue, effectiveOrder)
            : null;
        const resolvedIso = primary.isoDate || backup?.isoDate || null;
        const rawLabel =
          row.formattedDateValue ||
          primary.rawLabel ||
          backup?.rawLabel ||
          '';

        return {
          ...row,
          date: resolvedIso || selectedCycleStartDate,
          rawDateLabel: rawLabel,
          dateUnrecognized: !resolvedIso,
        };
      });
    });
  }, [effectiveOrder, selectedCycleStartDate]);

  const unrecognizedCount = useMemo(
    () => previewEntries.filter((r) => r.dateUnrecognized).length,
    [previewEntries]
  );

  const handleFileChange = async (file: File | undefined) => {
    if (!file || importing) return;
    setError(null);
    if (file.size > MAX_SPREADSHEET_BYTES) {
      setError('Spreadsheet file is too large (maximum 5 MB).');
      return;
    }
    setFileName(file.name);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', cellDates: false });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, {
        header: 1,
        raw: true,
        defval: '',
      });
      if (rawRows.length > MAX_PARSED_ROWS + 50) {
        setError(`Spreadsheet exceeds maximum limit of ${MAX_PARSED_ROWS} rows.`);
        return;
      }
      const formattedMatrixRows = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, {
        header: 1,
        raw: false,
        defval: '',
      });

      // Detect To-Do Matrix format (like BK_EXPENSES.ods Fixed Expenses sheet)
      const headerRowIdx = rawRows.findIndex(
        (r) =>
          Array.isArray(r) &&
          r.some((c) => String(c).trim().toLowerCase() === 'item') &&
          r.some((c) => String(c).trim().toLowerCase() === 'value')
      );

      if (headerRowIdx >= 0) {
        const subRow = rawRows[headerRowIdx + 1] || [];
        const subFormatted = formattedMatrixRows[headerRowIdx + 1] || [];
        const months: string[] = [];
        const monthColIndexes: number[] = [];

        subRow.forEach((cell, colIdx) => {
          const normalized = normalizeMatrixMonthHeader(cell);
          const formattedFallback = normalizeMatrixMonthHeader(subFormatted[colIdx]);
          const txt = normalized || formattedFallback;
          if (
            txt &&
            colIdx >= 2 &&
            !txt.toLowerCase().includes('total') &&
            !DISALLOWED_KEYS.has(txt)
          ) {
            months.push(txt);
            monthColIndexes.push(colIdx);
          }
        });

        const parsedMatrixRows: Array<{
          name: string;
          plannedValue: number;
          checks: Record<string, boolean>;
        }> = [];

        const rowLimit = Math.min(rawRows.length, headerRowIdx + 2 + MAX_PARSED_ROWS);
        for (let r = headerRowIdx + 2; r < rowLimit; r++) {
          const row = rawRows[r];
          if (!Array.isArray(row)) continue;
          const itemName = String(row[0] || '').trim();
          if (!itemName || itemName.toLowerCase().startsWith('total')) continue;
          const plannedValue = parseNumeric(row[1]);
          if (!Number.isFinite(plannedValue) || plannedValue <= 0) continue;
          const checks: Record<string, boolean> = {};
          monthColIndexes.forEach((colIdx, mIdx) => {
            const monthKey = months[mIdx];
            if (!monthKey || DISALLOWED_KEYS.has(monthKey)) return;
            const rawCell = row[colIdx];
            const rawStr = String(rawCell ?? '').trim().toLowerCase();
            checks[monthKey] =
              rawCell === true ||
              rawCell === 1 ||
              rawStr === 'true' ||
              rawStr === '1' ||
              rawStr === 'yes' ||
              rawStr === 'paid';
          });
          parsedMatrixRows.push({ name: itemName, plannedValue, checks });
        }

        if (parsedMatrixRows.length > 0 && months.length > 0) {
          setTarget('matrix');
          setPreviewMatrix({ months, rows: parsedMatrixRows });
          setPreviewEntries([]);
          return;
        }
      }

      // Standard tabular Ledger Entries parsing
      const rawJsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
        raw: true,
        defval: '',
      });
      const formattedJsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, {
        raw: false,
        defval: '',
      });

      const firstKeys = rawJsonRows[0] ? Object.keys(rawJsonRows[0]) : [];
      const dateColKey = findColumnKey(
        firstKeys,
        ['date', 'transaction date', 'entry date', 'dt', 'day'],
        ['date', 'day']
      );
      const nameColKey = findColumnKey(
        firstKeys,
        ['name', 'item', 'description', 'title'],
        ['name', 'item', 'description', 'title']
      );
      const valueColKey = findColumnKey(
        firstKeys,
        ['value', 'amount', 'price', 'cost', 'total'],
        ['value', 'amount', 'price', 'cost']
      );
      const typeColKey = findColumnKey(
        firstKeys,
        ['type', 'category', 'type name'],
        ['type', 'category']
      );
      const noteColKey = findColumnKey(
        firstKeys,
        ['note', 'memo', 'remark', 'notes', 'remarks'],
        ['note', 'memo', 'remark']
      );
      const kindColKey = findColumnKey(
        firstKeys,
        ['kind', 'nature', 'entry kind'],
        ['kind', 'nature']
      );

      // Infer column-wide DMY vs MDY from string date samples
      const rawDateSamples = rawJsonRows.map((row, idx) => {
        if (!dateColKey) return '';
        const rv = row[dateColKey];
        if (typeof rv === 'string' && rv.trim()) return rv;
        return String(formattedJsonRows[idx]?.[dateColKey] ?? '');
      });
      const inferred = inferColumnDateOrder(rawDateSamples, preferredDateFormat);
      setInferredOrder(inferred);
      const activeOrder: 'DMY' | 'MDY' =
        dateOrder === 'AUTO' ? inferred : dateOrder;

      const parsedEntries: ParsedPreviewEntry[] = [];
      const maxEntries = Math.min(rawJsonRows.length, MAX_PARSED_ROWS);
      for (let i = 0; i < maxEntries; i++) {
        const row = rawJsonRows[i];
        const fRow = formattedJsonRows[i] || {};

        const name = String(nameColKey ? row[nameColKey] ?? '' : '').trim();
        const val = parseNumeric(valueColKey ? row[valueColKey] : '');
        if (!name || !Number.isFinite(val) || val <= 0) continue;

        const rawDateValue = dateColKey ? row[dateColKey] : '';
        const formattedDateValue = dateColKey
          ? String(fRow[dateColKey] ?? '').trim()
          : '';

        const primary = parseSpreadsheetDate(rawDateValue, activeOrder);
        const backup =
          !primary.isoDate && formattedDateValue
            ? parseSpreadsheetDate(formattedDateValue, activeOrder)
            : null;
        const resolvedIso = primary.isoDate || backup?.isoDate || null;
        const rawDateLabel =
          formattedDateValue ||
          primary.rawLabel ||
          backup?.rawLabel ||
          '';

        const typeName = String(typeColKey ? row[typeColKey] ?? '' : '').trim();
        const note = String(noteColKey ? row[noteColKey] ?? '' : '').trim();
        const kindHint = String(kindColKey ? row[kindColKey] ?? '' : '')
          .trim()
          .toUpperCase();

        parsedEntries.push({
          date: resolvedIso || selectedCycleStartDate,
          rawDateValue,
          formattedDateValue,
          rawDateLabel,
          dateUnrecognized: !resolvedIso,
          name,
          value: val,
          typeName: typeName || undefined,
          entryKind: ['INCOME', 'EXPENSE', 'SAVINGS'].includes(kindHint)
            ? kindHint
            : undefined,
          note,
        });
      }

      if (parsedEntries.length === 0) {
        setError(
          'Could not detect valid rows. Ensure columns include Name/Item and Value/Amount.'
        );
      } else {
        setTarget('entries');
        setPreviewEntries(parsedEntries);
        setPreviewMatrix({ months: [], rows: [] });
      }
    } catch {
      setError('Failed to parse file. Please upload a valid .csv, .xlsx, or .ods workbook.');
    }
  };

  const handleRowDateChange = (index: number, nextDate: string) => {
    setPreviewEntries((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? {
              ...item,
              date: nextDate,
              dateUnrecognized: !/^\d{4}-\d{2}-\d{2}$/.test(nextDate),
              manualDateEdited: true,
            }
          : item
      )
    );
  };

  const handleConfirmImport = async () => {
    if (importing || importInFlightRef.current) return;
    importInFlightRef.current = true;
    setImporting(true);
    setError(null);
    try {
      if (target === 'matrix' && previewMatrix.rows.length > 0) {
        await onImportMatrix(
          previewMatrix.months,
          previewMatrix.rows,
          fileName || 'Matrix Import'
        );
      } else if (target === 'entries' && previewEntries.length > 0 && cycleId) {
        await onImportEntries(
          cycleId,
          previewEntries.map((r) => ({
            date: r.date,
            name: r.name,
            value: r.value,
            typeName: r.typeName,
            entryKind: r.entryKind,
            note: r.note,
          })),
          fileName || 'Ledger Import'
        );
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed. Please try again.');
    } finally {
      importInFlightRef.current = false;
      setImporting(false);
    }
  };

  const handleUndo = async (batch: ImportBatchItem) => {
    if (undoInFlightRef.current || undoingBatchId !== null) return;
    const ok = await confirm({
      title: 'Undo Spreadsheet Import?',
      description: `Revert "${batch.fileName}" (${batch.summary})? All imported rows from this batch will be removed.`,
      confirmText: 'Undo Import',
      tone: 'warning',
    });
    if (!ok) return;
    undoInFlightRef.current = true;
    setUndoingBatchId(batch.id);
    setError(null);
    try {
      await onUndoBatch(batch.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to undo import batch.');
    } finally {
      undoInFlightRef.current = false;
      setUndoingBatchId(null);
    }
  };

  const recentBatches = importBatches.slice(0, 6);
  const activeBatchCount = recentBatches.filter(
    (b) => !b.isUndone && isImportUndoAvailable(b.createdAt),
  ).length;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ duration: 0.2, ease: FINPULSE_EASE }}
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto overflow-x-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-4 shadow-xl"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-500 shrink-0" />
            <h3 className="font-display text-base font-semibold">
              Import CSV / XLSX / ODS Sheet
            </h3>
          </div>
          <div className="flex items-center gap-2">
            {recentBatches.length > 0 && (
              <button
                type="button"
                onClick={() => setHistoryOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <History className="w-3.5 h-3.5" />
                <span>
                  Recent Imports{activeBatchCount > 0 ? ` (${activeBatchCount})` : ''}
                </span>
              </button>
            )}
            <button
              type="button"
              disabled={importing}
              onClick={onClose}
              aria-label="Close importer"
              className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer disabled:opacity-40"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {historyOpen && recentBatches.length > 0 && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18, ease: FINPULSE_EASE }}
              className="overflow-hidden"
            >
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <span>Recent Sheet Imports (Undo within {IMPORT_UNDO_WINDOW_DAYS} days)</span>
                  <span className="text-[11px] font-normal text-slate-500">
                    Removes imported rows safely
                  </span>
                </div>
                <div className="divide-y divide-slate-200/70 dark:divide-slate-800 max-h-44 overflow-y-auto">
                  {recentBatches.map((batch) => {
                    const canUndo = !batch.isUndone && isImportUndoAvailable(batch.createdAt);
                    return (
                    <div
                      key={batch.id}
                      className="py-2 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-800 dark:text-slate-100 truncate">
                          {batch.fileName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {batch.summary} · {formatBatchTimestamp(batch.createdAt)}
                        </div>
                      </div>
                      {batch.isUndone ? (
                        <span className="text-[11px] font-medium text-slate-400 shrink-0">
                          Undone
                        </span>
                      ) : !canUndo ? (
                        <span className="text-[11px] font-medium text-slate-400 shrink-0">
                          Expired
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={undoingBatchId !== null || importing}
                          onClick={() => handleUndo(batch)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 text-[11px] font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0"
                        >
                          <RotateCcw className={`w-3 h-3 ${undoingBatchId === batch.id ? 'animate-spin' : ''}`} />
                          <span>
                            {undoingBatchId === batch.id ? 'Undoing...' : 'Undo'}
                          </span>
                        </button>
                      )}
                    </div>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <label className={`block p-5 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 transition-colors text-center space-y-1.5 ${importing ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
          <Upload className="w-6 h-6 mx-auto text-slate-400" />
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {fileName ? `Selected: ${fileName}` : 'Choose a .csv, .xlsx, or .ods spreadsheet'}
          </div>
          <div className="text-[11px] text-slate-500">
            Supports Excel serial dates, text dates (e.g. 23-Nov-2026), DMY/MDY formats, and Fixed To-Do matrices
          </div>
          <input
            type="file"
            disabled={importing}
            accept=".csv,.xlsx,.xls,.ods"
            onChange={(e) => handleFileChange(e.target.files?.[0])}
            className="hidden"
          />
        </label>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {target === 'entries' && previewEntries.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium">
                Detected {previewEntries.length} ledger transactions
              </span>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto min-w-0 max-w-full">
                <label className="inline-flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 max-w-full min-w-0">
                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                  <span>Date Order:</span>
                  <select
                    value={dateOrder}
                    onChange={(e) => setDateOrder(e.target.value as DateOrderMode)}
                    aria-label="Spreadsheet date order"
                    className="max-w-full min-w-0 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-200"
                  >
                    <option value="AUTO">Auto ({inferredOrder})</option>
                    <option value="DMY">DD/MM/YYYY (Day First)</option>
                    <option value="MDY">MM/DD/YYYY (Month First)</option>
                  </select>
                </label>
                <select
                  value={cycleId}
                  onChange={(e) => setCycleId(Number(e.target.value))}
                  aria-label="Target billing cycle"
                  className="w-full sm:w-auto max-w-full min-w-0 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs"
                >
                  {cycles.map((c) => (
                    <option key={c.id} value={c.id}>
                      Import into: {c.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {unrecognizedCount > 0 && (
              <div className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <span>
                  {unrecognizedCount} row{unrecognizedCount === 1 ? '' : 's'} had unrecognized date text
                  (defaulted to cycle start date). Switch <strong>Date Order</strong> above or adjust any highlighted date below before importing.
                </span>
              </div>
            )}

            <div className="max-h-60 overflow-y-auto overflow-x-hidden rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {previewEntries.slice(0, 100).map((r, i) => (
                <div
                  key={i}
                  className="px-3 py-2 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 min-w-0"
                >
                  <div className="flex items-center gap-2 w-full sm:w-auto min-w-0 max-w-full">
                    <input
                      type="date"
                      value={r.date}
                      onChange={(e) => handleRowDateChange(i, e.target.value)}
                      aria-label={`Date for ${r.name}`}
                      className={`w-full sm:w-36 max-w-full min-w-0 px-2.5 py-1.5 sm:px-2 sm:py-1 rounded-md border text-[11px] sm:font-mono bg-slate-50 dark:bg-slate-900 ${
                        r.dateUnrecognized
                          ? 'border-amber-500 text-amber-700 dark:text-amber-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                      }`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-slate-800 dark:text-slate-100">
                      {r.name}
                    </div>
                    <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                      {r.typeName || 'Auto category'}
                      {r.rawDateLabel && r.rawDateLabel !== r.date
                        ? ` · Sheet: "${r.rawDateLabel}"`
                        : ''}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums font-medium shrink-0">
                    {r.value}
                  </span>
                </div>
              ))}
              {previewEntries.length > 100 && (
                <div className="px-3 py-2 text-[11px] text-slate-500 text-center bg-slate-50 dark:bg-slate-900/50">
                  Showing first 100 of {previewEntries.length} rows — all {previewEntries.length} rows will be imported.
                </div>
              )}
            </div>
          </div>
        )}

        {target === 'matrix' && previewMatrix.rows.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-medium">
              Detected To-Do Matrix: {previewMatrix.rows.length} recurring items across{' '}
              {previewMatrix.months.join(', ')}
            </div>
            <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {previewMatrix.rows.map((r, i) => (
                <div key={i} className="px-3 py-2 flex justify-between">
                  <span>{r.name}</span>
                  <span className="font-mono tabular-nums">{r.plannedValue}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={importing}
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={
              importing ||
              (target === 'entries' && previewEntries.length === 0) ||
              (target === 'matrix' && previewMatrix.rows.length === 0)
            }
            onClick={handleConfirmImport}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            {importing && (
              <span className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
            )}
            <span>{importing ? 'Importing...' : 'Confirm Import'}</span>
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
