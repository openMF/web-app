/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { expect, test, Page, Route } from '@playwright/test';

// WEB-1495. Deterministic synthetic HTTP fixtures only: the browser never reaches a live backend,
// and backend persistence is proven separately by the Savings Plugin HTTP integration tests.
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: 'UTC', locale: 'en-US' });

const BUSINESS_DATE = '2026-11-30';
const PAGE = '/#/organization/base-teller/service-payments';
const ADMIN = ['ALL_FUNCTIONS'];
const TELLER = [
  'READ_BASE_TELLER_SERVICE_PAYMENT',
  'CREATE_BASE_TELLER_SERVICE_PAYMENT'
];
const denominations = [
  { identifier: 'SYN-100', value: 100, type: 'BANKNOTE' },
  { identifier: 'SYN-10', value: 10, type: 'BANKNOTE' }
];
const glAccounts = [
  { id: 10, name: 'Synthetic Cash', glCode: '1100', disabled: false, manualEntriesAllowed: true, type: { id: 1 } },
  { id: 20, name: 'Synthetic Payable', glCode: '2100', disabled: false, manualEntriesAllowed: true, type: { id: 2 } },
  { id: 30, name: 'Synthetic Fees', glCode: '4100', disabled: false, manualEntriesAllowed: true, type: { id: 4 } },
  { id: 40, name: 'Synthetic VAT', glCode: '2200', disabled: false, manualEntriesAllowed: true, type: { id: 2 } }
].map((account) => ({ ...account, usage: { id: 1 }, description: '' }));
const registeredService = {
  id: 9,
  code: 'SYN-WATER',
  name: 'Synthetic Water',
  active: true,
  currencyCode: 'USD',
  commissionType: 'PERCENTAGE',
  commissionValue: 2.5,
  commissionVatRate: 16,
  denominations
};

interface Scenario {
  permissions: string[];
  services: unknown[];
  servicesStatus: number;
  registration: (route: Route, body: unknown) => Promise<void>;
}

let scenario: Scenario;
let registrations: unknown[];
let serviceReads: number;
let unexpectedWrites: string[];

async function open(page: Page): Promise<void> {
  await page.addInitScript((permissions: string[]) => {
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        base64EncodedAuthenticationKey: 'synthetic-key',
        permissions,
        roles: [],
        userId: 1495,
        username: 'synthetic-user',
        officeId: 1,
        officeName: 'Synthetic Branch',
        shouldRenewPassword: false
      })
    );
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
  }, scenario.permissions);
  await page.clock.setFixedTime(new Date(`${BUSINESS_DATE}T12:00:00Z`));
  await page.goto(PAGE);
}

test.beforeEach(async ({ page }) => {
  registrations = [];
  serviceReads = 0;
  unexpectedWrites = [];
  scenario = {
    permissions: ADMIN,
    services: [],
    servicesStatus: 200,
    registration: async (route) => {
      scenario.services = [registeredService];
      await route.fulfill({
        json: {
          ...registeredService,
          cashGlAccountId: 10,
          settlementGlAccountId: 20,
          commissionGlAccountId: 30,
          vatGlAccountId: 40,
          createdBy: 1495,
          createdOnUtc: `${BUSINESS_DATE}T12:00:00Z`
        }
      });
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
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/v2/base-teller/service-payments/services') && request.method() === 'POST') {
      registrations.push(request.postDataJSON());
      await scenario.registration(route, request.postDataJSON());
    } else if (path.endsWith('/v2/base-teller/service-payments/services')) {
      serviceReads++;
      await route.fulfill({
        status: scenario.servicesStatus,
        json: scenario.servicesStatus === 200 ? scenario.services : { errors: [] }
      });
    } else if (path.endsWith('/v2/base-teller/service-payments/quote') && request.method() === 'POST') {
      await route.fulfill({
        json: {
          ...request.postDataJSON(),
          serviceCode: 'SYN-WATER',
          serviceName: 'Synthetic Water',
          commission: 25,
          commissionVat: 4,
          totalToPay: 1029,
          businessDate: BUSINESS_DATE
        }
      });
    } else if (path.endsWith('/v2/base-teller/service-payments/77/receipt')) {
      await route.fulfill({
        json: {
          transactionId: 77,
          receiptNumber: 'SP-SYN-77',
          status: 'COMPLETED',
          businessDate: BUSINESS_DATE,
          payerName: 'Ada Synthetic',
          serviceName: 'Synthetic Water',
          serviceReference: 'INV-77',
          baseAmount: 1000,
          commission: 25,
          commissionVat: 4,
          totalPaid: 1029,
          amountReceived: 1100,
          change: 71,
          currencyCode: 'USD',
          denominations: [{ denominationId: 'SYN-100', value: 100, quantity: 11 }]
        }
      });
    } else if (request.method() !== 'GET') {
      unexpectedWrites.push(`${request.method()} ${path}`);
      await route.fulfill({ status: 405, json: { errors: [] } });
    } else if (path.endsWith('/paymenttypes')) {
      await route.fulfill({ json: [{ id: 3, name: 'Synthetic Cash', isCashPayment: true }] });
    } else if (path.endsWith('/currencies')) {
      await route.fulfill({
        json: { selectedCurrencyOptions: [{ code: 'USD', name: 'US Dollar', decimalPlaces: 2 }] }
      });
    } else if (path.endsWith('/glaccounts')) {
      await route.fulfill({ json: glAccounts });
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
  // Only the registration POST and quote may be sent; no payment or other write is expected.
  expect(unexpectedWrites).toEqual([]);
});

async function chooseOption(page: Page, label: string, option: string | RegExp): Promise<void> {
  await page.getByRole('dialog').getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option }).click();
}

