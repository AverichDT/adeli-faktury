import type {
  Invoice,
  InvoiceLine,
  InvoiceStatus,
  PayerSnapshot,
  PaymentMethod,
  SupplierSnapshot,
} from '../domain/types';

/** Minimal, self-contained data needed to render an invoice PDF. */
export interface InvoicePdfInput {
  status: InvoiceStatus;
  number: string | null;
  supplier: SupplierSnapshot;
  buyer: PayerSnapshot;
  /**
   * Student name taken from the invoice snapshot (null on drafts without a
   * selected student). Printed as „Za studenta: …“ only when it differs from the
   * payer's name.
   */
  studentName: string | null;
  issueDate: string;
  dueDate: string;
  supplyDate: string;
  paymentMethod: PaymentMethod;
  variableSymbol: string;
  lines: InvoiceLine[];
  note: string;
  totalHaler: number;
  voidedAt: string | null;
}

/** Converts a stored issued/voided invoice into PDF input; throws for incomplete drafts. */
export function pdfInputFromInvoice(invoice: Invoice): InvoicePdfInput {
  if (!invoice.supplier || !invoice.buyer || invoice.totalHaler == null || !invoice.number) {
    throw new Error('Z konceptu nelze vytvořit finální PDF bez vystavení faktury.');
  }
  return {
    status: invoice.status,
    number: invoice.number,
    supplier: invoice.supplier,
    buyer: invoice.buyer,
    studentName: invoice.studentName,
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    supplyDate: invoice.supplyDate,
    paymentMethod: invoice.paymentMethod,
    variableSymbol: invoice.variableSymbol,
    lines: invoice.lines,
    note: invoice.note,
    totalHaler: invoice.totalHaler,
    voidedAt: invoice.voidedAt,
  };
}
