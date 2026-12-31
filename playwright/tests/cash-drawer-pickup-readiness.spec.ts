/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { test, expect, Page } from '@playwright/test';

// Mocked browser contracts only: every fineract-provider call is answered by page.route, so no financial
// transaction reaches a backend. Real custody transfers are covered by the opt-in real-backend acceptance script.
test.use({ storageState: { cookies: [], origins: [] }, launchOptions: { slowMo: 0 } });

const cashier = {
  cashierId: 31,
  staffId: 41,
  cashierName: 'Synthetic Teller',
  tellerId: 51,
  tellerName: 'Window 1',
  officeId: 1,
  officeName: 'Synthetic office',
  closed: false
};
const head = { ...cashier, cashierId: 32, staffId: 42, cashierName: 'Synthetic Head', tellerName: 'Vault desk' };
const check = {
  source: 'DEPOSIT',
  id: 71,
  date: '2026-12-06',
  bank: 'Synthetic bank',
  reference: 'CHK-71',
  client: 'Synthetic client',
  currencyCode: 'MXN',
  amount: '250.000000',
  status: 'PENDING_COLLECTION'
};
// Amounts carry the six decimals of the database column, as the real endpoints return them.
const denominations = [
  { denominationId: 'mxn-500', type: 'BILL', value: '500.000000', availableQuantity: 4 },
  { denominationId: 'mxn-10', type: 'COIN', value: '10.000000', availableQuantity: 20 }
];
const context = {
  businessDate: '2026-12-06',
  sourceCashiers: [cashier],
  destinations: [head],
  currencies: [{ currencyCode: 'MXN', decimalPlaces: 2, denominations }],
  sourceInventory: [{ cashierId: 31, currencyCode: 'MXN', denominations }],
  permissions: [
    'READ',
    'CREATE',
    'REPRINT'
  ]
};
const record = {
  status: 'PREVIEW',
  businessDate: context.businessDate,
  officeId: 1,
  officeName: 'Synthetic office',
  sourceCashierId: 31,
  sourceName: cashier.cashierName,
  destinationCashierId: 32,
  destinationName: head.cashierName,
  currencies: [
    {
      currencyCode: 'MXN',
      cash: '1000.000000',
      checks: '250.000000',
      vouchers: '0',
      totalToCollect: '1250.000000',
      cashDenominations: [
        { denominationId: 'mxn-500', type: 'BILL', value: '500.000000', quantity: 2, amount: '1000.000000' }
      ],
      selectedChecks: [check]
    }
  ]
};
const completed = {
  ...record,
  id: 9,
  reference: 'PICKUP-9',
  status: 'COMPLETED',
  authorizedByUsername: 'synthetic-head',
  completedAt: '2026-12-06T10:00:00Z'
};

let contexts: object[];
let posts: { path: string; body: Record<string, unknown> }[];

async function open(page: Page, permissions: string[], ...responses: object[]) {
  contexts = responses;
  await page.addInitScript((granted) => {
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        base64EncodedAuthenticationKey: 'synthetic-test-key',
        permissions: granted,
        roles: [],
        userId: 1502,
        username: 'Synthetic tester',
        officeId: 1,
        officeName: 'Synthetic office',
        shouldRenewPassword: false
      })
    );
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
    window.print = () => undefined;
  }, permissions);
  await page.goto('/#/organization/base-teller/cash-drawer-pickup');
}

test.beforeEach(async ({ page }) => {
  posts = [];
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/cash-drawer-pickups/context')) {
      // Each Refresh consumes the next synthetic context; the last one is repeated.
      await route.fulfill({ json: contexts.length > 1 ? contexts.shift() : contexts[0] });
    } else if (path.endsWith('/cash-drawer-pickups/checks')) {
      await route.fulfill({ json: [check] });
    } else if (request.method() === 'POST' && path.includes('/cash-drawer-pickups')) {
      const body = request.postDataJSON();
      posts.push({ path, body });
      if (body.authorizationCredential === 'wrong-code') {
        const code = 'error.msg.base.teller.pickup.authorization.invalid';
        await route.fulfill({ status: 403, json: { errors: [{ userMessageGlobalisationCode: code }] } });
        return;
      }
      await route.fulfill({ json: path.endsWith('/preview') ? record : completed });
    } else if (path.endsWith('/cash-drawer-pickups/9/receipt')) {
      await route.fulfill({ json: completed });
    } else if (path.includes('/configurations')) {
      await route.fulfill({ json: { value: 0, enabled: false } });
    } else if (path.includes('/actuator/')) {
      await route.fulfill({ json: { status: 'UP' } });
    } else {
      await route.fulfill({ json: [] });
    }
  });
});

