export interface CzechAccountParts {
  prefix: string;
  account: string;
  bank: string;
}

export function normalizeIban(raw: string): string {
  return raw.replace(/[\s\u00a0\u202f]/g, '').toUpperCase();
}

/** Converts letters to numbers (A=10 … Z=35) and returns the remainder modulo 97. */
function mod97(alphanumeric: string): number {
  let remainder = 0n;
  const ninetySeven = 97n;
  for (const ch of alphanumeric) {
    const code = ch.charCodeAt(0);
    if (code >= 48 && code <= 57) {
      remainder = (remainder * 10n + BigInt(code - 48)) % ninetySeven;
    } else if (code >= 65 && code <= 90) {
      const value = BigInt(code - 55); // A=10 … Z=35
      remainder = (remainder * 100n + value) % ninetySeven;
    } else {
      return -1;
    }
  }
  return Number(remainder);
}

export function isValidIban(raw: string): boolean {
  const iban = normalizeIban(raw);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban)) return false;
  return mod97(iban.slice(4) + iban.slice(0, 4)) === 1;
}

export function isCzechIban(raw: string): boolean {
  const iban = normalizeIban(raw);
  return /^CZ\d{22}$/.test(iban) && isValidIban(iban);
}

/** Parses "19-2000145399/0800" or "2000145399/0800". */
export function parseCzechAccount(raw: string): CzechAccountParts | null {
  const compact = raw.replace(/[\s\u00a0\u202f]/g, '');
  const match = /^(?:(\d{1,6})-)?(\d{1,10})\/(\d{4})$/.exec(compact);
  if (!match) return null;
  const prefix = (match[1] ?? '').replace(/^0+/, '');
  const account = match[2].replace(/^0+/, '');
  const bank = match[3];
  if (!account) return null;
  return { prefix, account, bank };
}

export function formatCzechAccount(parts: CzechAccountParts): string {
  const prefix = parts.prefix ? `${parts.prefix}-` : '';
  return `${prefix}${parts.account}/${parts.bank}`;
}

/** Canonical form without leading zeros, or null when invalid. */
export function normalizeCzechAccount(raw: string): string | null {
  const parts = parseCzechAccount(raw);
  return parts ? formatCzechAccount(parts) : null;
}

/** Derives a Czech IBAN from a Czech account number. */
export function czechAccountToIban(raw: string): string | null {
  const parts = parseCzechAccount(raw);
  if (!parts) return null;
  const bban =
    parts.bank + parts.prefix.padStart(6, '0') + parts.account.padStart(10, '0');
  // Rearranged numeric form: BBAN + CZ00 (C=12, Z=35).
  const remainder = mod97(`${bban}123500`);
  if (remainder < 0) return null;
  const check = String(98 - remainder).padStart(2, '0');
  const iban = `CZ${check}${bban}`;
  return isValidIban(iban) ? iban : null;
}

/** Derives the Czech account number from a Czech IBAN. */
export function ibanToCzechAccount(raw: string): string | null {
  const iban = normalizeIban(raw);
  if (!isCzechIban(iban)) return null;
  const bban = iban.slice(4);
  const prefix = bban.slice(4, 10).replace(/^0+/, '');
  const account = bban.slice(10).replace(/^0+/, '');
  if (!account) return null;
  return formatCzechAccount({ prefix, account, bank: bban.slice(0, 4) });
}

export interface BankValidationResult {
  normalizedAccount: string;
  normalizedIban: string;
  accountError: string | null;
  ibanError: string | null;
}

export function validateAndNormalizeBankDetails(
  accountRaw: string,
  ibanRaw: string,
): BankValidationResult {
  let normalizedAccount = accountRaw.trim();
  const normalizedIban = normalizeIban(ibanRaw);
  let accountError: string | null = null;
  let ibanError: string | null = null;

  if (normalizedAccount) {
    const parsed = normalizeCzechAccount(normalizedAccount);
    if (!parsed) {
      accountError = 'Zadejte číslo účtu ve tvaru 123456789/0800 nebo 19-2000145399/0800.';
    } else {
      normalizedAccount = parsed;
    }
  }

  if (normalizedIban && !isValidIban(normalizedIban)) {
    ibanError = 'Zadejte platný IBAN, například CZ65 0800 0000 1920 0014 5399.';
  }

  if (!accountError && !ibanError && normalizedAccount && isCzechIban(normalizedIban)) {
    const derived = ibanToCzechAccount(normalizedIban);
    if (derived && derived !== normalizedAccount) {
      ibanError = 'IBAN neodpovídá zadanému číslu účtu. Zkontrolujte oba údaje.';
    }
  }

  return {
    normalizedAccount,
    normalizedIban,
    accountError,
    ibanError,
  };
}

/** IBAN shown on invoices/QR: explicit valid IBAN, otherwise derived from a Czech account. */
export function resolveCzechIban(accountRaw: string, ibanRaw: string): string | null {
  const iban = normalizeIban(ibanRaw);
  if (iban) return isCzechIban(iban) ? iban : null;
  const account = normalizeCzechAccount(accountRaw);
  return account ? czechAccountToIban(account) : null;
}
