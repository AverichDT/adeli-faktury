import { stripDiacritics } from './czech';
import { isCzechIban, normalizeIban } from './bank';
import { CURRENCY_CODE, LIMITS } from './constants';

export interface SpdPaymentInput {
  iban: string;
  amountHaler: number;
  variableSymbol?: string;
  message?: string;
  currency?: string;
}

/**
 * Builds a Czech QR Platba (SPD 1.0) string.
 * Example: SPD*1.0*ACC:CZ6508000000192000145399*AM:2800.00*CC:CZK*X-VS:2026001*MSG:Faktura 2026001
 */
export function buildSpdString(input: SpdPaymentInput): string | null {
  const iban = normalizeIban(input.iban);
  if (!isCzechIban(iban)) return null;
  if (!Number.isSafeInteger(input.amountHaler) || input.amountHaler <= 0) return null;
  if (input.amountHaler > LIMITS.maxTotalHaler) return null;

  const amount = (input.amountHaler / 100).toFixed(2);
  const currency = (input.currency ?? CURRENCY_CODE).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) return null;

  const fields = [`ACC:${iban}`, `AM:${amount}`, `CC:${currency}`];

  const vs = (input.variableSymbol ?? '').trim();
  if (vs) {
    if (!/^\d{1,10}$/.test(vs)) return null;
    fields.push(`X-VS:${vs}`);
  }

  if (input.message) {
    const message = stripDiacritics(input.message)
      .replace(/[–—]/g, '-')
      .replace(/[^A-Za-z0-9 .,:()-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
    if (message) fields.push(`MSG:${message}`);
  }

  return ['SPD*1.0', ...fields].join('*');
}
