import { describe, expect, it } from 'vitest';
import {
  cumulativeFinanceSummaries,
  financeAmountInputValue,
  financeBalanceHaler,
  financeMonthId,
  invoicesDueInMonth,
  invoicedAmountForStudent,
  isValidFinanceMonthRow,
  parseFinanceAmountInput,
  parseFinanceMonthId,
  summarizeFinanceCalculations,
  summarizeFinanceYear,
  summarizeInvoicesByMonth,
} from './finance';
import type { FinanceMonth, Invoice, InvoiceLine, InvoiceStatus } from './types';

function line(quantity: string, id = 'line-1'): InvoiceLine {
  return { id, description: 'Výuka angličtiny', quantity, unit: 'hodina', unitPrice: '350' };
}

function invoice(
  id: string,
  overrides: Partial<Invoice> & {
    status?: InvoiceStatus;
    studentId?: string;
    dueDate?: string;
    totalHaler?: number | null;
    lines?: InvoiceLine[];
  } = {},
): Invoice {
  const lines = overrides.lines ?? [line('2', `${id}-line`)];
  return {
    id,
    status: 'issued',
    number: id,
    payerId: 'payer-1',
    studentId: 'anna',
    studentName: 'Anna',
    supplier: null,
    buyer: null,
    issueDate: '2026-01-15',
    dueDate: '2026-02-15',
    dueDateIsManual: false,
    paymentMethod: 'bank_transfer',
    variableSymbol: '',
    note: '',
    createdAt: '2026-01-15T10:00:00.000Z',
    updatedAt: '2026-01-15T10:00:00.000Z',
    issuedAt: '2026-01-15T10:00:00.000Z',
    sentAt: null,
    reminderSentAt: null,
    paidAt: null,
    voidedAt: null,
    voidReason: '',
    ...overrides,
    lines,
    totalHaler: overrides.totalHaler === undefined ? 70000 : overrides.totalHaler,
  };
}

