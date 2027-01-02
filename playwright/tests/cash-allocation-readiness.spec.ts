/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { test, expect } from '@playwright/test';

// Synthetic HTTP contracts only; these tests never post financial transactions to a backend.
test.use({ storageState: { cookies: [], origins: [] }, launchOptions: { slowMo: 0 } });
const mxn = { code: 'MXN', name: 'Mexican Peso', decimalPlaces: 2, denominations: [] as object[] };
const unit = { identifier: 'synthetic-mxn-unit', type: 'COIN', value: '1.000000', quantity: 0, subtotal: '0' };
let catalog: object[];
let posts: string[];
let contextCalls: number;
let requestKeys: string[];
let failCreate: boolean;
let businessDate: string;
let createErrorCode: string;
let createSucceeds: boolean;
let previewRejection: object | undefined;
let vaultBalance: string;
let cashiers: object[];
let requested: string[];

test.beforeEach(async ({ page }) => {
  catalog = [];
  posts = [];
  requestKeys = [];
  contextCalls = 0;
  failCreate = false;
  businessDate = '2026-11-20';
  createErrorCode = 'drawer.already.opened';
  createSucceeds = false;
  previewRejection = undefined;
  vaultBalance = '0.00';
  cashiers = [];
  requested = [];
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        base64EncodedAuthenticationKey: 'synthetic-test-key',
        permissions: ['ALL_FUNCTIONS'],
        roles: [],
        userId: 1453,
        username: 'Synthetic tester',
        officeId: 1,
        officeName: 'Synthetic office',
        shouldRenewPassword: false
      })
    );
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
  });
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    requested.push(url.pathname + url.search);
    if (url.pathname.endsWith('/cash-allocations/context')) {
      contextCalls++;
      // The initial list has no catalog; only the selected response supplies authoritative rows.
      const currencies = [{ ...mxn, denominations: url.searchParams.has('currencyCode') ? catalog : [] }];
      await route.fulfill({
        json: {
          businessDate,
          officeId: 1,
          officeName: 'Synthetic office',
          currencyCode: url.searchParams.get('currencyCode'),
          vaultBalance,
          currencies,
          cashiers
        }
      });
      return;
    }
    if (request.method() === 'POST' && url.pathname.includes('/cash-allocations')) {
      posts.push(url.pathname);
      const body = request.postDataJSON();
      if (url.pathname.endsWith('/preview') && previewRejection) {
        await route.fulfill({ status: 404, json: previewRejection });
      } else if (url.pathname.endsWith('/preview')) {
        await route.fulfill({
          json: {
            ...body,
            source: 'Opening contra',
            destination: 'Synthetic vault',
            cashInflow: body.amount,
            cashOutflow: body.amount,
            authoritativeTotal: body.amount,
            checksInflow: '0',
            checksOutflow: '0',
            vouchersInflow: '0',
            vouchersOutflow: '0'
          }
        });
      } else {
        requestKeys.push(body.idempotencyKey);
        if (createSucceeds) {
          vaultBalance = body.amount;
          await route.fulfill({ json: { id: 41 } });
        } else if (failCreate) await route.abort('failed');
        else
          await route.fulfill({
            status: 403,
            json: {
              errors: [
                {
                  userMessageGlobalisationCode: 'error.msg.base.teller.cash.allocation.' + createErrorCode,
                  developerMessage: 'SQL private database detail',
                  defaultUserMessage: 'SQL private database detail'
                }
              ]
            }
          });
      }
      return;
    }
    if (request.method() === 'GET' && url.pathname.endsWith('/cash-allocations/41')) {
      await route.fulfill({
        json: {
          id: 41,
          reference: 'CA-SYNTHETIC-41',
          operationType: 'SAFE_VAULT_OPENING',
          status: 'COMPLETED',
          businessDate,
          officeId: 1,
          officeName: 'Synthetic office',
          initiatedBy: 1453,
          initiatedByUsername: 'Synthetic tester',
          source: 'Opening contra',
          destination: 'Synthetic vault',
          currencyCode: 'MXN',
          totalAmount: vaultBalance,
          destinationBalanceBefore: '0.00',
          destinationBalanceAfter: vaultBalance,
          accountingTransactionId: 'S41',
          createdOn: `${businessDate}T10:00:00Z`,
          completedOn: `${businessDate}T10:00:01Z`,
          denominations: [{ ...unit, quantity: Number(vaultBalance), subtotal: vaultBalance }]
        }
      });
      return;
    }
    if (url.pathname.includes('/configurations')) await route.fulfill({ json: { value: 0, enabled: false } });
    else if (url.pathname.includes('/actuator/')) await route.fulfill({ json: { status: 'UP' } });
    else await route.fulfill({ json: [] });
  });
});

