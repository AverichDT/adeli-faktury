import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LESSON_HOURS,
  balanceTone,
  computeAttendanceTotals,
  computeStudentAttendance,
  formatHours,
  invoicedHoursForStudent,
  normalizeLessonHours,
  normalizeLessonNote,
  parseLessonHours,
  taughtHoursForStudent,
  validateLessonHours,
  validateLessonNote,
} from './attendance';
import type { Invoice, InvoiceStatus, InvoiceLine, Lesson } from './types';

function line(quantity: string, id = 'line-1'): InvoiceLine {
  return { id, description: 'Výuka angličtiny', quantity, unit: 'hodina', unitPrice: '350' };
}

function invoice(
  id: string,
  studentId: string,
  status: InvoiceStatus,
  lines: InvoiceLine[],
): Invoice {
  return {
    id,
    status,
    number: status === 'draft' ? null : '2026001',
    payerId: 'payer-1',
    studentId,
    studentName: status === 'draft' ? null : 'Anna',
    supplier: null,
    buyer: null,
    issueDate: '',
    dueDate: '',
    dueDateIsManual: false,
    paymentMethod: 'bank_transfer',
    variableSymbol: '',
    lines,
    note: '',
    totalHaler: null,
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

function lesson(id: string, studentId: string, hours: string, taughtAt = '2026-12-01T10:00:00.000Z'): Lesson {
  return { id, studentId, hours, taughtAt, note: '' };
}

describe('lesson hours parsing and validation', () => {
  it('parses valid hours (Czech comma or dot, up to 3 decimals, max 8)', () => {
    expect(parseLessonHours('1')?.toString()).toBe('1');
    expect(parseLessonHours('1,5')?.toString()).toBe('1.5');
    expect(parseLessonHours(' 0.5 ')?.toString()).toBe('0.5');
    expect(parseLessonHours('8')?.toString()).toBe('8');
    expect(parseLessonHours('1,125')?.toString()).toBe('1.125');
    expect(DEFAULT_LESSON_HOURS).toBe('1');
  });

  it('rejects zero, negative, too precise, too large and non-numeric hours', () => {
    expect(parseLessonHours('0')).toBeNull();
    expect(parseLessonHours('-1')).toBeNull();
    expect(parseLessonHours('1,2345')).toBeNull();
    expect(parseLessonHours('8,5')).toBeNull();
    expect(parseLessonHours('abc')).toBeNull();
    expect(parseLessonHours('')).toBeNull();
  });

  it('returns Czech validation messages', () => {
    expect(validateLessonHours('')).toBe('Zadejte počet hodin lekce (např. 1 nebo 1,5).');
    expect(validateLessonHours('abc')).toBe('Zadejte počet hodin jako číslo (např. 1 nebo 1,5).');
    expect(validateLessonHours('0')).toBe('Počet hodin musí být větší než 0.');
    expect(validateLessonHours('-2')).toBe('Počet hodin musí být větší než 0.');
    expect(validateLessonHours('1,2345')).toBe('Počet hodin může mít nejvýše 3 desetinná místa.');
    expect(validateLessonHours('9')).toBe('Jedna lekce může mít nejvýše 8 hodin.');
    expect(validateLessonHours('1,5')).toBeNull();
    expect(validateLessonHours('8')).toBeNull();
  });

  it('normalizes hours to a canonical decimal string', () => {
    expect(normalizeLessonHours('1,5')).toBe('1.5');
    expect(normalizeLessonHours(' 2,50 ')).toBe('2.5');
    expect(normalizeLessonHours('2.25')).toBe('2.25');
  });

  it('normalizes and validates the optional short lesson note', () => {
    expect(normalizeLessonNote('  Probírali jsme   minulý čas.  ')).toBe('Probírali jsme minulý čas.');
    expect(normalizeLessonNote(undefined)).toBe('');
    expect(validateLessonNote('')).toBeNull();
    expect(validateLessonNote('x'.repeat(200))).toBeNull();
    expect(validateLessonNote('x'.repeat(201))).toContain('nejvýše 200 znaků');
  });

  it('formats hours in Czech with a non-breaking space', () => {
    expect(formatHours('1.5')).toBe('1,5\u00a0h');
    expect(formatHours('2')).toBe('2\u00a0h');
    expect(formatHours('0')).toBe('0\u00a0h');
    expect(formatHours(null)).toBe('0\u00a0h');
    expect(formatHours('-1.5')).toBe('-1,5\u00a0h');
  });
});

describe('attendance calculation', () => {
  it('sums quantities of ALL lines on issued invoices of the student only', () => {
    const invoices = [
      invoice('inv-1', 'anna', 'issued', [line('4', 'l1'), line('1.5', 'l2')]),
      invoice('inv-2', 'anna', 'voided', [line('8', 'l3')]),
      invoice('inv-3', 'anna', 'draft', [line('6', 'l4')]),
      invoice('inv-4', 'pavel', 'issued', [line('10', 'l5')]),
    ];
    expect(invoicedHoursForStudent(invoices, 'anna').toString()).toBe('5.5');
    expect(invoicedHoursForStudent(invoices, 'pavel').toString()).toBe('10');
    expect(invoicedHoursForStudent(invoices, 'nobody').toString()).toBe('0');
  });

  it('does not guard by unit or description – every line on an issued invoice counts', () => {
    const invoices = [
      invoice('inv-1', 'anna', 'issued', [
        { id: 'l1', description: 'Výuka', quantity: '2', unit: 'hodina', unitPrice: '350' },
        { id: 'l2', description: 'Pomůcky', quantity: '1.5', unit: 'ks', unitPrice: '100' },
      ]),
    ];
    expect(invoicedHoursForStudent(invoices, 'anna').toString()).toBe('3.5');
  });

  it('sums lesson hours of the student only', () => {
    const lessons = [
      lesson('l1', 'anna', '1'),
      lesson('l2', 'anna', '1.5'),
      lesson('l3', 'pavel', '2'),
      lesson('l4', 'anna', '0'),
    ];
    expect(taughtHoursForStudent(lessons, 'anna').toString()).toBe('2.5');
  });

  it('derives remaining hours, lesson count and last lesson', () => {
    const invoices = [invoice('inv-1', 'anna', 'issued', [line('4')])];
    const lessons = [
      lesson('l1', 'anna', '1', '2026-12-03T10:00:00.000Z'),
      lesson('l2', 'anna', '0.5', '2026-12-05T10:00:00.000Z'),
      lesson('l3', 'pavel', '2', '2026-12-09T10:00:00.000Z'),
    ];
    const attendance = computeStudentAttendance('anna', invoices, lessons);
    expect(attendance.invoiced.toString()).toBe('4');
    expect(attendance.taught.toString()).toBe('1.5');
    expect(attendance.remaining.toString()).toBe('2.5');
    expect(attendance.lessonCount).toBe(2);
    expect(attendance.lastLessonAt).toBe('2026-12-05T10:00:00.000Z');
  });

  it('allows a negative balance (overdrawn) and equals invoiced minus taught', () => {
    const invoices = [invoice('inv-1', 'anna', 'issued', [line('1')])];
    const lessons = [lesson('l1', 'anna', '2.5')];
    const attendance = computeStudentAttendance('anna', invoices, lessons);
    expect(attendance.remaining.toString()).toBe('-1.5');
    expect(balanceTone(attendance.remaining)).toBe('negative');
  });

  it('counts paid invoices the same way as issued ones', () => {
    const paid = invoice('inv-1', 'anna', 'paid', [line('4')]);
    const lessons = [lesson('l1', 'anna', '1.5')];
    const attendance = computeStudentAttendance('anna', [paid], lessons);
    expect(attendance.invoiced.toString()).toBe('4');
    expect(attendance.remaining.toString()).toBe('2.5');
  });

  it('voiding an invoice or removing a lesson changes the derived balance', () => {
    const issued = invoice('inv-1', 'anna', 'issued', [line('3')]);
    const lessons = [lesson('l1', 'anna', '1')];
    expect(computeStudentAttendance('anna', [issued], lessons).remaining.toString()).toBe('2');

    const voided: Invoice = { ...issued, status: 'voided' };
    expect(computeStudentAttendance('anna', [voided], lessons).remaining.toString()).toBe('-1');

    expect(computeStudentAttendance('anna', [issued], []).remaining.toString()).toBe('3');
  });

  it('independent balances for siblings sharing one payer', () => {
    const invoices = [
      { ...invoice('inv-1', 'anna', 'issued', [line('5')]) },
      { ...invoice('inv-2', 'pavel', 'issued', [line('2')]) },
    ];
    const lessons = [lesson('l1', 'anna', '1'), lesson('l2', 'pavel', '3')];
    expect(computeStudentAttendance('anna', invoices, lessons).remaining.toString()).toBe('4');
    expect(computeStudentAttendance('pavel', invoices, lessons).remaining.toString()).toBe('-1');
  });

  it('computes totals over the given students only', () => {
    const invoices = [
      invoice('inv-1', 'anna', 'issued', [line('5')]),
      invoice('inv-2', 'pavel', 'issued', [line('2')]),
      invoice('inv-3', 'archived', 'issued', [line('10')]),
    ];
    const lessons = [lesson('l1', 'anna', '1'), lesson('l2', 'pavel', '3'), lesson('l3', 'archived', '1')];
    const totals = computeAttendanceTotals(['anna', 'pavel'], invoices, lessons);
    expect(totals.invoiced.toString()).toBe('7');
    expect(totals.taught.toString()).toBe('4');
    expect(totals.remaining.toString()).toBe('3');
    expect(balanceTone(totals.remaining)).toBe('positive');
    expect(balanceTone(computeAttendanceTotals([], invoices, lessons).remaining)).toBe('zero');
  });
});
