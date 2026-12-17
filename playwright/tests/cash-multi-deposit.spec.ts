/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { expect, Page, test } from '@playwright/test';
import type {
  Allocation,
  MultiDepositSession
} from '../../src/app/organization/base-teller/savings-account-deposit/multi-deposit.models';

const api = '/base-teller/multi-deposit-sessions';
const customer = {
  clientId: 10,
  accountNo: '00010',
  displayName: 'Acme Test',
  officeId: 1,
  officeName: 'Test branch',
  legalForm: 'ENTITY',
  status: '300'
};
const first = {
  accountId: 77,
  accountNo: 'TEST-0077',
  productName: 'Everyday Savings',
  productId: 11,
  balance: 120,
  currencyCode: 'MXN',
  status: '300',
  depositEligible: true,
  depositRestrictions: [],
  accountType: 'SAVINGS'
};
const second = { ...first, accountId: 78, accountNo: 'TEST-0078', productName: 'Goal Savings' };
const fixed = {
  ...first,
  accountId: 79,
  accountNo: 'TEST-0079',
  productName: 'Fixed Investment',
  accountType: 'FIXED_DEPOSIT',
  depositEligible: false,
  depositRestrictions: ['TELLER_DEPOSIT_UNSUPPORTED_FOR_FIXED_DEPOSIT']
};
const loan = {
  ...first,
  accountId: 80,
  accountNo: 'TEST-0080',
  productName: 'Customer Loan',
  balance: 125,
  accountType: 'LOAN',
  depositEligible: false
};

const catalog = [
  { id: 1, identifier: 'N1000', value: 1000, denominationType: 'BANKNOTE' },
  { id: 2, identifier: 'N500', value: 500, denominationType: 'BANKNOTE' },
  { id: 3, identifier: 'N200', value: 200, denominationType: 'BANKNOTE' },
  { id: 4, identifier: 'N50', value: 50, denominationType: 'BANKNOTE' },
  { id: 5, identifier: 'C50', value: 0.5, denominationType: 'COIN' }
].map((value) => ({ ...value, active: true, currencyCode: 'MXN' }));

