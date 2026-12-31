import { describe, expect, it } from 'vitest';
import {
  BACKUP_STALE_AFTER_DAYS,
  hasBackupWorthyData,
  isInvoiceOverdue,
  summarizeAttendance,
  summarizeBackup,
  summarizeReceivables,
} from './overview';
import type { Invoice, InvoiceStatus, Lesson, Student, StudentStatus } from './types';

function invoice(
  id: string,
  status: InvoiceStatus,
  overrides: Partial<Pick<Invoice, 'dueDate' | 'totalHaler' | 'studentId' | 'lines'>> = {},
): Invoice {
  return {
    id,
    status,
    number: status === 'draft' ? null : id,
    payerId: 'payer-1',
    studentId: overrides.studentId ?? 'student-1',
    studentName: null,
    supplier: null,
    buyer: null,
    issueDate: '2026-12-01',
    dueDate: overrides.dueDate ?? '2026-12-31',
    dueDateIsManual: false,
    paymentMethod: 'bank_transfer',
    variableSymbol: '',
    lines: overrides.lines ?? [],
    note: '',
    totalHaler: overrides.totalHaler ?? null,
    createdAt: '',
    updatedAt: '',
    issuedAt: null,
    sentAt: null,
    reminderSentAt: null,
    paidAt: null,
    voidedAt: null,
    voidReason: '',
  };
}

function student(id: string, status: StudentStatus, name = id): Student {
  return {
    id,
    name,
    note: '',
    email: '',
    birthday: '',
    status,
    endedAt: status === 'ended' ? '2026-06-30T18:00:00.000Z' : null,
    payerId: null,
    createdAt: '',
    updatedAt: '',
  };
}

function lesson(id: string, studentId: string, hours: string): Lesson {
  return { id, studentId, hours, taughtAt: '2026-12-01T16:00:00.000Z', note: '' };
}

describe('isInvoiceOverdue and summarizeReceivables', () => {
  const today = '2026-12-31';

  it('treats only issued invoices with a due date before today as overdue', () => {
    expect(isInvoiceOverdue(invoice('a', 'issued', { dueDate: '2026-12-30' }), today)).toBe(true);
    expect(isInvoiceOverdue(invoice('b', 'issued', { dueDate: today }), today)).toBe(false);
    expect(isInvoiceOverdue(invoice('c', 'issued', { dueDate: '2027-01-05' }), today)).toBe(false);
    expect(isInvoiceOverdue(invoice('d', 'issued', { dueDate: '' }), today)).toBe(false);
    expect(isInvoiceOverdue(invoice('e', 'paid', { dueDate: '2026-01-01' }), today)).toBe(false);
    expect(isInvoiceOverdue(invoice('f', 'voided', { dueDate: '2026-01-01' }), today)).toBe(false);
    expect(isInvoiceOverdue(invoice('g', 'draft', { dueDate: '2026-01-01' }), today)).toBe(false);
  });

  it('summarizes unpaid, overdue and draft invoices', () => {
    const invoices = [
      invoice('overdue', 'issued', { dueDate: '2026-12-30', totalHaler: 100_000 }),
      invoice('due-today', 'issued', { dueDate: today, totalHaler: 50_000 }),
      invoice('future', 'issued', { dueDate: '2027-01-05', totalHaler: 70_000 }),
      invoice('paid', 'paid', { dueDate: '2026-01-01', totalHaler: 990_000 }),
      invoice('voided', 'voided', { dueDate: '2026-01-01', totalHaler: 880_000 }),
      invoice('draft', 'draft', { dueDate: '2026-01-01', totalHaler: null }),
    ];

    expect(summarizeReceivables(invoices, today)).toEqual({
      unpaidCount: 3,
      unpaidTotalHaler: 220_000,
      overdueCount: 1,
      overdueTotalHaler: 100_000,
      draftCount: 1,
    });
  });

  it('returns zeroes for an empty archive', () => {
    expect(summarizeReceivables([], today)).toEqual({
      unpaidCount: 0,
      unpaidTotalHaler: 0,
      overdueCount: 0,
      overdueTotalHaler: 0,
      draftCount: 0,
    });
  });
});

