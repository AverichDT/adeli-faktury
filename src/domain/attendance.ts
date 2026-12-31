import Decimal from 'decimal.js';
import { LIMITS } from './constants';
import { parseDecimal } from './money';
import type { Invoice, Lesson } from './types';

/**
 * Attendance / hour capital rules.
 *
 * Balance of a student is always derived (never stored):
 *   remaining = Σ quantities of ALL lines on issued or paid invoices of the student
 *             − Σ hours of lesson entries of the student
 *
 * Drafts and voided invoices contribute 0, so voiding an invoice subtracts its
 * hours automatically and removing a lesson gives the hours back. The payer
 * never enters the calculation – siblings sharing one payer have independent
 * balances.
 */

export const DEFAULT_LESSON_HOURS = '1';
export const LESSON_HOURS_STEP = '0.5';

/** Parses lesson hours: (0, 8], at most 3 decimal places. Null when invalid. */
export function parseLessonHours(raw: string | null | undefined): Decimal | null {
  const value = parseDecimal(raw);
  if (!value) return null;
  if (value.lessThanOrEqualTo(0)) return null;
  if (value.decimalPlaces() > LIMITS.lessonHoursDecimals) return null;
  if (value.greaterThan(LIMITS.maxLessonHours)) return null;
  return value;
}

/** Czech validation message for lesson hours, or null when valid. */
export function validateLessonHours(raw: string | null | undefined): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return 'Zadejte počet hodin lekce (např. 1 nebo 1,5).';
  const value = parseDecimal(trimmed);
  if (!value) return 'Zadejte počet hodin jako číslo (např. 1 nebo 1,5).';
  if (value.lessThanOrEqualTo(0)) return 'Počet hodin musí být větší než 0.';
  if (value.decimalPlaces() > LIMITS.lessonHoursDecimals) {
    return `Počet hodin může mít nejvýše ${LIMITS.lessonHoursDecimals} desetinná místa.`;
  }
  if (value.greaterThan(LIMITS.maxLessonHours)) {
    return `Jedna lekce může mít nejvýše ${LIMITS.maxLessonHours} hodin.`;
  }
  return null;
}

/** Canonical stored form of lesson hours: "1,5" -> "1.5", "2,50" -> "2.5". */
export function normalizeLessonHours(raw: string): string {
  const value = parseLessonHours(raw);
  return value ? value.toString() : raw.trim();
}

/** Trims an optional lesson note and collapses repeated whitespace/newlines. */
export function normalizeLessonNote(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\s+/g, ' ').trim();
}

/** Czech validation message for an optional lesson note, or null when valid. */
export function validateLessonNote(raw: string | null | undefined): string | null {
  const note = normalizeLessonNote(raw);
  if (note.length > LIMITS.maxLessonNote) {
    return `Poznámka k lekci může mít nejvýše ${LIMITS.maxLessonNote} znaků.`;
  }
  return null;
}

const hoursFormatter = new Intl.NumberFormat('cs-CZ', { maximumFractionDigits: 3 });

/** Formats hours in Czech: "1.5" -> "1,5 h" (with a non-breaking space). */
export function formatHours(hours: Decimal | string | null | undefined): string {
  if (hours == null) return '0\u00a0h';
  const value = typeof hours === 'string' ? parseDecimal(hours) : hours;
  if (!value) return '0\u00a0h';
  const safe = value.isZero() ? 0 : value.toNumber();
  return `${hoursFormatter.format(safe)}\u00a0h`;
}

/** Sum of quantities of all lines on one invoice (regardless of line unit). */
export function invoiceHours(invoice: Invoice): Decimal {
  let total = new Decimal(0);
  for (const line of invoice.lines) {
    const quantity = parseDecimal(line.quantity);
    if (quantity) total = total.plus(quantity);
  }
  return total;
}

/** Sum of quantities of all lines on issued or paid invoices linked to the student. */
export function invoicedHoursForStudent(invoices: readonly Invoice[], studentId: string): Decimal {
  let total = new Decimal(0);
  for (const invoice of invoices) {
    if ((invoice.status !== 'issued' && invoice.status !== 'paid') || invoice.studentId !== studentId) continue;
    total = total.plus(invoiceHours(invoice));
  }
  return total;
}

/** Hours actually taught (lesson entries) of the student. */
export function taughtHoursForStudent(lessons: readonly Lesson[], studentId: string): Decimal {
  let total = new Decimal(0);
  for (const lesson of lessons) {
    if (lesson.studentId !== studentId) continue;
    const hours = parseLessonHours(lesson.hours);
    if (hours) total = total.plus(hours);
  }
  return total;
}

export interface StudentAttendance {
  invoiced: Decimal;
  taught: Decimal;
  remaining: Decimal;
  lessonCount: number;
  lastLessonAt: string | null;
}

/** Derived attendance of one student. */
export function computeStudentAttendance(
  studentId: string,
  invoices: readonly Invoice[],
  lessons: readonly Lesson[],
): StudentAttendance {
  const invoiced = invoicedHoursForStudent(invoices, studentId);
  let taught = new Decimal(0);
  let lessonCount = 0;
  let lastLessonAt: string | null = null;
  for (const lesson of lessons) {
    if (lesson.studentId !== studentId) continue;
    const hours = parseLessonHours(lesson.hours);
    if (!hours) continue;
    taught = taught.plus(hours);
    lessonCount += 1;
    if (lastLessonAt === null || lesson.taughtAt > lastLessonAt) lastLessonAt = lesson.taughtAt;
  }
  return { invoiced, taught: taught, remaining: invoiced.minus(taught), lessonCount, lastLessonAt };
}

export interface AttendanceTotals {
  invoiced: Decimal;
  taught: Decimal;
  remaining: Decimal;
}

/** Sums attendance of the given students (the overview passes active students only). */
export function computeAttendanceTotals(
  studentIds: readonly string[],
  invoices: readonly Invoice[],
  lessons: readonly Lesson[],
): AttendanceTotals {
  let invoiced = new Decimal(0);
  let taught = new Decimal(0);
  for (const studentId of studentIds) {
    const attendance = computeStudentAttendance(studentId, invoices, lessons);
    invoiced = invoiced.plus(attendance.invoiced);
    taught = taught.plus(attendance.taught);
  }
  return { invoiced, taught, remaining: invoiced.minus(taught) };
}

export type BalanceTone = 'positive' | 'zero' | 'negative';

/** Negative balance = overdrawn („přečerpáno“). */
export function balanceTone(remaining: Decimal): BalanceTone {
  if (remaining.isNegative()) return 'negative';
  return remaining.isZero() ? 'zero' : 'positive';
}
