import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createDefaultSupplierSettings } from '../domain/constants';
import { ValidationError } from '../domain/errors';
import { addDaysIso } from '../domain/dates';
import { allocateInvoiceNumber } from '../domain/numbering';
import type { InvoiceFormValues, Payer, Student, SupplierSettings } from '../domain/types';
import { db } from './db';
import {
  addLesson,
  createAndStoreBackup,
  createPayerFromStudent,
  deleteDraftInvoice,
  duplicateInvoiceAsDraft,
  issueInvoice,
  markInvoicesAsPaid,
  recordInvoiceEmailSent,
  removeLesson,
  restoreBackup,
  saveDraftInvoice,
  saveFinanceMonth,
  savePayer,
  saveSettings,
  saveStudent,
  setInvoicePaid,
  setPayerArchived,
  setStudentStatus,
  settingsInitialNextNumber,
  voidInvoice,
  type PayerFormValues,
} from './repositories';

function validSettings(overrides: Partial<SupplierSettings> = {}): SupplierSettings {
  return {
    ...createDefaultSupplierSettings(new Date(2026, 0, 1)),
    name: 'Mgr. Adéla Nováková',
    street: 'Lipová 12',
    city: 'Brno',
    postalCode: '60200',
    ico: '12345678',
    email: 'adela@example.cz',
    bankAccount: '19-2000145399/0800',
    ...overrides,
  };
}

function payerValues(overrides: Partial<PayerFormValues> = {}): PayerFormValues {
  return {
    name: 'Jana Nováková',
    street: 'Květinová 5',
    city: 'Praha',
    postalCode: '11000',
    ico: '',
    dic: '',
    email: 'jana@example.cz',
    phone: '777 123 456',
    note: 'Matka studentky Anny.',
    ...overrides,
  };
}

function validForm(overrides: Partial<InvoiceFormValues> = {}): InvoiceFormValues {
  return {
    studentId: '',
    payerId: '',
    issueDate: '2026-12-30',
    dueDate: '2027-01-06',
    dueDateIsManual: false,
    paymentMethod: 'bank_transfer',
    variableSymbol: '',
    lines: [
      {
        id: 'line-1',
        description: 'Výuka anglického jazyka – prosinec 2026',
        quantity: '8',
        unit: 'hodina',
        unitPrice: '350',
      },
    ],
    note: 'Děkuji za úhradu.',
    ...overrides,
  };
}

async function clearDatabase(): Promise<void> {
  await db.transaction(
    'rw',
    [db.settings, db.payers, db.students, db.invoices, db.lessons, db.financeMonths, db.meta],
    async () => {
      await db.settings.clear();
      await db.payers.clear();
      await db.students.clear();
      await db.lessons.clear();
      await db.invoices.clear();
      await db.financeMonths.clear();
      await db.meta.clear();
    },
  );
}

interface Seed {
  settings: SupplierSettings;
  payer: Payer;
  student: Student;
}

async function seed(): Promise<Seed> {
  const settings = await saveSettings(validSettings());
  const payer = await savePayer(payerValues());
  const student = await saveStudent({
    name: 'Anna Nováková',
    note: 'Pondělky a čtvrtky.',
    payer: { kind: 'existing', payerId: payer.id },
  });
  return { settings, payer, student };
}

beforeEach(clearDatabase);
afterAll(() => db.close());

describe('settings repository', () => {
  it('validates, normalizes and stores settings', async () => {
    const saved = await saveSettings(validSettings());
    expect(saved.bankAccount).toBe('19-2000145399/0800');
    expect(saved.iban).toBe('CZ6508000000192000145399');
    expect(saved.postalCode).toBe('602 00');
    expect(saved.updatedAt).not.toBe('');
    const stored = await db.settings.get('supplier');
    expect(stored?.name).toBe('Mgr. Adéla Nováková');
  });

  it('rejects invalid settings with Czech validation issues', async () => {
    await expect(saveSettings(validSettings({ name: '', email: 'bad' }))).rejects.toBeInstanceOf(ValidationError);
    await expect(saveSettings(validSettings({ bankAccount: '12345678901/0800' }))).rejects.toMatchObject({
      issues: [expect.objectContaining({ path: 'bankAccount' })],
    });
    expect(await db.settings.get('supplier')).toBeUndefined();
  });

  it('computes the effective next number for a new year', () => {
    const settings = validSettings({ nextNumber: 15, nextNumberYear: 2026 });
    expect(settingsInitialNextNumber(settings, new Date(2026, 5, 1))).toBe(15);
    expect(settingsInitialNextNumber(settings, new Date(2027, 0, 2))).toBe(1);
    expect(
      settingsInitialNextNumber({ ...settings, resetNumberingYearly: false }, new Date(2027, 0, 2)),
    ).toBe(15);
  });
});

