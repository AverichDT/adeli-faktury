import { expect, type Locator, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { extractPdfText, type ExtractedPdf } from '../helpers/pdf';

export const SUPPLIER = {
  name: 'Mgr. Adéla Nováková',
  street: 'Lipová 12',
  city: 'Brno',
  postalCode: '602 00',
  email: 'adela@example.cz',
  bankAccount: '19-2000145399/0800',
  iban: 'CZ6508000000192000145399',
};

/** Payer (odběratel) – typically a parent paying for lessons. */
export const PAYER = {
  name: 'Jana Nováková',
  street: 'Květinová 5',
  city: 'Praha',
  postalCode: '110 00',
  email: 'jana@example.cz',
};

/** Student whose lessons are taught; paid by PAYER, so the invoice prints „Za studenta“. */
export const STUDENT = {
  name: 'Anna Nováková',
};

export interface PayerInput {
  name: string;
  street: string;
  city: string;
  postalCode: string;
  email?: string;
}

export interface StudentInput {
  name: string;
  note?: string;
  /** Billing details used when the student pays for themselves (`payer: 'self'`). */
  street?: string;
  city?: string;
  postalCode?: string;
  email?: string;
}

export type StudentPayerChoice = 'none' | 'self' | { existing: string } | { other: PayerInput };

/** Today's date in local time as YYYY-MM-DD (same convention as the app). */
export function localToday(): string {
  return toIsoDate(new Date());
}

export function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Adds whole days to a YYYY-MM-DD date using UTC arithmetic (no DST issues). */
export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(
    date.getUTCDate(),
  ).padStart(2, '0')}`;
}

/** Formats YYYY-MM-DD as Czech "D. M. YYYY" (no leading zeros), as used in the UI. */
export function formatCsDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return `${day}. ${month}. ${year}`;
}

/** "2026001" for year 2026 with the default numbering settings. */
export function defaultInvoiceNumber(year: number, sequence: number): string {
  return `${year}${String(sequence).padStart(3, '0')}`;
}

/** Fills the supplier settings form on /nastaveni and optionally saves it. */
export async function fillSupplierSettings(page: Page): Promise<void> {
  await page.locator('#settings-name').fill(SUPPLIER.name);
  await page.locator('#settings-street').fill(SUPPLIER.street);
  await page.locator('#settings-city').fill(SUPPLIER.city);
  await page.locator('#settings-postal-code').fill(SUPPLIER.postalCode);
  await page.locator('#settings-email').fill(SUPPLIER.email);
  await page.locator('#settings-bank-account').fill(SUPPLIER.bankAccount);
  await page.locator('#settings-bank-account').blur();
  await expect(page.locator('#settings-iban')).toHaveValue(SUPPLIER.iban);
}

/** Fresh profile: goes through the first-run redirect and saves the supplier settings. */
export async function completeOnboarding(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page).toHaveURL(/\/nastaveni\?prvni=1$/);
  await expect(page.getByRole('heading', { name: 'Začněme nastavením dodavatele' })).toBeVisible();
  await fillSupplierSettings(page);
  await page.getByRole('button', { name: 'Uložit nastavení' }).click();
  await expect(page).toHaveURL(/\/faktury$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Faktury' })).toBeVisible();
  await expect(page.getByTestId('toast').filter({ hasText: 'Nastavení je uložené' })).toBeVisible();
}

/** Clicks an item in the sidebar navigation. */
export async function navTo(
  page: Page,
  label: 'Faktury' | 'Finance' | 'Výuka' | 'Studenti' | 'Odběratelé' | 'Nastavení',
): Promise<void> {
  await page.locator('.sidebar .nav-link', { hasText: label }).click();
}

/** Creates a payer (odběratel) through the full-page form and returns its id. */
export async function createPayer(page: Page, payer: PayerInput = PAYER): Promise<string> {
  await navTo(page, 'Odběratelé');
  await expect(page).toHaveURL(/\/odberatele$/);
  await page.getByRole('link', { name: 'Nový odběratel' }).click();
  await expect(page).toHaveURL(/\/odberatele\/novy$/);
  await page.locator('#payer-name').fill(payer.name);
  await page.locator('#payer-street').fill(payer.street);
  await page.locator('#payer-city').fill(payer.city);
  await page.locator('#payer-postalCode').fill(payer.postalCode);
  if (payer.email) await page.locator('#payer-email').fill(payer.email);
  await page.getByRole('button', { name: 'Uložit odběratele' }).click();
  await expect(page).toHaveURL(/\/odberatele\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name: payer.name })).toBeVisible();
  const match = page.url().match(/\/odberatele\/([0-9a-f-]{36})$/);
  expect(match, 'URL detailu odběratele má obsahovat jeho id').toBeTruthy();
  return match![1];
}

/**
 * Creates a student through the full-page form and returns the student id.
 * The payer can be omitted (`'none'`), created from the student's own billing
 * details (`'self'`), linked to an existing payer, or created for another person.
 */
export async function createStudent(
  page: Page,
  student: StudentInput,
  payer: StudentPayerChoice = 'none',
): Promise<string> {
  await navTo(page, 'Studenti');
  await expect(page).toHaveURL(/\/studenti$/);
  await page.getByRole('link', { name: 'Nový student' }).click();
  await expect(page).toHaveURL(/\/studenti\/novy$/);
  await page.locator('#student-name').fill(student.name);
  if (student.note) await page.locator('#student-note').fill(student.note);

  const choice = page.locator('#student-payer-choice');
  if (payer === 'none') {
    await choice.selectOption('none');
  } else if (payer === 'self') {
    await choice.selectOption('new:self');
    await expect(page.locator('#student-payer-name')).toHaveValue(student.name);
    await page.locator('#student-payer-street').fill(student.street ?? '');
    await page.locator('#student-payer-city').fill(student.city ?? '');
    await page.locator('#student-payer-postalCode').fill(student.postalCode ?? '');
    if (student.email) await page.locator('#student-payer-email').fill(student.email);
  } else if ('existing' in payer) {
    const value = await choice.locator('option', { hasText: payer.existing }).first().getAttribute('value');
    expect(value, `Odběratel ${payer.existing} musí být v nabídce`).toBeTruthy();
    await choice.selectOption(value!);
  } else {
    const other = payer.other;
    await choice.selectOption('new:other');
    await page.locator('#student-payer-name').fill(other.name);
    await page.locator('#student-payer-street').fill(other.street);
    await page.locator('#student-payer-city').fill(other.city);
    await page.locator('#student-payer-postalCode').fill(other.postalCode);
    if (other.email) await page.locator('#student-payer-email').fill(other.email);
  }

  await page.getByRole('button', { name: 'Uložit studenta' }).click();
  await expect(page).toHaveURL(/\/studenti\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name: student.name })).toBeVisible();
  const match = page.url().match(/\/studenti\/([0-9a-f-]{36})$/);
  expect(match, 'URL detailu studenta má obsahovat jeho id').toBeTruthy();
  return match![1];
}

export interface InvoiceLineInput {
  description: string;
  quantity: string;
  unitPrice: string;
  unit?: string;
}

export interface NewInvoiceOptions {
  /** Student shown in the invoice editor; defaults to STUDENT.name. */
  studentName?: string;
  /** Payer (odběratel); when omitted, the student's default payer stays selected. */
  payerName?: string;
  line?: InvoiceLineInput;
  /** Optional second invoice line (to exercise sums over all lines). */
  secondLine?: InvoiceLineInput;
  issueDate?: string;
  /** Manual due date YYYY-MM-DD; must not be before the issue date. */
  dueDate?: string;
  payment?: 'bank_transfer' | 'cash';
  note?: string;
  variableSymbol?: string;
}

/**
 * Opens the new-invoice editor, selects the student (which prefills their
 * default payer, optionally overridden), fills invoice lines and optionally
 * adjusts dates, payment and note.
 */
export async function fillNewInvoice(page: Page, options: NewInvoiceOptions = {}): Promise<void> {
  const {
    studentName = STUDENT.name,
    payerName,
    line,
    secondLine,
    issueDate,
    dueDate,
    payment = 'bank_transfer',
    note,
    variableSymbol,
  } = options;
  await page.goto('/faktury/nova');
  await expect(page.getByRole('heading', { level: 1, name: 'Vystavit fakturu' })).toBeVisible();

  const studentSelect = page.locator('#invoice-student');
  const studentValue = await studentSelect.locator('option', { hasText: studentName }).first().getAttribute('value');
  expect(studentValue, `Student ${studentName} musí být v nabídce`).toBeTruthy();
  await studentSelect.selectOption(studentValue!);

  if (payerName) {
    const payerSelect = page.locator('#invoice-payer');
    const payerValue = await payerSelect.locator('option', { hasText: payerName }).first().getAttribute('value');
    expect(payerValue, `Odběratel ${payerName} musí být v nabídce`).toBeTruthy();
    await payerSelect.selectOption(payerValue!);
  }

  if (issueDate) {
    await page.locator('#invoice-issue-date').fill(issueDate);
  }
  if (dueDate) {
    await page.locator('#invoice-due-date').fill(dueDate);
  }
  if (payment === 'cash') {
    await page.locator('label.radio-card', { hasText: 'Bez QR platby a platebních údajů' }).click();
    await expect(page.locator('input[name="paymentMethod"][value="cash"]')).toBeChecked();
  } else if (variableSymbol) {
    await page.locator('#invoice-variable-symbol').fill(variableSymbol);
  }

  if (line) {
    await fillInvoiceLine(page, 0, line);
  }
  if (secondLine) {
    await page.getByRole('button', { name: 'Přidat položku' }).click();
    await fillInvoiceLine(page, 1, secondLine);
  }
  if (note) {
    await page.locator('#invoice-note').fill(note);
  }
}

async function fillInvoiceLine(page: Page, index: number, line: InvoiceLineInput): Promise<void> {
  await page.locator(`#line-${index}-description`).fill(line.description);
  await page.locator(`#line-${index}-quantity`).fill(line.quantity);
  if (line.unit) await page.locator(`#line-${index}-unit`).fill(line.unit);
  await page.locator(`#line-${index}-price`).fill(line.unitPrice);
}

