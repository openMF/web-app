/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { expect, Page, test } from '@playwright/test';

// Synthetic HTTP responses: no browser test sends financial commands to a live backend.
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: 'UTC' });

const PATH = '/#/organization/base-teller/end-of-day-cash-closing';
type Body = {
  currencies: { currencyCode: string; denominations: { quantity: number }[] }[];
  authorization?: { username: string; credential: string };
};
let expectedMxn: number;
let refusal: string | null;
let previews: number;
let completions: Body[];

/** What the plugin answers for the reported drawer: MXN in use, USD enabled but never used. */
function closing(body: Body, status: string) {
  return {
    status,
    ...(status === 'COMPLETED' ? { id: 9, reference: 'EOD-2026-12-15-9', completedAt: '2026-12-15T18:00:00Z' } : {}),
    balancesByCurrency: body.currencies.map((currency) => {
      const expected = currency.currencyCode === 'MXN' ? expectedMxn : 0;
      const declared = currency.denominations.reduce((total, line) => total + line.quantity * 100, 0);
      return {
        currencyCode: currency.currencyCode,
        decimalPlaces: 2,
        declaredCash: declared,
        selectedChecks: 0,
        vouchers: 0,
        expectedTotal: expected,
        declaredTotal: declared,
        shortage: Math.max(expected - declared, 0),
        overage: Math.max(declared - expected, 0),
        reconciliationStatus: declared === expected ? 'BALANCED' : declared < expected ? 'SHORTAGE' : 'OVERAGE',
        denominations: [],
        checks: []
      };
    })
  };
}

async function open(page: Page, language = 'en') {
  await page.context().addInitScript((code) => {
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        base64EncodedAuthenticationKey: 'synthetic-key',
        permissions: ['ALL_FUNCTIONS'],
        roles: [],
        userId: 1723,
        username: 'synthetic-teller',
        officeId: 1,
        officeName: 'Synthetic Office',
        shouldRenewPassword: false
      })
    );
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: code, code }));
  }, language);
  await page.context().route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/end-of-day-closing/context')) {
      const denominations = (code: string) => [
        { denominationId: `${code}-100`, type: 'BANKNOTE', value: 100, quantity: 0, amount: 0 }
      ];
      await route.fulfill({
        json: {
          businessDate: '2026-12-15',
          cashiers: [
            { cashierId: 3, cashierName: 'Synthetic Teller', tellerName: 'Window', officeName: 'Office', closed: false }
          ],
          currencies: [
            { currencyCode: 'MXN', decimalPlaces: 2, denominations: denominations('MXN') },
            { currencyCode: 'USD', decimalPlaces: 2, denominations: denominations('USD') }
          ],
          completedClosingIds: []
        }
      });
    } else if (path.endsWith('/end-of-day-closing/preview')) {
      previews += 1;
      await route.fulfill({ json: closing(request.postDataJSON(), 'PREVIEW') });
    } else if (path.endsWith('/end-of-day-closing')) {
      completions.push(request.postDataJSON());
      if (refusal) await route.fulfill({ status: 403, json: { errors: [{ userMessageGlobalisationCode: refusal }] } });
      else await route.fulfill({ json: closing(request.postDataJSON(), 'COMPLETED') });
    } else if (path.includes('/configurations')) await route.fulfill({ json: { enabled: false, value: 0 } });
    else if (path.includes('/actuator/')) await route.fulfill({ json: { status: 'UP' } });
    else await route.fulfill({ json: [] });
  });
  await page.goto(PATH);
  await page.locator('[data-denomination="MXN-100"]').waitFor();
}
const dialog = (page: Page) => page.locator('mat-dialog-container');
async function authorize(page: Page, username = 'synthetic-primary') {
  await dialog(page).locator('[formcontrolname="username"]').fill(username);
  await dialog(page).locator('[formcontrolname="credential"]').fill('synthetic-key');
  await dialog(page).locator('mat-dialog-actions button').last().click();
}

test.beforeEach(() => {
  expectedMxn = 8000;
  refusal = null;
  previews = 0;
  completions = [];
});

