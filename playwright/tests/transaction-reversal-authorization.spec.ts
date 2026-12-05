/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Page, test } from '@playwright/test';

const pageUrl = '/#/organization/base-teller/transaction-reversal';
const api = '/v2/base-teller/transaction-reversals';
const historyId = 'SAVINGS_DEPOSIT:7';
const authorizationNumber = 'synthetic-Az_19-test';
const businessDate = '2026-12-05';
const eligibility = { reversible: true, reason: null };
const original = {
  historyId,
  transactionDate: `${businessDate}T12:00:00Z`,
  operation: 'Savings deposit',
  currencyCode: 'MXN',
  status: 'COMPLETED'
};
const denomination = { id: 'note-100', type: 'NOTE', currencyCode: 'MXN', value: 100 };
const detail = {
  ...original,
  sourceType: 'SAVINGS_DEPOSIT',
  businessDate,
  amount: 100,
  cashAmount: 100,
  checkAmount: 0,
  originalDirection: 'IN',
  denominations: [denomination],
  checks: [],
  returnedCashDenominations: [],
  eligibility
};
const localError = (code: string) => ({
  status: 403,
  json: { errors: [{ userMessageGlobalisationCode: `error.msg.base.teller.transaction.reversal.${code}` }] }
});

test.use({ timezoneId: 'UTC', trace: 'off', screenshot: 'off', video: 'off' });

interface Options {
  supervisor?: boolean;
  cashierRequired?: boolean;
  selfAuthorization?: boolean;
  blocked?: boolean;
}

async function open(page: Page, options: Options = {}) {
  const searches: Record<string, string>[] = [];
  const issuances: unknown[] = [];
  const reversals: unknown[] = [];
  let completed = false;
  await page.addInitScript(({ supervisor, cashierRequired, blocked }) => {
    const permissions = blocked ? [] : ['READ_BASE_TELLER_TRANSACTION_REVERSAL'];
    if (supervisor)
      permissions.push(
        'AUTHORIZE_BASE_TELLER_TRANSACTION_REVERSAL',
        'READ_BASE_TELLER_TRANSACTION_HISTORY',
        'READ_USER'
      );
    else if (!blocked) permissions.push('CREATE_BASE_TELLER_TRANSACTION_REVERSAL');
    if (cashierRequired) permissions.push('READ_TELLER');
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        base64EncodedAuthenticationKey: 'synthetic-login',
        permissions,
        roles: [],
        userId: supervisor ? 21 : 42,
        username: supervisor ? 'synthetic-supervisor' : 'synthetic-cashier',
        officeId: 1,
        officeName: 'Synthetic Branch',
        shouldRenewPassword: false
      })
    );
  }, options);
  await page.route('**/assets/env.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'window.env = { productionModeEnableRBAC: true, productionMode: true };'
    })
  );
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = decodeURIComponent(url.pathname);
    if (path.endsWith(`${api}/context`)) {
      return route.fulfill({
        json: {
          businessDate,
          cashiers: options.supervisor || options.cashierRequired ? [] : [{ id: 9, name: 'Synthetic Cashier' }],
          currencies: [{ code: 'MXN', name: 'Mexican Peso', decimalPlaces: 2 }],
          denominations: [denomination],
          banks: [],
          canCreate: !options.supervisor,
          canAuthorize: !!options.supervisor
        }
      });
    }
    if (path.endsWith(`${api}/transactions`)) {
      searches.push(Object.fromEntries(url.searchParams));
      if (options.cashierRequired) return route.fulfill(localError('cashier.required'));
      const items = completed
        ? []
        : [{ original, user: 'synthetic-cashier', operationType: 'CASH', amount: 100, eligibility }];
      return route.fulfill({ json: { items, totalFilteredRecords: items.length, offset: 0, limit: 25 } });
    }
    if (path.endsWith(`${api}/${historyId}`)) return route.fulfill({ json: detail });
    if (path.endsWith(`/transaction-history/${historyId}`)) {
      return route.fulfill({
        json: { ...original, total: 100, teller: { name: 'Synthetic Cashier', officeName: 'Synthetic Branch' } }
      });
    }
    if (/\/users\/(42|21)$/.test(path)) {
      const id = Number(path.split('/').at(-1));
      return route.fulfill({
        json: {
          id,
          username: id === 42 ? 'synthetic-cashier' : 'synthetic-supervisor',
          firstname: 'Synthetic',
          lastname: 'User',
          officeName: 'Synthetic Branch'
        }
      });
    }
    if (path.endsWith(`${api}/authorizations`)) {
      expect(request.method()).toBe('POST');
      issuances.push(request.postDataJSON());
      if (options.selfAuthorization) return route.fulfill(localError('authorization.self'));
      return route.fulfill({ json: { id: 81, authorizationNumber, expiresAt: `${businessDate}T12:15:00Z` } });
    }
    if (path.endsWith(`${api}/preview`)) {
      const body = request.postDataJSON();
      if (body.historyId !== historyId || body.authorizationNumber !== authorizationNumber) {
        return route.fulfill(localError('authorization.invalid'));
      }
      return route.fulfill({
        json: {
          original: detail,
          cashDenominations: [{ denominationId: denomination.id, value: 100, quantity: 1 }],
          returnedCashDenominations: [],
          cashDirection: 'OUT',
          cashEffect: -100,
          checkEffect: 0,
          accountingStrategy: 'NATIVE'
        }
      });
    }
    if (path.endsWith(api) && request.method() === 'POST') {
      reversals.push(request.postDataJSON());
      completed = true;
      return route.fulfill({
        json: {
          id: 9,
          historyId: 'TRANSACTION_REVERSAL:9',
          originalHistoryId: historyId,
          sourceReversalReference: 'Synthetic reversal #9',
          amount: 100,
          currencyCode: 'MXN',
          reversedAt: `${businessDate}T12:03:00Z`,
          status: 'COMPLETED'
        }
      });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto(pageUrl);
  if (!options.blocked)
    await expect(page.getByRole('heading', { name: 'Transaction Reversal', exact: true })).toBeVisible();
  return { searches, issuances, reversals };
}

