/* eslint-disable react-refresh/only-export-components -- PDF document module, not a HMR boundary. */
import type { ComponentProps, ReactNode } from 'react';
import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { formatDateCs } from '../domain/dates';
import { INVOICE_FOOTER_NOTE } from '../domain/constants';
import { studentNameForInvoice } from '../domain/invoice';
import {
  calculateLineAmountHaler,
  formatAmountNumber,
  formatMoney,
  formatPriceCs,
  formatQuantityCs,
} from '../domain/money';
import type { InvoiceLine, InvoiceStatus } from '../domain/types';
import { PDF_COLORS, PDF_FONT_FAMILY } from './pdfTheme';
import type { InvoicePdfInput } from './types';

const PAGE_WIDTH = 595.28;
const CONTENT_WIDTH = PAGE_WIDTH - 46 * 2;

// The buyer block may carry one extra line ("Za studenta: …"), so the first
// page keeps a little more room for the header than a continuation page.
const FIRST_PAGE_ROWS_BUDGET = 420;
const CONTINUATION_ROWS_BUDGET = 640;

type TStyle = ComponentProps<typeof View>['style'];

function T({ style, children }: { style?: TStyle; children?: ReactNode }) {
  const merged = style
    ? [styles.text, ...(Array.isArray(style) ? style : [style])]
    : styles.text;
  return <Text style={merged}>{children}</Text>;
}

/* ------------------------------------------------------------------ */
/* Pagination                                                          */
/* ------------------------------------------------------------------ */

export interface InvoicePagePlan {
  lines: InvoiceLine[];
  showSummary: boolean;
}

export function estimateLineRowHeight(line: InvoiceLine): number {
  const descriptionLines = Math.max(1, Math.ceil(line.description.trim().length / 48));
  return Math.max(23, 11 + descriptionLines * 13.2);
}

function countNoteLines(note: string): number {
  const trimmed = note.trim();
  if (!trimmed) return 0;
  return trimmed
    .split(/\r?\n/)
    .reduce((sum, paragraph) => sum + Math.max(1, Math.ceil(paragraph.length / 70)), 0);
}

export function estimateSummaryHeight(invoice: InvoicePdfInput): number {
  let height = 48; // "Celkem k úhradě" row
  if (invoice.paymentMethod === 'bank_transfer') height += 130;
  else if (invoice.variableSymbol) height += 22;
  if (invoice.status === 'voided') height += 24;
  const noteLines = countNoteLines(invoice.note);
  if (noteLines > 0) height += 24 + noteLines * 12.5;
  height += 26; // safety margin
  return height;
}

/**
 * Manual pagination keeps every page deterministic: the table header repeats,
 * the summary with QR payment stays together on the last page, and the page
 * count shown in the footer is exact.
 */
export function planInvoicePages(invoice: InvoicePdfInput): InvoicePagePlan[] {
  const rows = invoice.lines;
  const summaryHeight = estimateSummaryHeight(invoice);
  const pages: InvoicePagePlan[] = [];

  if (rows.length === 0) {
    return [{ lines: [], showSummary: true }];
  }

  let index = 0;
  let pageIndex = 0;

  while (index < rows.length) {
    const rowBudget = pageIndex === 0 ? FIRST_PAGE_ROWS_BUDGET : CONTINUATION_ROWS_BUDGET;
    const lastPageBudget = Math.max(0, rowBudget - summaryHeight);

    let remainingHeight = 0;
    for (let i = index; i < rows.length; i += 1) remainingHeight += estimateLineRowHeight(rows[i]);

    if (remainingHeight <= lastPageBudget) {
      pages.push({ lines: rows.slice(index), showSummary: true });
      break;
    }

    const start = index;
    let used = 0;
    while (index < rows.length - 1) {
      const nextHeight = estimateLineRowHeight(rows[index]);
      if (used + nextHeight > rowBudget) break;
      used += nextHeight;
      index += 1;
    }
    if (index === start) index += 1; // always make progress
    pages.push({ lines: rows.slice(start, index), showSummary: false });
    pageIndex += 1;
  }

  const last = pages[pages.length - 1];
  if (!last || !last.showSummary) {
    pages.push({ lines: [], showSummary: true });
  }
  return pages;
}

