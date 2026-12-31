/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { test, expect, Page } from '@playwright/test';

// Mocked browser contracts only: every fineract-provider call is answered by page.route, so no transfer reaches a
// backend. Real custody transfers are covered by the opt-in real-backend acceptance script next to the component.
test.use({ storageState: { cookies: [], origins: [] }, launchOptions: { slowMo: 0 } });

const source = {
  cashierId: 31,
  staffId: 41,
  cashierName: 'Synthetic Source',
  tellerId: 51,
  tellerName: 'Window 1',
  officeId: 1,
  officeName: 'Synthetic office',
  closed: false
};
const destination = {
  ...source,
  cashierId: 32,
  staffId: 42,
  cashierName: 'Synthetic Destination',
  tellerId: 52,
  tellerName: 'Window 2'
};
const context = {
  businessDate: '2026-12-06',
  source,
  destinations: [destination],
  currencies: [
    {
      currencyCode: 'MXN',
      decimalPlaces: 2,
      denominations: [
        {
          denominationId: 'mxn-500',
          currencyCode: 'MXN',
          denominationValue: '500.000000',
          denominationType: 'BANKNOTE',
          availableQuantity: 4
        },
        {
          denominationId: 'mxn-10',
          currencyCode: 'MXN',
          denominationValue: '10.000000',
          denominationType: 'COIN',
          availableQuantity: 20
        }
      ]
    }
  ],
  permissions: [
    'READ_BASE_TELLER_CASH_TRANSFER',
    'CREATE_BASE_TELLER_CASH_TRANSFER',
    'REPRINT_BASE_TELLER_CASH_TRANSFER'
  ]
};
const preview = {
  operation: 'CASH_TRANSFER_BETWEEN_TELLERS',
  status: 'PREVIEW',
  businessDate: context.businessDate,
  source,
  destination,
  createdBy: 1508,
  createdByUsername: 'synthetic-teller',
  balanced: true,
  inflowsByCurrency: [{ currencyCode: 'MXN', amount: '1000.00' }],
  outflowsByCurrency: [{ currencyCode: 'MXN', amount: '1000.00' }],
  currencies: [
    {
      currencyCode: 'MXN',
      decimalPlaces: 2,
      total: '1000.00',
      denominations: [
        {
          denominationId: 'mxn-500',
          denominationType: 'BANKNOTE',
          denominationValue: '500.00',
          quantity: 2,
          amount: '1000.00'
        }
      ]
    }
  ]
};
const completed = {
  ...preview,
  id: 9,
  reference: 'CT-2026-12-06-SYNTHETIC',
  status: 'COMPLETED',
  createdAt: '2026-12-06T10:00:00Z',
  completedAt: '2026-12-06T10:00:01Z'
};
/** The plugin reports both setup failures as a domain rule violation whose detail carries the namespaced code. */
const sourceFailure = (code: 'source.forbidden' | 'source.assignment') => ({
  status: 403,
  json: {
    httpStatusCode: '403',
    userMessageGlobalisationCode: 'validation.msg.domain.rule.violation',
    errors: [{ userMessageGlobalisationCode: 'error.msg.base.teller.cash.transfer.' + code }]
  }
});
/** Fineract answers a broken business rule with 403 as well; the reason is only in the entry. */
const refusal = (code: string) => ({
  status: 403,
  json: {
    httpStatusCode: '403',
    userMessageGlobalisationCode: 'validation.msg.domain.rule.violation',
    errors: [{ userMessageGlobalisationCode: code }]
  }
});
const admin = ['ALL_FUNCTIONS'];
const teller = [
  'READ_BASE_TELLER_CASH_TRANSFER',
  'CREATE_BASE_TELLER_CASH_TRANSFER',
  'REPRINT_BASE_TELLER_CASH_TRANSFER',
  'READ_BASE_TELLER_CASH_ALLOCATION',
  'CREATE_BASE_TELLER_CASH_ALLOCATION'
];

let contexts: object[];
let posts: { path: string; body: Record<string, unknown> }[];
/** Answers for the transfer request itself, in order; `lost` drops the connection. Completes once they run out. */
let answers: ('lost' | ReturnType<typeof refusal>)[];

/** Opens the screen; each context request consumes the next synthetic response and the last one is repeated. */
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
        userId: 1508,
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
  await page.goto('/#/organization/base-teller/cash-transfers-between-tellers');
}

