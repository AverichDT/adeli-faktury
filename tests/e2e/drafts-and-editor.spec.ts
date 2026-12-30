import { expect, test } from '@playwright/test';
import {
  addDays,
  completeOnboarding,
  createStudent,
  defaultInvoiceNumber,
  downloadPdf,
  fillNewInvoice,
  issueCurrentInvoice,
  navTo,
  normalizeText,
} from './helpers';

/** Self-paying student – the payer has the same name and no e-mail. */
const PETR = {
  name: 'Petr Svoboda',
  street: 'Dlouhá 8',
  city: 'Olomouc',
  postalCode: '779 00',
  email: '',
};

test('koncept, ruční splatnost, validace, náhled a hotovostní faktura bez QR', async ({ page }) => {
  const year = new Date().getFullYear();
  const firstNumber = defaultInvoiceNumber(year, 1);

  await completeOnboarding(page);
  // Student hradí sám – odběratel se vytvoří ze jména studenta.
  await createStudent(page, PETR, 'self');
  await expect(page.getByText('Výchozí odběratel: Petr Svoboda')).toBeVisible();

  /* Validace prázdné faktury ------------------------------------------------ */
  await page.goto('/faktury/nova');
  await page.getByRole('button', { name: 'Vystavit fakturu' }).click();
  const errorAlert = page.locator('.alert-danger');
  await expect(errorAlert).toBeVisible();
  await expect(errorAlert).toContainText('Fakturu se zatím nepodařilo vystavit');
  expect(await errorAlert.locator('.error-list li').count()).toBeGreaterThanOrEqual(2);
  await expect(errorAlert).toContainText('Vyberte studenta');
  await expect(errorAlert).toContainText('Vyberte odběratele');
  await expect(page.locator('dialog.modal[open]')).toHaveCount(0);
  await expect(page).toHaveURL(/\/faktury\/nova$/);

  /* Vyplnění a ruční splatnost --------------------------------------------- */
  const studentSelect = page.locator('#invoice-student');
  const studentValue = await studentSelect.locator('option', { hasText: PETR.name }).getAttribute('value');
  expect(studentValue, 'Student musí být v nabídce').toBeTruthy();
  await studentSelect.selectOption(studentValue!);
  // Výchozí odběratel studenta se předvyplní sám.
  await expect(page.locator('#invoice-payer option:checked')).toContainText(PETR.name);
  const payerValue = await page.locator('#invoice-payer').inputValue();
  expect(payerValue).toBeTruthy();
  await expect(page.locator('.selected-customer')).toContainText(PETR.name);
  await expect(page.locator('.selected-customer')).toContainText('Bez e-mailu');
  // Student hradí sám → řádek „Za studenta“ se na fakturu netiskne.
  await expect(page.locator('.selected-customer')).not.toContainText('Za studenta');

  await page.locator('#line-0-description').fill('Lekce angličtiny – březen');
  await page.locator('#line-0-quantity').fill('2.5');
  await page.locator('#line-0-unit').fill('hodina');
  await page.locator('#line-0-price').fill('400');
  await expect(page.getByTestId('invoice-line-amount-0')).toHaveText('1 000,00 Kč');
  await expect(page.getByTestId('summary-total')).toHaveText('1 000,00 Kč');

  const issueInput = page.locator('#invoice-issue-date');
  const dueInput = page.locator('#invoice-due-date');
  await expect(page.locator('#invoice-supply-date')).toHaveCount(0);

  await issueInput.fill(`${year}-03-10`);
  await expect(dueInput).toHaveValue(addDays(`${year}-03-10`, 7));

  // Ruční zásah do splatnosti: zůstane, i když se změní datum vystavení.
  await dueInput.fill(`${year}-03-31`);
  await expect(page.getByText('Ručně zadané datum')).toBeVisible();
  const resetDue = page.getByRole('button', { name: /Vrátit výchozí/ });
  await expect(resetDue).toBeVisible();

  await issueInput.fill(`${year}-03-12`);
  await expect(dueInput).toHaveValue(`${year}-03-31`);

  // "Vrátit výchozí" vrátí automatický výpočet (vystavení + 7 dní).
  await resetDue.click();
  await expect(dueInput).toHaveValue(`${year}-03-19`);
  await expect(page.getByText('Ručně zadané datum')).toHaveCount(0);
  await expect(page.getByText('Automaticky: výchozí splatnost 7 dní.')).toBeVisible();

  // Zkratka "Konec měsíce" nastaví ruční splatnost na poslední den měsíce.
  await page.getByRole('button', { name: 'Konec měsíce' }).click();
  await expect(dueInput).toHaveValue(`${year}-03-31`);
  await issueInput.fill(`${year}-03-15`);
  await expect(dueInput).toHaveValue(`${year}-03-31`);

  /* Hotově: bez variabilního symbolu, bez QR v náhledu ---------------------- */
  await page.locator('label.radio-card', { hasText: 'Bez QR platby a platebních údajů' }).click();
  await expect(page.locator('input[name="paymentMethod"][value="cash"]')).toBeChecked();
  await expect(page.locator('#invoice-variable-symbol')).toHaveCount(0);
  await expect(page.getByText('Při platbě hotově se na fakturu nevypisují platební údaje ani QR platba.')).toBeVisible();
  await expect(page.locator('.summary-card')).toContainText('Hotově');

  await page.getByRole('button', { name: 'Náhled PDF' }).click();
  const previewDialog = page.locator('dialog.modal[open]');
  // Počkat, až se náhled v iframe načte (stejné jako u vystavené faktury).
  await expect(previewDialog.getByTestId('pdf-preview').locator('iframe.pdf-frame')).toBeVisible();
  const draft = await downloadPdf(page, 'Stáhnout PDF', previewDialog);
  expect(draft.fileName).toBe('Faktura-koncept.pdf');
  const draftText = normalizeText(draft.pdf.text);
  expect(draftText).toContain('KONCEPT');
  expect(draftText).toContain('Hotově');
  expect(draftText).toContain('1 000,00 Kč');
  expect(draftText).toContain(PETR.name);
  expect(draftText).not.toContain('Za studenta');
  expect(draftText).not.toContain('QR PLATBA');
  expect(draftText).not.toContain('PLATEBNÍ ÚDAJE');
  expect(draftText).not.toContain('STORNOVÁNO');
  expect(draftText).not.toContain('Variabilní symbol');
  await previewDialog.locator('.modal-foot').getByRole('button', { name: 'Zavřít' }).click();

  /* Uložení konceptu -------------------------------------------------------- */
  await page.getByRole('button', { name: 'Uložit koncept' }).click();
  await expect(page).toHaveURL(/\/faktury$/);
  await expect(page.getByTestId('toast').filter({ hasText: 'Koncept byl uložen do archivu' })).toBeVisible();
  const rows = page.locator('.invoice-row');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Koncept');
  await expect(rows.first().locator('.badge')).toHaveText('Koncept');
  await expect(rows.first()).toContainText(PETR.name);
  await expect(rows.first()).toContainText('Odběratel: Petr Svoboda');
  await expect(rows.first()).toContainText('1 000,00 Kč');

  // Koncept se otevře v editoru (ne na detailu) a hodnoty zůstanou.
  await rows.first().click();
  await expect(page).toHaveURL(/\/faktury\/[0-9a-f-]{36}\/upravit$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Upravit koncept' })).toBeVisible();
  await expect(page.locator('.alert-info')).toContainText('Toto je zatím koncept');
  await expect(page.locator('#invoice-student')).toHaveValue(studentValue!);
  await expect(page.locator('#invoice-payer')).toHaveValue(payerValue);
  await expect(page.locator('#line-0-description')).toHaveValue('Lekce angličtiny – březen');
  await expect(page.locator('#line-0-quantity')).toHaveValue('2.5');
  await expect(page.locator('#line-0-price')).toHaveValue('400');
  await expect(page.locator('#invoice-due-date')).toHaveValue(`${year}-03-31`);
  await expect(page.locator('input[name="paymentMethod"][value="cash"]')).toBeChecked();
  await expect(page.getByTestId('editor-number-preview')).toHaveText(firstNumber);
  await expect(page.getByTestId('summary-total')).toHaveText('1 000,00 Kč');

  /* Smazání konceptu -------------------------------------------------------- */
  await page.getByRole('button', { name: 'Smazat koncept', exact: true }).click();
  const deleteDialog = page.locator('dialog.modal[open]');
  await expect(deleteDialog.getByRole('heading', { name: 'Smazat koncept?' })).toBeVisible();
  await deleteDialog.getByTestId('confirm-action').click();
  await expect(page).toHaveURL(/\/faktury$/);
  await expect(page.getByRole('heading', { name: 'Zatím žádné faktury' })).toBeVisible();
  await expect(page.locator('.invoice-row')).toHaveCount(0);

  /* Ochrana neuložených změn ------------------------------------------------ */
  await page.getByRole('link', { name: 'Nová faktura' }).click();
  await expect(page).toHaveURL(/\/faktury\/nova$/);
  await page.locator('#invoice-student').selectOption(studentValue!);
  await page.locator('#invoice-note').fill('Rozpracovaná poznámka');
  await navTo(page, 'Odběratelé');
  const leaveDialog = page.locator('dialog.modal[open]');
  await expect(leaveDialog.getByRole('heading', { name: 'Opustit rozpracovanou fakturu?' })).toBeVisible();
  await leaveDialog.getByRole('button', { name: 'Zůstat na stránce' }).click();
  await expect(page.locator('dialog.modal[open]')).toHaveCount(0);
  await expect(page).toHaveURL(/\/faktury\/nova$/);
  await expect(page.locator('#invoice-note')).toHaveValue('Rozpracovaná poznámka');

  await navTo(page, 'Odběratelé');
  await expect(leaveDialog.getByRole('heading', { name: 'Opustit rozpracovanou fakturu?' })).toBeVisible();
  await leaveDialog.getByRole('button', { name: 'Opustit stránku' }).click();
  await expect(page).toHaveURL(/\/odberatele$/);

  /* Hotovostní faktura bez e-mailu odběratele ------------------------------- */
  await fillNewInvoice(page, {
    studentName: PETR.name,
    payment: 'cash',
    line: { description: 'Lekce angličtiny – březen', quantity: '2.5', unitPrice: '400' },
  });
  const number = await issueCurrentInvoice(page);
  expect(number).toBe(firstNumber);
  await expect(page.locator('.title-line .badge')).toHaveText('Vystavená');
  await expect(page.locator('.detail-actions').getByRole('button', { name: 'E-mail', exact: true })).toBeDisabled();
  await expect(page.locator('.alert-info')).toContainText('Odběratel nemá e-mail');
  const aside = page.locator('.detail-aside');
  await expect(aside).toContainText('Petr Svoboda');
  await expect(aside).toContainText('Hotově');
  await expect(aside).not.toContainText('Variabilní symbol');

  await expect(page.getByRole('button', { name: 'Stáhnout PDF', exact: true })).toBeEnabled();
  const cashPdf = await downloadPdf(page, 'Stáhnout PDF');
  expect(cashPdf.fileName).toBe(`Faktura-${firstNumber}.pdf`);
  const cashText = normalizeText(cashPdf.pdf.text);
  expect(cashText).toContain(firstNumber);
  expect(cashText).toContain('Petr Svoboda');
  expect(cashText).toContain('Hotově');
  expect(cashText).toContain('1 000,00 Kč');
  expect(cashText).toContain('Fyzická osoba zapsaná v živnostenském rejstříku. Neplátce DPH.');
  expect(cashText).toContain('Vystavil: Mgr. Adéla Nováková');
  expect(cashText).not.toContain('Strana');
  expect(cashText).not.toContain('JEDNOTKA');
  expect(cashText).not.toContain('USKUTEČNĚNÍ PLNĚNÍ');
  // Student hradí sám → bez řádku „Za studenta“.
  expect(cashText).not.toContain('Za studenta');
  expect(cashText).not.toContain('QR PLATBA');
  expect(cashText).not.toContain('PLATEBNÍ ÚDAJE');
  expect(cashText).not.toContain('Variabilní symbol');
  expect(cashText).not.toContain('KONCEPT');
  expect(cashText).not.toContain('STORNOVÁNO');
});

const QUICK_STUDENT = 'Rychlý Student';
const QUICK_EMAIL = 'rychly@example.cz';

test('rychlé přidání studenta a odběratele, archivace, obnova a fakturace archivovaného', async ({ page }) => {
  const year = new Date().getFullYear();
  await completeOnboarding(page);
  await page.goto('/faktury/nova');
  await expect(page.getByRole('heading', { level: 1, name: 'Vystavit fakturu' })).toBeVisible();

  /* Quick-add studenta z editoru -------------------------------------------- */
  await page.getByRole('button', { name: 'Nový student' }).click();
  const quickStudentDialog = page.locator('dialog.modal[open]');
  await expect(quickStudentDialog.getByRole('heading', { name: 'Nový student' })).toBeVisible();
  await quickStudentDialog.locator('#quick-student-name').fill(QUICK_STUDENT);
  await quickStudentDialog.getByRole('button', { name: 'Uložit a vybrat' }).click();
  await expect(page.locator('dialog.modal[open]')).toHaveCount(0);
  await expect(
    page.getByTestId('toast').filter({ hasText: `Student ${QUICK_STUDENT} byl přidán a vybrán do faktury.` }),
  ).toBeVisible();
  await expect(page.locator('#invoice-student option:checked')).toContainText(QUICK_STUDENT);

  /* Quick-add odběratele z editoru – student hradí sám --------------------- */
  await page.getByRole('button', { name: 'Nový odběratel' }).click();
  const quickPayerDialog = page.locator('dialog.modal[open]');
  await expect(quickPayerDialog.getByRole('heading', { name: 'Nový odběratel' })).toBeVisible();
  // Vybraný student umožní jedním kliknutím převzít jeho jméno.
  const takeName = quickPayerDialog.locator('#quick-payer-self');
  await expect(takeName).toContainText('Student hradí sám – převzít jméno');
  await expect(quickPayerDialog).toContainText(QUICK_STUDENT);
  await takeName.click();
  await expect(quickPayerDialog.locator('#quick-payer-name')).toHaveValue(QUICK_STUDENT);
  await quickPayerDialog.locator('#quick-payer-street').fill('Zahradní 3');
  await quickPayerDialog.locator('#quick-payer-city').fill('Plzeň');
  await quickPayerDialog.locator('#quick-payer-postalCode').fill('301 00');
  await quickPayerDialog.locator('#quick-payer-email').fill(QUICK_EMAIL);
  await quickPayerDialog.getByRole('button', { name: 'Uložit a vybrat' }).click();
  await expect(page.locator('dialog.modal[open]')).toHaveCount(0);
  await expect(
    page.getByTestId('toast').filter({
      hasText: `Odběratel ${QUICK_STUDENT} byl přidán a vybrán do faktury.`,
    }),
  ).toBeVisible();

  const payerSelect = page.locator('#invoice-payer');
  const selectedPayerText = await payerSelect.locator('option:checked').innerText();
  expect(selectedPayerText).toContain(QUICK_STUDENT);
  await expect(page.locator('.selected-customer')).toContainText(QUICK_STUDENT);
  await expect(page.locator('.selected-customer')).toContainText(QUICK_EMAIL);
  await expect(page.locator('.selected-customer')).not.toContainText('Za studenta');
  await page.locator('#line-0-description').fill('Individuální lekce');
  await page.locator('#line-0-quantity').fill('3');
  await page.locator('#line-0-price').fill('450');
  await expect(page.getByTestId('summary-total')).toHaveText('1 350,00 Kč');
  const firstNumber = await issueCurrentInvoice(page);
  expect(firstNumber).toBe(defaultInvoiceNumber(year, 1));
  await expect(page.locator('.detail-actions').getByRole('button', { name: 'E-mail', exact: true })).toBeEnabled();
  await expect(page.locator('.alert-info')).toHaveCount(0);

  /* Seznam odběratelů, hledání, archivace ----------------------------------- */
  await navTo(page, 'Odběratelé');
  await expect(page).toHaveURL(/\/odberatele$/);
  const activeTab = page.locator('.filter-tab', { hasText: 'Aktivní' });
  const archivedTab = page.locator('.filter-tab', { hasText: 'Archivovaní' });
  await expect(activeTab).toContainText('1');
  await expect(page.locator('.customer-row')).toHaveCount(1);
  await expect(page.locator('.customer-row')).toContainText(QUICK_STUDENT);
  await expect(page.locator('.customer-row')).toContainText('Zahradní 3, 301 00 Plzeň');
  await expect(page.locator('.customer-row')).toContainText(QUICK_EMAIL);

  await page.locator('#payers-search').fill('nic-takového');
  await expect(page.locator('.customer-row')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Nikdo neodpovídá hledání' })).toBeVisible();
  await page.locator('.search-clear').click();
  await expect(page.locator('.customer-row')).toHaveCount(1);

  await page.locator('.customer-row').getByRole('button', { name: 'Archivovat' }).click();
  const archiveDialog = page.locator('dialog.modal[open]');
  await expect(archiveDialog.getByRole('heading', { name: 'Archivovat odběratele?' })).toBeVisible();
  await expect(archiveDialog).toContainText(QUICK_STUDENT);
  await archiveDialog.getByTestId('confirm-action').click();
  await expect(page.locator('dialog.modal[open]')).toHaveCount(0);
  await expect(page.getByTestId('toast').filter({ hasText: 'byl archivován' })).toBeVisible();
  await expect(activeTab).toContainText('0');
  await expect(archivedTab).toContainText('1');
  await expect(page.getByText('Žádní aktivní odběratelé', { exact: true })).toBeVisible();

  // Archivovaný odběratel se nenabízí u nové faktury.
  await page.goto('/faktury/nova');
  const optionTexts = await page.locator('#invoice-payer option').allTextContents();
  expect(optionTexts).toHaveLength(1);
  expect(optionTexts[0]).toContain('Vyberte odběratele');

  // Archivovaní: řádek s odznakem a obnovení.
  await navTo(page, 'Odběratelé');
  await page.locator('.filter-tab', { hasText: 'Archivovaní' }).click();
  const archivedRow = page.locator('.customer-row');
  await expect(archivedRow).toHaveCount(1);
  await expect(archivedRow).toContainText(QUICK_STUDENT);
  await expect(archivedRow.locator('.badge')).toHaveText('Archivovaný');
  await expect(archivedRow).toContainText('1 faktura');
  await archivedRow.getByRole('button', { name: 'Obnovit' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'byl obnoven mezi aktivní' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Žádní archivovaní odběratelé' })).toBeVisible();
  await page.locator('.filter-tab', { hasText: 'Aktivní' }).click();
  await expect(page.locator('.customer-row')).toHaveCount(1);
  await expect(page.locator('.customer-row').locator('.badge')).toHaveCount(0);

  /* Koncept pro odběratele, který se mezitím archivuje ---------------------- */
  await fillNewInvoice(page, {
    studentName: QUICK_STUDENT,
    payerName: QUICK_STUDENT,
    line: { description: 'Koncept pro archivovaného', quantity: '1', unitPrice: '500' },
  });
  await page.getByRole('button', { name: 'Uložit koncept' }).click();
  await expect(page).toHaveURL(/\/faktury$/);
  await expect(page.locator('.invoice-row')).toHaveCount(2);

  await navTo(page, 'Odběratelé');
  await page.locator('.customer-row').getByRole('button', { name: 'Archivovat' }).click();
  await page.locator('dialog.modal[open]').getByTestId('confirm-action').click();
  await expect(page.getByText('Žádní aktivní odběratelé', { exact: true })).toBeVisible();

  // Rozpracovaný koncept archivovaného odběratele se dá dokončit a vystavit.
  await navTo(page, 'Faktury');
  await page.locator('.invoice-row', { hasText: 'Koncept' }).click();
  await expect(page).toHaveURL(/\/upravit$/);
  await expect(page.locator('#invoice-student option:checked')).toContainText(QUICK_STUDENT);
  await expect(page.locator('#invoice-payer option:checked')).toContainText('(archivovaný)');
  await expect(page.locator('.selected-customer')).toContainText(QUICK_STUDENT);
  await expect(page.locator('#line-0-description')).toHaveValue('Koncept pro archivovaného');
  const secondNumber = await issueCurrentInvoice(page);
  expect(secondNumber).toBe(defaultInvoiceNumber(year, 2));
  await expect(page.locator('.title-line .badge')).toHaveText('Vystavená');
  await expect(page.locator('.detail-aside')).toContainText(QUICK_STUDENT);

  // Archivovaný odběratel má v archivu obě faktury a lze ho obnovit.
  await navTo(page, 'Odběratelé');
  await page.locator('.filter-tab', { hasText: 'Archivovaní' }).click();
  const archivedAgain = page.locator('.customer-row');
  await expect(archivedAgain).toContainText('2 faktury');
  await archivedAgain.getByRole('button', { name: 'Obnovit' }).click();
  await page.locator('.filter-tab', { hasText: 'Aktivní' }).click();
  await expect(page.locator('.customer-row')).toHaveCount(1);
  await expect(page.locator('.customer-row')).toContainText('2 faktury');

  // Detail odběratele: historie obsahuje obě faktury, studenty ještě žádné.
  await page.locator('.customer-name-link').click();
  await expect(page).toHaveURL(/\/odberatele\/[0-9a-f-]{36}$/);
  const payerHistory = page.locator('section[aria-labelledby="payer-history-heading"] .history-row');
  await expect(payerHistory).toHaveCount(2);
  await expect(payerHistory.nth(0)).toContainText(secondNumber);
  await expect(payerHistory.nth(1)).toContainText(firstNumber);
  await expect(
    page.locator('section[aria-labelledby="payer-students-heading"]').getByText('Zatím žádní studenti'),
  ).toBeVisible();
});
