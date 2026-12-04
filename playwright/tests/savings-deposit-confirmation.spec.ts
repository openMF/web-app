/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { expect, Page, Route, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { jsPDF } from 'jspdf';

const reference = 'af9346c5-066d-41c7-a219-eb09dde82167';
const formId = '23a2ade3-0d91-4796-88f9-dc8afd53cac0';
const path = '/base-teller/aml/screenings';
const url = '/#/organization/base-teller/savings-account-deposits';
const customer = { id: 10, accountNo: 'TEST-0010', displayName: 'Alex Synthetic', active: true };
const account = {
  id: 77,
  clientId: 10,
  accountNo: 'TEST-0077',
  productName: 'Everyday Savings',
  currency: { code: 'MXN', decimalPlaces: 2 },
  status: { active: true, value: 'Active' },
  summary: { accountBalance: 500210, availableBalance: 500000 }
};

function screening(decision: string, reason: string, escalationRequired = false) {
  return {
    correlationId: reference,
    decision,
    reason,
    screenedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 300_000).toISOString(),
    policyVersion: 'synthetic-v1',
    escalationRequired
  };
}

async function setup(
  page: Page,
  options: {
    screen?: (route: Route) => Promise<void>;
    form?: (route: Route) => Promise<void>;
    permissions?: string[];
    recovery?: boolean;
    operatorId?: number;
  } = {}
) {
  const screens: Record<string, unknown>[] = [];
  const unexpectedWrites: string[] = [];
  const ledgerReads: string[] = [];
  await page.addInitScript(
    ({ permissions, recovery, operatorId }) => {
      if (window.top !== window) return;
      const credentials = JSON.stringify({
        authenticated: true,
        userId: operatorId,
        username: 'fixture',
        officeId: 1,
        officeName: 'Test branch',
        permissions,
        roles: [],
        base64EncodedAuthenticationKey: 'fixture',
        rememberMe: true,
        shouldRenewPassword: false
      });
      localStorage.setItem('mifosXCredentials', credentials);
      sessionStorage.setItem('mifosXCredentials', credentials);
      localStorage.setItem('mifosXServerURL', location.origin);
      localStorage.setItem('mifosXTenantIdentifier', 'default');
      localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
      if (recovery && !sessionStorage.getItem('fixtureRecoverySeeded')) {
        sessionStorage.setItem('fixtureRecoverySeeded', 'true');
        sessionStorage.setItem(
          'mifosSavingsDeposit:' +
            JSON.stringify([
              location.origin + '/fineract-provider/api',
              'default',
              1
            ]),
          JSON.stringify({
            version: 1,
            context: {
              accountId: 77,
              account: {
                id: 77,
                accountNo: 'TEST-0077',
                productName: 'Everyday Savings',
                currency: { code: 'MXN', decimalPlaces: 2 }
              },
              customer: { id: 10, displayName: 'Alex Synthetic' },
              amount: 1000,
              depositType: 'CASH',
              paymentMethod: 'Cash Drawer',
              receiptReference: 'TEST-original-intent',
              date: [
                2026,
                11,
                10
              ],
              note: 'Synthetic pending deposit'
            }
          })
        );
      }
    },
    {
      permissions: options.permissions ?? ['ALL_FUNCTIONS'],
      recovery: !!options.recovery,
      operatorId: options.operatorId ?? 1
    }
  );

  await page.route('**/fineract-provider/**', async (route) => {
    const actual = new URL(route.request().url());
    const endpoint = actual.pathname.replace(/^.*\/api\/v\d+/, '');
    if (endpoint === path) {
      screens.push(route.request().postDataJSON());
      return options.screen ? options.screen(route) : route.fulfill({ json: screening('ALLOW', 'SCREENED_CLEAR') });
    }
    if (endpoint.startsWith(path + '/') && options.form) return options.form(route);
    if (route.request().method() !== 'GET') {
      unexpectedWrites.push(endpoint);
      return route.fulfill({ status: 409, json: {} });
    }
    let json: unknown = [];
    if (endpoint === '/search') json = [{ entityId: 10, entityType: 'CLIENT', entityName: customer.displayName }];
    if (endpoint === '/clients/10') json = customer;
    if (endpoint === '/clients/10/accounts') json = { savingsAccounts: [account] };
    if (endpoint === '/savingsaccounts/77') json = account;
    if (endpoint.endsWith('/transactions/template')) {
      json = {
        paymentTypeOptions: [
          { id: 1, name: 'Cash Drawer', isCashPayment: true },
          { id: 2, name: 'Bank Check', isCashPayment: false }
        ]
      };
    }
    if (endpoint === '/savingsaccounts/77/transactions/24963') {
      ledgerReads.push(endpoint);
      json = {
        id: 24963,
        accountId: 77,
        accountNo: 'TEST-0077',
        amount: 1000,
        runningBalance: 501210,
        currency: account.currency,
        date: [
          2026,
          11,
          10
        ],
        reversed: false,
        isReversal: false,
        entryType: 'CREDIT',
        transactionType: { value: 'Deposit', deposit: true },
        paymentDetailData: { receiptNumber: 'TEST-original-intent', paymentType: { name: 'Cash Drawer' } }
      };
    }
    if (endpoint === '/notifications') json = { pageItems: [] };
    await route.fulfill({ json });
  });
  await page.goto(url);
  return { screens, unexpectedWrites, ledgerReads };
}

