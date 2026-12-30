import { expect, test } from '@playwright/test';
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

const ANNA = { name: 'Anna Nováková' };
const JAKUB = { name: 'Jakub Novák' };

const EMA = {
  name: 'Ema Svobodová',
  street: 'Slunečná 7',
  city: 'Brno',
  postalCode: '602 00',
  email: 'ema@example.cz',
};

test('výuka: hodiny ze všech řádků, rychlé lekce, přečerpání, odebrané lekce, storno i koncept', async ({
  page,
}) => {
  const year = new Date().getFullYear();
  const firstNumber = defaultInvoiceNumber(year, 1);
  const secondNumber = defaultInvoiceNumber(year, 2);

  await completeOnboarding(page);
  await createPayer(page, PAYER);
  // Sourozenci (různí studenti) sdílejí jednoho odběratele – každý má vlastní zůstatek.
  const annaId = await createStudent(page, { name: ANNA.name }, { existing: PAYER.name });
  const jakubId = await createStudent(page, { name: JAKUB.name }, { existing: PAYER.name });

  /* Faktury: Anna 6 + 2 h (všechny řádky se sčítají), Jakub 2 h ------------ */
  await fillNewInvoice(page, {
    studentName: ANNA.name,
    line: { description: 'Výuka angličtiny – listopad', quantity: '6', unit: 'hodina', unitPrice: '350' },
    secondLine: { description: 'Konverzace – listopad', quantity: '2', unit: 'hodina', unitPrice: '400' },
  });
  await expect(page.getByTestId('summary-total')).toHaveText('2 900,00 Kč');
  const annaNumber = await issueCurrentInvoice(page);
  expect(annaNumber).toBe(firstNumber);

  await fillNewInvoice(page, {
    studentName: JAKUB.name,
    line: { description: 'Výuka angličtiny – Jakub', quantity: '2', unit: 'hodina', unitPrice: '350' },
  });
  const jakubNumber = await issueCurrentInvoice(page);
  expect(jakubNumber).toBe(secondNumber);

  /* Přehled Výuka: součty i řádky po studentech ---------------------------- */
  await navTo(page, 'Výuka');
  await expect(page).toHaveURL(/\/vyuka$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Výuka a zbývající hodiny' })).toBeVisible();
  const totalRemaining = page.getByTestId('attendance-total-remaining');
  const totalInvoiced = page.getByTestId('attendance-total-invoiced');
  const totalTaught = page.getByTestId('attendance-total-taught');
  const annaRemainingRow = page.getByTestId(`attendance-remaining-${annaId}`);
  const jakubRemainingRow = page.getByTestId(`attendance-remaining-${jakubId}`);

  await expect(totalInvoiced).toHaveText(/^10\s*h$/);
  await expect(totalTaught).toHaveText(/^0\s*h$/);
  await expect(totalRemaining).toHaveText(/^10\s*h$/);
  await expect(page.locator('[data-testid^="attendance-row-"]')).toHaveCount(2);
  await expect(page.getByTestId(`attendance-row-${annaId}`)).toContainText(`Odběratel: ${PAYER.name}`);
  await expect(annaRemainingRow).toHaveText(/^8\s*h$/);
  await expect(jakubRemainingRow).toHaveText(/^2\s*h$/);

  /* Karta studenta Anny: výchozí lekce 1 h, stepper +0,5 h, validace -------- */
  await page.getByTestId(`attendance-row-${annaId}`).getByRole('link', { name: ANNA.name }).click();
  await expect(page).toHaveURL(new RegExp(`/studenti/${annaId}$`));
  await expect(page.getByRole('heading', { name: 'Výuka a zbývající hodiny' })).toBeVisible();
  const annaRemaining = page.getByTestId('student-remaining');
  const annaInvoiced = page.getByTestId('student-invoiced');
  const annaTaught = page.getByTestId('student-taught');

  await expect(annaRemaining).toHaveText(/^8\s*h$/);
  await expect(annaInvoiced).toHaveText(/^8\s*h$/);
  await expect(annaTaught).toHaveText(/^0\s*h$/);
  await expect(page.locator('#lesson-hours')).toHaveValue('1');

  await page.getByRole('button', { name: 'Přidat lekci' }).click();
  await expect(page.getByTestId('lesson-row')).toHaveCount(1);
  await expect(annaTaught).toHaveText(/^1\s*h$/);
  await expect(annaRemaining).toHaveText(/^7\s*h$/);
  await expect(page.locator('#lesson-hours')).toHaveValue('1');

  await page.getByRole('button', { name: 'Zvýšit o 0,5 hodiny' }).click();
  await expect(page.locator('#lesson-hours')).toHaveValue('1,5');
  await page.getByRole('button', { name: 'Přidat lekci' }).click();
  await expect(page.getByTestId('lesson-row')).toHaveCount(2);
  await expect(annaTaught).toHaveText(/^2,5\s*h$/);
  await expect(annaRemaining).toHaveText(/^5,5\s*h$/);

  // Neplatný počet hodin se neuloží a ukáže českou hlášku.
  await page.locator('#lesson-hours').fill('9');
  await page.getByRole('button', { name: 'Přidat lekci' }).click();
  await expect(page.locator('#lesson-hours-error')).toHaveText('Jedna lekce může mít nejvýše 8 hodin.');
  await expect(page.getByTestId('lesson-row')).toHaveCount(2);
  await page.locator('#lesson-hours').fill('0');
  await page.getByRole('button', { name: 'Přidat lekci' }).click();
  await expect(page.locator('#lesson-hours-error')).toHaveText('Počet hodin musí být větší než 0.');
  await expect(page.getByTestId('lesson-row')).toHaveCount(2);

  /* Zpět na přehled: součty se propíšou ------------------------------------- */
  await navTo(page, 'Výuka');
  await expect(totalInvoiced).toHaveText(/^10\s*h$/);
  await expect(totalTaught).toHaveText(/^2,5\s*h$/);
  await expect(totalRemaining).toHaveText(/^7,5\s*h$/);
  await expect(annaRemainingRow).toHaveText(/^5,5\s*h$/);

  /* Rychlé „+1 h“ pro Jakuba → 0 h → přečerpáno (záporný zůstatek) ---------- */
  const jakubQuick = page.getByTestId(`attendance-row-${jakubId}`).getByTestId('attendance-quick-btn');
  await expect(jakubQuick).toContainText('+1 h');

  await jakubQuick.click();
  await expect(jakubRemainingRow).toHaveText(/^1\s*h$/);
  await expect(totalRemaining).toHaveText(/^6,5\s*h$/);
  await expect(
    page.getByTestId('toast').filter({ hasText: `Studentovi ${JAKUB.name} byla přidána lekce 1 h.` }),
  ).toBeVisible();

  await jakubQuick.click();
  await expect(jakubRemainingRow).toHaveText(/^0\s*h$/);
  await expect(jakubRemainingRow).toHaveClass(/hours-zero/);
  await expect(totalRemaining).toHaveText(/^5,5\s*h$/);

  await jakubQuick.click();
  await expect(jakubRemainingRow).toContainText('-1');
  await expect(jakubRemainingRow).toContainText('přečerpáno');
  await expect(jakubRemainingRow).toHaveClass(/hours-negative/);
  await expect(totalTaught).toHaveText(/^5,5\s*h$/);
  await expect(totalRemaining).toHaveText(/^4,5\s*h$/);

  /* Odebrání omylem zapsané lekce s potvrzením ------------------------------ */
  await page.getByTestId(`attendance-row-${jakubId}`).getByRole('link', { name: JAKUB.name }).click();
  await expect(page).toHaveURL(new RegExp(`/studenti/${jakubId}$`));
  const jakubRemaining = page.getByTestId('student-remaining');
  const jakubTaught = page.getByTestId('student-taught');
  await expect(jakubRemaining).toContainText('-1');
  await expect(jakubRemaining).toContainText('přečerpáno');
  await expect(jakubTaught).toHaveText(/^3\s*h$/);
  await expect(page.getByTestId('lesson-row')).toHaveCount(3);

  await page.getByTestId('lesson-row').first().getByRole('button', { name: 'Odebrat' }).click();
  const removeDialog = page.locator('dialog.modal[open]');
  await expect(removeDialog.getByRole('heading', { name: 'Odebrat lekci?' })).toBeVisible();
  await expect(removeDialog).toContainText('1 h');
  await removeDialog.getByTestId('confirm-action').click();
  await expect(page.locator('dialog.modal[open]')).toHaveCount(0);
  await expect(page.getByTestId('lesson-row')).toHaveCount(2);
  await expect(jakubTaught).toHaveText(/^2\s*h$/);
  await expect(jakubRemaining).toHaveText(/^0\s*h$/);
  await expect(jakubRemaining).not.toContainText('přečerpáno');
  await expect(page.getByTestId('toast').filter({ hasText: 'Lekce byla odebrána.' })).toBeVisible();

  /* Storno Anny faktury → její hodiny se odečtou (přečerpáno) --------------- */
  await navTo(page, 'Faktury');
  await page.locator('.invoice-row', { hasText: firstNumber }).click();
  await expect(page).toHaveURL(/\/faktury\/[0-9a-f-]{36}$/);
  await page.getByRole('button', { name: 'Stornovat fakturu' }).click();
  const voidDialog = page.locator('dialog.modal[open]');
  await expect(voidDialog.getByRole('heading', { name: 'Stornovat fakturu?' })).toBeVisible();
  await voidDialog.locator('#void-reason').fill('Storno – hodiny se vrací do zůstatku');
  await voidDialog.getByTestId('confirm-action').click();
  await expect(page.locator('dialog.modal[open]')).toHaveCount(0);
  await expect(page.locator('.title-line .badge')).toHaveText('Stornovaná');

  await navTo(page, 'Výuka');
  await expect(totalInvoiced).toHaveText(/^2\s*h$/);
  await expect(totalTaught).toHaveText(/^4,5\s*h$/);
  await expect(annaRemainingRow).toContainText('-2,5');
  await expect(annaRemainingRow).toContainText('přečerpáno');
  await expect(annaRemainingRow).toHaveClass(/hours-negative/);
  await expect(totalRemaining).toContainText('-2,5');
  await expect(totalRemaining).toContainText('přečerpáno');

  /* Koncept se do zůstatku nepočítá ----------------------------------------- */
  await fillNewInvoice(page, {
    studentName: ANNA.name,
    line: { description: 'Koncept výuky', quantity: '6', unit: 'hodina', unitPrice: '350' },
  });
  await page.getByRole('button', { name: 'Uložit koncept' }).click();
  await expect(page).toHaveURL(/\/faktury$/);
  await expect(page.locator('.invoice-row')).toHaveCount(3);

  await navTo(page, 'Výuka');
  await expect(totalInvoiced).toHaveText(/^2\s*h$/);
  await expect(totalTaught).toHaveText(/^4,5\s*h$/);
  await expect(annaRemainingRow).toContainText('-2,5');
  await expect(annaRemainingRow).toContainText('přečerpáno');

  /* Ukončený student se v přehledu nezobrazuje, karta zůstává funkční ------ */
  await page.goto(`/studenti/${annaId}`);
  await expect(page.getByRole('heading', { level: 1, name: ANNA.name })).toBeVisible();
  await page.getByRole('button', { name: 'Ukončit studium', exact: true }).click();
  const archiveDialog = page.locator('dialog.modal[open]');
  await expect(archiveDialog.getByRole('heading', { name: 'Ukončit studium?' })).toBeVisible();
  await archiveDialog.getByTestId('confirm-action').click();
  await expect(page.locator('dialog.modal[open]')).toHaveCount(0);
  await expect(page.locator('.title-line .badge')).toHaveText('Ukončeno');
  await expect(page.locator('.attendance-archived-note')).toBeVisible();
  await expect(page.locator('#lesson-hours')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Přidat lekci' })).toHaveCount(0);
  await expect(annaRemaining).toContainText('-2,5');
  await expect(annaTaught).toHaveText(/^2,5\s*h$/);
  await expect(page.getByTestId('lesson-row')).toHaveCount(2);

  // Odebírat lekce lze i archivovanému studentovi (oprava omylu).
  // Nejnovejší lekce Anny má 1,5 h; po jejím odebrání zbývá 1 h odučená → -1 h.
  await page.getByTestId('lesson-row').first().getByRole('button', { name: 'Odebrat' }).click();
  const archivedRemoveDialog = page.locator('dialog.modal[open]');
  await expect(archivedRemoveDialog.getByRole('heading', { name: 'Odebrat lekci?' })).toBeVisible();
  await expect(archivedRemoveDialog).toContainText('1,5 h');
  await archivedRemoveDialog.getByTestId('confirm-action').click();
  await expect(page.getByTestId('lesson-row')).toHaveCount(1);
  await expect(annaRemaining).toContainText('-1');
  await expect(annaRemaining).toContainText('přečerpáno');
  await expect(annaTaught).toHaveText(/^1\s*h$/);

  await navTo(page, 'Výuka');
  await expect(page.getByTestId(`attendance-row-${annaId}`)).toHaveCount(0);
  await expect(page.getByTestId(`attendance-row-${jakubId}`)).toHaveCount(1);
  await expect(page.locator('[data-testid^="attendance-row-"]')).toHaveCount(1);
  await expect(totalInvoiced).toHaveText(/^2\s*h$/);
  await expect(totalTaught).toHaveText(/^2\s*h$/);
  await expect(totalRemaining).toHaveText(/^0\s*h$/);

  // Obnovení mezi aktivní studenty vrátí řádek i lekce do přehledu.
  await page.goto(`/studenti/${annaId}`);
  await page.getByRole('button', { name: 'Obnovit mezi aktivní' }).click();
  await expect(page.locator('.title-line .badge')).toHaveText('Pravidelný');
  await expect(page.locator('#lesson-hours')).toHaveValue('1');
  await expect(annaRemaining).toContainText('-1');
  await expect(annaRemaining).toContainText('přečerpáno');
  await navTo(page, 'Výuka');
  await expect(page.getByTestId(`attendance-row-${annaId}`)).toHaveCount(1);
  await expect(totalRemaining).toContainText('-1');
  await expect(totalRemaining).toContainText('přečerpáno');
});

test('student bez odběratele: vytvoření odběratele ze studenta a PDF bez řádku Za studenta', async ({
  page,
}) => {
  const year = new Date().getFullYear();
  await completeOnboarding(page);
  const emaId = await createStudent(page, { name: EMA.name }, 'none');
  await expect(page.getByText('Výchozí odběratel zatím není určen', { exact: true })).toBeVisible();

  // Odběratele lze vytvořit přímo z karty studenta – jméno je předvyplněné.
  await page.getByRole('button', { name: 'Vytvořit odběratele ze studenta' }).click();
  const dialog = page.locator('dialog.modal[open]');
  await expect(dialog.getByRole('heading', { name: 'Vytvořit odběratele ze studenta' })).toBeVisible();
  await expect(dialog.locator('#create-payer-name')).toHaveValue(EMA.name);
  await dialog.locator('#create-payer-street').fill(EMA.street);
  await dialog.locator('#create-payer-city').fill(EMA.city);
  await dialog.locator('#create-payer-postalCode').fill(EMA.postalCode);
  await dialog.locator('#create-payer-email').fill(EMA.email);
  await dialog.getByRole('button', { name: 'Vytvořit a nastavit' }).click();
  await expect(page.locator('dialog.modal[open]')).toHaveCount(0);
  await expect(
    page.getByTestId('toast').filter({ hasText: 'byl vytvořen a nastaven jako výchozí' }),
  ).toBeVisible();
  await expect(page.getByText(`Výchozí odběratel: ${EMA.name}`, { exact: true })).toBeVisible();

  // Student hradí sám → na faktuře není řádek „Za studenta“.
  await fillNewInvoice(page, {
    studentName: EMA.name,
    payerName: EMA.name,
    line: { description: 'Výuka angličtiny – Ema', quantity: '3', unit: 'hodina', unitPrice: '350' },
  });
  await expect(page.locator('#invoice-payer option:checked')).toContainText(EMA.name);
  await expect(page.locator('.selected-customer')).not.toContainText('Za studenta');
  const number = await issueCurrentInvoice(page);
  expect(number).toBe(defaultInvoiceNumber(year, 1));
  await expect(page.locator('.detail-aside')).toContainText(EMA.name);
  await expect(page.locator('.detail-aside')).toContainText(EMA.street);

  const pdf = await downloadPdf(page, 'Stáhnout PDF');
  const text = normalizeText(pdf.pdf.text);
  expect(text).toContain(EMA.name);
  expect(text).toContain(EMA.street);
  expect(text).toContain('QR PLATBA');
  expect(text).not.toContain('Za studenta');

  // Výuka: 3 h nafakturováno, po lekci 1,5 h zbývá 1,5 h.
  await navTo(page, 'Výuka');
  await expect(page.getByTestId('attendance-total-invoiced')).toHaveText(/^3\s*h$/);
  await expect(page.getByTestId('attendance-total-remaining')).toHaveText(/^3\s*h$/);
  await page.goto(`/studenti/${emaId}`);
  await expect(page.getByTestId('student-remaining')).toHaveText(/^3\s*h$/);
  await page.locator('#lesson-hours').fill('1,5');
  await page.getByRole('button', { name: 'Přidat lekci' }).click();
  await expect(page.getByTestId('student-taught')).toHaveText(/^1,5\s*h$/);
  await expect(page.getByTestId('student-remaining')).toHaveText(/^1,5\s*h$/);

  // Odběratel vzniklý ze studenta je propojený se studentem.
  await navTo(page, 'Odběratelé');
  await expect(page.locator('.customer-row')).toHaveCount(1);
  await expect(page.locator('.customer-row')).toContainText(EMA.name);
  await expect(page.locator('.customer-row')).toContainText(EMA.email);
  await page.locator('.customer-name-link', { hasText: EMA.name }).click();
  await expect(page).toHaveURL(/\/odberatele\/[0-9a-f-]{36}$/);
  await expect(
    page.locator('section[aria-labelledby="payer-students-heading"] .history-row'),
  ).toContainText(EMA.name);
  await expect(
    page.locator('section[aria-labelledby="payer-history-heading"] .history-row'),
  ).toContainText(number);
});