test('explains missing MXN denominations on mobile and sends no financial POST', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#/organization/base-teller/cash-allocations');
  await expect(page.getByText('No active denominations are configured for this currency')).toBeVisible();
  // ALL_FUNCTIONS may configure the catalog, so the guidance links to it (WEB-1511); tellers only see guidance.
  const guidance = page.getByText(/MXN has no active denominations\. Register or activate them in the Denomination/);
  await expect(guidance).toBeVisible();
  await expect(page.getByRole('link', { name: 'Configure Denominations' })).toHaveAttribute(
    'href',
    /denomination-catalog\?currencyCode=MXN&from=cash-allocation$/
  );
  await expect(page.getByRole('button', { name: /Review and confirm/ })).toBeDisabled();
  expect(posts).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await guidance.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('missing-denominations-mobile.png'), fullPage: true });
});

test('opens the historical closing for the selected drawer and preserves the return selection', async ({ page }) => {
  catalog = [unit];
  vaultBalance = '1000.00';
  const previousUnclosedBusinessDate = '2026-11-06';
  cashiers = [
    {
      cashierId: 36,
      tellerId: 35,
      cashierName: 'Synthetic cashier',
      tellerName: 'Synthetic window',
      staffId: 51,
      headCashierSource: false,
      currentBalance: 0,
      previousUnclosedBusinessDate
    }
  ];
  const path = '/#/organization/base-teller/cash-allocations';
  await page.goto(path);
  await page.getByTestId('cash-allocation-card-HEAD_CASHIER_ALLOCATION').click();
  const destination = page.getByTestId('cash-allocation-transfer-to');
  await destination.click();
  await page.getByRole('option', { name: /Synthetic cashier/ }).click();
  const recovery = page.getByRole('link', { name: 'Resolve Previous Closing' });
  const href = await recovery.getAttribute('href');
  const params = new URLSearchParams(href?.split('?')[1]);
  expect(Object.fromEntries(params)).toMatchObject({
    officeId: '1',
    tellerId: '35',
    cashierId: '36',
    currencyCode: 'MXN',
    businessDate: previousUnclosedBusinessDate,
    operationType: 'HEAD_CASHIER_ALLOCATION'
  });
  expect(posts).toHaveLength(0);

  cashiers = [{ ...cashiers[0], previousUnclosedBusinessDate: '2026-11-08' }];
  await page.goto(path + '?officeId=1&tellerId=35&cashierId=36&currencyCode=MXN&operationType=HEAD_CASHIER_ALLOCATION');
  await page.reload();
  await expect(destination).toContainText('Synthetic cashier');
  await expect(page.getByText(/Close the drawer for business date 2026-11-08/)).toBeVisible();
  expect(posts).toHaveLength(0);
});

test('renders the selected-response catalog and preserves explicit confirmation and cancellation', async ({
  page
}, testInfo) => {
  catalog = [unit];
  await page.goto('/#/organization/base-teller/cash-allocations');
  await page.locator('input[formcontrolname="quantity"]').fill('3');
  await expect(page.getByText('3.00 MXN', { exact: true }).last()).toBeVisible();
  await page.getByRole('button', { name: /Review and confirm/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  expect(contextCalls).toBe(2);
  expect(posts).toHaveLength(1);
  await expect(page.getByRole('button', { name: /Review and confirm/ })).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath('configured-denominations.png'), fullPage: true });
});

test('renders decimal quantity validation without crashing and keeps preview disabled', async ({ page }) => {
  catalog = [unit];
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/#/organization/base-teller/cash-allocations');
  const quantity = page.locator('input[formcontrolname="quantity"]');
  await quantity.fill('1.5');
  await quantity.blur();
  await expect(page.getByText('Enter a whole number of items')).toBeVisible();
  await expect(page.getByRole('button', { name: /Review and confirm/ })).toBeDisabled();
  expect(posts).toEqual([]);
  expect(errors).toEqual([]);
});

test('preserves the duplicate-opening guard and displays a safe localized error', async ({ page }) => {
  catalog = [unit];
  await page.goto('/#/organization/base-teller/cash-allocations');
  await page.locator('input[formcontrolname="quantity"]').fill('1');
  await page.getByRole('button', { name: /Review and confirm/ }).click();
  await page.getByRole('button', { name: 'Confirm and Post' }).click();
  await expect(page.locator('mifosx-cash-allocation [role="alert"]')).toContainText('Opening is already completed');
  await expect(page.getByText('SQL private database detail', { exact: false })).not.toBeVisible();
  await expect(page.getByRole('heading', { name: 'Cash Allocation Receipt' })).not.toBeVisible();
  expect(requestKeys).toHaveLength(1);
});

