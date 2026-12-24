/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Page, test } from '@playwright/test';

// WEB-1498: Cash Inventory Monitoring with the responses the Savings Plugin returned in its WEB-1498 integration
// tests (synthetic data). The browser never reaches a backend: every request is answered by the fixture below.
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: 'UTC', locale: 'en-US' });

const INVENTORY_PAGE = '/#/organization/base-teller/cash-inventory';
const AS_OF = '2026-12-04T18:19:42Z';

type Row = Record<string, unknown> & { custodianKey: string; inventoryType: string; currencyCode: string };
interface Failure {
  status: number;
  body: unknown;
}

const context = {
  custodians: [
    { key: 'VAULT:2', type: 'VAULT', resourceId: 2, code: '2', name: 'Safe/Vault - WEB-1498 Branch' },
    { key: 'TELLER:1', type: 'TELLER', resourceId: 1, code: '1', name: 'WEB-1498 Head Cashier' },
    { key: 'TELLER:3', type: 'TELLER', resourceId: 3, code: '3', name: 'WEB-1498 Idle Teller' },
    { key: 'TELLER:2', type: 'TELLER', resourceId: 2, code: '2', name: 'WEB-1498 Operational Teller' }
  ],
  transactionTypes: [
    { code: 'CASH', name: 'Cash' },
    { code: 'CHECK', name: 'Check' }
  ],
  currencies: [
    { code: 'MXN', name: 'Mexican Peso', decimalPlaces: 2 },
    { code: 'USD', name: 'US Dollar', decimalPlaces: 2 }
  ]
};

const cash = (key: string, name: string, amounts: number[], cutOff?: { at: string; amount: number }): Row => ({
  custodianKey: key,
  custodianType: key.split(':')[0],
  resourceId: Number(key.split(':')[1]),
  userCode: key.split(':')[1],
  name,
  inventoryType: 'CASH',
  currencyCode: 'MXN',
  decimalPlaces: 2,
  initialBalance: amounts[0],
  accumulatedInflows: amounts[1],
  accumulatedOutflows: amounts[2],
  cutOffs: amounts[3],
  balance: amounts[4],
  // Fineract omits null properties, so a row without a cut-off has no cut-off fields at all.
  ...(cutOff ? { lastCutOffAt: cutOff.at, lastCutOffAmount: cutOff.amount } : {}),
  asOf: AS_OF
});

// The inventory after the vault opening, the drawer allocations and one teller's closing.
const recordedRows = (): Row[] => [
  cash(
    'VAULT:2',
    'Safe/Vault - WEB-1498 Branch',
    [
      5000,
      1000,
      3000,
      0,
      3000
    ]
  ),
  cash(
    'TELLER:1',
    'WEB-1498 Head Cashier',
    [
      3000,
      0,
      1000,
      0,
      2000
    ]
  ),
  cash(
    'TELLER:2',
    'WEB-1498 Operational Teller',
    [
      1000,
      0,
      0,
      1000,
      0
    ],
    {
      at: '2026-12-04T18:19:42.551488Z',
      amount: 1000
    }
  )
];

const domainRule = (code: string, message: string): Failure => ({
  status: 403,
  body: {
    developerMessage: 'Request was understood but caused a domain rule violation.',
    httpStatusCode: '403',
    defaultUserMessage: 'Errors contain reason for domain rule violation.',
    userMessageGlobalisationCode: 'validation.msg.domain.rule.violation',
    errors: [
      {
        developerMessage: message,
        defaultUserMessage: message,
        userMessageGlobalisationCode: `error.msg.base.teller.cash.inventory.${code}`,
        parameterName: 'id',
        args: []
      }
    ]
  }
});

const notAuthorized: Failure = {
  status: 403,
  body: {
    developerMessage:
      'The user associated with credentials passed on this request does not have sufficient privileges to perform this action.',
    httpStatusCode: '403',
    defaultUserMessage: 'Insufficient privileges to perform this action.',
    userMessageGlobalisationCode: 'error.msg.not.authorized',
    errors: [
      {
        developerMessage: 'User has no authority to: READ_BASE_TELLER_CASH_INVENTORY',
        defaultUserMessage: 'User has no authority to: READ_BASE_TELLER_CASH_INVENTORY',
        userMessageGlobalisationCode: 'error.msg.not.authorized',
        parameterName: 'id',
        args: []
      }
    ]
  }
};

