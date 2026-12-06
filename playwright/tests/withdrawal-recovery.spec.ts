/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Page, test } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] }, locale: 'en-US', timezoneId: 'UTC' });

const path = '/#/organization/base-teller/withdrawals';
const day = '2026-12-06';
const cashier = {
  cashierId: 42,
  staffId: 12,
  tellerId: 15,
  cashierName: 'Synthetic cashier',
  tellerName: 'Synthetic teller',
  officeId: 1,
  officeName: 'Synthetic office'
};
const customer = {
  clientId: 92,
  clientNumber: 'SYN-92',
  displayName: 'Synthetic customer',
  clientType: 'Individual',
  status: 'Active',
  officeId: 1,
  officeName: 'Synthetic office',
  eligible: true
};
const account = {
  accountId: 23,
  accountNumber: 'SYN-23',
  productId: 2,
  productName: 'Synthetic savings',
  availableAmount: '400.00',
  currencyCode: 'USD',
  decimalPlaces: 2,
  status: 'Active',
  withdrawalEligible: true,
  restrictions: []
};
const denomination = {
  denominationId: 'usd-20',
  denominationType: 'BANKNOTE',
  denominationValue: '20.00',
  currencyCode: 'USD'
};
const record = {
  id: 67,
  reference: 'WD-SYN-67',
  status: 'COMPLETED',
  businessDate: '2026-12-04',
  completedAt: '2026-12-04T09:00:00Z',
  customer,
  account,
  cashier,
  operatorName: 'Synthetic user',
  method: 'CASH',
  amount: '20.00',
  currencyCode: 'USD',
  denominations: [{ ...denomination, quantity: 1, lineAmount: '20.00' }],
  recipient: { identificationType: 'Registered ID', maskedReference: '••••1234' },
  accountDebit: '20.00',
  physicalCashOutflow: '20.00',
  inflowsByCurrency: {},
  outflowsByCurrency: { USD: '20.00' },
  savingsTransactionId: 119
};
const context = {
  businessDate: day,
  cashier,
  supportedMethods: ['CASH'],
  permissions: [
    'CREATE_BASE_TELLER_WITHDRAWAL',
    'WITHDRAWAL_SAVINGSACCOUNT'
  ],
  denominations: [{ ...denomination, availableQuantity: 5 }],
  cashPaymentTypes: [{ id: 7, name: 'Cash' }],
  identificationTypes: [{ id: 9, name: 'Registered ID' }],
  checkCapabilities: { supported: false }
};
const domainFailure = (code: string) => ({
  status: 403,
  json: {
    userMessageGlobalisationCode: 'validation.msg.domain.rule.violation',
    errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.withdrawal.' + code }]
  }
});
const denied = { status: 403, json: { userMessageGlobalisationCode: 'error.msg.not.authorized' } };
const evidence = process.env.WEB1509_SCREENSHOTS;

async function open(
  page: Page,
  {
    permissions = ['ALL_FUNCTIONS'],
    readiness = 'source.assignment',
    lookupDenied = false,
    refreshSucceeds = false,
    spanish = false
  } = {}
) {
  const requests: string[] = [];
  let contexts = 0;
  await page.context().route('**/assets/env.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'window.env = { productionModeEnableRBAC: true, productionMode: true };'
    })
  );
  await page.context().route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const operation = url.pathname.split('/withdrawals')[1];
    if (operation !== undefined) requests.push(`${request.method()} ${operation}`);
    if (operation === '/context') {
      contexts++;
      await route.fulfill(
        !readiness || (refreshSucceeds && contexts > 1) ? { json: context } : domainFailure(readiness)
      );
    } else if (operation === '/67') {
      await route.fulfill(lookupDenied ? denied : { json: record });
    } else if (operation === '/67/receipt') {
      await route.fulfill(permissions.includes('ALL_FUNCTIONS') ? { json: record } : denied);
    } else if (url.pathname.includes('/configurations')) {
      await route.fulfill({ json: { enabled: false, value: 0 } });
    } else {
      await route.fulfill({ json: [] });
    }
  });
  await page.addInitScript(
    ({ granted, date, spanish }) => {
      sessionStorage.setItem(
        'mifosXCredentials',
        JSON.stringify({
          authenticated: true,
          base64EncodedAuthenticationKey: 'synthetic-key',
          permissions: granted,
          roles: [],
          userId: 1509,
          username: 'Synthetic user',
          officeId: 1,
          officeName: 'Synthetic office',
          shouldRenewPassword: false
        })
      );
      localStorage.setItem('mifosXServerURL', location.origin);
      localStorage.setItem('mifosXServerDate', date);
      localStorage.setItem(
        'mifosXLanguage',
        JSON.stringify(spanish ? { name: 'Español', code: 'es' } : { name: 'English', code: 'en' })
      );
      window.print = () => {
        document.body.dataset.printedReference = document.querySelector('.receipt')?.textContent?.includes('WD-SYN-67')
          ? 'WD-SYN-67'
          : 'missing';
        window.dispatchEvent(new Event('afterprint'));
      };
    },
    { granted: permissions, date: day, spanish }
  );
  await page.goto(path);
  await expect(page.locator('mifosx-withdrawals')).toBeVisible();
  return requests;
}