test('locks edits after an uncertain create and retries with the original idempotency key', async ({ page }) => {
  catalog = [unit];
  failCreate = true;
  await page.goto('/#/organization/base-teller/cash-allocations');
  await page.locator('input[formcontrolname="quantity"]').fill('1');
  await page.getByRole('button', { name: /Review and confirm/ }).click();
  await page.getByRole('button', { name: 'Confirm and Post' }).click();
  await expect(page.getByText(/The transaction outcome is unresolved/)).toBeVisible();
  await expect(page.locator('input[formcontrolname="quantity"]')).toBeDisabled();
  await expect(page.getByRole('button', { name: /Review and confirm/ })).toBeDisabled();
  await page.getByRole('button', { name: 'Retry Same Transaction' }).click();
  await expect.poll(() => requestKeys.length).toBe(2);
  expect(requestKeys[1]).toBe(requestKeys[0]);
  await page.reload();
  await expect(page.locator('input[formcontrolname="quantity"]')).toBeDisabled();
  await page.getByRole('button', { name: 'Retry Same Transaction' }).click();
  await expect.poll(() => requestKeys.length).toBe(3);
  expect(requestKeys[2]).toBe(requestKeys[0]);
  expect(posts.filter((path) => path.endsWith('/preview'))).toHaveLength(1);
});