test.beforeEach(async ({ page }) => {
  posts = [];
  answers = [];
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path.endsWith('/cash-transfers/context')) {
      const next = contexts.length > 1 ? contexts.shift() : contexts[0];
      await route.fulfill('status' in next ? (next as ReturnType<typeof sourceFailure>) : { json: next });
    } else if (request.method() === 'POST' && path.includes('/cash-transfers')) {
      posts.push({ path, body: request.postDataJSON() });
      const answer = path.endsWith('/preview') ? undefined : answers.shift();
      if (answer === 'lost') return route.abort('connectionreset');
      if (answer) return route.fulfill(answer);
      await route.fulfill({ json: path.endsWith('/preview') ? preview : completed });
    } else if (path.endsWith('/cash-transfers/9/receipt')) {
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

test('A: a login without a staff link gets staff guidance instead of a drawer opening', async ({ page }, testInfo) => {
  await open(page, admin, sourceFailure('source.forbidden'));
  const panel = page.getByTestId('transfer-setup-staff');
  await expect(panel.getByRole('heading', { name: 'Staff association required' })).toBeVisible();
  await expect(panel).toContainText('Your user account is not linked to a staff member');
  await expect(panel).toContainText('A cash drawer can be opened for you only after that.');
  await expect(panel.getByRole('link', { name: 'Users' })).toHaveAttribute('href', /\/appusers$/);
  await expect(panel.getByRole('link', { name: 'Teller / Cashier Management' })).toHaveAttribute(
    'href',
    /\/organization\/tellers$/
  );
  await expect(page.getByRole('link', { name: /Open Cash Drawer/ })).toHaveCount(0);
  await expect(page.getByText('Open your cash drawer to get started')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Refresh Inventory' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('a-staff-association.png'), fullPage: true });
  expect(posts).toEqual([]);
});

test('A: tellers without administration permissions are only told to ask an administrator', async ({ page }) => {
  await open(page, teller, sourceFailure('source.forbidden'));
  const panel = page.getByTestId('transfer-setup-staff');
  await expect(panel).toContainText('Ask an authorized administrator to link your user account');
  await expect(panel.getByRole('link')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Refresh Inventory' })).toBeEnabled();
});

test('B: a staff member without a funded drawer can open one through the existing module', async ({
  page
}, testInfo) => {
  await open(page, admin, sourceFailure('source.assignment'));
  const panel = page.getByTestId('transfer-setup-drawer');
  await expect(panel.getByRole('heading', { name: 'Open your cash drawer to get started' })).toBeVisible();
  await expect(panel).toContainText('open, funded drawer for the current business date');
  await expect(panel.getByRole('link', { name: 'Teller / Cashier Management' })).toBeVisible();
  const openDrawer = panel.getByRole('link', { name: 'Open Cash Drawer' });
  await expect(openDrawer).toHaveAttribute('href', /\/organization\/base-teller\/cash-allocations$/);
  await page.screenshot({ path: testInfo.outputPath('b-drawer-setup.png'), fullPage: true });
  await openDrawer.click();
  await expect(page).toHaveURL(/#\/organization\/base-teller\/cash-allocations$/);
  await expect(page.getByRole('heading', { name: 'Cash Drawer Opening and Provisioning' }).first()).toBeVisible();
  expect(posts).toEqual([]);
});

test('B: read-only users may review the drawer opening but are not offered to open one', async ({ page }) => {
  // The context endpoint checks READ_BASE_TELLER_CASH_TRANSFER exactly, so read-only roles reach setup with it.
  await open(
    page,
    [
      'ALL_FUNCTIONS_READ',
      'READ_BASE_TELLER_CASH_TRANSFER'
    ],
    sourceFailure('source.assignment')
  );
  const panel = page.getByTestId('transfer-setup-drawer');
  await expect(panel.getByRole('link', { name: 'View Cash Drawer Opening' })).toHaveAttribute(
    'href',
    /\/organization\/base-teller\/cash-allocations$/
  );
  await expect(page.getByRole('link', { name: /Open Cash Drawer/ })).toHaveCount(0);
  await expect(panel.getByRole('link')).toHaveCount(1);
});

test('C: Refresh recovers after configuration and the normal transfer completes', async ({ page }, testInfo) => {
  await open(page, admin, sourceFailure('source.forbidden'), sourceFailure('source.assignment'), context);
  await expect(page.getByTestId('transfer-setup-staff')).toBeVisible();
  await page.getByRole('button', { name: 'Refresh Inventory' }).click();
  await expect(page.getByTestId('transfer-setup-drawer')).toBeVisible();
  await expect(page.getByTestId('transfer-setup-staff')).toHaveCount(0);
  await page.getByRole('button', { name: 'Refresh Inventory' }).click();
  await expect(page.locator('.setup-panel')).toHaveCount(0);
  await expect(page.getByText('Synthetic Source · Window 1 · #31')).toBeVisible();
  const next = page.getByRole('button', { name: 'Next', exact: true });
  await expect(next).toBeDisabled();
  await page.locator('mat-select[formcontrolname="destinationCashierId"]').click();
  await expect(page.getByRole('option')).toHaveCount(1);
  await page.getByRole('option', { name: /Synthetic Destination · Window 2 · #32/ }).click();
  await page.screenshot({ path: testInfo.outputPath('c-recovered.png'), fullPage: true });
  await next.click();
  await page.locator('[data-denomination="mxn-500"]').fill('2');
  await expect(page.getByRole('cell', { name: '500.00', exact: true })).toBeVisible();
  await expect(page.getByLabel('Quantity to Transfer · MXN 10.00')).toBeVisible();
  await expect(page.getByText('Total Cash: MXN 1,000.00')).toBeVisible();
  await page.getByRole('button', { name: 'Continue to Confirmation' }).click();
  await expect(page.getByRole('heading', { name: 'General Transaction' })).toBeVisible();
  expect(posts.map((post) => post.path.split('/').pop())).toEqual(['preview']);
  expect(posts[0].body).toEqual({
    destinationCashierId: 32,
    currencies: [{ currencyCode: 'MXN', denominations: [{ denominationId: 'mxn-500', quantity: 2 }] }]
  });
  await page.getByRole('button', { name: 'Confirm Transfer' }).click();
  await expect(page.getByRole('heading', { name: 'Transfer Completed Successfully' })).toBeVisible();
  expect(posts).toHaveLength(2);
  expect(posts[1].body).toMatchObject({ ...posts[0].body, idempotencyKey: expect.any(String) });
  await page.getByRole('button', { name: 'Print Receipt' }).click();
  await expect(page.locator('.receipt')).toContainText('CT-2026-12-06-SYNTHETIC');
  await page.screenshot({ path: testInfo.outputPath('c-receipt.png'), fullPage: true });
});

test('D: users without transfer creation cannot start a transfer once the drawer is ready', async ({ page }) => {
  await open(page, ['READ_BASE_TELLER_CASH_TRANSFER'], {
    ...context,
    permissions: ['READ_BASE_TELLER_CASH_TRANSFER']
  });
  await expect(page.getByText('do not have permission to preview or create transfers')).toBeVisible();
  await page.locator('mat-select[formcontrolname="destinationCashierId"]').click();
  await page.getByRole('option', { name: /Synthetic Destination/ }).click();
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  await expect(page.getByText('requires the permission CREATE_BASE_TELLER_CASH_TRANSFER')).toBeVisible();
  expect(posts).toEqual([]);
});

/** Selects the destination and two 500 notes, and stops at the confirmation. */
async function confirmation(page: Page) {
  await page.locator('mat-select[formcontrolname="destinationCashierId"]').click();
  await page.getByRole('option', { name: /Synthetic Destination/ }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.locator('[data-denomination="mxn-500"]').fill('2');
  await page.getByRole('button', { name: 'Continue to Confirmation' }).click();
  await expect(page.getByRole('heading', { name: 'General Transaction' })).toBeVisible();
}
const transfers = () => posts.filter((post) => !post.path.endsWith('/preview')).map((post) => post.body.idempotencyKey);

test('E: a business refusal is explained, moves nothing and keeps the selection', async ({ page }, testInfo) => {
  await open(page, admin, context, {
    ...context,
    currencies: [
      {
        ...context.currencies[0],
        denominations: [
          { ...context.currencies[0].denominations[0], availableQuantity: 1 },
          context.currencies[0].denominations[1]
        ]
      }
    ]
  });
  await confirmation(page);
  answers = [refusal('cashier.insufficient.amount.exception')];
  await page.getByRole('button', { name: 'Confirm Transfer' }).click();
  const alert = page.locator('.error-panel');
  await expect(alert).toContainText('Your cash balance in the system is lower than this amount');
  await expect(alert).toContainText('No cash was moved.');
  await expect(alert).toContainText('MXN 500.00 · Quantity to Transfer: 2 · Available: 1');
  await expect(page.getByText('You do not have permission')).toHaveCount(0);
  await expect(page.locator('[data-denomination="mxn-500"]')).toHaveValue('2');
  await expect(page.locator('mat-select[formcontrolname="destinationCashierId"]')).toContainText(
    'Synthetic Destination'
  );
  await expect(page.getByRole('button', { name: 'Continue to Confirmation' })).toBeDisabled();
  await page.screenshot({ path: testInfo.outputPath('e-refused.png'), fullPage: true });
  await page.locator('[data-denomination="mxn-500"]').fill('1');
  await expect(alert).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Continue to Confirmation' })).toBeEnabled();
  expect(transfers()).toHaveLength(1);
});

test('F: a lost answer is retried with the same request, even after a refusal and a page reload', async ({
  page
}, testInfo) => {
  await open(page, admin, context);
  await confirmation(page);
  answers = [
    'lost',
    refusal('error.msg.not.authorized')
  ];
  await page.getByRole('button', { name: 'Confirm Transfer' }).click();
  await expect(page.getByText('The transfer result could not be confirmed.')).toBeVisible();
  await expect(page.getByText('No cash was moved.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Back', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText('You do not have permission to perform this action.')).toBeVisible();
  await expect(page.getByText('No cash was moved.')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Discard and start over' })).toBeDisabled();
  await page.screenshot({ path: testInfo.outputPath('f-review.png'), fullPage: true });
  await page.reload();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('heading', { name: 'Transfer Completed Successfully' })).toBeVisible();
  expect(transfers()).toHaveLength(3);
  expect(new Set(transfers()).size).toBe(1);
});
