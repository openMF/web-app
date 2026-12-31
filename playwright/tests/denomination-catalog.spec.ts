/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { expect, test, Page, Route } from '@playwright/test';

// WEB-1511. Deterministic synthetic HTTP fixtures only: the browser never reaches a live backend, and backend
// persistence is proven separately by the Savings Plugin HTTP integration tests.
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: 'UTC', locale: 'en-US' });

const BUSINESS_DATE = '2026-12-05';
const OPENING = '/#/organization/base-teller/cash-allocations';
const CATALOG = '/#/organization/base-teller/denomination-catalog';
const ADMIN = ['ALL_FUNCTIONS'];
const TELLER = [
  'READ_BASE_TELLER_CASH_ALLOCATION',
  'CREATE_BASE_TELLER_CASH_ALLOCATION'
];

interface Row {
  id: number;
  identifier: string;
  currencyCode: string;
  value: number;
  denominationType: string;
  active: boolean;
}

interface Scenario {
  permissions: string[];
  catalog: Row[];
  registration: (route: Route, body: Row) => Promise<void>;
}

let scenario: Scenario;
let registrations: unknown[];
let activations: string[];
let unexpectedWrites: string[];

function context(currencyCode: string | null) {
  return {
    businessDate: BUSINESS_DATE,
    officeId: 1,
    officeName: 'Synthetic Branch',
    currencyCode,
    vaultBalance: 0,
    currencies: [
      {
        code: 'SYN',
        name: 'Synthetic Peso',
        displaySymbol: 'S$',
        decimalPlaces: 2,
        denominations: scenario.catalog
          .filter((row) => row.active && row.currencyCode === 'SYN')
          .map((row) => ({
            identifier: row.identifier,
            type: row.denominationType,
            value: row.value,
            quantity: 0,
            subtotal: 0
          }))
      }
    ],
    cashiers: []
  };
}

async function open(page: Page, url: string): Promise<void> {
  await page.addInitScript((permissions: string[]) => {
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        base64EncodedAuthenticationKey: 'synthetic-key',
        permissions,
        roles: [],
        userId: 1511,
        username: 'synthetic-user',
        officeId: 1,
        officeName: 'Synthetic Branch',
        shouldRenewPassword: false
      })
    );
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
  }, scenario.permissions);
  await page.clock.setFixedTime(new Date(`${BUSINESS_DATE}T12:00:00Z`));
  await page.goto(url);
}