let rows: Row[];
let unavailableCustodians: string[];
let unsupportedCurrencies: string[];
let contextFailure: Failure | null;
let inventoryFailure: Failure | null;
let inventoryRequests: Record<string, string>[];
let unexpectedWrites: string[];

function inventory(filters: Record<string, string>): Failure | Row[] {
  if (filters.custodianKey && unavailableCustodians.includes(filters.custodianKey)) {
    return domainRule(
      'custodian.forbidden',
      "Custodian does not exist or is outside the authenticated user's authorized scope."
    );
  }
  if (filters.currencyCode && unsupportedCurrencies.includes(filters.currencyCode)) {
    return domainRule('currency.unsupported', 'Currency is not enabled for the Fineract tenant.');
  }
  return rows
    .filter(
      (row) =>
        (!filters.custodianKey || row.custodianKey === filters.custodianKey) &&
        (!filters.transactionType || row.inventoryType === filters.transactionType) &&
        (!filters.currencyCode || row.currencyCode === filters.currencyCode)
    )
    .map((row) => {
      const response = { ...row };
      if (filters.showLastCutOff !== 'true') {
        delete response.lastCutOffAt;
        delete response.lastCutOffAmount;
      }
      return response;
    });
}

test.beforeEach(async ({ page }) => {
  rows = recordedRows();
  unavailableCustodians = [];
  unsupportedCurrencies = [];
  contextFailure = null;
  inventoryFailure = null;
  inventoryRequests = [];
  unexpectedWrites = [];
  await page.context().addInitScript(() => {
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
    // Global alerts close themselves after two seconds, so record every one the page shows.
    const shown = new Set<Element>();
    new MutationObserver(() =>
      document.querySelectorAll('mat-snack-bar-container').forEach((alert) => shown.add(alert))
    ).observe(document, { childList: true, subtree: true });
    (window as unknown as { shownGlobalAlerts: () => string[] }).shownGlobalAlerts = () =>
      Array.from(shown, (alert) => alert.textContent?.trim() ?? '');
  });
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
    if (request.method() !== 'GET') {
      unexpectedWrites.push(`${request.method()} ${path}`);
      await route.fulfill({ status: 405, json: { errors: [] } });
    } else if (path.endsWith('/v2/base-teller/cash-inventory/context')) {
      await route.fulfill(
        contextFailure ? { status: contextFailure.status, json: contextFailure.body } : { json: context }
      );
    } else if (path.endsWith('/v2/base-teller/cash-inventory')) {
      const filters = Object.fromEntries(url.searchParams);
      inventoryRequests.push(filters);
      const result = inventoryFailure ?? inventory(filters);
      await route.fulfill(Array.isArray(result) ? { json: result } : { status: result.status, json: result.body });
    } else if (path.endsWith('/notifications')) {
      // The toolbar's notification tray expects a page; an array breaks every later rendering pass of the shell.
      await route.fulfill({ json: { pageItems: [], totalFilteredRecords: 0 } });
    } else {
      await route.fulfill({ json: [] });
    }
  });
});

test.afterEach(() => {
  // The screen only reads: no test may send a command.
  expect(unexpectedWrites).toEqual([]);
});

async function open(page: Page): Promise<void> {
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        base64EncodedAuthenticationKey: 'synthetic-key',
        permissions: ['READ_BASE_TELLER_CASH_INVENTORY'],
        roles: [],
        userId: 1498,
        username: 'synthetic-supervisor',
        officeId: 1,
        officeName: 'Synthetic Branch',
        shouldRenewPassword: false
      })
    );
  });
  await page.clock.setFixedTime(new Date('2026-12-04T19:00:00Z'));
  await page.goto(INVENTORY_PAGE);
  await expect(page.locator('mifosx-cash-inventory h2')).toHaveText('Cash Inventory Monitoring');
}