describe('monthly invoice summaries', () => {
  it('groups issued and paid invoices by due date and excludes drafts and voided invoices', () => {
    const invoices = [
      invoice('feb-issued', {
        status: 'issued',
        issueDate: '2026-01-31',
        dueDate: '2026-02-10',
        totalHaler: 100000,
        lines: [line('4', 'a1')],
      }),
      invoice('feb-paid', {
        status: 'paid',
        issueDate: '2026-02-01',
        dueDate: '2026-02-28',
        totalHaler: 50000,
        lines: [line('2.5', 'a2')],
      }),
      invoice('mar-issued', {
        status: 'issued',
        issueDate: '2026-02-15',
        dueDate: '2026-03-01',
        totalHaler: 70000,
        lines: [line('1', 'a3')],
      }),
      invoice('feb-voided', {
        status: 'voided',
        dueDate: '2026-02-15',
        totalHaler: 99900,
        lines: [line('9', 'a4')],
      }),
      invoice('feb-draft', {
        status: 'draft',
        dueDate: '2026-02-15',
        totalHaler: null,
        lines: [line('9', 'a5')],
      }),
      invoice('next-year', { dueDate: '2027-01-05', totalHaler: 80000 }),
    ];

    const rows = summarizeInvoicesByMonth(invoices, 2026);
    expect(rows).toHaveLength(12);
    expect(rows[0]).toMatchObject({ month: 1, amountHaler: 0, invoiceCount: 0 });
    expect(rows[1]).toMatchObject({
      month: 2,
      amountHaler: 150000,
      invoiceCount: 2,
      invoiceIds: ['feb-issued', 'feb-paid'],
    });
    expect(rows[1].hours.toString()).toBe('6.5');
    expect(rows[2]).toMatchObject({
      month: 3,
      amountHaler: 70000,
      invoiceCount: 1,
      invoiceIds: ['mar-issued'],
    });
    expect(rows[2].hours.toString()).toBe('1');

    const total = summarizeFinanceYear(rows);
    expect(total.amountHaler).toBe(220000);
    expect(total.hours.toString()).toBe('7.5');
    expect(total.invoiceCount).toBe(3);
  });

  it('handles the turn of the year and ignores invalid due dates', () => {
    const invoices = [
      invoice('dec', { dueDate: '2026-12-31', totalHaler: 1000 }),
      invoice('jan', { dueDate: '2027-01-01', totalHaler: 2000 }),
      invoice('invalid', { dueDate: '2026-02-31', totalHaler: 9999, lines: [line('99')] }),
    ];
    const y2026 = summarizeInvoicesByMonth(invoices, 2026);
    const y2027 = summarizeInvoicesByMonth(invoices, 2027);
    expect(y2026[11]).toMatchObject({ amountHaler: 1000, invoiceCount: 1 });
    expect(y2026.reduce((sum, row) => sum + row.amountHaler, 0)).toBe(1000);
    expect(y2027[0]).toMatchObject({ amountHaler: 2000, invoiceCount: 1 });
  });

  it('counts quantities of all lines regardless of their unit', () => {
    const rows = summarizeInvoicesByMonth(
      [
        invoice('mixed', {
          dueDate: '2026-05-10',
          lines: [
            { id: 'a', description: 'Výuka', quantity: '2', unit: 'hodina', unitPrice: '350' },
            { id: 'b', description: 'Pomůcky', quantity: '1.5', unit: 'ks', unitPrice: '100' },
          ],
        }),
      ],
      2026,
    );
    expect(rows[4].hours.toString()).toBe('3.5');
  });

  it('builds running totals from January through each month', () => {
    const months = summarizeInvoicesByMonth(
      [
        invoice('jan', { dueDate: '2026-01-10', totalHaler: 10000, lines: [line('1')] }),
        invoice('mar', { dueDate: '2026-03-10', totalHaler: 20000, lines: [line('2')] }),
      ],
      2026,
    );
    const cumulative = cumulativeFinanceSummaries(months);
    expect(cumulative[0]).toMatchObject({ cumulativeAmountHaler: 10000, cumulativeInvoiceCount: 1 });
    expect(cumulative[0].cumulativeHours.toString()).toBe('1');
    expect(cumulative[1]).toMatchObject({ cumulativeAmountHaler: 10000, cumulativeInvoiceCount: 1 });
    expect(cumulative[2]).toMatchObject({ cumulativeAmountHaler: 30000, cumulativeInvoiceCount: 2 });
    expect(cumulative[2].cumulativeHours.toString()).toBe('3');
    expect(cumulative[11]).toMatchObject({ cumulativeAmountHaler: 30000, cumulativeInvoiceCount: 2 });
  });

  it('lists final invoices due in a month sorted by due date and number', () => {
    const invoices = [
      invoice('b', { number: '2026002', dueDate: '2026-02-20' }),
      invoice('a', { number: '2026001', dueDate: '2026-02-20' }),
      invoice('c', { number: '2026003', dueDate: '2026-02-05', status: 'paid' }),
      invoice('d', { dueDate: '2026-02-05', status: 'voided' }),
      invoice('e', { dueDate: '2026-03-05' }),
    ];
    expect(invoicesDueInMonth(invoices, 2026, 2).map((item) => item.id)).toEqual(['c', 'a', 'b']);
  });
});

describe('finance calculation column totals', () => {
  function savedMonth(
    year: number,
    month: number,
    mandatoryPaymentsHaler: number,
    personalExpensesHaler: number,
  ): FinanceMonth {
    return {
      id: `${year}-${String(month).padStart(2, '0')}`,
      year,
      month,
      mandatoryPaymentsHaler,
      personalExpensesHaler,
      updatedAt: '2026-01-31T10:00:00.000Z',
    };
  }

  it('sums only saved months and adds the displayed monthly balances', () => {
    const months = summarizeInvoicesByMonth(
      [
        invoice('jan', { dueDate: '2026-01-10', totalHaler: 100000 }),
        invoice('feb', { dueDate: '2026-02-10', totalHaler: 50000 }),
        invoice('mar', { dueDate: '2026-03-10', totalHaler: 200000 }),
      ],
      2026,
    );
    const totals = summarizeFinanceCalculations(months, [
      savedMonth(2026, 1, 50000, 20000),
      savedMonth(2026, 3, 10000, 100000),
      savedMonth(2027, 1, 999999, 999999),
    ]);

    expect(totals).toEqual({
      savedMonthCount: 2,
      mandatoryPaymentsHaler: 60000,
      personalExpensesHaler: 120000,
      // 30 000 Kč from January + 90 000 Kč from March; unsaved February is excluded.
      balanceHaler: 120000,
    });
  });

  it('distinguishes no saved calculation from saved zero values', () => {
    const months = summarizeInvoicesByMonth(
      [invoice('jan', { dueDate: '2026-01-10', totalHaler: 100000 })],
      2026,
    );

    expect(summarizeFinanceCalculations(months, [savedMonth(2025, 1, 50000, 20000)])).toEqual({
      savedMonthCount: 0,
      mandatoryPaymentsHaler: 0,
      personalExpensesHaler: 0,
      balanceHaler: 0,
    });
    expect(summarizeFinanceCalculations(months, [savedMonth(2026, 1, 0, 0)])).toEqual({
      savedMonthCount: 1,
      mandatoryPaymentsHaler: 0,
      personalExpensesHaler: 0,
      balanceHaler: 100000,
    });
  });
});