test('offers a reachable retry after context retrieval fails', async ({ page }) => {
  catalog = [unit];
  let fail = true;
  await page.route('**/cash-allocations/context**', async (route) => {
    if (fail) {
      fail = false;
      await route.fulfill({ status: 500, json: { developerMessage: 'Private context details' } });
    } else await route.fallback();
  });
  await page.goto('/#/organization/base-teller/cash-allocations');
  await expect(page.locator('mifosx-cash-allocation [role="alert"]')).toBeVisible();
  await expect(page.locator('input[formcontrolname="quantity"]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.locator('input[formcontrolname="quantity"]')).toHaveValue('0');
  await expect(page.getByRole('button', { name: /Review and confirm/ })).toBeDisabled();
  expect(posts).toEqual([]);
});

test('refreshes a newly configured single-currency catalog without reloading the page', async ({ page }) => {
  await page.goto('/#/organization/base-teller/cash-allocations');
  await expect(page.getByTestId('cash-allocation-denominations-retry')).toBeVisible();
  await expect(page.getByRole('button', { name: /Review and confirm/ })).toBeDisabled();
  catalog = [unit];
  await page.getByTestId('cash-allocation-denominations-retry').click();
  await expect(page.locator('input[formcontrolname="quantity"]')).toHaveValue('0');
  await page.locator('input[formcontrolname="quantity"]').fill('1');
  await expect(page.getByRole('button', { name: /Review and confirm/ })).toBeEnabled();
  expect(posts).toEqual([]);
});

test('can supersede a slow currency request using the still-mounted selector', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const jpy = { code: 'JPY', name: 'Yen', decimalPlaces: 0, denominations: [unit] };
  await page.route('**/cash-allocations/context**', async (route) => {
    const code = new URL(route.request().url()).searchParams.get('currencyCode');
    if (code === 'JPY') await gate;
    await route
      .fulfill({
        json: {
          businessDate: '2026-11-20',
          officeId: 1,
          officeName: 'Synthetic office',
          currencyCode: code,
          vaultBalance: code === 'JPY' ? '99' : '7.00',
          cashiers: [],
          currencies: code === 'JPY' ? [jpy] : code === 'MXN' ? [{ ...mxn, denominations: [unit] }] : [
                    mxn,
                    jpy
                  ]
        }
      })
      .catch(() => undefined); // The superseded request is deliberately cancelled by the component.
  });
  try {
    await page.goto('/#/organization/base-teller/cash-allocations');
    await expect(page.locator('input[formcontrolname="quantity"]')).toBeVisible();
    // Two currencies are offered as toggles; the group stays mounted while a currency loads.
    const selector = page.locator('mat-button-toggle-group[formcontrolname="currencyCode"]');
    const element = await selector.elementHandle();
    await selector.locator('mat-button-toggle', { hasText: 'JPY' }).click();
    await expect(page.getByText('Loading cash allocation configuration...')).toBeVisible();
    expect(await element!.evaluate((node) => node.isConnected)).toBe(true);
    await expect(page.getByTestId('cash-allocation-vault-balance')).toHaveCount(0);
    await expect(page.locator('input[formcontrolname="quantity"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Review and confirm/ })).toBeDisabled();
    await selector.locator('mat-button-toggle', { hasText: 'MXN' }).click();
    await expect(page.locator('input[formcontrolname="quantity"]')).toBeVisible();
    release();
    await expect(selector.locator('mat-button-toggle.mat-button-toggle-checked')).toHaveText('MXN');
    await expect(page.getByTestId('cash-allocation-vault-balance')).toHaveText('7.00 MXN');
    expect(posts).toEqual([]);
  } finally {
    release();
  }
});

test('can select another currency after the selected currency fails to load', async ({ page }) => {
  const jpy = { code: 'JPY', name: 'Yen', decimalPlaces: 0, denominations: [] };
  await page.route('**/cash-allocations/context**', async (route) => {
    const code = new URL(route.request().url()).searchParams.get('currencyCode');
    if (code === 'JPY') {
      await route.fulfill({ status: 500, json: {} });
      return;
    }
    await route.fulfill({
      json: {
        businessDate: '2026-11-20',
        officeId: 1,
        officeName: 'Synthetic office',
        currencyCode: code,
        vaultBalance: '7.00',
        cashiers: [],
        currencies: code ? [{ ...mxn, denominations: [unit] }] : [
              mxn,
              jpy
            ]
      }
    });
  });
  await page.goto('/#/organization/base-teller/cash-allocations');
  await expect(page.locator('input[formcontrolname="quantity"]')).toBeVisible();
  const selector = page.locator('mat-button-toggle-group[formcontrolname="currencyCode"]');
  await selector.locator('mat-button-toggle', { hasText: 'JPY' }).click();
  await expect(page.getByTestId('cash-allocation-context-retry')).toBeVisible();
  await expect(selector).toBeVisible();
  await expect(page.getByRole('button', { name: /Review and confirm/ })).toBeDisabled();
  await selector.locator('mat-button-toggle', { hasText: 'MXN' }).click();
  await expect(page.locator('input[formcontrolname="quantity"]')).toHaveValue('0');
  expect(posts).toEqual([]);
});

test('can explicitly discard a restored previous-day request after a rejected retry', async ({ page }) => {
  catalog = [unit];
  failCreate = true;
  await page.goto('/#/organization/base-teller/cash-allocations');
  await page.locator('input[formcontrolname="quantity"]').fill('1');
  await page.getByRole('button', { name: /Review and confirm/ }).click();
  await page.getByRole('button', { name: 'Confirm and Post', exact: true }).click();
  await expect(page.getByTestId('cash-allocation-discard-recovery')).toBeVisible();
  businessDate = '2026-11-21';
  failCreate = false;
  createErrorCode = 'business.date.invalid';
  await page.reload();
  await expect(page.getByTestId('cash-allocation-recovery-warning')).toContainText('different business date');
  await page.getByRole('button', { name: 'Retry Same Transaction' }).click();
  await expect.poll(() => requestKeys.length).toBe(2);
  expect(requestKeys[0]).toBe(requestKeys[1]);
  await page.getByTestId('cash-allocation-discard-recovery').click();
  await expect(page.getByRole('dialog')).toContainText('earlier request may already have posted');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('input[formcontrolname="quantity"]')).toBeDisabled();
  await page.getByTestId('cash-allocation-discard-recovery').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(page.locator('input[formcontrolname="quantity"]')).toBeEnabled();
  await expect(page.locator('input[formcontrolname="quantity"]')).toHaveValue('0');
  await expect(page.getByTestId('cash-allocation-context')).toContainText('21 November 2026');
  await expect(page.getByRole('button', { name: /Review and confirm/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Retry Same Transaction' })).toHaveCount(0);
  expect(requestKeys).toHaveLength(2);
  expect(await page.evaluate(() => Object.keys(sessionStorage).some((key) => key.startsWith('cash-allocation:')))).toBe(
    false
  );
});

test.describe('WEB-1586 vault opening', () => {
  /** The reporter's catalog and breakdown: MXN 31,394.00 in 1,006 pieces over 11 denominations. */
  const reported = [
    { value: '1000', type: 'BANKNOTE', quantity: 10 },
    { value: '500', type: 'BANKNOTE', quantity: 20 },
    { value: '200', type: 'BANKNOTE', quantity: 30 },
    { value: '100', type: 'BANKNOTE', quantity: 4 },
    { value: '50', type: 'BANKNOTE', quantity: 23 },
    { value: '20', type: 'BANKNOTE', quantity: 34 },
    { value: '10', type: 'COIN', quantity: 76 },
    { value: '5', type: 'BANKNOTE', quantity: 400 },
    { value: '2', type: 'BANKNOTE', quantity: 20 },
    { value: '1', type: 'BANKNOTE', quantity: 339 },
    { value: '0.50', type: 'BANKNOTE', quantity: 50 }
  ];

  test('shows a missing opening contra mapping beside Preview and posts nothing', async ({ page }, testInfo) => {
    catalog = reported.map(({ value, type }) => ({
      identifier: `synthetic-mxn-${value}`,
      type,
      value,
      quantity: 0,
      subtotal: '0'
    }));
    // The rejection captured in the WEB-1586 recording.
    previewRejection = {
      developerMessage: 'The requested resource is not available.',
      httpStatusCode: '404',
      defaultUserMessage: 'The requested resource is not available.',
      userMessageGlobalisationCode: 'error.msg.resource.not.found',
      errors: [
        {
          developerMessage: 'Financial Activity account with for the financial Activity with Id 300 does not exist',
          defaultUserMessage: 'Financial Activity account with for the financial Activity with Id 300 does not exist',
          userMessageGlobalisationCode: 'error.msg.financialActivityAccount.not.found',
          parameterName: 'id',
          args: [{ value: 300 }]
        }
      ]
    };
    await page.goto('/#/organization/base-teller/cash-allocations');
    const quantities = page.locator('input[formcontrolname="quantity"]');
    await expect(quantities).toHaveCount(reported.length);
    for (const [
      index,
      line
    ] of reported.entries()) await quantities.nth(index).fill(String(line.quantity));
    const preview = page.getByRole('button', { name: /Review and confirm/ });
    await preview.click();

    const alert = page.getByTestId('cash-allocation-action-error').getByRole('alert');
    await expect(alert).toHaveText(
      'No GL account is mapped to the Opening Balances Transfer Contra financial activity, so this transaction ' +
        'cannot be posted. Nothing was posted.'
    );
    await expect(alert).toBeInViewport();
    await expect(preview).toBeInViewport();
    await expect(page.getByRole('link', { name: 'Financial Activity Mappings' })).toHaveAttribute(
      'href',
      /accounting\/financial-activity-mappings$/
    );
    await expect(page.locator('mifosx-cash-allocation [role="alert"]')).toHaveCount(1);
    await expect(page.getByText('Financial Activity account with', { exact: false })).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(posts).toEqual([expect.stringMatching(/\/cash-allocations\/preview$/)]);
    const sent = requested.filter((path) => path.endsWith('/preview'));
    expect(sent).toHaveLength(1);
    await expect(quantities.nth(7)).toHaveValue('400');
    await page.screenshot({ path: testInfo.outputPath('missing-accounting-mapping.png') });
  });

  test('refreshes only the selected currency after posting, without a page reload or customer data', async ({
    page
  }) => {
    catalog = [unit];
    createSucceeds = true;
    await page.goto('/#/organization/base-teller/cash-allocations');
    await page.locator('input[formcontrolname="quantity"]').fill('5');
    await page.getByRole('button', { name: /Review and confirm/ }).click();
    await page.getByRole('button', { name: 'Confirm and Post', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Cash Allocation Receipt' })).toBeVisible();
    await page.evaluate(() => ((window as unknown as { web1586: boolean }).web1586 = true));
    const contextBefore = requested.filter((path) => path.includes('/cash-allocations/context'));

    await page.getByRole('button', { name: 'New Operation' }).click();

    await expect(page.locator('input[formcontrolname="quantity"]')).toHaveValue('0');
    await expect(page.getByTestId('cash-allocation-vault-balance')).toHaveText('5.00 MXN');
    const contextAfter = requested.filter((path) => path.includes('/cash-allocations/context'));
    expect(contextAfter.slice(contextBefore.length)).toEqual([
      expect.stringMatching(/\/cash-allocations\/context\?officeId=1&currencyCode=MXN$/)
    ]);
    expect(await page.evaluate(() => (window as unknown as { web1586?: boolean }).web1586)).toBe(true);
    expect(requested.filter((path) => /\/(clients|loans)(\/|\?|$)/.test(path))).toEqual([]);
    expect(requestKeys).toHaveLength(1);
  });
});
