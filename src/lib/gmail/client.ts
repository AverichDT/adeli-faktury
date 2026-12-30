import { getGmailClientId } from './config';

/** Minimal Gmail permission needed to send an invoice e-mail. */
export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
/** `openid email` lets us read the signed-in address for the From header. */
export const GMAIL_OAUTH_SCOPES = `openid email ${GMAIL_SEND_SCOPE}`;
export const GMAIL_GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
export const GMAIL_USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';

const SESSION_EXPIRY_MARGIN_MS = 60_000;
const SCRIPT_LOAD_TIMEOUT_MS = 15_000;

export const GMAIL_NOT_CONFIGURED_MESSAGE =
  'Odesílání přes Gmail není nastavené. Doplňte Google Client ID v Nastavení → Odesílání e-mailů přes Gmail.';
export const GMAIL_NETWORK_MESSAGE =
  'Nepodařilo se spojit s Gmailem. Zkontrolujte připojení k internetu a zkuste to znovu.';
export const GMAIL_SCRIPT_LOAD_MESSAGE =
  'Nepodařilo se načíst přihlášení k účtu Google. Zkontrolujte připojení k internetu a zkuste to znovu.';

export type GmailErrorCode = 'not-configured' | 'script-load' | 'auth-cancelled' | 'auth-failed' | 'network' | 'api';

export class GmailError extends Error {
  readonly code: GmailErrorCode;
  readonly status?: number;

  constructor(code: GmailErrorCode, message: string, options: { status?: number; cause?: unknown } = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'GmailError';
    this.code = code;
    this.status = options.status;
  }
}

/* ------------------------------------------------------------------ */
/* Google Identity Services typings                                    */
/* ------------------------------------------------------------------ */

export interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  token_type?: string;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClientConfig {
  client_id: string;
  scope: string;
  callback: (response: GoogleTokenResponse) => void;
  error_callback?: (error: { type?: string; message?: string }) => void;
}

interface GoogleTokenClient {
  requestAccessToken(overrides?: { prompt?: '' | 'none' | 'consent' | 'select_account' }): void;
}

export interface GoogleOAuth2 {
  initTokenClient(config: GoogleTokenClientConfig): GoogleTokenClient;
  revoke(token: string, done?: () => void): void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleOAuth2;
      };
    };
  }
}

/* ------------------------------------------------------------------ */
/* Script loading & in-memory session                                  */
/* ------------------------------------------------------------------ */

interface GmailSession {
  accessToken: string;
  email: string;
  expiresAt: number;
}

let session: GmailSession | null = null;
let scriptPromise: Promise<GoogleOAuth2> | null = null;

function getOAuth2(): GoogleOAuth2 | null {
  return window.google?.accounts?.oauth2 ?? null;
}

/** Starts loading the Google Identity Services script ahead of a user click. */
export function preloadGoogleIdentityServices(): void {
  if (getOAuth2() || scriptPromise) return;
  void loadGoogleIdentityServices().catch(() => {
    // Errors are reported later when the user explicitly asks to connect/send.
  });
}

export function loadGoogleIdentityServices(): Promise<GoogleOAuth2> {
  const existing = getOAuth2();
  if (existing) return Promise.resolve(existing);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<GoogleOAuth2>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GMAIL_GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.dataset.adeliGmailGis = 'true';

    let settled = false;
    const finish = (settle: () => void) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      settle();
    };
    const timeoutId = window.setTimeout(() => {
      script.remove();
      finish(() => reject(new GmailError('script-load', GMAIL_SCRIPT_LOAD_MESSAGE)));
    }, SCRIPT_LOAD_TIMEOUT_MS);

    script.addEventListener('load', () => {
      const oauth2 = getOAuth2();
      if (oauth2) finish(() => resolve(oauth2));
      else finish(() => reject(new GmailError('script-load', GMAIL_SCRIPT_LOAD_MESSAGE)));
    });
    script.addEventListener('error', () => {
      script.remove();
      finish(() => reject(new GmailError('script-load', GMAIL_SCRIPT_LOAD_MESSAGE)));
    });

    document.head.appendChild(script);
  }).catch((error: unknown) => {
    scriptPromise = null;
    throw error;
  });

  return scriptPromise;
}

/** Clears the in-memory access token (e.g. after it expires or on disconnect). */
export function clearGmailSession(): void {
  session = null;
}

/** Returns the currently connected Gmail address, if a valid session exists. */
export function getCachedGmailAccount(): { email: string } | null {
  if (!session) return null;
  if (session.expiresAt - SESSION_EXPIRY_MARGIN_MS <= Date.now()) {
    session = null;
    return null;
  }
  return { email: session.email };
}

function authErrorMessage(errorCode: string): string {
  switch (errorCode) {
    case 'access_denied':
      return 'Přihlášení k účtu Google bylo zrušeno. E-mail zůstal neodeslaný.';
    case 'popup_closed':
      return 'Okno přihlášení k účtu Google se zavřelo. Zkuste to prosím znovu.';
    case 'popup_failed_to_open':
      return 'Prohlížeč zablokoval okno přihlášení k účtu Google. Povolte vyskakovací okna a zkuste to znovu.';
    case 'interaction_required':
      return 'Přihlášení k účtu Google vyžaduje interakci. Klikněte prosím na přihlášení znovu.';
    default:
      return `Přihlášení k účtu Google se nepodařilo (${errorCode}). Zkuste to prosím znovu.`;
  }
}

