import { z } from 'zod';
import { validateLessonHours, validateLessonNote } from './attendance';
import { BACKUP_FORMAT, BACKUP_VERSION, LIMITS } from './constants';
import { isIsoDate } from './dates';
import { isValidFinanceMonthRow } from './finance';
import { calculateTotalHaler, countDecimalPlaces, parseDecimal } from './money';
import { validateVariableSymbol } from './numbering';
import type { BackupFile, Invoice, StudentStatus, SupplierSettings } from './types';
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

const payerBaseSchema = partySchema.extend({
  id: z.string().min(1),
  note: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  archivedAt: z.string().nullable(),
});

const payerV3Schema = payerBaseSchema.extend({
  defaultLineDescription: z.string(),
  defaultLineUnitPrice: z.string(),
});

const payerV2Schema = payerBaseSchema;

const studentV3Schema = z.object({
  id: z.string().min(1),
  name: z.string(),
  note: z.string(),
  email: z.string(),
  birthday: z.string(),
  status: z.enum(['regular', 'irregular', 'paused', 'ended']),
  endedAt: z.string().nullable(),
  payerId: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const studentV2Schema = z.object({
  id: z.string().min(1),
  name: z.string(),
  note: z.string(),
  payerId: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  archivedAt: z.string().nullable(),
});

const lessonV3Schema = z.object({
  id: z.string().min(1),
  studentId: z.string().min(1),
  taughtAt: z.string(),
  hours: z.string(),
});

const lessonSchema = lessonV3Schema.extend({
  note: z.string().max(LIMITS.maxLessonNote),
});

const financeMonthSchema = z.object({
  id: z.string().min(1),
  year: z.number().int().min(1).max(9999),
  month: z.number().int().min(1).max(12),
  mandatoryPaymentsHaler: z.number().int().min(0).max(LIMITS.maxFinanceAmountHaler),
  personalExpensesHaler: z.number().int().min(0).max(LIMITS.maxFinanceAmountHaler),
  updatedAt: z.string(),
});

const invoiceLineSchema = z.object({
  id: z.string().min(1),
  description: z.string(),
  quantity: z.string(),
  unit: z.string(),
  unitPrice: z.string(),
});

const invoiceBaseSchema = z.object({
  id: z.string().min(1),
  number: z.string().nullable(),
  payerId: z.string().nullable(),
  studentId: z.string().nullable(),
  studentName: z.string().nullable(),
  supplier: supplierSnapshotSchema.nullable(),
  buyer: partySchema.nullable(),
  issueDate: z.string(),
  dueDate: z.string(),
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

const invoiceV3Schema = invoiceBaseSchema.extend({
  status: z.enum(['draft', 'issued', 'paid', 'voided']),
  paidAt: z.string().nullable(),
});

const invoiceV5Schema = invoiceV3Schema.extend({
  sentAt: z.string().nullable(),
  reminderSentAt: z.string().nullable(),
});

const invoiceV2Schema = invoiceBaseSchema.extend({
  status: z.enum(['draft', 'issued', 'voided']),
  supplyDate: z.string(),
});

const backupV5Schema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(BACKUP_VERSION),
  exportedAt: z.string(),
  appVersion: z.string(),
  data: z.object({
    settings: supplierSettingsSchema.nullable(),
    payers: z.array(payerV3Schema),
    students: z.array(studentV3Schema),
    lessons: z.array(lessonSchema),
    invoices: z.array(invoiceV5Schema),
    financeMonths: z.array(financeMonthSchema),
    meta: z.object({
      lastBackupAt: z.string().nullable(),
    }),
  }),
});

const backupV4Schema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(4),
  exportedAt: z.string(),
  appVersion: z.string(),
  data: z.object({
    settings: supplierSettingsSchema.nullable(),
    payers: z.array(payerV3Schema),
    students: z.array(studentV3Schema),
    lessons: z.array(lessonSchema),
    invoices: z.array(invoiceV3Schema),
    financeMonths: z.array(financeMonthSchema),
    meta: z.object({
      lastBackupAt: z.string().nullable(),
    }),
  }),
});

