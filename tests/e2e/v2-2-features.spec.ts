import { expect, test } from '@playwright/test';
import {
  PAYER,
  completeOnboarding,
  createPayer,
  createStudent,
  fillNewInvoice,
  issueCurrentInvoice,
  navTo,
} from './helpers';

const ANNA = { name: 'Anna Nováková' };

test('finance: měsíční a kumulativní přehled, kalkulačka, poznámky a součet studenta', async ({
  page,
}) => {
  const targetYear = new Date().getFullYear() + 1;

  await completeOnboarding(page);
  await createPayer(page, PAYER);
  const studentId = await createStudent(page, ANNA, { existing: PAYER.name });

  /* Poznámka jen v detailním zadání lekce; rychlé +1 h ji nemá --------------- */
  await page.locator('#lesson-note').fill('  Minulý čas a otázky  ');
  await page.getByRole('button', { name: 'Přidat lekci' }).click();
  await expect(page.getByTestId('lesson-row')).toContainText('Minulý čas a otázky');
  await expect(page.locator('#lesson-note')).toHaveValue('');
  await expect(page.locator('.lesson-note')).toContainText('Minulý čas a otázky');

  await navTo(page, 'Výuka');
  await page.getByTestId(`attendance-row-${studentId}`).getByTestId('attendance-quick-btn').click();
  await expect(
    page.getByTestId('toast').filter({ hasText: `Studentovi ${ANNA.name} byla přidána lekce 1 h.` }),
  ).toBeVisible();

  await page.goto(`/studenti/${studentId}`);
  await expect(page.getByTestId('lesson-row')).toHaveCount(2);
  await expect(page.locator('.lesson-note')).toHaveCount(1);

  /* Faktury s různým datem vystavení a splatnosti ---------------------------- */
  await fillNewInvoice(page, {
    studentName: ANNA.name,
    issueDate: `${targetYear}-01-20`,
    dueDate: `${targetYear}-02-10`,
    line: { description: 'Výuka – únor', quantity: '4', unit: 'hodina', unitPrice: '350' },
  });
  const februaryNumber = await issueCurrentInvoice(page);
  await page.getByTestId('invoice-toggle-paid').click();
  await expect(page.locator('.title-line .badge')).toHaveText('Zaplaceno');

  await fillNewInvoice(page, {
    studentName: ANNA.name,
    issueDate: `${targetYear}-01-25`,
    dueDate: `${targetYear}-03-05`,
    line: { description: 'Výuka – březen', quantity: '2', unit: 'hodina', unitPrice: '400' },
  });
  const marchNumber = await issueCurrentInvoice(page);

  await fillNewInvoice(page, {
    studentName: ANNA.name,
    issueDate: `${targetYear}-01-26`,
    dueDate: `${targetYear}-02-15`,
    line: { description: 'Stornovaná výuka', quantity: '1', unit: 'hodina', unitPrice: '1000' },
  });
  const voidedNumber = await issueCurrentInvoice(page);
  await page.getByRole('button', { name: 'Stornovat fakturu' }).click();
  const voidDialog = page.locator('dialog.modal[open]');
  await expect(voidDialog.getByRole('heading', { name: 'Stornovat fakturu?' })).toBeVisible();
  await voidDialog.getByTestId('confirm-action').click();
  await expect(page.locator('.title-line .badge')).toHaveText('Stornovaná');

  await fillNewInvoice(page, {
    studentName: ANNA.name,
    issueDate: `${targetYear}-01-27`,
    dueDate: `${targetYear}-02-20`,
    line: { description: 'Koncept výuky', quantity: '1', unit: 'hodina', unitPrice: '600' },
  });
  await page.getByRole('button', { name: 'Uložit koncept' }).click();
  await expect(page).toHaveURL(/\/faktury$/);

  /* Celková částka u studenta: vydané + zaplacené, bez storna a konceptu ----- */
  await page.goto(`/studenti/${studentId}`);
  await expect(page.getByTestId('student-total-invoiced')).toContainText(/2\s*200,00\s*Kč/);

  /* Finanční dashboard ------------------------------------------------------- */
  await navTo(page, 'Finance');
  await expect(page).toHaveURL(/\/finance$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Finanční přehled' })).toBeVisible();

  await page.getByRole('button', { name: 'Další rok' }).click();
  await expect(page.getByTestId('finance-year')).toHaveText(String(targetYear));
  await expect(page.getByTestId('finance-year-amount')).toHaveText(/2\s*200,00\s*Kč/);
  await expect(page.getByTestId('finance-year-hours')).toHaveText(/^6\s*h$/);
  await expect(page.getByTestId('finance-year-count')).toHaveText('2');

  // Patička bez uložené kalkulace: součty fakturace a hodin, u kalkulací pomlčky.
  const financeFooter = page.locator('.finance-table tfoot');
  const footerCells = financeFooter.locator('td');
  await expect(financeFooter).not.toContainText('Kalkulace jsou uvedené u jednotlivých měsíců');
  await expect(footerCells).toHaveCount(5);
  await expect(footerCells.nth(0)).toHaveText(/2\s*200,00\s*Kč/);
  await expect(footerCells.nth(1)).toHaveText(/^6\s*h$/);
  await expect(footerCells.nth(2)).toHaveText('—');
  await expect(footerCells.nth(3)).toHaveText('—');
  await expect(footerCells.nth(4)).toHaveText('—');

  // Únor: podle splatnosti sem patří jen první faktura, ne storno ani koncept.
  await page.locator('.finance-month-btn', { hasText: 'Únor' }).click();
  await expect(page.getByTestId('finance-month-title')).toHaveText(`Únor ${targetYear}`);
  await expect(page.getByTestId('finance-month-amount')).toHaveText(/1\s*400,00\s*Kč/);
  await expect(page.getByTestId('finance-month-hours')).toHaveText(/^4\s*h$/);
  await expect(page.getByTestId('finance-invoice-list')).toHaveCount(1);
  await expect(page.getByTestId('finance-invoice-list')).toContainText(februaryNumber);
  await expect(page.getByTestId('finance-invoice-list')).not.toContainText(marchNumber);
  await expect(page.getByTestId('finance-invoice-list')).not.toContainText(voidedNumber);

  // Kalkulačka: průběžný výpočet, uložení, obnova po reloadu.
  await page.locator('#finance-mandatory').fill('500');
  await page.locator('#finance-expenses').fill('200,50');
  await expect(page.getByTestId('finance-calculator-balance')).toHaveText(/699,50\s*Kč/);
  await page.getByTestId('finance-save').click();
  await expect(
    page.getByTestId('toast').filter({ hasText: `Kalkulace za únor ${targetYear} byla uložena.` }),
  ).toBeVisible();
  await expect(page.getByTestId('finance-save')).toBeDisabled();
  const februaryRow = page
    .locator('.finance-table tbody tr')
    .filter({ has: page.getByRole('button', { name: 'Únor', exact: true }) });
  await expect(februaryRow).toContainText(/500,00\s*Kč/);
  await expect(februaryRow).toContainText(/200,50\s*Kč/);
  await expect(februaryRow).toContainText(/699,50\s*Kč/);

  await page.reload();
  await expect(page.getByTestId('finance-month-title')).toHaveText(`Únor ${targetYear}`);
  await expect(page.locator('#finance-mandatory')).toHaveValue(/500,00/);
  await expect(page.locator('#finance-expenses')).toHaveValue(/200,50/);
  await expect(page.getByTestId('finance-calculator-balance')).toHaveText(/699,50\s*Kč/);

  // Neuložená změna se při přechodu na jiný měsíc potvrzuje.
  await page.locator('#finance-mandatory').fill('600');
  await page.locator('.finance-month-btn', { hasText: 'Březen' }).click();
  const discardDialog = page.locator('dialog.modal[open]');
  await expect(discardDialog.getByRole('heading', { name: 'Zahodit neuložené hodnoty?' })).toBeVisible();
  await discardDialog.getByRole('button', { name: 'Zrušit' }).click();
  await expect(page.getByTestId('finance-month-title')).toHaveText(`Únor ${targetYear}`);
  await expect(page.locator('#finance-mandatory')).toHaveValue('600');
  await page.locator('#finance-mandatory').fill('500');

  // Březen: 800 Kč, 2 h; kumulativně od ledna 2 200 Kč a 6 h.
  await page.locator('.finance-month-btn', { hasText: 'Březen' }).first().click();
  await expect(page.getByTestId('finance-month-title')).toHaveText(`Březen ${targetYear}`);
  await expect(page.getByTestId('finance-month-amount')).toHaveText(/800,00\s*Kč/);
  await expect(page.getByTestId('finance-month-hours')).toHaveText(/^2\s*h$/);
  await expect(page.getByTestId('finance-invoice-list')).toContainText(marchNumber);

  // Patička sčítá sloupce: jen uložený únor, ne březnová fakturace bez kalkulace.
  await expect(footerCells.nth(0)).toHaveText(/2\s*200,00\s*Kč/);
  await expect(footerCells.nth(1)).toHaveText(/^6\s*h$/);
  await expect(footerCells.nth(2)).toHaveText(/500,00\s*Kč/);
  await expect(footerCells.nth(3)).toHaveText(/200,50\s*Kč/);
  await expect(footerCells.nth(4)).toHaveText(/699,50\s*Kč/);

  await page.getByRole('button', { name: 'Kumulativně od ledna' }).click();
  const cumulativeMarchRow = page
    .locator('.finance-table tbody tr')
    .filter({ has: page.getByRole('button', { name: 'Březen', exact: true }) });
  await expect(cumulativeMarchRow).toContainText(/800,00\s*Kč/);
  await expect(cumulativeMarchRow).toContainText(/2\s*200,00\s*Kč/);
  await expect(cumulativeMarchRow).toContainText(/2\s*h/);
  await expect(cumulativeMarchRow).toContainText(/6\s*h/);
});
