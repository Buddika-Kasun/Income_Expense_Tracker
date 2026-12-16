import { AnimatePresence, motion } from 'motion/react';
import { CalendarCheck2, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatDisplayDate } from '../lib/formatters';
import { FINPULSE_EASE } from '../lib/motion';
import { BillingCycleItem, CycleEntryItem, UserPreferences } from '../shared/types';

export interface GoodDayGroup {
  label: string;
  dates: string[];
}

interface GoodDaysPopoverProps {
  open: boolean;
  anchorEl: HTMLElement | null;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  dates?: string[];
  groups?: GoodDayGroup[];
  preferences: UserPreferences;
}

function parseUtcIso(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y || 1970, (m || 1) - 1, d || 1);
}

function toUtcIso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function addOneMonthFallback(startIso: string): string {
  const [y, m, d] = startIso.split('-').map(Number);
  if (!y || !m || !d) return startIso;
  const ty = y + Math.floor(m / 12);
  const tm = m % 12;
  const maxDay = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return `${ty}-${String(tm + 1).padStart(2, '0')}-${String(Math.min(d, maxDay)).padStart(2, '0')}`;
}

export function getCycleGoodDayDates(
  cycle: BillingCycleItem,
  entries: CycleEntryItem[],
  todayIso: string,
): string[] {
  const startMs = parseUtcIso(cycle.startDate);
  const expectedEnd =
    cycle.expectedEnd && cycle.expectedEnd > cycle.startDate
      ? cycle.expectedEnd
      : cycle.endDate && cycle.endDate > cycle.startDate
        ? cycle.endDate
        : addOneMonthFallback(cycle.startDate);
  const expectedDays = Math.max(
    1,
    Math.floor((parseUtcIso(expectedEnd) - startMs) / 86400000),
  );

  let totalDays: number;
  if (cycle.status === 'CLOSED' && cycle.endDate) {
    const span = Math.max(
      1,
      Math.floor((parseUtcIso(cycle.endDate) - startMs) / 86400000),
    );
    totalDays = Math.min(expectedDays, span);
  } else {
    const effectiveEnd = todayIso < cycle.startDate ? cycle.startDate : todayIso;
    const inclusive = Math.max(
      1,
      Math.floor((parseUtcIso(effectiveEnd) - startMs) / 86400000) + 1,
    );
    totalDays = Math.min(expectedDays, inclusive);
  }

  const expenseDates = new Set<string>();
  for (const e of entries) {
    if (e.cycleId === cycle.id && e.entryKind !== 'INCOME') {
      expenseDates.add(e.date);
    }
  }

  const result: string[] = [];
  for (let offset = 0; offset < totalDays; offset++) {
    const iso = toUtcIso(startMs + offset * 86400000);
    if (!expenseDates.has(iso)) {
      result.push(iso);
    }
  }
  return result;
}

export function GoodDaysPopover({
  open,
  anchorEl,
  onClose,
  title = 'Good Days',
  subtitle = 'Zero-outflow days recorded',
  dates = [],
  groups,
  preferences,
}: GoodDaysPopoverProps) {
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    caretLeft: number;
    placeAbove: boolean;
  }>({
    top: 80,
    left: 16,
    width: 320,
    caretLeft: 160,
    placeAbove: false,
  });

  useLayoutEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const width = Math.min(340, Math.max(240, vw - 24));
      if (!anchorEl) {
        setCoords({
          top: Math.max(24, vh / 2 - 140),
          left: Math.max(12, (vw - width) / 2),
          width,
          caretLeft: width / 2,
          placeAbove: false,
        });
        return;
      }

      const rect = anchorEl.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const left = Math.min(
        Math.max(12, centerX - width / 2),
        Math.max(12, vw - width - 12),
      );
      const caretLeft = Math.min(
        Math.max(18, centerX - left),
        width - 18,
      );

      const spaceBelow = vh - rect.bottom;
      const placeAbove = spaceBelow < 240 && rect.top > 240;
      const top = placeAbove
        ? Math.max(12, rect.top - 10)
        : Math.min(vh - 60, rect.bottom + 10);

      setCoords({ top, left, width, caretLeft, placeAbove });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, anchorEl]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (typeof document === 'undefined') return null;

  const resolvedGroups: GoodDayGroup[] =
    groups && groups.length > 0
      ? groups
      : dates.length > 0
        ? [{ label: '', dates }]
        : [];
  const totalCount = resolvedGroups.reduce((sum, g) => sum + g.dates.length, 0);

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[110]" role="presentation">
          <div
            className="fixed inset-0 bg-black/20 dark:bg-black/35 backdrop-blur-[1px]"
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="false"
            aria-label={`${title} dates`}
            initial={{
              opacity: 0,
              scale: 0.94,
              y: coords.placeAbove ? 6 : -6,
            }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{
              opacity: 0,
              scale: 0.94,
              y: coords.placeAbove ? 6 : -6,
            }}
            transition={{ duration: 0.16, ease: FINPULSE_EASE }}
            style={{
              top: coords.top,
              left: coords.left,
              width: coords.width,
              transform: coords.placeAbove ? 'translateY(-100%)' : undefined,
            }}
            onClick={(e) => e.stopPropagation()}
            className={`fixed rounded-2xl border border-emerald-500/35 dark:border-emerald-500/30 bg-white dark:bg-[#111827] shadow-2xl p-3.5 space-y-2.5 ${
              coords.placeAbove ? '-translate-y-full' : ''
            }`}
          >
            {/* Speech-bubble arrow */}
            <div
              aria-hidden="true"
              style={{ left: coords.caretLeft - 6 }}
              className={`absolute w-3 h-3 rotate-45 bg-white dark:bg-[#111827] border-emerald-500/35 dark:border-emerald-500/30 ${
                coords.placeAbove
                  ? '-bottom-1.5 border-r border-b'
                  : '-top-1.5 border-l border-t'
              }`}
            />

            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <CalendarCheck2 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-xs sm:text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {title}{' '}
                    <span className="font-mono text-emerald-600 dark:text-emerald-400">
                      ({totalCount})
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {subtitle}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Good Days dates popup"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {totalCount === 0 ? (
              <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-xs text-slate-500 dark:text-slate-400 text-center">
                No zero-outflow Good Days recorded yet.
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto pr-0.5 space-y-2.5">
                {resolvedGroups.map((group, gIdx) => (
                  <div key={group.label || gIdx} className="space-y-1.5">
                    {group.label && (
                      <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-between">
                        <span className="truncate">{group.label}</span>
                        <span className="font-mono shrink-0 ml-2">
                          {group.dates.length}d
                        </span>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {group.dates.map((iso) => (
                        <span
                          key={`${group.label}-${iso}`}
                          className="inline-flex items-center px-2 py-1 rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-[11px] font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-300"
                        >
                          {formatDisplayDate(iso, preferences.dateFormat)}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
