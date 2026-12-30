import Decimal from 'decimal.js';
import type { InvoiceLine } from './types';

Decimal.set({ precision: 24, rounding: Decimal.ROUND_HALF_UP });

const DECIMAL_PATTERN = /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)$/;

/** Accepts Czech (comma) and dot decimals, ignoring ordinary and non-breaking spaces. */
export function parseDecimal(raw: string | null | undefined): Decimal | null {
  if (raw == null) return null;
  const normalized = raw.replace(/[\s\u00a0\u202f]/g, '').trim();
  if (!normalized || !DECIMAL_PATTERN.test(normalized)) return null;
  try {
    const value = new Decimal(normalized.replace(',', '.'));
    return value.isFinite() ? value : null;
  } catch {
    return null;
  }
}

/**
 * Line amount in haléře: quantity × unit price, rounded half-up to whole haléře.
 * Returns null when either input is not a valid decimal.
 */
export function calculateLineAmountHaler(
  line: Pick<InvoiceLine, 'quantity' | 'unitPrice'>,
): number | null {
  const quantity = parseDecimal(line.quantity);
  const unitPrice = parseDecimal(line.unitPrice);
  if (!quantity || !unitPrice) return null;
  const amount = quantity.times(unitPrice).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  if (!amount.isFinite()) return null;
  const result = amount.toNumber();
  return Number.isSafeInteger(result) ? result : null;
}

/** Sum of all valid line amounts; invalid lines contribute 0. */
export function calculateTotalHaler(lines: readonly InvoiceLine[]): number {
  let total = 0;
  for (const line of lines) {
    const amount = calculateLineAmountHaler(line);
    if (amount != null) total += amount;
  }
  return Number.isSafeInteger(total) ? total : 0;
}

export function unitPriceToHaler(raw: string): number | null {
  const price = parseDecimal(raw);
  if (!price) return null;
  const haler = price.times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
  return Number.isSafeInteger(haler) ? haler : null;
}

export function countDecimalPlaces(raw: string): number | null {
  const value = parseDecimal(raw);
  return value ? value.decimalPlaces() : null;
}

const amountFormatter = new Intl.NumberFormat('cs-CZ', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const amountFormatterNoDecimals = new Intl.NumberFormat('cs-CZ', {
  maximumFractionDigits: 2,
});

/** 280000 -> "2 800,00" (Czech thousand separator, decimal comma). */
export function formatAmountNumber(haler: number): string {
  return amountFormatter.format(haler / 100);
}

/** 280000 -> "2 800,00 Kč" with a non-breaking space before the currency. */
export function formatMoney(haler: number): string {
  return `${formatAmountNumber(haler)}\u00a0Kč`;
}

/** Formats a CZK amount without trailing ",00" for compact UI labels. */
export function formatMoneyCompact(haler: number): string {
  return `${amountFormatterNoDecimals.format(haler / 100)}\u00a0Kč`;
}

const quantityFormatter = new Intl.NumberFormat('cs-CZ', {
  maximumFractionDigits: 3,
});

/** "1.5" -> "1,5"; invalid input is returned unchanged. */
export function formatQuantityCs(raw: string): string {
  const value = parseDecimal(raw);
  return value ? quantityFormatter.format(value.toNumber()) : raw;
}

const priceFormatter = new Intl.NumberFormat('cs-CZ', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "350" -> "350,00" */
export function formatPriceCs(raw: string): string {
  const value = parseDecimal(raw);
  return value ? priceFormatter.format(value.toNumber()) : raw;
}
