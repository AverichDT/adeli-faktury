import { z } from 'zod';
import { validateLessonHours } from './attendance';
import { BACKUP_FORMAT, BACKUP_VERSION, LIMITS } from './constants';
import { isIsoDate } from './dates';
import { calculateTotalHaler, countDecimalPlaces, parseDecimal } from './money';
import { validateVariableSymbol } from './numbering';
import type { BackupFile, Invoice, SupplierSettings } from './types';
import { validatePayer, validateStudent, validateSupplierSettings } from './validation';

const partySchema = z.object({
  name: z.string().max(500),
  street: z.string().max(500),
  city: z.string().max(500),
  postalCode: z.string().max(50),
  ico: z.string().max(100),
  dic: z.string().max(100),
  email: z.string().max(500),
  phone: z.string().max(100),
});

const supplierSnapshotSchema = partySchema.extend({
  bankAccount: z.string().max(100),
  iban: z.string().max(100),
  logoDataUrl: z.string().nullable(),
});

const supplierSettingsSchema = supplierSnapshotSchema.extend({
  id: z.literal('supplier'),
  defaultDueDays: z.number(),
  defaultUnit: z.string(),
  defaultPaymentMethod: z.enum(['bank_transfer', 'cash']),
  numberPattern: z.string(),
  numberPadding: z.number(),
  resetNumberingYearly: z.boolean(),
  nextNumber: z.number(),
  nextNumberYear: z.number(),
  updatedAt: z.string(),
});

const payerSchema = partySchema.extend({
  id: z.string().min(1),
  note: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  archivedAt: z.string().nullable(),
});

const studentSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  note: z.string(),
  payerId: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  archivedAt: z.string().nullable(),
});

const lessonSchema = z.object({
  id: z.string().min(1),
  studentId: z.string().min(1),
  taughtAt: z.string(),
  hours: z.string(),
});

const invoiceLineSchema = z.object({
  id: z.string().min(1),
  description: z.string(),
  quantity: z.string(),
  unit: z.string(),
  unitPrice: z.string(),
});

const invoiceSchema = z.object({
  id: z.string().min(1),
  status: z.enum(['draft', 'issued', 'voided']),
  number: z.string().nullable(),
  payerId: z.string().nullable(),
  studentId: z.string().nullable(),
  studentName: z.string().nullable(),
  supplier: supplierSnapshotSchema.nullable(),
  buyer: partySchema.nullable(),
  issueDate: z.string(),
  dueDate: z.string(),
  supplyDate: z.string(),
  dueDateIsManual: z.boolean(),
  paymentMethod: z.enum(['bank_transfer', 'cash']),
  variableSymbol: z.string(),
  lines: z.array(invoiceLineSchema),
  note: z.string(),
  totalHaler: z.number().int().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  issuedAt: z.string().nullable(),
  voidedAt: z.string().nullable(),
  voidReason: z.string(),
});

export const backupSchema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(BACKUP_VERSION),
  exportedAt: z.string(),
  appVersion: z.string(),
  data: z.object({
    settings: supplierSettingsSchema.nullable(),
    payers: z.array(payerSchema),
    students: z.array(studentSchema),
    lessons: z.array(lessonSchema),
    invoices: z.array(invoiceSchema),
    meta: z.object({
      lastBackupAt: z.string().nullable(),
    }),
  }),
});

export type BackupParseResult =
  | { ok: true; backup: BackupFile }
  | { ok: false; errors: string[] };

function isValidTimestamp(value: string): boolean {
  return value.trim().length > 0 && !Number.isNaN(Date.parse(value));
}

function lineIsValidForIssued(line: Invoice['lines'][number]): boolean {
  const description = line.description.trim();
  const unit = line.unit.trim();
  const quantity = parseDecimal(line.quantity);
  const price = parseDecimal(line.unitPrice);
  const priceDecimals = countDecimalPlaces(line.unitPrice);
  return (
    description.length > 0 &&
    description.length <= LIMITS.maxLineDescription &&
    unit.length > 0 &&
    unit.length <= LIMITS.maxLineUnit &&
    quantity !== null &&
    quantity.greaterThan(0) &&
    quantity.lessThanOrEqualTo(LIMITS.maxQuantity) &&
    quantity.decimalPlaces() <= LIMITS.quantityDecimals &&
    price !== null &&
    price.greaterThan(0) &&
    priceDecimals !== null &&
    priceDecimals <= LIMITS.priceDecimals &&
    price.times(100).lessThanOrEqualTo(LIMITS.maxUnitPriceHaler)
  );
}

