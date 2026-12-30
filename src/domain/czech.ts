/** Czech plural forms: 1 faktura, 2–4 faktury, 0/5+ faktur. */
export function pluralCs(count: number, forms: readonly [string, string, string]): string {
  const n = Math.abs(count);
  if (n === 1) return forms[0];
  if (n >= 2 && n <= 4) return forms[1];
  return forms[2];
}

/** Diacritics-insensitive, case-insensitive text used for search. */
export function normalizeForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('cs-CZ')
    .trim();
}

export const czechCollator = new Intl.Collator('cs-CZ', {
  sensitivity: 'base',
  numeric: true,
});

export function compareCzech(a: string, b: string): number {
  return czechCollator.compare(a, b);
}

/** "12345" -> "123 45"; non-Czech/partial input is returned trimmed. */
export function formatPostalCode(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length === 5) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  return value.trim();
}

export function isValidPostalCode(value: string): boolean {
  return /^\d{3}\s?\d{2}$/.test(value.trim());
}

export function isValidEmail(value: string): boolean {
  const email = value.trim();
  if (!email) return true;
  if (email.length > 254) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function stripDiacritics(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}
