import { expect, test, type Page, type Route } from '@playwright/test';
import {
  PAYER,
  STUDENT,
  completeOnboarding,
  createPayer,
  createStudent,
  defaultInvoiceNumber,
  fillNewInvoice,
  issueCurrentInvoice,
  navTo,
} from './helpers';

const DEFAULT_CLIENT_ID = '877651899677-rih9r9fpplnipdkvaosporkq085r9cb1.apps.googleusercontent.com';
const CLIENT_ID = '123456789012-e2eclient.apps.googleusercontent.com';
const GMAIL_ADDRESS = 'adela.e2e@gmail.com';
const ACCESS_TOKEN = 'e2e-access-token';

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'authorization, content-type, accept',
};

const FAKE_GIS_SCRIPT = `
window.google = {
  accounts: {
    oauth2: {
      initTokenClient: function (config) {
        window.__gmailTestConfig = { client_id: config.client_id, scope: config.scope };
        return {
          requestAccessToken: function () {
            window.__gmailAuthRequests = (window.__gmailAuthRequests || 0) + 1;
            setTimeout(function () {
              config.callback({
                access_token: '${ACCESS_TOKEN}',
                expires_in: 3600,
                token_type: 'Bearer',
                scope: config.scope
              });
            }, 0);
          }
        };
      },
      revoke: function (token, done) {
        window.__gmailRevoked = token;
        if (done) done();
      }
    }
  }
};
`;

interface CapturedSend {
  authorization: string;
  raw: string;
}

function decodeBase64Url(value: string): string {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function decodeSubject(headerValue: string): string {
  return headerValue
    .replace(/\r\n[ \t]+/g, '')
    .split(/(=\?UTF-8\?B\?[^?]+\?=)/g)
    .map((chunk) => {
      const match = chunk.match(/^=\?UTF-8\?B\?([^?]+)\?=$/);
      return match ? Buffer.from(match[1], 'base64').toString('utf8') : chunk;
    })
    .join('');
}

async function fulfillPreflight(route: Route): Promise<void> {
  await route.fulfill({ status: 204, headers: CORS_HEADERS });
}

async function installGoogleMocks(page: Page): Promise<CapturedSend[]> {
  const capturedSends: CapturedSend[] = [];

  await page.route('https://accounts.google.com/gsi/client', async (route) => {
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE_GIS_SCRIPT });
  });

  await page.route('https://www.googleapis.com/oauth2/v3/userinfo', async (route) => {
    if (route.request().method() === 'OPTIONS') {
      await fulfillPreflight(route);
      return;
    }
    expect(route.request().headers()['authorization']).toBe(`Bearer ${ACCESS_TOKEN}`);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: CORS_HEADERS,
      body: JSON.stringify({ email: GMAIL_ADDRESS, email_verified: true }),
    });
  });

  await page.route('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') {
      await fulfillPreflight(route);
      return;
    }
    const body = JSON.parse(request.postData() ?? '{}') as { raw?: string };
    capturedSends.push({
      authorization: request.headers()['authorization'] ?? '',
      raw: body.raw ?? '',
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: CORS_HEADERS,
      body: JSON.stringify({ id: 'e2e-message-1', threadId: 'e2e-thread-1' }),
    });
  });

  return capturedSends;
}

/**
 * Simulates Google OAuth + Gmail API with page.route, so the complete
 * browser-only Gmail flow is exercised without real Google credentials.
 */