/** Clicks "Vystavit fakturu" and confirms the dialog. Waits for the detail page. */
export async function issueCurrentInvoice(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Vystavit fakturu' }).click();
  const dialog = page.locator('dialog.modal[open]');
  await expect(dialog.getByRole('heading', { name: 'Vystavit fakturu?' })).toBeVisible();
  await dialog.getByTestId('confirm-action').click();
  await expect(page).toHaveURL(/\/faktury\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name: /^Faktura č\. / })).toBeVisible();
  const title = await page.getByRole('heading', { level: 1 }).innerText();
  const match = title.match(/Faktura č\.\s+(\S+)/);
  expect(match, `Titulek detailu má obsahovat číslo faktury: ${title}`).toBeTruthy();
  return match![1];
}

/** Downloads a PDF via a "Stáhnout PDF" button (optionally inside a dialog) and extracts its text. */
export async function downloadPdf(
  page: Page,
  buttonName = 'Stáhnout PDF',
  scope?: Locator,
): Promise<{ fileName: string; pdf: ExtractedPdf }> {
  const container = scope ?? page;
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    container.getByRole('button', { name: buttonName, exact: true }).first().click(),
  ]);
  const fileName = download.suggestedFilename();
  const path = await download.path();
  expect(path, 'Stažený soubor musí být dostupný na disku').toBeTruthy();
  const bytes = new Uint8Array(await readFile(path!));
  const pdf = await extractPdfText(bytes);
  return { fileName, pdf };
}

/** Normalizes whitespace (including non-breaking spaces) for text assertions. */
export function normalizeText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}
