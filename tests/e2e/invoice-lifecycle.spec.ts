import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
  PAYER,
  STUDENT,
  SUPPLIER,
  addDays,
  completeOnboarding,
  createPayer,
  createStudent,
  defaultInvoiceNumber,
  downloadPdf,
  fillNewInvoice,
  formatCsDate,
  issueCurrentInvoice,
  localToday,
  navTo,
  normalizeText,
} from './helpers';

/**
 * Hlavní scénář "Done means": nastavení → odběratel + student → faktura → PDF
 * s QR a studentem → e-mail → storno → podobná faktura → záloha v2 → obnova
 * v čistém profilu.
 */
test('životní cyklus faktury: nastavení, vystavení, PDF, storno, podobná faktura, záloha a obnova', async ({
  page,
  browser,
}, testInfo) => {
  const year = new Date().getFullYear();
  const firstNumber = defaultInvoiceNumber(year, 1);
  const secondNumber = defaultInvoiceNumber(year, 2);

  /* 1. První spuštění ------------------------------------------------------ */
  await completeOnboarding(page);
  await expect(page.getByRole('heading', { name: 'Zatím žádné faktury' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Vystavit první fakturu' })).toBeVisible();

  /* 2. Odběratel a student -------------------------------------------------- */
  await createPayer(page, PAYER);
  await expect(page.getByText('Zatím žádné faktury')).toBeVisible();

  await createStudent(page, { name: STUDENT.name, note: 'Pondělky a čtvrtky.' }, { existing: PAYER.name });
  await expect(page.getByText('Výchozí odběratel: Jana Nováková')).toBeVisible();
  await expect(page.getByText('Pondělky a čtvrtky.')).toBeVisible();

  await navTo(page, 'Studenti');
  await expect(page).toHaveURL(/\/studenti$/);
  await expect(page.locator('.customer-row')).toHaveCount(1);
  await expect(page.locator('.customer-row')).toContainText(STUDENT.name);
  await expect(page.locator('.customer-row')).toContainText('Odběratel: Jana Nováková');

  await navTo(page, 'Odběratelé');
  await expect(page).toHaveURL(/\/odberatele$/);
  await expect(page.locator('.customer-row')).toHaveCount(1);
  await expect(page.locator('.customer-row')).toContainText(PAYER.name);
  await expect(page.locator('.customer-row')).toContainText('Květinová 5, 110 00 Praha');
  await expect(page.locator('.customer-row')).toContainText(PAYER.email);

  /* 3. Koncept a náhled PDF ------------------------------------------------ */
  // Pevné datum vystavení, ať je scénář nezávislý na dni, kdy test běží.
  const issueDate = `${year}-11-15`;
  const dueDate = addDays(issueDate, 7);

  await fillNewInvoice(page, {
    issueDate,
    note: 'Děkujeme za včasnou úhradu.',
    line: { description: 'Výuka angličtiny – listopad 2026', quantity: '8', unitPrice: '350' },
  });
  // Student se vybral a jeho výchozí odběratel se předvyplnil.
  await expect(page.locator('#invoice-student option:checked')).toContainText(STUDENT.name);
  await expect(page.locator('#invoice-payer option:checked')).toContainText(PAYER.name);
  await expect(page.locator('.selected-customer')).toContainText('Za studenta: Anna Nováková');
  await expect(page.locator('#invoice-due-date')).toHaveValue(dueDate);
  await expect(page.locator('#invoice-supply-date')).toHaveCount(0);
  await expect(page.getByTestId('invoice-line-amount-0')).toHaveText('2 800,00 Kč');
  await expect(page.getByTestId('summary-total')).toHaveText('2 800,00 Kč');
  await expect(page.getByTestId('editor-number-preview')).toHaveText(firstNumber);

  await page.getByRole('button', { name: 'Náhled PDF' }).click();
  const previewDialog = page.locator('dialog.modal[open]');
  await expect(previewDialog.getByRole('heading', { name: 'Náhled konceptu faktury' })).toBeVisible();
  await expect(previewDialog.getByTestId('pdf-preview').locator('iframe.pdf-frame')).toBeVisible();
  const draft = await downloadPdf(page, 'Stáhnout PDF', previewDialog);
  expect(draft.fileName).toBe('Faktura-koncept.pdf');
  const draftText = normalizeText(draft.pdf.text);
  expect(draftText).toContain('KONCEPT');
  expect(draftText).toContain('QR platba se zobrazí po vystavení');
  expect(draftText).toContain(SUPPLIER.name);
  expect(draftText).toContain(PAYER.name);
  expect(draftText).toContain('Za studenta: Anna Nováková');
  expect(draftText).not.toContain('STORNOVÁNO');
  expect(draftText).not.toContain('QR PLATBA');
  await previewDialog.locator('.modal-foot').getByRole('button', { name: 'Zavřít' }).click();
  await expect(page.locator('dialog.modal[open]')).toHaveCount(0);

  /* 4. Vystavení a přidělení čísla ---------------------------------------- */
  await page.getByRole('button', { name: 'Vystavit fakturu' }).click();
  const issueDialog = page.locator('dialog.modal[open]');
  await expect(issueDialog.getByRole('heading', { name: 'Vystavit fakturu?' })).toBeVisible();
  await expect(issueDialog).toContainText(`Faktura dostane číslo ${firstNumber}`);
  await issueDialog.getByTestId('confirm-action').click();
  await expect(page).toHaveURL(/\/faktury\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Faktura č. ${firstNumber}`);
  await expect(page.locator('.title-line .badge')).toHaveText('Vystavená');
  const issuedDetailUrl = page.url();

  /* 5. PDF vystavené faktury: česká diakritika, částky, QR, student -------- */
  const downloadButton = page.getByRole('button', { name: 'Stáhnout PDF', exact: true }).first();
  await expect(downloadButton).toBeEnabled();
  const issued = await downloadPdf(page, 'Stáhnout PDF');
  expect(issued.fileName).toBe(`Faktura-${firstNumber}.pdf`);
  const issuedText = normalizeText(issued.pdf.text);
  expect(issued.pdf.numPages).toBe(1);
  expect(issuedText).toContain('FAKTURA');
  expect(issuedText).toContain(firstNumber);
  expect(issuedText).toContain(SUPPLIER.name);
  expect(issuedText).toContain('Lipová 12');
  expect(issuedText).toContain('602 00 Brno');
  expect(issuedText).toContain(PAYER.name);
  expect(issuedText).toContain('Květinová 5');
  expect(issuedText).toContain('110 00 Praha');
  // Student se tiskne pod odběratele, protože se jména liší.
  expect(issuedText).toContain('Za studenta: Anna Nováková');
  expect(issuedText).toContain(`DATUM VYSTAVENÍ ${formatCsDate(issueDate)}`);
  expect(issuedText).toContain(`DATUM SPLATNOSTI ${formatCsDate(dueDate)}`);
  expect(issuedText).toContain('Výuka angličtiny – listopad 2026');
  expect(issuedText).toContain('2 800,00 Kč');
  expect(issuedText).toContain('Fyzická osoba zapsaná v živnostenském rejstříku. Neplátce DPH.');
  expect(issuedText).not.toContain('Dodavatel není plátcem DPH.');
  expect(issuedText).toContain(`Vystavil: ${SUPPLIER.name}`);
  expect(issuedText).not.toContain('Strana');
  expect(issuedText).not.toContain('USKUTEČNĚNÍ PLNĚNÍ');
  expect(issuedText).not.toContain('JEDNOTKA');
  expect(issuedText).toContain(SUPPLIER.bankAccount);
  expect(issuedText).toContain(SUPPLIER.iban);
  expect(issuedText).toContain(`Variabilní symbol ${firstNumber}`);
  expect(issuedText).toContain('QR PLATBA');
  expect(issuedText).not.toContain('STORNOVÁNO');
  expect(issuedText).not.toContain('KONCEPT');
  expect(issuedText).not.toContain('Daňový doklad');

  // Detail faktury zobrazuje studenta i odběratele.
  await expect(page.locator('.detail-aside')).toContainText(STUDENT.name);
  await expect(page.locator('.detail-aside')).toContainText(PAYER.name);

  /* 6. E-mailová šablona – odeslání pouze přes Gmail ----------------------- */
  await page.getByRole('button', { name: 'E-mail', exact: true }).click();
  const emailDialog = page.locator('dialog.modal[open]');
  await expect(emailDialog.getByRole('heading', { name: `E-mail k faktuře č. ${firstNumber}` })).toBeVisible();
  await expect(emailDialog.getByTestId('email-to')).toHaveText(PAYER.email);
  await expect(emailDialog.getByTestId('email-subject')).toHaveText(
    `Lekce angličtiny - Faktura č. ${firstNumber}`,
  );
  await expect(emailDialog.getByTestId('email-body')).toContainText('Krásný den,');
  await expect(emailDialog.getByTestId('email-body')).toContainText(
    `v příloze zasílám fakturu č. ${firstNumber} na částku 2 800,00 Kč splatnou dne`,
  );
  await expect(emailDialog.getByTestId('email-body')).not.toContainText('@');
  await expect(emailDialog.getByText('Odeslání přes Gmail', { exact: true })).toBeVisible();
  await expect(emailDialog.getByTestId('email-gmail-send')).toBeEnabled();
  await expect(emailDialog.getByText('Otevřít e-mailového klienta')).toHaveCount(0);
  await expect(emailDialog.getByTestId('email-mailto-link')).toHaveCount(0);
  await emailDialog.locator('.modal-foot').getByRole('button', { name: 'Zavřít' }).click();
  await expect(page.locator('dialog.modal[open]')).toHaveCount(0);

  /* 7. Storno: číslo zůstává, PDF bez QR, vodoznak STORNOVÁNO -------------- */
  await page.getByRole('button', { name: 'Stornovat fakturu' }).click();
  const voidDialog = page.locator('dialog.modal[open]');
  await expect(voidDialog.getByRole('heading', { name: 'Stornovat fakturu?' })).toBeVisible();
  await voidDialog.locator('#void-reason').fill('Vystavena omylem');
  await voidDialog.getByTestId('confirm-action').click();
  await expect(page.locator('dialog.modal[open]')).toHaveCount(0);
  await expect(page.locator('.title-line .badge')).toHaveText('Stornovaná');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Faktura č. ${firstNumber}`);
  const voidedAlert = page.locator('.alert-warning');
  await expect(voidedAlert).toContainText('Tato faktura je stornovaná a neplatná');
  await expect(voidedAlert).toContainText(firstNumber);
  await expect(voidedAlert).toContainText('Vystavena omylem');
  await expect(page.getByRole('button', { name: 'E-mail', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Stornovat fakturu' })).toHaveCount(0);

  await expect(downloadButton).toBeEnabled();
  const voided = await downloadPdf(page, 'Stáhnout PDF');
  expect(voided.fileName).toBe(`Faktura-${firstNumber}.pdf`);
  const voidedText = normalizeText(voided.pdf.text);
  expect(voidedText).toContain(firstNumber);
  expect(voidedText).toContain('STORNOVÁNO');
  expect(voidedText).toContain('Faktura je stornovaná a neplatná.');
  expect(voidedText).toContain('U stornované faktury neprovádějte úhradu.');
  expect(voidedText).toContain('Fyzická osoba zapsaná v živnostenském rejstříku. Neplátce DPH.');
  expect(voidedText).not.toContain('Dodavatel není plátcem DPH.');
  expect(voidedText).toContain(`Vystavil: ${SUPPLIER.name}`);
  expect(voidedText).toContain('Za studenta: Anna Nováková');
  expect(voidedText).not.toContain('QR PLATBA');
  expect(voidedText).not.toContain('Vystavena omylem');

  /* 8. Podobná faktura: nový koncept, nové číslo, dnešní data -------------- */
  await page.getByRole('button', { name: 'Vytvořit podobnou fakturu' }).click();
  await expect(page).toHaveURL(/\/faktury\/[0-9a-f-]{36}\/upravit$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Upravit koncept' })).toBeVisible();
  await expect(page.getByTestId('editor-number-preview')).toHaveText(secondNumber);
  await expect(page.locator('#invoice-student option:checked')).toContainText(STUDENT.name);
  await expect(page.locator('#invoice-payer option:checked')).toContainText(PAYER.name);
  await expect(page.locator('#invoice-issue-date')).toHaveValue(localToday());
  await expect(page.locator('#invoice-due-date')).toHaveValue(addDays(localToday(), 7));
  await expect(page.locator('#invoice-supply-date')).toHaveCount(0);
  await expect(page.locator('#invoice-variable-symbol')).toHaveValue('');
  await expect(page.locator('#line-0-description')).toHaveValue('Výuka angličtiny – listopad 2026');
  await expect(page.getByTestId('summary-total')).toHaveText('2 800,00 Kč');

  /* 9. Druhá faktura dostane následující jedinečné číslo -------------------- */
  const secondIssuedNumber = await issueCurrentInvoice(page);
  expect(secondIssuedNumber).toBe(secondNumber);
  await expect(page.locator('.title-line .badge')).toHaveText('Vystavená');
  await expect(downloadButton).toBeEnabled();
  const second = await downloadPdf(page, 'Stáhnout PDF');
  expect(second.fileName).toBe(`Faktura-${secondNumber}.pdf`);
  const secondText = normalizeText(second.pdf.text);
  expect(secondText).toContain(secondNumber);
  expect(secondText).toContain('QR PLATBA');
  expect(secondText).toContain('Za studenta: Anna Nováková');
  expect(secondText).not.toContain('STORNOVÁNO');

  /* 10. Archiv: filtr podle stavu, hledání a historie ----------------------- */
  await navTo(page, 'Faktury');
  await expect(page).toHaveURL(/\/faktury$/);
  const rows = page.locator('.invoice-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText(secondNumber);
  await expect(rows.nth(0)).toContainText(STUDENT.name);
  await expect(rows.nth(0)).toContainText('Odběratel: Jana Nováková');
  await expect(rows.nth(0)).toContainText('Vystavená');
  await expect(rows.nth(1)).toContainText(firstNumber);
  await expect(rows.nth(1)).toContainText('Stornovaná');

  await page.locator('.filter-tab', { hasText: 'Stornované' }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(firstNumber);
  await page.locator('.filter-tab', { hasText: 'Vystavené' }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(secondNumber);
  await page.locator('.filter-tab', { hasText: 'Koncepty' }).click();
  await expect(rows).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Žádná faktura neodpovídá filtru' })).toBeVisible();
  await page.locator('.filter-tab', { hasText: 'Vše' }).click();
  await expect(rows).toHaveCount(2);

  // Hledání podle čísla
  await page.locator('#invoices-search').fill(firstNumber);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText(firstNumber);
  // Hledání podle studenta i odběratele
  await page.locator('#invoices-search').fill('Jana Nováková');
  await expect(rows).toHaveCount(2);
  await page.locator('#invoices-search').fill('');
  await expect(rows).toHaveCount(2);

  // Historie studenta
  await navTo(page, 'Studenti');
  await page.locator('.customer-name-link', { hasText: STUDENT.name }).click();
  await expect(page).toHaveURL(/\/studenti\/[0-9a-f-]{36}$/);
  const studentHistory = page.locator('section[aria-labelledby="student-history-heading"] .history-row');
  await expect(studentHistory).toHaveCount(2);
  await expect(studentHistory.nth(0)).toContainText(secondNumber);
  await expect(studentHistory.nth(0)).toContainText('Vystavená');
  await expect(studentHistory.nth(0)).toContainText('Odběratel Jana Nováková');
  await expect(studentHistory.nth(1)).toContainText(firstNumber);
  await expect(studentHistory.nth(1)).toContainText('Stornovaná');
  await expect(studentHistory.nth(0)).toContainText('2 800,00 Kč');

  // Detail stornované faktury se dá otevřít i z historie studenta
  await studentHistory.nth(1).click();
  await expect(page).toHaveURL(issuedDetailUrl);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Faktura č. ${firstNumber}`);

  // Historie odběratele a studenti, které hradí
  await navTo(page, 'Odběratelé');
  await page.locator('.customer-name-link', { hasText: PAYER.name }).click();
  await expect(page).toHaveURL(/\/odberatele\/[0-9a-f-]{36}$/);
  const payerStudents = page.locator('section[aria-labelledby="payer-students-heading"] .history-row');
  await expect(payerStudents).toHaveCount(1);
  await expect(payerStudents.first()).toContainText(STUDENT.name);
  const payerHistory = page.locator('section[aria-labelledby="payer-history-heading"] .history-row');
  await expect(payerHistory).toHaveCount(2);
  await expect(payerHistory.nth(0)).toContainText(secondNumber);
  await expect(payerHistory.nth(0)).toContainText(`Student ${STUDENT.name}`);
  await expect(payerHistory.nth(1)).toContainText(firstNumber);
  await expect(payerHistory.nth(1)).toContainText('Stornovaná');

  /* 11. Záloha ------------------------------------------------------------- */
  await navTo(page, 'Nastavení');
  await expect(page).toHaveURL(/\/nastaveni$/);
  await expect(page.locator('#settings-name')).toHaveValue(SUPPLIER.name);
  await expect(page.locator('#settings-iban')).toHaveValue(SUPPLIER.iban);

  const [backupDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Stáhnout zálohu' }).click(),
  ]);
  expect(backupDownload.suggestedFilename()).toMatch(/^faktury-zaloha-\d{4}-\d{2}-\d{2}\.json$/);
  const backupPath = testInfo.outputPath('zaloha.json');
  await backupDownload.saveAs(backupPath);
  const backup = JSON.parse(await readFile(backupPath, 'utf8'));
  expect(backup.format).toBe('adeli-faktura-backup');
  expect(backup.version).toBe(5);
  expect(backup.appVersion).toBe('2.3.0');
  expect(backup.data.settings.name).toBe(SUPPLIER.name);
  expect(backup.data.payers).toHaveLength(1);
  expect(backup.data.payers[0].name).toBe(PAYER.name);
  expect(backup.data.students).toHaveLength(1);
  expect(backup.data.students[0].name).toBe(STUDENT.name);
  expect(backup.data.students[0].payerId).toBe(backup.data.payers[0].id);
  expect(backup.data.lessons).toEqual([]);
  expect(backup.data.financeMonths).toEqual([]);
  expect(backup.data.invoices).toHaveLength(2);
  expect(backup.data.invoices.map((invoice: { number: string }) => invoice.number).sort()).toEqual(
    [firstNumber, secondNumber].sort(),
  );
  const backupFirst = backup.data.invoices.find((invoice: { number: string }) => invoice.number === firstNumber);
  const backupSecond = backup.data.invoices.find((invoice: { number: string }) => invoice.number === secondNumber);
  expect(backupFirst.status).toBe('voided');
  expect(backupFirst.studentName).toBe(STUDENT.name);
  expect(backupSecond.status).toBe('issued');
  expect(backupSecond.studentName).toBe(STUDENT.name);
  expect(backupSecond.buyer.name).toBe(PAYER.name);
  expect(backupFirst).not.toHaveProperty('supplyDate');
  expect(backupSecond).not.toHaveProperty('supplyDate');
  expect(backup.data.students[0]).toMatchObject({ email: '', birthday: '', status: 'regular', endedAt: null });
  expect(backup.data.payers[0]).toMatchObject({ defaultLineDescription: '', defaultLineUnitPrice: '' });
  expect(backupSecond).toMatchObject({ paidAt: null });
  await expect(page.locator('.backup-meta')).not.toContainText('zatím nebyla');

  /* 12. Obnova do čistého profilu (nový kontext = jiný prohlížeč) ---------- */
  const cleanContext = await browser.newContext({ locale: 'cs-CZ', acceptDownloads: true });
  const cleanPage = await cleanContext.newPage();
  await cleanPage.goto('/');
  await expect(cleanPage).toHaveURL(/\/nastaveni\?prvni=1$/);
  await expect(cleanPage.getByRole('heading', { name: 'Začněme nastavením dodavatele' })).toBeVisible();
  // Čistý profil je opravdu prázdný – na faktury se nedá dostat bez nastavení.
  await cleanPage.goto('/faktury');
  await expect(cleanPage).toHaveURL(/\/nastaveni\?prvni=1$/);

  // Obnova přes tlačítko na onboardingu (skrytý file input).
  const [chooser] = await Promise.all([
    cleanPage.waitForEvent('filechooser'),
    cleanPage.getByRole('button', { name: 'Mám zálohu – obnovit data' }).click(),
  ]);
  await chooser.setFiles(backupPath);

  const restoreDialog = cleanPage.locator('dialog.modal[open]');
  await expect(restoreDialog.getByRole('heading', { name: 'Obnovit ze zálohy?' })).toBeVisible();
  await expect(restoreDialog).toContainText('Odběratelé: 1, studenti: 1, lekce: 0');
  await expect(restoreDialog).toContainText('Faktury celkem: 2');
  await expect(restoreDialog).toContainText('vystavené 1, zaplacené 0, stornované 1, koncepty 0');
  await expect(restoreDialog).toContainText(SUPPLIER.name);
  await restoreDialog.getByTestId('confirm-action').click();
  await expect(cleanPage).toHaveURL(/\/faktury$/);
  await expect(cleanPage.getByTestId('toast').filter({ hasText: 'Data byla obnovena ze zálohy.' })).toBeVisible();
  await expect(cleanPage.getByRole('heading', { level: 1, name: 'Faktury' })).toBeVisible();

  const cleanRows = cleanPage.locator('.invoice-row');
  await expect(cleanRows).toHaveCount(2);
  await expect(cleanRows.nth(0)).toContainText(secondNumber);
  await expect(cleanRows.nth(1)).toContainText(firstNumber);

  // Obnovená data jsou úplná: odběratel, student, nastavení i PDF z nového profilu.
  await cleanPage.locator('.invoice-row', { hasText: secondNumber }).click();
  await expect(cleanPage.getByRole('heading', { level: 1 })).toHaveText(`Faktura č. ${secondNumber}`);
  await expect(cleanPage.getByRole('button', { name: 'Stáhnout PDF', exact: true })).toBeEnabled();
  const restoredPdf = await downloadPdf(cleanPage, 'Stáhnout PDF');
  const restoredText = normalizeText(restoredPdf.pdf.text);
  expect(restoredText).toContain(secondNumber);
  expect(restoredText).toContain(SUPPLIER.name);
  expect(restoredText).toContain(PAYER.name);
  expect(restoredText).toContain('Za studenta: Anna Nováková');
  expect(restoredText).toContain('QR PLATBA');

  await navTo(cleanPage, 'Studenti');
  await expect(cleanPage.locator('.customer-row')).toHaveCount(1);
  await expect(cleanPage.locator('.customer-row')).toContainText(STUDENT.name);
  await expect(cleanPage.locator('.customer-row')).toContainText('Odběratel: Jana Nováková');

  await navTo(cleanPage, 'Odběratelé');
  await expect(cleanPage.locator('.customer-row')).toHaveCount(1);
  await expect(cleanPage.locator('.customer-row')).toContainText(PAYER.name);

  // Výuka: stornovaná faktura se nepočítá, vystavená druhá ano → 8 h zbývá.
  await navTo(cleanPage, 'Výuka');
  await expect(cleanPage).toHaveURL(/\/vyuka$/);
  await expect(cleanPage.getByTestId('attendance-total-invoiced')).toHaveText(/8\s*h/);
  await expect(cleanPage.getByTestId('attendance-total-taught')).toHaveText(/0\s*h/);
  await expect(cleanPage.getByTestId('attendance-total-remaining')).toHaveText(/8\s*h/);
  await expect(cleanPage.locator('[data-testid^="attendance-row-"]')).toHaveCount(1);

  await navTo(cleanPage, 'Nastavení');
  await expect(cleanPage.locator('#settings-name')).toHaveValue(SUPPLIER.name);
  await expect(cleanPage.locator('#settings-iban')).toHaveValue(SUPPLIER.iban);
  // Další číslo navazuje na obnovenou zásobu (2 už jsou použitá → 3).
  await expect(cleanPage.locator('#settings-next-number')).toHaveValue('3');
  await expect(cleanPage.getByTestId('number-preview')).toContainText(defaultInvoiceNumber(year, 3));

  // Načtení stránky znovu (jako po restartu prohlížeče) data nezmění.
  await cleanPage.reload();
  await expect(cleanPage.locator('#settings-name')).toHaveValue(SUPPLIER.name);
  await cleanPage.goto('/faktury');
  await expect(cleanPage.locator('.invoice-row')).toHaveCount(2);

  await cleanContext.close();
});
