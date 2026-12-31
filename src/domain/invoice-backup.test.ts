import { describe, expect, it } from 'vitest';
import { parseBackupFile, validateBackupSemantics } from './backup';
import { createDefaultSupplierSettings } from './constants';
import {
  applyPayerDefaultsToInitialLine,
  createDefaultInvoiceFormValues,
  studentNameForInvoice,
} from './invoice';
import { calculateTotalHaler } from './money';
import type {
  BackupFile,
  FinanceMonth,
  Invoice,
  InvoiceFormValues,
  Lesson,
  Payer,
  Student,
  SupplierSettings,
} from './types';
import { validateInvoiceForIssue, validatePayer, validateStudent, validateSupplierSettings } from './validation';

function validSettings(overrides: Partial<SupplierSettings> = {}): SupplierSettings {
  return {
    ...createDefaultSupplierSettings(new Date(2026, 0, 1)),
    name: 'Mgr. Adéla Nováková',
    street: 'Lipová 12',
    city: 'Brno',
    postalCode: '602 00',
    ico: '12345678',
    email: 'adela@example.cz',
    bankAccount: '19-2000145399/0800',
    iban: 'CZ6508000000192000145399',
    ...overrides,
  };
}

function validPayer(overrides: Partial<Payer> = {}): Payer {
  return {
    id: 'payer-1',
    name: 'Jana Nováková',
    street: 'Květinová 5',
    city: 'Praha',
    postalCode: '110 00',
    ico: '',
    dic: '',
    email: 'jana@example.cz',
    phone: '777 123 456',
    note: '',
    defaultLineDescription: '',
    defaultLineUnitPrice: '',
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
    archivedAt: null,
    ...overrides,
  };
}

function validStudent(overrides: Partial<Student> = {}): Student {
  return {
    id: 'student-1',
    name: 'Anna Nováková',
    note: '',
    email: 'anna@example.cz',
    birthday: '2010-05-12',
    status: 'regular',
    endedAt: null,
    payerId: 'payer-1',
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:00:00.000Z',
    ...overrides,
  };
}

function validLesson(overrides: Partial<Lesson> = {}): Lesson {
  return {
    id: 'lesson-1',
    studentId: 'student-1',
    taughtAt: '2026-12-10T15:00:00.000Z',
    hours: '1.5',
    note: 'Minulý čas',
    ...overrides,
  };
}

function validFinanceMonth(overrides: Partial<FinanceMonth> = {}): FinanceMonth {
  return {
    id: '2026-12',
    year: 2026,
    month: 12,
    mandatoryPaymentsHaler: 150000,
    personalExpensesHaler: 80000,
    updatedAt: '2026-12-20T10:00:00.000Z',
    ...overrides,
  };
}

function validForm(overrides: Partial<InvoiceFormValues> = {}): InvoiceFormValues {
  return {
    studentId: 'student-1',
    payerId: 'payer-1',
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
    note: '',
    ...overrides,
  };
}

function issuedInvoice(overrides: Partial<Invoice> = {}): Invoice {
  const settings = validSettings();
  const payer = validPayer();
  const lines = validForm().lines;
  return {
    id: 'inv-1',
    status: 'issued',
    number: '2026001',
    payerId: payer.id,
    studentId: 'student-1',
    studentName: 'Anna Nováková',
    supplier: {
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
      logoDataUrl: null,
    },
    buyer: {
      name: payer.name,
      street: payer.street,
      city: payer.city,
      postalCode: payer.postalCode,
      ico: payer.ico,
      dic: payer.dic,
      email: payer.email,
      phone: payer.phone,
    },
    issueDate: '2026-12-30',
    dueDate: '2027-01-06',
    dueDateIsManual: false,
    paymentMethod: 'bank_transfer',
    variableSymbol: '2026001',
    lines,
    note: 'Děkuji za úhradu.',
    totalHaler: calculateTotalHaler(lines),
    createdAt: '2026-12-30T10:00:00.000Z',
    updatedAt: '2026-12-30T10:00:00.000Z',
    issuedAt: '2026-12-30T10:00:00.000Z',
    sentAt: null,
    reminderSentAt: null,
    paidAt: null,
    voidedAt: null,
    voidReason: '',
    ...overrides,
  };
}

