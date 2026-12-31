import { addDays, endOfMonth, format, isValid, parseISO } from 'date-fns';

/** Parses a YYYY-MM-DD string into a local date at midnight. */
export function parseIsoDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = parseISO(value);
  if (!isValid(date)) return null;
  // Reject dates such as 2026-02-31 that Date would silently roll over.
  if (format(date, 'yyyy-MM-dd') !== value) return null;
  return date;
}

export function isIsoDate(value: string): boolean {
  return parseIsoDate(value) !== null;
}

export function formatIsoDate(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

export function todayIso(now = new Date()): string {
  return formatIsoDate(now);
}

export function addDaysIso(isoDate: string, days: number): string {
  const date = parseIsoDate(isoDate);
  if (!date) return '';
  return format(addDays(date, days), 'yyyy-MM-dd');
}

export function endOfMonthIso(isoDate: string): string {
  const date = parseIsoDate(isoDate);
  if (!date) return '';
  return format(endOfMonth(date), 'yyyy-MM-dd');
}

export function yearOfIso(isoDate: string): number {
  const date = parseIsoDate(isoDate);
  return date ? date.getFullYear() : new Date().getFullYear();
}

/** 2026-12-30 -> "30. 12. 2026" */
export function formatDateCs(isoDate: string): string {
  const date = parseIsoDate(isoDate);
  if (!date) return '—';
  return `${date.getDate()}. ${date.getMonth() + 1}. ${date.getFullYear()}`;
}

/** ISO timestamp -> "30. 12. 2026 14:05" */
export function formatDateTimeCs(isoDateTime: string | null | undefined): string {
  if (!isoDateTime) return '—';
  const date = new Date(isoDateTime);
  if (!isValid(date)) return '—';
  const day = date.getDate();
  const month = date.getMonth() + 1;
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day}. ${month}. ${year} ${hours}:${minutes}`;
}

const longDateFormatter = new Intl.DateTimeFormat('cs-CZ', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** Date with a Czech weekday, e.g. "Čtvrtek 31. prosince 2026". */
export function formatLongDateCs(date: Date): string {
  if (Number.isNaN(date.getTime())) return '—';
  const formatted = longDateFormatter.format(date);
  return formatted.charAt(0).toLocaleUpperCase('cs-CZ') + formatted.slice(1);
}

/** Comparison compatible with ISO dates: negative when a < b. */
export function compareIsoDates(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function currentYear(now = new Date()): number {
  return now.getFullYear();
}
