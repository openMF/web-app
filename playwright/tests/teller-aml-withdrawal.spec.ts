/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { expect, test } from '@playwright/test';

test('screens a cash withdrawal without replaying or dispatching a financial execution', async ({ page }) => {
  const customer = {
    clientId: 31,
    clientNumber: 'SYN-31',
    displayName: 'Alex Synthetic',
    clientType: 'Person',
    status: 'Active',
    officeId: 2,
    officeName: 'Testing branch',
    eligible: true
  };
  const account = {
    accountId: 42,
    accountNumber: 'SYN-42',
    productId: 8,
    productName: 'Testing Savings',
    currencyCode: 'MXN',
    decimalPlaces: 2,
    status: 'ACTIVE',
    availableAmount: '5000.00',
    withdrawalEligible: true,
    restrictions: []
  };
  const cashier = {
    cashierId: 3,
    cashierName: 'Cashier',
    tellerId: 4,
    tellerName: 'Teller',
    officeId: 2,
    officeName: 'Testing branch',
    staffId: 5
  };
  const denomination = {
    denominationId: 'note',
    currencyCode: 'MXN',
    denominationType: 'BANKNOTE',
    denominationValue: '500.00',
    availableQuantity: 100
  };
  const businessDate = '2026-12-04';
  const root = '/base-teller/withdrawals';
  const writes: string[] = [];
  const screens: unknown[] = [];
  await page.addInitScript(() => {
    const credentials = JSON.stringify({
      authenticated: true,
      userId: 1,
      username: 'fixture',
      officeId: 1,
      officeName: 'Testing branch',
      permissions: ['ALL_FUNCTIONS'],
      roles: [],
      base64EncodedAuthenticationKey: 'fixture',
      rememberMe: true
    });
    localStorage.setItem('mifosXCredentials', credentials);
    sessionStorage.setItem('mifosXCredentials', credentials);
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
  });
  await page.route('**/fineract-provider/**', async (route) => {
    const endpoint = new URL(route.request().url()).pathname.replace(/^.*\/api\/v\d+/, '');
    if (endpoint === '/base-teller/aml/screenings') {
      screens.push(route.request().postDataJSON().transaction);
      return route.fulfill({
        json: {
          correlationId: '185c507c-170c-40a3-8a5c-6597ebe25089',
          decision: 'BLOCK',
          reason: 'CONFIRMED_MATCH',
          policyVersion: 'synthetic-v1',
          screenedAt: Date.now() / 1000,
          expiresAt: (Date.now() + 300000) / 1000,
          escalationRequired: false
        }
      });
    }
    let json: unknown = [];
    if (endpoint === root + '/context') {
      json = {
        businessDate,
        cashier,
        supportedMethods: ['CASH'],
        supportedCurrencies: ['MXN'],
        permissions: [
          'CREATE_BASE_TELLER_WITHDRAWAL',
          'WITHDRAWAL_SAVINGSACCOUNT'
        ],
        identificationTypes: [{ id: 9, name: 'Registered ID' }],
        cashPaymentTypes: [{ id: 7, name: 'Cash' }],
        checkCapabilities: { supported: false, reason: 'No check issuer lifecycle' },
        denominations: [denomination],
        accountOwnerOnly: true
      };
    } else if (endpoint === root + '/customers') json = { pageItems: [customer], totalFilteredRecords: 1 };
    else if (endpoint === root + '/customers/31/accounts') json = [account];
    else if (endpoint === root + '/accounts/42') json = account;
    else if (endpoint === root + '/preview') {
      json = {
        status: 'PREVIEW',
        customer,
        account,
        cashier,
        method: 'CASH',
        currencyCode: 'MXN',
        businessDate,
        amount: '1000.00',
        accountDebit: '1000.00',
        physicalCashOutflow: '1000.00',
        denominations: [{ ...denomination, quantity: 2, lineAmount: '1000.00' }],
        recipient: { identificationType: 'Registered ID', maskedReference: '****9999' },
        inflowsByCurrency: {},
        outflowsByCurrency: { MXN: '1000.00' }
      };
    } else if (route.request().method() !== 'GET') {
      writes.push(endpoint);
      return route.fulfill({ status: 409, json: {} });
    }
    await route.fulfill({ json });
  });

  await page.goto('/#/organization/base-teller/withdrawals');
  const search = page.locator('input[formcontrolname="value"]');
  await search.fill('Alex');
  await search.press('Enter');
  await page.getByRole('button', { name: /Alex Synthetic/ }).click();
  await page.locator('.account-select mat-select').click();
  await page.getByRole('option', { name: /SYN-42/ }).click();
  await page.locator('mat-select[formcontrolname="method"]').click();
  await expect(page.getByRole('option', { name: /Check/ })).toBeDisabled();
  await page.getByRole('option', { name: 'Cash', exact: true }).click();
  await page.locator('input[formcontrolname="amount"]').fill('1000.00');
  await page.locator('mat-select[formcontrolname="identificationTypeId"]').click();
  await page.getByRole('option', { name: 'Registered ID' }).click();
  await page.locator('input[formcontrolname="identificationReference"]').fill('SYN-9999');
  await page.locator('.denomination-row input').fill('2');
  await page.locator('form .confirmation-actions button[type="submit"]').click();

  await expect(page.getByTestId('teller-aml')).toContainText('Operation blocked');
  await expect(page.locator('.confirmation-actions button[color="primary"]')).toBeDisabled();
  expect(screens).toEqual([
    {
      operation: 'WITHDRAWAL',
      clientId: 31,
      accountId: 42,
      method: 'CASH',
      paymentTypeId: 7,
      amount: 1000,
      currency: 'MXN',
      transactionDate: businessDate
    }
  ]);
  expect(writes).toEqual([]);
});