/** Deterministic browser fixture. Every financial request stays inside the Playwright route handler. */
async function mockSession(page: Page, unavailable = false) {
  let session: MultiDepositSession | undefined;
  const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
  const queries: URLSearchParams[] = [];
  await page.addInitScript(() => {
    const credentials = JSON.stringify({
      authenticated: true,
      userId: 1,
      username: 'cashier',
      officeId: 1,
      officeName: 'Test branch',
      permissions: ['ALL_FUNCTIONS'],
      roles: [],
      base64EncodedAuthenticationKey: 'fixture',
      rememberMe: true,
      shouldRenewPassword: false
    });
    localStorage.setItem('mifosXCredentials', credentials);
    sessionStorage.setItem('mifosXCredentials', credentials);
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXTenantIdentifier', 'default');
    localStorage.setItem('mifosXServerDate', '2026-12-14');
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
  });
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*\/api\/v\d+/, '');
    let payload: unknown = [];
    let status = 200;
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as Record<string, unknown>;
      writes.push({ path, body });
      if (path === api) {
        session = {
          id: 6,
          reference: 'MDS-6',
          status: 'OPEN',
          version: 1,
          businessDate: '2026-12-14',
          customer,
          cashier: {
            cashierId: 2,
            staffId: 3,
            cashierName: 'Test cashier',
            tellerId: 4,
            tellerName: 'Desk',
            officeId: 1,
            officeName: 'Test branch'
          },
          operatorId: 1,
          operatorUsername: 'cashier',
          currencyCode: 'MXN',
          decimalPlaces: 2,
          paymentTypeId: 1,
          balance: {
            cashReceived: Number(body['amount']),
            available: Number(body['amount']),
            remaining: Number(body['amount']),
            allocated: 0,
            reserved: 0,
            changeDelivered: 0
          },
          pendingShortfall: null,
          tenders: [],
          deposits: [],
          change: null,
          availableActions: [
            'MAKE_ANOTHER_DEPOSIT',
            'ADD_CASH',
            'FINISH_AND_DELIVER_CHANGE'
          ],
          blockers: []
        };
        payload = session;
      } else if (session && body['expectedVersion'] === session.version) {
        session.version++;
        const amount = Number(body['amount']);
        if (path === api + '/6/cash-tenders') {
          session.balance.cashReceived = Number(session.balance.cashReceived) + amount;
          session.balance.remaining = Number(session.balance.remaining) + amount;
          session.balance.available = session.balance.remaining;
          payload = session;
        } else if (path === api + '/6/deposits' && amount <= Number(session.balance.available)) {
          const account = body['savingsAccountId'] === 77 ? first : second;
          const id = session.deposits.length + 1;
          const deposit: Allocation = {
            id,
            sequence: id,
            operationId: 'MDS-6-' + id,
            fundingType: 'CASH',
            savingsAccountId: account.accountId,
            savingsAccountNo: account.accountNo,
            productName: account.productName,
            amount,
            status: 'POSTED',
            receiptNumber: 'DEP-' + id,
            failureMessage: null
          };
          session.deposits.push(deposit);
          session.balance.allocated = Number(session.balance.allocated) + amount;
          session.balance.remaining = Number(session.balance.remaining) - amount;
          session.balance.available = session.balance.remaining;
          payload = { outcome: 'POSTED', deposit, session, failureMessage: null, shortfall: null };
        } else if (
          path === api + '/6/change-delivery' &&
          body['confirmed'] === true &&
          amount === session.balance.remaining
        ) {
          session.change = {
            amount,
            confirmedByUsername: 'cashier',
            denominations: [
              { denominationId: 'N200', denominationType: 'BANKNOTE', quantity: 1, value: 200, lineTotal: 200 },
              { denominationId: 'N50', denominationType: 'BANKNOTE', quantity: 1, value: 50, lineTotal: 50 }
            ]
          };
          session.balance.changeDelivered = amount;
          session.balance.available = 0;
          session.balance.remaining = 0;
          session.status = 'COMPLETED';
          session.availableActions = [];
          payload = session;
        } else {
          status = 422;
        }
      } else {
        status = 409;
      }
    } else if (path === api + '/active') {
      status = unavailable ? 404 : 200;
      if (session && session.status !== 'COMPLETED')
        payload = [
          {
            id: session.id,
            reference: session.reference,
            status: session.status,
            version: session.version,
            businessDate: session.businessDate,
            clientId: customer.clientId,
            customerName: customer.displayName,
            currencyCode: 'MXN',
            remaining: session.balance.remaining
          }
        ];
    } else if (path === api + '/6') {
      payload = session;
    } else if (path === api + '/6/reconciliation') {
      payload = {
        sessionId: 6,
        status: 'COMPLETED',
        reconciliationStatus: 'RECONCILED',
        summary: { physicalInflows: 5500, physicalOutflows: 250, nativeCashierInflows: 5250, nativeDifference: 0 },
        blockers: []
      };
    } else if (path === '/base-teller/deposits/customers') {
      queries.push(url.searchParams);
      payload =
        url.searchParams.get('q') === '* Acme' || url.searchParams.get('accountNo') === '00010' ? [customer] : [];
    } else if (path === '/base-teller/deposits/customers/10/position') {
      payload = { customer, savingsAccounts: [
          first,
          second,
          fixed
        ], loanAccounts: [loan] };
    } else if (path === '/base-teller/denominations') {
      payload = catalog;
    } else if (/^\/savingsaccounts\/\d+$/.test(path)) {
      const account = path.endsWith('77') ? first : second;
      payload = {
        id: account.accountId,
        clientId: 10,
        accountNo: account.accountNo,
        productName: account.productName,
        status: { id: 300, active: true },
        currency: { code: 'MXN', decimalPlaces: 2 },
        summary: { availableBalance: account.balance }
      };
    } else if (path.endsWith('/transactions/template')) {
      payload = { paymentTypeOptions: [{ id: 1, name: 'Cash', isCashPayment: true }] };
    } else if (path === '/notifications') {
      payload = { pageItems: [] };
    }
    await route.fulfill({ status, json: payload });
  });
  await page.goto('/#/organization/base-teller/deposits');
  return { writes, queries };
}

const depositAmount = (page: Page) => page.locator('input[formcontrolname="transactionAmount"]:visible');
const remaining = (page: Page) => page.getByTestId('session-remaining');
const quantity = (page: Page, denomination: string) =>
  page.getByRole('spinbutton', { name: 'Quantity of ' + denomination, exact: true });

/** WEB-1566: every deposit goes through the final review; posting needs the teller's explicit confirmation. */
async function reviewAndPost(page: Page) {
  await page.getByTestId('review-deposit').click();
  await expect(page.getByRole('heading', { name: 'Review and confirm' })).toBeFocused();
  const post = page.getByTestId('confirm-deposit');
  await expect(post).toBeDisabled();
  await page
    .getByRole('checkbox', { name: 'I reviewed these details with the customer and confirm this deposit.' })
    .check();
  await post.click();
}

