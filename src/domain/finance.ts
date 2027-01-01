import Decimal from 'decimal.js';
import { invoiceHours } from './attendance';
import { LIMITS } from './constants';
import { isIsoDate, parseIsoDate } from './dates';
import { formatAmountNumber, parseDecimal } from './money';
import type { FinanceMonth, Invoice } from './types';

/** Czech month names in the nominative, indexed by month number - 1. */
export const FINANCE_MONTH_NAMES = [
  'Leden',
  'Únor',
  'Březen',
  'Duben',
  'Květen',
  'Červen',
  'Červenec',
  'Srpen',
  'Září',
  'Říjen',
  'Listopad',
  'Prosinec',
] as const;

export function isValidFinanceMonth(month: number): boolean {
  return Number.isInteger(month) && month >= 1 && month <= 12;
}

export function isValidFinanceYear(year: number): boolean {
  return Number.isInteger(year) && year >= 1 && year <= 9999;
}

/** Stable id of a monthly calculator row, e.g. "2026-12". */
export function financeMonthId(year: number, month: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

export function parseFinanceMonthId(id: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(id);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!isValidFinanceYear(year) || !isValidFinanceMonth(month)) return null;
  return { year, month };
}

/** Only issued and paid invoices enter the finance overview. */
export function isFinalInvoice(invoice: Pick<Invoice, 'status'>): boolean {
  return invoice.status === 'issued' || invoice.status === 'paid';
}

/** Calendar year and month of a valid ISO due date, or null. */
export function dueYearMonth(dueDate: string): { year: number; month: number } | null {
  if (!isIsoDate(dueDate)) return null;
  const date = parseIsoDate(dueDate);
  if (!date) return null;
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
}

export interface MonthlyFinanceSummary {
  year: number;
  month: number;
  amountHaler: number;
  hours: Decimal;
  invoiceCount: number;
  invoiceIds: string[];
}

/**
 * Monthly totals for one year. An invoice belongs to the month of its due date;
 * drafts and voided invoices never contribute.
 */
export function summarizeInvoicesByMonth(
  invoices: readonly Invoice[],
  year: number,
): MonthlyFinanceSummary[] {
  const rows: MonthlyFinanceSummary[] = Array.from({ length: 12 }, (_, index) => ({
    year,
    month: index + 1,
    amountHaler: 0,
    hours: new Decimal(0),
    invoiceCount: 0,
    invoiceIds: [],
  }));

  for (const invoice of invoices) {
    if (!isFinalInvoice(invoice)) continue;
    const period = dueYearMonth(invoice.dueDate);
    if (!period || period.year !== year) continue;
    const row = rows[period.month - 1];
    if (!row) continue;
    if (
      typeof invoice.totalHaler === 'number' &&
      Number.isSafeInteger(invoice.totalHaler) &&
      Number.isSafeInteger(row.amountHaler + invoice.totalHaler)
    ) {
      row.amountHaler += invoice.totalHaler;
    }
    row.hours = row.hours.plus(invoiceHours(invoice));
    row.invoiceCount += 1;
    row.invoiceIds.push(invoice.id);
  }

  return rows;
}

export interface CumulativeFinanceSummary extends MonthlyFinanceSummary {
  cumulativeAmountHaler: number;
  cumulativeHours: Decimal;
  cumulativeInvoiceCount: number;
}

/** Adds running totals from January through each month of the year. */
export function cumulativeFinanceSummaries(
  months: readonly MonthlyFinanceSummary[],
): CumulativeFinanceSummary[] {
  let amount = 0;
  let hours = new Decimal(0);
  let count = 0;
  return months.map((month) => {
    amount += month.amountHaler;
    hours = hours.plus(month.hours);
    count += month.invoiceCount;
    return {
      ...month,
      cumulativeAmountHaler: amount,
      cumulativeHours: hours,
      cumulativeInvoiceCount: count,
    };
  });
}

export interface YearFinanceTotal {
  amountHaler: number;
  hours: Decimal;
  invoiceCount: number;
}

export function summarizeFinanceYear(months: readonly MonthlyFinanceSummary[]): YearFinanceTotal {
  return months.reduce<YearFinanceTotal>(
    (total, month) => ({
      amountHaler: total.amountHaler + month.amountHaler,
      hours: total.hours.plus(month.hours),
      invoiceCount: total.invoiceCount + month.invoiceCount,
    }),
    { amountHaler: 0, hours: new Decimal(0), invoiceCount: 0 },
  );
}

export interface FinanceCalculationTotals {
  savedMonthCount: number;
  mandatoryPaymentsHaler: number;
  personalExpensesHaler: number;
  /** Sum of the displayed monthly balances; null when a balance cannot be represented safely. */
  balanceHaler: number | null;
}

