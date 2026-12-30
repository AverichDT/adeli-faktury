import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearGmailSession,
  connectGmail,
  disconnectGmail,
  getCachedGmailAccount,
  GMAIL_OAUTH_SCOPES,
  GMAIL_USERINFO_URL,
  type GoogleOAuth2,
  type GoogleTokenResponse,
} from './client';
import { DEFAULT_GMAIL_CLIENT_ID, saveGmailClientId } from './config';
import { GMAIL_SEND_URL, sendInvoiceEmailViaGmail } from './sendInvoiceEmail';

const CLIENT_ID = '123456789012-testclient.apps.googleusercontent.com';
const ACCOUNT_EMAIL = 'adela.testy@gmail.com';

interface OAuthMock {
  oauth2: GoogleOAuth2;
  initTokenClient: ReturnType<typeof vi.fn>;
  revoke: ReturnType<typeof vi.fn>;
  configs: Array<{ client_id: string; scope: string; callback: (response: GoogleTokenResponse) => void }>;
  requestAccessToken: ReturnType<typeof vi.fn>;
}

function installOAuth(tokenResponse: GoogleTokenResponse = {
  access_token: 'test-access-token',
  expires_in: 3600,
  scope: GMAIL_OAUTH_SCOPES,
}): OAuthMock {
  const configs: OAuthMock['configs'] = [];
  const requestAccessToken = vi.fn();
  const initTokenClient = vi.fn((config: OAuthMock['configs'][number]) => {
    configs.push(config);
    return {
      requestAccessToken: () => {
        requestAccessToken();
        queueMicrotask(() => config.callback(tokenResponse));
      },
    };
  });
  const revoke = vi.fn();
  const oauth2 = { initTokenClient, revoke } as unknown as GoogleOAuth2;
  window.google = { accounts: { oauth2 } };
  return { oauth2, initTokenClient, revoke, configs, requestAccessToken };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function decodeBase64Url(value: string): string {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}

function input() {
  return {
    to: 'jana@example.cz',
    subject: 'Faktura č. 2026001 – Mgr. Adéla Nováková',
    body: 'Dobrý den,\r\n\r\nv příloze zasílám fakturu č. 2026001.',
    fromName: 'Mgr. Adéla Nováková',
    replyTo: 'adela@example.cz',
    attachment: {
      fileName: 'Faktura-2026001.pdf',
      blob: new Blob(['%PDF-1.4 test obsah'], { type: 'application/pdf' }),
      contentType: 'application/pdf',
    },
  };
}

beforeEach(() => {
  clearGmailSession();
  window.localStorage.clear();
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');
  saveGmailClientId(CLIENT_ID);
});

afterEach(() => {
  clearGmailSession();
  window.localStorage.clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, 'google');
});