function validDraft(overrides: Partial<Invoice> = {}): Invoice {
  return {
    ...issuedInvoice(),
    id: 'draft-1',
    status: 'draft',
    number: null,
    studentName: null,
    supplier: null,
    buyer: null,
    totalHaler: null,
    issuedAt: null,
    voidReason: '',
    note: '',
    ...overrides,
  };
}

function validBackup(overrides: Partial<BackupFile['data']> = {}): BackupFile {
  return {
    format: 'adeli-faktura-backup',
    version: 5,
    exportedAt: '2026-12-30T10:00:00.000Z',
    appVersion: '2.3.0',
    data: {
      settings: validSettings(),
      payers: [validPayer()],
      students: [validStudent()],
      lessons: [validLesson()],
      invoices: [issuedInvoice()],
      financeMonths: [validFinanceMonth()],
      meta: { lastBackupAt: '2026-12-30T10:00:00.000Z' },
      ...overrides,
    },
  };
}

describe('settings, payer and student validation', () => {
  it('reports all missing supplier basics on an empty profile', () => {
    const issues = validateSupplierSettings(createDefaultSupplierSettings());
    expect(issues.map((issue) => issue.path)).toEqual(['name', 'street', 'city', 'postalCode']);
  });

  it('accepts a complete supplier profile', () => {
    expect(validateSupplierSettings(validSettings())).toEqual([]);
  });

  it('requires bank details only when asked', () => {
    const noBank = validSettings({ bankAccount: '', iban: '' });
    expect(validateSupplierSettings(noBank)).toEqual([]);
    expect(validateSupplierSettings(noBank, { requireBank: true }).map((i) => i.path)).toContain('bankAccount');
  });

  it('rejects invalid bank, numbering, defaults, e-mail and postal code', () => {
    const issues = validateSupplierSettings(
      validSettings({
        email: 'bad',
        postalCode: '1234',
        bankAccount: '12345678901/0800',
        iban: '',
        numberPattern: '{ROK}',
        numberPadding: 9,
        nextNumber: 0,
        defaultDueDays: -1,
        defaultUnit: ' ',
      }),
    );
    const paths = issues.map((issue) => issue.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        'postalCode',
        'email',
        'defaultDueDays',
        'defaultUnit',
        'numberPattern',
        'numberPadding',
        'nextNumber',
        'bankAccount',
      ]),
    );
  });

  it('validates payer fields and optional values', () => {
    const payer = validPayer();
    expect(validatePayer(payer)).toEqual([]);
    expect(validatePayer({ ...payer, email: 'bad', postalCode: '1', name: '' }).map((i) => i.path)).toEqual(
      expect.arrayContaining(['name', 'postalCode', 'email']),
    );
    expect(validatePayer({ ...payer, ico: '123', dic: '', note: 'x'.repeat(1001) }).map((i) => i.path)).toContain(
      'note',
    );
  });

  it('validates optional payer invoice-line defaults', () => {
    const payer = validPayer({ defaultLineDescription: 'Výuka angličtiny', defaultLineUnitPrice: '350,50' });
    expect(validatePayer(payer)).toEqual([]);
    const invalid = validatePayer({
      ...payer,
      defaultLineDescription: 'x'.repeat(201),
      defaultLineUnitPrice: 'abc',
    });
    expect(invalid.map((issue) => issue.path)).toEqual(
      expect.arrayContaining(['defaultLineDescription', 'defaultLineUnitPrice']),
    );
    expect(
      validatePayer({ ...payer, defaultLineUnitPrice: '1,234' }).map((issue) => issue.path),
    ).toContain('defaultLineUnitPrice');
    expect(
      validatePayer({ ...payer, defaultLineUnitPrice: '0' }).map((issue) => issue.path),
    ).toContain('defaultLineUnitPrice');
  });

  it('requires only a student name and validates optional e-mail, birthday and length limits', () => {
    expect(validateStudent({ name: 'Anna', note: '' })).toEqual([]);
    expect(validateStudent({ name: '  ', note: '' }).map((i) => i.path)).toEqual(['name']);
    expect(validateStudent({ name: 'x'.repeat(121), note: 'x'.repeat(1001) }).map((i) => i.path)).toEqual([
      'name',
      'note',
    ]);
    expect(
      validateStudent({ name: 'Anna', note: '', email: 'anna@example.cz', birthday: '2010-05-12' }),
    ).toEqual([]);
    expect(
      validateStudent({ name: 'Anna', note: '', email: 'bad', birthday: '2010-02-31' }).map((i) => i.path),
    ).toEqual(['email', 'birthday']);
    expect(
      validateStudent({ name: 'Anna', note: '', birthday: '2999-01-01' }).map((i) => i.path),
    ).toEqual(['birthday']);
  });
});

