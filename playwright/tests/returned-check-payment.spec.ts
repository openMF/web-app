/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { expect, test, Page } from '@playwright/test';

// Synthetic HTTP responses only: no browser test sends financial commands to a live backend.
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: 'UTC' });

const businessDate = '2026-11-26';
const pagePath = '/#/organization/base-teller/returned-check-payments';
const searchButton = (page: Page) =>
  page.locator('.returned-check-payment').getByRole('button', { name: 'Search', exact: true });
const savingsReturn = {
  id: 1,
  depositCheckDetailId: 11,
  checkNumber: 'SYN-001',
  clientId: 5,
  customerName: 'Ada Synthetic',
  amount: 125.5,
  currencyCode: 'USD',
  returnedOnDate: [
    2026,
    11,
    26
  ],
  status: 'RETURNED',
  tellerId: 7,
  officeId: 1,
  officeName: 'Synthetic Office',
  originType: 'SAVINGS'
};
const loanReturn = { ...savingsReturn, id: 2, depositCheckDetailId: null, checkNumber: 'SYN-002', originType: 'LOAN' };

let searchResponse: { status: number; json: unknown };
let searchQueries: URLSearchParams[];
let settlements: unknown[];

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${businessDate}T12:00:00Z`));
  searchResponse = { status: 200, json: { pageItems: [
        savingsReturn,
        loanReturn
      ], totalFilteredRecords: 2 } };
  searchQueries = [];
  settlements = [];
  await page.context().addInitScript((date: string) => {
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        base64EncodedAuthenticationKey: 'synthetic-key',
        permissions: ['ALL_FUNCTIONS'],
        roles: [],
        userId: 1494,
        username: 'Synthetic tester',
        officeId: 1,
        officeName: 'Synthetic Office',
        shouldRenewPassword: false
      })
    );
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
    localStorage.setItem('mifosXServerDate', date);
  }, businessDate);
  await page
    .context()
    .route('**/assets/env.js', (route) =>
      route.fulfill({ contentType: 'application/javascript', body: 'window.env = { productionModeEnableRBAC: true };' })
    );
  await page.context().route('**/fineract-provider/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path.endsWith('/v2/base-teller/returned-checks')) {
      searchQueries.push(url.searchParams);
      await route.fulfill(searchResponse);
    } else if (path.endsWith('/v2/base-teller/returned-checks/1/settle')) {
      settlements.push(route.request().postDataJSON());
      await route.fulfill({
        json: {
          receiptNumber: 'RCP-SYN-1',
          status: 'SETTLED',
          returnedCheckId: 1,
          checkNumber: 'SYN-001',
          customerName: 'Ada Synthetic',
          checkAmount: 125.5,
          cashReceived: 150,
          changeAmount: 24.5,
          currencyCode: 'USD',
          officeName: 'Synthetic Office',
          denominations: [{ denominationId: '50', value: 50, quantity: 3 }]
        }
      });
    } else if (path.endsWith('/v2/base-teller/returned-checks/1')) {
      await route.fulfill({ json: { ...savingsReturn, checkType: 'PERSONAL', bank: 'Synthetic Bank' } });
    } else if (path.endsWith('/tellers')) await route.fulfill({ json: [{ id: 7, name: 'Synthetic Window' }] });
    else if (path.endsWith('/currencies'))
      await route.fulfill({ json: { selectedCurrencyOptions: [{ code: 'USD', name: 'US Dollar' }] } });
    else if (path.endsWith('/paymenttypes'))
      await route.fulfill({ json: [{ id: 3, name: 'Cash', isCashPayment: true }] });
    else if (path.includes('/configurations')) await route.fulfill({ json: { enabled: false, value: 0 } });
    else if (path.includes('/actuator/')) await route.fulfill({ json: { status: 'UP' } });
    else await route.fulfill({ json: [] });
  });
});

async function search(page: Page) {
  await page.goto(pagePath);
  await page.locator('input[formcontrolname="customerName"]').fill('  ada  ');
  await page.locator('mat-select[formcontrolname="tellerId"]').click();
  await page.getByRole('option', { name: 'Synthetic Window' }).click();
  await page.locator('mat-select[formcontrolname="currencyCode"]').click();
  await page.getByRole('option', { name: 'USD' }).click();
  const response = page.waitForResponse((r) => r.url().includes('/v2/base-teller/returned-checks?'));
  await searchButton(page).click();
  await response;
}

test('lists returned checks and settles an eligible savings return through to the receipt', async ({ page }) => {
  await search(page);

  expect(Object.fromEntries(searchQueries[0])).toEqual({
    date: businessDate,
    customerName: 'ada',
    tellerId: '7',
    currencyCode: 'USD',
    offset: '0',
    limit: '100'
  });
  const savingsRow = page.getByRole('row', { name: /SYN-001/ });
  const loanRow = page.getByRole('row', { name: /SYN-002/ });
  await expect(savingsRow).toContainText('Ada Synthetic');
  await expect(loanRow.getByRole('button', { name: 'Select Check' })).toBeDisabled();
  await expect(loanRow).toContainText('Only returned savings deposit checks can be paid here.');
  const next = page.getByRole('button', { name: 'Next' }).first();
  await expect(next).toBeDisabled();

  await savingsRow.getByRole('button', { name: 'Select Check' }).click();
  await expect(next).toBeEnabled();
  await next.click();
  await page.locator('input[formcontrolname="value"]').fill('50');
  await page.locator('input[formcontrolname="quantity"]').fill('3');
  await page.getByRole('button', { name: 'Next' }).nth(1).click();
  await page.getByRole('button', { name: 'Finalize' }).click();

  await expect(page.getByText('RCP-SYN-1')).toBeVisible();
  expect(settlements).toHaveLength(1);
  expect(settlements[0]).toMatchObject({ cashReceived: 150, currencyCode: 'USD', paymentTypeId: 3 });
});

test('separates empty results from failed or malformed searches and clears stale results', async ({ page }) => {
  const empty = page.getByText('No returned checks found.');
  searchResponse = { status: 200, json: { items: [] } };
  await search(page);
  await expect(page.getByRole('alert')).toContainText('Returned check search returned an unexpected response.');
  await expect(empty).toBeHidden();

  searchResponse = { status: 500, json: {} };
  await searchButton(page).click();
  await expect(page.getByRole('alert')).toContainText('Returned check search failed.');
  await expect(empty).toBeHidden();

  searchResponse = { status: 200, json: { pageItems: [], totalFilteredRecords: 0 } };
  await searchButton(page).click();
  await expect(empty).toBeVisible();
  await expect(page.getByRole('alert')).toBeHidden();

  searchResponse = { status: 200, json: { pageItems: [savingsReturn], totalFilteredRecords: 1 } };
  await searchButton(page).click();
  await page
    .getByRole('row', { name: /SYN-001/ })
    .getByRole('button', { name: 'Select Check' })
    .click();
  await expect(page.getByRole('button', { name: 'Next' }).first()).toBeEnabled();
  await page.locator('input[formcontrolname="customerName"]').fill('grace');
  await expect(page.getByRole('row', { name: /SYN-001/ })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Next' }).first()).toBeDisabled();
});