test.beforeEach(async ({ page }) => {
  registrations = [];
  activations = [];
  unexpectedWrites = [];
  scenario = {
    permissions: ADMIN,
    catalog: [
      { id: 2, identifier: 'SYN-C050', currencyCode: 'SYN', value: 0.5, denominationType: 'COIN', active: false }
    ],
    registration: async (route, body) => {
      const row = { ...body, id: 9, value: Number(body.value) };
      scenario.catalog = [
        row,
        ...scenario.catalog
      ];
      await route.fulfill({ json: { ...row, createdBy: 1511, createdOnUtc: `${BUSINESS_DATE}T12:00:00Z` } });
    }
  };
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
    const activation = /\/v2\/base-teller\/denominations\/(\d+)\/activate$/.exec(path);
    if (path.endsWith('/v2/base-teller/denominations') && request.method() === 'POST') {
      registrations.push(request.postDataJSON());
      await scenario.registration(route, request.postDataJSON());
    } else if (activation && request.method() === 'POST') {
      activations.push(activation[1]);
      const row = scenario.catalog.find((item) => item.id === Number(activation[1]));
      if (row) {
        row.active = true;
      }
      await route.fulfill({ json: row });
    } else if (request.method() !== 'GET') {
      unexpectedWrites.push(`${request.method()} ${path}`);
      await route.fulfill({ status: 405, json: { errors: [] } });
    } else if (path.endsWith('/v2/base-teller/denominations')) {
      await route.fulfill({ json: scenario.catalog });
    } else if (path.endsWith('/v2/base-teller/cash-allocations/context')) {
      await route.fulfill({ json: context(url.searchParams.get('currencyCode')) });
    } else if (path.endsWith('/currencies')) {
      await route.fulfill({
        json: { selectedCurrencyOptions: [{ code: 'SYN', name: 'Synthetic Peso', decimalPlaces: 2 }] }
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
  // Only catalog registration and activation may be sent; no cash allocation or other write is expected.
  expect(unexpectedWrites).toEqual([]);
});

async function chooseOption(page: Page, label: string, option: string | RegExp): Promise<void> {
  await page.getByRole('dialog').getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option }).click();
}

test('an administrator configures denominations from an empty Cash Drawer Opening and returns to count them', async ({
  page
}, info) => {
  await open(page, OPENING);
  const empty = page.locator('.cash-allocation .empty-state');
  await expect(empty).toContainText('No active denominations are configured for this currency');
  await page.screenshot({ path: info.outputPath('opening-empty-admin.png'), fullPage: true });
  await empty.getByRole('link', { name: 'Configure Denominations' }).click();

  await expect(page).toHaveURL(/denomination-catalog\?currencyCode=SYN&from=cash-allocation$/);
  const table = page.getByTestId('denomination-table-SYN');
  await expect(table).toContainText('SYN-C050');
  await expect(table).toContainText('Inactive');

  await page.getByTestId('denomination-register').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('combobox', { name: 'Currency' })).toContainText('Synthetic Peso (SYN)');
  await chooseOption(page, 'Type', 'Banknote');
  await dialog.getByRole('textbox', { name: 'Value' }).fill('100.505');
  await dialog.getByRole('textbox', { name: 'Identifier' }).fill('syn-b100');
  await dialog.getByRole('button', { name: 'Register Denomination' }).click();
  await expect(dialog).toContainText('Enter a number with at most 2 decimal places');
  expect(registrations).toEqual([]);

  await dialog.getByRole('textbox', { name: 'Value' }).fill('100.50');
  await dialog.getByRole('button', { name: 'Register Denomination' }).click();
  await expect(dialog).toBeHidden();
  expect(registrations).toEqual([
    { identifier: 'SYN-B100', currencyCode: 'SYN', value: '100.50', denominationType: 'BANKNOTE', active: true }
  ]);
  await expect(page.getByTestId('denomination-notice')).toContainText('SYN-B100 is registered and active');
  await expect(table.getByRole('row', { name: /SYN-B100/ })).toContainText('100.50 SYN');

  await page.getByTestId('denomination-activate-SYN-C050').click();
  await expect(page.getByRole('dialog')).toContainText('SYN-C050 (0.50 SYN)');
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByTestId('denomination-notice')).toContainText('SYN-C050 is active');
  expect(activations).toEqual(['2']);
  await expect(table.getByRole('row', { name: /SYN-C050/ })).toContainText('Active');
  await expect(page.getByTestId('denomination-activate-SYN-C050')).toHaveCount(0);
  await expect(page.locator('mifosx-denomination-catalog .summary')).toHaveText('2 of 2 active');
  await page.screenshot({ path: info.outputPath('catalog-after-admin.png'), fullPage: true });

  await page.getByTestId('denomination-return-to-opening').click();
  // The redesigned count shows one tile, with its own quantity input, per active denomination.
  await expect(page.locator('.cash-allocation input[formcontrolname="quantity"]')).toHaveCount(2);
  await expect(page.locator('.cash-allocation .empty-state')).toHaveCount(0);
});

test('an ordinary teller sees guidance only and cannot open the catalog', async ({ page }) => {
  scenario.permissions = TELLER;
  await open(page, OPENING);

  const empty = page.locator('.cash-allocation .empty-state');
  await expect(empty).toContainText('Ask an authorized administrator to configure the denomination catalog');
  await expect(empty.getByRole('link', { name: 'Configure Denominations' })).toHaveCount(0);

  await page.goto(CATALOG);
  await expect(page).toHaveURL(/\/organization\/base-teller$/);
  await expect(page.locator('mifosx-denomination-catalog')).toHaveCount(0);
});

test('a read-only user sees the catalog without registration or activation', async ({ page }) => {
  scenario.permissions = ['ALL_FUNCTIONS_READ'];
  await open(page, CATALOG);

  await expect(page.getByTestId('denomination-table-SYN')).toContainText('SYN-C050');
  await expect(page.getByTestId('denomination-register')).toHaveCount(0);
  await expect(page.getByTestId('denomination-activate-SYN-C050')).toHaveCount(0);
});

test('a duplicate value is reported on the field from its structured backend code', async ({ page }) => {
  scenario.registration = (route) =>
    route.fulfill({
      status: 400,
      json: {
        errors: [
          {
            parameterName: 'value',
            userMessageGlobalisationCode: 'validation.msg.baseTeller.denominationCatalog.value.duplicate',
            defaultUserMessage: 'Backend text',
            args: [{ value: 2 }]
          }
        ]
      }
    });
  await open(page, CATALOG);
  await page.getByTestId('denomination-register').click();
  const dialog = page.getByRole('dialog');
  await chooseOption(page, 'Currency', /Synthetic Peso/);
  await chooseOption(page, 'Type', 'Coin');
  await dialog.getByRole('textbox', { name: 'Value' }).fill('0.50');
  await dialog.getByRole('textbox', { name: 'Identifier' }).fill('SYN-C050-B');
  await dialog.getByRole('button', { name: 'Register Denomination' }).click();

  await expect(dialog).toContainText('A denomination with this value is already registered for this currency');
  await expect(dialog).toBeVisible();
  expect(registrations).toHaveLength(1);
});