async function fillDeposit(page: Page, method: 'CASH' | 'CHECK' = 'CASH', amount = 1000) {
  await page.locator('input[formcontrolname="search"]').fill('Alex');
  await page.getByRole('option', { name: /Alex Synthetic/ }).click();
  await page.getByRole('radio', { name: /Everyday Savings/ }).check();
  await page.locator('.selection-next').click();
  await page.locator('input[formcontrolname="transactionAmount"]').fill(String(amount));
  if (method === 'CASH') {
    await page.getByRole('spinbutton', { name: 'Quantity of $500.00', exact: true }).fill(String(amount / 500));
  } else {
    await page.getByRole('radio', { name: 'Check', exact: true }).check();
    await page.locator('mat-select[formcontrolname="paymentTypeId"]').click();
    await page.getByRole('option', { name: 'Bank Check' }).click();
    for (const name of [
      'accountNumber',
      'checkNumber',
      'routingCode',
      'bankNumber'
    ]) {
      await page.locator(`input[formcontrolname="${name}"]`).fill(`TEST-${name}`);
    }
  }
  await page.locator('.details-next').click();
  await expect(page.locator('mat-step-header[aria-selected="true"]')).toContainText('Preview');
}

const cases = [
  {
    decision: 'ALLOW',
    reason: 'SCREENED_CLEAR',
    text: 'Screening clear',
    method: 'CASH',
    screenshot: 'screening-clear'
  },
  {
    decision: 'BLOCK',
    reason: 'CONFIRMED_MATCH',
    text: 'Operation blocked',
    method: 'CHECK',
    screenshot: 'blocked-check'
  },
  {
    decision: 'ALERT',
    reason: 'POSSIBLE_MATCH',
    text: 'Watchlist alert',
    method: 'CASH',
    screenshot: 'watchlist-mobile',
    mobile: true
  },
  {
    decision: 'REVIEW_REQUIRED',
    reason: 'PARTY_EVIDENCE_INCOMPLETE',
    text: 'Compliance review required',
    method: 'CASH'
  }
] as const;

for (const example of cases) {
  test(`${example.decision} holds the ${example.method} deposit in the synthetic AML contract`, async ({
    page
  }, testInfo) => {
    if ('mobile' in example) await page.setViewportSize({ width: 390, height: 900 });
    const { screens, unexpectedWrites } = await setup(page, {
      screen: (route) => route.fulfill({ json: screening(example.decision, example.reason) })
    });
    await fillDeposit(page, example.method);
    const aml = page.getByTestId('teller-aml');
    await expect(aml.getByRole('heading', { name: example.text })).toBeVisible();
    await expect(aml).toContainText('Alex Synthetic');
    await expect(aml).toContainText('TEST-0077');
    await expect(page.getByRole('button', { name: 'Confirm deposit', exact: true })).toBeDisabled();
    await expect(page.getByTestId('deposit-success')).toHaveCount(0);
    expect(screens).toHaveLength(1);
    expect(screens[0].transaction).toMatchObject({
      operation: 'DEPOSIT',
      clientId: 10,
      accountId: 77,
      method: example.method,
      amount: 1000,
      currency: 'MXN',
      paymentTypeId: example.method === 'CASH' ? 1 : 2
    });
    expect(screens[0].transaction).not.toHaveProperty('checkNumber');
    expect(unexpectedWrites).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if ('screenshot' in example) {
      await aml.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(example.screenshot + '.png') });
    }
    if (example.decision === 'BLOCK') {
      await expect(aml).toContainText('confirmed match');
      await aml.getByRole('button', { name: 'Close' }).click();
      await expect(aml).toHaveCount(0);
    }
  });
}

