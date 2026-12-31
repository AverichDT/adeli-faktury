import { chromium, expect, test } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PAYER, STUDENT, SUPPLIER, createPayer, createStudent, fillSupplierSettings, navTo } from './helpers';

/**
 * Simuluje skutečný "restart prohlížeče" na stejném profilu a stejné adrese
 * (http://127.0.0.1:47822): data v IndexedDB musí po zavření a novém spuštění
 * prohlížeče zůstat dostupná.
 */
test('restart prohlížeče se stejným profilem a adresou zachová data', async ({ baseURL }) => {
  const userDataDir = await mkdtemp(path.join(os.tmpdir(), 'adeli-faktury-profil-'));
  const origin = baseURL!;

  try {
    /* První spuštění: onboarding, odběratel a student ---------------------- */
    let context = await chromium.launchPersistentContext(userDataDir, {
      locale: 'cs-CZ',
      viewport: { width: 1440, height: 960 },
    });
    let page = context.pages()[0] ?? (await context.newPage());

    await page.goto(`${origin}/`);
    await expect(page).toHaveURL(/\/nastaveni\?prvni=1$/);
    await fillSupplierSettings(page);
    await page.getByRole('button', { name: 'Uložit nastavení' }).click();
    await expect(page).toHaveURL(/\/faktury$/);
    await createPayer(page, PAYER);
    await createStudent(page, { name: STUDENT.name }, { existing: PAYER.name });
    await context.close();

    /* "Restart prohlížeče": stejný profil, stejná adresa ------------------- */
    context = await chromium.launchPersistentContext(userDataDir, {
      locale: 'cs-CZ',
      viewport: { width: 1440, height: 960 },
    });
    page = context.pages()[0] ?? (await context.newPage());

    await page.goto(`${origin}/`);
    // Žádné přesměrování na první nastavení – dodavatel je uložený a načte se úvodní přehled.
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Dobrý den' })).toBeVisible();
    await expect(page.getByTestId('home-module-studenti')).toContainText('1 aktivní student');

    await navTo(page, 'Odběratelé');
    await expect(page.locator('.customer-row')).toHaveCount(1);
    await expect(page.locator('.customer-row')).toContainText(PAYER.name);
    await expect(page.locator('.customer-row')).toContainText(PAYER.email);

    await navTo(page, 'Studenti');
    await expect(page.locator('.customer-row')).toHaveCount(1);
    await expect(page.locator('.customer-row')).toContainText(STUDENT.name);
    await expect(page.locator('.customer-row')).toContainText('Odběratel: Jana Nováková');

    await navTo(page, 'Výuka');
    await expect(page.locator('[data-testid^="attendance-row-"]')).toHaveCount(1);

    await navTo(page, 'Nastavení');
    await expect(page.locator('#settings-name')).toHaveValue(SUPPLIER.name);
    await expect(page.locator('#settings-iban')).toHaveValue(SUPPLIER.iban);
    await expect(page.locator('#settings-next-number')).toHaveValue('1');
    await context.close();
  } finally {
    await rm(userDataDir, { recursive: true, force: true }).catch(() => undefined);
  }
});
