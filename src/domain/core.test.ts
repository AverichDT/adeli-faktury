import { describe, expect, it } from 'vitest';
import { formatPostalCode, isValidEmail, isValidPostalCode, normalizeForSearch, pluralCs } from './czech';
import {
  addDaysIso,
  endOfMonthIso,
  formatDateCs,
  formatDateTimeCs,
  formatLongDateCs,
  isIsoDate,
  todayIso,
} from './dates';
import { buildInvoiceEmailDraft, buildInvoiceReminderDraft, buildPdfFileName } from './email';
import {
  calculateLineAmountHaler,
  calculateTotalHaler,
  countDecimalPlaces,
  formatMoney,
  formatPriceCs,
  formatQuantityCs,
  parseDecimal,
} from './money';

const normalized = (value: string) => value.replace(/\s/g, ' ');

describe('Czech helpers', () => {
  it('uses correct plural forms', () => {
    const forms = ['faktura', 'faktury', 'faktur'] as const;
    expect(pluralCs(1, forms)).toBe('faktura');
    expect(pluralCs(2, forms)).toBe('faktury');
    expect(pluralCs(4, forms)).toBe('faktury');
    expect(pluralCs(0, forms)).toBe('faktur');
    expect(pluralCs(5, forms)).toBe('faktur');
  });

  it('normalizes text for diacritics-insensitive search', () => {
    expect(normalizeForSearch('  Adéla Nováková  ')).toBe('adela novakova');
    expect(normalizeForSearch('ŘEDITEL')).toBe('reditel');
  });

  it('formats and validates postal codes', () => {
    expect(formatPostalCode('11000')).toBe('110 00');
    expect(formatPostalCode('110 00')).toBe('110 00');
    expect(isValidPostalCode('110 00')).toBe(true);
    expect(isValidPostalCode('11000')).toBe(true);
    expect(isValidPostalCode('1100')).toBe(false);
    expect(formatPostalCode('123')).toBe('123');
  });

  it('validates e-mail addresses leniently but sensibly', () => {
    expect(isValidEmail('')).toBe(true);
    expect(isValidEmail('jana@example.cz')).toBe(true);
    expect(isValidEmail('jana.novakova+test@example.co.uk')).toBe(true);
    expect(isValidEmail('jana@')).toBe(false);
    expect(isValidEmail('jana example.cz')).toBe(false);
  });
});

describe('money and Czech number formatting', () => {
  it('parses Czech and dot decimals, including spaces', () => {
    expect(parseDecimal('1,5')?.toNumber()).toBe(1.5);
    expect(parseDecimal('1.5')?.toNumber()).toBe(1.5);
    expect(parseDecimal(' 1 234,50 ')?.toNumber()).toBe(1234.5);
    expect(parseDecimal('1\u00a0234,5')?.toNumber()).toBe(1234.5);
    expect(parseDecimal('')).toBeNull();
    expect(parseDecimal('abc')).toBeNull();
    expect(parseDecimal('1,2,3')).toBeNull();
  });

  it('calculates line amounts in haléře with half-up rounding', () => {
    expect(calculateLineAmountHaler({ quantity: '8', unitPrice: '350' })).toBe(280000);
    expect(calculateLineAmountHaler({ quantity: '1,5', unitPrice: '350' })).toBe(52500);
    expect(calculateLineAmountHaler({ quantity: '0,5', unitPrice: '0,01' })).toBe(1);
    expect(calculateLineAmountHaler({ quantity: '', unitPrice: '100' })).toBeNull();
  });

  it('sums only valid lines', () => {
    expect(
      calculateTotalHaler([
        { id: '1', description: 'A', quantity: '8', unit: 'hodina', unitPrice: '350' },
        { id: '2', description: 'B', quantity: '2', unit: 'hodina', unitPrice: '400,50' },
        { id: '3', description: 'C', quantity: '', unit: 'hodina', unitPrice: '100' },
      ]),
    ).toBe(280000 + 80100);
  });

  it('counts decimal places', () => {
    expect(countDecimalPlaces('1,5')).toBe(1);
    expect(countDecimalPlaces('350')).toBe(0);
    expect(countDecimalPlaces('1,250')).toBe(2);
    expect(countDecimalPlaces('abc')).toBeNull();
  });

  it('formats amounts and prices in Czech style', () => {
    expect(normalized(formatMoney(280000))).toBe('2 800,00 Kč');
    expect(normalized(formatMoney(123456789))).toBe('1 234 567,89 Kč');
    expect(normalized(formatPriceCs('2800'))).toBe('2 800,00');
    expect(formatQuantityCs('1.500')).toBe('1,5');
    expect(formatQuantityCs('8')).toBe('8');
    expect(formatQuantityCs('abc')).toBe('abc');
  });
});

