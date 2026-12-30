import { calculateTotalHaler } from '../../domain/money';
import type { Invoice, Payer, Student } from '../../domain/types';

/** Total in haléře for display: stored total for issued/voided, live sum for drafts. */
export function invoiceDisplayTotal(invoice: Invoice): number | null {
  if (invoice.totalHaler !== null) return invoice.totalHaler;
  if (invoice.status === 'draft') {
    const total = calculateTotalHaler(invoice.lines);
    return total > 0 ? total : null;
  }
  return null;
}

/** Number for display; drafts show "Koncept". */
export function invoiceDisplayNumber(invoice: Invoice): string {
  return invoice.number ?? 'Koncept';
}

/** Student name from the issued snapshot, or from the current student for drafts. */
export function invoiceStudentName(
  invoice: Invoice,
  studentsById: ReadonlyMap<string, Student>,
): string {
  if (invoice.studentName) return invoice.studentName;
  if (invoice.studentId) return studentsById.get(invoice.studentId)?.name ?? 'Student';
  return 'Bez studenta';
}

/** Payer name from the issued snapshot, or from the current payer for drafts. */
export function invoicePayerName(
  invoice: Invoice,
  payersById: ReadonlyMap<string, Payer>,
): string {
  if (invoice.buyer) return invoice.buyer.name;
  if (invoice.payerId) return payersById.get(invoice.payerId)?.name ?? 'Odběratel';
  return 'Bez odběratele';
}

/** Link target for an invoice: drafts open in the editor, issued/voided on their detail page. */
export function invoiceDetailPath(invoice: Pick<Invoice, 'id'>): string {
  return `/faktury/${invoice.id}`;
}