async function fillRegistration(page: Page): Promise<void> {
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Service Code' }).fill('syn-water');
  await dialog.getByRole('textbox', { name: 'Service Name' }).fill('Synthetic Water');
  await chooseOption(page, 'Currency', /US Dollar/);
  await chooseOption(page, 'Commission Type', 'Percentage of the amount');
  await dialog.getByRole('textbox', { name: 'Commission Value' }).fill('2.5');
  await dialog.getByRole('textbox', { name: 'Commission VAT Rate' }).fill('16');
  await chooseOption(page, 'Cash GL Account', '(1100) Synthetic Cash');
  await chooseOption(page, 'Settlement GL Account', '(2100) Synthetic Payable');
  await chooseOption(page, 'Commission GL Account', '(4100) Synthetic Fees');
  await chooseOption(page, 'Commission VAT GL Account', '(2200) Synthetic VAT');
}

test('an administrator registers a service from the empty catalog and can select it for a payment', async ({
  page
}) => {
  await open(page);
  const empty = page.locator('.catalog-empty');
  await expect(empty).toContainText('No service payment services are configured');
  await expect(empty).toContainText('Register a service to offer it to tellers.');
  await expect(empty.getByRole('button', { name: 'Refresh' })).toBeVisible();

  await empty.getByRole('button', { name: 'Register Service' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'General Information' })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Commission Configuration' })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Accounting Configuration' })).toBeVisible();
  await expect(dialog.getByRole('combobox', { name: 'Commission GL Account' })).toHaveAttribute(
    'aria-disabled',
    'true'
  );
  await fillRegistration(page);
  await dialog.getByRole('button', { name: 'Register Service' }).click();

  await expect(dialog).toBeHidden();
  expect(registrations).toEqual([
    {
      code: 'syn-water',
      name: 'Synthetic Water',
      active: true,
      currencyCode: 'USD',
      commissionType: 'PERCENTAGE',
      commissionValue: '2.5',
      commissionVatRate: '16',
      cashGlAccountId: 10,
      settlementGlAccountId: 20,
      commissionGlAccountId: 30,
      vatGlAccountId: 40
    }
  ]);
  await expect(page.getByRole('status').filter({ hasText: 'is registered and can now be selected' })).toContainText(
    'Synthetic Water (SYN-WATER)'
  );
  expect(serviceReads).toBe(2);

  await page.getByRole('radio', { name: 'Non-client' }).click();
  await page.getByRole('textbox', { name: 'Payer Name' }).fill('Ada Synthetic');
  await page.getByRole('combobox', { name: 'Service' }).click();
  await page.getByRole('option', { name: 'Synthetic Water (SYN-WATER)' }).click();
  await page.getByRole('textbox', { name: 'Service Reference' }).fill('INV-1495');
  await page.getByRole('textbox', { name: 'Amount' }).fill('1000');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.locator('.authoritative-summary')).toContainText('1029 USD');
});

