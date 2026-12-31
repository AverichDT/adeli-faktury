import {
  APP_VERSION,
  BACKUP_FORMAT,
  BACKUP_VERSION,
  DEFAULT_DUE_DAYS,
  DEFAULT_UNIT,
  LIMITS,
} from '../domain/constants';
import {
  normalizeLessonHours,
  normalizeLessonNote,
  validateLessonHours,
  validateLessonNote,
} from '../domain/attendance';
import {
  financeMonthId,
  isValidFinanceMonth,
  isValidFinanceYear,
} from '../domain/finance';
import { czechAccountToIban, validateAndNormalizeBankDetails } from '../domain/bank';
import { addDaysIso, currentYear, todayIso } from '../domain/dates';
import { ValidationError } from '../domain/errors';
import type { InvoiceEmailKind } from '../domain/email';
import { createEmptyLine, payerSnapshot, supplierSnapshot } from '../domain/invoice';
import { calculateTotalHaler } from '../domain/money';
import { allocateInvoiceNumber, resolveVariableSymbol } from '../domain/numbering';
import { parseBackupFile } from '../domain/backup';
import type {
  BackupFile,
  FinanceMonth,
  Invoice,
  InvoiceFormValues,
  InvoiceLine,
  Lesson,
  PartyDetails,
  Payer,
  Student,
  StudentStatus,
  SupplierSettings,
} from '../domain/types';
import {
  validateInvoiceForIssue,
  validatePayer,
  validateStudent,
  validateSupplierSettings,
} from '../domain/validation';
import { formatPostalCode } from '../domain/czech';
import { newId } from '../lib/id';
import { db } from './db';

export type PayerFormValues = PartyDetails & {
  note: string;
  defaultLineDescription?: string;
  defaultLineUnitPrice?: string;
};

/** How the student's default payer is resolved when saving the student form. */
export type StudentPayerLink =
  | { kind: 'existing'; payerId: string }
  | { kind: 'new'; payer: PayerFormValues }
  | { kind: 'none' };

export interface StudentFormValues {
  name: string;
  note: string;
  email?: string;
  birthday?: string;
  status?: StudentStatus;
  payer: StudentPayerLink;
}

function normalizeParty<T extends PartyDetails>(party: T): T {
  return {
    ...party,
    name: party.name.trim(),
    street: party.street.trim(),
    city: party.city.trim(),
    postalCode: formatPostalCode(party.postalCode),
    ico: party.ico.trim(),
    dic: party.dic.trim().toUpperCase(),
    email: party.email.trim(),
    phone: party.phone.trim(),
  };
}

export function normalizePayerValues(
  values: PayerFormValues,
): PayerFormValues & { defaultLineDescription: string; defaultLineUnitPrice: string } {
  return {
    ...normalizeParty(values),
    note: values.note.trim(),
    defaultLineDescription: (values.defaultLineDescription ?? '').trim(),
    defaultLineUnitPrice: (values.defaultLineUnitPrice ?? '').trim(),
  };
}

function normalizeLine(line: InvoiceLine): InvoiceLine {
  return {
    id: line.id || newId(),
    description: line.description.trim(),
    quantity: line.quantity.trim(),
    unit: line.unit.trim(),
    unitPrice: line.unitPrice.trim(),
  };
}

function normalizeSettingsInput(input: SupplierSettings): SupplierSettings {
  const bank = validateAndNormalizeBankDetails(input.bankAccount, input.iban);
  return {
    ...normalizeParty(input),
    id: 'supplier',
    bankAccount: bank.normalizedAccount,
    iban:
      bank.normalizedIban ||
      (bank.normalizedAccount ? czechAccountToIban(bank.normalizedAccount) ?? '' : ''),
    logoDataUrl: input.logoDataUrl || null,
    defaultUnit: input.defaultUnit.trim(),
    numberPattern: input.numberPattern.trim(),
    updatedAt: input.updatedAt,
  };
}

/* ------------------------------------------------------------------ */
/* Settings                                                            */
/* ------------------------------------------------------------------ */

export async function saveSettings(input: SupplierSettings): Promise<SupplierSettings> {
  const issues = validateSupplierSettings(input);
  if (issues.length > 0) throw new ValidationError(issues);
  const normalized: SupplierSettings = {
    ...normalizeSettingsInput(input),
    updatedAt: new Date().toISOString(),
  };
  await db.settings.put(normalized);
  return normalized;
}

/* ------------------------------------------------------------------ */
/* Payers (odběratelé)                                                 */
/* ------------------------------------------------------------------ */

