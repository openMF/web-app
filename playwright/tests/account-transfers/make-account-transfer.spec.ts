/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { expect, test, Page } from '@playwright/test';

// Synthetic HTTP fixtures only: the browser never reaches a live backend.
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: 'UTC', locale: 'en-US' });

const BUSINESS_DATE = '2026-12-05';
const FROM_CLIENT = { id: 5, displayName: 'Asha Rao', officeId: 1, officeName: 'Head Office' };
const TO_CLIENT = { id: 8, displayName: 'Ravi Kumar', officeId: 1 };
const TO_ACCOUNT = { id: 77, accountNo: '000000077', productName: 'Synthetic Savings' };
const TRANSFER = `/#/clients/${FROM_CLIENT.id}/standing-instructions/make-account-transfer?accountType=fromsavings&savingsId=11`;

let transfers: Record<string, unknown>[];
let unexpectedWrites: string[];
let rejectTransfer: boolean;

function template(params: URLSearchParams) {
  const toSavings = params.get('toClientId') === String(TO_CLIENT.id) && params.get('toAccountType') === '2';
  return {
    fromClient: FROM_CLIENT,
    fromOffice: { id: 1, name: 'Head Office' },
    currency: { code: 'USD', name: 'US Dollar', displaySymbol: '$', decimalPlaces: 2 },
    fromAccount: {
      id: 11,
      accountNo: '000000011',
      productName: 'Synthetic Savings',
      availableBalance: 500,
      currency: { code: 'USD', displaySymbol: '$', decimalPlaces: 2 }
    },
    fromAccountType: { id: 2, value: 'Savings Account' },
    transferAmount: 0,
    toOfficeOptions: [{ id: 1, name: 'Head Office' }],
    toClientOptions: [TO_CLIENT],
    toAccountTypeOptions: [
      { id: 1, value: 'Loan Account' },
      { id: 2, value: 'Savings Account' }
    ],
    toAccountOptions: toSavings ? [TO_ACCOUNT] : []
  };
}

async function open(page: Page): Promise<void> {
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
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
    localStorage.setItem('mifosXDateFormat', JSON.stringify('dd MMMM yyyy'));
  });
  await page.clock.setFixedTime(new Date(`${BUSINESS_DATE}T12:00:00Z`));
  await page.goto(TRANSFER);
}

test.beforeEach(async ({ page }) => {
  transfers = [];
  unexpectedWrites = [];
  rejectTransfer = false;
  await page.context().addInitScript((date: string) => {
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXServerDate', date);
  }, BUSINESS_DATE);
  await page.context().route('**/assets/env.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'window.env = { productionModeEnableRBAC: true, productionMode: true };'
    })
  );
  await page.context().route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (path.endsWith('/accounttransfers') && request.method() === 'POST') {
      transfers.push(request.postDataJSON());
      await (rejectTransfer
        ? route.fulfill({
            status: 403,
            json: { defaultUserMessage: 'Insufficient account balance.', errors: [] }
          })
        : route.fulfill({ json: { resourceId: 901 } }));
    } else if (request.method() !== 'GET') {
      unexpectedWrites.push(`${request.method()} ${path}`);
      await route.fulfill({ status: 405, json: { errors: [] } });
    } else if (path.endsWith('/accounttransfers/template')) {
      await route.fulfill({ json: template(url.searchParams) });
    } else if (path.endsWith('/clients')) {
      const name = (url.searchParams.get('displayName') ?? '').toLowerCase();
      const sameOffice = url.searchParams.get('officeId') === String(TO_CLIENT.officeId);
      const pageItems =
        sameOffice && name !== '' && TO_CLIENT.displayName.toLowerCase().includes(name) ? [TO_CLIENT] : [];
      await route.fulfill({ json: { totalFilteredRecords: pageItems.length, pageItems } });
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
  // Only the transfer itself may be sent.
  expect(unexpectedWrites).toEqual([]);
});

async function chooseOption(page: Page, label: string, option: string | RegExp): Promise<void> {
  await page.getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name: option }).click();
}

async function chooseBeneficiary(page: Page): Promise<void> {
  await chooseOption(page, 'Office', 'Head Office');
  await page.getByRole('combobox', { name: 'Client' }).fill('Ravi');
  await page.getByRole('option', { name: /Ravi Kumar/ }).click();
  await chooseOption(page, 'Account Type', 'Savings Account');
  await chooseOption(page, 'Account', /000000077/);
  await page.getByRole('button', { name: 'Next' }).first().click();
}

test('a teller transfers money from a savings account to another client', async ({ page }) => {
  await open(page);
  await chooseBeneficiary(page);

  await page.getByRole('spinbutton', { name: 'Amount' }).fill('120.50');
  await page.getByRole('textbox', { name: 'Description' }).fill('Rent for December');
  await page.getByRole('button', { name: 'Submit' }).click();

  await expect(page.getByText('Transfer Successful')).toBeVisible();
  expect(transfers).toEqual([
    {
      fromAccountId: '11',
      fromAccountType: '2',
      fromClientId: FROM_CLIENT.id,
      fromOfficeId: FROM_CLIENT.officeId,
      toOfficeId: 1,
      toClientId: TO_CLIENT.id,
      toAccountType: 2,
      toAccountId: TO_ACCOUNT.id,
      transferAmount: 120.5,
      transferDescription: 'Rent for December',
      transferDate: '05 December 2026',
      dateFormat: 'dd MMMM yyyy',
      locale: 'en'
    }
  ]);
});

test('an amount above the available balance cannot be submitted', async ({ page }) => {
  await open(page);
  await chooseBeneficiary(page);

  await page.getByRole('spinbutton', { name: 'Amount' }).fill('500.01');
  await page.getByRole('textbox', { name: 'Description' }).fill('Too much');
  await expect(page.getByText('Insufficient balance. Your account balance is 500.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Submit' })).toBeDisabled();

  // The full balance is still allowed.
  await page.getByRole('spinbutton', { name: 'Amount' }).fill('500');
  await expect(page.getByRole('button', { name: 'Submit' })).toBeEnabled();
  expect(transfers).toEqual([]);
});

test('a transfer the server refuses shows its reason', async ({ page }) => {
  rejectTransfer = true;
  await open(page);
  await chooseBeneficiary(page);

  await page.getByRole('spinbutton', { name: 'Amount' }).fill('50');
  await page.getByRole('textbox', { name: 'Description' }).fill('Refused');
  await page.getByRole('button', { name: 'Submit' }).click();

  await expect(page.getByText('Transfer Failed')).toBeVisible();
  await expect(page.locator('.status-message')).toHaveText('Insufficient account balance.');
  expect(transfers).toHaveLength(1);
});
