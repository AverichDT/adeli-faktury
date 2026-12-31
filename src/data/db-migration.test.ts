import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { FakturyDatabase } from './db';

describe('IndexedDB migration from version 2 to 5', () => {
  it('backfills new fields, maps archived students to ended, removes supplyDate, adds lesson notes and send metadata', async () => {
    const name = `adeli-migration-${Date.now()}`;
    const legacy = new Dexie(name);
    legacy.version(2).stores({
      settings: 'id',
      payers: 'id, name, archivedAt, updatedAt',
      students: 'id, name, payerId, archivedAt, updatedAt',
      invoices: 'id, status, &number, payerId, studentId, issueDate, createdAt, updatedAt',
      lessons: 'id, studentId, taughtAt',
      meta: 'key',
    });
    await legacy.open();

    const party = {
      street: 'Květinová 5',
      city: 'Praha',
      postalCode: '110 00',
      ico: '',
      dic: '',
      email: 'jana@example.cz',
      phone: '',
    };
    await legacy.table('payers').put({
      id: 'payer-1',
      name: 'Jana Nováková',
      ...party,
      note: '',
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-01T10:00:00.000Z',
      archivedAt: null,
    });
    await legacy.table('students').bulkPut([
      {
        id: 'student-active',
        name: 'Anna Nováková',
        note: '',
        payerId: 'payer-1',
        createdAt: '2026-01-01T10:00:00.000Z',
        updatedAt: '2026-01-01T10:00:00.000Z',
        archivedAt: null,
      },
      {
        id: 'student-archived',
        name: 'Petr Novák',
        note: '',
        payerId: 'payer-1',
        createdAt: '2026-01-01T10:00:00.000Z',
        updatedAt: '2026-01-01T10:00:00.000Z',
        archivedAt: '2026-06-01T10:00:00.000Z',
      },
    ]);
    await legacy.table('invoices').put({
      id: 'invoice-1',
      status: 'issued',
      number: '2026001',
      payerId: 'payer-1',
      studentId: 'student-active',
      studentName: 'Anna Nováková',
      supplier: null,
      buyer: null,
      issueDate: '2026-12-30',
      dueDate: '2027-01-06',
      supplyDate: '2026-12-30',
      dueDateIsManual: false,
      paymentMethod: 'bank_transfer',
      variableSymbol: '2026001',
      lines: [],
      note: '',
      totalHaler: 0,
      createdAt: '2026-12-30T10:00:00.000Z',
      updatedAt: '2026-12-30T10:00:00.000Z',
      issuedAt: '2026-12-30T10:00:00.000Z',
      voidedAt: null,
      voidReason: '',
    });
    await legacy.table('lessons').put({
      id: 'lesson-1',
      studentId: 'student-active',
      taughtAt: '2026-12-10T15:00:00.000Z',
      hours: '1.5',
    });
    legacy.close();

    const migrated = new FakturyDatabase(name);
    await migrated.open();
    const payer = await migrated.payers.get('payer-1');
    expect(payer).toMatchObject({ defaultLineDescription: '', defaultLineUnitPrice: '' });

    const active = (await migrated.students.get('student-active')) as unknown as Record<string, unknown>;
    expect(active).toMatchObject({
      email: '',
      birthday: '',
      status: 'regular',
      endedAt: null,
    });
    expect(active).not.toHaveProperty('archivedAt');

    const archived = (await migrated.students.get('student-archived')) as unknown as Record<string, unknown>;
    expect(archived).toMatchObject({
      email: '',
      birthday: '',
      status: 'ended',
      endedAt: '2026-06-01T10:00:00.000Z',
    });
    expect(archived).not.toHaveProperty('archivedAt');

    const invoice = (await migrated.invoices.get('invoice-1')) as unknown as Record<string, unknown>;
    expect(invoice.paidAt).toBeNull();
    expect(invoice.sentAt).toBeNull();
    expect(invoice.reminderSentAt).toBeNull();
    expect(invoice).not.toHaveProperty('supplyDate');
    expect(invoice.status).toBe('issued');

    const lesson = await migrated.lessons.get('lesson-1');
    expect(lesson).toMatchObject({ hours: '1.5', note: '' });
    expect(await migrated.financeMonths.count()).toBe(0);

    migrated.close();
    await Dexie.delete(name);
  });
});