/* ------------------------------------------------------------------ */
/* Small layout helpers                                                */
/* ------------------------------------------------------------------ */

/**
 * Height of the right-hand header block (title, invoice number and optional
 * status badge). The logo uses the same height so both header sides line up.
 * Keep in sync with the header typography in styles below.
 */
export function invoiceHeaderHeight(status: InvoiceStatus): number {
  const titleHeight = 27 * 1.05;
  const labelHeight = 8 + 7.2 * 1.35;
  const numberHeight = status === 'draft' ? 10.5 * 1.3 : 14 * 1.25;
  const badgeHeight = status === 'issued' ? 0 : 5 + 7.2 * 1.35 + 2 * 2 + 2 * 0.8;
  return titleHeight + labelHeight + numberHeight + badgeHeight;
}

function paymentMethodLabel(invoice: InvoicePdfInput): string {
  return invoice.paymentMethod === 'bank_transfer' ? 'Převodem na účet' : 'Hotově';
}

function contactLine(email: string, phone: string): string {
  return [email.trim(), phone.trim()].filter(Boolean).join(' · ');
}

function PartyBlock({
  heading,
  name,
  street,
  city,
  postalCode,
  ico,
  dic,
  contact,
  studentName,
  tone,
}: {
  heading: string;
  name: string;
  street: string;
  city: string;
  postalCode: string;
  ico: string;
  dic: string;
  contact?: string;
  /** Only set on the buyer block when the student differs from the payer. */
  studentName?: string | null;
  tone: 'supplier' | 'buyer';
}) {
  const registry = [
    ico.trim() ? `IČO: ${ico.trim()}` : '',
    dic.trim() ? `DIČ: ${dic.trim()}` : '',
  ]
    .filter(Boolean)
    .join('    ');
  return (
    <View style={tone === 'supplier' ? styles.party : [styles.party, styles.partyBuyer]}>
      <T style={styles.partyHeading}>{heading}</T>
      <T style={styles.partyName}>{name}</T>
      {studentName ? (
        <T style={styles.partyStudent}>Za studenta: {studentName}</T>
      ) : null}
      <T style={styles.partyLine}>{street}</T>
      <T style={styles.partyLine}>
        {postalCode} {city}
      </T>
      {registry ? <T style={styles.partyLine}>{registry}</T> : null}
      {contact ? <T style={styles.partyLine}>{contact}</T> : null}
    </View>
  );
}

function MetaCell({ label, value, last = false }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={last ? styles.metaCellLast : styles.metaCell}>
      <T style={styles.metaLabel}>{label}</T>
      <T style={styles.metaValue}>{value}</T>
    </View>
  );
}

function TableHeader() {
  return (
    <View style={styles.tableHeader}>
      <T style={[styles.th, styles.colDescription]}>Popis</T>
      <T style={[styles.th, styles.colQuantity, styles.alignRight]}>Množství</T>
      <T style={[styles.th, styles.colPrice, styles.alignRight]}>Cena za jednotku</T>
      <T style={[styles.th, styles.colAmount, styles.alignRight]}>Částka</T>
    </View>
  );
}

function LineRow({ line, striped }: { line: InvoiceLine; striped: boolean }) {
  const amount = calculateLineAmountHaler(line);
  return (
    <View style={striped ? [styles.lineRow, styles.lineRowStriped] : styles.lineRow}>
      <T style={[styles.td, styles.colDescription]}>{line.description}</T>
      <T style={[styles.td, styles.colQuantity, styles.alignRight]}>{formatQuantityCs(line.quantity)}</T>
      <T style={[styles.td, styles.colPrice, styles.alignRight]}>{formatPriceCs(line.unitPrice)}</T>
      <T style={[styles.td, styles.colAmount, styles.alignRight, styles.amountCell]}>
        {amount == null ? '—' : formatAmountNumber(amount)}
      </T>
    </View>
  );
}

function PaymentRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.paymentRow}>
      <T style={styles.paymentLabel}>{label}</T>
      <T style={styles.paymentValue}>{value}</T>
    </View>
  );
}