function isCancelledAuthError(errorCode: string): boolean {
  return (
    errorCode === 'access_denied' ||
    errorCode === 'popup_closed' ||
    errorCode === 'popup_failed_to_open' ||
    errorCode === 'interaction_required'
  );
}

function requestGoogleAccessToken(
  oauth2: GoogleOAuth2,
  clientId: string,
): Promise<{ accessToken: string; expiresInSeconds: number }> {
  return new Promise((resolve, reject) => {
    let handled = false;
    const finish = (settle: () => void) => {
      if (handled) return;
      handled = true;
      settle();
    };

    let tokenClient: GoogleTokenClient;
    try {
      tokenClient = oauth2.initTokenClient({
        client_id: clientId,
        scope: GMAIL_OAUTH_SCOPES,
        callback: (response) => {
          if (response.error || !response.access_token) {
            const code = response.error || 'unknown_error';
            finish(() =>
              reject(
                new GmailError(
                  isCancelledAuthError(code) ? 'auth-cancelled' : 'auth-failed',
                  authErrorMessage(code),
                ),
              ),
            );
            return;
          }
          const accessToken = response.access_token;
          const expiresInSeconds =
            typeof response.expires_in === 'number' && Number.isFinite(response.expires_in) && response.expires_in > 0
              ? response.expires_in
              : 3600;
          finish(() => resolve({ accessToken, expiresInSeconds }));
        },
        error_callback: (error) => {
          const code = error?.type || 'unknown_error';
          finish(() =>
            reject(
              new GmailError(
                isCancelledAuthError(code) ? 'auth-cancelled' : 'auth-failed',
                authErrorMessage(code),
              ),
            ),
          );
        },
      });
    } catch (error) {
      reject(
        new GmailError('auth-failed', 'Přihlášení k účtu Google se nepodařilo spustit. Zkuste to prosím znovu.', {
          cause: error,
        }),
      );
      return;
    }

    try {
      tokenClient.requestAccessToken();
    } catch (error) {
      finish(() =>
        reject(
          new GmailError('auth-failed', 'Přihlášení k účtu Google se nepodařilo spustit. Zkuste to prosím znovu.', {
            cause: error,
          }),
        ),
      );
    }
  });
}

async function fetchGoogleAccountEmail(accessToken: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(GMAIL_USERINFO_URL, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
    });
  } catch (error) {
    throw new GmailError('network', GMAIL_NETWORK_MESSAGE, { cause: error });
  }

  if (!response.ok) {
    if (response.status === 401) {
      throw new GmailError('auth-failed', 'Přihlášení k účtu Google vypršelo. Zkuste to prosím znovu.', {
        status: response.status,
      });
    }
    throw new GmailError(
      'auth-failed',
      `Nepodařilo se zjistit přihlášený účet Gmailu (${response.status}). Zkuste to prosím znovu.`,
      { status: response.status },
    );
  }

  let data: { email?: string } | null;
  try {
    data = (await response.json()) as { email?: string };
  } catch {
    data = null;
  }
  const email = data?.email?.trim();
  if (!email) {
    throw new GmailError('auth-failed', 'Nepodařilo se zjistit přihlášený účet Gmailu. Zkuste se přihlásit znovu.');
  }
  return email;
}

export interface GmailSessionInfo {
  /** Short-lived OAuth access token; keep it in memory only. */
  accessToken: string;
  email: string;
  expiresAt: number;
}

/**
 * Returns a valid Gmail session, asking Google for an access token when needed.
 * Must normally be called from a user click so the Google popup is allowed.
 */
export async function ensureGmailSession(options: { force?: boolean } = {}): Promise<GmailSessionInfo> {
  if (!options.force && session && session.expiresAt - SESSION_EXPIRY_MARGIN_MS > Date.now()) {
    return { accessToken: session.accessToken, email: session.email, expiresAt: session.expiresAt };
  }

  const clientId = getGmailClientId();
  if (!clientId) throw new GmailError('not-configured', GMAIL_NOT_CONFIGURED_MESSAGE);

  // Call requestAccessToken synchronously when the GIS script is already loaded
  // (preloaded on the settings page / e-mail dialog) to preserve the user gesture.
  const existingOAuth2 = getOAuth2();
  const oauth2 = existingOAuth2 ?? (await loadGoogleIdentityServices());
  const token = await requestGoogleAccessToken(oauth2, clientId);
  const email = await fetchGoogleAccountEmail(token.accessToken);
  session = {
    accessToken: token.accessToken,
    email,
    expiresAt: Date.now() + token.expiresInSeconds * 1000,
  };
  return { accessToken: session.accessToken, email: session.email, expiresAt: session.expiresAt };
}

/** Explicitly connects a Gmail account (used by the Settings page). */
export async function connectGmail(): Promise<GmailSessionInfo> {
  const connected = await ensureGmailSession({ force: true });
  return connected;
}

/** Forgets the in-memory token and revokes it with Google when possible. */
export function disconnectGmail(): void {
  const token = session?.accessToken;
  session = null;
  if (!token) return;
  const oauth2 = getOAuth2();
  if (oauth2) {
    try {
      oauth2.revoke(token, () => {});
    } catch {
      // Revocation is best-effort; the local token is already discarded.
    }
  }
}

/* ------------------------------------------------------------------ */
/* Errors from Gmail API                                               */
/* ------------------------------------------------------------------ */

interface GoogleErrorPayload {
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

export function readGoogleErrorMessage(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return '';
  const error = (payload as GoogleErrorPayload).error;
  return typeof error?.message === 'string' ? error.message.trim() : '';
}