describe('date helpers', () => {
  it('validates real ISO dates only', () => {
    expect(isIsoDate('2026-12-30')).toBe(true);
    expect(isIsoDate('2026-02-31')).toBe(false);
    expect(isIsoDate('2026-13-01')).toBe(false);
    expect(isIsoDate('30.12.2026')).toBe(false);
    expect(isIsoDate('')).toBe(false);
  });

  it('adds days and crosses months and years correctly', () => {
    expect(addDaysIso('2026-12-30', 7)).toBe('2027-01-06');
    expect(addDaysIso('2028-02-25', 7)).toBe('2028-03-03');
    expect(addDaysIso('2026-01-31', 0)).toBe('2026-01-31');
    expect(addDaysIso('invalid', 7)).toBe('');
    expect(addDaysIso('2026-12-30', -1)).toBe('2026-12-29');
  });

  it('returns month end and today in ISO form', () => {
    expect(endOfMonthIso('2026-02-10')).toBe('2026-02-28');
    expect(endOfMonthIso('2028-02-10')).toBe('2028-02-29');
    expect(todayIso(new Date(2026, 11, 30, 23, 59))).toBe('2026-12-30');
  });

  it('formats dates and timestamps for Czech users', () => {
    expect(formatDateCs('2026-12-30')).toBe('30. 12. 2026');
    expect(formatDateCs('')).toBe('—');
    expect(formatDateTimeCs(new Date(2026, 0, 5, 9, 7).toISOString())).toBe('5. 1. 2026 09:07');
    expect(formatDateTimeCs(null)).toBe('—');
    expect(formatLongDateCs(new Date(2026, 11, 31, 12))).toBe('Čtvrtek 31. prosince 2026');
    expect(formatLongDateCs(new Date('invalid'))).toBe('—');
  });
});

describe('invoice e-mail template', () => {
  const input = {
    customerEmail: 'jana@example.cz',
    invoiceNumber: '2026001',
    totalHaler: 280000,
    dueDate: '2027-01-06',
    supplierName: 'Mgr. Adéla Nováková',
  };

  it('builds the fixed Czech invoice e-mail draft without a teacher e-mail', () => {
    const draft = buildInvoiceEmailDraft(input);
    expect(draft.to).toBe('jana@example.cz');
    expect(draft.subject).toBe('Lekce angličtiny - Faktura č. 2026001');
    expect(draft.body.replace(/\u00a0/g, ' ')).toBe(
      [
        'Krásný den,',
        '',
        'v příloze zasílám fakturu č. 2026001 na částku 2 800,00 Kč splatnou dne 6. 1. 2027.',
        '',
        'Děkuji za úhradu,',
        'Mgr. Adéla Nováková',
      ].join('\r\n'),
    );
    expect(draft.body).not.toContain('@');
  });

  it('builds the fixed Czech reminder draft without a teacher e-mail', () => {
    const draft = buildInvoiceReminderDraft(input);
    expect(draft.to).toBe('jana@example.cz');
    expect(draft.subject).toBe('Upomínka - Lekce angličtiny - Faktura č. 2026001');
    expect(draft.body.replace(/\u00a0/g, ' ')).toBe(
      [
        'Krásný den,',
        '',
        'připomínám úhradu faktury č. 2026001 na částku 2 800,00 Kč, která byla splatná dne 6. 1. 2027.',
        '',
        'Děkuji,',
        'Mgr. Adéla Nováková',
      ].join('\r\n'),
    );
    expect(draft.body).not.toContain('@');
  });

  it('sanitizes PDF file names', () => {
    expect(buildPdfFileName('2026001')).toBe('Faktura-2026001.pdf');
    expect(buildPdfFileName('FAK/2026/001')).toBe('Faktura-FAK-2026-001.pdf');
    expect(buildPdfFileName('2026/001')).toBe('Faktura-2026-001.pdf');
    expect(buildPdfFileName(null, true)).toBe('Faktura-koncept.pdf');
  });
});
