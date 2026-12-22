import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { useMemo, useState } from 'react';

export type SortDirection = 'asc' | 'desc';

export type SortValue = string | number | boolean | null | undefined;

export function useTableSort<T, K extends string>(
  rows: T[],
  accessors: Record<K, (row: T) => SortValue>,
  initialKey?: NoInfer<K>,
  initialDir: SortDirection = 'asc'
) {
  const [sortKey, setSortKey] = useState<K | null>(initialKey ?? null);
  const [sortDir, setSortDir] = useState<SortDirection>(initialDir);

  const toggleSort = (key: K) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const sortedRows = useMemo(() => {
    if (!sortKey) return rows;
    const getter = accessors[sortKey];
    if (!getter) return rows;

    const factor = sortDir === 'asc' ? 1 : -1;

    return [...rows].sort((a, b) => {
      const va = getter(a);
      const vb = getter(b);

      const aMissing = va === null || va === undefined || va === '';
      const bMissing = vb === null || vb === undefined || vb === '';
      if (aMissing && bMissing) return 0;
      if (aMissing) return 1;
      if (bMissing) return -1;

      if (typeof va === 'number' && typeof vb === 'number') {
        return (va - vb) * factor;
      }

      if (typeof va === 'boolean' && typeof vb === 'boolean') {
        return (Number(va) - Number(vb)) * factor;
      }

      return (
        String(va).localeCompare(String(vb), undefined, {
          numeric: true,
          sensitivity: 'base',
        }) * factor
      );
    });
  }, [rows, accessors, sortKey, sortDir]);

  const resetSort = (nextKey: K | null = initialKey ?? null, nextDir: SortDirection = initialDir) => {
    setSortKey(nextKey);
    setSortDir(nextDir);
  };

  return {
    sortedRows,
    sortKey,
    sortDir,
    toggleSort,
    resetSort,
  };
}

interface SortButtonProps {
  label: string;
  active: boolean;
  direction: SortDirection;
  onClick: () => void;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

export function SortButton({
  label,
  active,
  direction,
  onClick,
  align = 'left',
  className = '',
}: SortButtonProps) {
  const alignClass =
    align === 'right'
      ? 'justify-end ml-auto'
      : align === 'center'
        ? 'justify-center mx-auto'
        : 'justify-start';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 font-medium transition-colors cursor-pointer select-none whitespace-nowrap ${alignClass} ${
        active
          ? 'text-slate-900 dark:text-white'
          : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
      } ${className}`}
    >
      <span>{label}</span>
      {active ? (
        direction === 'asc' ? (
          <ArrowUp className="w-3 h-3 shrink-0 text-emerald-500" />
        ) : (
          <ArrowDown className="w-3 h-3 shrink-0 text-emerald-500" />
        )
      ) : (
        <ArrowUpDown className="w-3 h-3 shrink-0 opacity-45" />
      )}
    </button>
  );
}
