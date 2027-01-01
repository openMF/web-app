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
const CLIENT_ID = 5;
const FD_ACCOUNT_ID = 335;
const WITHDRAWAL_URL = `/#/clients/${CLIENT_ID}/fixed-deposits-accounts/${FD_ACCOUNT_ID}/actions/Withdrawal`;
const PREMATURE_CLOSE_URL = `/#/clients/${CLIENT_ID}/fixed-deposits-accounts/${FD_ACCOUNT_ID}/actions/Premature%20Close`;

const FD_ACCOUNT = {
  id: FD_ACCOUNT_ID,
  accountNo: '000000335',
  clientId: CLIENT_ID,
  clientName: 'Asha Rao',
  savingsProductId: 4,
  savingsProductName: '12-Month Fixed Deposit',
  status: { id: 300, code: 'savingsAccountStatusType.active', value: 'Active', active: true },
  timeline: {
    submittedOnDate: [
      2026,
      1,
      10
    ],
    approvedOnDate: [
      2026,
      1,
      12
    ],
    activatedOnDate: [
      2026,
      1,
      15
    ]
  },
  currency: { code: 'USD', name: 'US Dollar', displaySymbol: '$', decimalPlaces: 2 },
  depositAmount: 10000,
  maturityAmount: 10800,
  summary: {
    currency: { code: 'USD', name: 'US Dollar', displaySymbol: '$', decimalPlaces: 2 },
    accountBalance: 10000
  },
  transactions: [],
  charges: []
};

const WITHDRAWAL_TEMPLATE = {
  currency: { code: 'USD', name: 'US Dollar', displaySymbol: '$', decimalPlaces: 2 },
  paymentTypeOptions: [
    { id: 1, name: 'Cash' },
    { id: 2, name: 'Bank Transfer' }
  ]
};

const PREMATURE_CALCULATION = {
  maturityAmount: 10450,
  onAccountClosureOptions: [
    { id: 100, value: 'Withdraw deposit' },
    { id: 200, value: 'Transfer to Savings' }
  ],
  savingsAccounts: [
    { id: 77, accountNo: 'SAV-000077' },
    { id: 88, accountNo: 'SAV-000088' }
  ]
};

interface RecordedPost {
  path: string;
  command: string | null;
  body: Record<string, unknown>;
}

let transactionPosts: RecordedPost[];
let accountCommands: RecordedPost[];
let unexpectedWrites: string[];
let rejectNextTransaction: boolean;
let rejectNextPrematureClose: boolean;

async function open(page: Page, url: string): Promise<void> {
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
  await page.goto(url);
}

