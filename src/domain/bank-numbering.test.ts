import { describe, expect, it } from 'vitest';
import {
  czechAccountToIban,
  ibanToCzechAccount,
  isCzechIban,
  isValidIban,
  normalizeCzechAccount,
  normalizeIban,
  resolveCzechIban,
  validateAndNormalizeBankDetails,
} from './bank';
import {
  allocateInvoiceNumber,
  formatInvoiceNumber,
  previewNextInvoiceNumber,
  resolveVariableSymbol,
  validateNumberPattern,
  validateVariableSymbol,
} from './numbering';
import { buildSpdString } from './spd';

describe('Czech bank accounts and IBAN', () => {
  it('derives the Czech IBAN from an account number and back', () => {
    const iban = czechAccountToIban('19-2000145399/0800');
    expect(iban).toBe('CZ6508000000192000145399');
    expect(isValidIban(iban!)).toBe(true);
    expect(isCzechIban(iban!)).toBe(true);
    expect(ibanToCzechAccount(iban!)).toBe('19-2000145399/0800');
    expect(czechAccountToIban('2000145399/0800')).toBe('CZ7908000000002000145399');
    expect(czechAccountToIban('19-2000145399/0800')).toBe('CZ6508000000192000145399');
  });

  it('canonicalizes Czech account numbers', () => {
    expect(normalizeCzechAccount(' 000019-2000145399 / 0800 ')).toBe('19-2000145399/0800');
    expect(normalizeCzechAccount('123456789/0800')).toBe('123456789/0800');
    expect(normalizeCzechAccount('12345678901/0800')).toBeNull();
    expect(normalizeCzechAccount('abc/0800')).toBeNull();
    expect(normalizeCzechAccount('0000000000/0800')).toBeNull();
  });

  it('normalizes and validates IBAN', () => {
    expect(normalizeIban('cz65 0800 0000 1920 0014 5399')).toBe('CZ6508000000192000145399');
    expect(isValidIban('CZ65 0800 0000 1920 0014 5399')).toBe(true);
    expect(isValidIban('CZ6608000000192000145399')).toBe(false);
    expect(isValidIban('not-an-iban')).toBe(false);
    expect(isCzechIban('DE89370400440532013000')).toBe(false);
  });

  it('normalizes valid bank details and rejects invalid or mismatched pairs', () => {
    const ok = validateAndNormalizeBankDetails('19-2000145399/0800', 'cz65 0800 0000 1920 0014 5399');
    expect(ok.normalizedAccount).toBe('19-2000145399/0800');
    expect(ok.normalizedIban).toBe('CZ6508000000192000145399');
    expect(ok.accountError).toBeNull();
    expect(ok.ibanError).toBeNull();

    const badAccount = validateAndNormalizeBankDetails('12345678901/0800', '');
    expect(badAccount.accountError).toContain('číslo účtu');

    const badIban = validateAndNormalizeBankDetails('', 'CZ00');
    expect(badIban.ibanError).toContain('IBAN');

    const mismatch = validateAndNormalizeBankDetails('123456789/0800', 'CZ6508000000192000145399');
    expect(mismatch.ibanError).toContain('neodpovídá');
  });

  it('resolves a Czech IBAN for QR payment', () => {
    expect(resolveCzechIban('19-2000145399/0800', '')).toBe('CZ6508000000192000145399');
    expect(resolveCzechIban('', 'CZ6508000000192000145399')).toBe('CZ6508000000192000145399');
    expect(resolveCzechIban('', 'DE89370400440532013000')).toBeNull();
    expect(resolveCzechIban('', '')).toBeNull();
  });
});

describe('QR Platba (SPD 1.0)', () => {
  it('builds the exact SPD payload', () => {
    expect(
      buildSpdString({
        iban: 'CZ6508000000192000145399',
        amountHaler: 280000,
        variableSymbol: '2026001',
        message: 'Faktura 2026001',
      }),
    ).toBe(
      'SPD*1.0*ACC:CZ6508000000192000145399*AM:2800.00*CC:CZK*X-VS:2026001*MSG:Faktura 2026001',
    );
  });

  it('formats haléře with a dot and strips diacritics from the message', () => {
    const spd = buildSpdString({
      iban: 'CZ65 0800 0000 1920 0014 5399',
      amountHaler: 123456,
      variableSymbol: '42',
      message: 'Platba za výuku – říjen 2026!',
    });
    expect(spd).toContain('*AM:1234.56*CC:CZK*X-VS:42*MSG:Platba za vyuku - rijen 2026');
    expect(spd).not.toMatch(/[^\x20-\x7E]/);
  });

  it('omits an empty variable symbol and rejects invalid inputs', () => {
    expect(
      buildSpdString({ iban: 'CZ6508000000192000145399', amountHaler: 100, variableSymbol: '' }),
    ).toBe('SPD*1.0*ACC:CZ6508000000192000145399*AM:1.00*CC:CZK');
    expect(buildSpdString({ iban: 'DE89370400440532013000', amountHaler: 100 })).toBeNull();
    expect(buildSpdString({ iban: 'CZ6508000000192000145399', amountHaler: 0 })).toBeNull();
    expect(
      buildSpdString({ iban: 'CZ6508000000192000145399', amountHaler: 100, variableSymbol: '12a' }),
    ).toBeNull();
  });
});

