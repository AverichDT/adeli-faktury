import { payerSnapshot, supplierSnapshot } from '../domain/invoice';
import { calculateTotalHaler } from '../domain/money';
import type { InvoiceFormValues, Payer, SupplierSettings } from '../domain/types';
import type { InvoicePdfInput } from './types';

/**
 * Builds preview data for an unsaved draft from the editor form. No invoice
 * number is assigned, the QR code is never generated and variable symbol is
 * only shown when entered manually.
 */
export function draftPdfInput(
  values: InvoiceFormValues,
  settings: SupplierSettings,
  payer: Payer,
  studentName: string | null,
): InvoicePdfInput {
  return {
    status: 'draft',
    number: null,
    supplier: supplierSnapshot(settings),
    buyer: payerSnapshot(payer),
    studentName,
    issueDate: values.issueDate,
    dueDate: values.dueDate,
    supplyDate: values.supplyDate,
    paymentMethod: values.paymentMethod,
    variableSymbol: values.paymentMethod === 'bank_transfer' ? values.variableSymbol.trim() : '',
    lines: values.lines.map((line) => ({ ...line })),
    note: values.note,
    totalHaler: calculateTotalHaler(values.lines),
    voidedAt: null,
  };
}