test('Gmail: nastavení Client ID, připojení účtu a odeslání faktury s PDF přílohou', async ({ page }) => {
  const capturedSends = await installGoogleMocks(page);
  const year = new Date().getFullYear();
  const invoiceNumber = defaultInvoiceNumber(year, 1);

  await completeOnboarding(page);
  await createPayer(page, PAYER);
  await createStudent(page, { name: STUDENT.name }, { existing: PAYER.name });
  await fillNewInvoice(page, {
    issueDate: `${year}-11-15`,
    line: { description: 'Výuka angličtiny – listopad', quantity: '8', unitPrice: '350' },
  });
  const issuedNumber = await issueCurrentInvoice(page);
  expect(issuedNumber).toBe(invoiceNumber);

  /* Nastavení Gmailu ------------------------------------------------------- */
  await navTo(page, 'Nastavení');
  const gmailCard = page.locator('#gmail');
  await expect(gmailCard).toBeVisible();
  await expect(gmailCard.getByTestId('gmail-origin')).toHaveText('http://127.0.0.1:47822');
  await expect(gmailCard.locator('#gmail-client-id')).toHaveValue(DEFAULT_CLIENT_ID);
  await expect(gmailCard.getByTestId('gmail-connect')).toBeEnabled();

  await gmailCard.locator('#gmail-client-id').fill('nespravny-client-id');
  await gmailCard.getByRole('button', { name: 'Uložit Client ID' }).click();
  await expect(gmailCard.locator('#gmail-client-id-error')).toContainText('apps.googleusercontent.com');

  await gmailCard.locator('#gmail-client-id').fill(CLIENT_ID);
  await gmailCard.getByRole('button', { name: 'Uložit Client ID' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Google Client ID bylo uloženo.' })).toBeVisible();
  await expect(gmailCard.getByTestId('gmail-connect')).toBeEnabled();

  await gmailCard.getByTestId('gmail-connect').click();
  await expect(gmailCard.getByText('Gmail je připojený')).toBeVisible();
  await expect(gmailCard).toContainText(GMAIL_ADDRESS);
  const tokenConfig = await page.evaluate(
    () => (window as unknown as { __gmailTestConfig?: { client_id: string; scope: string } }).__gmailTestConfig,
  );
  expect(tokenConfig?.client_id).toBe(CLIENT_ID);
  expect(tokenConfig?.scope).toContain('https://www.googleapis.com/auth/gmail.send');

  /* Odeslání faktury z detailu -------------------------------------------- */
  await navTo(page, 'Faktury');
  await page.locator('.invoice-row', { hasText: invoiceNumber }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Faktura č. ${invoiceNumber}`);
  await expect(page.getByRole('button', { name: 'Stáhnout PDF', exact: true })).toBeEnabled();

  await page.getByRole('button', { name: 'E-mail', exact: true }).click();
  const emailDialog = page.locator('dialog.modal[open]');
  await expect(emailDialog.getByRole('heading', { name: `E-mail k faktuře č. ${invoiceNumber}` })).toBeVisible();
  await expect(emailDialog.getByText('Odeslání přes Gmail', { exact: true })).toBeVisible();
  const sendButton = emailDialog.getByTestId('email-gmail-send');
  await expect(sendButton).toBeEnabled();
  await expect(sendButton).toHaveText('Odeslat přes Gmail');

  await sendButton.click();
  await expect(emailDialog.getByText('E-mail byl odeslán')).toBeVisible();
  await expect(emailDialog).toContainText(PAYER.email);
  await expect(sendButton).toHaveText('Odeslat znovu přes Gmail');
  await expect(page.getByTestId('toast').filter({ hasText: `byl odeslán na ${PAYER.email}` })).toBeVisible();

  expect(capturedSends).toHaveLength(1);
  expect(capturedSends[0].authorization).toBe(`Bearer ${ACCESS_TOKEN}`);
  const mime = decodeBase64Url(capturedSends[0].raw);

  expect(mime).toContain(`<${GMAIL_ADDRESS}>`);
  expect(mime).toContain(`To: ${PAYER.email}\r\n`);
  expect(mime).toContain('Reply-To: adela@example.cz\r\n');
  const subject = mime.match(/^Subject: ((?:[^\r\n]|\r\n[ \t])*)/m)?.[1] ?? '';
  expect(decodeSubject(subject)).toBe(`Lekce angličtiny - Faktura č. ${invoiceNumber}`);
  expect(mime).toContain(`Content-Type: application/pdf; name="Faktura-${invoiceNumber}.pdf"\r\n`);
  expect(mime).toContain(`Content-Disposition: attachment; filename="Faktura-${invoiceNumber}.pdf"\r\n`);

  const textPart = mime.split('Content-Transfer-Encoding: base64\r\n\r\n')[1]?.split('\r\n--')[0] ?? '';
  const bodyText = Buffer.from(textPart.replace(/\r\n/g, ''), 'base64')
    .toString('utf8')
    .replace(/\u00a0/g, ' ');
  expect(bodyText).toContain('Krásný den,');
  expect(bodyText).toContain(`v příloze zasílám fakturu č. ${invoiceNumber} na částku 2 800,00 Kč splatnou dne`);
  expect(bodyText).not.toContain('@');

  const attachmentPart = mime.split('Content-Transfer-Encoding: base64\r\n\r\n')[2]?.split('\r\n--')[0] ?? '';
  const pdfBytes = Buffer.from(attachmentPart.replace(/\r\n/g, ''), 'base64');
  expect(pdfBytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  expect(pdfBytes.length).toBeGreaterThan(1000);

  /* Odpojení Gmailu -------------------------------------------------------- */
  await emailDialog.locator('.modal-foot').getByRole('button', { name: 'Zavřít', exact: true }).click();
  await navTo(page, 'Nastavení');
  await expect(page.locator('#gmail').getByText('Gmail je připojený')).toBeVisible();
  await page.locator('#gmail').getByRole('button', { name: 'Odpojit Gmail' }).click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Gmail byl odpojen.' })).toBeVisible();
  await expect(page.locator('#gmail').getByTestId('gmail-connect')).toBeEnabled();
  const revoked = await page.evaluate(
    () => (window as unknown as { __gmailRevoked?: string }).__gmailRevoked,
  );
  expect(revoked).toBe(ACCESS_TOKEN);
});

test('Gmail: evidence odeslání, upomínka, odznak a skrytí upomínky po zaplacení', async ({ page }) => {
  const capturedSends = await installGoogleMocks(page);
  const year = new Date().getFullYear();

  await completeOnboarding(page);
  await createPayer(page, PAYER);
  await createStudent(page, { name: STUDENT.name }, { existing: PAYER.name });
  await fillNewInvoice(page, {
    issueDate: `${year}-11-15`,
    line: { description: 'Výuka angličtiny – listopad', quantity: '8', unitPrice: '350' },
  });
  const invoiceNumber = await issueCurrentInvoice(page);

  /* Před odesláním není faktura označená jako odeslaná. */
  await expect(page.locator('.title-line .badge-sent')).toHaveCount(0);
  await expect(page.getByTestId('invoice-send-reminder')).toBeVisible();

  /* Běžné odeslání: šablona, uložení data a odznak. */
  await page.getByRole('button', { name: 'E-mail', exact: true }).click();
  let dialog = page.locator('dialog.modal[open]');
  await expect(dialog.getByTestId('email-subject')).toHaveText(
    `Lekce angličtiny - Faktura č. ${invoiceNumber}`,
  );
  await dialog.getByTestId('email-gmail-send').click();
  await expect(dialog.getByText('E-mail byl odeslán')).toBeVisible();
  await expect(dialog.getByTestId('email-gmail-send')).toHaveText('Odeslat znovu přes Gmail');
  await dialog.locator('.modal-foot').getByRole('button', { name: 'Zavřít', exact: true }).click();

  await expect(page.locator('.title-line .badge-sent')).toHaveText('Odesláno');
  await expect(page.locator('.detail-aside')).toContainText('Odesláno');

  /* Upomínka: vlastní předmět a text, stav zůstává Vystavená. */
  await page.getByTestId('invoice-send-reminder').click();
  dialog = page.locator('dialog.modal[open]');
  await expect(dialog.getByRole('heading', { name: `Upomínka k faktuře č. ${invoiceNumber}` })).toBeVisible();
  await expect(dialog.getByTestId('email-subject')).toHaveText(
    `Upomínka - Lekce angličtiny - Faktura č. ${invoiceNumber}`,
  );
  await expect(dialog.getByTestId('email-body')).toContainText(
    `připomínám úhradu faktury č. ${invoiceNumber} na částku 2 800,00 Kč, která byla splatná dne`,
  );
  await expect(dialog.getByTestId('email-body')).toContainText('Děkuji,');
  await expect(dialog.getByTestId('email-body')).toContainText('Mgr. Adéla Nováková');
  await expect(dialog.getByTestId('email-body')).not.toContainText('@');
  await expect(dialog.getByTestId('email-gmail-send')).toHaveText('Odeslat upomínku přes Gmail');
  await dialog.getByTestId('email-gmail-send').click();
  await expect(dialog.getByText('Upomínka byla odeslána')).toBeVisible();
  await expect(dialog.getByTestId('email-gmail-send')).toHaveText('Odeslat upomínku znovu');
  await dialog.locator('.modal-foot').getByRole('button', { name: 'Zavřít', exact: true }).click();

  await expect(page.locator('.title-line .badge-issued')).toHaveText('Vystavená');
  await expect(page.locator('.title-line .badge-sent')).toHaveText('Odesláno');
  await expect(page.locator('.detail-aside')).toContainText('Odesláno');
  await expect(page.locator('.detail-aside')).toContainText('Upomínka odeslána');

  expect(capturedSends).toHaveLength(2);
  const reminderMime = decodeBase64Url(capturedSends[1].raw);
  const reminderSubject = reminderMime.match(/^Subject: ((?:[^\r\n]|\r\n[ \t])*)/m)?.[1] ?? '';
  expect(decodeSubject(reminderSubject)).toBe(
    `Upomínka - Lekce angličtiny - Faktura č. ${invoiceNumber}`,
  );
  const reminderTextPart =
    reminderMime.split('Content-Transfer-Encoding: base64\r\n\r\n')[1]?.split('\r\n--')[0] ?? '';
  const reminderBody = Buffer.from(reminderTextPart.replace(/\r\n/g, ''), 'base64')
    .toString('utf8')
    .replace(/\u00a0/g, ' ');
  expect(reminderBody).toContain('připomínám úhradu faktury');
  expect(reminderBody).toContain('Děkuji,\r\nMgr. Adéla Nováková');
  expect(reminderBody).not.toContain('@');
  expect(capturedSends[1].authorization).toBe(`Bearer ${ACCESS_TOKEN}`);

  /* Odznak v přehledu a zachování dat po reloadu. */
  await navTo(page, 'Faktury');
  const invoiceRow = page.locator('.invoice-row', { hasText: invoiceNumber });
  await expect(invoiceRow.locator('.badge-sent')).toHaveText('Odesláno');
  await invoiceRow.click();
  await page.reload();
  await expect(page.locator('.title-line .badge-sent')).toHaveText('Odesláno');
  await expect(page.locator('.detail-aside')).toContainText('Upomínka odeslána');

  /* Po zaplacení je odznak stále vidět, ale upomínku už poslat nelze. */
  await page.getByTestId('invoice-toggle-paid').click();
  await expect(page.locator('.title-line .badge-paid')).toHaveText('Zaplaceno');
  await expect(page.locator('.title-line .badge-sent')).toHaveText('Odesláno');
  await expect(page.getByTestId('invoice-send-reminder')).toHaveCount(0);
});
