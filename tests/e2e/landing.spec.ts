import { expect, test } from '@playwright/test';
import {
  PAYER,
  STUDENT,
  addDays,
  completeOnboarding,
  createPayer,
  createStudent,
  fillNewInvoice,
  issueCurrentInvoice,
  localToday,
} from './helpers';

const OVERDUE_TODO = '[data-testid="home-todo-overdue"]';
const OVERDRAWN_TODO = '[data-testid="home-todo-overdrawn"]';
const BACKUP_TODO = '[data-testid="home-todo-backup"]';
const DRAFTS_TODO = '[data-testid="home-todo-drafts"]';

test('úvodní přehled na prázdných datech nabídne moduly a nezobrazí zbytečná upozornění', async ({
  page,
}) => {
  await completeOnboarding(page);
  await page.goto('/');

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Dobrý den' })).toBeVisible();
  await expect(page.locator('.sidebar .nav-link', { hasText: 'Přehled' })).toHaveClass(/active/);
  await expect(page.locator('.home-module-card')).toHaveCount(6);
  await expect(page.getByTestId('home-module-faktury')).toContainText('Zatím žádné faktury');
  await expect(page.getByTestId('home-module-vyuka')).toContainText('Zatím žádní aktivní studenti');
  await expect(page.getByTestId('home-module-studenti')).toContainText('Zatím žádní aktivní studenti');
  await expect(page.getByTestId('home-module-nastaveni')).not.toContainText('Poslední záloha');
  await expect(page.locator('.home-todo')).toHaveCount(0);

  await expect(page.getByRole('link', { name: 'Nová faktura' })).toHaveAttribute('href', '/faktury/nova');
  await expect(page.getByRole('link', { name: 'Zapsat lekci' })).toHaveAttribute('href', '/vyuka');
  await page.getByTestId('home-module-faktury').click();
  await expect(page).toHaveURL(/\/faktury$/);
});

test('úvodní přehled ukáže upozornění, kontext karet i odkazy do filtrovaných faktur', async ({
  page,
}) => {
  await completeOnboarding(page);
  await createPayer(page, PAYER);
  const studentId = await createStudent(page, STUDENT, { existing: PAYER.name });

  const today = localToday();
  const issueDate = addDays(today, -10);
  const dueDate = addDays(today, -1);

  /* Vystavená faktura po splatnosti: 2 h × 350 Kč = 700 Kč. */
  await fillNewInvoice(page, {
    studentName: STUDENT.name,
    issueDate,
    dueDate,
    line: { description: 'Výuka angličtiny', quantity: '2', unit: 'hodina', unitPrice: '350' },
  });
  await issueCurrentInvoice(page);

  /* Odučené 3 h proti 2 naplaceným hodinám → přečerpáno 1 h. */
  await page.goto(`/studenti/${studentId}`);
  await page.locator('#lesson-hours').fill('3');
  await page.getByRole('button', { name: 'Přidat lekci' }).click();
  await expect(page.getByTestId('lesson-row')).toHaveCount(1);

  /* Rozpracovaný koncept. */
  await fillNewInvoice(page, {
    studentName: STUDENT.name,
    line: { description: 'Výuka angličtiny', quantity: '1', unit: 'hodina', unitPrice: '350' },
  });
  await page.getByRole('button', { name: 'Uložit koncept' }).click();
  await expect(page).toHaveURL(/\/faktury$/);

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Dobrý den' })).toBeVisible();

  await expect(page.locator(OVERDUE_TODO)).toContainText('1 faktura po splatnosti');
  await expect(page.locator(OVERDUE_TODO)).toContainText(/700\sKč/);
  await expect(page.locator(OVERDRAWN_TODO)).toContainText('1 aktivní student s přečerpanými hodinami');
  await expect(page.locator(OVERDRAWN_TODO)).toContainText(`${STUDENT.name} (−1 h)`);
  await expect(page.locator(BACKUP_TODO)).toContainText('Záloha zatím nebyla vytvořena');
  await expect(page.locator(DRAFTS_TODO)).toContainText('1 koncept čeká na dokončení');

  await expect(page.getByTestId('home-module-faktury')).toContainText(/K úhradě 700\sKč · 1 faktura/);
  await expect(page.getByTestId('home-module-vyuka')).toContainText('Přečerpáno 1 h');
  await expect(page.getByTestId('home-module-studenti')).toContainText('1 aktivní student');
  await expect(page.getByTestId('home-module-nastaveni')).not.toContainText('Poslední záloha');

  /* Odkaz na faktury po splatnosti otevře aktivní filtr a jen příslušnou fakturu. */
  await page.locator(OVERDUE_TODO).click();
  await expect(page).toHaveURL(/\/faktury\?filtr=po-splatnosti$/);
  await expect(page.locator('.filter-tab.active')).toContainText('Po splatnosti');
  await expect(page.locator('.filter-tab.active .filter-count')).toHaveText('1');
  await expect(page.locator('.invoice-row')).toHaveCount(1);
  await expect(page.locator('.invoice-row')).toContainText(STUDENT.name);

  /* Koncept vede na předfiltrovaný seznam konceptů. */
  await page.goto('/');
  await page.locator(DRAFTS_TODO).click();
  await expect(page).toHaveURL(/\/faktury\?filtr=koncepty$/);
  await expect(page.locator('.filter-tab.active')).toContainText('Koncepty');
  await expect(page.locator('.invoice-row')).toHaveCount(1);
  await expect(page.locator('.invoice-row')).toContainText('Koncept');

  /* Odkaz na zálohu otevře rovnou kartu zálohy v nastavení. */
  await page.goto('/');
  await page.locator(BACKUP_TODO).click();
  await expect(page).toHaveURL(/\/nastaveni#zaloha$/);
  await expect(page.getByRole('heading', { name: 'Záloha a obnova dat' })).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Stáhnout zálohu' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^faktury-zaloha-\d{4}-\d{2}-\d{2}\.json$/);
  await expect(page.getByTestId('toast').filter({ hasText: 'Záloha byla stažena' })).toBeVisible();

  await page.goto('/');
  await expect(page.locator(BACKUP_TODO)).toHaveCount(0);
  await expect(page.getByTestId('home-module-nastaveni')).toContainText('Poslední záloha dnes');
  await expect(page.locator(OVERDUE_TODO)).toBeVisible();
  await expect(page.locator(OVERDRAWN_TODO)).toBeVisible();
  await expect(page.locator(DRAFTS_TODO)).toBeVisible();
});