function PaymentBlock({ invoice, qrDataUrl }: { invoice: InvoicePdfInput; qrDataUrl: string | null }) {
  if (invoice.paymentMethod !== 'bank_transfer') {
    if (!invoice.variableSymbol) return null;
    return (
      <View style={styles.paymentBox}>
        <PaymentRow label="Variabilní symbol" value={invoice.variableSymbol} />
      </View>
    );
  }

  const isDraft = invoice.status === 'draft';
  const showQr = invoice.status === 'issued' && Boolean(qrDataUrl);
  const rows: Array<{ label: string; value: string }> = [];
  if (invoice.supplier.bankAccount.trim()) rows.push({ label: 'Číslo účtu', value: invoice.supplier.bankAccount });
  if (invoice.supplier.iban.trim()) rows.push({ label: 'IBAN', value: invoice.supplier.iban });
  if (invoice.variableSymbol) rows.push({ label: 'Variabilní symbol', value: invoice.variableSymbol });
  if (rows.length === 0) rows.push({ label: 'Platební údaje', value: '—' });

  return (
    <View style={styles.paymentBox} wrap={false}>
      <View style={styles.paymentInfo}>
        <T style={styles.paymentTitle}>Platební údaje</T>
        {rows.map((row) => (
          <PaymentRow key={row.label} label={row.label} value={row.value} />
        ))}
        {invoice.status === 'voided' ? (
          <T style={styles.paymentVoid}>U stornované faktury neprovádějte úhradu.</T>
        ) : null}
        {invoice.status === 'paid' ? <T style={styles.paymentPaid}>Faktura je zaplacena.</T> : null}
      </View>
      {showQr ? (
        <View style={styles.qrBox}>
          <Image src={qrDataUrl!} style={styles.qrImage} />
          <T style={styles.qrLabel}>QR platba</T>
        </View>
      ) : isDraft ? (
        <View style={styles.qrPlaceholder}>
          <T style={styles.qrPlaceholderText}>QR platba se zobrazí po vystavení</T>
        </View>
      ) : null}
    </View>
  );
}

function SummaryBlock({ invoice, qrDataUrl }: { invoice: InvoicePdfInput; qrDataUrl: string | null }) {
  const voidedDate = invoice.voidedAt ? formatDateCs(invoice.voidedAt.slice(0, 10)) : null;
  return (
    <View style={styles.summary} wrap={false}>
      <View style={styles.totalRow}>
        <View>
          <T style={styles.totalLabel}>{invoice.status === 'paid' ? 'Celkem zaplaceno' : 'Celkem k úhradě'}</T>
          {invoice.status === 'voided' ? (
            <T style={styles.totalVoided}>Faktura je stornovaná a neplatná.</T>
          ) : invoice.status === 'paid' ? (
            <T style={styles.totalPaid}>Faktura je zaplacena.</T>
          ) : (
            <T style={styles.totalHint}>Splatnost dne {formatDateCs(invoice.dueDate)}</T>
          )}
        </View>
        <T style={styles.totalValue}>{formatMoney(invoice.totalHaler)}</T>
      </View>

      {invoice.status === 'voided' ? (
        <View style={styles.voidNotice}>
          <T style={styles.voidNoticeText}>
            {voidedDate
              ? `Tato faktura byla stornována dne ${voidedDate} a je neplatná.`
              : 'Tato faktura byla stornována a je neplatná.'}
          </T>
        </View>
      ) : null}

      <PaymentBlock invoice={invoice} qrDataUrl={qrDataUrl} />

      {invoice.note.trim() ? (
        <View style={styles.noteBlock}>
          <T style={styles.noteLabel}>Poznámka</T>
          <T style={styles.noteText}>{invoice.note.trim()}</T>
        </View>
      ) : null}
    </View>
  );
}

function Watermark({ invoice }: { invoice: InvoicePdfInput }) {
  if (invoice.status === 'draft') {
    return <T style={styles.watermarkDraft}>KONCEPT</T>;
  }
  if (invoice.status === 'voided') {
    return <T style={styles.watermarkVoided}>STORNOVÁNO</T>;
  }
  return null;
}

function InvoiceFooter({ supplierName }: { supplierName: string }) {
  return (
    <View style={styles.footer} fixed>
      <Text style={styles.footerText}>{INVOICE_FOOTER_NOTE}</Text>
      <Text style={[styles.footerText, styles.footerRight]}>Vystavil: {supplierName}</Text>
    </View>
  );
}

