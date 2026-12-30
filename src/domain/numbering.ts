import { LIMITS } from './constants';
import { yearOfIso } from './dates';
import type { PaymentMethod, SupplierSettings } from './types';

export const NUMBER_YEAR_TOKEN = '{ROK}';
export const NUMBER_SEQUENCE_TOKEN = '{PORADI}';

export const NUMBER_PATTERN_PLACEHOLDER = '{ROK}{PORADI}';

export interface NumberingSettings {
  numberPattern: string;
  numberPadding: number;
  resetNumberingYearly: boolean;
  nextNumber: number;
  nextNumberYear: number;
}

/** Returns a Czech error message, or null when the pattern is valid. */
export function validateNumberPattern(patternRaw: string, resetYearly: boolean): string | null {
  const pattern = patternRaw.trim();
  if (!pattern) return 'Zadejte formát čísla faktury.';
  if (pattern.length > 30) return 'Formát čísla může mít nejvýše 30 znaků.';
  if (pattern !== patternRaw) return 'Formát čísla nesmí začínat ani končit mezerou.';

  const stripped = pattern
    .replaceAll(NUMBER_YEAR_TOKEN, '')
    .replaceAll(NUMBER_SEQUENCE_TOKEN, '');
  if (/[{}]/.test(stripped)) {
    return 'Formát obsahuje neznámou značku. Použijte pouze {ROK} a {PORADI}.';
  }
  const sequenceCount = pattern.split(NUMBER_SEQUENCE_TOKEN).length - 1;
  if (sequenceCount !== 1) {
    return 'Formát musí obsahovat právě jednu značku {PORADI}.';
  }
  if (resetYearly && !pattern.includes(NUMBER_YEAR_TOKEN)) {
    return 'Při ročním resetu musí formát obsahovat značku {ROK}, jinak by se čísla opakovala.';
  }
  const sample = pattern
    .replaceAll(NUMBER_YEAR_TOKEN, '2026')
    .replaceAll(NUMBER_SEQUENCE_TOKEN, '1');
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9/-]*[A-Za-z0-9])?$/.test(sample)) {
    return 'Formát může obsahovat jen písmena, číslice, pomlčku a lomítko a nesmí začínat ani končit oddělovačem.';
  }
  return null;
}

export function formatInvoiceNumber(
  pattern: string,
  year: number,
  sequence: number,
  padding: number,
): string {
  return pattern
    .trim()
    .replaceAll(NUMBER_YEAR_TOKEN, String(year))
    .replaceAll(NUMBER_SEQUENCE_TOKEN, String(sequence).padStart(padding, '0'));
}

export interface AllocateNumberInput extends NumberingSettings {
  issueDate: string;
  existingNumbers: ReadonlySet<string>;
}

export interface AllocatedNumber {
  number: string;
  /** Sequence value actually used (after skipping already used numbers). */
  sequence: number;
  /** Year to store alongside the next sequence counter. */
  sequenceYear: number;
}

/**
 * Computes the next free invoice number. Used for previews and by the issue
 * transaction. Already used numbers are skipped, never reused.
 */
export function allocateInvoiceNumber(input: AllocateNumberInput): AllocatedNumber | null {
  if (validateNumberPattern(input.numberPattern, input.resetNumberingYearly) !== null) return null;
  if (!Number.isInteger(input.numberPadding) || input.numberPadding < 1 || input.numberPadding > 8) {
    return null;
  }
  const padding = input.numberPadding;
  const issueYear = yearOfIso(input.issueDate);
  const resetsThisYear = input.resetNumberingYearly && input.nextNumberYear !== issueYear;
  let sequence = resetsThisYear ? 1 : Math.max(1, Math.floor(input.nextNumber || 1));

  for (let attempt = 0; attempt < 100_000; attempt += 1) {
    const number = formatInvoiceNumber(input.numberPattern, issueYear, sequence, padding);
    if (!input.existingNumbers.has(number)) {
      return { number, sequence, sequenceYear: issueYear };
    }
    sequence += 1;
  }
  return null;
}

/** Settings preview for the current year, ignoring collisions with existing invoices. */
export function previewNextInvoiceNumber(
  settings: Pick<
    SupplierSettings,
    'numberPattern' | 'numberPadding' | 'resetNumberingYearly' | 'nextNumber' | 'nextNumberYear'
  >,
  currentYear: number,
): string | null {
  if (validateNumberPattern(settings.numberPattern, settings.resetNumberingYearly) !== null) {
    return null;
  }
  const sequence = settings.resetNumberingYearly && settings.nextNumberYear !== currentYear
    ? 1
    : Math.max(1, Math.floor(settings.nextNumber || 1));
  return formatInvoiceNumber(settings.numberPattern, currentYear, sequence, settings.numberPadding);
}

export function validateVariableSymbol(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (!/^\d+$/.test(value)) return 'Variabilní symbol může obsahovat pouze číslice.';
  if (value.length > LIMITS.maxVariableSymbolDigits) {
    return `Variabilní symbol může mít nejvýše ${LIMITS.maxVariableSymbolDigits} číslic.`;
  }
  return null;
}

/**
 * Manual value wins. Empty manual values are derived from the invoice number
 * for bank transfers (digits only, max. 10, without leading zeros).
 */
export function resolveVariableSymbol(
  manualRaw: string,
  invoiceNumber: string | null,
  paymentMethod: PaymentMethod,
): string {
  const manual = manualRaw.trim();
  if (manual) return manual;
  if (paymentMethod !== 'bank_transfer' || !invoiceNumber) return '';
  const digits = invoiceNumber.replace(/\D/g, '').replace(/^0+/, '');
  if (digits.length >= 1 && digits.length <= LIMITS.maxVariableSymbolDigits) return digits;
  return '';
}