/**
 * Column sums of the saved monthly calculator values. Months without a saved
 * calculation contribute nothing, and the balance is the sum of monthly
 * balances rather than annual income minus all expenses.
 */
export function summarizeFinanceCalculations(
  months: readonly MonthlyFinanceSummary[],
  financeMonths: readonly FinanceMonth[],
): FinanceCalculationTotals {
  const savedById = new Map(financeMonths.map((row) => [row.id, row]));
  let savedMonthCount = 0;
  let mandatoryPaymentsHaler = 0;
  let personalExpensesHaler = 0;
  let balanceHaler: number | null = 0;

  for (const month of months) {
    const saved = savedById.get(financeMonthId(month.year, month.month));
    if (!saved) continue;
    savedMonthCount += 1;
    mandatoryPaymentsHaler += saved.mandatoryPaymentsHaler;
    personalExpensesHaler += saved.personalExpensesHaler;
    if (balanceHaler !== null) {
      const monthBalance = financeBalanceHaler(
        month.amountHaler,
        saved.mandatoryPaymentsHaler,
        saved.personalExpensesHaler,
      );
      balanceHaler =
        monthBalance !== null && Number.isSafeInteger(balanceHaler + monthBalance)
          ? balanceHaler + monthBalance
          : null;
    }
  }

  return {
    savedMonthCount,
    mandatoryPaymentsHaler,
    personalExpensesHaler,
    balanceHaler,
  };
}

/** Final invoices due in the given calendar month, ordered by due date and number. */
export function invoicesDueInMonth(
  invoices: readonly Invoice[],
  year: number,
  month: number,
): Invoice[] {
  return invoices
    .filter((invoice) => {
      if (!isFinalInvoice(invoice)) return false;
      const period = dueYearMonth(invoice.dueDate);
      return period?.year === year && period.month === month;
    })
    .sort((a, b) => {
      const byDue = a.dueDate.localeCompare(b.dueDate);
      if (byDue !== 0) return byDue;
      return (a.number ?? '').localeCompare(b.number ?? '', 'cs-CZ');
    });
}

/** Sum of stored totals of all issued and paid invoices of one student. */
export function invoicedAmountForStudent(
  invoices: readonly Invoice[],
  studentId: string,
): number {
  let total = 0;
  for (const invoice of invoices) {
    if (!isFinalInvoice(invoice) || invoice.studentId !== studentId) continue;
    if (typeof invoice.totalHaler !== 'number' || !Number.isSafeInteger(invoice.totalHaler)) continue;
    if (!Number.isSafeInteger(total + invoice.totalHaler)) continue;
    total += invoice.totalHaler;
  }
  return total;
}

/** Income minus both expense inputs; null when the arithmetic leaves safe integers. */
export function financeBalanceHaler(
  incomeHaler: number,
  mandatoryPaymentsHaler: number,
  personalExpensesHaler: number,
): number | null {
  const balance = incomeHaler - mandatoryPaymentsHaler - personalExpensesHaler;
  return Number.isSafeInteger(balance) ? balance : null;
}

export type FinanceAmountParseResult =
  | { ok: true; haler: number }
  | { ok: false; message: string };

/**
 * Parses an optional CZK calculator input into haléře. Empty means zero.
 * Accepts Czech comma or dot and spaces as thousands separators.
 */
export function parseFinanceAmountInput(raw: string | null | undefined): FinanceAmountParseResult {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return { ok: true, haler: 0 };

  const value = parseDecimal(trimmed);
  if (!value) {
    return { ok: false, message: 'Zadejte částku jako číslo (např. 1500 nebo 1500,50).' };
  }
  if (value.isNegative()) {
    return { ok: false, message: 'Částka nesmí být záporná.' };
  }
  if (value.decimalPlaces() > 2) {
    return { ok: false, message: 'Částka může mít nejvýše 2 desetinná místa.' };
  }
  const haler = value.times(100);
  if (!haler.isInteger() || haler.greaterThan(LIMITS.maxFinanceAmountHaler)) {
    return { ok: false, message: 'Zadaná částka je příliš vysoká.' };
  }
  const result = haler.toNumber();
  if (!Number.isSafeInteger(result)) {
    return { ok: false, message: 'Zadaná částka je příliš vysoká.' };
  }
  return { ok: true, haler: result };
}

/** Formats a saved haléř amount for an input, without the currency suffix. */
export function financeAmountInputValue(haler: number): string {
  return formatAmountNumber(haler);
}

export function isValidFinanceMonthRow(row: FinanceMonth): boolean {
  return (
    isValidFinanceYear(row.year) &&
    isValidFinanceMonth(row.month) &&
    row.id === financeMonthId(row.year, row.month)
  );
}