function InvoiceHeader({ invoice }: { invoice: InvoicePdfInput }) {
  const { supplier } = invoice;
  const headerHeight = invoiceHeaderHeight(invoice.status);
  return (
    <>
      <View style={styles.headerRow}>
        <View
          style={
            supplier.logoDataUrl
              ? [styles.brandColumn, styles.brandColumnLogo, { height: headerHeight }]
              : styles.brandColumn
          }
        >
          {supplier.logoDataUrl ? (
            <Image src={supplier.logoDataUrl} style={[styles.logo, { height: headerHeight }]} />
          ) : (
            <T style={styles.brandName}>{supplier.name}</T>
          )}
        </View>
        <View style={[styles.titleColumn, { height: headerHeight }]}>
          <T style={styles.title}>FAKTURA</T>
          <T style={styles.invoiceNumberLabel}>Číslo faktury</T>
          {invoice.status === 'draft' ? (
            <T style={styles.invoiceNumberDraft}>bude přiděleno</T>
          ) : (
            <T style={styles.invoiceNumber}>{invoice.number}</T>
          )}
          {invoice.status === 'voided' ? <T style={styles.voidBadge}>STORNOVÁNO</T> : null}
          {invoice.status === 'draft' ? <T style={styles.draftBadge}>KONCEPT</T> : null}
          {invoice.status === 'paid' ? <T style={styles.paidBadge}>ZAPLACENO</T> : null}
        </View>
      </View>
      <View style={styles.rule}>
        <View style={styles.ruleGreen} />
        <View style={styles.ruleGold} />
      </View>

      <View style={styles.parties}>
        <PartyBlock
          heading="Dodavatel"
          name={supplier.name}
          street={supplier.street}
          city={supplier.city}
          postalCode={supplier.postalCode}
          ico={supplier.ico}
          dic={supplier.dic}
          contact={contactLine(supplier.email, supplier.phone)}
          tone="supplier"
        />
        <PartyBlock
          heading="Odběratel"
          name={invoice.buyer.name}
          street={invoice.buyer.street}
          city={invoice.buyer.city}
          postalCode={invoice.buyer.postalCode}
          ico={invoice.buyer.ico}
          dic={invoice.buyer.dic}
          studentName={studentNameForInvoice(invoice.studentName, invoice.buyer.name)}
          tone="buyer"
        />
      </View>

      <View style={styles.metaStrip}>
        <MetaCell label="Datum vystavení" value={formatDateCs(invoice.issueDate)} />
        <MetaCell label="Datum splatnosti" value={formatDateCs(invoice.dueDate)} />
        <MetaCell label="Forma úhrady" value={paymentMethodLabel(invoice)} last />
      </View>
    </>
  );
}

