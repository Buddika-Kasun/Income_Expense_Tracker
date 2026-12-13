import {
  Briefcase,
  Car,
  CircleDot,
  Coffee,
  Coins,
  CreditCard,
  Flame,
  Gift,
  GraduationCap,
  HandHeart,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  PiggyBank,
  Plane,
  PlusCircle,
  ShieldCheck,
  ShoppingBag,
  ShoppingBasket,
  Sparkles,
  Tag,
  TrendingUp,
  Utensils,
  Wallet,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { UserPreferences } from '../shared/types';

export const TYPE_ICON_MAP: Record<string, LucideIcon> = {
  Briefcase,
  GraduationCap,
  PlusCircle,
  PiggyBank,
  ShoppingBasket,
  Home,
  Car,
  HeartPulse,
  Sparkles,
  Coffee,
  HandHeart,
  Tag,
  Wallet,
  CreditCard,
  Coins,
  TrendingUp,
  ShoppingBag,
  Utensils,
  Plane,
  ShieldCheck,
  Landmark,
  Laptop,
  Gift,
  Zap,
  Flame,
  CircleDot,
};

export const AVAILABLE_ICON_NAMES = Object.keys(TYPE_ICON_MAP);

export const CURATED_COLORS = [
  '#10b981',
  '#06b6d4',
  '#3b82f6',
  '#6366f1',
  '#8b5cf6',
  '#a855f7',
  '#ec4899',
  '#ef4444',
  '#f59e0b',
  '#84cc16',
  '#14b8a6',
  '#64748b',
];

export function getTypeIcon(iconName: string): LucideIcon {
  return TYPE_ICON_MAP[iconName] || CircleDot;
}

export function formatCurrency(
  amount: number,
  prefs: Pick<UserPreferences, 'currencySymbol' | 'currencyPlacement' | 'decimalPlaces'>
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const isNegative = safe < 0;
  const abs = Math.abs(safe);
  const formattedNumber = abs.toLocaleString('en-US', {
    minimumFractionDigits: prefs.decimalPlaces,
    maximumFractionDigits: prefs.decimalPlaces,
  });

  const sign = isNegative ? '-' : '';
  if (prefs.currencyPlacement === 'suffix') {
    return `${sign}${formattedNumber} ${prefs.currencySymbol}`;
  }
  return `${sign}${prefs.currencySymbol} ${formattedNumber}`;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDisplayDate(
  isoDate: string,
  dateFormat: UserPreferences['dateFormat']
): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return isoDate || '';
  const [y, m, d] = isoDate.slice(0, 10).split('-');
  const monthIdx = Math.max(0, Math.min(11, Number(m) - 1));
  const mmm = SHORT_MONTHS[monthIdx];

  switch (dateFormat) {
    case 'dd/MM/yyyy':
      return `${d}/${m}/${y}`;
    case 'yyyy-MM-dd':
      return `${y}-${m}-${d}`;
    case 'MMM d, yyyy':
      return `${mmm} ${Number(d)}, ${y}`;
    case 'yyyy-MMM-dd':
    default:
      return `${y}-${mmm}-${d}`;
  }
}

export function formatMatrixMonthLabel(
  monthKey: string,
  matrixDateFormat: UserPreferences['matrixDateFormat']
): string {
  if (matrixDateFormat !== 'MM/yyyy') return monthKey;
  const match = monthKey.match(/^([A-Za-z]{3})\s*-?\s*(\d{4})$/);
  if (!match) return monthKey;
  const idx = SHORT_MONTHS.findIndex((m) => m.toLowerCase() === match[1].toLowerCase());
  if (idx < 0) return monthKey;
  return `${String(idx + 1).padStart(2, '0')}/${match[2]}`;
}

export interface CountryTimezonePreset {
  country: string;
  timezone: string;
  label: string;
}

export const COUNTRY_TIMEZONE_PRESETS: CountryTimezonePreset[] = [
  { country: 'Sri Lanka', timezone: 'Asia/Colombo', label: 'Sri Lanka (UTC+05:30 · Colombo)' },
  { country: 'India', timezone: 'Asia/Kolkata', label: 'India (UTC+05:30 · Kolkata)' },
  { country: 'United Arab Emirates', timezone: 'Asia/Dubai', label: 'UAE (UTC+04:00 · Dubai)' },
  { country: 'Saudi Arabia', timezone: 'Asia/Riyadh', label: 'Saudi Arabia (UTC+03:00 · Riyadh)' },
  { country: 'Qatar', timezone: 'Asia/Qatar', label: 'Qatar (UTC+03:00 · Doha)' },
  { country: 'Singapore', timezone: 'Asia/Singapore', label: 'Singapore (UTC+08:00)' },
  { country: 'Malaysia', timezone: 'Asia/Kuala_Lumpur', label: 'Malaysia (UTC+08:00 · Kuala Lumpur)' },
  { country: 'Japan', timezone: 'Asia/Tokyo', label: 'Japan (UTC+09:00 · Tokyo)' },
  { country: 'United Kingdom', timezone: 'Europe/London', label: 'United Kingdom (London)' },
  { country: 'Germany', timezone: 'Europe/Berlin', label: 'Germany (Berlin)' },
  { country: 'France', timezone: 'Europe/Paris', label: 'France (Paris)' },
  { country: 'United States (East)', timezone: 'America/New_York', label: 'United States — Eastern (New York)' },
  { country: 'United States (Central)', timezone: 'America/Chicago', label: 'United States — Central (Chicago)' },
  { country: 'United States (West)', timezone: 'America/Los_Angeles', label: 'United States — Pacific (Los Angeles)' },
  { country: 'Canada (East)', timezone: 'America/Toronto', label: 'Canada — Eastern (Toronto)' },
  { country: 'Australia (East)', timezone: 'Australia/Sydney', label: 'Australia — Eastern (Sydney)' },
  { country: 'New Zealand', timezone: 'Pacific/Auckland', label: 'New Zealand (Auckland)' },
];

export function getTodayIsoInTimezone(timezone?: string): string {
  const tz = timezone && timezone.trim() ? timezone.trim() : 'Asia/Colombo';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback below
  }
  return new Date().toISOString().slice(0, 10);
}

export function formatTimestampInTimezone(date: Date, timezone?: string): string {
  const tz = timezone && timezone.trim() ? timezone.trim() : 'Asia/Colombo';
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  }
}

