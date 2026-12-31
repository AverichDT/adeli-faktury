import { expect, test } from '@playwright/test';
import {
  PAYER,
  SUPPLIER,
  completeOnboarding,
  createPayer,
  createStudent,
  downloadPdf,
  fillNewInvoice,
  issueCurrentInvoice,
  navTo,
  normalizeText,
} from './helpers';

test('seznam studentů: změna stavu výběrem, potvrzení ukončení a přesun mezi záložkami', async ({ page }) => {
  await completeOnboarding(page);
  await createPayer(page, PAYER);
  const studentId = await createStudent(page, { name: 'Anna Nováková' }, { existing: PAYER.name });

  await navTo(page, 'Studenti');
  const statusSelect = page.getByTestId(`student-status-select-${studentId}`);
  await expect(statusSelect).toHaveValue('regular');

  /* Aktivní stavy se mění okamžitě. */
  await statusSelect.selectOption('paused');
  await expect(page.locator('.customer-row .badge')).toHaveText('Pauza');
  await expect(
    page.getByTestId('toast').filter({ hasText: 'Stav studenta Anna Nováková byl změněn na Pauza.' }),
  ).toBeVisible();

  await statusSelect.selectOption('irregular');
  await expect(page.locator('.customer-row .badge')).toHaveText('Nepravidelný');

  /* Ukončení se potvrzuje; zrušení stav nezmění. */
  await statusSelect.selectOption('ended');
  let dialog = page.locator('dialog.modal[open]');
  await expect(dialog.getByRole('heading', { name: 'Ukončit studium?' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Zrušit' }).click();
  await expect(statusSelect).toHaveValue('irregular');
  await expect(page.locator('.customer-row .badge')).toHaveText('Nepravidelný');

  await statusSelect.selectOption('ended');
  dialog = page.locator('dialog.modal[open]');
  await dialog.getByTestId('confirm-action').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.customer-row')).toHaveCount(0);
  await expect(
    page.getByTestId('toast').filter({ hasText: 'Stav studenta Anna Nováková byl změněn na Ukončeno.' }),
  ).toBeVisible();

  /* V záložce Ukončené lze stejným výběrem vrátit studenta mezi aktivní. */
  await page.locator('.filter-tab', { hasText: 'Ukončené' }).click();
  const endedSelect = page.getByTestId(`student-status-select-${studentId}`);
  await expect(endedSelect).toHaveValue('ended');
  await endedSelect.selectOption('regular');
  await expect(page.locator('.customer-row')).toHaveCount(0);
  await page.locator('.filter-tab', { hasText: 'Aktivní' }).click();
  await expect(page.getByTestId(`student-status-select-${studentId}`)).toHaveValue('regular');
  await expect(page.locator('.customer-row .badge')).toHaveText('Pravidelný');
});

test('PDF s logem: v záhlaví je jen logo, jméno zůstává v bloku dodavatele a patičce', async ({ page }) => {
  await completeOnboarding(page);
  await navTo(page, 'Nastavení');
  await page.locator('#settings-logo').setInputFiles({
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    ),
  });
  await expect(page.locator('.logo-preview')).toBeVisible();
  await page.getByRole('button', { name: 'Uložit nastavení' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Nastavení je uložené' })).toBeVisible();

  await createPayer(page, PAYER);
  const studentId = await createStudent(page, { name: 'Anna Nováková' }, { existing: PAYER.name });
  expect(studentId).toBeTruthy();
  await fillNewInvoice(page, {
    line: { description: 'Výuka angličtiny', quantity: '1', unitPrice: '350' },
  });
  const invoiceNumber = await issueCurrentInvoice(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Faktura č. ${invoiceNumber}`);

  const downloaded = await downloadPdf(page);
  const text = normalizeText(downloaded.pdf.text);
  expect(text.split(SUPPLIER.name).length - 1).toBe(2);
  expect(text).toContain('DODAVATEL');
  expect(text).toContain(`Vystavil: ${SUPPLIER.name}`);
});
