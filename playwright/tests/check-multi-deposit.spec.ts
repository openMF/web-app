/**
 * Copyright since 2025 Mifos Initiative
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
import type {
  BaseTellerDepositReceipt,
  SessionReceipt
} from '../../src/app/organization/base-teller/savings-account-deposit/deposit-checks.models';

/*
 * WEB-1566 FE-02 check deposits, final review and receipts. Every request is answered by the Playwright route
 * handler below: these tests verify the browser workflow and the requests it sends, not real Savings Plugin
 * posting, collection or accounting.
 */

const sessionApi = '/base-teller/multi-deposit-sessions';
const depositsApi = '/base-teller/deposits';
const customer = {
  clientId: 10,
  accountNo: '00010',
  displayName: 'Acme Test',
  officeId: 1,
  officeName: 'Test branch',
  legalForm: 'ENTITY',
  status: '300'
};
const account = {
  accountId: 77,
  accountNo: 'TEST-0077',
  productName: 'Everyday Savings',
  productId: 11,
  balance: 120,
  currencyCode: 'MXN',
  status: '300',
  depositEligible: true,
  depositRestrictions: [] as string[],
  accountType: 'SAVINGS'
};
const banks = [
  { id: 1, code: 'BBVA', name: 'BBVA México' },
  { id: 2, code: 'BANORTE', name: 'Banorte' }
];
const catalog = [
  { id: 1, identifier: 'N1000', value: 1000, denominationType: 'BANKNOTE' },
  { id: 2, identifier: 'N500', value: 500, denominationType: 'BANKNOTE' }
].map((value) => ({ ...value, active: true, currencyCode: 'MXN' }));

/** Every permission the workflow checks, except clearing authorization. */
const tellerWithoutClearing = [
  'READ_BASE_TELLER_DEPOSIT_SESSION',
  'CREATE_BASE_TELLER_DEPOSIT_SESSION',
  'ADDCASH_BASE_TELLER_DEPOSIT_SESSION',
  'READ_CLIENT',
  'READ_SAVINGSACCOUNT',
  'CREATE_SAVINGSACCOUNT',
  'DEPOSIT_SAVINGSACCOUNT',
  'CREATE_BASE_TELLER_DEPOSIT',
  'READ_BASE_TELLER_DEPOSIT',
  'READ_BASE_TELLER_CREDIT_PAYMENT',
  'READ_BASE_TELLER_DENOMINATION_CATALOG'
];

/** How the mocked server answers each standalone `POST /v2/base-teller/deposits`, in order. */
type Reply = 'ok' | 'dropped' | 'lost' | 'aml' | 'notAuthorized';
type Json = Record<string, unknown>;
type CheckBody = { amount: number; clearingStatus: string; checkNumber: string; bank: string; checkType: string };

const fineractError = (code: string, message: string) => ({
  developerMessage: message,
  httpStatusCode: '403',
  defaultUserMessage: message,
  userMessageGlobalisationCode: code,
  errors: [{ developerMessage: message, defaultUserMessage: message, userMessageGlobalisationCode: code }]
});

function checkReceipt(receiptNumber: string, amount: number, checks: CheckBody[]): BaseTellerDepositReceipt {
  const cleared = checks.every((check) => check.clearingStatus === 'CLEARED');
  return {
    receiptNumber,
    status: cleared ? 'COMPLETED' : 'PENDING_COLLECTION',
    failureMessage: null,
    clientId: customer.clientId,
    customerName: customer.displayName,
    savingsAccountId: account.accountId,
    savingsAccountNo: account.accountNo,
    savingsProductId: account.productId,
    savingsProductName: account.productName,
    savingsTransactionId: cleared ? 9001 : null,
    fundingType: 'CHECK',
    amount,
    currencyCode: 'MXN',
    resultingBalance: cleared ? account.balance + amount : null,
    tellerId: 4,
    cashierId: 2,
    operatorId: 1,
    operatorName: 'cashier',
    officeId: 1,
    officeName: 'Test branch',
    createdOnUtc: '2026-12-14T16:00:00Z',
    completedOnUtc: cleared ? '2026-12-14T16:00:01Z' : null,
    denominations: [],
    checks: checks.map((check) => ({
      ...check,
      clearingStatus: check.clearingStatus as 'CLEARED' | 'SUBJECT_TO_COLLECTION',
      accountNumber: null,
      routingCode: null,
      clearingAuthorizedBy: cleared ? 1 : null,
      clearingAuthorizedByUsername: cleared ? 'cashier' : null,
      clearingAuthorizedOnUtc: cleared ? '2026-12-14T16:00:00Z' : null
    }))
  };
}

