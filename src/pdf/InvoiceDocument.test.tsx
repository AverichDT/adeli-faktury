// @vitest-environment node
import path from 'node:path';
import React from 'react';
import { Font, renderToBuffer } from '@react-pdf/renderer';
import QRCode from 'qrcode';
import { beforeAll, describe, expect, it } from 'vitest';
import { extractPdfText } from '../../tests/helpers/pdf';
import { buildSpdString } from '../domain/spd';
import {
  InvoiceDocument,
  estimateSummaryHeight,
  invoiceHeaderHeight,
  planInvoicePages,
} from './InvoiceDocument';
import { PDF_FONT_FAMILY } from './pdfTheme';
import type { InvoicePdfInput } from './types';

const fontsDir = path.resolve(process.cwd(), 'src/assets/fonts');

beforeAll(() => {
  Font.register({
    family: PDF_FONT_FAMILY,
    fonts: [
      { src: path.join(fontsDir, 'SourceSans3-Regular.ttf'), fontWeight: 400 },
      { src: path.join(fontsDir, 'SourceSans3-SemiBold.ttf'), fontWeight: 600 },
      { src: path.join(fontsDir, 'SourceSans3-Bold.ttf'), fontWeight: 700 },
    ],
  });
  Font.registerHyphenationCallback((word) => [word]);
});

function input(overrides: Partial<InvoicePdfInput> = {}): InvoicePdfInput {
  return {
    status: 'issued',
    number: '2026001',
    supplier: {
      name: 'Mgr. Adéla Nováková',
      street: 'Lipová 12',
      city: 'Brno',
      postalCode: '602 00',
      ico: '12345678',
      dic: '',
      email: 'adela@example.cz',
      phone: '+420 777 123 456',
      bankAccount: '19-2000145399/0800',
      iban: 'CZ6508000000192000145399',
      logoDataUrl: null,
    },
    buyer: {
      name: 'Jana Nováková',
      street: 'Květinová 5',
      city: 'Praha',
      postalCode: '110 00',
      ico: '',
      dic: '',
      email: 'jana@example.cz',
      phone: '777 123 456',
    },
    studentName: null,
    issueDate: '2026-12-30',
    dueDate: '2027-01-06',
    paymentMethod: 'bank_transfer',
    variableSymbol: '2026001',
    lines: [
      {
        id: 'line-1',
        description: 'Výuka anglického jazyka – prosinec 2026 (8 lekcí po 60 minutách)',
        quantity: '8',
        unit: 'hodina',
        unitPrice: '350',
      },
    ],
    note: 'Děkuji za včasnou úhradu. Případné dotazy mi neváhejte napsat.',
    totalHaler: 280000,
    voidedAt: null,
    ...overrides,
  };
}

async function render(data: InvoicePdfInput, withQr = true) {
  let qrDataUrl: string | null = null;
  const spd = buildSpdString({
    iban: data.supplier.iban,
    amountHaler: data.totalHaler,
    variableSymbol: data.variableSymbol,
    message: data.number ? `Faktura ${data.number}` : 'Faktura',
  });
  if (withQr && spd) {
    qrDataUrl = await QRCode.toDataURL(spd, { errorCorrectionLevel: 'M', margin: 2, width: 240 });
  }
  const buffer = await renderToBuffer(
    <InvoiceDocument invoice={data} qrDataUrl={qrDataUrl} />,
  );
  return Buffer.from(buffer);
}

const squash = (value: string) => value.replace(/\s+/g, ' ');