test.beforeEach(async ({ page }) => {
  transactionPosts = [];
  accountCommands = [];
  unexpectedWrites = [];
  rejectNextTransaction = false;
  rejectNextPrematureClose = false;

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
    const command = url.searchParams.get('command');

    if (path.endsWith(`/fixeddepositaccounts/${FD_ACCOUNT_ID}/transactions`) && request.method() === 'POST') {
      transactionPosts.push({ path, command, body: request.postDataJSON() });
      if (rejectNextTransaction) {
        rejectNextTransaction = false;
        await route.fulfill({
          status: 403,
          json: {
            defaultUserMessage: 'Insufficient funds to complete withdrawal.',
            errors: [{ defaultUserMessage: 'Insufficient funds to complete withdrawal.' }]
          }
        });
      } else {
        await route.fulfill({ json: { resourceId: 901 } });
      }
    } else if (path.endsWith(`/fixeddepositaccounts/${FD_ACCOUNT_ID}`) && request.method() === 'POST') {
      accountCommands.push({ path, command, body: request.postDataJSON() });
      if (command === 'calculatePrematureAmount') {
        await route.fulfill({ json: PREMATURE_CALCULATION });
      } else if (command === 'prematureClose' && rejectNextPrematureClose) {
        rejectNextPrematureClose = false;
        await route.fulfill({
          status: 403,
          json: {
            defaultUserMessage: 'Premature closure is not permitted on this date.',
            errors: [{ defaultUserMessage: 'Premature closure is not permitted on this date.' }]
          }
        });
      } else {
        await route.fulfill({ json: { resourceId: FD_ACCOUNT_ID } });
      }
    } else if (request.method() !== 'GET') {
      unexpectedWrites.push(`${request.method()} ${path}`);
      await route.fulfill({ status: 405, json: { errors: [] } });
    } else if (path.endsWith(`/fixeddepositaccounts/${FD_ACCOUNT_ID}/transactions/template`)) {
      await route.fulfill({ json: WITHDRAWAL_TEMPLATE });
    } else if (path.endsWith(`/fixeddepositaccounts/${FD_ACCOUNT_ID}`)) {
      await route.fulfill({ json: FD_ACCOUNT });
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
  expect(unexpectedWrites).toEqual([]);
});

test('a teller posts a fixed deposit withdrawal with payment details and returns to transactions', async ({ page }) => {
  await open(page, WITHDRAWAL_URL);

  await expect(page.getByRole('button', { name: 'Submit' })).toBeDisabled();

  await page.getByLabel('Transaction Amount').fill('1000');
  await page.getByRole('combobox', { name: 'Payment Type' }).click();
  await page.getByRole('option', { name: 'Cash' }).click();

  await page.getByText('Show Payment Details').click();
  await page.getByRole('textbox', { name: 'Receipt Number' }).fill('RCP-42');

  await expect(page.getByRole('button', { name: 'Submit' })).toBeEnabled();
  await page.getByRole('button', { name: 'Submit' }).click();

  await expect(page).toHaveURL(
    new RegExp(`#/clients/${CLIENT_ID}/fixed-deposits-accounts/${FD_ACCOUNT_ID}/transactions$`)
  );
  expect(transactionPosts).toEqual([
    {
      path: `/fineract-provider/api/v1/fixeddepositaccounts/${FD_ACCOUNT_ID}/transactions`,
      command: 'withdrawal',
      body: {
        transactionDate: '05 December 2026',
        transactionAmount: 1000,
        paymentTypeId: 1,
        accountNumber: '',
        checkNumber: '',
        routingCode: '',
        receiptNumber: 'RCP-42',
        bankNumber: '',
        note: '',
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      }
    }
  ]);
});

test('a rejected fixed deposit withdrawal re-enables Submit so the teller can retry', async ({ page }) => {
  rejectNextTransaction = true;
  await open(page, WITHDRAWAL_URL);

  await page.getByLabel('Transaction Amount').fill('25000');
  await page.getByRole('combobox', { name: 'Payment Type' }).click();
  await page.getByRole('option', { name: 'Cash' }).click();
  await page.getByRole('button', { name: 'Submit' }).click();

  await expect(page).toHaveURL(new RegExp('/actions/Withdrawal$'));
  await expect(page.getByRole('button', { name: 'Submit' })).toBeEnabled();

  const amount = page.getByLabel('Transaction Amount');
  await amount.click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await amount.fill('500');
  await page.getByRole('button', { name: 'Submit' }).click();

  await expect(page).toHaveURL(
    new RegExp(`#/clients/${CLIENT_ID}/fixed-deposits-accounts/${FD_ACCOUNT_ID}/transactions$`)
  );
  expect(transactionPosts.map((entry) => entry.body['transactionAmount'])).toEqual([
    25000,
    500
  ]);
});

test('a teller calculates premature closure, transfers proceeds to savings, and confirms', async ({ page }) => {
  await open(page, PREMATURE_CLOSE_URL);

  await expect(page.getByRole('button', { name: 'Confirm' })).toBeDisabled();

  await page.getByRole('textbox', { name: 'Premature Close Date' }).fill('05/12/2026');
  await page.getByRole('textbox', { name: 'Premature Close Date' }).press('Tab');

  const maturityAmount = page.getByLabel('Maturity Amount');
  await expect(maturityAmount).toHaveValue('10450');
  await expect(maturityAmount).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Confirm' })).toBeDisabled();

  await page.getByRole('combobox', { name: 'Action' }).click();
  await page.getByRole('option', { name: 'Transfer to Savings' }).click();
  await expect(page.getByRole('button', { name: 'Confirm' })).toBeDisabled();

  await page.getByRole('combobox', { name: 'Transfer to Savings' }).click();
  await page.getByRole('option', { name: 'SAV-000077' }).click();
  await page.getByRole('textbox', { name: 'Transfer Description' }).fill('Early closure payout');
  await page.getByRole('textbox', { name: 'Note' }).fill('Client requested early closure');

  await expect(page.getByRole('button', { name: 'Confirm' })).toBeEnabled();
  await page.getByRole('button', { name: 'Confirm' }).click();

  await expect(page).toHaveURL(new RegExp(`#/clients/${CLIENT_ID}/fixed-deposits-accounts/${FD_ACCOUNT_ID}/general$`));
  expect(accountCommands).toEqual([
    {
      path: `/fineract-provider/api/v1/fixeddepositaccounts/${FD_ACCOUNT_ID}`,
      command: 'calculatePrematureAmount',
      body: {
        closedOnDate: '05 December 2026',
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      }
    },
    {
      path: `/fineract-provider/api/v1/fixeddepositaccounts/${FD_ACCOUNT_ID}`,
      command: 'prematureClose',
      body: {
        closedOnDate: '05 December 2026',
        onAccountClosureId: 200,
        toSavingsAccountId: 77,
        transferDescription: 'Early closure payout',
        note: 'Client requested early closure',
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      }
    }
  ]);
});

test('a rejected premature closure re-enables Confirm so the teller can retry', async ({ page }) => {
  rejectNextPrematureClose = true;
  await open(page, PREMATURE_CLOSE_URL);

  await page.getByRole('textbox', { name: 'Premature Close Date' }).fill('05/12/2026');
  await page.getByRole('textbox', { name: 'Premature Close Date' }).press('Tab');
  await expect(page.getByLabel('Maturity Amount')).toHaveValue('10450');

  await page.getByRole('combobox', { name: 'Action' }).click();
  await page.getByRole('option', { name: 'Withdraw deposit' }).click();
  await page.getByRole('button', { name: 'Confirm' }).click();

  await expect(page).toHaveURL(new RegExp('/actions/Premature%20Close$'));
  await expect(page.getByRole('button', { name: 'Confirm' })).toBeEnabled();

  await page.getByRole('button', { name: 'Confirm' }).click();

  await expect(page).toHaveURL(new RegExp(`#/clients/${CLIENT_ID}/fixed-deposits-accounts/${FD_ACCOUNT_ID}/general$`));
  expect(accountCommands.map((entry) => entry.command)).toEqual([
    'calculatePrematureAmount',
    'prematureClose',
    'prematureClose'
  ]);
});