/** Deterministic browser fixture. No request leaves the page. */
async function mockTeller(page: Page, options: { permissions?: string[]; replies?: Reply[] } = {}) {
  const replies = [...(options.replies ?? [])];
  let session: MultiDepositSession | undefined;
  const writes: Array<{ path: string; body: Json }> = [];
  const receiptReads: string[] = [];
  const receipts = new Map<string, BaseTellerDepositReceipt>();
  await page.addInitScript(
    (permissions) => {
      const credentials = JSON.stringify({
        authenticated: true,
        userId: 1,
        username: 'cashier',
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
      localStorage.setItem('mifosXServerDate', '2026-12-14');
      localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
      // Count browser print requests instead of opening the system dialog.
      const counter = window as unknown as { printCalls: number };
      counter.printCalls = 0;
      window.print = () => {
        counter.printCalls++;
      };
    },
    options.permissions ?? ['ALL_FUNCTIONS']
  );

  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*\/api\/v\d+/, '');
    let payload: unknown = [];
    let status = 200;
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as Json;
      writes.push({ path, body });
      if (path === depositsApi) {
        const reply = replies.shift() ?? 'ok';
        const funding = body['funding'] as { amount: number; checks: CheckBody[] };
        const receiptNumber = 'BTD-' + String(body['idempotencyKey']);
        if (reply === 'dropped') return route.abort('connectionreset');
        if (reply === 'aml') {
          return route.fulfill({
            status: 403,
            json: fineractError('error.msg.base.teller.aml.blocked', 'Deposit held for AML review')
          });
        }
        if (reply === 'notAuthorized') {
          return route.fulfill({
            status: 403,
            json: fineractError('error.msg.not.authorized', 'User has no authority to clear checks')
          });
        }
        // An idempotent replay returns the stored receipt; it never records a second deposit.
        const receipt = receipts.get(receiptNumber) ?? checkReceipt(receiptNumber, funding.amount, funding.checks);
        receipts.set(receiptNumber, receipt);
        if (reply === 'lost') return route.abort('connectionreset');
        payload = receipt;
      } else if (path === sessionApi) {
        session = openSession(Number(body['amount']));
        payload = session;
      } else if (session && body['expectedVersion'] === session.version) {
        session.version++;
        const amount = Number(body['amount']);
        if (path === sessionApi + '/6/deposits' && body['fundingType'] === 'CHECK') {
          const checks = body['checks'] as CheckBody[];
          const id = session.deposits.length + 1;
          const receipt = checkReceipt('BTD-MDS-6-' + id, amount, checks);
          receipts.set(receipt.receiptNumber, receipt);
          const deposit: Allocation = {
            id,
            sequence: id,
            operationId: 'MDS-6-' + id,
            fundingType: 'CHECK',
            savingsAccountId: account.accountId,
            savingsAccountNo: account.accountNo,
            productName: account.productName,
            amount,
            status: receipt.status === 'PENDING_COLLECTION' ? 'PENDING_COLLECTION' : 'POSTED',
            receiptNumber: receipt.receiptNumber,
            failureMessage: null
          };
          // Checks never touch the session's cash.
          session.deposits.push(deposit);
          payload = {
            outcome: deposit.status === 'POSTED' ? 'POSTED' : 'PENDING_COLLECTION',
            deposit,
            receipt,
            session,
            failureMessage: null,
            shortfall: null
          };
        } else if (path === sessionApi + '/6/deposits' && amount <= Number(session.balance.available)) {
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
        } else {
          status = 422;
        }
      } else {
        status = 409;
      }
    } else if (path === sessionApi + '/active') {
      payload = session
        ? [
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
          ]
        : [];
    } else if (path === sessionApi + '/6') {
      payload = session;
    } else if (path === sessionApi + '/6/receipt' && session) {
      payload = sessionReceipt(session, receipts);
    } else if (path.startsWith(depositsApi + '/BTD-')) {
      const receiptNumber = decodeURIComponent(path.slice(depositsApi.length + 1));
      receiptReads.push(receiptNumber);
      const receipt = receipts.get(receiptNumber);
      if (receipt) payload = receipt;
      else {
        status = 403;
        payload = fineractError('error.msg.base.teller.deposit.receipt.not.found', 'Deposit receipt not found');
      }
    } else if (path === depositsApi + '/customers') {
      payload = url.searchParams.get('q') === '* Acme' ? [customer] : [];
    } else if (path === depositsApi + '/customers/10/position') {
      payload = { customer, savingsAccounts: [account], loanAccounts: [] };
    } else if (path === '/base-teller/denominations') {
      payload = catalog;
    } else if (path === '/base-teller/credit-payments/context') {
      payload = { businessDate: '2026-12-14', officeId: 1, banks };
    } else if (path === '/savingsaccounts/77') {
      payload = {
        id: 77,
        clientId: 10,
        accountNo: account.accountNo,
        productName: account.productName,
        status: { id: 300, active: true },
        currency: { code: 'MXN', decimalPlaces: 2 },
        summary: { availableBalance: account.balance, accountBalance: account.balance }
      };
    } else if (path.endsWith('/transactions/template')) {
      payload = {
        paymentTypeOptions: [
          { id: 1, name: 'Cash', isCashPayment: true },
          { id: 4, name: 'Bank Check', isCashPayment: false }
        ]
      };
    } else if (path === '/notifications') {
      payload = { pageItems: [] };
    }
    await route.fulfill({ status, json: payload });
  });
  await page.goto('/#/organization/base-teller/deposits');
  return { writes, receiptReads, receipts };
}