describe('student on the invoice', () => {
  it('prints the student only when the name differs from the payer', () => {
    expect(studentNameForInvoice('Anna Nováková', 'Jana Nováková')).toBe('Anna Nováková');
    expect(studentNameForInvoice('  Anna   Nováková ', 'Jana Nováková')).toBe('Anna Nováková');
  });

  it('omits the student for a self-paying student (case and whitespace insensitive)', () => {
    expect(studentNameForInvoice('Anna Nováková', 'Anna Nováková')).toBeNull();
    expect(studentNameForInvoice('  anna nováková ', 'Anna  Nováková')).toBeNull();
  });

  it('keeps diacritics significant when comparing names', () => {
    expect(studentNameForInvoice('Anna Nováková', 'Anna Novakova')).toBe('Anna Nováková');
  });

  it('returns null for an empty student name', () => {
    expect(studentNameForInvoice('', 'Jana Nováková')).toBeNull();
    expect(studentNameForInvoice(null, 'Jana Nováková')).toBeNull();
  });
});

describe('invoice issue validation', () => {
  const context = { settings: validSettings(), payers: [validPayer()], students: [validStudent()] };

  it('accepts a complete invoice and default form values', () => {
    expect(validateInvoiceForIssue(validForm(), context)).toEqual([]);
    const defaults = createDefaultInvoiceFormValues(validSettings(), {
      today: '2026-12-30',
      studentId: 'student-1',
      payerId: 'payer-1',
    });
    expect(defaults).toMatchObject({
      studentId: 'student-1',
      payerId: 'payer-1',
      issueDate: '2026-12-30',
      dueDate: '2027-01-06',
    });
    expect(defaults).not.toHaveProperty('supplyDate');
  });

  it('prefills the first line from payer defaults without overwriting edited lines', () => {
    const settings = validSettings();
    const defaults = createDefaultInvoiceFormValues(settings, {
      today: '2026-12-30',
      payerDefaults: { description: 'Výuka angličtiny', unitPrice: '350' },
    });
    expect(defaults.lines).toHaveLength(1);
    expect(defaults.lines[0]).toMatchObject({ description: 'Výuka angličtiny', unitPrice: '350' });
    expect(defaults.lines[0]).not.toHaveProperty('supplyDate');

    const empty = createDefaultInvoiceFormValues(settings, { today: '2026-12-30' });
    const applied = applyPayerDefaultsToInitialLine(
      empty.lines,
      { description: '', unitPrice: '' },
      { description: 'Výuka', unitPrice: '400' },
    );
    expect(applied[0]).toMatchObject({ description: 'Výuka', unitPrice: '400' });

    const edited = [{ ...empty.lines[0], description: 'Vlastní popis', unitPrice: '500' }];
    const kept = applyPayerDefaultsToInitialLine(
      edited,
      { description: 'Výuka', unitPrice: '400' },
      { description: 'Jiný', unitPrice: '450' },
    );
    expect(kept).toBe(edited);

    const previousDefault = [{ ...empty.lines[0], description: 'Výuka', unitPrice: '400' }];
    const replaced = applyPayerDefaultsToInitialLine(
      previousDefault,
      { description: 'Výuka', unitPrice: '400' },
      { description: 'Jiný', unitPrice: '450' },
    );
    expect(replaced[0]).toMatchObject({ description: 'Jiný', unitPrice: '450' });
  });

  it('requires student, payer, dates, lines and a permitted due date', () => {
    const issues = validateInvoiceForIssue(
      validForm({
        studentId: '',
        payerId: '',
        issueDate: '',
        dueDate: '',
        note: 'x'.repeat(1001),
        variableSymbol: '12a',
      }),
      context,
    );
    const paths = issues.map((issue) => issue.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        'studentId',
        'payerId',
        'issueDate',
        'dueDate',
        'note',
        'variableSymbol',
      ]),
    );

    const reversed = validateInvoiceForIssue(validForm({ dueDate: '2026-12-29' }), context);
    expect(reversed).toContainEqual(
      expect.objectContaining({ path: 'dueDate', message: expect.stringContaining('nesmí být dříve') }),
    );

    const noLines = validateInvoiceForIssue(validForm({ lines: [] }), context);
    expect(noLines).toContainEqual(expect.objectContaining({ path: 'lines' }));
  });

  it('validates line description, quantity, unit and price', () => {
    const issues = validateInvoiceForIssue(
      validForm({
        lines: [
          { id: 'a', description: ' ', quantity: '0', unit: '', unitPrice: '-5' },
          { id: 'b', description: 'Dobrá', quantity: '1,2345', unit: 'hodina', unitPrice: '1,234' },
          { id: 'c', description: 'Dobrá', quantity: '1', unit: 'hodina', unitPrice: '0,001' },
        ],
      }),
      context,
    );
    const paths = issues.map((issue) => issue.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        'lines.0.description',
        'lines.0.quantity',
        'lines.0.unit',
        'lines.0.unitPrice',
        'lines.1.quantity',
        'lines.1.unitPrice',
        'lines.2.unitPrice',
      ]),
    );
  });

  it('accepts three decimal places for quantity and two for price', () => {
    const form = validForm({
      lines: [{ id: 'a', description: 'Výuka', quantity: '0,333', unit: 'hodina', unitPrice: '350,50' }],
    });
    expect(validateInvoiceForIssue(form, context)).toEqual([]);
  });

  it('requires supplier bank details for bank transfer but not for cash', () => {
    const cashContext = { ...context, settings: validSettings({ bankAccount: '', iban: '' }) };
    const bankIssues = validateInvoiceForIssue(validForm(), cashContext);
    expect(bankIssues).toContainEqual(expect.objectContaining({ path: 'paymentMethod' }));

    const cashIssues = validateInvoiceForIssue(validForm({ paymentMethod: 'cash' }), cashContext);
    expect(cashIssues).toEqual([]);
  });

  it('guides the user to settings when supplier data is missing', () => {
    const issues = validateInvoiceForIssue(validForm(), {
      settings: null,
      payers: [validPayer()],
      students: [validStudent()],
    });
    expect(issues).toContainEqual(
      expect.objectContaining({ path: '', message: expect.stringContaining('Nastavení') }),
    );
  });

  it('rejects an unknown student or payer', () => {
    const issues = validateInvoiceForIssue(validForm({ studentId: 'missing', payerId: 'missing' }), context);
    expect(issues).toContainEqual(expect.objectContaining({ path: 'studentId' }));
    expect(issues).toContainEqual(expect.objectContaining({ path: 'payerId' }));
  });
});

