import { textToBase64, textToBase64Url } from '../lib/base64';
import { formatDateCs } from './dates';
import { formatMoney } from './money';
import { stripDiacritics } from './czech';

export type InvoiceEmailKind = 'invoice' | 'reminder';

export interface InvoiceEmailInput {
  customerEmail: string;
  invoiceNumber: string;
  totalHaler: number;
  dueDate: string;
  supplierName: string;
}

export interface InvoiceEmailDraft {
  to: string;
  subject: string;
  body: string;
}

/** Fixed Czech invoice e-mail template used for messages sent through the Gmail API. */
export function buildInvoiceEmailDraft(input: InvoiceEmailInput): InvoiceEmailDraft {
  const to = input.customerEmail.trim();
  const subject = `Lekce angličtiny - Faktura č. ${input.invoiceNumber}`;
  const lines = [
    'Krásný den,',
    '',
    `v příloze zasílám fakturu č. ${input.invoiceNumber} na částku ${formatMoney(input.totalHaler)} splatnou dne ${formatDateCs(input.dueDate)}.`,
    '',
    'Děkuji za úhradu,',
    input.supplierName.trim(),
  ];
  return { to, subject, body: lines.join('\r\n') };
}

/** Fixed Czech payment-reminder template; the invoice PDF is attached as well. */
export function buildInvoiceReminderDraft(input: InvoiceEmailInput): InvoiceEmailDraft {
  const to = input.customerEmail.trim();
  const subject = `Upomínka - Lekce angličtiny - Faktura č. ${input.invoiceNumber}`;
  const lines = [
    'Krásný den,',
    '',
    `připomínám úhradu faktury č. ${input.invoiceNumber} na částku ${formatMoney(input.totalHaler)}, která byla splatná dne ${formatDateCs(input.dueDate)}.`,
    '',
    'Děkuji,',
    input.supplierName.trim(),
  ];
  return { to, subject, body: lines.join('\r\n') };
}

export function buildPdfFileName(invoiceNumber: string | null, preview = false): string {
  if (preview || !invoiceNumber) return 'Faktura-koncept.pdf';
  const safe = stripDiacritics(invoiceNumber)
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `Faktura-${safe || 'bez-cisla'}.pdf`;
}

/* ------------------------------------------------------------------ */
/* MIME message for sending through the Gmail API                       */
/* ------------------------------------------------------------------ */

export interface InvoiceEmailAttachment {
  fileName: string;
  contentType: string;
  /** Base64 (not base64url) encoded attachment bytes. */
  base64: string;
}

export interface InvoiceEmailMimeInput {
  from: string;
  /** Display name shown next to the sender address (supplier name). */
  fromName?: string;
  to: string;
  replyTo?: string;
  subject: string;
  body: string;
  attachment: InvoiceEmailAttachment;
  date?: Date;
  /** Optional fixed boundary for deterministic tests. */
  boundary?: string;
}

/** Header values must never contain line breaks (prevents header injection). */
function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Encodes a non-ASCII header value as one or more RFC 2047 encoded-words. */
function encodeHeaderWord(value: string): string {
  const clean = sanitizeHeaderValue(value);
  if (!clean) return '';
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;

  const encoder = new TextEncoder();
  const words: string[] = [];
  let current = '';
  let currentBytes = 0;
  for (const character of Array.from(clean)) {
    const size = encoder.encode(character).length;
    // Base64 of 45 bytes is 60 characters; with the wrapper the word stays below 75.
    if (current && currentBytes + size > 45) {
      words.push(`=?UTF-8?B?${textToBase64(current)}?=`);
      current = '';
      currentBytes = 0;
    }
    current += character;
    currentBytes += size;
  }
  if (current) words.push(`=?UTF-8?B?${textToBase64(current)}?=`);
  return words.join('\r\n ');
}

function formatFromAddress(from: string, fromName?: string): string {
  const address = sanitizeHeaderValue(from);
  const name = fromName ? sanitizeHeaderValue(fromName) : '';
  if (!name) return address;
  if (/^[\x20-\x7E]*$/.test(name)) {
    return `"${name.replace(/["\\]/g, '\\$&')}" <${address}>`;
  }
  return `${encodeHeaderWord(name)} <${address}>`;
}

function wrapBase64(base64: string): string {
  const lines: string[] = [];
  for (let offset = 0; offset < base64.length; offset += 76) {
    lines.push(base64.slice(offset, offset + 76));
  }
  return lines.join('\r\n');
}

function createBoundary(): string {
  const random = Math.random().toString(36).slice(2, 12);
  return `----=_Faktury_${Date.now().toString(36)}_${random}`;
}

/**
 * Builds a complete RFC 2822 / MIME message with a UTF-8 plain-text body and
 * one attachment. Everything is encoded as ASCII (base64 / encoded-words), so
 * the resulting string can be base64url-encoded for Gmail `messages.send`.
 */
export function buildInvoiceEmailMime(input: InvoiceEmailMimeInput): string {
  const boundary = input.boundary ?? createBoundary();
  const date = input.date ?? new Date();
  const fromAddress = sanitizeHeaderValue(input.from);
  const headers = [
    `Date: ${date.toUTCString()}`,
    `From: ${formatFromAddress(input.from, input.fromName)}`,
    `To: ${sanitizeHeaderValue(input.to)}`,
  ];

  const replyTo = input.replyTo ? sanitizeHeaderValue(input.replyTo) : '';
  if (replyTo && replyTo.toLowerCase() !== fromAddress.toLowerCase()) {
    headers.push(`Reply-To: ${replyTo}`);
  }

  headers.push(
    `Subject: ${encodeHeaderWord(input.subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
  );

  const bodyBase64 = wrapBase64(textToBase64(input.body));
  const attachmentBase64 = wrapBase64(input.attachment.base64);
  const fileName = sanitizeHeaderValue(input.attachment.fileName).replace(/["\\]/g, '_') || 'priloha.pdf';
  const contentType = sanitizeHeaderValue(input.attachment.contentType) || 'application/octet-stream';

  return [
    ...headers,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    bodyBase64,
    `--${boundary}`,
    `Content-Type: ${contentType}; name="${fileName}"`,
    `Content-Disposition: attachment; filename="${fileName}"`,
    'Content-Transfer-Encoding: base64',
    '',
    attachmentBase64,
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

/** Encodes a MIME message as the base64url `raw` value expected by Gmail API. */
export function buildGmailRawMessage(mime: string): string {
  return textToBase64Url(mime);
}