function openSession(cash: number): MultiDepositSession {
  return {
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
    balance: { cashReceived: cash, available: cash, remaining: cash, allocated: 0, reserved: 0, changeDelivered: 0 },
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
}

/** The server's consolidated receipt: pending checks are reported apart from posted funds. */
function sessionReceipt(session: MultiDepositSession, receipts: Map<string, BaseTellerDepositReceipt>): SessionReceipt {
  const total = (filter: (deposit: Allocation) => boolean) =>
    session.deposits.filter(filter).reduce((sum, deposit) => sum + Number(deposit.amount), 0);
  const cashDeposits = total((deposit) => deposit.fundingType === 'CASH');
  return {
    receiptNumber: 'MDS-6',
    receiptStatus: 'PENDING_COLLECTION',
    partial: true,
    businessDate: session.businessDate,
    customer: session.customer,
    cashier: session.cashier,
    operatorId: 1,
    operatorUsername: 'cashier',
    currencyCode: 'MXN',
    summary: {
      currencyCode: 'MXN',
      totalCashReceived: session.balance.cashReceived,
      initialTender: session.balance.cashReceived,
      additionalTender: 0,
      cashDeposits,
      reservedCash: 0,
      changeReturned: 0,
      remainingCash: session.balance.remaining,
      heldCustomerCash: session.balance.remaining,
      postedCheckDeposits: total((deposit) => deposit.fundingType === 'CHECK' && deposit.status === 'POSTED'),
      pendingCheckDeposits: total((deposit) => deposit.status === 'PENDING_COLLECTION'),
      physicalInflows: session.balance.cashReceived,
      physicalOutflows: 0,
      netPhysicalCash: session.balance.cashReceived,
      bankCashPosition: cashDeposits,
      nativeCashierInflows: cashDeposits,
      nativeDifference: 0,
      nativeTransactionIds: []
    },
    tenders: [],
    change: null,
    deposits: session.deposits.map((deposit) => ({
      operationId: deposit.operationId,
      lineStatus: deposit.status,
      deposit: (deposit.receiptNumber && receipts.get(deposit.receiptNumber)) || null
    })),
    reconciliationStatus: 'RECONCILIATION_REQUIRED',
    blockers: [],
    createdOnUtc: '2026-12-14T15:00:00Z',
    completedOnUtc: null
  };
}

const remaining = (page: Page) => page.getByTestId('session-remaining');
const declaredAmount = (page: Page) => page.locator('input[formcontrolname="transactionAmount"]:visible');
const checkCapture = (page: Page) => page.getByTestId('check-capture');
const addCheckButton = (page: Page) => checkCapture(page).getByRole('button', { name: 'Add check' });

/** Waits for finite animations, such as the stepper slide, so screenshots show the settled layout. */
async function settled(page: Page) {
  await expect(page.getByRole('listbox')).toHaveCount(0);
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
      .every((animation) => animation.playState !== 'running')
  );
}

