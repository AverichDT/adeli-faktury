import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_GMAIL_CLIENT_ID,
  GMAIL_CLIENT_ID_STORAGE_KEY,
  getEnvGmailClientId,
  getGmailClientId,
  getStoredGmailClientId,
  isValidGmailClientId,
  saveGmailClientId,
} from './config';

const ENV_ID = '111111111111-envclient.apps.googleusercontent.com';
const USER_ID = '222222222222-userclient.apps.googleusercontent.com';

beforeEach(() => {
  window.localStorage.clear();
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
  window.localStorage.clear();
});

describe('Gmail client ID configuration', () => {
  it('validates the usual Google OAuth web client ID format', () => {
    expect(isValidGmailClientId(DEFAULT_GMAIL_CLIENT_ID)).toBe(true);
    expect(isValidGmailClientId(ENV_ID)).toBe(true);
    expect(isValidGmailClientId(`  ${USER_ID}  `)).toBe(true);
    expect(isValidGmailClientId('')).toBe(false);
    expect(isValidGmailClientId('not-a-client-id')).toBe(false);
    expect(isValidGmailClientId('abc.apps.googleusercontent.com')).toBe(false);
    expect(isValidGmailClientId('123-abc.example.com')).toBe(false);
  });

  it('falls back to the built-in default client ID when nothing is stored or set in env', () => {
    expect(getEnvGmailClientId()).toBe('');
    expect(getStoredGmailClientId()).toBe('');
    expect(getGmailClientId()).toBe(DEFAULT_GMAIL_CLIENT_ID);
  });

  it('uses the build-time VITE_GOOGLE_CLIENT_ID when nothing is stored', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', ` ${ENV_ID} `);
    expect(getEnvGmailClientId()).toBe(ENV_ID);
    expect(getStoredGmailClientId()).toBe('');
    expect(getGmailClientId()).toBe(ENV_ID);
  });

  it('prefers the client ID saved from Settings over env and the default', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', ENV_ID);
    saveGmailClientId(USER_ID);
    expect(window.localStorage.getItem(GMAIL_CLIENT_ID_STORAGE_KEY)).toBe(USER_ID);
    expect(getGmailClientId()).toBe(USER_ID);

    saveGmailClientId(null);
    expect(window.localStorage.getItem(GMAIL_CLIENT_ID_STORAGE_KEY)).toBeNull();
    expect(getGmailClientId()).toBe(ENV_ID);
  });

  it('falls back to the built-in default after clearing the override', () => {
    saveGmailClientId(USER_ID);
    expect(getGmailClientId()).toBe(USER_ID);
    saveGmailClientId('   ');
    expect(getGmailClientId()).toBe(DEFAULT_GMAIL_CLIENT_ID);
  });
});
