import * as XLSX from 'xlsx';

export type DateOrderMode = 'AUTO' | 'DMY' | 'MDY';

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function isValidYmd(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function formatYmd(year: number, month: number, day: number): string | null {
  if (!isValidYmd(year, month, day)) return null;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function expandTwoDigitYear(yy: number): number {
  return yy >= 70 ? 1900 + yy : 2000 + yy;
}

/**
 * Infers whether numeric slash/dash dates across a column are DMY (dd/mm/yyyy)
 * or MDY (mm/dd/yyyy) by inspecting values where one component exceeds 12.
 */
export function inferColumnDateOrder(
  rawValues: unknown[],
  preferredDateFormat?: string
): 'DMY' | 'MDY' {
  let dmyScore = 0;
  let mdyScore = 0;

  for (const raw of rawValues) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim().replace(/\s+\d{1,2}:\d{2}(:\d{2})?.*$/, '');
    const m = trimmed.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})$/);
    if (!m) continue;
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a > 12 && b <= 12) dmyScore += 1;
    else if (b > 12 && a <= 12) mdyScore += 1;
  }

  if (dmyScore > mdyScore) return 'DMY';
  if (mdyScore > dmyScore) return 'MDY';

  if (preferredDateFormat === 'MMM d, yyyy') return 'MDY';
  return 'DMY';
}

/**
 * Parses Excel serial numbers, Date objects, ISO strings, text month formats
 * (e.g. "2026-Nov-23", "23-Nov-2026", "Nov 23, 2026"), and numeric DMY/MDY/YMD
 * formats into canonical YYYY-MM-DD without local timezone shift bugs.
 */
export function parseSpreadsheetDate(
  raw: unknown,
  orderHint: 'DMY' | 'MDY' = 'DMY'
): { isoDate: string | null; rawLabel: string } {
  if (raw === null || raw === undefined || raw === '') {
    return { isoDate: null, rawLabel: '' };
  }

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const iso = formatYmd(raw.getFullYear(), raw.getMonth() + 1, raw.getDate());
    return { isoDate: iso, rawLabel: iso || raw.toDateString() };
  }

  // Excel serial number (e.g., 46356 or 46356.75)
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw >= 1 && raw <= 2958465) {
      const parsed = XLSX.SSF.parse_date_code(raw);
      if (parsed && parsed.y && parsed.m && parsed.d) {
        const iso = formatYmd(parsed.y, parsed.m, parsed.d);
        if (iso) return { isoDate: iso, rawLabel: iso };
      }
    }
    const asInt = Math.trunc(raw);
    const compact = String(asInt);
    if (/^\d{8}$/.test(compact)) {
      const iso = formatYmd(
        Number(compact.slice(0, 4)),
        Number(compact.slice(4, 6)),
        Number(compact.slice(6, 8))
      );
      if (iso) return { isoDate: iso, rawLabel: compact };
    }
    return { isoDate: null, rawLabel: String(raw) };
  }

  const text = String(raw).trim();
  if (!text) return { isoDate: null, rawLabel: '' };

  // Numeric string representing an Excel serial date (e.g., "46356" or "46356.25")
  if (/^\d{4,6}(\.\d+)?$/.test(text)) {
    const num = Number(text);
    if (num >= 20000 && num <= 2958465) {
      const parsed = XLSX.SSF.parse_date_code(num);
      if (parsed && parsed.y && parsed.m && parsed.d) {
        const iso = formatYmd(parsed.y, parsed.m, parsed.d);
        if (iso) return { isoDate: iso, rawLabel: iso };
      }
    }
  }

  // Compact YYYYMMDD (e.g., "20261204")
  if (/^\d{8}$/.test(text)) {
    const iso = formatYmd(
      Number(text.slice(0, 4)),
      Number(text.slice(4, 6)),
      Number(text.slice(6, 8))
    );
    if (iso) return { isoDate: iso, rawLabel: text };
  }

  // Strip trailing time component if present (e.g. "2026-12-04T10:30:00Z" or "04/12/2026 14:20")
  const cleaned = text
    .replace(/[T ]\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?(\s*(AM|PM))?(\s*(Z|[+-]\d{2}:?\d{2}))?$/i, '')
    .trim();

  // 1. YYYY-MM-DD, YYYY/MM/DD, YYYY.MM.DD (supports 1-digit month/day)
  let m = cleaned.match(/^(\d{4})[/.\-](\d{1,2})[/.\-](\d{1,2})$/);
  if (m) {
    const iso = formatYmd(Number(m[1]), Number(m[2]), Number(m[3]));
    if (iso) return { isoDate: iso, rawLabel: text };
  }

  // 2. YYYY-MMM-DD or YYYY MMM DD (e.g., "2026-Nov-23", "2026 Dec 4")
  m = cleaned.match(/^(\d{4})[\s/.\-]+([A-Za-z]+)[\s/.\-]+(\d{1,2})$/);
  if (m) {
    const month = MONTH_MAP[m[2].toLowerCase()];
    if (month) {
      const iso = formatYmd(Number(m[1]), month, Number(m[3]));
      if (iso) return { isoDate: iso, rawLabel: text };
    }
  }

  // 3. DD-MMM-YYYY or D MMM YY (e.g., "23-Nov-2026", "4 Dec 26", "04-Dec-2026")
  m = cleaned.match(/^(\d{1,2})[\s/.\-,]+([A-Za-z]+)[\s/.\-,]+(\d{2,4})$/);
  if (m) {
    const month = MONTH_MAP[m[2].toLowerCase()];
    if (month) {
      const rawYear = Number(m[3]);
      const year = m[3].length === 2 ? expandTwoDigitYear(rawYear) : rawYear;
      const iso = formatYmd(year, month, Number(m[1]));
      if (iso) return { isoDate: iso, rawLabel: text };
    }
  }

  // 4. MMM DD, YYYY or MMMM DD YYYY (e.g., "Nov 23, 2026", "December 4, 2026", "Nov-23-2026")
  m = cleaned.match(/^([A-Za-z]+)[\s/.\-,]+(\d{1,2})(?:st|nd|rd|th)?[\s/.\-,]+(\d{2,4})$/i);
  if (m) {
    const month = MONTH_MAP[m[1].toLowerCase()];
    if (month) {
      const rawYear = Number(m[3]);
      const year = m[3].length === 2 ? expandTwoDigitYear(rawYear) : rawYear;
      const iso = formatYmd(year, month, Number(m[2]));
      if (iso) return { isoDate: iso, rawLabel: text };
    }
  }

  // 5. Numeric DD/MM/YYYY or MM/DD/YYYY (supports '-', '/', '.', and 2- or 4-digit years)
  m = cleaned.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})$/);
  if (m) {
    const first = Number(m[1]);
    const second = Number(m[2]);
    const rawYear = Number(m[3]);
    const year = m[3].length === 2 ? expandTwoDigitYear(rawYear) : rawYear;

    // Resolve unambiguously when one exceeds 12; otherwise honor column/user orderHint
    if (first > 12 && second <= 12) {
      const iso = formatYmd(year, second, first);
      if (iso) return { isoDate: iso, rawLabel: text };
    } else if (second > 12 && first <= 12) {
      const iso = formatYmd(year, first, second);
      if (iso) return { isoDate: iso, rawLabel: text };
    } else if (orderHint === 'MDY') {
      const iso = formatYmd(year, first, second) || formatYmd(year, second, first);
      if (iso) return { isoDate: iso, rawLabel: text };
    } else {
      const iso = formatYmd(year, second, first) || formatYmd(year, first, second);
      if (iso) return { isoDate: iso, rawLabel: text };
    }
  }

  // 6. Fallback to JS Date.parse for exotic valid English strings
  const ms = Date.parse(text);
  if (!Number.isNaN(ms)) {
    const dt = new Date(ms);
    const iso = formatYmd(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
    if (iso) return { isoDate: iso, rawLabel: text };
  }

  return { isoDate: null, rawLabel: text };
}