interface BackupReferences {
  payerIds: ReadonlySet<string>;
  studentIds: ReadonlySet<string>;
}

function validateIssuedInvoiceForBackup(invoice: Invoice, refs: BackupReferences): string[] {
  const problems: string[] = [];
  const label = `Faktura ${invoice.number ?? invoice.id}`;

  if (!invoice.number || !invoice.number.trim()) problems.push(`${label}: chybí číslo faktury.`);
  if (!invoice.supplier) problems.push(`${label}: chybí snapshot dodavatele.`);
  if (!invoice.buyer) problems.push(`${label}: chybí snapshot odběratele.`);
  if (!invoice.issuedAt) problems.push(`${label}: chybí datum vystavení (issuedAt).`);

  if (!invoice.payerId) problems.push(`${label}: chybí odběratel.`);
  else if (!refs.payerIds.has(invoice.payerId)) problems.push(`${label}: odběratel neexistuje.`);
  if (!invoice.studentId) problems.push(`${label}: chybí student.`);
  else if (!refs.studentIds.has(invoice.studentId)) problems.push(`${label}: student neexistuje.`);
  if (!invoice.studentName || !invoice.studentName.trim()) {
    problems.push(`${label}: chybí jméno studenta.`);
  } else {
    for (const issue of validateStudent({ name: invoice.studentName, note: '' })) {
      problems.push(`${label}: student – ${issue.message}`);
    }
  }

  if (!isIsoDate(invoice.issueDate) || !isIsoDate(invoice.dueDate) || !isIsoDate(invoice.supplyDate)) {
    problems.push(`${label}: neplatné datum.`);
  } else if (invoice.dueDate < invoice.issueDate) {
    problems.push(`${label}: datum splatnosti je před datem vystavení.`);
  }
  if (validateVariableSymbol(invoice.variableSymbol)) {
    problems.push(`${label}: neplatný variabilní symbol.`);
  }
  if (invoice.voidedAt !== null && !isIsoDate(invoice.voidedAt.slice(0, 10))) {
    problems.push(`${label}: neplatné datum stornování.`);
  }

  if (invoice.supplier) {
    const settings: SupplierSettings = {
      ...invoice.supplier,
      id: 'supplier',
      defaultDueDays: 7,
      defaultUnit: 'hodina',
      defaultPaymentMethod: 'bank_transfer',
      numberPattern: '{ROK}{PORADI}',
      numberPadding: 3,
      resetNumberingYearly: true,
      nextNumber: 1,
      nextNumberYear: 2026,
      updatedAt: '',
    };
    const supplierIssues = validateSupplierSettings(settings, {
      requireBank: invoice.paymentMethod === 'bank_transfer',
    });
    for (const issue of supplierIssues) problems.push(`${label}: dodavatel – ${issue.message}`);
  }

  if (invoice.buyer) {
    const buyerIssues = validatePayer({ ...invoice.buyer, note: '' });
    for (const issue of buyerIssues) problems.push(`${label}: odběratel – ${issue.message}`);
  }

  if (invoice.lines.length === 0) {
    problems.push(`${label}: faktura nemá žádné položky.`);
  } else if (!invoice.lines.every(lineIsValidForIssued)) {
    problems.push(`${label}: obsahuje neplatnou položku.`);
  } else {
    const total = calculateTotalHaler(invoice.lines);
    if (total <= 0 || total > LIMITS.maxTotalHaler) problems.push(`${label}: neplatná celková částka.`);
    if (invoice.totalHaler !== total) problems.push(`${label}: uložená celková částka nesouhlasí.`);
  }

  if (invoice.note.length > LIMITS.maxNote) problems.push(`${label}: příliš dlouhá poznámka.`);
  return problems;
}