describe('InvoiceDocument PDF', () => {
  it('renders a one-page Czech invoice with all required text and amounts', async () => {
    const pdf = await render(input());
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const extracted = await extractPdfText(pdf);
    expect(extracted.numPages).toBe(1);
    const text = squash(extracted.text);

    expect(text).toContain('FAKTURA');
    expect(text).toContain('2026001');
    expect(text).toContain('Mgr. Adéla Nováková');
    expect(text).toContain('Lipová 12');
    expect(text).toContain('602 00 Brno');
    expect(text).toContain('IČO: 12345678');
    expect(text).toContain('Jana Nováková');
    expect(text).toContain('Květinová 5');
    expect(text).toContain('110 00 Praha');
    expect(text).toContain('DATUM VYSTAVENÍ 30. 12. 2026');
    expect(text).toContain('DATUM SPLATNOSTI 6. 1. 2027');
    expect(text).not.toContain('USKUTEČNĚNÍ PLNĚNÍ');
    expect(text).toContain('Převodem na účet');
    expect(text).toContain('Výuka anglického jazyka');
    expect(text).toContain('8 lekcí po 60 minutách');
    expect(text).toContain('2 800,00 Kč');
    expect(text).toContain('Fyzická osoba zapsaná v živnostenském rejstříku. Neplátce DPH.');
    expect(text).not.toContain('Dodavatel není plátcem DPH.');
    expect(text).toContain('Vystavil: Mgr. Adéla Nováková');
    expect(text).not.toContain('Strana');
    expect(text).toContain('PLATEBNÍ ÚDAJE');
    expect(text).toContain('19-2000145399/0800');
    expect(text).toContain('CZ6508000000192000145399');
    expect(text).toContain('QR PLATBA');
    expect(text).toContain('Děkuji za včasnou úhradu.');
    expect(text).toContain('Splatnost dne 6. 1. 2027');
    expect(text).not.toContain('Daňový doklad');
    expect(text).not.toContain('JEDNOTKA');
    expect(text).not.toContain('hodina');
  });

  it('derives the logo height from the full right-hand header block for each status', () => {
    // Issued: title + label + number. Other states also render a status badge;
    // drafts use the shorter draft-number line plus the KONCEPT badge.
    expect(invoiceHeaderHeight('issued')).toBeCloseTo(63.57, 2);
    expect(invoiceHeaderHeight('draft')).toBeCloseTo(80.04, 2);
    expect(invoiceHeaderHeight('paid')).toBeCloseTo(83.89, 2);
    expect(invoiceHeaderHeight('voided')).toBeCloseTo(83.89, 2);
  });

  it('replaces the header brand name with the logo while keeping the supplier name elsewhere', async () => {
    const name = 'Mgr. Adéla Nováková';
    const countName = (text: string) => text.split(name).length - 1;
    const withoutLogo = squash((await extractPdfText(await render(input()))).text);

    const withLogoInput = input();
    withLogoInput.supplier = {
      ...withLogoInput.supplier,
      logoDataUrl:
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    };
    const withLogo = squash((await extractPdfText(await render(withLogoInput))).text);

    // Without a logo the name appears in the header, supplier block and footer.
    expect(countName(withoutLogo)).toBe(3);
    // With a logo the header brand is only the image; supplier block and footer keep the name.
    expect(countName(withLogo)).toBe(2);
    expect(withLogo).toContain('DODAVATEL');
    expect(withLogo).toContain(`Vystavil: ${name}`);
  });

  it('marks a draft as KONCEPT without a final number, QR code or STORNOVÁNO', async () => {
    const pdf = await render(input({ status: 'draft', number: null, variableSymbol: '' }));
    const extracted = await extractPdfText(pdf);
    const text = squash(extracted.text);
    expect(extracted.numPages).toBe(1);
    expect(text).toContain('KONCEPT');
    expect(text).toContain('bude přiděleno');
    expect(text).toContain('QR platba se zobrazí po vystavení');
    expect(text).not.toContain('2026001');
    expect(text).not.toContain('QR PLATBA QR');
    expect(text).not.toContain('STORNOVÁNO');
  });

  it('marks a voided invoice clearly and never shows a QR code', async () => {
    const pdf = await render(
      input({ status: 'voided', voidedAt: '2027-01-03T09:30:00.000Z' }),
      true,
    );
    const extracted = await extractPdfText(pdf);
    const text = squash(extracted.text);
    expect(text).toContain('STORNOVÁNO');
    expect(text).toContain('Tato faktura byla stornována dne 3. 1. 2027 a je neplatná.');
    expect(text).toContain('U stornované faktury neprovádějte úhradu.');
    expect(text).not.toContain('QR PLATBA');
  });

  it('marks a paid invoice as ZAPLACENO without QR, payment prompt or watermark', async () => {
    const pdf = await render(input({ status: 'paid' }), true);
    const extracted = await extractPdfText(pdf);
    const text = squash(extracted.text);
    expect(extracted.numPages).toBe(1);
    expect(text).toContain('ZAPLACENO');
    expect(text).toContain('Celkem zaplaceno');
    expect(text).toContain('Faktura je zaplacena.');
    expect(text).not.toContain('Celkem k úhradě');
    expect(text).not.toContain('Splatnost dne');
    expect(text).not.toContain('QR PLATBA');
    expect(text).not.toContain('STORNOVÁNO');
    expect(text).not.toContain('KONCEPT');
  });

  it('renders a cash invoice without payment box or QR placeholder', async () => {
    const pdf = await render(input({ paymentMethod: 'cash', variableSymbol: '' }));
    const extracted = await extractPdfText(pdf);
    const text = squash(extracted.text);
    expect(text).toContain('Hotově');
    expect(text).not.toContain('PLATEBNÍ ÚDAJE');
    expect(text).not.toContain('QR PLATBA');
    expect(text).not.toContain('Variabilní symbol');
  });

  it('supports multiple lines on one page with correct totals', async () => {
    const lines = Array.from({ length: 6 }, (_, index) => ({
      id: `line-${index}`,
      description: `Výuka AJ – skupina ${index + 1}, říjen 2026`,
      quantity: '2',
      unit: 'hodina',
      unitPrice: '400',
    }));
    const data = input({ lines, totalHaler: 6 * 2 * 400 * 100 });
    expect(planInvoicePages(data)).toHaveLength(1);
    const pdf = await render(data);
    const extracted = await extractPdfText(pdf);
    expect(extracted.numPages).toBe(1);
    expect(squash(extracted.text)).toContain('4 800,00 Kč');
  });

  it('paginates long invoices manually, repeats headers and keeps the summary on the last page', async () => {
    const lines = Array.from({ length: 34 }, (_, index) => ({
      id: `line-${index}`,
      description: `Výuka anglického jazyka – student ${index + 1}, měsíc říjen 2026, individuální lekce 60 minut`,
      quantity: '4',
      unit: 'hodina',
      unitPrice: '350',
    }));
    const data = input({ lines, totalHaler: 34 * 4 * 350 * 100 });
    const plan = planInvoicePages(data);
    expect(plan.length).toBeGreaterThan(1);
    expect(plan[0].showSummary).toBe(false);
    expect(plan[plan.length - 1].showSummary).toBe(true);
    expect(plan.reduce((sum, page) => sum + page.lines.length, 0)).toBe(34);

    const pdf = await render(data);
    const extracted = await extractPdfText(pdf);
    // Manual pagination must not trigger extra automatic pages.
    expect(extracted.numPages).toBe(plan.length);
    for (let index = 0; index < extracted.pages.length; index += 1) {
      const pageText = squash(extracted.pages[index]);
      expect(pageText).toContain('Vystavil: Mgr. Adéla Nováková');
      expect(pageText).not.toContain('Strana');
      expect(pageText).toContain('POPIS');
      expect(pageText).not.toContain('JEDNOTKA');
      expect(pageText).toContain('Fyzická osoba zapsaná v živnostenském rejstříku. Neplátce DPH.');
    }
    expect(squash(extracted.pages[0])).toContain('FAKTURA');
    expect(squash(extracted.pages[1])).toContain('FAKTURA č. 2026001');
    const lastPage = squash(extracted.pages[extracted.pages.length - 1]);
    expect(lastPage).toContain('Celkem k úhradě');
    expect(lastPage).toContain('47 600,00 Kč');
    expect(lastPage).toContain('QR PLATBA');
    expect(squash(extracted.pages[0])).not.toContain('Celkem k úhradě');
  });

  it('keeps a long note on the last page and still fits without automatic overflow', async () => {
    const lines = Array.from({ length: 14 }, (_, index) => ({
      id: `line-${index}`,
      description: `Výuka anglického jazyka – student ${index + 1}, individuální lekce v říjnu 2026`,
      quantity: '2',
      unit: 'hodina',
      unitPrice: '350',
    }));
    const longNote = Array.from(
      { length: 10 },
      (_, index) => `Řádek poznámky číslo ${index + 1}: Děkuji za včasnou úhradu faktury za výuku anglického jazyka.`,
    ).join('\n');
    const data = input({ lines, totalHaler: 14 * 2 * 350 * 100, note: longNote });
    const plan = planInvoicePages(data);
    const pdf = await render(data);
    const extracted = await extractPdfText(pdf);
    expect(extracted.numPages).toBe(plan.length);
    const lastPage = squash(extracted.pages[extracted.pages.length - 1]);
    expect(lastPage).toContain('Celkem k úhradě');
    expect(lastPage).toContain('Řádek poznámky číslo 10');
    expect(lastPage).toContain('9 800,00 Kč');
  });

  it('estimates enough room for a very long acceptable note with many lines', () => {
    const note = Array.from({ length: 15 }, (_, i) => `Poznámka ${i + 1}: ${'text '.repeat(10)}`).join('\n');
    const data = input({ note });
    const summary = estimateSummaryHeight(data);
    expect(summary).toBeGreaterThan(200);
    expect(summary).toBeLessThan(640);
  });

  it('renders a logo image when provided', async () => {
    const logoDataUrl = await QRCode.toDataURL('LOGO', { width: 96, margin: 1 });
    const data = input({ supplier: { ...input().supplier, logoDataUrl } });
    const pdf = await render(data);
    const extracted = await extractPdfText(pdf);
    expect(squash(extracted.text)).toContain('Mgr. Adéla Nováková');
    expect(extracted.numPages).toBe(1);
  });

  it('prints the student under the payer when the student differs from the payer', async () => {
    const pdf = await render(input({ studentName: 'Anna Nováková' }));
    const extracted = await extractPdfText(pdf);
    const text = squash(extracted.text);
    expect(extracted.numPages).toBe(1);
    expect(text).toContain('Jana Nováková');
    expect(text).toContain('Za studenta: Anna Nováková');
  });

  it('omits the student line when the payer is the student (self-paying)', async () => {
    const base = input();
    const pdf = await render(
      input({
        studentName: 'anna  nováková',
        buyer: { ...base.buyer, name: 'Anna Nováková' },
      }),
    );
    const extracted = await extractPdfText(pdf);
    const text = squash(extracted.text);
    expect(text).toContain('Anna Nováková');
    expect(text).not.toContain('Za studenta');
  });

  it('treats diacritics as significant when comparing student and payer names', async () => {
    const base = input();
    const pdf = await render(
      input({
        studentName: 'Anna Nováková',
        buyer: { ...base.buyer, name: 'Anna Novakova' },
      }),
    );
    const text = squash((await extractPdfText(pdf)).text);
    expect(text).toContain('Anna Novakova');
    expect(text).toContain('Za studenta: Anna Nováková');
  });

  it('prints the student line on drafts and voided invoices too', async () => {
    const draft = await render(input({ status: 'draft', number: null, variableSymbol: '', studentName: 'Anna Nováková' }));
    expect(squash((await extractPdfText(draft)).text)).toContain('Za studenta: Anna Nováková');

    const voided = await render(
      input({ status: 'voided', voidedAt: '2027-01-03T09:30:00.000Z', studentName: 'Anna Nováková' }),
    );
    expect(squash((await extractPdfText(voided)).text)).toContain('Za studenta: Anna Nováková');
  });
});
