import { formatDateCs } from './dates';
import { formatMoney } from './money';
import { stripDiacritics } from './czech';

export interface InvoiceEmailInput {
  customerEmail: string;
  invoiceNumber: string;
  totalHaler: number;
  dueDate: string;
  supplierName: string;
  supplierEmail?: string;
}

export interface InvoiceEmailDraft {
  to: string;
  subject: string;
  body: string;
  mailtoHref: string;
}

/** Fixed Czech e-mail template. Browsers cannot attach files to mailto: links. */
export function buildInvoiceEmailDraft(input: InvoiceEmailInput): InvoiceEmailDraft {
  const to = input.customerEmail.trim();
  const subject = `Faktura č. ${input.invoiceNumber} – ${input.supplierName}`;
  const lines = [
    'Dobrý den,',
    '',
    `v příloze Vám zasílám fakturu č. ${input.invoiceNumber} na částku ${formatMoney(input.totalHaler)}, splatnou dne ${formatDateCs(input.dueDate)}.`,
    '',
    'Děkuji za úhradu a přeji Vám hezký den.',
    '',
    input.supplierName,
  ];
  const supplierEmail = input.supplierEmail?.trim();
  if (supplierEmail) lines.push(supplierEmail);
  const body = lines.join('\r\n');
  const mailtoHref = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return { to, subject, body, mailtoHref };
}

export function buildPdfFileName(invoiceNumber: string | null, preview = false): string {
  if (preview || !invoiceNumber) return 'Faktura-koncept.pdf';
  const safe = stripDiacritics(invoiceNumber)
    .replace(/[^A-Za-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `Faktura-${safe || 'bez-cisla'}.pdf`;
}