describe('invoice numbering', () => {
  const base = {
    numberPattern: '{ROK}{PORADI}',
    numberPadding: 3,
    resetNumberingYearly: true,
    nextNumber: 1,
    nextNumberYear: 2026,
  };

  it('validates numbering patterns', () => {
    expect(validateNumberPattern('{ROK}{PORADI}', true)).toBeNull();
    expect(validateNumberPattern('{ROK}-{PORADI}', true)).toBeNull();
    expect(validateNumberPattern('FAK/{PORADI}', false)).toBeNull();
    expect(validateNumberPattern('{PORADI}', false)).toBeNull();
    expect(validateNumberPattern('{PORADI}', true)).toContain('{ROK}');
    expect(validateNumberPattern('{ROK}', true)).toContain('{PORADI}');
    expect(validateNumberPattern('{ROK}{PORADI}{PORADI}', true)).toContain('právě jednu');
    expect(validateNumberPattern('{ROK}-{ROK}-{PORADI}', true)).toBeNull();
    expect(validateNumberPattern('{ROK}-{YEAR}', true)).toContain('neznámou');
    expect(validateNumberPattern('-{PORADI}', false)).toContain('oddělovačem');
    expect(validateNumberPattern('{ROK} {PORADI}', false)).toContain('oddělovačem');
    expect(validateNumberPattern('', true)).toContain('Zadejte');
  });

  it('formats numbers with zero padding', () => {
    expect(formatInvoiceNumber('{ROK}{PORADI}', 2026, 1, 3)).toBe('2026001');
    expect(formatInvoiceNumber('{ROK}-{PORADI}', 2026, 42, 4)).toBe('2026-0042');
    expect(formatInvoiceNumber('FAK/{PORADI}', 2026, 7, 2)).toBe('FAK/07');
    expect(formatInvoiceNumber('{PORADI}', 2026, 1000, 3)).toBe('1000');
  });

  it('allocates the next number and resets yearly', () => {
    const used = new Set<string>();
    expect(allocateInvoiceNumber({ ...base, issueDate: '2026-12-30', existingNumbers: used })).toEqual({
      number: '2026001',
      sequence: 1,
      sequenceYear: 2026,
    });
    expect(
      allocateInvoiceNumber({
        ...base,
        nextNumber: 15,
        nextNumberYear: 2026,
        issueDate: '2027-01-02',
        existingNumbers: used,
      }),
    ).toEqual({ number: '2027001', sequence: 1, sequenceYear: 2027 });
    expect(
      allocateInvoiceNumber({
        ...base,
        nextNumber: 15,
        nextNumberYear: 2026,
        issueDate: '2026-12-30',
        existingNumbers: used,
      }),
    ).toEqual({ number: '2026015', sequence: 15, sequenceYear: 2026 });
  });

  it('never reuses an existing number and continues the sequence', () => {
    const used = new Set(['2026001', '2026002', '2026004']);
    expect(
      allocateInvoiceNumber({ ...base, nextNumber: 1, issueDate: '2026-05-01', existingNumbers: used }),
    ).toEqual({ number: '2026003', sequence: 3, sequenceYear: 2026 });
    expect(
      allocateInvoiceNumber({ ...base, nextNumber: 2, issueDate: '2026-05-01', existingNumbers: used }),
    ).toEqual({ number: '2026003', sequence: 3, sequenceYear: 2026 });
    expect(
      allocateInvoiceNumber({ ...base, nextNumber: 4, issueDate: '2026-05-01', existingNumbers: used }),
    ).toEqual({ number: '2026005', sequence: 5, sequenceYear: 2026 });
  });

  it('supports continuous numbering with a year token', () => {
    const used = new Set<string>(['2027-0030']);
    const result = allocateInvoiceNumber({
      ...base,
      resetNumberingYearly: false,
      nextNumber: 30,
      nextNumberYear: 2026,
      numberPattern: '{ROK}-{PORADI}',
      numberPadding: 4,
      issueDate: '2027-02-01',
      existingNumbers: used,
    });
    expect(result).toEqual({ number: '2027-0031', sequence: 31, sequenceYear: 2027 });
  });

  it('previews the settings number for the current year', () => {
    expect(previewNextInvoiceNumber(base, 2026)).toBe('2026001');
    expect(previewNextInvoiceNumber({ ...base, nextNumber: 12 }, 2026)).toBe('2026012');
    expect(previewNextInvoiceNumber({ ...base, nextNumber: 12 }, 2027)).toBe('2027001');
    expect(previewNextInvoiceNumber({ ...base, resetNumberingYearly: false, nextNumber: 12 }, 2027)).toBe('2027012');
    expect(previewNextInvoiceNumber({ ...base, numberPattern: '{ROK}' }, 2026)).toBeNull();
  });
});

describe('variable symbol', () => {
  it('validates numeric variable symbols', () => {
    expect(validateVariableSymbol('')).toBeNull();
    expect(validateVariableSymbol('0123456789')).toBeNull();
    expect(validateVariableSymbol('12345678901')).toContain('nejvýše 10');
    expect(validateVariableSymbol('12a')).toContain('pouze číslice');
  });

  it('derives the variable symbol for bank transfers unless entered manually', () => {
    expect(resolveVariableSymbol('', '2026001', 'bank_transfer')).toBe('2026001');
    expect(resolveVariableSymbol('', 'FAK/2026/001', 'bank_transfer')).toBe('2026001');
    expect(resolveVariableSymbol('', '0001', 'bank_transfer')).toBe('1');
    expect(resolveVariableSymbol('', '2026001', 'cash')).toBe('');
    expect(resolveVariableSymbol(' 999 ', '2026001', 'bank_transfer')).toBe('999');
    expect(resolveVariableSymbol('', '1234567890123', 'bank_transfer')).toBe('');
    expect(resolveVariableSymbol('', null, 'bank_transfer')).toBe('');
  });
});