async function select(page: Page) {
  await page.locator('mifosx-transaction-reversal').getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('button', { name: `Select ${historyId}` }).click();
}

async function review(page: Page, cashier = '42') {
  await page.getByRole('button', { name: 'Authorize a Reversal' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Transaction history ID' }).fill(historyId);
  await dialog.getByRole('textbox', { name: 'Cashier app user ID' }).fill(cashier);
  await dialog.getByRole('button', { name: 'Review request' }).click();
  await expect(dialog.getByText('Savings deposit', { exact: false })).toBeVisible();
  return dialog;
}

test('shows actionable cashier configuration guidance without a second alert', async ({ page }) => {
  await open(page, { cashierRequired: true });
  await page.locator('mifosx-transaction-reversal').getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText('An active cashier assignment is required.', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Teller / Cashier Management' })).toHaveAttribute(
    'href',
    /\/organization\/tellers$/
  );
  await expect(page.locator('mat-snack-bar-container')).toHaveCount(0);
});

test('searches without a number, rejects unusable authorization and confirms a reversal once', async ({ page }) => {
  const { searches, issuances, reversals } = await open(page);
  await expect(page.getByRole('button', { name: 'Authorize a Reversal' })).toHaveCount(0);
  await select(page);
  expect(searches).toEqual([{ transactionDate: businessDate, offset: '0', limit: '25' }]);
  await expect(page.locator('#reversal-authorization-guidance')).toContainText('15 minutes');
  const field = page.locator('input[type=password]');
  const preview = page.getByRole('button', { name: 'Preview Reversal' });
  await page.getByRole('spinbutton', { name: 'Quantity' }).fill('1');
  await expect(preview).toBeDisabled();

  for (const rejected of [
    'synthetic-expired',
    'synthetic-for-another-transaction'
  ]) {
    await field.fill(rejected);
    await preview.click();
    await expect(page.getByRole('alert').filter({ hasText: 'Invalid Authorization' })).toBeVisible();
    await expect(field).toHaveValue('');
  }

  await field.fill(authorizationNumber);
  await preview.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('This reversal will change accounting');
  await dialog.getByRole('button', { name: 'Confirm Reversal' }).click();
  await expect(page.getByRole('heading', { name: 'Successful Reversal' })).toBeVisible();
  expect(issuances).toEqual([]);
  expect(reversals).toHaveLength(1);
  expect(reversals[0]).toEqual(expect.objectContaining({ historyId, idempotencyKey: expect.any(String) }));
  await expect(field).toHaveCount(0);
});

test('supervisor without a drawer reviews both records and explicitly issues a temporary number', async ({ page }) => {
  const { issuances, reversals } = await open(page, { supervisor: true });
  const dialog = await review(page);
  await expect(dialog.getByText('synthetic-cashier', { exact: false })).toBeVisible();
  expect(issuances).toEqual([]);
  const issue = dialog.getByRole('button', { name: 'Issue authorization number' });
  await issue.dblclick();
  await expect(dialog.getByRole('textbox', { name: 'Authorization Number' })).toHaveValue(authorizationNumber);
  await expect(dialog.getByText(/Expires .*12:15:00 PM/)).toBeVisible();
  expect(issuances).toEqual([{ historyId, cashierUserId: 42 }]);
  expect(reversals).toEqual([]);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Authorize a Reversal' }).click();
  await expect(page.getByRole('textbox', { name: 'Authorization Number' })).toHaveCount(0);
  expect(
    await page.evaluate(
      (token) =>
        JSON.stringify([
          localStorage,
          sessionStorage
        ]).includes(token),
      authorizationNumber
    )
  ).toBe(false);
});

test('preserves backend self-authorization rejection', async ({ page }) => {
  await open(page, { supervisor: true, selfAuthorization: true });
  const dialog = await review(page, '21');
  await dialog.getByRole('button', { name: 'Issue authorization number' }).click();
  await expect(dialog.getByRole('alert')).toContainText('other than the requesting cashier');
  await expect(dialog.getByRole('textbox', { name: 'Authorization Number' })).toHaveCount(0);
});

test('blocks direct navigation without reversal permission', async ({ page }) => {
  const { issuances } = await open(page, { blocked: true });
  await expect(page).not.toHaveURL(/transaction-reversal$/);
  await expect(page.getByRole('button', { name: 'Authorize a Reversal' })).toHaveCount(0);
  expect(issuances).toEqual([]);
});