async function choose(page: Page, filter: string, option: string): Promise<void> {
  await page.getByRole('combobox', { name: filter }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

const apply = (page: Page) => page.getByRole('button', { name: 'Apply Filters' }).click();
const dataRows = (page: Page) => page.locator('mifosx-cash-inventory tr[mat-row]');
const message = (page: Page) => page.locator('mifosx-cash-inventory .message.error');
// A global alert opens in the same rendering pass as the error message, so reading this once the message is shown
// is enough to prove that none was raised.
const shownAlerts = (page: Page) =>
  page.evaluate(() => (window as unknown as { shownGlobalAlerts: () => string[] }).shownGlobalAlerts());
const COLUMNS = [
  'User',
  'Name',
  'Type',
  'Currency',
  'Initial Balance',
  'Accumulated Inflows',
  'Accumulated Outflows',
  'Cut-offs',
  'Available Balance'
];

test('keeps the column headings and explains the inventory scope when the API returns no records', async ({ page }) => {
  rows = [];
  await open(page);

  await expect(page.getByRole('columnheader')).toHaveText(COLUMNS);
  await expect(dataRows(page)).toHaveCount(0);
  const empty = page.locator('mifosx-cash-inventory .empty-state');
  await expect(empty).toContainText('No cash inventory records found.');
  await expect(empty).toContainText(
    'Cash inventory includes cash recorded on the current business date and checks still in custody.'
  );
  await expect(empty).not.toContainText('Nothing matches the selected filters.');
  expect(inventoryRequests).toEqual([{}]);
});

test('shows the backend balances and narrows them with combined filters', async ({ page }) => {
  await open(page);

  await expect(page.getByRole('columnheader')).toHaveText(COLUMNS);
  await expect(dataRows(page)).toHaveCount(3);
  await expect(dataRows(page).locator('.balance-cell strong')).toHaveText([
    '3,000.00',
    '2,000.00',
    '0.00'
  ]);
  await expect(page.locator('mifosx-cash-inventory .as-of')).toContainText('Last Updated');
  // No cut-off details unless they are requested.
  await expect(page.locator('mifosx-cash-inventory .balance-cell small')).toHaveCount(0);

  await choose(page, 'User', 'WEB-1498 Operational Teller');
  await choose(page, 'Transaction Type', 'Cash');
  await choose(page, 'Currency', 'MXN — Mexican Peso');
  await page.getByRole('checkbox', { name: 'Show Last Cut-off' }).check();
  await apply(page);

  await expect(dataRows(page)).toHaveCount(1);
  await expect(dataRows(page)).toContainText('WEB-1498 Operational Teller');
  await expect(dataRows(page).locator('.balance-cell strong')).toHaveText('0.00');
  await expect(dataRows(page).locator('.balance-cell small')).toHaveText(
    /^\s*Last Cut-off: 12\/4\/26, 6:19 PM\s*·\s*1,000\.00\s*$/
  );
  expect(inventoryRequests.at(-1)).toEqual({
    custodianKey: 'TELLER:2',
    transactionType: 'CASH',
    currencyCode: 'MXN',
    showLastCutOff: 'true'
  });

  // An idle custodian has nothing on the business date: the headings stay and the filters are named as the cause.
  await choose(page, 'User', 'WEB-1498 Idle Teller');
  await apply(page);
  await expect(page.getByRole('columnheader')).toHaveText(COLUMNS);
  await expect(dataRows(page)).toHaveCount(0);
  await expect(page.locator('mifosx-cash-inventory .empty-state')).toContainText(
    'Nothing matches the selected filters. Select All in a filter to include more records.'
  );

  await choose(page, 'User', 'All');
  await choose(page, 'Transaction Type', 'All');
  await choose(page, 'Currency', 'All');
  await apply(page);
  await expect(dataRows(page)).toHaveCount(3);
  expect(inventoryRequests.at(-1)).toEqual({ showLastCutOff: 'true' });
});

test('explains rejected filters without reporting a permission failure or raising a global alert', async ({ page }) => {
  // The custodian and the currency were withdrawn after the filter options were loaded.
  unavailableCustodians = ['TELLER:3'];
  unsupportedCurrencies = ['USD'];
  await open(page);
  await expect(dataRows(page)).toHaveCount(3);

  await choose(page, 'User', 'WEB-1498 Idle Teller');
  await apply(page);
  await expect(message(page)).toHaveText(
    'The selected user does not exist or is outside your access scope. Choose another user or select All.'
  );
  expect(await shownAlerts(page)).toEqual([]);
  await expect(message(page).getByRole('button', { name: 'Retry' })).toHaveCount(0);
  await expect(page.getByRole('columnheader')).toHaveCount(0);

  await choose(page, 'User', 'All');
  await choose(page, 'Currency', 'USD — US Dollar');
  await apply(page);
  await expect(message(page)).toHaveText(
    'The selected currency is not enabled. Choose another currency or select All.'
  );

  expect(await shownAlerts(page)).toEqual([]);
  await expect(page.getByText('You do not have permission to view cash inventory.')).toHaveCount(0);
});

test('reports a missing permission only for the Fineract authorization failure', async ({ page }) => {
  inventoryFailure = notAuthorized;
  await open(page);

  await expect(message(page)).toHaveText('You do not have permission to view cash inventory.');
  expect(await shownAlerts(page)).toEqual([]);
  await expect(message(page).getByRole('button', { name: 'Retry' })).toHaveCount(0);
  await expect(page.locator('mifosx-cash-inventory .empty-state')).toHaveCount(0);
});

test('shows an expired session on the screen and ends the session when other requests are rejected', async ({
  page
}) => {
  inventoryFailure = { status: 401, body: {} };
  await open(page);
  await expect(message(page)).toHaveText('Your session has expired. Please log in again.');
  expect(await shownAlerts(page)).toEqual([]);
  await expect(message(page).getByRole('button', { name: 'Retry' })).toHaveCount(0);

  // The filter options go through the application's global error handler, which ends the
  // rejected session and sends the user to the login page with this screen as the return URL.
  contextFailure = { status: 401, body: {} };
  await page.reload();
  await expect(page).toHaveURL(/#\/login\?returnUrl=%2Forganization%2Fbase-teller%2Fcash-inventory/);
  await expect
    .poll(() => shownAlerts(page))
    .toEqual([expect.stringContaining('Your session has expired. Please log in again.')]);
  expect(await page.evaluate(() => sessionStorage.getItem('mifosXCredentials'))).toBeNull();
});

test('offers a retry after a server failure and then shows the inventory', async ({ page }) => {
  inventoryFailure = { status: 500, body: { errors: [] } };
  await open(page);
  await expect(message(page)).toContainText('Unable to load cash inventory.');
  expect(await shownAlerts(page)).toEqual([]);

  inventoryFailure = null;
  await message(page).getByRole('button', { name: 'Retry' }).click();
  await expect(dataRows(page)).toHaveCount(3);
  await expect(message(page)).toHaveCount(0);
});

test('shows each currency code once, in the Currency column, at the precision of that currency', async ({ page }) => {
  rows = [
    cash(
      'TELLER:2',
      'WEB-1498 Operational Teller',
      [
        10000,
        0,
        8000,
        0,
        2000
      ]
    ),
    {
      ...cash(
        'TELLER:1',
        'WEB-1498 Head Cashier',
        [
          1234567.5,
          0,
          -250.25,
          0,
          -1234567.89
        ]
      ),
      inventoryType: 'CHECK',
      currencyCode: 'USD'
    },
    {
      ...cash(
        'VAULT:2',
        'Safe/Vault - WEB-1498 Branch',
        [
          10000,
          500,
          0,
          0,
          10500
        ]
      ),
      currencyCode: 'JPY',
      decimalPlaces: 0
    }
  ];
  await open(page);

  await expect(dataRows(page)).toHaveCount(3);
  await expect(dataRows(page).nth(0).locator('td')).toHaveText([
    '2',
    'WEB-1498 Operational Teller',
    'Cash',
    'MXN',
    '10,000.00',
    '0.00',
    '8,000.00',
    '0.00',
    '2,000.00'
  ]);
  await expect(dataRows(page).nth(1).locator('td')).toHaveText([
    '1',
    'WEB-1498 Head Cashier',
    'Check',
    'USD',
    '1,234,567.50',
    '0.00',
    '-250.25',
    '0.00',
    '-1,234,567.89'
  ]);
  await expect(dataRows(page).nth(2).locator('td')).toHaveText([
    '2',
    'Safe/Vault - WEB-1498 Branch',
    'Cash',
    'JPY',
    '10,000',
    '500',
    '0',
    '0',
    '10,500'
  ]);
  // The available balance stays bold.
  const weight = await dataRows(page)
    .first()
    .locator('.balance-cell strong')
    .evaluate((element) => Number(getComputedStyle(element).fontWeight));
  expect(weight).toBeGreaterThanOrEqual(600);
});

test('labels the user filter and column in Spanish', async ({ page }) => {
  await open(page);
  await page.locator('mifosx-toolbar mifosx-language-selector mat-select').first().click();
  await page.getByRole('option', { name: 'Español (Spanish)', exact: true }).click();

  await expect(page.getByRole('columnheader').first()).toHaveText('Usuario');
  await expect(page.getByRole('combobox', { name: 'Usuario' })).toBeVisible();
  await expect(page.locator('mifosx-cash-inventory header p').first()).toHaveText(
    'Revise el inventario de efectivo y cheques por usuario, tipo de transacción y moneda.'
  );
  await expect(page.getByText(/Custodio/)).toHaveCount(0);
  await expect(dataRows(page).first().locator('.balance-cell strong')).toHaveText('3,000.00');
});
