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

export interface PayerInvoiceDefaults {
  description: string;
  unitPrice: string;
}

export function createEmptyLine(unit = DEFAULT_UNIT): InvoiceLine {
  return {
    id: newId(),
    description: '',
    quantity: '1',
    unit,
    unitPrice: '',
  };
}

/** Reads the payer's optional default description and unit price for a new invoice line. */
export function payerInvoiceDefaults(
  payer: Pick<Payer, 'defaultLineDescription' | 'defaultLineUnitPrice'> | null | undefined,
): PayerInvoiceDefaults {
  return {
    description: payer?.defaultLineDescription.trim() ?? '',
    unitPrice: payer?.defaultLineUnitPrice.trim() ?? '',
  };
}

function lineMatchesDefaults(line: InvoiceLine, defaults: PayerInvoiceDefaults): boolean {
  return line.description === defaults.description && line.unitPrice === defaults.unitPrice;
}

/**
 * Applies payer defaults to the initial line of a new invoice without ever
 * overwriting a line the user has already edited. The line is considered
 * untouched when it is empty or still matches the previous payer's defaults.
 */
export function applyPayerDefaultsToInitialLine(
  lines: readonly InvoiceLine[],
  previousDefaults: PayerInvoiceDefaults,
  nextDefaults: PayerInvoiceDefaults,
): readonly InvoiceLine[] {
  if (lines.length !== 1) return lines;
  const line = lines[0];
  const isEmpty = line.description.trim() === '' && line.unitPrice.trim() === '';
  if (!isEmpty && !lineMatchesDefaults(line, previousDefaults)) return lines;
  if (lineMatchesDefaults(line, nextDefaults)) return lines;
  return [{ ...line, description: nextDefaults.description, unitPrice: nextDefaults.unitPrice }];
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
  options: {
    today?: string;
    studentId?: string;
    payerId?: string;
    payerDefaults?: PayerInvoiceDefaults;
  } = {},
): InvoiceFormValues {
  const today = options.today ?? todayIso();
  const dueDays = settings?.defaultDueDays ?? DEFAULT_DUE_DAYS;
  const unit = settings?.defaultUnit.trim() || DEFAULT_UNIT;
  const paymentMethod = settings?.defaultPaymentMethod ?? DEFAULT_PAYMENT_METHOD;
  const line = createEmptyLine(unit);
  if (options.payerDefaults) {
    line.description = options.payerDefaults.description;
    line.unitPrice = options.payerDefaults.unitPrice;
  }
  return {
    studentId: options.studentId ?? '',
    payerId: options.payerId ?? '',
    issueDate: today,
    dueDate: addDaysIso(today, dueDays),
    dueDateIsManual: false,
    paymentMethod,
    variableSymbol: '',
    lines: [line],
    note: '',
  };
}

export function invoiceToFormValues(invoice: Invoice): InvoiceFormValues {
  return {
    studentId: invoice.studentId ?? '',
    payerId: invoice.payerId ?? '',
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    dueDateIsManual: invoice.dueDateIsManual,
    paymentMethod: invoice.paymentMethod,
    variableSymbol: invoice.variableSymbol,
    lines: invoice.lines.map((line) => ({ ...line })),
    note: invoice.note,
  };
}