async function lookup(page: Page) {
  const panel = page.locator('.receipt-lookup');
  await panel.getByRole('button', { name: 'Reprint Receipt', exact: true }).click();
  await panel.getByLabel('Withdrawal ID').fill('67');
  await panel.getByRole('button', { name: 'Retrieve Withdrawal' }).click();
  return panel;
}

test('offers the existing cash allocation workflow and refreshes after provisioning', async ({ page }) => {
  const requests = await open(page, { refreshSucceeds: true });
  const setup = page.locator('.setup-state');
  await expect(setup.getByRole('alert')).toContainText('exactly one active cashier assignment');
  const link = setup.getByRole('link', { name: 'Open Cash Drawer' });
  await expect(link).toHaveAttribute('href', /base-teller\/cash-allocations$/);
  if (evidence) await page.screenshot({ path: `${evidence}/after-drawer.png` });
  await setup.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('heading', { name: 'Search Customer' })).toBeVisible();
  expect(requests).toEqual([
    'GET /context',
    'GET /context'
  ]);
});

test('gives staff guidance only with authorized management navigation', async ({ page }) => {
  await open(page, { readiness: 'source.forbidden' });
  const setup = page.locator('.setup-state');
  await expect(setup.getByRole('alert')).toContainText('active staff member');
  await expect(setup.getByRole('link', { name: 'Users' })).toHaveAttribute('href', /appusers$/);
  await expect(setup.getByRole('link', { name: 'Open Cash Drawer' })).toHaveCount(0);
  if (evidence) await page.screenshot({ path: `${evidence}/after-staff.png` });
});

test('keeps the historical authorization error inside the receipt panel', async ({ page }) => {
  const requests = await open(page, { lookupDenied: true });
  const setup = page.locator('.setup-state');
  await expect(setup).toContainText('exactly one active cashier assignment');
  const panel = await lookup(page);
  await expect(panel.getByRole('alert')).toContainText('You do not have permission');
  await expect(setup).toContainText('exactly one active cashier assignment');
  await expect(setup).not.toContainText('You do not have permission');
  if (evidence) await page.screenshot({ path: `${evidence}/after-lookup-denied.png` });
  expect(requests).toEqual([
    'GET /context',
    'GET /67'
  ]);
});

test('displays and prints authorized history without a current drawer', async ({ page }) => {
  const requests = await open(page);
  const panel = await lookup(page);
  await expect(panel.getByRole('heading', { name: 'Historical Withdrawal' })).toBeVisible();
  await expect(panel).toContainText('WD-SYN-67');
  await expect(panel).toContainText('2026-12-04');
  await expect(page.getByText('Withdrawal Recorded Successfully')).toHaveCount(0);
  if (evidence) await page.screenshot({ path: `${evidence}/after-history.png`, fullPage: true });
  await panel.getByRole('button', { name: 'Print Receipt', exact: true }).click();
  await expect(page.locator('body')).toHaveAttribute('data-printed-reference', 'WD-SYN-67');
  expect(requests).toEqual([
    'GET /context',
    'GET /67',
    'GET /67/receipt'
  ]);
});

test('allows read-only history and configuration with no print or open action', async ({ page }) => {
  const requests = await open(page, { permissions: [
      'ALL_FUNCTIONS_READ',
      'READ_BASE_TELLER_WITHDRAWAL'
    ] });
  const setup = page.locator('.setup-state');
  await expect(setup.getByRole('link', { name: 'View Cash Drawer Configuration' })).toHaveAttribute(
    'href',
    /base-teller\/cash-allocations$/
  );
  await expect(setup.getByRole('link', { name: 'Open Cash Drawer' })).toHaveCount(0);
  const panel = await lookup(page);
  await expect(panel.getByRole('heading', { name: 'Historical Withdrawal' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Print Receipt', exact: true })).toHaveCount(0);
  expect(requests).toEqual([
    'GET /context',
    'GET /67'
  ]);
});

test('uses localized office guidance and hides unavailable recovery links', async ({ page }) => {
  await open(page, {
    readiness: 'office.forbidden',
    permissions: [
      'READ_BASE_TELLER_WITHDRAWAL',
      'READ_CLIENT',
      'READ_SAVINGSACCOUNT'
    ],
    spanish: true
  });
  const setup = page.locator('.setup-state');
  await expect(setup.getByRole('alert')).toContainText('oficina autorizada');
  await expect(setup.getByRole('link')).toHaveCount(0);
  if (evidence) await page.screenshot({ path: `${evidence}/after-office-es-MX.png` });
});