test('a teller without catalog permission is told to contact an administrator', async ({ page }) => {
  scenario.permissions = TELLER;
  await open(page);

  const empty = page.locator('.catalog-empty');
  await expect(empty).toContainText('An administrator must register a service');
  await expect(page.getByRole('button', { name: 'Register Service' })).toHaveCount(0);
  await expect(empty.getByRole('button', { name: 'Refresh' })).toBeVisible();
});

test('an API failure is reported as an error, not as an empty catalog', async ({ page }) => {
  scenario.servicesStatus = 500;
  await open(page);

  await expect(page.getByRole('alert')).toContainText('Service payment configuration could not be loaded');
  await expect(page.getByText('No service payment services are configured')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Register Service' })).toHaveCount(0);
  scenario.servicesStatus = 200;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.locator('.catalog-empty')).toBeVisible();
});

test('a duplicate code is shown on the field and a pending registration cannot be submitted twice', async ({
  page
}) => {
  let release: () => void = () => undefined;
  let signalStarted: () => void = () => undefined;
  const handlerStarted = new Promise<void>((resolve) => (signalStarted = resolve));
  scenario.registration = async (route) => {
    const held = new Promise<void>((resolve) => (release = resolve));
    signalStarted();
    await held;
    await route.fulfill({
      status: 400,
      json: {
        errors: [
          {
            parameterName: 'code',
            userMessageGlobalisationCode: 'validation.msg.baseTeller.serviceCatalog.code.duplicate',
            defaultUserMessage: 'A service with this code is already registered.'
          }
        ]
      }
    });
  };
  await open(page);
  await page.locator('.catalog-empty').getByRole('button', { name: 'Register Service' }).click();
  await fillRegistration(page);
  const dialog = page.getByRole('dialog');
  const submit = dialog.locator('button[type="submit"]');
  await submit.click();
  await handlerStarted;
  await expect(submit).toBeDisabled();
  await submit.click({ force: true });
  release();

  await expect(dialog.getByText('A service with this code is already registered.')).toBeVisible();
  expect(registrations).toHaveLength(1);
  await expect(dialog).toBeVisible();
});

test('an older Savings Plugin without the registration endpoint is explained', async ({ page }) => {
  scenario.registration = (route) => route.fulfill({ status: 405, body: '' });
  await open(page);
  await page.locator('.catalog-empty').getByRole('button', { name: 'Register Service' }).click();
  await fillRegistration(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Register Service' }).click();

  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
    'Service registration is not available on this server'
  );
});

