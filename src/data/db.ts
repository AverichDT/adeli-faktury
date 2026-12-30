import Dexie, { type Table } from 'dexie';
import type { Invoice, Lesson, Payer, Student, SupplierSettings } from '../domain/types';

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
  meta!: Table<MetaRow, string>;

  constructor(name = 'adeli-faktury') {
    super(name);
    // Iteration 2 introduces a brand new data model (payers / students / lessons).
    // The app has not been used with production data yet, so the schema is created
    // fresh under a new version without a migration path.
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
  }
}

export const db = new FakturyDatabase();