async function selectAccount(page: Page) {
  await page.locator('input[formcontrolname=search]').fill('* Acme');
  await page.getByRole('option', { name: /Acme Test/ }).click();
  await page.getByRole('radio', { name: /Everyday Savings/ }).check();
  await page.locator('.selection-next').click();
  await expect(page.locator('.deposit-sidebar')).toBeVisible();
}

/** Switches the draft to checks and picks the check payment type the backend template offers. */
async function chooseChecks(page: Page, amount: string) {
  await page.getByTestId('funding-toggle').getByRole('radio', { name: /Check/ }).click();
  await page.getByRole('combobox', { name: 'Payment Type' }).click();
  await page.getByRole('option', { name: 'Bank Check' }).click();
  await declaredAmount(page).fill(amount);
  await expect(checkCapture(page)).toBeVisible();
}

async function enterCheck(page: Page, check: { number: string; amount: string; bank?: string; cleared?: boolean }) {
  const capture = checkCapture(page);
  await capture.getByRole('textbox', { name: 'Check type' }).fill('Personal');
  await capture.getByRole('combobox', { name: 'Issuer bank' }).click();
  await page.getByRole('option', { name: check.bank ?? 'BBVA México · BBVA' }).click();
  await capture.getByRole('textbox', { name: 'Check number' }).fill(check.number);
  await capture.getByRole('textbox', { name: 'Amount' }).fill(check.amount);
  if (check.cleared) {
    await capture.getByRole('radio', { name: /^Cleared/ }).check();
    await capture
      .getByRole('checkbox', { name: 'I confirm these funds are collected and I am authorized to clear them.' })
      .check();
  }
}

async function addCheck(page: Page, check: Parameters<typeof enterCheck>[1]) {
  await enterCheck(page, check);
  await addCheckButton(page).click();
}

async function openReview(page: Page) {
  await page.getByTestId('review-deposit').click();
  await expect(page.getByRole('heading', { name: 'Review and confirm' })).toBeFocused();
}

async function confirmAndPost(page: Page) {
  const post = page.getByTestId('confirm-deposit');
  await expect(post).toBeDisabled();
  await page
    .getByRole('checkbox', { name: 'I reviewed these details with the customer and confirm this deposit.' })
    .check();
  await post.click();
}