describe('Gmail sending', () => {
  it('uses the built-in default client ID when no override or env value is present', async () => {
    saveGmailClientId(null);
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');
    const oauth = installOAuth();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
        if (String(url) === GMAIL_USERINFO_URL) return jsonResponse({ email: ACCOUNT_EMAIL });
        return jsonResponse({ id: 'msg-default' });
      }),
    );

    await expect(sendInvoiceEmailViaGmail(input())).resolves.toEqual({
      id: 'msg-default',
      from: ACCOUNT_EMAIL,
    });
    expect(oauth.configs[0].client_id).toBe(DEFAULT_GMAIL_CLIENT_ID);
  });

  it('authenticates with gmail.send, resolves the Gmail address and sends raw MIME with the PDF attached', async () => {
    const oauth = installOAuth();
    const fetchMock = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
      const href = String(url);
      if (href === GMAIL_USERINFO_URL) {
        return jsonResponse({ email: ACCOUNT_EMAIL, email_verified: true });
      }
      if (href === GMAIL_SEND_URL) {
        return jsonResponse({ id: 'msg-123', threadId: 'thread-123' });
      }
      throw new Error(`Unexpected fetch: ${href}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await sendInvoiceEmailViaGmail(input());

    expect(result).toEqual({ id: 'msg-123', from: ACCOUNT_EMAIL });
    expect(oauth.initTokenClient).toHaveBeenCalledTimes(1);
    expect(oauth.configs[0].client_id).toBe(CLIENT_ID);
    expect(oauth.configs[0].scope).toContain('https://www.googleapis.com/auth/gmail.send');
    expect(oauth.configs[0].scope).toContain('email');
    expect(oauth.requestAccessToken).toHaveBeenCalledTimes(1);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [userinfoUrl, userinfoInit] = fetchMock.mock.calls[0];
    expect(String(userinfoUrl)).toBe(GMAIL_USERINFO_URL);
    expect((userinfoInit?.headers as Record<string, string>).Authorization).toBe('Bearer test-access-token');

    const [sendUrl, sendInit] = fetchMock.mock.calls[1];
    expect(String(sendUrl)).toBe(GMAIL_SEND_URL);
    expect(sendInit?.method).toBe('POST');
    expect((sendInit?.headers as Record<string, string>).Authorization).toBe('Bearer test-access-token');
    const body = JSON.parse(String(sendInit?.body)) as { raw: string };
    expect(body.raw).toMatch(/^[A-Za-z0-9_-]+$/);

    const mime = decodeBase64Url(body.raw);
    expect(mime).toContain(`From: =?UTF-8?B?`);
    expect(mime).toContain(`<${ACCOUNT_EMAIL}>`);
    expect(mime).toContain('To: jana@example.cz\r\n');
    expect(mime).toContain('Reply-To: adela@example.cz\r\n');
    expect(mime).toMatch(/^Subject: =\?UTF-8\?B\?/m);
    expect(mime).toContain('Content-Type: application/pdf; name="Faktura-2026001.pdf"\r\n');
    expect(mime).toContain('Content-Disposition: attachment; filename="Faktura-2026001.pdf"\r\n');
    // The PDF bytes are present as a base64 part.
    expect(mime).toContain('JVBERi0xLjQgdGVzdCBvYnNhaA==');
  });

  it('reuses the in-memory session for another send without asking Google again', async () => {
    const oauth = installOAuth();
    const fetchMock = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
      if (String(url) === GMAIL_USERINFO_URL) return jsonResponse({ email: ACCOUNT_EMAIL });
      return jsonResponse({ id: 'msg-123' });
    });
    vi.stubGlobal('fetch', fetchMock);

    await sendInvoiceEmailViaGmail(input());
    await sendInvoiceEmailViaGmail(input());

    expect(oauth.initTokenClient).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(3); // userinfo + two sends
    expect(getCachedGmailAccount()).toEqual({ email: ACCOUNT_EMAIL });
  });

  it('maps a closed Google popup to a cancelled-auth error without calling the API', async () => {
    installOAuth({ error: 'popup_closed' });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(sendInvoiceEmailViaGmail(input())).rejects.toMatchObject({
      code: 'auth-cancelled',
      message: expect.stringContaining('zavřelo'),
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('explains a Gmail API 403 error with the API / test-user hint and Google detail', async () => {
    installOAuth();
    const fetchMock = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
      if (String(url) === GMAIL_USERINFO_URL) return jsonResponse({ email: ACCOUNT_EMAIL });
      return jsonResponse(
        {
          error: {
            code: 403,
            message: 'Gmail API has not been used in project 123 before or it is disabled.',
            status: 'PERMISSION_DENIED',
          },
        },
        403,
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(sendInvoiceEmailViaGmail(input())).rejects.toMatchObject({
      code: 'api',
      status: 403,
      message: expect.stringContaining('Gmail API'),
    });
    await expect(sendInvoiceEmailViaGmail(input())).rejects.toThrow('testovací uživatele');
  });

  it('clears the session after a 401 so the next attempt asks for a fresh token', async () => {
    const oauth = installOAuth();
    const fetchMock = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
      if (String(url) === GMAIL_USERINFO_URL) return jsonResponse({ email: ACCOUNT_EMAIL });
      return jsonResponse({ error: { code: 401, message: 'Invalid Credentials' } }, 401);
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(sendInvoiceEmailViaGmail(input())).rejects.toMatchObject({
      code: 'api',
      status: 401,
      message: expect.stringContaining('vypršelo'),
    });
    expect(getCachedGmailAccount()).toBeNull();
    expect(oauth.initTokenClient).toHaveBeenCalledTimes(1);
  });

  it('reports a network failure with an internet-connection hint', async () => {
    installOAuth();
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));

    await expect(sendInvoiceEmailViaGmail(input())).rejects.toMatchObject({
      code: 'network',
      message: expect.stringContaining('připojení k internetu'),
    });
  });

  it('connects and disconnects Gmail, revoking the token with Google', async () => {
    const oauth = installOAuth();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ email: ACCOUNT_EMAIL })),
    );

    const connected = await connectGmail();
    expect(connected.email).toBe(ACCOUNT_EMAIL);
    expect(getCachedGmailAccount()).toEqual({ email: ACCOUNT_EMAIL });

    disconnectGmail();
    expect(getCachedGmailAccount()).toBeNull();
    expect(oauth.revoke).toHaveBeenCalledWith('test-access-token', expect.any(Function));
  });
});