describe('summarizeAttendance', () => {
  it('counts active students only and lists overdrawn students most negative first', () => {
    const students = [
      student('anna', 'regular', 'Anna'),
      student('ema', 'irregular', 'Ema'),
      student('tomas', 'paused', 'Tomáš'),
      student('klara', 'ended', 'Klára'),
    ];
    const invoices = [
      invoice('anna-paid', 'paid', {
        studentId: 'anna',
        lines: [
          {
            id: 'line-1',
            description: 'Výuka',
            quantity: '4',
            unit: 'hodina',
            unitPrice: '400',
          },
        ],
      }),
      invoice('anna-draft', 'draft', {
        studentId: 'anna',
        lines: [
          {
            id: 'line-2',
            description: 'Koncept',
            quantity: '10',
            unit: 'hodina',
            unitPrice: '400',
          },
        ],
      }),
      invoice('tomas-issued', 'issued', {
        studentId: 'tomas',
        lines: [
          {
            id: 'line-3',
            description: 'Výuka',
            quantity: '2',
            unit: 'hodina',
            unitPrice: '380',
          },
        ],
      }),
      invoice('klara-paid', 'paid', {
        studentId: 'klara',
        lines: [
          {
            id: 'line-4',
            description: 'Výuka',
            quantity: '4',
            unit: 'hodina',
            unitPrice: '380',
          },
        ],
      }),
    ];
    const lessons = [
      lesson('anna-1', 'anna', '2.5'),
      lesson('ema-1', 'ema', '2'),
      lesson('tomas-1', 'tomas', '3'),
      lesson('klara-1', 'klara', '4'),
    ];

    const overview = summarizeAttendance(students, invoices, lessons);

    expect(overview.activeStudentCount).toBe(3);
    expect(overview.invoiced.toString()).toBe('6');
    expect(overview.taught.toString()).toBe('7.5');
    expect(overview.remaining.toString()).toBe('-1.5');
    expect(
      overview.overdrawn.map((item) => [item.studentId, item.name, item.remaining.toString()]),
    ).toEqual([
      ['ema', 'Ema', '-2'],
      ['tomas', 'Tomáš', '-1'],
    ]);
  });

  it('returns zero hours when there are no active students', () => {
    const overview = summarizeAttendance(
      [student('klara', 'ended')],
      [invoice('paid', 'paid', { studentId: 'klara', totalHaler: 100_000 })],
      [lesson('lesson-1', 'klara', '1')],
    );

    expect(overview.activeStudentCount).toBe(0);
    expect(overview.invoiced.toString()).toBe('0');
    expect(overview.taught.toString()).toBe('0');
    expect(overview.remaining.toString()).toBe('0');
    expect(overview.overdrawn).toEqual([]);
  });
});

describe('summarizeBackup', () => {
  const now = new Date(2026, 11, 31, 15, 30);

  it('treats a missing or invalid timestamp as no backup', () => {
    expect(summarizeBackup(null, now)).toEqual({ ageDays: null, isMissing: true, isStale: false });
    expect(summarizeBackup('', now)).toEqual({ ageDays: null, isMissing: true, isStale: false });
    expect(summarizeBackup('not-a-date', now)).toEqual({
      ageDays: null,
      isMissing: true,
      isStale: false,
    });
  });

  it('measures whole local calendar days and warns only after the threshold', () => {
    const fresh = new Date(now.getFullYear(), now.getMonth(), now.getDate() - BACKUP_STALE_AFTER_DAYS, 8);
    const stale = new Date(now.getFullYear(), now.getMonth(), now.getDate() - BACKUP_STALE_AFTER_DAYS - 1, 23, 59);

    expect(summarizeBackup(fresh.toISOString(), now)).toEqual({
      ageDays: BACKUP_STALE_AFTER_DAYS,
      isMissing: false,
      isStale: false,
    });
    expect(summarizeBackup(stale.toISOString(), now)).toEqual({
      ageDays: BACKUP_STALE_AFTER_DAYS + 1,
      isMissing: false,
      isStale: true,
    });
  });

  it('clamps future timestamps caused by clock skew to today', () => {
    const tomorrow = new Date(2027, 0, 1, 8);
    expect(summarizeBackup(tomorrow.toISOString(), now)).toEqual({
      ageDays: 0,
      isMissing: false,
      isStale: false,
    });
  });
});

describe('hasBackupWorthyData', () => {
  it('is true once an invoice or a lesson exists', () => {
    expect(hasBackupWorthyData([], [])).toBe(false);
    expect(hasBackupWorthyData([invoice('draft', 'draft')], [])).toBe(true);
    expect(hasBackupWorthyData([], [lesson('lesson-1', 'anna', '1')])).toBe(true);
  });
});
