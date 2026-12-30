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
const SHARE_ACCOUNT_ID = 14;
const APPLY_SHARES_URL = `/#/clients/${CLIENT_ID}/shares-accounts/${SHARE_ACCOUNT_ID}/actions/Apply%20Additional%20Shares`;
const REDEEM_SHARES_URL = `/#/clients/${CLIENT_ID}/shares-accounts/${SHARE_ACCOUNT_ID}/actions/Redeem%20Shares`;

const SHARE_ACCOUNT = {
  id: SHARE_ACCOUNT_ID,
  accountNo: '000000014',
  clientId: CLIENT_ID,
  clientName: 'Asha Rao',
  productId: 3,
  productName: 'Member Equity Shares',
  status: { id: 300, code: 'shareAccountStatusType.active', value: 'Active', active: true },
  timeline: { activatedDate: [
      2026,
      1,
      15
    ] },
  currency: { code: 'USD', name: 'US Dollar', displaySymbol: '$', decimalPlaces: 2 },
  currentMarketPrice: 25,
  summary: {
    totalApprovedShares: 40,
    totalPendingForApprovalShares: 0
  },
  purchasedShares: [],
  charges: [],
  dividends: []
};

interface ShareCommandRequest {
  command: string | null;
  body: Record<string, unknown>;
}

let shareCommands: ShareCommandRequest[];
let unexpectedWrites: string[];
let rejectNextCommand: boolean;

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
  shareCommands = [];
  unexpectedWrites = [];
  rejectNextCommand = false;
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
    if (path.endsWith(`/accounts/share/${SHARE_ACCOUNT_ID}`) && request.method() === 'POST') {
      shareCommands.push({
        command: url.searchParams.get('command'),
        body: request.postDataJSON()
      });
      if (rejectNextCommand) {
        rejectNextCommand = false;
        await route.fulfill({
          status: 403,
          json: {
            defaultUserMessage: 'Requested shares exceed approved shares.',
            errors: [{ defaultUserMessage: 'Requested shares exceed approved shares.' }]
          }
        });
      } else {
        await route.fulfill({ json: { resourceId: SHARE_ACCOUNT_ID } });
      }
    } else if (request.method() !== 'GET') {
      unexpectedWrites.push(`${request.method()} ${path}`);
      await route.fulfill({ status: 405, json: { errors: [] } });
    } else if (path.endsWith(`/accounts/share/${SHARE_ACCOUNT_ID}`)) {
      await route.fulfill({ json: SHARE_ACCOUNT });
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

test('a teller applies additional shares and returns to the share account', async ({ page }) => {
  await open(page, APPLY_SHARES_URL);

  const unitPrice = page.getByRole('textbox', { name: 'Current Price' });
  await expect(unitPrice).toHaveValue('25');
  await expect(unitPrice).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Submit' })).toBeDisabled();

  await page.getByRole('textbox', { name: 'Request Date' }).fill('05/12/2026');
  await page.getByRole('textbox', { name: 'Total No. of Shares' }).fill('10');
  await page.getByRole('button', { name: 'Submit' }).click();

  await expect(page).toHaveURL(new RegExp(`#/clients/${CLIENT_ID}/shares-accounts/${SHARE_ACCOUNT_ID}/general$`));
  expect(shareCommands).toEqual([
    {
      command: 'applyadditionalshares',
      body: {
        requestedDate: '05 December 2026',
        requestedShares: '10',
        unitPrice: 25,
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      }
    }
  ]);
});

test('a teller redeems shares and returns to the share account', async ({ page }) => {
  await open(page, REDEEM_SHARES_URL);

  await expect(page.getByRole('textbox', { name: 'Current Price' })).toHaveValue('25');
  await expect(page.getByRole('button', { name: 'Submit' })).toBeDisabled();

  await page.getByRole('textbox', { name: 'Request Date' }).fill('05/12/2026');
  await page.getByRole('textbox', { name: 'Total No. of Shares' }).fill('5');
  await page.getByRole('button', { name: 'Submit' }).click();

  await expect(page).toHaveURL(new RegExp(`#/clients/${CLIENT_ID}/shares-accounts/${SHARE_ACCOUNT_ID}/general$`));
  expect(shareCommands).toEqual([
    {
      command: 'redeemshares',
      body: {
        requestedDate: '05 December 2026',
        requestedShares: '5',
        unitPrice: 25,
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      }
    }
  ]);
});

test('a rejected share redemption re-enables Submit so the teller can retry', async ({ page }) => {
  rejectNextCommand = true;
  await open(page, REDEEM_SHARES_URL);

  await page.getByRole('textbox', { name: 'Request Date' }).fill('05/12/2026');
  await page.getByRole('textbox', { name: 'Total No. of Shares' }).fill('100');
  await page.getByRole('button', { name: 'Submit' }).click();

  await expect(page).toHaveURL(new RegExp('/actions/Redeem%20Shares$'));
  await expect(page.getByRole('button', { name: 'Submit' })).toBeEnabled();

  await page.getByRole('textbox', { name: 'Total No. of Shares' }).fill('10');
  await page.getByRole('button', { name: 'Submit' }).click();

  await expect(page).toHaveURL(new RegExp(`#/clients/${CLIENT_ID}/shares-accounts/${SHARE_ACCOUNT_ID}/general$`));
  expect(shareCommands.map((entry) => entry.body['requestedShares'])).toEqual([
    '100',
    '10'
  ]);
});
