/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { expect, test } from '@playwright/test';

// Synthetic HTTP fixtures only: the browser never reaches a live backend.
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: 'UTC', locale: 'en-US' });

const ASSET = { id: 1, value: 'ASSET' };
/** The cash accounts are far down the full list, so a search moves them to another place. */
const GL_ACCOUNTS = [
  'Land',
  'Buildings',
  'Furniture',
  'Vehicles',
  'Computers',
  'Loan Portfolio',
  'Vault Cash',
  'Prepaid Rent',
  'Teller Cash',
  'Receivables'
].map((name, index) => ({ id: index + 1, name, glCode: String(10100 + index * 100), type: ASSET }));

let writes: string[];

test.beforeEach(async ({ page }) => {
  writes = [];
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        base64EncodedAuthenticationKey: 'synthetic-key',
        permissions: ['ALL_FUNCTIONS'],
        roles: [],
        userId: 1,
        username: 'synthetic-user',
        officeId: 1,
        officeName: 'Head Office',
        shouldRenewPassword: false
      })
    );
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
    localStorage.setItem('mifosXDateFormat', JSON.stringify('dd MMMM yyyy'));
  });
  await page.route('**/assets/env.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'window.env = { productionModeEnableRBAC: true, productionMode: true };'
    })
  );
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== 'GET') {
      writes.push(`${request.method()} ${path}`);
      await route.fulfill({ status: 405, json: { errors: [] } });
    } else if (path.endsWith('/glaccounts')) {
      await route.fulfill({ json: GL_ACCOUNTS });
    } else if (path.endsWith('/offices')) {
      await route.fulfill({ json: [{ id: 1, name: 'Head Office' }] });
    } else if (path.endsWith('/currencies')) {
      await route.fulfill({
        json: { selectedCurrencyOptions: [{ code: 'USD', name: 'US Dollar', decimalPlaces: 2 }] }
      });
    } else if (path.includes('/configurations')) {
      await route.fulfill({ json: { enabled: false, value: 0 } });
    } else if (path.includes('/actuator/')) {
      await route.fulfill({ json: { status: 'UP' } });
    } else {
      await route.fulfill({ json: [] });
    }
  });
});

test.afterEach(() => {
  expect(writes).toEqual([]);
});

for (const name of [
  'Vault Cash',
  'Teller Cash'
]) {
  test(`clicking ${name} after a search picks it`, async ({ page }) => {
    await page.goto('/#/accounting/journal-entries/create');
    const account = page.getByRole('combobox', { name: 'GL Account' }).first();
    await account.click();
    await account.pressSequentially('cash');
    await expect(page.getByRole('option')).toHaveCount(2);

    // Losing the focus lists all the accounts again, which moves the option before the button is released.
    await page.getByRole('option', { name }).hover();
    await page.mouse.down();
    await expect(account).toBeFocused();
    await expect(page.getByRole('option')).toHaveCount(2);
    await page.mouse.up();

    await expect(account).toHaveValue(new RegExp(name));
    await expect(page.getByRole('option')).toHaveCount(0);
  });
}