export async function savePayer(
  values: PayerFormValues,
  id?: string | null,
): Promise<Payer> {
  const issues = validatePayer(values);
  if (issues.length > 0) throw new ValidationError(issues);
  const normalized = normalizePayerValues(values);
  const now = new Date().toISOString();

  return db.transaction('rw', db.payers, async () => {
    const existing = id ? await db.payers.get(id) : undefined;
    if (id && !existing) throw new Error('Odběratel nebyl nalezen. Možná byl mezitím odebrán.');
    const payer: Payer = {
      ...normalized,
      id: existing?.id ?? newId(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      archivedAt: existing?.archivedAt ?? null,
    };
    await db.payers.put(payer);
    return payer;
  });
}

export async function setPayerArchived(id: string, archived: boolean): Promise<Payer> {
  return db.transaction('rw', db.payers, async () => {
    const existing = await db.payers.get(id);
    if (!existing) throw new Error('Odběratel nebyl nalezen.');
    const now = new Date().toISOString();
    const updated: Payer = {
      ...existing,
      archivedAt: archived ? now : null,
      updatedAt: now,
    };
    await db.payers.put(updated);
    return updated;
  });
}

/* ------------------------------------------------------------------ */
/* Students (studenti)                                                 */
/* ------------------------------------------------------------------ */

/**
 * Saves a student. When the payer link is `new`, the payer is created and linked
 * in the same transaction, so a student never ends up referencing a missing payer.
 */
export async function saveStudent(
  values: StudentFormValues,
  id?: string | null,
): Promise<Student> {
  const issues = validateStudent(values);
  if (values.payer.kind === 'existing' && !values.payer.payerId) {
    issues.push({ path: 'payer.payerId', message: 'Vyberte odběratele, nebo zvolte jinou možnost.' });
  }
  if (values.payer.kind === 'new') {
    for (const issue of validatePayer(values.payer.payer)) {
      issues.push({ path: `payer.${issue.path}`, message: issue.message });
    }
  }
  if (issues.length > 0) throw new ValidationError(issues);

  const normalizedPayer =
    values.payer.kind === 'new' ? normalizePayerValues(values.payer.payer) : null;

  return db.transaction('rw', db.payers, db.students, async () => {
    const existing = id ? await db.students.get(id) : undefined;
    if (id && !existing) throw new Error('Student nebyl nalezen. Možná byl mezitím odebrán.');
    const now = new Date().toISOString();

    let payerId: string | null;
    if (values.payer.kind === 'none') {
      payerId = null;
    } else if (values.payer.kind === 'existing') {
      const payer = await db.payers.get(values.payer.payerId);
      if (!payer) {
        throw new ValidationError([
          { path: 'payer.payerId', message: 'Vybraný odběratel už neexistuje. Vyberte jiného.' },
        ]);
      }
      payerId = payer.id;
    } else {
      const payer: Payer = {
        ...normalizedPayer!,
        id: newId(),
        createdAt: now,
        updatedAt: now,
        archivedAt: null,
      };
      await db.payers.put(payer);
      payerId = payer.id;
    }

    const status = values.status ?? existing?.status ?? 'regular';
    const endedAt =
      status === 'ended' ? (existing?.status === 'ended' ? existing.endedAt ?? now : now) : null;
    const student: Student = {
      id: existing?.id ?? newId(),
      name: values.name.trim(),
      note: values.note.trim(),
      email: (values.email ?? '').trim(),
      birthday: (values.birthday ?? '').trim(),
      status,
      endedAt,
      payerId,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await db.students.put(student);
    return student;
  });
}

export async function setStudentStatus(id: string, status: StudentStatus): Promise<Student> {
  return db.transaction('rw', db.students, async () => {
    const existing = await db.students.get(id);
    if (!existing) throw new Error('Student nebyl nalezen.');
    const now = new Date().toISOString();
    const endedAt = status === 'ended' ? (existing.status === 'ended' ? existing.endedAt ?? now : now) : null;
    const updated: Student = {
      ...existing,
      status,
      endedAt,
      updatedAt: now,
    };
    await db.students.put(updated);
    return updated;
  });
}

/**
 * Creates a new payer from the given billing details and links it as the
 * student's default payer in one transaction (used by „Vytvořit odběratele ze studenta“).
 */
export async function createPayerFromStudent(
  studentId: string,
  values: PayerFormValues,
): Promise<Payer> {
  const issues = validatePayer(values);
  if (issues.length > 0) throw new ValidationError(issues);
  const normalized = normalizePayerValues(values);

  return db.transaction('rw', db.payers, db.students, async () => {
    const student = await db.students.get(studentId);
    if (!student) throw new Error('Student nebyl nalezen.');
    const now = new Date().toISOString();
    const payer: Payer = {
      ...normalized,
      id: newId(),
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    };
    await db.payers.put(payer);
    await db.students.put({
      ...student,
      payerId: payer.id,
      updatedAt: now,
    });
    return payer;
  });
}

/* ------------------------------------------------------------------ */
/* Lessons (výuka)                                                     */
/* ------------------------------------------------------------------ */

export interface AddLessonOptions {
  /** Optional short note; only the detailed student form supplies it. */
  note?: string;
  /** Injectable clock used by tests. */
  now?: Date;
}

/** Records one taught lesson; taughtAt is set to "now" and the balance drops. */
export async function addLesson(
  studentId: string,
  hours: string,
  options: AddLessonOptions = {},
): Promise<Lesson> {
  const issues: { path: string; message: string }[] = [];
  const hoursError = validateLessonHours(hours);
  if (hoursError) issues.push({ path: 'hours', message: hoursError });
  const noteError = validateLessonNote(options.note);
  if (noteError) issues.push({ path: 'note', message: noteError });
  if (issues.length > 0) throw new ValidationError(issues);

  const normalizedHours = normalizeLessonHours(hours);
  const normalizedNote = normalizeLessonNote(options.note);
  const now = options.now ?? new Date();

  return db.transaction('rw', db.students, db.lessons, async () => {
    const student = await db.students.get(studentId);
    if (!student) throw new Error('Student nebyl nalezen.');
    if (student.status === 'ended') {
      throw new Error('Ukončenému studentovi nelze přidat lekci. Nejprve ho obnovte mezi aktivní.');
    }
    const lesson: Lesson = {
      id: newId(),
      studentId,
      taughtAt: now.toISOString(),
      hours: normalizedHours,
      note: normalizedNote,
    };
    await db.lessons.put(lesson);
    return lesson;
  });
}

/** Removes a lesson entry (correction of a mistake); hours return to the balance. */
export async function removeLesson(lessonId: string): Promise<void> {
  await db.transaction('rw', db.lessons, async () => {
    const existing = await db.lessons.get(lessonId);
    if (!existing) throw new Error('Lekce nebyla nalezena. Možná byla mezitím odebrána.');
    await db.lessons.delete(lessonId);
  });
}

/* ------------------------------------------------------------------ */
/* Monthly finance calculator                                          */
/* ------------------------------------------------------------------ */

export interface FinanceMonthValues {
  mandatoryPaymentsHaler: number;
  personalExpensesHaler: number;
}

/** Saves (or replaces) the calculator inputs for one calendar month. */
export async function saveFinanceMonth(
  year: number,
  month: number,
  values: FinanceMonthValues,
): Promise<FinanceMonth> {
  const issues: { path: string; message: string }[] = [];
  if (!isValidFinanceYear(year) || !isValidFinanceMonth(month)) {
    issues.push({ path: 'month', message: 'Zvolte platný rok a měsíc.' });
  }
  const validateAmount = (value: number, path: string) => {
    if (!Number.isSafeInteger(value) || value < 0) {
      issues.push({ path, message: 'Částka musí být nezáporná a v haléřích.' });
    } else if (value > LIMITS.maxFinanceAmountHaler) {
      issues.push({ path, message: 'Zadaná částka je příliš vysoká.' });
    }
  };
  validateAmount(values.mandatoryPaymentsHaler, 'mandatoryPayments');
  validateAmount(values.personalExpensesHaler, 'personalExpenses');
  if (issues.length > 0) throw new ValidationError(issues);

  const id = financeMonthId(year, month);
  return db.transaction('rw', db.financeMonths, async () => {
    const row: FinanceMonth = {
      id,
      year,
      month,
      mandatoryPaymentsHaler: values.mandatoryPaymentsHaler,
      personalExpensesHaler: values.personalExpensesHaler,
      updatedAt: new Date().toISOString(),
    };
    await db.financeMonths.put(row);
    return row;
  });
}

/* ------------------------------------------------------------------ */
/* Invoices                                                            */
/* ------------------------------------------------------------------ */

export async function saveDraftInvoice(
  id: string | null,
  values: InvoiceFormValues,
): Promise<Invoice> {
  const now = new Date().toISOString();
  return db.transaction('rw', db.invoices, async () => {
    const existing = id ? await db.invoices.get(id) : undefined;
    if (id && !existing) throw new Error('Koncept nebyl nalezen. Možná byl mezitím smazán.');
    if (existing && existing.status !== 'draft') {
      throw new Error('Vystavenou fakturu už nelze upravovat.');
    }
    const draft: Invoice = {
      id: existing?.id ?? newId(),
      status: 'draft',
      number: null,
      payerId: values.payerId || null,
      studentId: values.studentId || null,
      studentName: null,
      supplier: null,
      buyer: null,
      issueDate: values.issueDate,
      dueDate: values.dueDate,
      dueDateIsManual: Boolean(values.dueDateIsManual),
      paymentMethod: values.paymentMethod,
      variableSymbol: values.variableSymbol.trim(),
      lines: values.lines.map(normalizeLine),
      note: values.note,
      totalHaler: null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      issuedAt: null,
      sentAt: null,
      reminderSentAt: null,
      paidAt: null,
      voidedAt: null,
      voidReason: '',
    };
    await db.invoices.put(draft);
    return draft;
  });
}

export async function deleteDraftInvoice(id: string): Promise<void> {
  await db.transaction('rw', db.invoices, async () => {
    const existing = await db.invoices.get(id);
    if (!existing) return;
    if (existing.status !== 'draft') {
      throw new Error('Vystavenou ani stornovanou fakturu nelze smazat.');
    }
    await db.invoices.delete(id);
  });
}

function isConstraintError(error: unknown): boolean {
  return error instanceof Error && error.name === 'ConstraintError';
}

/**
 * Validates the form values and issues the invoice inside a transaction:
 * assigns a unique number, snapshots supplier, payer and student name and
 * advances the numbering sequence. Retries when a concurrent write consumed
 * the number.
 */
export async function issueInvoice(
  id: string | null,
  values: InvoiceFormValues,
): Promise<Invoice> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await db.transaction(
        'rw',
        db.settings,
        db.payers,
        db.students,
        db.invoices,
        async () => {
          const settings = (await db.settings.get('supplier')) ?? null;
          const payers = await db.payers.toArray();
          const students = await db.students.toArray();
          const issues = validateInvoiceForIssue(values, { settings, payers, students });
          if (issues.length > 0 || !settings) {
            throw new ValidationError(
              issues.length > 0 ? issues : [{ path: '', message: 'Nejprve vyplňte údaje dodavatele v Nastavení.' }],
            );
          }

          const existing = id ? await db.invoices.get(id) : undefined;
          if (id && !existing) throw new Error('Koncept nebyl nalezen. Možná byl mezitím smazán.');
          if (existing && existing.status !== 'draft') {
            throw new Error('Tato faktura už byla vystavena nebo stornována.');
          }

          const payer = payers.find((item) => item.id === values.payerId);
          if (!payer) {
            throw new ValidationError([{ path: 'payerId', message: 'Vybraný odběratel už neexistuje. Vyberte jiného.' }]);
          }
          const student = students.find((item) => item.id === values.studentId);
          if (!student) {
            throw new ValidationError([{ path: 'studentId', message: 'Vybraný student už neexistuje. Vyberte jiného.' }]);
          }

          const allInvoices = await db.invoices.toArray();
          const existingNumbers = new Set(
            allInvoices.map((invoice) => invoice.number).filter((n): n is string => Boolean(n)),
          );
          const allocated = allocateInvoiceNumber({
            ...settings,
            issueDate: values.issueDate,
            existingNumbers,
          });
          if (!allocated) {
            throw new Error('Nepodařilo se přidělit číslo faktury. Zkontrolujte nastavení číslování.');
          }

          const lines = values.lines.map(normalizeLine);
          const totalHaler = calculateTotalHaler(lines);
          const variableSymbol = resolveVariableSymbol(
            values.variableSymbol,
            allocated.number,
            values.paymentMethod,
          );
          const now = new Date().toISOString();

          const invoice: Invoice = {
            id: existing?.id ?? newId(),
            status: 'issued',
            number: allocated.number,
            payerId: payer.id,
            studentId: student.id,
            studentName: student.name.trim(),
            supplier: supplierSnapshot(settings),
            buyer: payerSnapshot(payer),
            issueDate: values.issueDate,
            dueDate: values.dueDate,
            dueDateIsManual: Boolean(values.dueDateIsManual),
            paymentMethod: values.paymentMethod,
            variableSymbol,
            lines,
            note: values.note.trim(),
            totalHaler,
            createdAt: existing?.createdAt ?? now,
            updatedAt: now,
            issuedAt: now,
            sentAt: null,
            reminderSentAt: null,
            paidAt: null,
            voidedAt: null,
            voidReason: '',
          };

          await db.invoices.put(invoice);
          await db.settings.put({
            ...settings,
            nextNumber: allocated.sequence + 1,
            nextNumberYear: allocated.sequenceYear,
            updatedAt: now,
          });
          return invoice;
        },
      );
    } catch (error) {
      lastError = error;
      if (!isConstraintError(error)) throw error;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Nepodařilo se vystavit fakturu. Zkuste to prosím znovu.');
}

export async function voidInvoice(id: string, reason: string): Promise<Invoice> {
  const trimmedReason = reason.trim();
  if (trimmedReason.length > 500) {
    throw new ValidationError([{ path: 'voidReason', message: 'Důvod stornování může mít nejvýše 500 znaků.' }]);
  }
  const now = new Date().toISOString();
  return db.transaction('rw', db.invoices, async () => {
    const existing = await db.invoices.get(id);
    if (!existing) throw new Error('Faktura nebyla nalezena.');
    if (existing.status === 'voided') throw new Error('Faktura je už stornovaná.');
    if (existing.status !== 'issued' && existing.status !== 'paid') {
      throw new Error('Stornovat lze pouze vystavenou nebo zaplacenou fakturu.');
    }
    const updated: Invoice = {
      ...existing,
      status: 'voided',
      voidedAt: now,
      voidReason: trimmedReason,
      updatedAt: now,
    };
    await db.invoices.put(updated);
    return updated;
  });
}

/** Marks an issued invoice as paid or returns a paid invoice back to issued. */
export async function setInvoicePaid(id: string, paid: boolean, now = new Date()): Promise<Invoice> {
  return db.transaction('rw', db.invoices, async () => {
    const existing = await db.invoices.get(id);
    if (!existing) throw new Error('Faktura nebyla nalezena.');
    const timestamp = now.toISOString();
    if (paid) {
      if (existing.status === 'paid') return existing;
      if (existing.status !== 'issued') throw new Error('Jako zaplacenou lze označit pouze vystavenou fakturu.');
      const updated: Invoice = {
        ...existing,
        status: 'paid',
        paidAt: timestamp,
        updatedAt: timestamp,
      };
      await db.invoices.put(updated);
      return updated;
    }
    if (existing.status === 'issued') return existing;
    if (existing.status !== 'paid') throw new Error('Zrušit označení zaplacení lze pouze u zaplacené faktury.');
    const updated: Invoice = {
      ...existing,
      status: 'issued',
      paidAt: null,
      updatedAt: timestamp,
    };
    await db.invoices.put(updated);
    return updated;
  });
}

/** Marks the selected issued invoices as paid in a single transaction; others are skipped. */
export async function markInvoicesAsPaid(ids: readonly string[], now = new Date()): Promise<Invoice[]> {
  if (ids.length === 0) return [];
  return db.transaction('rw', db.invoices, async () => {
    const timestamp = now.toISOString();
    const updated: Invoice[] = [];
    for (const id of new Set(ids)) {
      const existing = await db.invoices.get(id);
      if (!existing || existing.status !== 'issued') continue;
      const invoice: Invoice = {
        ...existing,
        status: 'paid',
        paidAt: timestamp,
        updatedAt: timestamp,
      };
      await db.invoices.put(invoice);
      updated.push(invoice);
    }
    return updated;
  });
}

/** Creates a fresh draft from any existing invoice, resetting number and dates. */
export async function duplicateInvoiceAsDraft(sourceId: string): Promise<Invoice> {
  return db.transaction('rw', db.invoices, db.settings, async () => {
    const source = await db.invoices.get(sourceId);
    if (!source) throw new Error('Faktura nebyla nalezena.');
    const settings = await db.settings.get('supplier');
    const today = todayIso();
    const dueDays = settings?.defaultDueDays ?? DEFAULT_DUE_DAYS;
    const unit = settings?.defaultUnit.trim() || DEFAULT_UNIT;
    const now = new Date().toISOString();
    const lines =
      source.lines.length > 0
        ? source.lines.map((line) => ({ ...line, id: newId() }))
        : [createEmptyLine(unit)];
    const draft: Invoice = {
      id: newId(),
      status: 'draft',
      number: null,
      payerId: source.payerId,
      studentId: source.studentId,
      studentName: null,
      supplier: null,
      buyer: null,
      issueDate: today,
      dueDate: addDaysIso(today, dueDays),
      dueDateIsManual: false,
      paymentMethod: source.paymentMethod,
      variableSymbol: '',
      lines,
      note: source.note,
      totalHaler: null,
      createdAt: now,
      updatedAt: now,
      issuedAt: null,
      sentAt: null,
      reminderSentAt: null,
      paidAt: null,
      voidedAt: null,
      voidReason: '',
    };
    await db.invoices.put(draft);
    return draft;
  });
}

/**
 * Records a successfully sent invoice e-mail. sentAt keeps the first send;
 * reminderSentAt always tracks the latest reminder. Drafts cannot be sent.
 */
export async function recordInvoiceEmailSent(
  id: string,
  kind: InvoiceEmailKind,
  now = new Date(),
): Promise<Invoice> {
  return db.transaction('rw', db.invoices, async () => {
    const existing = await db.invoices.get(id);
    if (!existing) throw new Error('Faktura nebyla nalezena.');
    if (existing.status === 'draft') throw new Error('Koncept nelze odeslat e-mailem.');
    const timestamp = now.toISOString();
    const updated: Invoice = {
      ...existing,
      sentAt: existing.sentAt ?? timestamp,
      reminderSentAt: kind === 'reminder' ? timestamp : existing.reminderSentAt,
      updatedAt: timestamp,
    };
    await db.invoices.put(updated);
    return updated;
  });
}

/* ------------------------------------------------------------------ */
/* Backup                                                              */
/* ------------------------------------------------------------------ */

export async function createAndStoreBackup(): Promise<BackupFile> {
  return db.transaction(
    'rw',
    [db.settings, db.payers, db.students, db.lessons, db.invoices, db.financeMonths, db.meta],
    async () => {
      const exportedAt = new Date().toISOString();
      const settings = (await db.settings.get('supplier')) ?? null;
      const payers = await db.payers.toArray();
      const students = await db.students.toArray();
      const lessons = await db.lessons.toArray();
      const invoices = await db.invoices.toArray();
      const financeMonths = await db.financeMonths.toArray();
      const backup: BackupFile = {
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        exportedAt,
        appVersion: APP_VERSION,
        data: {
          settings,
          payers,
          students,
          lessons,
          invoices,
          financeMonths,
          meta: { lastBackupAt: exportedAt },
        },
      };
      const check = parseBackupFile(backup);
      if (!check.ok) {
        throw new Error(`Data se nepodařilo ověřit před vytvořením zálohy: ${check.errors.join(' ')}`);
      }
      await db.meta.put({ key: 'lastBackupAt', value: exportedAt });
      return backup;
    },
  );
}

/** Validates and replaces all local data with the backup contents. */
export async function restoreBackup(input: unknown): Promise<BackupFile> {
  const parsed = parseBackupFile(input);
  if (!parsed.ok) throw new Error(parsed.errors.join(' '));
  const backup = parsed.backup;

  await db.transaction(
    'rw',
    [db.settings, db.payers, db.students, db.lessons, db.invoices, db.financeMonths, db.meta],
    async () => {
      await db.settings.clear();
      await db.payers.clear();
      await db.students.clear();
      await db.lessons.clear();
      await db.invoices.clear();
      await db.financeMonths.clear();
      await db.meta.clear();
      if (backup.data.settings) await db.settings.put(backup.data.settings);
      if (backup.data.payers.length > 0) await db.payers.bulkPut(backup.data.payers);
      if (backup.data.students.length > 0) await db.students.bulkPut(backup.data.students);
      if (backup.data.lessons.length > 0) await db.lessons.bulkPut(backup.data.lessons);
      if (backup.data.invoices.length > 0) await db.invoices.bulkPut(backup.data.invoices);
      if (backup.data.financeMonths.length > 0) {
        await db.financeMonths.bulkPut(backup.data.financeMonths);
      }
      await db.meta.put({ key: 'lastBackupAt', value: backup.data.meta.lastBackupAt });
    },
  );

  return backup;
}

/* Small exported helpers used by forms and tests. */
export function settingsInitialNextNumber(settings: SupplierSettings, now = new Date()): number {
  if (settings.resetNumberingYearly && settings.nextNumberYear !== currentYear(now)) return 1;
  return settings.nextNumber;
}

export function settingsNextNumberYear(now = new Date()): number {
  return currentYear(now);
}