const backupV3Schema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(3),
  exportedAt: z.string(),
  appVersion: z.string(),
  data: z.object({
    settings: supplierSettingsSchema.nullable(),
    payers: z.array(payerV3Schema),
    students: z.array(studentV3Schema),
    lessons: z.array(lessonV3Schema),
    invoices: z.array(invoiceV3Schema),
    meta: z.object({
      lastBackupAt: z.string().nullable(),
    }),
  }),
});

const backupV2Schema = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(2),
  exportedAt: z.string(),
  appVersion: z.string(),
  data: z.object({
    settings: supplierSettingsSchema.nullable(),
    payers: z.array(payerV2Schema),
    students: z.array(studentV2Schema),
    lessons: z.array(lessonV3Schema),
    invoices: z.array(invoiceV2Schema),
    meta: z.object({
      lastBackupAt: z.string().nullable(),
    }),
  }),
});

type BackupV2 = z.infer<typeof backupV2Schema>;
type BackupV3 = z.infer<typeof backupV3Schema>;
type BackupV4 = z.infer<typeof backupV4Schema>;

function migrateBackupV4(raw: BackupV4): BackupFile {
  return {
    format: raw.format,
    version: BACKUP_VERSION,
    exportedAt: raw.exportedAt,
    appVersion: raw.appVersion,
    data: {
      settings: raw.data.settings,
      payers: raw.data.payers,
      students: raw.data.students,
      lessons: raw.data.lessons,
      invoices: raw.data.invoices.map((invoice) => ({
        ...invoice,
        sentAt: null,
        reminderSentAt: null,
      })),
      financeMonths: raw.data.financeMonths,
      meta: raw.data.meta,
    },
  };
}

function migrateBackupV3(raw: BackupV3): BackupFile {
  return {
    format: raw.format,
    version: BACKUP_VERSION,
    exportedAt: raw.exportedAt,
    appVersion: raw.appVersion,
    data: {
      settings: raw.data.settings,
      payers: raw.data.payers,
      students: raw.data.students,
      lessons: raw.data.lessons.map((lesson) => ({ ...lesson, note: '' })),
      invoices: raw.data.invoices.map((invoice) => ({
        ...invoice,
        sentAt: null,
        reminderSentAt: null,
      })),
      financeMonths: [],
      meta: raw.data.meta,
    },
  };
}