test('A: explains a missing eligible source and offers no teller options', async ({ page }, testInfo) => {
  await open(page, ['ALL_FUNCTIONS'], { ...context, sourceCashiers: [], destinations: [], sourceInventory: [] });
  const panel = page.getByTestId('pickup-readiness-noSource');
  await expect(panel.getByRole('heading', { name: 'No eligible source drawer' })).toBeVisible();
  // The synthetic credentials carry no staffId, as Fineract reports for a user without a staff link.
  await expect(panel).toContainText('Your user is not linked to a staff member');
  await expect(panel).toContainText('linked to an active staff member');
  await expect(panel.getByRole('link', { name: 'Users' })).toHaveAttribute('href', /\/appusers$/);
  await expect(panel.getByRole('link', { name: 'Teller / Cashier Management' })).toHaveAttribute(
    'href',
    /\/organization\/tellers$/
  );
  await page.locator('mat-select[formcontrolname="cashierId"]').click();
  await expect(page.getByRole('option')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('mat-table')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeDisabled();
  await page.screenshot({ path: testInfo.outputPath('a-no-source.png'), fullPage: true });
  expect(posts).toEqual([]);
});

test('A: tellers without configuration permissions are told to contact an administrator', async ({ page }) => {
  await open(
    page,
    [
      'READ_BASE_TELLER_CASH_DRAWER_PICKUP',
      'CREATE_BASE_TELLER_CASH_DRAWER_PICKUP'
    ],
    {
      ...context,
      sourceCashiers: [],
      destinations: [],
      sourceInventory: []
    }
  );
  const panel = page.getByTestId('pickup-readiness-noSource');
  await expect(panel).toContainText('Contact an authorized administrator');
  await expect(panel.getByRole('link')).toHaveCount(0);
});

test('B: explains a missing funded Head Teller for the selected source', async ({ page }, testInfo) => {
  await open(page, ['ALL_FUNCTIONS'], { ...context, destinations: [] });
  await expect(page.locator('mat-select[formcontrolname="cashierId"]')).toContainText('Synthetic Teller · Window 1');
  const panel = page.getByTestId('pickup-readiness-noDestination');
  await expect(panel.getByRole('heading', { name: 'No funded Head Teller' })).toBeVisible();
  await expect(panel).toContainText(
    'No eligible funded Head Teller is available for Synthetic Teller on business date 2026-12-06.'
  );
  await expect(panel.getByRole('link', { name: 'Cash Drawer Opening and Provisioning' })).toHaveAttribute(
    'href',
    /\/organization\/base-teller\/cash-allocations$/
  );
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeDisabled();
  await page.screenshot({ path: testInfo.outputPath('b-no-destination.png'), fullPage: true });
});

test('C: Refresh recovers once configuration is complete', async ({ page }, testInfo) => {
  await open(page, ['ALL_FUNCTIONS'], { ...context, sourceCashiers: [], destinations: [] }, context);
  await expect(page.getByTestId('pickup-readiness-noSource')).toBeVisible();
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(page.getByTestId('pickup-readiness-noSource')).toHaveCount(0);
  await expect(page.locator('mat-select[formcontrolname="cashierId"]')).toContainText('Synthetic Teller · Window 1');
  // The only eligible Head Teller is selected automatically.
  await expect(page.locator('mat-select[formcontrolname="destinationCashierId"]')).toContainText(
    'Synthetic Head · Vault desk'
  );
  const continueButton = page.getByRole('button', { name: 'Continue', exact: true });
  await expect(continueButton).toBeDisabled();
  await page.locator('[data-denomination="mxn-500"]').fill('2');
  await expect(page.getByText('Total To Collect: 1,000.00')).toBeVisible();
  await expect(continueButton).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath('c-recovered.png'), fullPage: true });
  expect(posts).toEqual([]);
});

