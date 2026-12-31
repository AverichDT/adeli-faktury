import Dexie, { type Table } from 'dexie';
import type {
  FinanceMonth,
  Invoice,
  Lesson,
  Payer,
  Student,
  SupplierSettings,
} from '../domain/types';

export interface MetaRow {
  key: string;
  value: string | null;
}

export class FakturyDatabase extends Dexie {
  settings!: Table<SupplierSettings, string>;
  payers!: Table<Payer, string>;
  students!: Table<Student, string>;
  invoices!: Table<Invoice, string>;
  lessons!: Table<Lesson, string>;
  financeMonths!: Table<FinanceMonth, string>;
  meta!: Table<MetaRow, string>;

  constructor(name = 'adeli-faktury') {
    super(name);
    this.version(2).stores({
      settings: 'id',
      payers: 'id, name, archivedAt, updatedAt',
      students: 'id, name, payerId, archivedAt, updatedAt',
      // `&number` gives a database-level guard against duplicate invoice numbers.
      // Drafts have number === null, which is not a valid IndexedDB key and is
      // therefore not included in the unique index.
      invoices: 'id, status, &number, payerId, studentId, issueDate, createdAt, updatedAt',
      lessons: 'id, studentId, taughtAt',
      meta: 'key',
    });

    // Version 3 (app 2.1.0): student profile/status fields, payer invoice-line
    // defaults, paid invoices and removal of the unused supply date.
    this.version(3)
      .stores({
        settings: 'id',
        payers: 'id, name, archivedAt, updatedAt',
        students: 'id, name, payerId, status, updatedAt',
        invoices: 'id, status, &number, payerId, studentId, issueDate, createdAt, updatedAt',
        lessons: 'id, studentId, taughtAt',
        meta: 'key',
      })
      .upgrade(async (tx) => {
        await tx
          .table('payers')
          .toCollection()
          .modify((payer: Record<string, unknown>) => {
            if (typeof payer.defaultLineDescription !== 'string') payer.defaultLineDescription = '';
            if (typeof payer.defaultLineUnitPrice !== 'string') payer.defaultLineUnitPrice = '';
          });

        await tx
          .table('students')
          .toCollection()
          .modify((student: Record<string, unknown>) => {
            if (typeof student.email !== 'string') student.email = '';
            if (typeof student.birthday !== 'string') student.birthday = '';
            const legacyArchivedAt = typeof student.archivedAt === 'string' ? student.archivedAt : null;
            if (typeof student.status !== 'string') {
              student.status = legacyArchivedAt ? 'ended' : 'regular';
            }
            if (typeof student.endedAt !== 'string' && student.endedAt !== null) {
              student.endedAt = legacyArchivedAt;
            }
            delete student.archivedAt;
          });

        await tx
          .table('invoices')
          .toCollection()
          .modify((invoice: Record<string, unknown>) => {
            if (invoice.paidAt === undefined) invoice.paidAt = null;
            delete invoice.supplyDate;
          });
      });

    // Version 4 (app 2.2.0): optional lesson notes and saved monthly finance
    // calculator inputs.
    this.version(4)
      .stores({
        settings: 'id',
        payers: 'id, name, archivedAt, updatedAt',
        students: 'id, name, payerId, status, updatedAt',
        invoices: 'id, status, &number, payerId, studentId, issueDate, createdAt, updatedAt',
        lessons: 'id, studentId, taughtAt',
        financeMonths: 'id, year',
        meta: 'key',
      })
      .upgrade(async (tx) => {
        await tx
          .table('lessons')
          .toCollection()
          .modify((lesson: Record<string, unknown>) => {
            if (typeof lesson.note !== 'string') lesson.note = '';
          });
      });

    // Version 5 (app 2.3.0): invoice e-mail delivery metadata.
    this.version(5)
      .stores({
        settings: 'id',
        payers: 'id, name, archivedAt, updatedAt',
        students: 'id, name, payerId, status, updatedAt',
        invoices: 'id, status, &number, payerId, studentId, issueDate, createdAt, updatedAt',
        lessons: 'id, studentId, taughtAt',
        financeMonths: 'id, year',
        meta: 'key',
      })
      .upgrade(async (tx) => {
        await tx
          .table('invoices')
          .toCollection()
          .modify((invoice: Record<string, unknown>) => {
            if (typeof invoice.sentAt !== 'string' && invoice.sentAt !== null) invoice.sentAt = null;
            if (typeof invoice.reminderSentAt !== 'string' && invoice.reminderSentAt !== null) {
              invoice.reminderSentAt = null;
            }
          });
      });
  }
}

export const db = new FakturyDatabase();
