export type IsoDate = string;

export type PaymentMethod = 'bank_transfer' | 'cash';

export type InvoiceStatus = 'draft' | 'issued' | 'voided';

/** Contact and billing fields shared by payers and invoice snapshots. */
export interface PartyDetails {
  name: string;
  street: string;
  city: string;
  postalCode: string;
  ico: string;
  dic: string;
  email: string;
  phone: string;
}

/** Snapshot of the invoiced party (payer) stored on an issued invoice. */
export type PayerSnapshot = PartyDetails;

export interface SupplierSnapshot extends PartyDetails {
  bankAccount: string;
  iban: string;
  logoDataUrl: string | null;
}

export interface SupplierSettings extends SupplierSnapshot {
  id: 'supplier';
  /** Default payment term in days. Initial value is 7. */
  defaultDueDays: number;
  defaultUnit: string;
  defaultPaymentMethod: PaymentMethod;
  /** Placeholders: {ROK} and {PORADI}, e.g. "{ROK}{PORADI}" -> 2026001. */
  numberPattern: string;
  numberPadding: number;
  resetNumberingYearly: boolean;
  /** Sequence number that will be used next (in nextNumberYear). */
  nextNumber: number;
  nextNumberYear: number;
  updatedAt: string;
}

/** Invoiced party (parent, adult student, company). Formerly called Customer. */
export interface Payer extends PartyDetails {
  id: string;
  /** Internal note, never printed on an invoice. */
  note: string;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

/** Taught person. Owns the hour balance (lessons and billed hours). */
export interface Student {
  id: string;
  name: string;
  /** Internal note, never printed on an invoice. */
  note: string;
  /** Default payer (who pays the invoices); may be empty. */
  payerId: string | null;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

/** One taught lesson, deducted from the student's hour balance. */
export interface Lesson {
  id: string;
  studentId: string;
  /** ISO timestamp of the lesson entry (set to "now" when recorded). */
  taughtAt: string;
  /** Decimal string with a dot, greater than 0 and at most 8 (e.g. "1.5"). */
  hours: string;
}

export interface InvoiceLine {
  id: string;
  description: string;
  /** Decimal string; comma or dot accepted (e.g. "1,5"). */
  quantity: string;
  unit: string;
  /** Unit price in CZK as a decimal string, at most 2 decimal places. */
  unitPrice: string;
}

export interface Invoice {
  id: string;
  status: InvoiceStatus;
  /** Assigned only when the invoice is issued. Drafts always have null. */
  number: string | null;
  /** Payer (odběratel) who is invoiced. */
  payerId: string | null;
  /** Student whose lessons are billed; drives the attendance balance. */
  studentId: string | null;
  /** Student name snapshotted at issue (filled only once issued). */
  studentName: string | null;
  /** Snapshots are filled when the invoice is issued. */
  supplier: SupplierSnapshot | null;
  buyer: PayerSnapshot | null;
  /** ISO dates (YYYY-MM-DD); empty strings are possible in incomplete drafts. */
  issueDate: string;
  dueDate: string;
  supplyDate: string;
  dueDateIsManual: boolean;
  paymentMethod: PaymentMethod;
  /** For drafts this is the optional manual variable symbol; empty = automatic. */
  variableSymbol: string;
  lines: InvoiceLine[];
  note: string;
  totalHaler: number | null;
  createdAt: string;
  updatedAt: string;
  issuedAt: string | null;
  voidedAt: string | null;
  voidReason: string;
}

/** Editable values of the invoice form. */
export interface InvoiceFormValues {
  studentId: string;
  payerId: string;
  issueDate: string;
  dueDate: string;
  supplyDate: string;
  dueDateIsManual: boolean;
  paymentMethod: PaymentMethod;
  variableSymbol: string;
  lines: InvoiceLine[];
  note: string;
}

export interface BackupMeta {
  lastBackupAt: string | null;
}

export interface BackupFile {
  format: 'adeli-faktura-backup';
  version: 2;
  exportedAt: string;
  appVersion: string;
  data: {
    settings: SupplierSettings | null;
    payers: Payer[];
    students: Student[];
    lessons: Lesson[];
    invoices: Invoice[];
    meta: BackupMeta;
  };
}

export interface ValidationIssue {
  /** Dotted RHF-style path, or "" for a general form error. */
  path: string;
  message: string;
}

export type ToastTone = 'success' | 'error' | 'info';