describe('payers repository', () => {
  it('creates, normalizes and updates a payer', async () => {
    const created = await savePayer(payerValues({ postalCode: '11000', dic: 'cz12345678' }));
    expect(created.id).toBeTruthy();
    expect(created.postalCode).toBe('110 00');
    expect(created.dic).toBe('CZ12345678');
    expect(created.archivedAt).toBeNull();
    expect(created.note).toBe('Matka studentky Anny.');

    const updated = await savePayer(payerValues({ name: 'Jana Nováková-Svobodová' }), created.id);
    expect(updated.id).toBe(created.id);
    expect(updated.createdAt).toBe(created.createdAt);
    expect(updated.name).toBe('Jana Nováková-Svobodová');
    expect(await db.payers.count()).toBe(1);
  });

  it('archives and restores without deleting data', async () => {
    const created = await savePayer(payerValues());
    const archived = await setPayerArchived(created.id, true);
    expect(archived.archivedAt).not.toBeNull();
    const restored = await setPayerArchived(created.id, false);
    expect(restored.archivedAt).toBeNull();
    expect(restored.createdAt).toBe(created.createdAt);
  });

  it('saves and normalizes default invoice-line values', async () => {
    const created = await savePayer(
      payerValues({
        defaultLineDescription: '  Výuka angličtiny  ',
        defaultLineUnitPrice: ' 350,50 ',
      }),
    );
    expect(created.defaultLineDescription).toBe('Výuka angličtiny');
    expect(created.defaultLineUnitPrice).toBe('350,50');
    const stored = await db.payers.get(created.id);
    expect(stored?.defaultLineDescription).toBe('Výuka angličtiny');
    expect(stored?.defaultLineUnitPrice).toBe('350,50');

    const updated = await savePayer(payerValues({ defaultLineDescription: '', defaultLineUnitPrice: '' }), created.id);
    expect(updated.defaultLineDescription).toBe('');
    expect(updated.defaultLineUnitPrice).toBe('');

    await expect(
      savePayer(payerValues({ defaultLineUnitPrice: 'abc' })),
    ).rejects.toMatchObject({ issues: [expect.objectContaining({ path: 'defaultLineUnitPrice' })] });
    await expect(
      savePayer(payerValues({ defaultLineDescription: 'x'.repeat(201) })),
    ).rejects.toMatchObject({ issues: [expect.objectContaining({ path: 'defaultLineDescription' })] });
  });

  it('rejects invalid input and missing ids', async () => {
    await expect(savePayer(payerValues({ email: 'bad' }))).rejects.toBeInstanceOf(ValidationError);
    await expect(savePayer(payerValues(), 'missing')).rejects.toThrow('nebyl nalezen');
    await expect(setPayerArchived('missing', true)).rejects.toThrow('Odběratel nebyl nalezen.');
  });
});

