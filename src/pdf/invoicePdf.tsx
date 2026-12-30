import { pdf } from '@react-pdf/renderer';
import QRCode from 'qrcode';
import { buildSpdString } from '../domain/spd';
import { PDF_COLORS } from './pdfTheme';
import { registerPdfFonts } from './fonts';
import { InvoiceDocument } from './InvoiceDocument';
import type { InvoicePdfInput } from './types';

/** QR Platba is only generated for valid issued invoices paid by bank transfer. */
export async function generateInvoiceQrDataUrl(invoice: InvoicePdfInput): Promise<string | null> {
  if (invoice.status !== 'issued' || invoice.paymentMethod !== 'bank_transfer') return null;
  const spd = buildSpdString({
    iban: invoice.supplier.iban,
    amountHaler: invoice.totalHaler,
    variableSymbol: invoice.variableSymbol,
    message: invoice.number ? `Faktura ${invoice.number}` : 'Faktura',
  });
  if (!spd) return null;
  return QRCode.toDataURL(spd, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 360,
    color: { dark: PDF_COLORS.ink, light: '#ffffff' },
  });
}

/** Generates the PDF in the browser. Nothing is uploaded anywhere. */
export async function createInvoicePdfBlob(invoice: InvoicePdfInput): Promise<Blob> {
  registerPdfFonts();
  const qrDataUrl = await generateInvoiceQrDataUrl(invoice);
  const instance = pdf(<InvoiceDocument invoice={invoice} qrDataUrl={qrDataUrl} />);
  return instance.toBlob();
}

/** Opens a PDF blob in a new tab (fallback for browsers with a limited embedded viewer). */
export function openPdfInNewTab(blob: Blob): void {
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank', 'noopener,noreferrer');
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export { downloadBlob } from '../lib/download';