test('a primary cashier authorizes the reported 8,000 MXN shortage', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const [
    mxn,
    usd
  ] = [
    dialog(page).locator('mifosx-closing-summary mat-card').nth(0),
    dialog(page).locator('mifosx-closing-summary mat-card').nth(1)
  ];
  await expect(mxn.locator('strong')).toHaveText('Shortage');
  await expect(mxn.locator('dd')).toHaveText([
    '0.00',
    '0.00',
    '0.00',
    '8,000.00',
    '0.00',
    '8,000.00',
    '0.00'
  ]);
  await expect(usd.locator('strong')).toHaveText('Balanced');
  await expect(dialog(page).getByText('A primary cashier must authorize every end-of-day closing')).toBeVisible();
  await expect(dialog(page).getByRole('button', { name: 'Accept', exact: true })).toBeDisabled();

  await authorize(page);
  await expect(page.getByRole('heading', { name: 'Operation Successfully Executed' })).toBeVisible();
  await expect(page.getByText('EOD-2026-12-15-9')).toBeVisible();
  expect(previews).toBe(2);
  expect(completions).toHaveLength(1);
  expect(completions[0].authorization).toEqual({ username: 'synthetic-primary', credential: 'synthetic-key' });
});

test('a balanced closing needs the authorization too', async ({ page }) => {
  await open(page);
  await page.locator('[data-denomination="MXN-100"]').fill('80');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(dialog(page).locator('mat-card strong')).toHaveText([
    'Balanced',
    'Balanced'
  ]);
  await expect(dialog(page).getByRole('button', { name: 'Accept', exact: true })).toBeDisabled();
  expect(completions).toEqual([]);
});

test('a refused or dismissed authorization leaves the register open and says so', async ({ page }) => {
  refusal = 'error.msg.base.teller.end.of.day.authorization.invalid';
  await open(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await authorize(page);
  const alert = dialog(page).getByRole('alert');
  await expect(alert).toContainText('Invalid Authorization');
  await expect(alert).toContainText('Nothing was recorded.');
  await expect(dialog(page).locator('[formcontrolname="credential"]')).toHaveValue('');
  await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('.awaiting-authorization')).toContainText('The register is still open');
  await expect(page.getByRole('heading', { name: 'Operation Successfully Executed' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeEnabled();
});

test('a balance that changes before approval must be authorized again', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(dialog(page).locator('mat-card').first()).toContainText('8,000.00');
  expectedMxn = 8500;
  await authorize(page);
  await expect(dialog(page).getByRole('alert')).toContainText('The register balances changed.');
  await expect(dialog(page).locator('mat-card').first()).toContainText('8,500.00');
  expect(completions).toEqual([]);
  await authorize(page);
  await expect(page.getByRole('heading', { name: 'Operation Successfully Executed' })).toBeVisible();
  expect(completions).toHaveLength(1);
});

test('the signed-in teller cannot be the authorizer', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await dialog(page).locator('[formcontrolname="credential"]').fill('synthetic-key');
  await dialog(page).locator('[formcontrolname="username"]').fill('synthetic-teller');
  await dialog(page).locator('[formcontrolname="username"]').blur();
  await expect(dialog(page).getByText('A cashier closing must be authorized by a different user.')).toBeVisible();
  await expect(dialog(page).getByRole('button', { name: 'Accept', exact: true })).toBeDisabled();
});

test('Spanish on a phone: every control stays reachable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, 'es');
  await page.getByRole('button', { name: 'Continuar', exact: true }).click();
  await expect(dialog(page).locator('mat-card strong')).toHaveText([
    'Faltante',
    'Balanceado'
  ]);
  await expect(dialog(page).getByText('Un cajero principal debe autorizar todo cierre de fin de día')).toBeVisible();
  const overflow = await dialog(page)
    .locator('mat-dialog-content')
    .evaluate((content) => content.scrollWidth - content.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await authorize(page);
  await expect(page.getByRole('heading', { name: 'Operación ejecutada correctamente' })).toBeVisible();
});