test.describe('WEB-1566 check deposits (mocked API)', () => {
  test('one check subject to collection is reviewed, posted once and stays unavailable (scenarios 6, 11)', async ({
    page
  }, info) => {
    const { writes } = await mockTeller(page);
    await selectAccount(page);
    await chooseChecks(page, '1500.50');
    const capture = checkCapture(page);
    await expect(capture.getByRole('radio', { name: /Subject to collection/ })).toBeChecked();
    await expect(capture.getByTestId('collection-notice')).toHaveText(
      /Funds are subject to collection and are not immediately available\./
    );
    await expect(page.locator('.cash-count')).toHaveCount(0);
    await expect(page.getByTestId('check-balance-note')).toBeVisible();
    await addCheck(page, { number: '0001', amount: '1500.50' });
    await expect(capture.getByRole('table')).toContainText('BBVA México · BBVA');
    expect(writes).toEqual([]);

    await openReview(page);
    const review = page.getByTestId('deposit-review');
    await expect(review.getByTestId('review-impact')).toContainText(
      'is held pending collection. The available balance does not change until the checks clear.'
    );
    await expect(review.getByTestId('review-cashier')).toContainText('Checks are not cash.');
    await expect(review.getByTestId('review-remaining')).toHaveCount(0);
    await settled(page);
    await page.screenshot({ path: info.outputPath('check-review.png'), fullPage: true });
    await confirmAndPost(page);

    const receipts = page.getByTestId('deposit-receipts');
    await expect(receipts.getByTestId('receipt-outcome')).toHaveText(/Held until collection, not available/);
    await expect(receipts.getByTestId('receipt-pending')).toBeVisible();
    await expect(receipts).toContainText('Not credited to the available balance');
    await expect(receipts.getByTestId('receipt-checks')).toContainText('0001');
    await settled(page);
    await page.screenshot({ path: info.outputPath('check-pending-receipt.png'), fullPage: true });

    expect(writes).toHaveLength(1);
    expect(writes[0].path).toBe(depositsApi);
    expect(writes[0].body).toMatchObject({
      clientId: 10,
      savingsAccountId: 77,
      funding: {
        type: 'CHECK',
        amount: 1500.5,
        currencyCode: 'MXN',
        paymentTypeId: 4,
        denominations: [],
        checks: [
          {
            checkType: 'Personal',
            bank: 'BBVA',
            checkNumber: '0001',
            amount: 1500.5,
            clearingStatus: 'SUBJECT_TO_COLLECTION'
          }
        ]
      }
    });
    expect(String(writes[0].body['idempotencyKey'])).toMatch(/^[0-9a-f]{32}$/);
  });

  test('multiple checks must match the declared amount and stay unique (scenario 7)', async ({ page }, info) => {
    const { writes } = await mockTeller(page);
    await selectAccount(page);
    await chooseChecks(page, '2000.00');
    const capture = checkCapture(page);
    await addCheck(page, { number: '0001', amount: '1200.00' });
    await enterCheck(page, { number: '0001', amount: '300.00' });
    await expect(capture.getByText('This check is already in the list.')).toBeVisible();
    await expect(addCheckButton(page)).toBeDisabled();
    await capture.getByRole('textbox', { name: 'Check number' }).fill('0002');
    await capture.getByRole('textbox', { name: 'Amount' }).fill('300.001');
    await expect(addCheckButton(page)).toBeDisabled();
    await capture.getByRole('textbox', { name: 'Amount' }).fill('300.00');
    await addCheckButton(page).click();

    const totals = capture.getByTestId('check-totals');
    await expect(totals).toContainText('1,500.00');
    await expect(totals).toContainText('500.00');
    await expect(capture.getByTestId('check-issue')).toHaveText(
      'The total of the checks must equal the declared deposit amount.'
    );
    await expect(page.getByTestId('review-deposit')).toBeDisabled();

    await capture.getByRole('button', { name: 'Edit check 0002' }).click();
    await capture.getByRole('textbox', { name: 'Amount' }).fill('800.00');
    await capture.getByRole('button', { name: 'Save check' }).click();
    await addCheck(page, { number: '0003', amount: '10.00', bank: 'Banorte · BANORTE' });
    await capture.getByRole('button', { name: 'Remove check 0003' }).click();
    await expect(capture.getByRole('table')).toHaveAccessibleName('Checks in this deposit: 2');
    await expect(capture.getByTestId('check-issue')).toHaveCount(0);
    await settled(page);
    await capture.screenshot({ path: info.outputPath('check-list.png') });

    await openReview(page);
    await expect(page.getByTestId('review-checks').getByRole('row')).toHaveCount(3);
    await confirmAndPost(page);
    await expect(page.getByTestId('receipt-pending')).toBeVisible();
    expect(writes).toHaveLength(1);
    const funding = writes[0].body['funding'] as { amount: number; checks: CheckBody[] };
    expect(funding.amount).toBe(2000);
    expect(
      funding.checks.map(({ checkNumber, amount }) => [
        checkNumber,
        amount
      ])
    ).toEqual([
      [
        '0001',
        1200
      ],
      [
        '0002',
        800
      ]
    ]);
  });

  test('a teller without clearing authorization cannot classify checks as cleared (scenario 8)', async ({ page }) => {
    const { writes } = await mockTeller(page, { permissions: tellerWithoutClearing });
    await selectAccount(page);
    await chooseChecks(page, '100.00');
    const cleared = checkCapture(page).getByRole('radio', { name: /^Cleared/ });
    await expect(cleared).toBeDisabled();
    await expect(checkCapture(page)).toContainText('Requires the check clearing authorization permission.');
    await expect(checkCapture(page).getByRole('radio', { name: /Subject to collection/ })).toBeChecked();
    expect(writes).toEqual([]);
  });

  test('the server rejecting a cleared check keeps the unsent checks and never retries (scenario 8)', async ({
    page
  }) => {
    const { writes } = await mockTeller(page, { replies: ['notAuthorized'] });
    await selectAccount(page);
    await chooseChecks(page, '100.00');
    await addCheck(page, { number: '0001', amount: '100.00', cleared: true });
    await openReview(page);
    await page
      .getByRole('checkbox', { name: 'I confirm that I am authorized to post these checks as cleared funds.' })
      .check();
    await confirmAndPost(page);
    await expect(page.getByRole('alert').filter({ hasText: 'User has no authority to clear checks' })).toBeVisible();
    const capture = checkCapture(page);
    await expect(capture).toBeVisible();
    await expect(capture.getByRole('table')).toContainText('Cleared');
    await expect(declaredAmount(page)).toHaveValue('100.00');
    expect(writes).toHaveLength(1);
  });

  test('an authorized teller posts a cleared check after a second confirmation (scenario 9)', async ({ page }) => {
    const { writes } = await mockTeller(page);
    await selectAccount(page);
    await chooseChecks(page, '250.00');
    await addCheck(page, { number: '0001', amount: '250.00', cleared: true });
    await openReview(page);
    await expect(page.getByTestId('review-cleared-warning')).toBeVisible();
    await expect(page.getByTestId('review-impact')).toContainText('as available funds');
    await page
      .getByRole('checkbox', { name: 'I reviewed these details with the customer and confirm this deposit.' })
      .check();
    await expect(page.getByTestId('confirm-deposit')).toBeDisabled();
    await page
      .getByRole('checkbox', { name: 'I confirm that I am authorized to post these checks as cleared funds.' })
      .check();
    await page.getByTestId('confirm-deposit').click();
    const receipt = page.getByTestId('deposit-receipts');
    await expect(receipt.getByTestId('receipt-outcome')).toHaveText(/Posted to the account/);
    await expect(receipt.getByTestId('receipt-checks')).toContainText('Cleared by cashier');
    await expect(receipt.getByTestId('receipt-pending')).toHaveCount(0);
    expect(writes).toHaveLength(1);
    expect((writes[0].body['funding'] as { checks: CheckBody[] }).checks[0].clearingStatus).toBe('CLEARED');
  });

  test('cleared and subject-to-collection checks cannot share one deposit (scenario 10)', async ({ page }) => {
    const { writes } = await mockTeller(page);
    await selectAccount(page);
    await chooseChecks(page, '300.00');
    await addCheck(page, { number: '0001', amount: '100.00' });
    await enterCheck(page, { number: '0002', amount: '200.00', cleared: true });
    await expect(
      checkCapture(page).getByText(
        'All checks in one deposit must have the same clearing status. Post cleared and subject-to-collection checks as separate deposits.'
      )
    ).toBeVisible();
    await expect(addCheckButton(page)).toBeDisabled();
    await expect(page.getByTestId('review-deposit')).toBeDisabled();
    expect(writes).toEqual([]);
  });

  test('checks inside a cash session never change its cash; the session receipt separates them (scenarios 1, 11)', async ({
    page
  }, info) => {
    const { writes } = await mockTeller(page);
    await selectAccount(page);
    await declaredAmount(page).fill('1000');
    await page.getByRole('textbox', { name: 'Cash received' }).fill('1000');
    await page.getByRole('spinbutton', { name: 'Quantity of $1,000.00', exact: true }).fill('1');
    await page.getByRole('button', { name: 'Record cash received' }).click();
    await expect(remaining(page)).toContainText('1,000.00');

    await chooseChecks(page, '1500.50');
    await addCheck(page, { number: '0001', amount: '1500.50' });
    await openReview(page);
    await expect(page.getByTestId('review-checks')).toContainText('0001');
    await confirmAndPost(page);
    await expect(page.getByTestId('receipt-pending')).toBeVisible();
    await expect(remaining(page)).toContainText('1,000.00');
    await expect(page.locator('.pending-collection')).toContainText('Pending collection');

    // Scenario 1: the counted cash exactly covers the next deposit.
    await page.getByTestId('funding-toggle').getByRole('radio', { name: /Cash/ }).click();
    await expect(checkCapture(page)).toBeHidden();
    await declaredAmount(page).fill('1000');
    await openReview(page);
    await expect(page.getByTestId('review-remaining')).toContainText('0.00');
    await confirmAndPost(page);
    await expect(remaining(page)).toContainText('$0.00');

    await page.getByTestId('session-receipt').click();
    const summary = page.locator('mifosx-deposit-receipt-panel').last();
    await expect(summary.getByTestId('receipt-cash')).toContainText('1,000.00');
    await expect(summary.getByTestId('receipt-check-totals')).toContainText('1,500.50');
    await expect(summary.getByTestId('receipt-posted-total')).toContainText('1,000.00');
    await expect(summary.getByTestId('receipt-pending-lines')).toContainText('1,500.50');
    await settled(page);
    await page.screenshot({ path: info.outputPath('session-receipt.png'), fullPage: true });

    expect(
      writes.map(({ path, body }) => [
        path,
        body['fundingType'] ?? null,
        body['amount']
      ])
    ).toEqual([
      [
        sessionApi,
        null,
        1000
      ],
      [
        sessionApi + '/6/deposits',
        'CHECK',
        1500.5
      ],
      [
        sessionApi + '/6/deposits',
        'CASH',
        1000
      ]
    ]);
    expect(writes[1].body).toMatchObject({ transactionDate: '2026-12-14', paymentTypeId: 4, expectedVersion: 1 });
    expect(writes[1].body).not.toHaveProperty('denominations');
  });

  test('receipts download as PDF and reprint from the stored record without posting (scenario 12)', async ({
    page
  }) => {
    // The PDF export waits for every web font, so a stalled Google Fonts request would block the download.
    await page.route(/^https:\/\/fonts\.(gstatic|googleapis)\.com\//, (route) => route.abort());
    const { writes, receiptReads } = await mockTeller(page);
    await selectAccount(page);
    await chooseChecks(page, '75.00');
    await addCheck(page, { number: '0001', amount: '75.00' });
    await openReview(page);
    await confirmAndPost(page);
    const panel = page.locator('mifosx-deposit-receipt-panel');
    await expect(panel.getByTestId('receipt-number')).toBeVisible();

    const download = page.waitForEvent('download');
    await panel.getByRole('button', { name: 'Download PDF' }).click();
    expect((await download).suggestedFilename()).toMatch(/\.pdf$/);

    await panel.getByRole('button', { name: 'Print Receipt' }).click();
    await panel.getByTestId('reprint').click();
    await expect(panel.getByTestId('receipt-reprint')).toHaveText(
      /Reprinted from the stored receipt\. No transaction was posted\./
    );
    await expect.poll(() => page.evaluate(() => (window as unknown as { printCalls: number }).printCalls)).toBe(2);
    expect(receiptReads).toHaveLength(1);
    expect(writes).toHaveLength(1);
  });

  test('a dropped request is never retried automatically; the teller resumes it with the same key (scenario 13)', async ({
    page
  }) => {
    const { writes, receiptReads } = await mockTeller(page, { replies: ['dropped'] });
    await selectAccount(page);
    await chooseChecks(page, '500.00');
    await addCheck(page, { number: '0001', amount: '500.00' });
    await openReview(page);
    await confirmAndPost(page);

    await expect(page.getByText('Outcome uncertain')).toBeVisible();
    await expect.poll(() => receiptReads.length).toBe(1);
    const resume = page.getByRole('button', { name: 'Resume original request' });
    await expect(resume).toBeVisible();
    // The reviewed checks stay on screen, locked, while the outcome is unknown.
    await expect(page.getByTestId('deposit-review')).toBeVisible();
    await expect(page.getByTestId('confirm-deposit')).toBeDisabled();
    expect(writes).toHaveLength(1);

    await resume.click();
    await expect(page.getByTestId('receipt-pending')).toBeVisible();
    expect(writes).toHaveLength(2);
    expect(writes[1].body).toEqual(writes[0].body);
    await expect(checkCapture(page).getByRole('table')).toHaveAccessibleName('Checks in this deposit: 0');
  });

  test('a lost response is reconciled from the stored receipt without a second posting (scenario 13)', async ({
    page
  }) => {
    const { writes, receiptReads } = await mockTeller(page, { replies: ['lost'] });
    await selectAccount(page);
    await chooseChecks(page, '500.00');
    await addCheck(page, { number: '0001', amount: '500.00' });
    await openReview(page);
    await confirmAndPost(page);
    await expect(page.getByTestId('receipt-pending')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Resume original request' })).toHaveCount(0);
    expect(receiptReads).toEqual(['BTD-' + String(writes[0].body['idempotencyKey'])]);
    expect(writes).toHaveLength(1);
  });

  test('an AML hold blocks posting and keeps the checks (scenario 14)', async ({ page }) => {
    const { writes } = await mockTeller(page, { replies: ['aml'] });
    await selectAccount(page);
    await chooseChecks(page, '9000.00');
    await addCheck(page, { number: '0001', amount: '9000.00' });
    await openReview(page);
    await confirmAndPost(page);
    await expect(page.getByText('Financial posting is on hold pending native AML enforcement.')).toBeVisible();
    await expect(page.getByText('Deposit held for AML review')).toBeVisible();
    await expect(checkCapture(page).getByRole('table')).toContainText('0001');
    await expect(page.getByTestId('review-deposit')).toBeDisabled();
    expect(writes).toHaveLength(1);
  });

  test('checks can be captured with the keyboard on a narrow dark screen (scenario 16)', async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 900 });
    const { writes } = await mockTeller(page);
    await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    await selectAccount(page);
    await chooseChecks(page, '40.00');
    const capture = checkCapture(page);
    await capture.getByRole('textbox', { name: 'Check type' }).focus();
    await page.keyboard.type('Cashier');
    await page.keyboard.press('Tab');
    await expect(capture.getByRole('combobox', { name: 'Issuer bank' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.type('77');
    await page.keyboard.press('Tab');
    await page.keyboard.type('40.00');
    await page.keyboard.press('Enter');
    await expect(capture.getByRole('table')).toHaveAccessibleName('Checks in this deposit: 1');
    await expect(capture.getByRole('button', { name: 'Remove check 77' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await settled(page);
    await page.screenshot({ path: info.outputPath('check-capture-mobile-dark.png'), fullPage: true });

    await openReview(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await confirmAndPost(page);
    await expect(page.getByTestId('receipt-pending')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await settled(page);
    await page.screenshot({ path: info.outputPath('check-receipt-mobile-dark.png'), fullPage: true });
    expect(writes).toHaveLength(1);
  });
});
