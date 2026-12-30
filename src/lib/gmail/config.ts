/**
 * Gmail integration configuration.
 *
 * The OAuth client ID for a browser app is public (there is no client secret),
 * so it can safely live in localStorage. It can also be supplied at build time
 * via VITE_GOOGLE_CLIENT_ID; a value saved in the UI takes precedence.
 */

export const GMAIL_CLIENT_ID_STORAGE_KEY = 'adeli.gmail.clientId';

/**
 * Default public OAuth client ID of the app (not a secret). It can be
 * overridden at build time via VITE_GOOGLE_CLIENT_ID or in Settings.
 */
export const DEFAULT_GMAIL_CLIENT_ID =
  '877651899677-rih9r9fpplnipdkvaosporkq085r9cb1.apps.googleusercontent.com';

const CLIENT_ID_PATTERN = /^\d+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/;

export function isValidGmailClientId(value: string): boolean {
  return CLIENT_ID_PATTERN.test(value.trim());
}

export function getEnvGmailClientId(): string {
  const raw = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  return typeof raw === 'string' ? raw.trim() : '';
}

export function getStoredGmailClientId(): string {
  try {
    return (window.localStorage.getItem(GMAIL_CLIENT_ID_STORAGE_KEY) ?? '').trim();
  } catch {
    return '';
  }
}

/** Effective client ID: user override from Settings, else env value, else built-in default. */
export function getGmailClientId(): string {
  return getStoredGmailClientId() || getEnvGmailClientId() || DEFAULT_GMAIL_CLIENT_ID;
}

/** Saves an override; pass null/empty to remove it (falling back to env, if any). */
export function saveGmailClientId(value: string | null): void {
  const trimmed = (value ?? '').trim();
  if (trimmed) window.localStorage.setItem(GMAIL_CLIENT_ID_STORAGE_KEY, trimmed);
  else window.localStorage.removeItem(GMAIL_CLIENT_ID_STORAGE_KEY);
}