test('receipt retrieval and reprint remain available without configured services', async ({ page }) => {
  await page.addInitScript(() => {
    if (!location.hash.includes('transactionId')) {
      location.hash = '#/organization/base-teller/service-payments?transactionId=77';
    }
  });
  await open(page);

  await expect(page.getByText('SP-SYN-77')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reprint Receipt' })).toBeVisible();
  await expect(page.locator('.catalog-empty')).toHaveCount(0);
});

test('WEB-1697: typed denomination quantities update the totals and the payment posts once', async ({ page }) => {
  const mxn = {
    ...registeredService,
    id: 12,
    code: '0012',
    name: 'Synthetic Service',
    currencyCode: 'MXN',
    commissionValue: 0,
    commissionVatRate: 0,
    denominations: [
      { identifier: 'SYN-MXN-100', value: 100, type: 'BANKNOTE' },
      { identifier: 'SYN-MXN-50', value: 50, type: 'BANKNOTE' },
      { identifier: 'SYN-MXN-0.5', value: 0.5, type: 'COIN' }
    ]
  };
  const payments: Array<Record<string, unknown>> = [];
  scenario.services = [mxn];
  await page.route(
    (url) => url.pathname.endsWith('/search'),
    (route) => route.fulfill({ json: [{ entityId: 42, entityName: 'Grace Synthetic', entityAccountNo: 'CL-42' }] })
  );
  await page.route('**/v2/base-teller/service-payments/clients/42', (route) =>
    route.fulfill({
      json: { clientId: 42, accountNo: 'CL-42', displayName: 'Grace Synthetic', officeId: 1, officeName: 'Synthetic' }
    })
  );
  await page.route('**/v2/base-teller/service-payments/quote', (route) =>
    route.fulfill({
      json: {
        ...route.request().postDataJSON(),
        payerName: 'Grace Synthetic',
        serviceCode: '0012',
        serviceName: 'Synthetic Service',
        commission: 0,
        commissionVat: 0,
        totalToPay: 100,
        businessDate: BUSINESS_DATE
      }
    })
  );
  await page.route('**/v2/base-teller/service-payments', (route) => {
    payments.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        transactionId: 1697,
        receiptNumber: 'SP-SYN-1697',
        status: 'COMPLETED',
        businessDate: BUSINESS_DATE,
        payerName: 'Grace Synthetic',
        serviceName: 'Synthetic Service',
        serviceReference: '111',
        baseAmount: 100,
        commission: 0,
        commissionVat: 0,
        totalPaid: 100,
        amountReceived: 100,
        change: 0,
        currencyCode: 'MXN',
        denominations: [{ denominationId: 'SYN-MXN-50', value: 50, quantity: 2 }]
      }
    });
  });
  scenario.permissions = TELLER;
  await open(page);

  await page.getByRole('textbox', { name: 'Client name, account number or external ID' }).fill('Grace');
  await page.locator('.service-payment').getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('option', { name: /Grace Synthetic/ }).click();
  await page.getByRole('combobox', { name: 'Service' }).click();
  await page.getByRole('option', { name: 'Synthetic Service (0012)' }).click();
  await page.getByRole('textbox', { name: 'Service Reference' }).fill('111');
  await page.getByRole('textbox', { name: 'Amount' }).fill('100');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(page.locator('.authoritative-summary')).toContainText('100 MXN');
  await page.locator('.step-actions').first().getByRole('button', { name: 'Next' }).click();

  const rows = page.locator('.denomination-row');
  const totals = page.locator('.cash-panel ~ .totals-grid');
  const insufficient = page.getByText('Cash received cannot be less than the total to pay');
  const next = page.locator('.step-actions').nth(1).getByRole('button', { name: 'Next' });
  await expect(insufficient).toBeVisible();
  await expect(next).toBeDisabled();

  await rows.nth(0).getByRole('spinbutton').fill('1');
  await expect(rows.nth(0).locator('strong').nth(1)).toHaveText('100 MXN');
  await expect(totals).toContainText('Total Cash Received100 MXN');
  await expect(totals).toContainText('Change to Give0 MXN');
  await expect(insufficient).toBeHidden();
  await expect(next).toBeEnabled();

  await rows.nth(0).getByRole('spinbutton').fill('0');
  await rows.nth(1).getByRole('spinbutton').fill('2');
  await expect(rows.nth(0).locator('strong').nth(1)).toHaveText('0 MXN');
  await expect(rows.nth(1).locator('strong').nth(1)).toHaveText('100 MXN');
  await expect(totals).toContainText('Total Cash Received100 MXN');
  await expect(next).toBeEnabled();

  await rows.nth(1).getByRole('spinbutton').press('ArrowDown');
  await expect(totals).toContainText('Total Cash Received50 MXN');
  await expect(totals).toContainText('Change to Give-50 MXN');
  await expect(insufficient).toBeVisible();
  await expect(next).toBeDisabled();

  await rows.nth(1).getByRole('spinbutton').press('ArrowUp');
  await expect(totals).toContainText('Total Cash Received100 MXN');
  await expect(next).toBeEnabled();
  await next.click();

  await expect(page.getByText('50 × 2 = 100 MXN')).toBeVisible();
  await page.getByRole('button', { name: 'Finalize' }).click();
  await expect(page.getByText('SP-SYN-1697')).toBeVisible();
  expect(payments).toHaveLength(1);
  expect(payments[0]).toMatchObject({
    payerType: 'CLIENT',
    clientId: 42,
    serviceId: 12,
    serviceReference: '111',
    baseAmount: '100',
    currencyCode: 'MXN',
    businessDate: BUSINESS_DATE,
    paymentTypeId: 3,
    denominations: [{ denominationId: 'SYN-MXN-50', value: '50', quantity: 2 }]
  });
  expect(payments[0].idempotencyKey).toEqual(expect.any(String));
});
