import { describe, expect, it } from 'vitest';
import {
  buildGmailRawMessage,
  buildInvoiceEmailMime,
  type InvoiceEmailMimeInput,
} from './email';

function decodeBase64(value: string): string {
  const binary = atob(value.replace(/\s+/g, ''));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function decodeBase64Url(value: string): string {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  return decodeBase64(padded);
}

function headerValue(mime: string, name: string): string {
  const match = mime.match(new RegExp(`^${name}: ((?:[^\\r\\n]|\\r\\n[ \\t])*)`, 'm'));
  expect(match, `header ${name} should be present`).not.toBeNull();
  return match![1];
}

function decodeEncodedWords(headerValue: string): string {
  return headerValue
    .replace(/\r\n[ \t]+/g, '')
    .split(/(=\?UTF-8\?B\?[^?]+\?=)/g)
    .map((chunk) => {
      const match = chunk.match(/^=\?UTF-8\?B\?([^?]+)\?=$/);
      return match ? decodeBase64(match[1]) : chunk;
    })
    .join('');
}

const PDF_BASE64 = btoa('%PDF-1.4 test obsah');

function baseInput(overrides: Partial<InvoiceEmailMimeInput> = {}): InvoiceEmailMimeInput {
  return {
    from: 'adela.testy@gmail.com',
    fromName: 'Mgr. Adéla Nováková',
    to: 'jana@example.cz',
    replyTo: 'adela@example.cz',
    subject: 'Faktura č. 2026001 – Mgr. Adéla Nováková',
    body: 'Dobrý den,\r\n\r\nv příloze zasílám fakturu č. 2026001.\r\n\r\nDěkuji.',
    attachment: {
      fileName: 'Faktura-2026001.pdf',
      contentType: 'application/pdf',
      base64: PDF_BASE64,
    },
    date: new Date('2026-12-30T10:00:00Z'),
    boundary: 'TEST-BOUNDARY',
    ...overrides,
  };
}

describe('buildInvoiceEmailMime', () => {
  it('builds an ASCII-only multipart MIME message with Czech text and a PDF attachment', () => {
    const mime = buildInvoiceEmailMime(baseInput());

    expect(mime).toMatch(/^[\u0020-\u007E\r\n]*$/);
    expect(mime.endsWith('\r\n')).toBe(true);
    expect(mime).toContain('Date: Wed, 30 Dec 2026 10:00:00 GMT\r\n');
    expect(mime).toContain('To: jana@example.cz\r\n');
    expect(mime).toContain('Reply-To: adela@example.cz\r\n');
    expect(mime).toContain('From: =?UTF-8?B?');
    expect(mime).toContain('<adela.testy@gmail.com>\r\n');
    expect(mime).toContain('MIME-Version: 1.0\r\n');
    expect(mime).toContain('Content-Type: multipart/mixed; boundary="TEST-BOUNDARY"\r\n');

    expect(decodeEncodedWords(headerValue(mime, 'Subject'))).toBe(
      'Faktura č. 2026001 – Mgr. Adéla Nováková',
    );

    const fromHeader = headerValue(mime, 'From');
    expect(fromHeader.endsWith(' <adela.testy@gmail.com>')).toBe(true);
    expect(decodeEncodedWords(fromHeader.slice(0, -' <adela.testy@gmail.com>'.length))).toBe(
      'Mgr. Adéla Nováková',
    );

    const parts = mime.split('--TEST-BOUNDARY');
    expect(parts).toHaveLength(4);
    expect(parts[3]).toBe('--\r\n');

    // Text part.
    expect(parts[1]).toContain('Content-Type: text/plain; charset=UTF-8\r\n');
    expect(parts[1]).toContain('Content-Transfer-Encoding: base64\r\n');
    const bodyBase64 = parts[1].split('\r\n\r\n')[1].trim();
    expect(decodeBase64(bodyBase64)).toBe(baseInput().body);

    // PDF attachment part.
    expect(parts[2]).toContain('Content-Type: application/pdf; name="Faktura-2026001.pdf"\r\n');
    expect(parts[2]).toContain('Content-Disposition: attachment; filename="Faktura-2026001.pdf"\r\n');
    expect(parts[2]).toContain('Content-Transfer-Encoding: base64\r\n');
    const attachmentBase64 = parts[2].split('\r\n\r\n')[1].trim();
    expect(decodeBase64(attachmentBase64)).toBe('%PDF-1.4 test obsah');
  });

  it('omits Reply-To when it is the same as the sender and uses a plain From when no name is given', () => {
    const mime = buildInvoiceEmailMime(
      baseInput({ fromName: '', replyTo: 'Adela.Testy@gmail.com' }),
    );
    expect(mime).toContain('From: adela.testy@gmail.com\r\n');
    expect(mime).not.toContain('Reply-To:');
  });

  it('sanitizes header values so CRLF cannot inject extra headers', () => {
    const mime = buildInvoiceEmailMime(
      baseInput({
        subject: 'Faktura\r\nBcc: utocnik@example.com',
        fromName: 'Adéla\r\nX-Evil: 1',
      }),
    );
    expect(mime).not.toMatch(/^Bcc:/m);
    expect(mime).not.toMatch(/^X-Evil:/m);
    expect(decodeEncodedWords(headerValue(mime, 'Subject'))).toBe(
      'Faktura Bcc: utocnik@example.com',
    );
  });

  it('folds long non-ASCII header values into multiple encoded words', () => {
    const longName = 'Mgr. Adéla Nováková '.repeat(6).trim();
    const mime = buildInvoiceEmailMime(baseInput({ fromName: longName }));
    const fromHeader = headerValue(mime, 'From');
    expect(fromHeader.endsWith(' <adela.testy@gmail.com>')).toBe(true);
    const namePart = fromHeader.slice(0, -' <adela.testy@gmail.com>'.length);
    expect(namePart).toContain('\r\n =?UTF-8?B?');
    expect(decodeEncodedWords(namePart)).toBe(longName);
    // Every encoded-word stays within the RFC 2047 75-character limit.
    for (const line of namePart.split('\r\n')) {
      expect(line.length).toBeLessThanOrEqual(75);
    }
  });
});

describe('buildGmailRawMessage', () => {
  it('encodes the MIME message as base64url accepted by the Gmail API', () => {
    const mime = buildInvoiceEmailMime(baseInput());
    const raw = buildGmailRawMessage(mime);
    expect(raw).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(raw).not.toContain('=');
    expect(decodeBase64Url(raw)).toBe(mime);
  });
});