export function validateBackupSemantics(backup: BackupFile): string[] {
  const errors: string[] = [];

  if (backup.data.settings) {
    const settingsIssues = validateSupplierSettings(backup.data.settings);
    for (const issue of settingsIssues) errors.push(`Nastavení: ${issue.message}`);
  }

  const payerIds = new Set<string>();
  for (const payer of backup.data.payers) {
    if (payerIds.has(payer.id)) errors.push(`Duplicitní ID odběratele: ${payer.id}.`);
    payerIds.add(payer.id);
    for (const issue of validatePayer(payer)) {
      errors.push(`Odběratel ${payer.name || payer.id}: ${issue.message}`);
    }
    if (payer.archivedAt !== null && !isValidTimestamp(payer.archivedAt)) {
      errors.push(`Odběratel ${payer.name || payer.id}: neplatné datum archivace.`);
    }
  }

  const studentIds = new Set<string>();
  for (const student of backup.data.students) {
    if (studentIds.has(student.id)) errors.push(`Duplicitní ID studenta: ${student.id}.`);
    studentIds.add(student.id);
    for (const issue of validateStudent(student)) {
      errors.push(`Student ${student.name || student.id}: ${issue.message}`);
    }
    if (student.payerId !== null && !payerIds.has(student.payerId)) {
      errors.push(`Student ${student.name || student.id}: výchozí odběratel neexistuje.`);
    }
    if (student.archivedAt !== null && !isValidTimestamp(student.archivedAt)) {
      errors.push(`Student ${student.name || student.id}: neplatné datum archivace.`);
    }
  }

  const lessonIds = new Set<string>();
  for (const lesson of backup.data.lessons) {
    if (lessonIds.has(lesson.id)) errors.push(`Duplicitní ID lekce: ${lesson.id}.`);
    lessonIds.add(lesson.id);
    if (!studentIds.has(lesson.studentId)) {
      errors.push(`Lekce ${lesson.id}: student neexistuje.`);
    }
    if (!isValidTimestamp(lesson.taughtAt)) {
      errors.push(`Lekce ${lesson.id}: neplatné datum a čas výuky.`);
    }
    const hoursError = validateLessonHours(lesson.hours);
    if (hoursError) errors.push(`Lekce ${lesson.id}: ${hoursError}`);
  }

  const refs: BackupReferences = { payerIds, studentIds };
  const invoiceIds = new Set<string>();
  const invoiceNumbers = new Set<string>();
  for (const invoice of backup.data.invoices) {
    if (invoiceIds.has(invoice.id)) errors.push(`Duplicitní ID faktury: ${invoice.id}.`);
    invoiceIds.add(invoice.id);

    if (invoice.number !== null) {
      if (invoiceNumbers.has(invoice.number)) errors.push(`Duplicitní číslo faktury: ${invoice.number}.`);
      invoiceNumbers.add(invoice.number);
    }

    if (invoice.payerId !== null && !payerIds.has(invoice.payerId)) {
      errors.push(`Faktura ${invoice.number ?? invoice.id}: odběratel neexistuje.`);
    }
    if (invoice.studentId !== null && !studentIds.has(invoice.studentId)) {
      errors.push(`Faktura ${invoice.number ?? invoice.id}: student neexistuje.`);
    }

    if (invoice.status === 'draft') {
      if (invoice.number !== null) errors.push(`Koncept ${invoice.id} nesmí mít přidělené číslo.`);
      if (invoice.studentName !== null) errors.push(`Koncept ${invoice.id} nesmí mít uložené jméno studenta.`);
      continue;
    }
    errors.push(...validateIssuedInvoiceForBackup(invoice, refs));
  }

  return errors;
}

/** Validates structure and semantics of an untrusted parsed JSON value. */
export function parseBackupFile(input: unknown): BackupParseResult {
  const parsed = backupSchema.safeParse(input);
  if (!parsed.success) {
    const errors = parsed.error.issues.slice(0, 12).map((issue) => {
      const path = issue.path.length ? issue.path.join('.') : 'soubor';
      return `${path}: ${issue.message}`;
    });
    return { ok: false, errors };
  }
  const backup = parsed.data as BackupFile;
  const semanticErrors = validateBackupSemantics(backup);
  if (semanticErrors.length > 0) {
    return { ok: false, errors: semanticErrors.slice(0, 12) };
  }
  return { ok: true, backup };
}