describe('backup validation', () => {
  it('accepts a valid version 5 backup with lesson notes, calculations and send metadata', () => {
    const result = parseBackupFile(
      validBackup({
        invoices: [
          issuedInvoice({
            sentAt: '2027-01-02T09:00:00.000Z',
            reminderSentAt: '2027-01-08T09:00:00.000Z',
          }),
        ],
      }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.backup.version).toBe(5);
      expect(result.backup.data.lessons[0].note).toBe('Minulý čas');
      expect(result.backup.data.financeMonths[0].mandatoryPaymentsHaler).toBe(150000);
      expect(result.backup.data.invoices[0]).toMatchObject({
        sentAt: '2027-01-02T09:00:00.000Z',
        reminderSentAt: '2027-01-08T09:00:00.000Z',
      });
    }
  });

  it('rejects wrong format, version or shape', () => {
    expect(parseBackupFile({ format: 'something-else' }).ok).toBe(false);
    expect(parseBackupFile({ ...validBackup(), version: 1 }).ok).toBe(false);
    expect(parseBackupFile({ ...validBackup(), version: 6 }).ok).toBe(false);
    expect(parseBackupFile('text').ok).toBe(false);
    expect(parseBackupFile(null).ok).toBe(false);
  });

  it('migrates a version 4 backup: adds empty send metadata and keeps lesson notes and calculations', () => {
    const legacy = JSON.parse(JSON.stringify(validBackup())) as Record<string, unknown>;
    legacy.version = 4;
    legacy.appVersion = '2.2.0';
    const data = (legacy as { data: Record<string, unknown> }).data;
    for (const invoice of data.invoices as Record<string, unknown>[]) {
      delete invoice.sentAt;
      delete invoice.reminderSentAt;
    }

    const result = parseBackupFile(legacy);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.backup.version).toBe(5);
    expect(result.backup.data.invoices[0]).toMatchObject({ sentAt: null, reminderSentAt: null });
    expect(result.backup.data.lessons[0]).toMatchObject({ note: 'Minulý čas' });
    expect(result.backup.data.financeMonths).toHaveLength(1);
  });

  it('migrates a version 3 backup: empty lesson notes, no saved calculations and no send metadata', () => {
    const legacy = JSON.parse(JSON.stringify(validBackup())) as Record<string, unknown>;
    legacy.version = 3;
    legacy.appVersion = '2.1.0';
    const data = (legacy as { data: Record<string, unknown> }).data;
    delete data.financeMonths;
    for (const lesson of data.lessons as Record<string, unknown>[]) delete lesson.note;
    for (const invoice of data.invoices as Record<string, unknown>[]) {
      delete invoice.sentAt;
      delete invoice.reminderSentAt;
    }

    const result = parseBackupFile(legacy);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.backup.version).toBe(5);
    expect(result.backup.data.lessons[0]).toMatchObject({ note: '' });
    expect(result.backup.data.financeMonths).toEqual([]);
    expect(result.backup.data.invoices[0]).toMatchObject({ sentAt: null, reminderSentAt: null });
  });

  it('migrates a legacy version 2 backup (archived student, defaults, no supply date)', () => {
    const legacyPayer = { ...validPayer() } as Record<string, unknown>;
    delete legacyPayer.defaultLineDescription;
    delete legacyPayer.defaultLineUnitPrice;
    const legacyStudent = {
      id: 'student-1',
      name: 'Anna Nováková',
      note: '',
      payerId: 'payer-1',
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-01T10:00:00.000Z',
      archivedAt: '2026-06-01T10:00:00.000Z',
    };
    const legacyInvoice = { ...issuedInvoice() } as Record<string, unknown>;
    delete legacyInvoice.paidAt;
    legacyInvoice.supplyDate = '2026-12-30';
    const legacy = {
      ...validBackup(),
      version: 2,
      appVersion: '2.0.0',
      data: {
        ...validBackup().data,
        payers: [legacyPayer],
        students: [legacyStudent],
        invoices: [legacyInvoice],
      },
    };
    const result = parseBackupFile(legacy);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.backup.version).toBe(5);
    expect(result.backup.data.lessons[0]).toMatchObject({ note: '' });
    expect(result.backup.data.financeMonths).toEqual([]);
    expect(result.backup.data.invoices[0]).toMatchObject({ sentAt: null, reminderSentAt: null });
    expect(result.backup.data.payers[0]).toMatchObject({
      defaultLineDescription: '',
      defaultLineUnitPrice: '',
    });
    expect(result.backup.data.students[0]).toMatchObject({
      email: '',
      birthday: '',
      status: 'ended',
      endedAt: '2026-06-01T10:00:00.000Z',
    });
    expect(result.backup.data.invoices[0]).toMatchObject({ paidAt: null });
    expect(result.backup.data.invoices[0]).not.toHaveProperty('supplyDate');
  });

  it('rejects a paid invoice without paidAt and accepts a valid paid invoice', () => {
    const missing = validBackup({
      invoices: [issuedInvoice({ status: 'paid', paidAt: null })],
    });
    expect(validateBackupSemantics(missing).some((message) => message.includes('paidAt'))).toBe(true);
    const valid = validBackup({
      invoices: [issuedInvoice({ status: 'paid', paidAt: '2027-01-05T10:00:00.000Z' })],
    });
    expect(validateBackupSemantics(valid)).toEqual([]);
    expect(parseBackupFile(valid).ok).toBe(true);
    expect(parseBackupFile(validBackup({ students: [validStudent({ status: 'ended', endedAt: null })] })).ok).toBe(
      false,
    );
  });

  it('rejects the old version 1 shape', () => {
    const oldShape = {
      format: 'adeli-faktura-backup',
      version: 1,
      exportedAt: '2026-12-30T10:00:00.000Z',
      appVersion: '1.0.0',
      data: {
        settings: validSettings(),
        customers: [validPayer()],
        invoices: [{ ...issuedInvoice(), customerId: 'payer-1' }],
        meta: { lastBackupAt: null },
      },
    };
    expect(parseBackupFile(oldShape).ok).toBe(false);
  });

  it('rejects duplicate invoice numbers and duplicate ids', () => {
    const backup = validBackup({
      invoices: [issuedInvoice(), issuedInvoice({ id: 'inv-2' })],
    });
    expect(validateBackupSemantics(backup)).toContain('Duplicitní číslo faktury: 2026001.');

    const duplicatePayer = validBackup({ payers: [validPayer(), validPayer()] });
    expect(validateBackupSemantics(duplicatePayer).some((message) => message.includes('Duplicitní ID odběratele'))).toBe(
      true,
    );
    const duplicateStudent = validBackup({ students: [validStudent(), validStudent()] });
    expect(validateBackupSemantics(duplicateStudent).some((message) => message.includes('Duplicitní ID studenta'))).toBe(
      true,
    );
    const duplicateLesson = validBackup({ lessons: [validLesson(), validLesson()] });
    expect(validateBackupSemantics(duplicateLesson).some((message) => message.includes('Duplicitní ID lekce'))).toBe(
      true,
    );
  });

  it('rejects an issued invoice whose stored total does not match its lines', () => {
    const backup = validBackup({
      invoices: [issuedInvoice({ totalHaler: 1 })],
    });
    expect(validateBackupSemantics(backup).some((message) => message.includes('nesouhlasí'))).toBe(true);
  });

  it('rejects a draft that has a number or a student name snapshot', () => {
    const numbered = validBackup({
      invoices: [validDraft({ number: '2026001' })],
    });
    expect(validateBackupSemantics(numbered).some((message) => message.includes('Koncept') && message.includes('číslo'))).toBe(
      true,
    );
    const withStudent = validBackup({
      invoices: [validDraft({ studentName: 'Anna Nováková' })],
    });
    expect(
      validateBackupSemantics(withStudent).some(
        (message) => message.includes('Koncept') && message.includes('student'),
      ),
    ).toBe(true);
  });

  it('rejects a valid draft without snapshots', () => {
    const backup = validBackup({ invoices: [validDraft()] });
    expect(validateBackupSemantics(backup)).toEqual([]);
    expect(parseBackupFile(backup).ok).toBe(true);
  });

  it('validates sent and reminder timestamps and forbids them on drafts', () => {
    expect(
      validateBackupSemantics(
        validBackup({
          invoices: [
            issuedInvoice({
              sentAt: '2027-01-02T09:00:00.000Z',
              reminderSentAt: '2027-01-08T09:00:00.000Z',
            }),
          ],
        }),
      ),
    ).toEqual([]);
    expect(
      validateBackupSemantics(validBackup({ invoices: [issuedInvoice({ sentAt: 'not-a-date' })] })).some(
        (message) => message.includes('neplatné datum odeslání'),
      ),
    ).toBe(true);
    expect(
      validateBackupSemantics(
        validBackup({ invoices: [issuedInvoice({ reminderSentAt: 'not-a-date' })] }),
      ).some((message) => message.includes('neplatné datum odeslání upomínky')),
    ).toBe(true);
    expect(
      validateBackupSemantics(
        validBackup({
          invoices: [
            issuedInvoice({ sentAt: null, reminderSentAt: '2027-01-08T09:00:00.000Z' }),
          ],
        }),
      ).some((message) => message.includes('upomínka nemůže být odeslaná bez odeslání faktury')),
    ).toBe(true);
    expect(
      validateBackupSemantics(
        validBackup({
          invoices: [validDraft({ sentAt: '2027-01-02T09:00:00.000Z' })],
        }),
      ).some((message) => message.includes('Koncept') && message.includes('datum odeslání')),
    ).toBe(true);
    expect(
      validateBackupSemantics(
        validBackup({
          invoices: [validDraft({ reminderSentAt: '2027-01-08T09:00:00.000Z' })],
        }),
      ).some((message) => message.includes('Koncept') && message.includes('datum odeslání')),
    ).toBe(true);
  });

  it('rejects broken references between lessons, students, payers and invoices', () => {
    const lessonRef = validateBackupSemantics(validBackup({ lessons: [validLesson({ studentId: 'missing' })] }));
    expect(lessonRef).toContainEqual(expect.stringContaining('student neexistuje'));

    const studentRef = validateBackupSemantics(validBackup({ students: [validStudent({ payerId: 'missing' })] }));
    expect(studentRef).toContainEqual(expect.stringContaining('výchozí odběratel neexistuje'));

    const payerRef = validateBackupSemantics(validBackup({ payers: [], students: [validStudent({ payerId: null })] }));
    expect(payerRef).toContainEqual(expect.stringContaining('odběratel neexistuje'));

    const invoiceStudentRef = validateBackupSemantics(
      validBackup({ payers: [validPayer()], students: [], lessons: [] }),
    );
    expect(invoiceStudentRef).toContainEqual(expect.stringContaining('student neexistuje'));
  });

  it('rejects invalid lesson hours', () => {
    expect(validateBackupSemantics(validBackup({ lessons: [validLesson({ hours: '0' })] }))).toContainEqual(
      expect.stringContaining('Počet hodin musí být větší než 0'),
    );
    expect(validateBackupSemantics(validBackup({ lessons: [validLesson({ hours: '9' })] }))).toContainEqual(
      expect.stringContaining('nejvýše 8 hodin'),
    );
  });

  it('rejects invalid lesson notes and monthly calculator rows', () => {
    const longNote = validateBackupSemantics(
      validBackup({ lessons: [validLesson({ note: 'x'.repeat(201) })] }),
    );
    expect(longNote.some((message) => message.includes('Poznámka k lekci'))).toBe(true);

    const duplicateMonth = validBackup({
      financeMonths: [validFinanceMonth(), validFinanceMonth()],
    });
    expect(validateBackupSemantics(duplicateMonth)).toContain('Duplicitní měsíc kalkulačky: 2026-12.');
    expect(parseBackupFile(duplicateMonth).ok).toBe(false);

    const mismatched = validBackup({
      financeMonths: [validFinanceMonth({ id: '2026-11', year: 2026, month: 12 })],
    });
    expect(
      validateBackupSemantics(mismatched).some((message) => message.includes('neplatný rok, měsíc')),
    ).toBe(true);
    expect(parseBackupFile(mismatched).ok).toBe(false);

    const negative = validBackup({
      financeMonths: [validFinanceMonth({ personalExpensesHaler: -1 })],
    });
    expect(parseBackupFile(negative).ok).toBe(false);
  });

  it('rejects invalid settings, payers and snapshots', () => {
    const backup = validBackup({
      settings: validSettings({ name: '' }),
      payers: [validPayer({ postalCode: '1' })],
      invoices: [issuedInvoice({ buyer: null, studentName: null })],
    });
    const errors = validateBackupSemantics(backup);
    expect(errors.some((message) => message.startsWith('Nastavení'))).toBe(true);
    expect(errors.some((message) => message.startsWith('Odběratel'))).toBe(true);
    expect(errors.some((message) => message.includes('snapshot odběratele'))).toBe(true);
    expect(errors.some((message) => message.includes('jméno studenta'))).toBe(true);
  });
});