describe('finance calculator', () => {
  it('derives the balance from income minus both inputs, including a negative result', () => {
    expect(financeBalanceHaler(500000, 120000, 80000)).toBe(300000);
    expect(financeBalanceHaler(100000, 60000, 70000)).toBe(-30000);
    expect(financeBalanceHaler(0, 0, 0)).toBe(0);
  });

  it('parses empty and Czech-formatted amounts into haléře', () => {
    expect(parseFinanceAmountInput('')).toEqual({ ok: true, haler: 0 });
    expect(parseFinanceAmountInput('   ')).toEqual({ ok: true, haler: 0 });
    expect(parseFinanceAmountInput(null)).toEqual({ ok: true, haler: 0 });
    expect(parseFinanceAmountInput('1500')).toEqual({ ok: true, haler: 150000 });
    expect(parseFinanceAmountInput('1 500,50')).toEqual({ ok: true, haler: 150050 });
    expect(parseFinanceAmountInput('0,01')).toEqual({ ok: true, haler: 1 });
    expect(parseFinanceAmountInput('999 999 999,99')).toEqual({ ok: true, haler: 99_999_999_999 });
  });

  it('rejects non-numeric, negative, too precise and excessively large amounts', () => {
    expect(parseFinanceAmountInput('abc')).toMatchObject({ ok: false });
    expect(parseFinanceAmountInput('-5')).toMatchObject({ ok: false });
    expect(parseFinanceAmountInput('12,345')).toMatchObject({ ok: false });
    expect(parseFinanceAmountInput('1000000000')).toMatchObject({ ok: false });
  });

  it('formats saved haléře back into an editable amount', () => {
    expect(financeAmountInputValue(150050).replace(/\s/g, ' ')).toBe('1 500,50');
    expect(financeAmountInputValue(0).replace(/\s/g, ' ')).toBe('0,00');
  });

  it('builds and parses stable month identifiers', () => {
    expect(financeMonthId(2026, 2)).toBe('2026-02');
    expect(parseFinanceMonthId('2026-02')).toEqual({ year: 2026, month: 2 });
    expect(parseFinanceMonthId('2026-13')).toBeNull();
    expect(parseFinanceMonthId('26-02')).toBeNull();
    expect(
      isValidFinanceMonthRow({
        id: '2026-02',
        year: 2026,
        month: 2,
        mandatoryPaymentsHaler: 0,
        personalExpensesHaler: 0,
        updatedAt: '2026-02-01T10:00:00.000Z',
      }),
    ).toBe(true);
    expect(
      isValidFinanceMonthRow({
        id: '2026-03',
        year: 2026,
        month: 2,
        mandatoryPaymentsHaler: 0,
        personalExpensesHaler: 0,
        updatedAt: '2026-02-01T10:00:00.000Z',
      }),
    ).toBe(false);
  });
});

describe('student invoiced total', () => {
  it('sums issued and paid invoices of the student across all dates', () => {
    const invoices = [
      invoice('a', { status: 'issued', dueDate: '2024-01-10', totalHaler: 100000 }),
      invoice('b', { status: 'paid', dueDate: '2026-12-10', totalHaler: 250050 }),
      invoice('c', { status: 'voided', totalHaler: 999999 }),
      invoice('d', { status: 'draft', totalHaler: null }),
      invoice('e', { studentId: 'pavel', totalHaler: 80000 }),
    ];
    expect(invoicedAmountForStudent(invoices, 'anna')).toBe(350050);
    expect(invoicedAmountForStudent(invoices, 'pavel')).toBe(80000);
    expect(invoicedAmountForStudent([], 'anna')).toBe(0);
  });
});