test('a delayed screening cannot replace a newer amount', async ({ page }) => {
  let attempts = 0;
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  let handled!: () => void;
  const delayedResponseHandled = new Promise<void>((resolve) => {
    handled = resolve;
  });
  const { unexpectedWrites } = await setup(page, {
    screen: async (route) => {
      if (++attempts === 1) {
        await delayed;
        try {
          await route.fulfill({ json: screening('ALLOW', 'SCREENED_CLEAR') });
        } catch {
          // The browser may cancel the intercepted request before fulfillment.
        } finally {
          handled();
        }
        return;
      }
      await route.fulfill({ json: screening('BLOCK', 'CONFIRMED_MATCH') });
    }
  });
  const cancelled = page.waitForEvent('requestfailed', {
    predicate: (request) =>
      request.method() === 'POST' &&
      new URL(request.url()).pathname.endsWith(path) &&
      request.postDataJSON().transaction.amount === 1000
  });
  await fillDeposit(page);
  const aml = page.getByTestId('teller-aml');
  await expect(aml).toContainText('Screening transaction');
  await page.locator('.confirmation-footer').getByRole('button', { name: 'Previous' }).click();
  await page.locator('input[formcontrolname="transactionAmount"]').fill('1500');
  await page.getByRole('spinbutton', { name: 'Quantity of $500.00', exact: true }).fill('3');
  await page.locator('.details-next').click();
  await expect(aml).toContainText('Operation blocked');
  release();
  await Promise.all([
    delayedResponseHandled,
    cancelled
  ]);
  await expect(aml.getByRole('heading', { name: 'Operation blocked' })).toBeVisible();
  await expect(aml.getByText('MXN 1500', { exact: true })).toBeVisible();
  expect(unexpectedWrites).toEqual([]);
});

test('an absent API leaves the financial action disabled', async ({ page }) => {
  const { unexpectedWrites } = await setup(page, { screen: (route) => route.fulfill({ status: 404, json: {} }) });
  await fillDeposit(page);
  await expect(page.getByTestId('teller-aml')).toContainText('AML screening is unavailable');
  await expect(page.getByRole('button', { name: 'Confirm deposit', exact: true })).toBeDisabled();
  expect(unexpectedWrites).toEqual([]);
});

test('a teller without screening permission cannot send screening or financial requests', async ({ page }) => {
  const { screens, unexpectedWrites } = await setup(page, {
    permissions: [
      'DEPOSIT_SAVINGSACCOUNT',
      'READ_CLIENT',
      'READ_SAVINGSACCOUNT'
    ]
  });
  await fillDeposit(page);
  await expect(page.getByTestId('teller-aml')).toContainText('You do not have permission');
  await expect(page.getByRole('button', { name: 'Confirm deposit', exact: true })).toBeDisabled();
  expect(screens).toEqual([]);
  expect(unexpectedWrites).toEqual([]);
});