function migrateBackupV2(raw: BackupV2): BackupFile {
  return {
    format: raw.format,
    version: BACKUP_VERSION,
    exportedAt: raw.exportedAt,
    appVersion: raw.appVersion,
    data: {
      settings: raw.data.settings,
      payers: raw.data.payers.map((payer) => ({
        ...payer,
        defaultLineDescription: '',
        defaultLineUnitPrice: '',
      })),
      students: raw.data.students.map((student) => ({
        id: student.id,
        name: student.name,
        note: student.note,
        email: '',
        birthday: '',
        status: (student.archivedAt !== null ? 'ended' : 'regular') as StudentStatus,
        endedAt: student.archivedAt,
        payerId: student.payerId,
        createdAt: student.createdAt,
        updatedAt: student.updatedAt,
      })),
      lessons: raw.data.lessons.map((lesson) => ({ ...lesson, note: '' })),
      invoices: raw.data.invoices.map((invoice) => {
        const withoutSupplyDate: Partial<typeof invoice> = { ...invoice };
        delete withoutSupplyDate.supplyDate;
        return {
          ...(withoutSupplyDate as Omit<typeof invoice, 'supplyDate'>),
          sentAt: null,
          reminderSentAt: null,
          paidAt: null,
        };
      }),
      financeMonths: [],
      meta: raw.data.meta,
    },
  };
}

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

  if (!isIsoDate(invoice.issueDate) || !isIsoDate(invoice.dueDate)) {
    problems.push(`${label}: neplatné datum.`);
  } else if (invoice.dueDate < invoice.issueDate) {
    problems.push(`${label}: datum splatnosti je před datem vystavení.`);
  }
  if (validateVariableSymbol(invoice.variableSymbol)) {
    problems.push(`${label}: neplatný variabilní symbol.`);
  }
  if (invoice.status === 'paid' && !invoice.paidAt) {
    problems.push(`${label}: chybí datum zaplacení (paidAt).`);
  }
  if (invoice.sentAt !== null && !isValidTimestamp(invoice.sentAt)) {
    problems.push(`${label}: neplatné datum odeslání.`);
  }
  if (invoice.reminderSentAt !== null && !isValidTimestamp(invoice.reminderSentAt)) {
    problems.push(`${label}: neplatné datum odeslání upomínky.`);
  }
  if (invoice.reminderSentAt !== null && invoice.sentAt === null) {
    problems.push(`${label}: upomínka nemůže být odeslaná bez odeslání faktury.`);
  }
  if (invoice.paidAt !== null && !isValidTimestamp(invoice.paidAt)) {
    problems.push(`${label}: neplatné datum zaplacení.`);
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
    if (student.endedAt !== null && !isValidTimestamp(student.endedAt)) {
      errors.push(`Student ${student.name || student.id}: neplatné datum ukončení.`);
    }
    if (student.status === 'ended' && student.endedAt === null) {
      errors.push(`Student ${student.name || student.id}: ukončený student musí mít datum ukončení.`);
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
    const noteError = validateLessonNote(lesson.note);
    if (noteError) errors.push(`Lekce ${lesson.id}: ${noteError}`);
  }

  const financeMonthIds = new Set<string>();
  for (const row of backup.data.financeMonths) {
    if (financeMonthIds.has(row.id)) {
      errors.push(`Duplicitní měsíc kalkulačky: ${row.id}.`);
    }
    financeMonthIds.add(row.id);
    if (!isValidFinanceMonthRow(row)) {
      errors.push(`Kalkulace ${row.id}: neplatný rok, měsíc nebo identifikátor.`);
    }
    if (!isValidTimestamp(row.updatedAt)) {
      errors.push(`Kalkulace ${row.id}: neplatné datum uložení.`);
    }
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
      if (invoice.paidAt !== null) errors.push(`Koncept ${invoice.id} nesmí mít datum zaplacení.`);
      if (invoice.sentAt !== null || invoice.reminderSentAt !== null) {
        errors.push(`Koncept ${invoice.id} nesmí mít datum odeslání.`);
      }
      continue;
    }
    errors.push(...validateIssuedInvoiceForBackup(invoice, refs));
  }

  return errors;
}

function formatSchemaIssues(error: z.ZodError): string[] {
  return error.issues.slice(0, 12).map((issue) => {
    const path = issue.path.length ? issue.path.join('.') : 'soubor';
    return `${path}: ${issue.message}`;
  });
}

/** Validates structure and semantics of an untrusted parsed JSON value. */
export function parseBackupFile(input: unknown): BackupParseResult {
  let backup: BackupFile;

  const version =
    typeof input === 'object' && input !== null ? (input as { version?: unknown }).version : undefined;
  if (version === 2) {
    const parsed = backupV2Schema.safeParse(input);
    if (!parsed.success) return { ok: false, errors: formatSchemaIssues(parsed.error) };
    backup = migrateBackupV2(parsed.data);
  } else if (version === 3) {
    const parsed = backupV3Schema.safeParse(input);
    if (!parsed.success) return { ok: false, errors: formatSchemaIssues(parsed.error) };
    backup = migrateBackupV3(parsed.data);
  } else if (version === 4) {
    const parsed = backupV4Schema.safeParse(input);
    if (!parsed.success) return { ok: false, errors: formatSchemaIssues(parsed.error) };
    backup = migrateBackupV4(parsed.data);
  } else {
    const parsed = backupV5Schema.safeParse(input);
    if (!parsed.success) return { ok: false, errors: formatSchemaIssues(parsed.error) };
    backup = parsed.data;
  }

  const semanticErrors = validateBackupSemantics(backup);
  if (semanticErrors.length > 0) {
    return { ok: false, errors: semanticErrors.slice(0, 12) };
  }
  return { ok: true, backup };
}