test('D: previews and completes an authorized cash and check pickup', async ({ page }, testInfo) => {
  await open(page, ['ALL_FUNCTIONS'], context);
  await expect(page.locator('mat-row mat-cell:first-child')).toHaveText([
    '500.00',
    '10.00'
  ]);
  await page.getByLabel('Pickup Quantity · 500.00').fill('2');
  await page.getByRole('button', { name: /Select Checks/ }).click();
  const checks = page.getByRole('dialog');
  await expect(checks).toContainText('Amount: 250.00');
  await checks.getByRole('checkbox').check();
  await checks.getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(page.getByText('Total To Collect: 1,250.00')).toBeVisible();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const confirm = page.getByRole('dialog');
  await expect(confirm.getByRole('heading', { name: 'Confirm Transaction' })).toBeVisible();
  await expect(confirm.locator('mifosx-pickup-summary section')).toHaveText(
    /Currency: MXN\s*Cash: 1,000\.00\s*Checks: 250\.00\s*Total To Collect: 1,250\.00/
  );
  expect(posts.map((p) => p.path.split('/').pop())).toEqual(['preview']);
  expect(posts[0].body).toMatchObject({
    cashierId: 31,
    destinationCashierId: 32,
    currencies: [
      {
        currencyCode: 'MXN',
        cashDenominations: [{ denominationId: 'mxn-500', quantity: 2 }],
        checks: [{ source: 'DEPOSIT', id: 71 }]
      }
    ]
  });
  await confirm.getByLabel('Head Teller Username').fill('synthetic-head');
  await confirm.getByLabel('Authorization Code').fill('synthetic-code');
  await confirm.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Operation Successfully Executed' })).toBeVisible();
  expect(posts[1].body).toMatchObject({
    idempotencyKey: posts[0].body.idempotencyKey,
    authorizationUsername: 'synthetic-head'
  });
  await page.getByRole('button', { name: 'Print Receipt' }).click();
  await expect(page.locator('.receipt')).toContainText('PICKUP-9');
  await expect(page.locator('.receipt')).toContainText('Denomination: 500.00 · Pickup Quantity: 2 · Amount: 1,000.00');
  await expect(page.locator('.receipt')).not.toContainText('.000000');
  await page.screenshot({ path: testInfo.outputPath('d-receipt.png'), fullPage: true });
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(stored).not.toContain('synthetic-code');
});

test('E: explains who must authorize, and keeps the selection when nobody does', async ({ page }) => {
  await open(page, ['ALL_FUNCTIONS'], context);
  await page.getByLabel('Pickup Quantity · 500.00').fill('2');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const confirm = dialog.getByRole('button', { name: 'Confirm', exact: true });
  await expect(dialog).toContainText('The destination head teller (Synthetic Head) must authorize every pickup');
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel('Authorization Code').fill('wrong-code');
  await dialog.getByLabel('Head Teller Username').fill('Synthetic tester');
  await dialog.getByLabel('Authorization Code').focus();
  await expect(dialog).toContainText('You cannot authorize your own pickup.');
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel('Head Teller Username').fill('synthetic-head');
  await confirm.click();
  await expect(dialog.getByRole('alert')).toContainText('Only Synthetic Head can authorize this pickup');
  await expect(dialog.getByLabel('Authorization Code')).toHaveValue('');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByText('This pickup has not been collected yet, and your selection is kept.')).toBeVisible();
  await expect(page.getByLabel('Pickup Quantity · 500.00')).toHaveValue('2');
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeEnabled();
  expect(posts.map((p) => p.path.split('/').pop())).toEqual([
    'preview',
    'cash-drawer-pickups'
  ]);
});
