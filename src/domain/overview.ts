import Decimal from 'decimal.js';
import { computeStudentAttendance } from './attendance';
import { isIsoDate, todayIso } from './dates';
import { isStudentActive } from './students';
import type { Invoice, Lesson, Student } from './types';

/** A backup older than this many calendar days is considered stale on the landing page. */
export const BACKUP_STALE_AFTER_DAYS = 30;

export interface ReceivablesOverview {
  /** Issued invoices that are not marked as paid. */
  unpaidCount: number;
  unpaidTotalHaler: number;
  /** Issued invoices whose due date is before today. */
  overdueCount: number;
  overdueTotalHaler: number;
  draftCount: number;
}

export interface OverdrawnStudent {
  studentId: string;
  name: string;
  remaining: Decimal;
}

export interface AttendanceOverview {
  activeStudentCount: number;
  invoiced: Decimal;
  taught: Decimal;
  remaining: Decimal;
  /** Active students with a negative balance, most overdrawn first. */
  overdrawn: OverdrawnStudent[];
}

export interface BackupOverview {
  /** Whole calendar days since the backup; null when there is no valid backup timestamp. */
  ageDays: number | null;
  isMissing: boolean;
  isStale: boolean;
}

function addSafeAmount(total: number, invoice: Invoice): number {
  if (typeof invoice.totalHaler !== 'number' || !Number.isSafeInteger(invoice.totalHaler)) return total;
  const next = total + invoice.totalHaler;
  return Number.isSafeInteger(next) ? next : total;
}

/** An issued invoice is overdue once its valid due date is before today. */
export function isInvoiceOverdue(invoice: Pick<Invoice, 'status' | 'dueDate'>, today = todayIso()): boolean {
  return invoice.status === 'issued' && isIsoDate(invoice.dueDate) && invoice.dueDate < today;
}

/** Open receivables, overdue invoices and unfinished drafts for the landing page. */
export function summarizeReceivables(
  invoices: readonly Invoice[],
  today = todayIso(),
): ReceivablesOverview {
  const overview: ReceivablesOverview = {
    unpaidCount: 0,
    unpaidTotalHaler: 0,
    overdueCount: 0,
    overdueTotalHaler: 0,
    draftCount: 0,
  };

  for (const invoice of invoices) {
    if (invoice.status === 'draft') {
      overview.draftCount += 1;
      continue;
    }
    if (invoice.status !== 'issued') continue;

    overview.unpaidCount += 1;
    overview.unpaidTotalHaler = addSafeAmount(overview.unpaidTotalHaler, invoice);

    if (isInvoiceOverdue(invoice, today)) {
      overview.overdueCount += 1;
      overview.overdueTotalHaler = addSafeAmount(overview.overdueTotalHaler, invoice);
    }
  }

  return overview;
}

/**
 * Hour totals over active students only, matching the Výuka overview.
 * Ended students never enter the totals, even though their history remains stored.
 */
export function summarizeAttendance(
  students: readonly Student[],
  invoices: readonly Invoice[],
  lessons: readonly Lesson[],
): AttendanceOverview {
  let activeStudentCount = 0;
  let invoiced = new Decimal(0);
  let taught = new Decimal(0);
  let remaining = new Decimal(0);
  const overdrawn: OverdrawnStudent[] = [];

  for (const student of students) {
    if (!isStudentActive(student)) continue;
    activeStudentCount += 1;
    const attendance = computeStudentAttendance(student.id, invoices, lessons);
    invoiced = invoiced.plus(attendance.invoiced);
    taught = taught.plus(attendance.taught);
    remaining = remaining.plus(attendance.remaining);
    if (attendance.remaining.isNegative()) {
      overdrawn.push({
        studentId: student.id,
        name: student.name,
        remaining: attendance.remaining,
      });
    }
  }

  overdrawn.sort((a, b) => a.remaining.comparedTo(b.remaining));

  return { activeStudentCount, invoiced, taught, remaining, overdrawn };
}

/** Whole local calendar days between two moments, clamped to zero for future timestamps. */
function calendarDaysBetween(from: Date, to: Date): number {
  const fromUtc = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const toUtc = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.max(0, Math.round((toUtc - fromUtc) / 86_400_000));
}

/** Backup freshness derived from meta.lastBackupAt. Invalid timestamps count as missing. */
export function summarizeBackup(
  lastBackupAt: string | null | undefined,
  now = new Date(),
): BackupOverview {
  const backup = lastBackupAt ? new Date(lastBackupAt) : null;
  if (!backup || Number.isNaN(backup.getTime())) {
    return { ageDays: null, isMissing: true, isStale: false };
  }
  const ageDays = calendarDaysBetween(backup, now);
  return {
    ageDays,
    isMissing: false,
    isStale: ageDays > BACKUP_STALE_AFTER_DAYS,
  };
}

/** Whether the app has any user-entered records worth reminding about a backup. */
export function hasBackupWorthyData(invoices: readonly Invoice[], lessons: readonly Lesson[]): boolean {
  return invoices.length > 0 || lessons.length > 0;
}
