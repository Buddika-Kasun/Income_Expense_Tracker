import { motion } from 'motion/react';
import { FileSpreadsheet, Upload, X } from 'lucide-react';
import { useState } from 'react';
import * as XLSX from 'xlsx';
import { BillingCycleItem } from '../shared/types';

interface SheetImporterModalProps {
  cycles: BillingCycleItem[];
  defaultCycleId: number | null;
  onClose: () => void;
  onImportEntries: (
    cycleId: number,
    rows: Array<{ date: string; name: string; value: number; typeName?: string; entryKind?: string; note?: string }>
  ) => Promise<void>;
  onImportMatrix: (
    months: string[],
    matrixRows: Array<{ name: string; plannedValue: number; checks: Record<string, boolean> }>
  ) => Promise<void>;
}

function parseNumeric(val: unknown): number {
  if (typeof val === 'number') return val;
  if (typeof val !== 'string') return NaN;
  const cleaned = val.replace(/[^0-9.-]/g, '');
  return Number(cleaned);
}

export function SheetImporterModal({
  cycles,
  defaultCycleId,
  onClose,
  onImportEntries,
  onImportMatrix,
}: SheetImporterModalProps) {
  const [target, setTarget] = useState<'entries' | 'matrix'>('entries');
  const [cycleId, setCycleId] = useState<number>(defaultCycleId || cycles[0]?.id || 0);
  const [fileName, setFileName] = useState('');
  const [previewEntries, setPreviewEntries] = useState<
    Array<{ date: string; name: string; value: number; typeName?: string; entryKind?: string; note?: string }>
  >([]);
  const [previewMatrix, setPreviewMatrix] = useState<{
    months: string[];
    rows: Array<{ name: string; plannedValue: number; checks: Record<string, boolean> }>;
  }>({ months: [], rows: [] });
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setFileName(file.name);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rawRows = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, { header: 1, defval: '' });

      // Detect To-Do Matrix format (like BK_EXPENSES.ods Fixed Expenses sheet)
      const headerRowIdx = rawRows.findIndex(
        (r) =>
          Array.isArray(r) &&
          r.some((c) => String(c).trim().toLowerCase() === 'item') &&
          r.some((c) => String(c).trim().toLowerCase() === 'value')
      );

      if (headerRowIdx >= 0) {
        const subRow = rawRows[headerRowIdx + 1] || [];
        const months: string[] = [];
        const monthColIndexes: number[] = [];
        subRow.forEach((cell, colIdx) => {
          const txt = String(cell).trim();
          if (txt && colIdx >= 2 && !txt.toLowerCase().includes('total')) {
            months.push(txt);
            monthColIndexes.push(colIdx);
          }
        });

        const parsedMatrixRows: Array<{
          name: string;
          plannedValue: number;
          checks: Record<string, boolean>;
        }> = [];

        for (let r = headerRowIdx + 2; r < rawRows.length; r++) {
          const row = rawRows[r];
          if (!Array.isArray(row)) continue;
          const itemName = String(row[0] || '').trim();
          if (!itemName || itemName.toLowerCase().startsWith('total')) continue;
          const plannedValue = parseNumeric(row[1]);
          if (!Number.isFinite(plannedValue) || plannedValue <= 0) continue;
          const checks: Record<string, boolean> = {};
          monthColIndexes.forEach((colIdx, mIdx) => {
            const raw = String(row[colIdx] || '').trim().toLowerCase();
            checks[months[mIdx]] = raw === 'true' || raw === '1' || raw === 'yes' || raw === 'paid';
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
      const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });
      const parsedEntries: typeof previewEntries = [];
      for (const row of jsonRows) {
        const keys = Object.keys(row);
        const findVal = (candidates: string[]) => {
          const k = keys.find((key) =>
            candidates.some((cand) => key.toLowerCase().includes(cand))
          );
          return k ? row[k] : '';
        };
        const name = String(findVal(['name', 'item', 'description', 'title']) || '').trim();
        const val = parseNumeric(findVal(['value', 'amount', 'price', 'cost']));
        const rawDate = String(findVal(['date', 'day']) || '').trim();
        const typeName = String(findVal(['type', 'category']) || '').trim();
        const note = String(findVal(['note', 'memo', 'remark']) || '').trim();
        const kindHint = String(findVal(['kind', 'nature']) || '').trim().toUpperCase();

        if (!name || !Number.isFinite(val) || val <= 0) continue;
        const isoDate = /^\d{4}-\d{2}-\d{2}/.test(rawDate)
          ? rawDate.slice(0, 10)
          : new Date().toISOString().slice(0, 10);

        parsedEntries.push({
          date: isoDate,
          name,
          value: val,
          typeName: typeName || undefined,
          entryKind: ['INCOME', 'EXPENSE', 'SAVINGS'].includes(kindHint) ? kindHint : undefined,
          note,
        });
      }

      if (parsedEntries.length === 0) {
        setError('Could not detect valid rows. Ensure columns include Name/Item and Value/Amount.');
      } else {
        setTarget('entries');
        setPreviewEntries(parsedEntries);
        setPreviewMatrix({ months: [], rows: [] });
      }
    } catch {
      setError('Failed to parse file. Please upload a valid .csv, .xlsx, or .ods workbook.');
    }
  };

  const handleConfirmImport = async () => {
    setImporting(true);
    try {
      if (target === 'matrix' && previewMatrix.rows.length > 0) {
        await onImportMatrix(previewMatrix.months, previewMatrix.rows);
      } else if (target === 'entries' && previewEntries.length > 0 && cycleId) {
        await onImportEntries(cycleId, previewEntries);
      }
      onClose();
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4 shadow-xl"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
            <h3 className="font-display text-base font-semibold">Import CSV / XLSX / ODS Sheet</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close importer"
            className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <label className="block p-6 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 transition-colors text-center cursor-pointer space-y-2">
          <Upload className="w-6 h-6 mx-auto text-slate-400" />
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
            {fileName ? `Selected: ${fileName}` : 'Choose a .csv, .xlsx, or .ods spreadsheet'}
          </div>
          <div className="text-[11px] text-slate-500">
            Auto-detects Fixed Expenses To-Do matrices or transaction ledger tables
          </div>
          <input
            type="file"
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
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium">
                Detected {previewEntries.length} ledger transactions
              </span>
              <select
                value={cycleId}
                onChange={(e) => setCycleId(Number(e.target.value))}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs"
              >
                {cycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    Import into: {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {previewEntries.slice(0, 8).map((r, i) => (
                <div key={i} className="px-3 py-2 flex justify-between">
                  <span className="truncate pr-2">
                    {r.date} · {r.name}
                  </span>
                  <span className="font-mono tabular-nums">{r.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {target === 'matrix' && previewMatrix.rows.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-medium">
              Detected To-Do Matrix: {previewMatrix.rows.length} recurring items across{' '}
              {previewMatrix.months.join(', ')}
            </div>
            <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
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
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium cursor-pointer"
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
            className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            {importing ? 'Importing...' : 'Confirm Import'}
          </button>
        </div>
      </motion.div>
    </div>
  );
}