test('cash tender, linked deposits, additional cash, change and refresh recovery (mocked)', async ({ page }, info) => {
  const { writes, queries } = await mockSession(page);
  const search = page.locator('input[formcontrolname=search]');
  await search.fill('00010');
  await expect(page.getByRole('option', { name: /Acme Test/ })).toBeVisible();
  await search.fill('* Acme');
  await page.getByRole('option', { name: /Acme Test/ }).click();
  expect(queries.map((query) => Object.fromEntries(query))).toEqual([
    { accountNo: '00010' },
    { q: '* Acme' }
  ]);
  await expect(page.getByRole('radio', { name: /Fixed Investment/ })).toBeDisabled();
  await expect(page.getByText('Customer Loan')).toBeVisible();
  await page.getByRole('radio', { name: /Everyday Savings/ }).check();
  await page.locator('.selection-next').click();
  await expect(page.locator('.deposit-sidebar')).toBeVisible();
  await expect(page.locator('.deposit-sidebar').getByText('Receipt Number', { exact: true })).toHaveCount(0);
  await depositAmount(page).fill('3250');
  await page.getByRole('textbox', { name: 'Cash received' }).fill('5000');
  await quantity(page, '$1,000.00').fill('4');
  await expect(page.getByRole('button', { name: 'Record cash received' })).toBeDisabled();
  await quantity(page, '$1,000.00').fill('5');
  await page.getByRole('button', { name: 'Record cash received' }).click();
  await expect(remaining(page)).toContainText('5,000.00');
  await reviewAndPost(page);
  await expect(remaining(page)).toContainText('1,750.00');
  await expect(page.getByTestId('review-deposit')).toBeDisabled();
  await expect(page.getByText(/DEP-1/)).toBeVisible();
  await page.screenshot({ path: info.outputPath('cash-session-surplus.png'), fullPage: true });

  await page.reload();
  await expect(remaining(page)).toContainText('1,750.00');
  await page.getByRole('button', { name: 'Make another deposit' }).click();
  await page.getByRole('radio', { name: /Goal Savings/ }).check();
  await page.locator('.selection-next').click();
  await depositAmount(page).fill('2000');
  await expect(page.getByText('Additional cash required', { exact: true })).toBeVisible();
  await expect(page.locator('.session-shortfall')).toContainText('250.00');
  await expect(page.getByTestId('review-deposit')).toBeDisabled();
  await page.getByRole('textbox', { name: 'Additional cash received' }).fill('500');
  await quantity(page, '$500.00').fill('1');
  await page.getByRole('button', { name: 'Record additional cash' }).click();
  await expect(remaining(page)).toContainText('2,250.00');
  await reviewAndPost(page);
  await expect(remaining(page)).toContainText('250.00');

  await page.getByRole('button', { name: 'Finish and deliver change' }).click();
  await expect(page.getByRole('heading', { name: 'Finish and deliver change' })).toBeFocused();
  await quantity(page, '$200.00').fill('1');
  await quantity(page, '$50.00').fill('1');
  const confirm = page.getByRole('button', { name: 'Confirm change and close' });
  await expect(confirm).toBeDisabled();
  await page.screenshot({ path: info.outputPath('cash-session-change.png'), fullPage: true });
  await page.getByRole('checkbox', { name: 'I handed the counted change to the customer.' }).check();
  await confirm.click();
  await expect(page.getByText('Session complete and reconciled')).toBeVisible();
  await expect(remaining(page)).toContainText('$0.00');
  await page.reload();
  await expect(page.getByText('Session complete and reconciled')).toBeVisible();
  await expect(page.getByText(/DEP-2/)).toBeVisible();

  await page.setViewportSize({ width: 390, height: 900 });
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await expect(page.getByRole('button', { name: 'Switch to light theme' })).toBeVisible();
  await expect(remaining(page)).toContainText('$0.00');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('cash-session-complete-mobile-dark.png'), fullPage: true });

  expect(writes.map(({ path }) => path)).toEqual([
    api,
    api + '/6/deposits',
    api + '/6/cash-tenders',
    api + '/6/deposits',
    api + '/6/change-delivery'
  ]);
  expect(writes.map(({ body }) => body['amount'])).toEqual([
    5000,
    3250,
    500,
    2000,
    250
  ]);
  expect(writes.slice(1).map(({ body }) => body['expectedVersion'])).toEqual([
    1,
    2,
    3,
    4
  ]);
  expect(new Set(writes.map(({ body }) => body['idempotencyKey'])).size).toBe(5);
});

test('older deployments cannot fall back to independent posting (mocked)', async ({ page }) => {
  const { writes } = await mockSession(page, true);
  await expect(page.getByText('The cash deposit session service is unavailable.')).toBeVisible();
  await expect(page.locator('input[formcontrolname=search]')).toHaveCount(0);
  expect(writes).toEqual([]);
});