describe('students repository', () => {
  it('creates a student without a payer and trims values', async () => {
    const student = await saveStudent({
      name: '  Petr Svoboda ',
      note: '  Začátečník. ',
      payer: { kind: 'none' },
    });
    expect(student.name).toBe('Petr Svoboda');
    expect(student.note).toBe('Začátečník.');
    expect(student.payerId).toBeNull();
    expect(student.status).toBe('regular');
    expect(student.endedAt).toBeNull();
    expect(student.email).toBe('');
    expect(student.birthday).toBe('');
    expect(await db.students.count()).toBe(1);
    expect(await db.payers.count()).toBe(0);
  });

  it('links an existing payer and updates the student', async () => {
    const payer = await savePayer(payerValues());
    const student = await saveStudent({
      name: 'Anna Nováková',
      note: '',
      payer: { kind: 'existing', payerId: payer.id },
    });
    expect(student.payerId).toBe(payer.id);

    const updated = await saveStudent(
      { name: 'Anna Nováková', note: 'Nový kurz', payer: { kind: 'none' } },
      student.id,
    );
    expect(updated.id).toBe(student.id);
    expect(updated.createdAt).toBe(student.createdAt);
    expect(updated.payerId).toBeNull();
    expect(updated.note).toBe('Nový kurz');
    expect(await db.students.count()).toBe(1);
  });

  it('creates and links a new payer atomically when saving a self-paying student', async () => {
    const student = await saveStudent({
      name: 'Anna Nováková',
      note: '',
      payer: { kind: 'new', payer: payerValues({ name: 'Anna Nováková', note: '' }) },
    });
    expect(student.payerId).not.toBeNull();
    const payer = await db.payers.get(student.payerId!);
    expect(payer?.name).toBe('Anna Nováková');
    expect(payer?.postalCode).toBe('110 00');
    expect(await db.payers.count()).toBe(1);
  });

  it('rolls back the new payer when the student is invalid', async () => {
    await expect(
      saveStudent({
        name: '   ',
        note: '',
        payer: { kind: 'new', payer: payerValues() },
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await db.payers.count()).toBe(0);
    expect(await db.students.count()).toBe(0);
  });

  it('reports prefixed payer validation issues and rejects missing linked payer', async () => {
    await expect(
      saveStudent({
        name: 'Anna',
        note: '',
        payer: { kind: 'new', payer: payerValues({ name: '', email: 'bad' }) },
      }),
    ).rejects.toMatchObject({
      issues: expect.arrayContaining([
        expect.objectContaining({ path: 'payer.name' }),
        expect.objectContaining({ path: 'payer.email' }),
      ]),
    });
    expect(await db.payers.count()).toBe(0);

    await expect(
      saveStudent({ name: 'Anna', note: '', payer: { kind: 'existing', payerId: '' } }),
    ).rejects.toMatchObject({
      issues: [expect.objectContaining({ path: 'payer.payerId' })],
    });

    await expect(
      saveStudent({ name: 'Anna', note: '', payer: { kind: 'existing', payerId: 'missing' } }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await db.students.count()).toBe(0);
  });

  it('rejects an empty name, long note and missing id on update', async () => {
    await expect(
      saveStudent({ name: ' ', note: '', payer: { kind: 'none' } }),
    ).rejects.toMatchObject({ issues: [expect.objectContaining({ path: 'name' })] });
    await expect(
      saveStudent({ name: 'Anna', note: 'x'.repeat(1001), payer: { kind: 'none' } }),
    ).rejects.toMatchObject({ issues: [expect.objectContaining({ path: 'note' })] });
    await expect(
      saveStudent({ name: 'Anna', note: '', payer: { kind: 'none' } }, 'missing'),
    ).rejects.toThrow('Student nebyl nalezen');
  });

  it('saves optional profile fields and all student statuses', async () => {
    const payer = await savePayer(payerValues());
    const created = await saveStudent({
      name: 'Anna Nováková',
      note: '',
      email: ' anna@example.cz ',
      birthday: '2010-05-12',
      status: 'irregular',
      payer: { kind: 'existing', payerId: payer.id },
    });
    expect(created.email).toBe('anna@example.cz');
    expect(created.birthday).toBe('2010-05-12');
    expect(created.status).toBe('irregular');
    expect(created.endedAt).toBeNull();

    const paused = await saveStudent(
      {
        name: 'Anna Nováková',
        note: '',
        email: 'anna@example.cz',
        birthday: '2010-05-12',
        status: 'paused',
        payer: { kind: 'none' },
      },
      created.id,
    );
    expect(paused.status).toBe('paused');
    expect(paused.endedAt).toBeNull();

    const ended = await setStudentStatus(created.id, 'ended');
    expect(ended.status).toBe('ended');
    expect(ended.endedAt).not.toBeNull();
    const stored = await db.students.get(created.id);
    expect(stored?.status).toBe('ended');

    const regular = await setStudentStatus(created.id, 'regular');
    expect(regular.status).toBe('regular');
    expect(regular.endedAt).toBeNull();
  });

  it('keeps endedAt when saving an already ended student and sets it when ending via form', async () => {
    const student = await saveStudent({
      name: 'Anna',
      note: '',
      status: 'ended',
      payer: { kind: 'none' },
    });
    expect(student.status).toBe('ended');
    expect(student.endedAt).not.toBeNull();
    const same = await saveStudent(
      { name: 'Anna', note: 'Změna', status: 'ended', payer: { kind: 'none' } },
      student.id,
    );
    expect(same.endedAt).toBe(student.endedAt);
    const active = await saveStudent(
      { name: 'Anna', note: 'Změna', status: 'regular', payer: { kind: 'none' } },
      student.id,
    );
    expect(active.endedAt).toBeNull();
  });

  it('rejects invalid e-mail and future birthday', async () => {
    await expect(
      saveStudent({ name: 'Anna', note: '', email: 'bad', payer: { kind: 'none' } }),
    ).rejects.toMatchObject({ issues: [expect.objectContaining({ path: 'email' })] });
    await expect(
      saveStudent({ name: 'Anna', note: '', birthday: '2999-01-01', payer: { kind: 'none' } }),
    ).rejects.toMatchObject({ issues: [expect.objectContaining({ path: 'birthday' })] });
  });

  it('creates a payer from a student and links it as the default payer', async () => {
    const student = await saveStudent({ name: 'Anna Nováková', note: '', payer: { kind: 'none' } });
    const payer = await createPayerFromStudent(
      student.id,
      payerValues({ name: 'Anna Nováková', note: '' }),
    );
    expect(payer.name).toBe('Anna Nováková');
    expect((await db.students.get(student.id))?.payerId).toBe(payer.id);
    expect(await db.payers.count()).toBe(1);

    await expect(
      createPayerFromStudent('missing', payerValues()),
    ).rejects.toThrow('Student nebyl nalezen.');
    await expect(
      createPayerFromStudent(student.id, payerValues({ name: '' })),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('lessons repository', () => {
  it('adds a lesson with normalized hours and the current timestamp', async () => {
    const { student } = await seed();
    const now = new Date('2026-12-30T15:30:00.000Z');
    const lesson = await addLesson(student.id, '1,5', { now });
    expect(lesson.studentId).toBe(student.id);
    expect(lesson.hours).toBe('1.5');
    expect(lesson.taughtAt).toBe('2026-12-30T15:30:00.000Z');
    expect(lesson.note).toBe('');
    expect(await db.lessons.count()).toBe(1);
  });

  it('saves a normalized optional note with the lesson', async () => {
    const { student } = await seed();
    const lesson = await addLesson(student.id, '1', { note: '  Probírali jsme   minulý čas. ' });
    expect(lesson.note).toBe('Probírali jsme minulý čas.');
    expect((await db.lessons.get(lesson.id))?.note).toBe('Probírali jsme minulý čas.');

    await expect(addLesson(student.id, '1', { note: 'x'.repeat(201) })).rejects.toMatchObject({
      issues: [expect.objectContaining({ path: 'note' })],
    });
    expect(await db.lessons.count()).toBe(1);
  });

  it('validates hours and rejects archived or missing students', async () => {
    const { student } = await seed();
    await expect(addLesson(student.id, '0')).rejects.toMatchObject({
      issues: [expect.objectContaining({ path: 'hours' })],
    });
    await expect(addLesson(student.id, '9')).rejects.toBeInstanceOf(ValidationError);
    await expect(addLesson(student.id, '1,2345')).rejects.toBeInstanceOf(ValidationError);
    expect(await db.lessons.count()).toBe(0);
    await expect(addLesson('missing', '1')).rejects.toThrow('Student nebyl nalezen.');

    await setStudentStatus(student.id, 'ended');
    await expect(addLesson(student.id, '1')).rejects.toThrow('Ukončenému studentovi nelze přidat lekci');
    expect(await db.lessons.count()).toBe(0);

    for (const status of ['regular', 'irregular', 'paused'] as const) {
      await setStudentStatus(student.id, status);
      const lesson = await addLesson(student.id, '1');
      expect(lesson.studentId).toBe(student.id);
      await removeLesson(lesson.id);
    }
  });

  it('removes a lesson and reports a missing one', async () => {
    const { student } = await seed();
    const lesson = await addLesson(student.id, '1');
    await removeLesson(lesson.id);
    expect(await db.lessons.count()).toBe(0);
    await expect(removeLesson(lesson.id)).rejects.toThrow(
      'Lekce nebyla nalezena. Možná byla mezitím odebrána.',
    );
  });
});

describe('finance calculator repository', () => {
  it('saves and updates calculator inputs for one month', async () => {
    const first = await saveFinanceMonth(2026, 2, {
      mandatoryPaymentsHaler: 150000,
      personalExpensesHaler: 80000,
    });
    expect(first).toMatchObject({
      id: '2026-02',
      year: 2026,
      month: 2,
      mandatoryPaymentsHaler: 150000,
      personalExpensesHaler: 80000,
    });
    expect(Number.isNaN(Date.parse(first.updatedAt))).toBe(false);

    const updated = await saveFinanceMonth(2026, 2, {
      mandatoryPaymentsHaler: 160000,
      personalExpensesHaler: 0,
    });
    expect(updated.id).toBe('2026-02');
    expect(await db.financeMonths.count()).toBe(1);
    expect((await db.financeMonths.get('2026-02'))?.mandatoryPaymentsHaler).toBe(160000);

    await saveFinanceMonth(2026, 3, {
      mandatoryPaymentsHaler: 0,
      personalExpensesHaler: 0,
    });
    expect(await db.financeMonths.count()).toBe(2);
  });

  it('rejects invalid months and amounts', async () => {
    await expect(
      saveFinanceMonth(2026, 13, { mandatoryPaymentsHaler: 0, personalExpensesHaler: 0 }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      saveFinanceMonth(2026, 2, { mandatoryPaymentsHaler: -1, personalExpensesHaler: 0 }),
    ).rejects.toMatchObject({
      issues: [expect.objectContaining({ path: 'mandatoryPayments' })],
    });
    await expect(
      saveFinanceMonth(2026, 2, { mandatoryPaymentsHaler: 1.5, personalExpensesHaler: 0 }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      saveFinanceMonth(2026, 2, {
        mandatoryPaymentsHaler: 0,
        personalExpensesHaler: 100_000_000_000,
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await db.financeMonths.count()).toBe(0);
  });
});

describe('invoice drafts', () => {
  it('saves and updates a draft without assigning a number', async () => {
    const { payer, student } = await seed();
    const draft = await saveDraftInvoice(null, validForm({ studentId: student.id, payerId: payer.id }));
    expect(draft.status).toBe('draft');
    expect(draft.number).toBeNull();
    expect(draft.totalHaler).toBeNull();
    expect(draft.supplier).toBeNull();
    expect(draft.studentName).toBeNull();
    expect(draft.buyer).toBeNull();

    const updated = await saveDraftInvoice(
      draft.id,
      validForm({ studentId: student.id, payerId: payer.id, note: 'Změněno' }),
    );
    expect(updated.id).toBe(draft.id);
    expect(updated.note).toBe('Změněno');
    expect(updated.createdAt).toBe(draft.createdAt);
    expect(await db.invoices.count()).toBe(1);
    expect(await db.settings.get('supplier').then((s) => s?.nextNumber)).toBe(1);
  });

  it('allows multiple drafts without numbers (unique number index ignores null)', async () => {
    const { payer, student } = await seed();
    await saveDraftInvoice(null, validForm({ studentId: student.id, payerId: payer.id }));
    await saveDraftInvoice(null, validForm({ studentId: student.id, payerId: payer.id }));
    const drafts = await db.invoices.toArray();
    expect(drafts).toHaveLength(2);
    expect(drafts.every((draft) => draft.number === null)).toBe(true);
  });

  it('saves incomplete drafts with null references and deletes only drafts', async () => {
    const draft = await saveDraftInvoice(null, validForm({ studentId: '', payerId: '', note: '' }));
    expect(draft.studentId).toBeNull();
    expect(draft.payerId).toBeNull();
    await deleteDraftInvoice(draft.id);
    expect(await db.invoices.get(draft.id)).toBeUndefined();
    expect(await db.invoices.count()).toBe(0);

    const { payer, student } = await seed();
    const issued = await issueInvoice(null, validForm({ studentId: student.id, payerId: payer.id }));
    await expect(deleteDraftInvoice(issued.id)).rejects.toThrow('nelze smazat');
  });
});

describe('issuing invoices', () => {
  it('issues a draft: assigns 2026001, snapshots data, computes total and advances numbering', async () => {
    const { settings, payer, student } = await seed();
    const draft = await saveDraftInvoice(null, validForm({ studentId: student.id, payerId: payer.id }));

    const issued = await issueInvoice(
      draft.id,
      validForm({ studentId: student.id, payerId: payer.id, paymentMethod: 'bank_transfer' }),
    );
    expect(issued.id).toBe(draft.id);
    expect(issued.status).toBe('issued');
    expect(issued.number).toBe('2026001');
    expect(issued.variableSymbol).toBe('2026001');
    expect(issued.totalHaler).toBe(280000);
    expect(issued.payerId).toBe(payer.id);
    expect(issued.studentId).toBe(student.id);
    expect(issued.studentName).toBe('Anna Nováková');
    expect(issued.supplier).toMatchObject({
      name: settings.name,
      bankAccount: '19-2000145399/0800',
      iban: 'CZ6508000000192000145399',
    });
    expect(issued.buyer).toMatchObject({ name: 'Jana Nováková', email: 'jana@example.cz' });
    expect(issued.lines[0]).toMatchObject({
      description: 'Výuka anglického jazyka – prosinec 2026',
      quantity: '8',
      unitPrice: '350',
    });

    const storedSettings = await db.settings.get('supplier');
    expect(storedSettings?.nextNumber).toBe(2);
    expect(storedSettings?.nextNumberYear).toBe(2026);
    expect(await db.invoices.count()).toBe(1);
  });

  it('assigns sequential unique numbers to subsequent invoices', async () => {
    const { payer, student } = await seed();
    const form = validForm({ studentId: student.id, payerId: payer.id });
    const first = await issueInvoice(null, form);
    const second = await issueInvoice(null, form);
    const third = await issueInvoice(null, form);
    expect([first.number, second.number, third.number]).toEqual(['2026001', '2026002', '2026003']);
  });

  it('does not consume a number when validation fails', async () => {
    const { payer, student } = await seed();
    const form = validForm({ studentId: student.id, payerId: payer.id });
    await expect(
      issueInvoice(null, validForm({ studentId: student.id, payerId: payer.id, dueDate: '2026-12-01' })),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await db.invoices.count()).toBe(0);
    expect((await db.settings.get('supplier'))?.nextNumber).toBe(1);
    const issued = await issueInvoice(null, form);
    expect(issued.number).toBe('2026001');
  });

  it('requires a student and a payer', async () => {
    const { payer, student } = await seed();
    await expect(
      issueInvoice(null, validForm({ studentId: '', payerId: payer.id })),
    ).rejects.toMatchObject({ issues: [expect.objectContaining({ path: 'studentId' })] });
    await expect(
      issueInvoice(null, validForm({ studentId: student.id, payerId: '' })),
    ).rejects.toMatchObject({ issues: [expect.objectContaining({ path: 'payerId' })] });
    await expect(
      issueInvoice(null, validForm({ studentId: student.id, payerId: 'missing' })),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await db.invoices.count()).toBe(0);
  });

  it('is immutable: later payer, student and supplier edits do not change issued snapshots', async () => {
    const { payer, student } = await seed();
    const issued = await issueInvoice(null, validForm({ studentId: student.id, payerId: payer.id }));
    await savePayer(payerValues({ name: 'Nová Adresa', city: 'Olomouc' }), payer.id);
    await saveStudent({ name: 'Anna Nováková-Svobodová', note: '', payer: { kind: 'none' } }, student.id);
    await saveSettings(validSettings({ name: 'Mgr. Adéla Nováková, Ph.D.', city: 'Praha' }));

    const stored = await db.invoices.get(issued.id);
    expect(stored?.buyer?.name).toBe('Jana Nováková');
    expect(stored?.buyer?.city).toBe('Praha');
    expect(stored?.studentName).toBe('Anna Nováková');
    expect(stored?.supplier?.name).toBe('Mgr. Adéla Nováková');
    expect(stored?.supplier?.city).toBe('Brno');
  });

  it('does not allow editing an issued invoice as a draft', async () => {
    const { payer, student } = await seed();
    const form = validForm({ studentId: student.id, payerId: payer.id });
    const issued = await issueInvoice(null, form);
    await expect(saveDraftInvoice(issued.id, form)).rejects.toThrow('nelze upravovat');
    await expect(issueInvoice(issued.id, form)).rejects.toThrow('už byla vystavena');
  });

  it('resets numbering in a new year and skips used numbers', async () => {
    const { payer, student } = await seed();
    await saveSettings(validSettings({ nextNumber: 9, nextNumberYear: 2026 }));
    const first = await issueInvoice(
      null,
      validForm({
        studentId: student.id,
        payerId: payer.id,
        issueDate: '2027-01-02',
        dueDate: '2027-01-09',
      }),
    );
    expect(first.number).toBe('2027001');
    expect((await db.settings.get('supplier'))?.nextNumberYear).toBe(2027);
    expect((await db.settings.get('supplier'))?.nextNumber).toBe(2);

    const used = new Set(['2027002', '2027003']);
    const allocated = allocateInvoiceNumber({
      ...(await db.settings.get('supplier'))!,
      issueDate: '2027-02-01',
      existingNumbers: used,
    });
    expect(allocated?.number).toBe('2027004');
  });

  it('keeps a manual variable symbol and leaves it empty for cash', async () => {
    const { payer, student } = await seed();
    const manual = await issueInvoice(
      null,
      validForm({ studentId: student.id, payerId: payer.id, variableSymbol: '0042' }),
    );
    expect(manual.variableSymbol).toBe('0042');
    const cash = await issueInvoice(
      null,
      validForm({ studentId: student.id, payerId: payer.id, paymentMethod: 'cash' }),
    );
    expect(cash.variableSymbol).toBe('');
    expect(cash.paymentMethod).toBe('cash');
  });

  it('allows issuing an existing draft with archived payer and student and snapshots them', async () => {
    const { payer, student } = await seed();
    const draft = await saveDraftInvoice(null, validForm({ studentId: student.id, payerId: payer.id }));
    await setPayerArchived(payer.id, true);
    await setStudentStatus(student.id, 'ended');
    const issued = await issueInvoice(draft.id, validForm({ studentId: student.id, payerId: payer.id }));
    expect(issued.buyer?.name).toBe('Jana Nováková');
    expect(issued.studentName).toBe('Anna Nováková');
  });

  it('requires bank details for bank transfer, but allows cash without them', async () => {
    await saveSettings(validSettings({ bankAccount: '', iban: '' }));
    const payer = await savePayer(payerValues());
    const student = await saveStudent({
      name: 'Anna Nováková',
      note: '',
      payer: { kind: 'existing', payerId: payer.id },
    });

    await expect(
      issueInvoice(
        null,
        validForm({ studentId: student.id, payerId: payer.id, paymentMethod: 'bank_transfer' }),
      ),
    ).rejects.toMatchObject({ issues: [expect.objectContaining({ path: 'paymentMethod' })] });

    const cash = await issueInvoice(
      null,
      validForm({ studentId: student.id, payerId: payer.id, paymentMethod: 'cash' }),
    );
    expect(cash.number).toBe('2026001');
    expect(cash.supplier?.bankAccount).toBe('');
  });
});

describe('voiding and duplicating invoices', () => {
  it('voids an issued invoice, keeps its number and refuses invalid transitions', async () => {
    const { payer, student } = await seed();
    const form = validForm({ studentId: student.id, payerId: payer.id });
    const draft = await saveDraftInvoice(null, form);
    await expect(voidInvoice(draft.id, '')).rejects.toThrow('pouze vystavenou');

    const issued = await issueInvoice(draft.id, form);
    const voided = await voidInvoice(issued.id, 'Chybná částka');
    expect(voided.status).toBe('voided');
    expect(voided.number).toBe('2026001');
    expect(voided.voidedAt).not.toBeNull();
    expect(voided.voidReason).toBe('Chybná částka');
    expect(voided.studentName).toBe('Anna Nováková');
    expect((await db.settings.get('supplier'))?.nextNumber).toBe(2);

    await expect(voidInvoice(issued.id, 'znovu')).rejects.toThrow('už stornovaná');
    const next = await issueInvoice(null, form);
    expect(next.number).toBe('2026002');
  });

  it('marks issued invoices as paid and back, and allows voiding a paid invoice', async () => {
    const { payer, student } = await seed();
    const form = validForm({ studentId: student.id, payerId: payer.id });
    const issued = await issueInvoice(null, form);
    expect(issued.paidAt).toBeNull();

    const paid = await setInvoicePaid(issued.id, true, new Date('2027-01-05T10:00:00.000Z'));
    expect(paid.status).toBe('paid');
    expect(paid.paidAt).toBe('2027-01-05T10:00:00.000Z');
    expect(paid.number).toBe(issued.number);
    expect(paid.supplier).toEqual(issued.supplier);
    expect((await setInvoicePaid(issued.id, true)).status).toBe('paid');

    const back = await setInvoicePaid(issued.id, false);
    expect(back.status).toBe('issued');
    expect(back.paidAt).toBeNull();

    await setInvoicePaid(issued.id, true);
    const voided = await voidInvoice(issued.id, 'Vráceno');
    expect(voided.status).toBe('voided');
    expect(voided.number).toBe(issued.number);
    expect(voided.paidAt).not.toBeNull();
    expect(voided.voidReason).toBe('Vráceno');

    const draft = await saveDraftInvoice(null, form);
    await expect(setInvoicePaid(draft.id, true)).rejects.toThrow('pouze vystavenou fakturu');
    await expect(setInvoicePaid('missing', true)).rejects.toThrow('Faktura nebyla nalezena.');
    await expect(setInvoicePaid(voided.id, false)).rejects.toThrow('pouze u zaplacené faktury');
  });

  it('records the first send and the latest reminder without overwriting the first send date', async () => {
    const { payer, student } = await seed();
    const issued = await issueInvoice(null, validForm({ studentId: student.id, payerId: payer.id }));
    expect(issued.sentAt).toBeNull();
    expect(issued.reminderSentAt).toBeNull();

    const draft = await saveDraftInvoice(null, validForm({ studentId: student.id, payerId: payer.id }));
    await expect(recordInvoiceEmailSent(draft.id, 'invoice')).rejects.toThrow('Koncept nelze odeslat');
    await expect(recordInvoiceEmailSent('missing', 'invoice')).rejects.toThrow('Faktura nebyla nalezena.');

    const firstSend = await recordInvoiceEmailSent(
      issued.id,
      'invoice',
      new Date('2027-01-02T09:00:00.000Z'),
    );
    expect(firstSend.sentAt).toBe('2027-01-02T09:00:00.000Z');
    expect(firstSend.reminderSentAt).toBeNull();
    expect(firstSend.status).toBe('issued');

    const secondSend = await recordInvoiceEmailSent(
      issued.id,
      'invoice',
      new Date('2027-01-03T09:00:00.000Z'),
    );
    expect(secondSend.sentAt).toBe('2027-01-02T09:00:00.000Z');
    expect(secondSend.reminderSentAt).toBeNull();

    const firstReminder = await recordInvoiceEmailSent(
      issued.id,
      'reminder',
      new Date('2027-01-08T09:00:00.000Z'),
    );
    expect(firstReminder.sentAt).toBe('2027-01-02T09:00:00.000Z');
    expect(firstReminder.reminderSentAt).toBe('2027-01-08T09:00:00.000Z');

    const secondReminder = await recordInvoiceEmailSent(
      issued.id,
      'reminder',
      new Date('2027-01-12T09:00:00.000Z'),
    );
    expect(secondReminder.sentAt).toBe('2027-01-02T09:00:00.000Z');
    expect(secondReminder.reminderSentAt).toBe('2027-01-12T09:00:00.000Z');

    const afterPayment = await setInvoicePaid(issued.id, true);
    expect(afterPayment.sentAt).toBe('2027-01-02T09:00:00.000Z');
    expect(afterPayment.reminderSentAt).toBe('2027-01-12T09:00:00.000Z');
  });

  it('records a reminder as the first send when no invoice e-mail was sent before', async () => {
    const { payer, student } = await seed();
    const issued = await issueInvoice(null, validForm({ studentId: student.id, payerId: payer.id }));
    const reminded = await recordInvoiceEmailSent(
      issued.id,
      'reminder',
      new Date('2027-01-09T09:00:00.000Z'),
    );
    expect(reminded.sentAt).toBe('2027-01-09T09:00:00.000Z');
    expect(reminded.reminderSentAt).toBe('2027-01-09T09:00:00.000Z');
  });

  it('marks only issued invoices as paid in bulk', async () => {
    const { payer, student } = await seed();
    const form = validForm({ studentId: student.id, payerId: payer.id });
    const first = await issueInvoice(null, form);
    const second = await issueInvoice(null, form);
    const third = await issueInvoice(null, form);
    const voided = await voidInvoice(third.id, 'Storno');
    const draft = await saveDraftInvoice(null, form);
    const alreadyPaid = await setInvoicePaid(second.id, true);

    const updated = await markInvoicesAsPaid(
      [first.id, second.id, voided.id, draft.id, 'missing'],
      new Date('2027-01-06T10:00:00.000Z'),
    );
    expect(updated).toHaveLength(1);
    expect(updated[0].id).toBe(first.id);
    expect(updated[0].status).toBe('paid');
    expect(updated[0].paidAt).toBe('2027-01-06T10:00:00.000Z');
    expect((await db.invoices.get(second.id))?.paidAt).toBe(alreadyPaid.paidAt);
    expect((await db.invoices.get(third.id))?.status).toBe('voided');
    expect((await db.invoices.get(draft.id))?.status).toBe('draft');
    expect(await markInvoicesAsPaid([])).toEqual([]);
  });

  it('duplicates an invoice into a fresh draft with reset dates, new line ids and no student snapshot', async () => {
    const { payer, student } = await seed();
    const issued = await issueInvoice(
      null,
      validForm({
        studentId: student.id,
        payerId: payer.id,
        issueDate: '2026-12-01',
        dueDate: '2026-12-08',
      }),
    );
    await saveSettings(validSettings({ defaultDueDays: 10 }));
    const draft = await duplicateInvoiceAsDraft(issued.id);

    expect(draft.id).not.toBe(issued.id);
    expect(draft.status).toBe('draft');
    expect(draft.number).toBeNull();
    expect(draft.payerId).toBe(payer.id);
    expect(draft.studentId).toBe(student.id);
    expect(draft.studentName).toBeNull();
    expect(draft.buyer).toBeNull();
    expect(draft.supplier).toBeNull();
    expect(draft.lines[0].id).not.toBe(issued.lines[0].id);
    expect(draft.lines[0].description).toBe(issued.lines[0].description);
    expect(draft.issueDate).not.toBe('2026-12-01');
    expect(draft.dueDate).toBe(addDaysIso(draft.issueDate, 10));
    expect(draft.dueDateIsManual).toBe(false);
    expect(draft.variableSymbol).toBe('');
    expect(await db.invoices.count()).toBe(2);
  });
});

describe('backup and restore', () => {
  it('exports all data as version 5, updates lastBackupAt and round-trips through restore', async () => {
    const { payer, student } = await seed();
    const secondPayer = await savePayer(payerValues({ name: 'Petr Svoboda', email: 'petr@example.cz' }));
    await saveStudent({ name: 'Pavel Svoboda', note: '', payer: { kind: 'existing', payerId: secondPayer.id } });
    await addLesson(student.id, '1,5', { note: 'Minulý čas' });
    await addLesson(student.id, '1');
    await saveFinanceMonth(2026, 12, {
      mandatoryPaymentsHaler: 150000,
      personalExpensesHaler: 80000,
    });
    const first = await issueInvoice(null, validForm({ studentId: student.id, payerId: payer.id }));
    await voidInvoice(first.id, 'Test storna');
    const second = await issueInvoice(
      null,
      validForm({ studentId: student.id, payerId: payer.id, paymentMethod: 'cash' }),
    );
    await recordInvoiceEmailSent(second.id, 'invoice', new Date('2027-01-02T09:00:00.000Z'));
    await recordInvoiceEmailSent(second.id, 'reminder', new Date('2027-01-08T09:00:00.000Z'));
    await saveDraftInvoice(null, validForm({ studentId: student.id, payerId: payer.id, note: 'Rozpracováno' }));

    const backup = await createAndStoreBackup();
    expect(backup.format).toBe('adeli-faktura-backup');
    expect(backup.version).toBe(5);
    expect(backup.appVersion).toBe('2.3.0');
    expect(backup.data.settings?.name).toBe('Mgr. Adéla Nováková');
    expect(backup.data.payers).toHaveLength(2);
    expect(backup.data.students).toHaveLength(2);
    expect(backup.data.lessons).toHaveLength(2);
    expect(backup.data.lessons.find((lesson) => lesson.note)?.note).toBe('Minulý čas');
    expect(backup.data.invoices).toHaveLength(3);
    expect(backup.data.invoices.find((invoice) => invoice.id === second.id)).toMatchObject({
      sentAt: '2027-01-02T09:00:00.000Z',
      reminderSentAt: '2027-01-08T09:00:00.000Z',
    });
    expect(backup.data.financeMonths).toHaveLength(1);
    expect(backup.data.financeMonths[0]).toMatchObject({
      id: '2026-12',
      mandatoryPaymentsHaler: 150000,
      personalExpensesHaler: 80000,
    });
    expect(backup.data.meta.lastBackupAt).toBe(backup.exportedAt);
    expect((await db.meta.get('lastBackupAt'))?.value).toBe(backup.exportedAt);

    const roundTripped = JSON.parse(JSON.stringify(backup));
    await clearDatabase();
    expect(await db.invoices.count()).toBe(0);
    expect(await db.financeMonths.count()).toBe(0);

    const restored = await restoreBackup(roundTripped);
    expect(restored.exportedAt).toBe(backup.exportedAt);
    expect(await db.payers.count()).toBe(2);
    expect(await db.students.count()).toBe(2);
    expect(await db.lessons.count()).toBe(2);
    expect(await db.invoices.count()).toBe(3);
    expect(await db.financeMonths.count()).toBe(1);
    expect((await db.financeMonths.get('2026-12'))?.mandatoryPaymentsHaler).toBe(150000);
    expect((await db.lessons.toArray()).some((lesson) => lesson.note === 'Minulý čas')).toBe(true);
    expect(await db.invoices.get(second.id)).toMatchObject({
      sentAt: '2027-01-02T09:00:00.000Z',
      reminderSentAt: '2027-01-08T09:00:00.000Z',
    });
    expect((await db.settings.get('supplier'))?.nextNumber).toBe(3);
    expect((await db.meta.get('lastBackupAt'))?.value).toBe(backup.exportedAt);

    const afterRestore = await createAndStoreBackup();
    expect(afterRestore.data.invoices.map((invoice) => invoice.number).sort()).toEqual(
      ['2026001', '2026002', null].sort(),
    );
  });

  it('replaces all existing data on restore', async () => {
    const { payer, student } = await seed();
    await issueInvoice(null, validForm({ studentId: student.id, payerId: payer.id }));
    const backup = await createAndStoreBackup();

    const other = await saveStudent({ name: 'Cizí student', note: '', payer: { kind: 'none' } });
    await addLesson(other.id, '2');
    await savePayer(payerValues({ name: 'Jiný odběratel' }));
    await saveFinanceMonth(2026, 5, {
      mandatoryPaymentsHaler: 1000,
      personalExpensesHaler: 2000,
    });

    await restoreBackup(backup);
    expect(await db.payers.count()).toBe(1);
    expect(await db.students.count()).toBe(1);
    expect(await db.lessons.count()).toBe(0);
    expect(await db.financeMonths.count()).toBe(0);
  });

  it('rejects invalid backups without touching existing data', async () => {
    const { payer, student } = await seed();
    await issueInvoice(null, validForm({ studentId: student.id, payerId: payer.id }));
    const backup = await createAndStoreBackup();
    const corrupted = {
      ...backup,
      data: { ...backup.data, invoices: [...backup.data.invoices, { ...backup.data.invoices[0], id: 'dup' }] },
    };
    await expect(restoreBackup(corrupted)).rejects.toThrow('Duplicitní číslo');
    expect(await db.invoices.count()).toBe(1);
    await expect(restoreBackup({ format: 'wrong' })).rejects.toThrow();
    await expect(restoreBackup({ ...backup, version: 1 })).rejects.toThrow();
    expect(await db.payers.count()).toBe(1);
    expect(await db.students.count()).toBe(1);
  });
});
