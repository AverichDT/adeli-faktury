import {
  DEFAULT_DUE_DAYS,
  DEFAULT_PAYMENT_METHOD,
  DEFAULT_UNIT,
} from './constants';
import { isValidPostalCode } from './czech';
import { addDaysIso, todayIso } from './dates';
import { newId } from '../lib/id';
import type {
  Invoice,
  InvoiceFormValues,
  InvoiceLine,
  Payer,
  PayerSnapshot,
  SupplierSettings,
  SupplierSnapshot,
} from './types';

export function createEmptyLine(unit = DEFAULT_UNIT): InvoiceLine {
  return {
    id: newId(),
    description: '',
    quantity: '1',
    unit,
    unitPrice: '',
  };
}

export function supplierSnapshot(settings: SupplierSettings): SupplierSnapshot {
  return {
    name: settings.name,
    street: settings.street,
    city: settings.city,
    postalCode: settings.postalCode,
    ico: settings.ico,
    dic: settings.dic,
    email: settings.email,
    phone: settings.phone,
    bankAccount: settings.bankAccount,
    iban: settings.iban,
    logoDataUrl: settings.logoDataUrl,
  };
}

/** Snapshot of the invoiced party stored on an issued invoice. */
export function payerSnapshot(payer: Payer): PayerSnapshot {
  return {
    name: payer.name,
    street: payer.street,
    city: payer.city,
    postalCode: payer.postalCode,
    ico: payer.ico,
    dic: payer.dic,
    email: payer.email,
    phone: payer.phone,
  };
}

/** Trims, collapses whitespace and lowercases for a Czech name comparison. */
function normalizeNameForCompare(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLocaleLowerCase('cs-CZ');
}

/**
 * The student is printed on the invoice only when their name differs from the
 * payer (e.g. a parent pays for a child). A self-paying student is not listed
 * twice. Returns the trimmed student name to print, or null to omit it.
 */
export function studentNameForInvoice(
  studentName: string | null | undefined,
  buyerName: string | null | undefined,
): string | null {
  const student = (studentName ?? '').replace(/\s+/g, ' ').trim();
  const buyer = (buyerName ?? '').replace(/\s+/g, ' ').trim();
  if (!student) return null;
  if (normalizeNameForCompare(student) === normalizeNameForCompare(buyer)) return null;
  return student;
}

/** True when supplier identity and address are filled enough to start invoicing. */
export function isSupplierConfigured(settings: SupplierSettings | null | undefined): boolean {
  if (!settings) return false;
  return (
    settings.name.trim().length > 0 &&
    settings.street.trim().length > 0 &&
    settings.city.trim().length > 0 &&
    isValidPostalCode(settings.postalCode)
  );
}

export function createDefaultInvoiceFormValues(
  settings: SupplierSettings | null,
  options: { today?: string; studentId?: string; payerId?: string } = {},
): InvoiceFormValues {
  const today = options.today ?? todayIso();
  const dueDays = settings?.defaultDueDays ?? DEFAULT_DUE_DAYS;
  const unit = settings?.defaultUnit.trim() || DEFAULT_UNIT;
  const paymentMethod = settings?.defaultPaymentMethod ?? DEFAULT_PAYMENT_METHOD;
  return {
    studentId: options.studentId ?? '',
    payerId: options.payerId ?? '',
    issueDate: today,
    dueDate: addDaysIso(today, dueDays),
    supplyDate: today,
    dueDateIsManual: false,
    paymentMethod,
    variableSymbol: '',
    lines: [createEmptyLine(unit)],
    note: '',
  };
}

export function invoiceToFormValues(invoice: Invoice): InvoiceFormValues {
  return {
    studentId: invoice.studentId ?? '',
    payerId: invoice.payerId ?? '',
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    supplyDate: invoice.supplyDate,
    dueDateIsManual: invoice.dueDateIsManual,
    paymentMethod: invoice.paymentMethod,
    variableSymbol: invoice.variableSymbol,
    lines: invoice.lines.map((line) => ({ ...line })),
    note: invoice.note,
  };
}
