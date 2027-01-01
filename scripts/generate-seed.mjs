#!/usr/bin/env node
/**
 * Generátor syntetických dat pro testování aplikace Faktury.
 *
 * Výstupem je platná záloha formátu verze 5, kterou lze načíst v aplikaci přes
 * Nastavení → Obnovit ze zálohy (nebo na úvodní obrazovce). Všechna data jsou
 * smyšlená a deterministická – stejný rok a verze skriptu vytvoří stejný soubor.
 *
 * Použití:
 *   node scripts/generate-seed.mjs                  aktuální rok → seeds/synthetic-faktury-RRRR.json
 *   node scripts/generate-seed.mjs --year 2027      jiný rok
 *   node scripts/generate-seed.mjs --out muj.json   vlastní výstupní soubor
 *   node scripts/generate-seed.mjs --help
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..');
const SEEDS_DIR = path.join(ROOT_DIR, 'seeds');
const APP_VERSION = '2.3.0';

function fail(message) {
  console.error(`Chyba: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const options = { year: new Date().getFullYear(), out: null, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--year' || arg === '-y') options.year = parseYear(argv[++i]);
    else if (arg.startsWith('--year=')) options.year = parseYear(arg.slice('--year='.length));
    else if (arg === '--out' || arg === '-o') options.out = argv[++i];
    else if (arg.startsWith('--out=')) options.out = arg.slice('--out='.length);
    else fail(`Neznámý parametr: ${arg}. Použijte --help pro nápovědu.`);
  }
  return options;
}

function parseYear(raw) {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 2000 || value > 2100) {
    fail(`Neplatný rok: ${raw ?? '(prázdné)'}. Zadejte celé číslo od 2000 do 2100.`);
  }
  return value;
}

function printHelp() {
  console.log(
    [
      'Faktury – generátor syntetického seedu',
      '',
      'Použití:',
      '  node scripts/generate-seed.mjs [--year RRRR] [--out soubor.json]',
      '',
      'Výchozí výstup: seeds/synthetic-faktury-<rok>.json',
      'Seed obsahuje smyšlené odběratele, studenty, lekce, faktury a měsíční kalkulace.',
      'Před načtením seedu si zazálohujte současná data – obnova zálohy je nahradí.',
    ].join('\n'),
  );
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function isoDate(year, month, day) {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

function timestamp(year, month, day, hour = 9, minute = 0) {
  return `${isoDate(year, month, day)}T${pad2(hour)}:${pad2(minute)}:00.000Z`;
}

function decimal(value) {
  return Number(String(value).replace(',', '.'));
}

function lineAmountHaler(quantity, unitPrice) {
  return Math.round(decimal(quantity) * decimal(unitPrice) * 100);
}

function buildSeed(year) {
  const supplier = {
    name: 'Mgr. Adéla Ukázková',
    street: 'Ukázková 12',
    city: 'Brno',
    postalCode: '602 00',
    ico: '12345678',
    dic: '',
    email: 'adela.ukazkova@example.cz',
    phone: '+420 777 123 456',
    bankAccount: '19-2000145399/0800',
    iban: 'CZ6508000000192000145399',
    logoDataUrl: null,
  };

  const settings = {
    ...supplier,
    id: 'supplier',
    defaultDueDays: 7,
    defaultUnit: 'hodina',
    defaultPaymentMethod: 'bank_transfer',
    numberPattern: '{ROK}{PORADI}',
    numberPadding: 3,
    resetNumberingYearly: true,
    nextNumber: 1,
    nextNumberYear: year,
    updatedAt: timestamp(year, 1, 1, 8),
  };

  const payers = [
    {
      id: 'seed-payer-jana',
      name: 'Jana Ukázková',
      street: 'Ukázková 12',
      city: 'Brno',
      postalCode: '602 00',
      ico: '',
      dic: '',
      email: 'jana.ukazkova@example.cz',
      phone: '+420 777 100 101',
      note: 'Syntetická matka Anny a Jakuba.',
      defaultLineDescription: 'Výuka angličtiny – měsíc',
      defaultLineUnitPrice: '400',
      createdAt: timestamp(year, 1, 1, 8),
      updatedAt: timestamp(year, 1, 1, 8),
      archivedAt: null,
    },
    {
      id: 'seed-payer-petr',
      name: 'Petr Svoboda',
      street: 'Svobodova 8',
      city: 'Praha',
      postalCode: '110 00',
      ico: '',
      dic: '',
      email: 'petr.svoboda@example.cz',
      phone: '+420 777 100 102',
      note: 'Syntetický odběratel Tomáše a Kláry.',
      defaultLineDescription: 'Výuka anglického jazyka',
      defaultLineUnitPrice: '380',
      createdAt: timestamp(year, 1, 1, 8),
      updatedAt: timestamp(year, 1, 1, 8),
      archivedAt: null,
    },
    {
      id: 'seed-payer-ema',
      name: 'Ema Svobodová',
      street: 'Slunečná 7',
      city: 'Olomouc',
      postalCode: '779 00',
      ico: '',
      dic: '',
      email: 'ema.svobodova@example.cz',
      phone: '+420 777 100 103',
      note: 'Syntetická studentka, která hradí sama.',
      defaultLineDescription: 'Individuální výuka angličtiny',
      defaultLineUnitPrice: '450',
      createdAt: timestamp(year, 1, 1, 8),
      updatedAt: timestamp(year, 1, 1, 8),
      archivedAt: null,
    },
  ];

  const payersById = new Map(payers.map((payer) => [payer.id, payer]));

  const students = [
    {
      id: 'seed-student-anna',
      name: 'Anna Ukázková',
      note: 'Syntetická pravidelná studentka.',
      email: 'anna.ukazkova@example.cz',
      birthday: '2010-05-12',
      status: 'regular',
      endedAt: null,
      payerId: 'seed-payer-jana',
      createdAt: timestamp(year, 1, 1, 8),
      updatedAt: timestamp(year, 1, 1, 8),
    },
    {
      id: 'seed-student-jakub',
      name: 'Jakub Novák',
      note: 'Syntetický nepravidelný student.',
      email: 'jakub.novak@example.cz',
      birthday: '2008-11-03',
      status: 'irregular',
      endedAt: null,
      payerId: 'seed-payer-jana',
      createdAt: timestamp(year, 1, 1, 8),
      updatedAt: timestamp(year, 1, 1, 8),
    },
    {
      id: 'seed-student-ema',
      name: 'Ema Svobodová',
      note: 'Syntetická studentka hradící sama.',
      email: 'ema.svobodova@example.cz',
      birthday: '1998-04-21',
      status: 'regular',
      endedAt: null,
      payerId: 'seed-payer-ema',
      createdAt: timestamp(year, 1, 1, 8),
      updatedAt: timestamp(year, 1, 1, 8),
    },
    {
      id: 'seed-student-tomas',
      name: 'Tomáš Dvořák',
      note: 'Syntetický student na pauze – hodiny jsou přečerpané.',
      email: 'tomas.dvorak@example.cz',
      birthday: '2009-09-17',
      status: 'paused',
      endedAt: null,
      payerId: 'seed-payer-petr',
      createdAt: timestamp(year, 1, 1, 8),
      updatedAt: timestamp(year, 1, 1, 8),
    },
    {
      id: 'seed-student-klara',
      name: 'Klára Pokorná',
      note: 'Syntetická ukončená studentka s historií.',
      email: 'klara.pokorna@example.cz',
      birthday: '2007-02-08',
      status: 'ended',
      endedAt: timestamp(year, 6, 30, 18),
      payerId: 'seed-payer-petr',
      createdAt: timestamp(year, 1, 1, 8),
      updatedAt: timestamp(year, 6, 30, 18),
    },
  ];

  const studentsById = new Map(students.map((student) => [student.id, student]));

  function buySnapshot(payer) {
    return {
      name: payer.name,
      street: payer.street,
      city: payer.city,
      postalCode: payer.postalCode,
      ico: payer.ico,
      dic: payer.dic,
      email: payer.email,
      phone: payer.phone,
    };
  }

  function supplierSnapshot() {
    return {
      name: supplier.name,
      street: supplier.street,
      city: supplier.city,
      postalCode: supplier.postalCode,
      ico: supplier.ico,
      dic: supplier.dic,
      email: supplier.email,
      phone: supplier.phone,
      bankAccount: supplier.bankAccount,
      iban: supplier.iban,
      logoDataUrl: supplier.logoDataUrl,
    };
  }

  const counters = new Map();
  function nextNumber(numberYear) {
    const next = (counters.get(numberYear) ?? 0) + 1;
    counters.set(numberYear, next);
    return `${numberYear}${String(next).padStart(3, '0')}`;
  }

  const invoices = [];
  let invoiceSequence = 0;

  function addInvoice({
    id,
    number,
    status,
    issueDate,
    dueDate,
    studentId,
    payerId,
    lines,
    paymentMethod = 'bank_transfer',
    note = '',
    sentAt = null,
    reminderSentAt = null,
    paidAt = null,
    voidedAt = null,
    voidReason = '',
  }) {
    invoiceSequence += 1;
    const student = studentsById.get(studentId);
    const payer = payersById.get(payerId);
    if (!student || !payer) throw new Error('Seed odkazuje na neexistujícího studenta nebo odběratele.');
    const preparedLines = lines.map((item, index) => ({
      id: `seed-line-${String(invoiceSequence).padStart(3, '0')}-${index + 1}`,
      description: item.description,
      quantity: item.quantity,
      unit: item.unit ?? 'hodina',
      unitPrice: item.unitPrice,
    }));
    const totalHaler = preparedLines.reduce(
      (total, item) => total + lineAmountHaler(item.quantity, item.unitPrice),
      0,
    );
    const isDraft = status === 'draft';
    const issuedAt = isDraft ? null : timestamp(...issueDate);
    const createdAt = isDraft ? issuedAt ?? timestamp(...issueDate) : issuedAt;
    const updatedAt = paidAt ?? voidedAt ?? issuedAt ?? createdAt;
    invoices.push({
      id,
      status,
      number: isDraft ? null : number,
      payerId,
      studentId,
      studentName: isDraft ? null : student.name,
      supplier: isDraft ? null : supplierSnapshot(),
      buyer: isDraft ? null : buySnapshot(payer),
      issueDate: isoDate(...issueDate),
      dueDate: isoDate(...dueDate),
      dueDateIsManual: true,
      paymentMethod,
      variableSymbol: isDraft || paymentMethod === 'cash' ? '' : number,
      lines: preparedLines,
      note,
      totalHaler: isDraft ? null : totalHaler,
      createdAt,
      updatedAt,
      issuedAt,
      sentAt,
      reminderSentAt,
      paidAt,
      voidedAt,
      voidReason,
    });
  }

  function addFinal({
    id,
    numberYear = year,
    status = 'issued',
    issueDate,
    dueDate,
    studentId,
    payerId,
    lines,
    paymentMethod = 'bank_transfer',
    note = '',
    voidDate = null,
    voidReason = '',
  }) {
    const number = nextNumber(numberYear);
    const dueIso = isoDate(...dueDate);
    const sentAt =
      status === 'issued' || status === 'paid' ? timestamp(...issueDate, 10, 30) : null;
    const reminderSentAt = id === 'seed-invoice-002' ? timestamp(...dueDate, 12) : null;
    addInvoice({
      id,
      number,
      status,
      issueDate,
      dueDate,
      studentId,
      payerId,
      lines,
      paymentMethod,
      note,
      sentAt,
      reminderSentAt,
      paidAt: status === 'paid' ? `${dueIso}T10:15:00.000Z` : null,
      voidedAt: status === 'voided' && voidDate ? timestamp(...voidDate, 12) : null,
      voidReason,
    });
  }

  /* Předchozí rok, splatnost v lednu roku Y → patří do ledna Y. */
  addFinal({
    id: 'seed-invoice-prev-001',
    numberYear: year - 1,
    status: 'paid',
    issueDate: [year - 1, 12, 22],
    dueDate: [year, 1, 5],
    studentId: 'seed-student-anna',
    payerId: 'seed-payer-jana',
    lines: [{ description: 'Výuka angličtiny – prosinec', quantity: '4', unitPrice: '350' }],
  });

  /* Leden Y */
  addFinal({
    id: 'seed-invoice-001',
    status: 'paid',
    issueDate: [year, 1, 5],
    dueDate: [year, 1, 15],
    studentId: 'seed-student-anna',
    payerId: 'seed-payer-jana',
    lines: [{ description: 'Výuka angličtiny – leden', quantity: '4', unitPrice: '400' }],
  });

  /* Únor Y */
  addFinal({
    id: 'seed-invoice-002',
    issueDate: [year, 1, 20],
    dueDate: [year, 2, 10],
    studentId: 'seed-student-jakub',
    payerId: 'seed-payer-jana',
    lines: [{ description: 'Výuka angličtiny – Jakub', quantity: '4', unitPrice: '400' }],
  });
  addFinal({
    id: 'seed-invoice-003',
    status: 'paid',
    issueDate: [year, 2, 1],
    dueDate: [year, 2, 20],
    studentId: 'seed-student-ema',
    payerId: 'seed-payer-ema',
    lines: [{ description: 'Individuální výuka – únor', quantity: '3', unitPrice: '450' }],
  });

  /* Březen Y – dva řádky na faktuře */
  addFinal({
    id: 'seed-invoice-004',
    issueDate: [year, 2, 25],
    dueDate: [year, 3, 10],
    studentId: 'seed-student-anna',
    payerId: 'seed-payer-jana',
    lines: [
      { description: 'Výuka angličtiny – březen', quantity: '4', unitPrice: '400' },
      { description: 'Konverzace navíc', quantity: '1.5', unitPrice: '450' },
    ],
  });
  addFinal({
    id: 'seed-invoice-005',
    status: 'paid',
    issueDate: [year, 3, 15],
    dueDate: [year, 3, 25],
    studentId: 'seed-student-tomas',
    payerId: 'seed-payer-petr',
    lines: [{ description: 'Výuka anglického jazyka', quantity: '3', unitPrice: '380' }],
  });

  /* Duben Y */
  addFinal({
    id: 'seed-invoice-006',
    status: 'paid',
    issueDate: [year, 4, 2],
    dueDate: [year, 4, 12],
    studentId: 'seed-student-klara',
    payerId: 'seed-payer-petr',
    lines: [{ description: 'Výuka anglického jazyka', quantity: '2', unitPrice: '380' }],
  });

  /* Květen Y */
  addFinal({
    id: 'seed-invoice-007',
    issueDate: [year, 4, 20],
    dueDate: [year, 5, 5],
    studentId: 'seed-student-jakub',
    payerId: 'seed-payer-jana',
    lines: [{ description: 'Výuka angličtiny – Jakub', quantity: '4', unitPrice: '400' }],
  });
  addFinal({
    id: 'seed-invoice-008',
    status: 'paid',
    issueDate: [year, 5, 2],
    dueDate: [year, 5, 15],
    studentId: 'seed-student-ema',
    payerId: 'seed-payer-ema',
    lines: [{ description: 'Individuální výuka – květen', quantity: '3', unitPrice: '450' }],
  });

  /* Červen Y */
  addFinal({
    id: 'seed-invoice-009',
    status: 'paid',
    issueDate: [year, 5, 25],
    dueDate: [year, 6, 10],
    studentId: 'seed-student-anna',
    payerId: 'seed-payer-jana',
    lines: [{ description: 'Výuka angličtiny – červen', quantity: '5', unitPrice: '400' }],
  });
  addFinal({
    id: 'seed-invoice-010',
    issueDate: [year, 6, 1],
    dueDate: [year, 6, 15],
    studentId: 'seed-student-tomas',
    payerId: 'seed-payer-petr',
    lines: [{ description: 'Výuka anglického jazyka', quantity: '4', unitPrice: '380' }],
  });

  /* Červenec Y */
  addFinal({
    id: 'seed-invoice-011',
    status: 'paid',
    issueDate: [year, 6, 20],
    dueDate: [year, 7, 5],
    studentId: 'seed-student-klara',
    payerId: 'seed-payer-petr',
    lines: [{ description: 'Výuka anglického jazyka', quantity: '2', unitPrice: '380' }],
  });

  /* Srpen Y – Jakubova faktura je hotovostní */
  addFinal({
    id: 'seed-invoice-012',
    issueDate: [year, 7, 18],
    dueDate: [year, 8, 5],
    studentId: 'seed-student-jakub',
    payerId: 'seed-payer-jana',
    lines: [{ description: 'Výuka angličtiny – Jakub', quantity: '4', unitPrice: '400' }],
    paymentMethod: 'cash',
    note: 'Syntetická hotovostní faktura.',
  });
  addFinal({
    id: 'seed-invoice-013',
    status: 'paid',
    issueDate: [year, 8, 1],
    dueDate: [year, 8, 15],
    studentId: 'seed-student-ema',
    payerId: 'seed-payer-ema',
    lines: [{ description: 'Individuální výuka – srpen', quantity: '3', unitPrice: '450' }],
  });

  /* Září Y */
  addFinal({
    id: 'seed-invoice-014',
    status: 'paid',
    issueDate: [year, 8, 25],
    dueDate: [year, 9, 10],
    studentId: 'seed-student-anna',
    payerId: 'seed-payer-jana',
    lines: [{ description: 'Výuka angličtiny – září', quantity: '5', unitPrice: '400' }],
  });
  addFinal({
    id: 'seed-invoice-015',
    issueDate: [year, 9, 5],
    dueDate: [year, 9, 20],
    studentId: 'seed-student-tomas',
    payerId: 'seed-payer-petr',
    lines: [{ description: 'Výuka anglického jazyka', quantity: '3', unitPrice: '380' }],
  });

  /* Říjen Y – stornovaná faktura se do přehledu nepočítá. */
  addFinal({
    id: 'seed-invoice-016',
    status: 'voided',
    issueDate: [year, 9, 25],
    dueDate: [year, 10, 10],
    studentId: 'seed-student-anna',
    payerId: 'seed-payer-jana',
    lines: [{ description: 'Stornovaná výuka – říjen', quantity: '4', unitPrice: '400' }],
    voidDate: [year, 10, 5],
    voidReason: 'Syntetické storno pro ověření přehledu.',
  });
  addFinal({
    id: 'seed-invoice-017',
    issueDate: [year, 10, 1],
    dueDate: [year, 10, 15],
    studentId: 'seed-student-ema',
    payerId: 'seed-payer-ema',
    lines: [{ description: 'Individuální výuka – říjen', quantity: '3', unitPrice: '450' }],
  });

  /* Listopad Y */
  addFinal({
    id: 'seed-invoice-018',
    issueDate: [year, 10, 20],
    dueDate: [year, 11, 5],
    studentId: 'seed-student-jakub',
    payerId: 'seed-payer-jana',
    lines: [{ description: 'Výuka angličtiny – Jakub', quantity: '4', unitPrice: '400' }],
  });
  addFinal({
    id: 'seed-invoice-019',
    status: 'paid',
    issueDate: [year, 11, 2],
    dueDate: [year, 11, 15],
    studentId: 'seed-student-tomas',
    payerId: 'seed-payer-petr',
    lines: [{ description: 'Výuka anglického jazyka', quantity: '3', unitPrice: '380' }],
  });

  /* Prosinec Y */
  addFinal({
    id: 'seed-invoice-020',
    status: 'paid',
    issueDate: [year, 11, 25],
    dueDate: [year, 12, 10],
    studentId: 'seed-student-anna',
    payerId: 'seed-payer-jana',
    lines: [{ description: 'Výuka angličtiny – prosinec', quantity: '5', unitPrice: '400' }],
  });
  addFinal({
    id: 'seed-invoice-021',
    issueDate: [year, 12, 1],
    dueDate: [year, 12, 15],
    studentId: 'seed-student-ema',
    payerId: 'seed-payer-ema',
    lines: [{ description: 'Individuální výuka – prosinec', quantity: '3', unitPrice: '450' }],
  });

  /* Koncept se do přehledu nepočítá a nemá číslo. */
  addInvoice({
    id: 'seed-invoice-draft-001',
    number: null,
    status: 'draft',
    issueDate: [year, 12, 20],
    dueDate: [year, 12, 27],
    studentId: 'seed-student-anna',
    payerId: 'seed-payer-jana',
    lines: [{ description: 'Výuka angličtiny – koncept', quantity: '4', unitPrice: '400' }],
    note: 'Syntetický koncept pro ověření přehledu.',
  });

  /* Faktura s splatností v lednu následujícího roku → patří do roku Y+1. */
  addFinal({
    id: 'seed-invoice-022',
    issueDate: [year, 12, 28],
    dueDate: [year + 1, 1, 5],
    studentId: 'seed-student-anna',
    payerId: 'seed-payer-jana',
    lines: [{ description: 'Výuka angličtiny – leden', quantity: '4', unitPrice: '400' }],
  });

  settings.nextNumber = (counters.get(year) ?? 0) + 1;
  settings.nextNumberYear = year;

  /* Lekce – celkem 46 záznamů, část s poznámkou, část bez. */
  const lessons = [];
  let lessonSequence = 0;

  function addLesson(studentId, month, day, hours, note = '') {
    lessonSequence += 1;
    lessons.push({
      id: `seed-lesson-${String(lessonSequence).padStart(3, '0')}`,
      studentId,
      taughtAt: `${isoDate(year, month, day)}T16:00:00.000Z`,
      hours,
      note,
    });
  }

  const annaLessons = [
    [1, 8, '1', 'Opakování přítomného času'],
    [1, 15, '1.5', 'Nepravidelná slovesa – procvičovat'],
    [1, 22, '1', ''],
    [2, 5, '1', 'Konverzace – rodina'],
    [2, 19, '1.5', 'Příprava na test'],
    [3, 5, '1', ''],
    [3, 19, '1', 'Poslech – cestování'],
    [4, 9, '1', ''],
    [5, 7, '1', 'Krátká pohádka a čtení'],
    [6, 11, '1.5', 'Opakování před prázdninami'],
    [9, 10, '1', 'Nový školní rok – představení'],
    [11, 12, '1', 'Vánoční konverzace'],
  ];
  for (const [month, day, hours, note] of annaLessons) {
    addLesson('seed-student-anna', month, day, hours, note);
  }

  const jakubLessons = [
    [1, 14, '1', ''],
    [2, 11, '1', 'Procvičování slovíček'],
    [3, 18, '1', ''],
    [4, 15, '1.5', 'Minulý čas – úvod'],
    [5, 20, '1', ''],
    [9, 16, '1', ''],
    [10, 21, '1', ''],
    [11, 18, '1', 'Příprava na test'],
  ];
  for (const [month, day, hours, note] of jakubLessons) {
    addLesson('seed-student-jakub', month, day, hours, note);
  }

  const emaLessons = [
    [1, 12, '1', 'Individuální konverzace'],
    [2, 9, '1', ''],
    [3, 16, '1.5', 'Prezentace – moje město'],
    [4, 13, '1', ''],
    [5, 18, '1', 'Cestování'],
    [9, 8, '1', ''],
    [10, 13, '1', 'Poslech s porozuměním'],
    [11, 10, '1', ''],
    [12, 8, '1.5', 'Shrnutí roku'],
  ];
  for (const [month, day, hours, note] of emaLessons) {
    addLesson('seed-student-ema', month, day, hours, note);
  }

  const tomasLessons = [
    [1, 9, '1', ''],
    [1, 29, '1', ''],
    [2, 12, '1', ''],
    [2, 26, '1', 'Slovíčka – škola'],
    [3, 12, '1', ''],
    [3, 26, '1', ''],
    [4, 16, '1', ''],
    [5, 14, '1', ''],
    [6, 4, '1', ''],
    [9, 17, '1', ''],
    [10, 15, '1', ''],
    [10, 29, '1', ''],
    [11, 19, '1', ''],
    [12, 3, '1', ''],
  ];
  for (const [month, day, hours, note] of tomasLessons) {
    addLesson('seed-student-tomas', month, day, hours, note);
  }

  const klaraLessons = [
    [1, 10, '1', ''],
    [3, 14, '1', 'Opakování slovíček'],
    [5, 16, '1', ''],
  ];
  for (const [month, day, hours, note] of klaraLessons) {
    addLesson('seed-student-klara', month, day, hours, note);
  }

  /* Uložené kalkulace: únor a březen záporné, září kladné, listopad mírně záporný. */
  const financeMonths = [
    {
      id: `${year}-02`,
      year,
      month: 2,
      mandatoryPaymentsHaler: 300000,
      personalExpensesHaler: 200000,
      updatedAt: timestamp(year, 2, 28, 18),
    },
    {
      id: `${year}-03`,
      year,
      month: 3,
      mandatoryPaymentsHaler: 600000,
      personalExpensesHaler: 700000,
      updatedAt: timestamp(year, 3, 31, 18),
    },
    {
      id: `${year}-09`,
      year,
      month: 9,
      mandatoryPaymentsHaler: 150000,
      personalExpensesHaler: 100000,
      updatedAt: timestamp(year, 9, 30, 18),
    },
    {
      id: `${year}-11`,
      year,
      month: 11,
      mandatoryPaymentsHaler: 280000,
      personalExpensesHaler: 0,
      updatedAt: timestamp(year, 11, 30, 18),
    },
  ];

  return {
    format: 'adeli-faktura-backup',
    version: 5,
    exportedAt: timestamp(year, 12, 31, 12),
    appVersion: APP_VERSION,
    data: {
      settings,
      payers,
      students,
      lessons,
      invoices,
      financeMonths,
      // Záměrně starší než 30 dní, aby landing page ukázala upozornění na zálohu.
      meta: { lastBackupAt: timestamp(year, 11, 15, 10) },
    },
  };
}

const options = parseArgs(process.argv.slice(2));
if (options.help) {
  printHelp();
  process.exit(0);
}

const outputPath = options.out
  ? path.resolve(process.cwd(), options.out)
  : path.join(SEEDS_DIR, `synthetic-faktury-${options.year}.json`);

const seed = buildSeed(options.year);
mkdirSync(path.dirname(outputPath), { recursive: true });
writeFileSync(outputPath, `${JSON.stringify(seed, null, 2)}\n`, 'utf8');

console.log(`Syntetický seed pro rok ${options.year} byl uložen do:`);
console.log(`  ${outputPath}`);
console.log(
  `Odběratelé: ${seed.data.payers.length}, studenti: ${seed.data.students.length}, lekce: ${seed.data.lessons.length}, faktury: ${seed.data.invoices.length}, kalkulace: ${seed.data.financeMonths.length}`,
);
console.log('Načtěte ho v aplikaci přes Nastavení → Obnovit ze zálohy (předtím si zazálohujte současná data).');
