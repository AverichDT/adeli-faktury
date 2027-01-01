import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { extractPdfText } from '../helpers/pdf';
import {
  PAYER,
  completeOnboarding,
  createPayer,
  createStudent,
  defaultInvoiceNumber,
  downloadPdf,
  fillNewInvoice,
  issueCurrentInvoice,
  navTo,
  normalizeText,
} from './helpers';

test('profil studenta: e-mail, datum narození, stavy, hledání podle stavu a nový layout detailu', async ({
  page,
}) => {
  await completeOnboarding(page);

  /* Vytvoření studenta s novými údaji a stavem Pauza ---------------------- */
  await navTo(page, 'Studenti');
  await page.getByRole('link', { name: 'Nový student' }).click();
  await page.locator('#student-name').fill('Anna Testová');
  await page.locator('#student-email').fill('anna@example.cz');
  await page.locator('#student-birthday').fill('2010-05-12');
  await page.locator('#student-status').selectOption('paused');
  await page.locator('#student-note').fill('Pauza kvůli maturitě.');
  await page.getByRole('button', { name: 'Uložit studenta' }).click();
  await expect(page).toHaveURL(/\/studenti\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Anna Testová' })).toBeVisible();

  /* Detail: údaje a historie vlevo, výuka jen vpravo ---------------------- */
  const layout = page.locator('.student-detail-layout');
  await expect(layout.locator('.detail-main')).toHaveCount(1);
  await expect(layout.locator('.detail-main > section')).toHaveCount(2);
  const main = layout.locator('.detail-main');
  await expect(main.locator('section[aria-labelledby="student-info-heading"]')).toContainText('anna@example.cz');
  await expect(main.locator('section[aria-labelledby="student-info-heading"]')).toContainText('12. 5. 2010');
  await expect(main.locator('section[aria-labelledby="student-history-heading"]')).toBeVisible();
  await expect(main.locator('section[aria-labelledby="student-history-heading"]')).toContainText(
    'Zatím žádné faktury',
  );
  const aside = layout.locator('.detail-aside');
  await expect(aside).toHaveCount(1);
  await expect(aside.locator('.attendance-card')).toBeVisible();
  await expect(aside.locator('section[aria-labelledby="student-history-heading"]')).toHaveCount(0);
  await expect(page.locator('section[aria-labelledby="student-info-heading"]')).toContainText('Pauza');
  await expect(page.locator('.title-line .badge')).toHaveText('Pauza');

  // Pauza je aktivní stav: student se zobrazuje ve Výuce a lze přidat lekci.
  await navTo(page, 'Výuka');
  await expect(page.locator('[data-testid^="attendance-row-"]')).toHaveCount(1);
  await expect(page.locator('[data-testid^="attendance-row-"]')).toContainText('Anna Testová');

  // Úprava stavu na Nepravidelný (z přehledu se po uložení vrátí zpět na seznam).
  await navTo(page, 'Studenti');
  await page.getByRole('button', { name: 'Upravit studenta Anna Testová' }).click();
  await expect(page.locator('#student-email')).toHaveValue('anna@example.cz');
  await expect(page.locator('#student-birthday')).toHaveValue('2010-05-12');
  await page.locator('#student-status').selectOption('irregular');
  await page.getByRole('button', { name: 'Uložit studenta' }).click();
  await expect(page).toHaveURL(/\/studenti$/);
  await expect(page.locator('.customer-row .badge')).toHaveText('Nepravidelný');
  await page.locator('#students-search').fill('nepravidelny');
  await expect(page.locator('.customer-row')).toHaveCount(1);
  await page.locator('.search-clear').click();
  await page.locator('.customer-name-link', { hasText: 'Anna Testová' }).click();
  await expect(page.locator('.title-line .badge')).toHaveText('Nepravidelný');

  // Ukončení studia z detailu.
  await page.getByRole('button', { name: 'Ukončit studium', exact: true }).click();
  const endDialog = page.locator('dialog.modal[open]');
  await expect(endDialog.getByRole('heading', { name: 'Ukončit studium?' })).toBeVisible();
  await endDialog.getByTestId('confirm-action').click();
  await expect(page.locator('.title-line .badge')).toHaveText('Ukončeno');
  await expect(page.locator('.attendance-archived-note')).toContainText('Student je ukončený');
  await expect(page.locator('#lesson-hours')).toHaveCount(0);

  // Ukončený student není ve Výuce.
  await navTo(page, 'Výuka');
  await expect(page.locator('[data-testid^="attendance-row-"]')).toHaveCount(0);

  // Seznam studentů: záložky Aktivní / Ukončené a hledání podle názvu stavu.
  await navTo(page, 'Studenti');
  await expect(page.locator('.filter-tab', { hasText: 'Aktivní' })).toContainText('0');
  await expect(page.locator('.filter-tab', { hasText: 'Ukončené' })).toContainText('1');
  await expect(page.locator('.customer-row')).toHaveCount(0);
  await page.locator('#students-search').fill('ukonceno');
  await expect(page.locator('.customer-row')).toHaveCount(1);
  await expect(page.locator('.customer-row')).toContainText('Anna Testová');
  await expect(page.locator('.customer-row .badge')).toHaveText('Ukončeno');
  await page.locator('#students-search').fill('nepravidelny');
  await expect(page.locator('.customer-row')).toHaveCount(0);
  await page.locator('.search-clear').click();

  // Záložka Ukončené + obnovení mezi aktivní.
  await page.locator('.filter-tab', { hasText: 'Ukončené' }).click();
  await expect(page.locator('.customer-row')).toHaveCount(1);
  const endedStatusSelect = page.locator('.customer-row select');
  await expect(endedStatusSelect).toHaveValue('ended');
  await endedStatusSelect.selectOption('paused');
  await expect(page.locator('.customer-row')).toHaveCount(0);
  await page.locator('.filter-tab', { hasText: 'Aktivní' }).click();
  await expect(page.locator('.customer-row select')).toHaveValue('paused');
  await page.locator('.customer-row select').selectOption('regular');
  await expect(page.locator('.customer-row')).toHaveCount(1);
  await expect(page.locator('.customer-row .badge')).toHaveText('Pravidelný');
  await page.locator('#students-search').fill('pravidelny');
  await expect(page.locator('.customer-row')).toHaveCount(1);
});

test('nový odběratel vytvořený se studentem má všechna pole a správné pořadí voleb', async ({ page }) => {
  await completeOnboarding(page);
  await createPayer(page, PAYER);

  await navTo(page, 'Studenti');
  await page.getByRole('link', { name: 'Nový student' }).click();
  const choice = page.locator('#student-payer-choice');
  await expect(choice).toHaveValue('none');
  const groups = await choice
    .locator('optgroup')
    .evaluateAll((elements) => elements.map((element) => element.getAttribute('label')));
  expect(groups).toEqual(['Nový odběratel', 'Existující odběratel']);

  await page.locator('#student-name').fill('Anna Nováková');
  await choice.selectOption('new:self');
  await page.locator('#student-payer-street').fill('Květinová 5');
  await page.locator('#student-payer-city').fill('Praha');
  await page.locator('#student-payer-postalCode').fill('110 00');
  await page.locator('#student-payer-defaultLineDescription').fill('Výuka angličtiny – měsíc');
  await page.locator('#student-payer-defaultLineUnitPrice').fill('420');
  await page.locator('#student-payer-note').fill('Fakturace vždy k 10. dni v měsíci.');
  await page.getByRole('button', { name: 'Uložit studenta' }).click();
  await expect(page).toHaveURL(/\/studenti\/[0-9a-f-]{36}$/);

  await page.getByRole('link', { name: 'Anna Nováková' }).click();
  await expect(page).toHaveURL(/\/odberatele\/[0-9a-f-]{36}$/);
  const info = page.locator('section[aria-labelledby="payer-info-heading"]');
  await expect(info).toContainText('Výuka angličtiny – měsíc');
  await expect(info).toContainText('420,00 Kč');
  await expect(page.locator('.note-box-text')).toHaveText('Fakturace vždy k 10. dni v měsíci.');
});

test('výchozí řádek faktury odběratele se předvyplní a nepřepíše ruční úpravu', async ({ page }) => {
  await completeOnboarding(page);
  const payerId = await createPayer(page, PAYER);

  // Nastavení výchozího řádku u odběratele.
  await page.goto(`/odberatele/${payerId}/upravit`);
  await page.locator('#payer-defaultLineDescription').fill('Výuka angličtiny – měsíc');
  await page.locator('#payer-defaultLineUnitPrice').fill('420');
  await page.getByRole('button', { name: 'Uložit odběratele' }).click();
  await expect(page).toHaveURL(new RegExp(`/odberatele/${payerId}$`));
  await expect(page.locator('section[aria-labelledby="payer-info-heading"]')).toContainText(
    'Výuka angličtiny – měsíc',
  );
  await expect(page.locator('section[aria-labelledby="payer-info-heading"]')).toContainText('420,00 Kč');

  // Druhý odběratel s jinými výchozími hodnotami.
  const secondPayerId = await createPayer(page, {
    ...PAYER,
    name: 'Petr Odběratel',
    email: 'petr@example.cz',
  });
  await page.goto(`/odberatele/${secondPayerId}/upravit`);
  await page.locator('#payer-defaultLineDescription').fill('Jiný řádek');
  await page.locator('#payer-defaultLineUnitPrice').fill('500');
  await page.getByRole('button', { name: 'Uložit odběratele' }).click();
  await expect(page).toHaveURL(new RegExp(`/odberatele/${secondPayerId}$`));

  const studentId = await createStudent(page, { name: 'Anna Nováková' }, { existing: PAYER.name });

  // Nová faktura se studentem předvyplní odběratele i první řádek.
  await page.goto('/faktury/nova');
  const studentSelect = page.locator('#invoice-student');
  const studentValue = await studentSelect.locator('option', { hasText: 'Anna Nováková' }).getAttribute('value');
  expect(studentValue).toBeTruthy();
  await studentSelect.selectOption(studentValue!);
  await expect(page.locator('#invoice-payer')).toHaveValue(payerId);
  await expect(page.locator('#line-0-description')).toHaveValue('Výuka angličtiny – měsíc');
  await expect(page.locator('#line-0-price')).toHaveValue('420');
  await expect(page.locator('#line-0-quantity')).toHaveValue('1');

  // Změna odběratele na neupravený řádek přepíše výchozí hodnoty.
  await page.locator('#invoice-payer').selectOption(secondPayerId);
  await expect(page.locator('#line-0-description')).toHaveValue('Jiný řádek');
  await expect(page.locator('#line-0-price')).toHaveValue('500');

  // Ručně upravený řádek se při změně odběratele nepřepíše.
  await page.locator('#line-0-description').fill('Vlastní popis');
  await page.locator('#invoice-payer').selectOption(payerId);
  await expect(page.locator('#line-0-description')).toHaveValue('Vlastní popis');
  await expect(page.locator('#line-0-price')).toHaveValue('500');

  // Přímé otevření s ?student= také předvyplní výchozí řádek.
  await page.goto(`/faktury/nova?student=${studentId}`);
  await expect(page.locator('#line-0-description')).toHaveValue('Výuka angličtiny – měsíc');
  await expect(page.locator('#line-0-price')).toHaveValue('420');
});

test('stav Zaplaceno, hromadné označení, vícenásobné stahování a storno zaplacené faktury', async ({
  page,
}) => {
  const year = new Date().getFullYear();
  const firstNumber = defaultInvoiceNumber(year, 1);
  const secondNumber = defaultInvoiceNumber(year, 2);
  const thirdNumber = defaultInvoiceNumber(year, 3);
  await completeOnboarding(page);
  await createPayer(page, PAYER);
  const studentId = await createStudent(page, { name: 'Anna Nováková' }, { existing: PAYER.name });

  for (const description of ['Faktura jedna', 'Faktura dva', 'Faktura tři']) {
    await fillNewInvoice(page, {
      studentName: 'Anna Nováková',
      line: { description, quantity: '2', unitPrice: '350' },
    });
    await issueCurrentInvoice(page);
  }

  /* Detail: ruční označení jako zaplaceno a PDF zaplacené faktury ---------- */
  await navTo(page, 'Faktury');
  await page.locator('.invoice-row', { hasText: firstNumber }).click();
  await expect(page.getByTestId('invoice-toggle-paid')).toHaveText('Označit jako zaplaceno');
  await page.getByTestId('invoice-toggle-paid').click();
  await expect(page.locator('.title-line .badge')).toHaveText('Zaplaceno');
  await expect(page.locator('.alert-success')).toContainText('Faktura je zaplacená');
  await expect(page.getByTestId('invoice-toggle-paid')).toHaveText('Zrušit označení jako zaplaceno');
  const paidPdf = await downloadPdf(page, 'Stáhnout PDF');
  const paidText = normalizeText(paidPdf.pdf.text);
  expect(paidText).toContain('ZAPLACENO');
  expect(paidText).toContain('Celkem zaplaceno');
  expect(paidText).toContain('Faktura je zaplacena.');
  expect(paidText).not.toContain('Celkem k úhradě');
  expect(paidText).not.toContain('QR PLATBA');
  expect(paidText).not.toContain('STORNOVÁNO');

  /* Filtr Zaplacené + hromadný výběr -------------------------------------- */
  await navTo(page, 'Faktury');
  const filterTabs = page.locator('.filter-tabs');
  await expect(filterTabs.locator('.filter-tab', { hasText: 'Vystavené' })).toContainText('2');
  await expect(filterTabs.locator('.filter-tab', { hasText: 'Zaplacené' })).toContainText('1');
  const wrapperFor = (numberText: string) => page.locator('.invoice-row-wrap', { hasText: numberText });

  // Výběr zaplacené + vystavené: hromadné označení je zakázané.
  await wrapperFor(firstNumber).locator('input[type="checkbox"]').check();
  await wrapperFor(secondNumber).locator('input[type="checkbox"]').check();
  await expect(page.getByTestId('bulk-mark-paid')).toBeDisabled();
  await expect(page.locator('.bulk-bar-count')).toContainText('2');
  await wrapperFor(firstNumber).locator('input[type="checkbox"]').uncheck();

  await page.getByTestId('bulk-mark-paid').click();
  await expect(
    page.getByTestId('toast').filter({ hasText: 'Označeno jako zaplacené: 1 faktura.' }),
  ).toBeVisible();
  await expect(filterTabs.locator('.filter-tab', { hasText: 'Vystavené' })).toContainText('1');
  await expect(filterTabs.locator('.filter-tab', { hasText: 'Zaplacené' })).toContainText('2');

  // Druhá vystavená faktura hromadně jako zaplacená.
  await wrapperFor(thirdNumber).locator('input[type="checkbox"]').check();
  await page.getByTestId('bulk-mark-paid').click();
  await expect(
    page.getByTestId('toast').filter({ hasText: 'Označeno jako zaplacené: 1 faktura.' }),
  ).toBeVisible();
  await expect(filterTabs.locator('.filter-tab', { hasText: 'Vystavené' })).toContainText('0');
  await expect(filterTabs.locator('.filter-tab', { hasText: 'Zaplacené' })).toContainText('3');

  /* Vícenásobné stahování PDF (bez ZIPu) ----------------------------------- */
  const downloads: Array<{ name: string; bytes: Uint8Array }> = [];
  page.on('download', (download) => {
    void (async () => {
      const path = await download.path();
      if (path) {
        downloads.push({ name: download.suggestedFilename(), bytes: new Uint8Array(await readFile(path)) });
      }
    })();
  });
  await page.locator('.filter-tab', { hasText: 'Zaplacené' }).click();
  await expect(page.locator('.invoice-row')).toHaveCount(3);
  await wrapperFor(secondNumber).locator('input[type="checkbox"]').check();
  await wrapperFor(thirdNumber).locator('input[type="checkbox"]').check();
  await expect(page.getByTestId('bulk-download')).toContainText('Stáhnout PDF (2)');
  await page.getByTestId('bulk-download').click();
  await expect.poll(() => downloads.length, { timeout: 15_000 }).toBe(2);
  const names = downloads.map((item) => item.name).sort();
  expect(names).toEqual([`Faktura-${secondNumber}.pdf`, `Faktura-${thirdNumber}.pdf`]);
  for (const item of downloads) {
    const extracted = await extractPdfText(item.bytes);
    const text = normalizeText(extracted.text);
    expect(text).toContain('ZAPLACENO');
    expect(text).toContain(item.name.replace('Faktura-', '').replace('.pdf', ''));
  }

  // Po hromadné akci je výběr vyčištěn.
  await expect(page.locator('.bulk-bar')).toHaveCount(0);

  /* Zaplacená faktura se počítá do hodin a lze ji stornovat ---------------- */
  await navTo(page, 'Výuka');
  await expect(page.getByTestId('attendance-total-invoiced')).toHaveText(/^6\s*h$/);
  await expect(page.getByTestId('attendance-total-remaining')).toHaveText(/^6\s*h$/);

  await navTo(page, 'Faktury');
  await page.locator('.invoice-row', { hasText: firstNumber }).click();
  await page.getByRole('button', { name: 'Stornovat fakturu' }).click();
  const voidDialog = page.locator('dialog.modal[open]');
  await expect(voidDialog).toContainText('Faktura je označená jako zaplacená.');
  await voidDialog.locator('#void-reason').fill('Vráceno po zaplacení');
  await voidDialog.getByTestId('confirm-action').click();
  await expect(page.locator('.title-line .badge')).toHaveText('Stornovaná');
  await expect(page.locator('.detail-aside')).toContainText('Zaplaceno');
  await expect(page.getByRole('button', { name: 'Označit jako zaplaceno' })).toHaveCount(0);

  await navTo(page, 'Výuka');
  await expect(page.getByTestId('attendance-total-invoiced')).toHaveText(/^4\s*h$/);

  /* Student: historie faktur vlevo pod údaji, stav v odznaku ------------- */
  await page.goto(`/studenti/${studentId}`);
  await expect(page.locator('.student-detail-layout .detail-main')).toContainText('Historie faktur');
  await expect(
    page.locator('.student-detail-layout .detail-main section[aria-labelledby="student-history-heading"] .history-row'),
  ).toHaveCount(3);
  await expect(page.locator('.student-detail-layout .detail-aside')).not.toContainText('Historie faktur');
  await expect(page.locator('.title-line .badge')).toHaveText('Pravidelný');
  // Datum narození studenta se do PDF nedostane.
  await navTo(page, 'Faktury');
  await page.locator('.invoice-row', { hasText: secondNumber }).click();
  const pdf = await downloadPdf(page, 'Stáhnout PDF');
  const text = normalizeText(pdf.pdf.text);
  expect(text).toContain(`DATUM VYSTAVENÍ`);
  expect(text).toContain(`Vystavil: ${'Mgr. Adéla Nováková'}`);
  expect(text).not.toContain('Datum narození');
});