function ContinuationHeader({ invoice }: { invoice: InvoicePdfInput }) {
  return (
    <View style={styles.continuationHeader}>
      <View style={styles.continuationLeft}>
        <T style={styles.continuationLabel}>FAKTURA</T>
        <T style={styles.continuationNumber}>
          {invoice.status === 'draft' ? 'koncept' : `č. ${invoice.number ?? ''}`}
        </T>
      </View>
      <T style={styles.continuationSupplier}>{invoice.supplier.name}</T>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Document                                                            */
/* ------------------------------------------------------------------ */

export interface InvoiceDocumentProps {
  invoice: InvoicePdfInput;
  /** PNG data URL of the QR Platba code; only rendered on valid issued invoices. */
  qrDataUrl?: string | null;
}

export function InvoiceDocument({ invoice, qrDataUrl = null }: InvoiceDocumentProps) {
  const pages = planInvoicePages(invoice);
  const title = invoice.status === 'draft'
    ? 'Faktura – koncept'
    : `Faktura č. ${invoice.number ?? ''}`;

  return (
    <Document
      title={title}
      author={invoice.supplier.name}
      subject="Faktura"
      creator="Faktury – lokální fakturace"
      producer="Faktury"
      language="cs-CZ"
    >
      {pages.map((page, pageIndex) => (
        <Page key={pageIndex} size="A4" style={styles.page}>
          <Watermark invoice={invoice} />
          {pageIndex === 0 ? <InvoiceHeader invoice={invoice} /> : <ContinuationHeader invoice={invoice} />}
          <TableHeader />
          {page.lines.map((line, lineIndex) => (
            <LineRow key={line.id || `${pageIndex}-${lineIndex}`} line={line} striped={lineIndex % 2 === 1} />
          ))}
          {page.showSummary ? <SummaryBlock invoice={invoice} qrDataUrl={qrDataUrl} /> : null}
          <InvoiceFooter supplierName={invoice.supplier.name} />
        </Page>
      ))}
    </Document>
  );
}

/* ------------------------------------------------------------------ */
/* Styles                                                              */
/* ------------------------------------------------------------------ */

const COL_QTY = 52;
const COL_PRICE = 88;
const COL_AMOUNT = 92;
const COL_DESC = CONTENT_WIDTH - COL_QTY - COL_PRICE - COL_AMOUNT;

const styles = StyleSheet.create({
  page: {
    backgroundColor: PDF_COLORS.white,
    paddingTop: 42,
    paddingBottom: 58,
    paddingHorizontal: 46,
    fontFamily: PDF_FONT_FAMILY,
  },
  text: {
    fontFamily: PDF_FONT_FAMILY,
    fontWeight: 400,
    color: PDF_COLORS.ink,
    fontSize: 9.5,
    lineHeight: 1.35,
  },
  alignRight: { textAlign: 'right' },

  /* Watermarks */
  watermarkDraft: {
    position: 'absolute',
    top: 365,
    left: -70,
    width: 735,
    textAlign: 'center',
    transform: 'rotate(-32deg)',
    fontFamily: PDF_FONT_FAMILY,
    fontWeight: 700,
    fontSize: 82,
    color: PDF_COLORS.primary,
    opacity: 0.09,
  },
  watermarkVoided: {
    position: 'absolute',
    top: 365,
    left: -70,
    width: 735,
    textAlign: 'center',
    transform: 'rotate(-32deg)',
    fontFamily: PDF_FONT_FAMILY,
    fontWeight: 700,
    fontSize: 66,
    color: PDF_COLORS.danger,
    opacity: 0.14,
  },

  /* First page header */
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  brandColumn: {
    flexGrow: 1,
    flexShrink: 1,
    paddingRight: 24,
    paddingTop: 4,
  },
  brandColumnLogo: {
    paddingTop: 0,
  },
  logo: {
    alignSelf: 'flex-start',
    objectFit: 'contain',
    objectPositionX: 0,
    objectPositionY: 0,
  },
  brandName: {
    fontSize: 17,
    fontWeight: 700,
    color: PDF_COLORS.primary,
    lineHeight: 1.25,
  },
  titleColumn: {
    alignItems: 'flex-end',
    flexShrink: 0,
  },
  title: {
    fontSize: 27,
    fontWeight: 700,
    color: PDF_COLORS.primary,
    lineHeight: 1.05,
  },
  invoiceNumberLabel: {
    fontSize: 7.2,
    fontWeight: 600,
    textTransform: 'uppercase',
    color: PDF_COLORS.muted,
    marginTop: 8,
  },
  invoiceNumber: {
    fontSize: 14,
    fontWeight: 700,
    color: PDF_COLORS.ink,
    lineHeight: 1.25,
  },
  invoiceNumberDraft: {
    fontSize: 10.5,
    fontWeight: 600,
    color: PDF_COLORS.muted,
    lineHeight: 1.3,
  },
  voidBadge: {
    marginTop: 5,
    fontSize: 7.2,
    fontWeight: 700,
    color: PDF_COLORS.danger,
    borderWidth: 0.8,
    borderColor: PDF_COLORS.danger,
    borderRadius: 2,
    paddingVertical: 2,
    paddingHorizontal: 5,
  },
  draftBadge: {
    marginTop: 5,
    fontSize: 7.2,
    fontWeight: 700,
    color: PDF_COLORS.primary,
    borderWidth: 0.8,
    borderColor: PDF_COLORS.primary,
    borderRadius: 2,
    paddingVertical: 2,
    paddingHorizontal: 5,
  },
  paidBadge: {
    marginTop: 5,
    fontSize: 7.2,
    fontWeight: 700,
    color: PDF_COLORS.primary,
    borderWidth: 0.8,
    borderColor: PDF_COLORS.primary,
    borderRadius: 2,
    paddingVertical: 2,
    paddingHorizontal: 5,
  },
  rule: {
    flexDirection: 'row',
    height: 3,
    marginTop: 9,
    marginBottom: 13,
    borderRadius: 2,
  },
  ruleGreen: {
    flexGrow: 1,
    backgroundColor: PDF_COLORS.primary,
    borderTopLeftRadius: 2,
    borderBottomLeftRadius: 2,
  },
  ruleGold: {
    width: 62,
    backgroundColor: PDF_COLORS.gold,
    borderTopRightRadius: 2,
    borderBottomRightRadius: 2,
  },

  /* Parties */
  parties: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  party: {
    flexGrow: 1,
    flexBasis: 0,
    backgroundColor: PDF_COLORS.soft,
    borderRadius: 6,
    paddingVertical: 10,
    paddingHorizontal: 11,
    marginRight: 5,
  },
  partyBuyer: {
    marginRight: 0,
    marginLeft: 5,
  },
  partyHeading: {
    fontSize: 6.9,
    fontWeight: 700,
    textTransform: 'uppercase',
    color: PDF_COLORS.primary,
    marginBottom: 3.5,
    lineHeight: 1.2,
  },
  partyName: {
    fontSize: 10.5,
    fontWeight: 700,
    color: PDF_COLORS.ink,
    lineHeight: 1.3,
    marginBottom: 1.5,
  },
  partyStudent: {
    fontSize: 8.7,
    fontWeight: 600,
    color: PDF_COLORS.primary,
    lineHeight: 1.4,
    marginBottom: 1,
  },
  partyLine: {
    fontSize: 8.6,
    color: PDF_COLORS.inkSoft,
    lineHeight: 1.4,
  },

  /* Metadata strip */
  metaStrip: {
    flexDirection: 'row',
    backgroundColor: PDF_COLORS.soft,
    borderRadius: 6,
    paddingVertical: 9,
    paddingHorizontal: 4,
    marginBottom: 12,
  },
  metaCell: {
    flexGrow: 1,
    flexBasis: 0,
    paddingHorizontal: 8,
    borderRightWidth: 0.6,
    borderRightColor: PDF_COLORS.line,
  },
  metaCellLast: {
    flexGrow: 1,
    flexBasis: 0,
    paddingHorizontal: 8,
  },
  metaLabel: {
    fontSize: 6.5,
    fontWeight: 600,
    textTransform: 'uppercase',
    color: PDF_COLORS.muted,
    lineHeight: 1.25,
    marginBottom: 2.5,
  },
  metaValue: {
    fontSize: 9.2,
    fontWeight: 600,
    color: PDF_COLORS.ink,
    lineHeight: 1.25,
  },

  /* Table */
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PDF_COLORS.primary,
    paddingVertical: 6.5,
    paddingHorizontal: 8,
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
    minHeight: 24,
  },
  th: {
    fontSize: 6.9,
    fontWeight: 700,
    textTransform: 'uppercase',
    color: PDF_COLORS.white,
    lineHeight: 1.2,
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderBottomWidth: 0.6,
    borderBottomColor: PDF_COLORS.line,
  },
  lineRowStriped: {
    backgroundColor: PDF_COLORS.primarySoft,
  },
  td: {
    fontSize: 9.1,
    color: PDF_COLORS.ink,
    lineHeight: 1.4,
  },
  amountCell: {
    fontWeight: 600,
  },
  colDescription: { width: COL_DESC, paddingRight: 8 },
  colQuantity: { width: COL_QTY },
  colPrice: { width: COL_PRICE },
  colAmount: { width: COL_AMOUNT },

  /* Summary */
  summary: {
    marginTop: 12,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingTop: 8,
    paddingBottom: 2,
  },
  totalLabel: {
    fontSize: 11.5,
    fontWeight: 700,
    color: PDF_COLORS.ink,
    lineHeight: 1.25,
  },
  totalHint: {
    fontSize: 7.4,
    color: PDF_COLORS.muted,
    marginTop: 2,
  },
  totalVoided: {
    fontSize: 7.6,
    color: PDF_COLORS.danger,
    fontWeight: 600,
    marginTop: 2,
  },
  totalPaid: {
    fontSize: 7.6,
    color: PDF_COLORS.primary,
    fontWeight: 600,
    marginTop: 2,
  },
  totalValue: {
    fontSize: 19,
    fontWeight: 700,
    color: PDF_COLORS.primary,
    lineHeight: 1.15,
  },
  voidNotice: {
    backgroundColor: '#fbeeea',
    borderRadius: 5,
    paddingVertical: 6,
    paddingHorizontal: 9,
    marginTop: 6,
    marginBottom: 2,
  },
  voidNoticeText: {
    fontSize: 8.4,
    fontWeight: 600,
    color: PDF_COLORS.danger,
    lineHeight: 1.35,
  },
  paymentBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: PDF_COLORS.soft,
    borderRadius: 7,
    paddingVertical: 11,
    paddingHorizontal: 12,
    marginTop: 10,
  },
  paymentInfo: {
    flexGrow: 1,
    flexShrink: 1,
    paddingRight: 12,
  },
  paymentTitle: {
    fontSize: 7.4,
    fontWeight: 700,
    textTransform: 'uppercase',
    color: PDF_COLORS.primary,
    marginBottom: 6,
  },
  paymentRow: {
    flexDirection: 'row',
    marginBottom: 3,
  },
  paymentLabel: {
    width: 102,
    fontSize: 8.3,
    color: PDF_COLORS.muted,
    lineHeight: 1.35,
  },
  paymentValue: {
    flexGrow: 1,
    flexShrink: 1,
    fontSize: 8.8,
    fontWeight: 600,
    color: PDF_COLORS.ink,
    lineHeight: 1.35,
  },
  paymentVoid: {
    fontSize: 7.8,
    fontWeight: 600,
    color: PDF_COLORS.danger,
    marginTop: 4,
    lineHeight: 1.3,
  },
  paymentPaid: {
    fontSize: 7.8,
    fontWeight: 600,
    color: PDF_COLORS.primary,
    marginTop: 4,
    lineHeight: 1.3,
  },
  qrBox: {
    alignItems: 'center',
    flexShrink: 0,
  },
  qrImage: {
    width: 78,
    height: 78,
    backgroundColor: PDF_COLORS.white,
    borderRadius: 3,
  },
  qrLabel: {
    fontSize: 6.6,
    fontWeight: 600,
    textTransform: 'uppercase',
    color: PDF_COLORS.muted,
    marginTop: 4,
    lineHeight: 1.2,
  },
  qrPlaceholder: {
    width: 80,
    height: 80,
    flexShrink: 0,
    borderWidth: 0.8,
    borderStyle: 'dashed',
    borderColor: PDF_COLORS.muted,
    borderRadius: 5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 7,
  },
  qrPlaceholderText: {
    fontSize: 6.6,
    color: PDF_COLORS.muted,
    textAlign: 'center',
    lineHeight: 1.35,
  },
  noteBlock: {
    marginTop: 11,
  },
  noteLabel: {
    fontSize: 7.2,
    fontWeight: 700,
    textTransform: 'uppercase',
    color: PDF_COLORS.muted,
    marginBottom: 3,
  },
  noteText: {
    fontSize: 8.7,
    color: PDF_COLORS.inkSoft,
    lineHeight: 1.43,
  },

  /* Continuation header */
  continuationHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    paddingBottom: 7,
    borderBottomWidth: 0.8,
    borderBottomColor: PDF_COLORS.line,
  },
  continuationLeft: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  continuationLabel: {
    fontSize: 8,
    fontWeight: 700,
    color: PDF_COLORS.primary,
    marginRight: 6,
  },
  continuationNumber: {
    fontSize: 10.5,
    fontWeight: 600,
    color: PDF_COLORS.ink,
  },
  continuationSupplier: {
    fontSize: 8.5,
    color: PDF_COLORS.muted,
    fontWeight: 600,
  },

  /* Footer */
  footer: {
    position: 'absolute',
    left: 46,
    right: 46,
    bottom: 24,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 6,
    borderTopWidth: 0.6,
    borderTopColor: PDF_COLORS.line,
  },
  // Do not add `lineHeight` here: react-pdf 4 drops text with an explicit
  // lineHeight inside a fixed, absolutely positioned footer.
  footerText: {
    fontFamily: PDF_FONT_FAMILY,
    fontWeight: 400,
    fontSize: 7.3,
    color: PDF_COLORS.muted,
  },
  footerRight: {
    textAlign: 'right',
    flexShrink: 1,
    paddingLeft: 12,
  },
});

export { styles as invoiceDocumentStyles };