test('the authorized reviewer generates the backend form and the teller previews, downloads and prints it', async ({
  page,
  browser
}, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 960 });
  const doc = new jsPDF();
  doc.setFontSize(19);
  doc.text('Teller AML Escalation Form', 20, 26);
  doc.setFontSize(11);
  doc.text(
    [
      'Synthetic institution',
      'Customer Alex Synthetic / Account TEST-0077',
      'MXN 300,000.00 / Cash deposit',
      'Escalation reason: cash deposit threshold',
      'Teller signature __________________',
      'Authorized signature __________________',
      'Form reference ' + formId
    ],
    20,
    42
  );
  const body = Buffer.from(doc.output('arraybuffer'));
  const hash = createHash('sha256').update(body).digest('hex');
  let issued = false;
  let verified = false;
  const form = (reviewer: boolean) => (route: Route) => {
    if (route.request().method() === 'POST') {
      if (!reviewer) return route.fulfill({ status: 403, json: {} });
      if (route.request().url().endsWith('/verify-signature')) {
        verified = route.request().postDataJSON().evidenceReference === 'SYN-signature-evidence';
      } else {
        issued = true;
      }
    }
    if (route.request().url().endsWith('/form')) return route.fulfill({ body, contentType: 'application/pdf' });
    return route.fulfill({
      json: {
        id: formId,
        formVersion: 'v1',
        documentSha256: issued ? hash : null,
        authorizedSignerId: issued ? 19 : null,
        verified
      }
    });
  };
  const { unexpectedWrites } = await setup(page, {
    permissions: [
      'DEPOSIT_SAVINGSACCOUNT',
      'READ_CLIENT',
      'READ_SAVINGSACCOUNT',
      'CREATE_BASE_TELLER_AML',
      'READ_BASE_TELLER_AML'
    ],
    screen: (route) => route.fulfill({ json: screening('ALLOW', 'SCREENED_CLEAR', true) }),
    form: form(false)
  });
  await fillDeposit(page, 'CASH', 300000);
  await page.getByRole('button', { name: 'View escalation form', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Deposit escalation form' });
  await expect(dialog.getByText('An independent reviewer must issue this form.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  const reviewerContext = await browser.newContext({ baseURL: new URL(page.url()).origin });
  const reviewer = await reviewerContext.newPage();
  await setup(reviewer, { operatorId: 19, form: form(true) });
  await reviewer.getByRole('button', { name: 'Review escalation forms' }).click();
  const reviewerDialog = reviewer.getByRole('dialog', { name: 'Deposit escalation form' });
  await reviewerDialog.getByRole('textbox', { name: 'Screening reference' }).fill(reference);
  await reviewerDialog.getByRole('button', { name: 'Generate escalation form' }).click();
  await expect(reviewerDialog.locator('canvas')).toBeVisible();
  await page.getByRole('button', { name: 'View escalation form', exact: true }).click();
  await expect(dialog.locator('canvas')).toBeVisible();
  await expect(dialog.getByText('Signature verification pending')).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Deposit escalation form' })).toHaveCSS(
    'color',
    'rgb(255, 255, 255)'
  );
  await page.screenshot({ path: testInfo.outputPath('escalation-form.png') });
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download PDF' }).click();
  expect((await download).suggestedFilename()).toBe('teller-aml-escalation.pdf');
  const printed = page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const observer = new MutationObserver((records) => {
          for (const record of records) {
            for (const element of Array.from(record.addedNodes)) {
              if (!(element instanceof HTMLIFrameElement) || !element.contentWindow) continue;
              observer.disconnect();
              element.contentWindow.print = () => {
                resolve(element.contentDocument?.querySelectorAll('canvas').length ?? 0);
                element.contentWindow?.dispatchEvent(new Event('afterprint'));
              };
            }
          }
        });
        observer.observe(document.body, { childList: true });
      })
  );
  await dialog.getByRole('button', { name: 'Print PDF', exact: true }).click();
  expect(await printed).toBe(1);
  await reviewerDialog.getByRole('textbox', { name: 'Signature evidence reference' }).fill('SYN-signature-evidence');
  await reviewerDialog.getByRole('button', { name: 'Verify signature' }).click();
  await expect(reviewerDialog.getByText('Verified by the backend')).toBeVisible();
  await reviewerContext.close();
  await dialog.getByRole('button', { name: 'Refresh form status' }).click();
  await expect(dialog.getByText('Verified by the backend')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Confirm deposit', exact: true })).toBeDisabled();
  expect(unexpectedWrites).toEqual([]);
});

test('a historical uncertain deposit verifies the retained reference using the native ledger without replaying a write', async ({
  page
}) => {
  const { unexpectedWrites, ledgerReads, screens } = await setup(page, { recovery: true });
  await expect(page.locator('.uncertain')).toContainText('TEST-original-intent');
  await page.reload();
  await expect(page.getByTestId('deposit-success')).toHaveCount(0);
  await page.getByRole('textbox', { name: 'Transaction Id', exact: true }).fill('24963');
  await page.getByRole('button', { name: 'Verify existing transaction', exact: true }).click();
  await expect(page.getByTestId('deposit-success')).toBeVisible();
  expect(ledgerReads).toHaveLength(1);
  expect(unexpectedWrites).toEqual([]);
  expect(screens).toEqual([]);
});