/**
 * Formats a Matrix month header cell (including Excel serial numbers or "Nov-26" / "2026-11")
 * into FinPulse's canonical "MMM -yyyy" matrix key when recognizable.
 */
export function normalizeMatrixMonthHeader(cell: unknown): string {
  if (typeof cell === 'number' && Number.isFinite(cell) && cell >= 20000 && cell <= 2958465) {
    const parsed = XLSX.SSF.parse_date_code(cell);
    if (parsed && parsed.y && parsed.m >= 1 && parsed.m <= 12) {
      return `${SHORT_MONTHS[parsed.m - 1]} -${parsed.y}`;
    }
  }
  const text = String(cell ?? '').trim();
  if (!text) return '';

  // Match "Nov-2026", "Nov -2026", "Nov 2026", "Nov-26"
  const m1 = text.match(/^([A-Za-z]+)[\s\-/]+(\d{2,4})$/);
  if (m1) {
    const monthNum = MONTH_MAP[m1[1].toLowerCase()];
    if (monthNum) {
      const yr = m1[2].length === 2 ? expandTwoDigitYear(Number(m1[2])) : Number(m1[2]);
      return `${SHORT_MONTHS[monthNum - 1]} -${yr}`;
    }
  }

  // Match "2026-11" or "11/2026"
  const m2 = text.match(/^(\d{4})[\-/](\d{1,2})$/);
  if (m2) {
    const mIdx = Number(m2[2]);
    if (mIdx >= 1 && mIdx <= 12) {
      return `${SHORT_MONTHS[mIdx - 1]} -${m2[1]}`;
    }
  }
  const m3 = text.match(/^(\d{1,2})[\-/](\d{4})$/);
  if (m3) {
    const mIdx = Number(m3[1]);
    if (mIdx >= 1 && mIdx <= 12) {
      return `${SHORT_MONTHS[mIdx - 1]} -${m3[2]}`;
    }
  }

  return text;
}
