/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { expect, test, Page, Route } from '@playwright/test';

// WEB-1863. Deterministic synthetic HTTP fixtures shaped like the Savings Plugin contract: the browser never reaches
// a live backend, so nothing here proves settlement, inventory or accounting. Those belong to the plugin's tests.
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: 'America/Mexico_City', locale: 'en-US' });

const ROOT = '/v2/base-teller/foreign-currency';
const TELLER = [
  'READ_BASE_TELLER_FX',
  'CREATE_BASE_TELLER_FX_SALE',
  'CREATE_BASE_TELLER_FX_PURCHASE',
  'REPRINT_BASE_TELLER_FX',
  'READ_BASE_TELLER_TRANSACTION_HISTORY',
  'READ_CLIENT',
  'READ_CLIENTIDENTIFIER'
];
type Operation = 'SALE' | 'PURCHASE';
const FIXTURES = {
  SALE: {
    path: 'sales',
    amount: '350.00',
    rate: '18.6000',
    total: '6510.00',
    folio: 'V-000001',
    USD: { '100.00': 3, '20.00': 2, '10.00': 1 },
    MXN: { '500.00': 12, '200.00': 2, '100.00': 1, '10.00': 1 }
  },
  PURCHASE: {
    path: 'purchases',
    amount: '485.00',
    rate: '17.8000',
    total: '8633.00',
    folio: 'C-000001',
    USD: { '100.00': 4, '50.00': 1, '20.00': 1, '10.00': 1, '5.00': 1 },
    MXN: { '500.00': 17, '100.00': 1, '20.00': 1, '10.00': 1, '2.00': 1, '1.00': 1 }
  }
} as const;
const VALUES = {
  USD: [
    '100.00',
    '50.00',
    '20.00',
    '10.00',
    '5.00',
    '1.00'
  ],
  MXN: [
    '500.00',
    '200.00',
    '100.00',
    '50.00',
    '20.00',
    '10.00',
    '5.00',
    '2.00',
    '1.00'
  ]
};
const isCoin = (currency: string, value: string) => currency === 'MXN' && Number(value) <= 10;
const CASHIER = {
  cashierId: 3,
  staffId: 4,
  cashierName: 'SYNTHETIC, CASHIER',
  closed: false,
  tellerId: 2,
  tellerName: 'Window 3',
  officeId: 1,
  officeName: 'Synthetic Matriz'
};
const CUSTOMER = { id: 11, number: '000000011', displayName: 'Synthetic Sofia', officeId: 1, active: true };

interface Trade {
  operation: Operation;
  request: Record<string, any>;
}
let permissions: string[];
let context: Record<string, any>;
let calls: { quotes: string[]; previews: Trade[]; executions: Trade[]; lookups: string[]; receipts: number };
let committed: Trade | null;
let execute: (route: Route, trade: Trade) => Promise<void>;

const operationOf = (path: string): Operation => (path.includes('/sales') ? 'SALE' : 'PURCHASE');
const domainError = (code: string, status = 403) => ({
  status,
  json: {
    httpStatusCode: String(status),
    userMessageGlobalisationCode: 'validation.msg.domain.rule.violation',
    errors: [
      {
        userMessageGlobalisationCode: `error.msg.base.teller.fx.${code}`,
        defaultUserMessage: 'SELECT * FROM m_synthetic'
      }
    ]
  }
});

function terms(operation: Operation) {
  const { amount, rate, total } = FIXTURES[operation];
  return {
    operation,
    businessDate: '2026-12-21',
    cashier: CASHIER,
    rate: {
      rateId: 7,
      activationId: 8,
      version: 4,
      appliedRate: rate,
      publishedAt: '2026-12-21T15:00:00Z',
      activatedAt: '2026-12-21T15:02:00Z'
    },
    baseCurrency: 'USD',
    usdAmount: amount,
    quoteCurrency: 'MXN',
    quoteAmount: total,
    rounding: { exactAmount: total + '000000', decimalPlaces: 2, mode: 'HALF_UP' }
  };
}

/** The persisted trade, or its preview: the amounts come from the fixture and the cash from the request. */
function record({ operation, request }: Trade) {
  const sale = operation === 'SALE';
  const fixture = FIXTURES[operation];
  const leg = (currencyCode: 'USD' | 'MXN', inflow: boolean, total: string, lines: Record<string, any>[]) => ({
    currencyCode,
    direction: inflow ? 'INFLOW' : 'OUTFLOW',
    denominationTotal: total,
    denominations: lines.map(({ denominationId, quantity }) => {
      const value = denominationId.slice(4);
      return {
        id: denominationId,
        currencyCode,
        type: isCoin(currencyCode, value) ? 'COIN' : 'BANKNOTE',
        value,
        quantity,
        amount: (Number(value) * quantity).toFixed(2)
      };
    })
  });
  const movement = (currencyCode: string, inflow: string, outflow: string) => ({
    currencyCode,
    cashInflow: inflow,
    checkInflow: '0.00',
    voucherInflow: '0.00',
    totalInflow: inflow,
    cashOutflow: outflow,
    checkOutflow: '0.00',
    voucherOutflow: '0.00',
    totalOutflow: outflow
  });
  return {
    ...terms(operation),
    customer: CUSTOMER,
    ...(request['identifierId']
      ? { identification: { identifierId: 21, type: 'Voter ID', maskedReference: '********5678' } }
      : {}),
    reference: request['reference'],
    operatorId: 1500,
    usdCash: leg('USD', !sale, fixture.amount, request['usdDenominations']),
    quoteCash: leg('MXN', sale, fixture.total, request['quoteDenominations']),
    generalTransaction: [
      movement('MXN', sale ? fixture.total : '0.00', sale ? '0.00' : fixture.total),
      movement('USD', sale ? '0.00' : fixture.amount, sale ? fixture.amount : '0.00')
    ]
  };
}
const receiptOf = (trade: Trade) => ({
  ...record(trade),
  id: 9,
  folio: FIXTURES[trade.operation].folio,
  status: 'COMPLETED',
  institution: 'Synthetic Institution',
  operatorName: 'synthetic-teller',
  executedAt: '2026-12-21T22:42:00Z',
  postings: [],
  policyVersion: 1
});

function historyRow(trade: Trade) {
  const sale = trade.operation === 'SALE';
  const { amount, rate, total, folio } = FIXTURES[trade.operation];
  return {
    historyId: 'FX_TRANSACTION:9',
    transactionDate: '2026-12-21T22:42:00Z',
    operation: `FOREIGN_CURRENCY_${trade.operation}`,
    concept: 'FOREIGN_CURRENCY',
    inflow: 0,
    outflow: 0,
    status: 'COMPLETED',
    reference: folio,
    tellerId: CASHIER.cashierId,
    clientId: CUSTOMER.id,
    foreignCurrency: {
      operation: trade.operation,
      baseCurrency: 'USD',
      baseAmount: amount,
      baseDirection: sale ? 'OUTFLOW' : 'INFLOW',
      quoteCurrency: 'MXN',
      quoteAmount: total,
      quoteDirection: sale ? 'INFLOW' : 'OUTFLOW',
      appliedRate: rate,
      reference: trade.request['reference']
    }
  };
}

test.beforeEach(async ({ page }) => {
  permissions = TELLER;
  committed = null;
  calls = { quotes: [], previews: [], executions: [], lookups: [], receipts: 0 };
  context = {
    operatorId: 1500,
    businessDate: '2026-12-21',
    cashier: CASHIER,
    currencies: [
      { code: 'USD', name: 'US Dollar', decimalPlaces: 2 },
      { code: 'MXN', name: 'Mexican Peso', decimalPlaces: 2 }
    ],
    nationalCurrency: 'MXN',
    rateDrafts: [],
    permissions: TELLER,
    capabilities: {
      publicationEnabled: true,
      executionEnabled: true,
      checksSupported: false,
      vouchersSupported: false,
      blockers: []
    },
    rateActivation: {
      status: 'CURRENT',
      activatedRevision: 4,
      publishedRevision: 4,
      activePurchaseRate: FIXTURES.PURCHASE.rate,
      activeSaleRate: FIXTURES.SALE.rate,
      restartRequired: false
    }
  };
  execute = async (route, trade) => {
    committed = trade;
    await route.fulfill({ json: receiptOf(trade) });
  };
  const browser = page.context();
  await browser.addInitScript(() => localStorage.setItem('mifosXServerURL', location.origin));
  await browser.route('**/assets/env.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: "window.env = { productionModeEnableRBAC: true, productionMode: true, supportedLanguages: 'en-US,es-MX' };"
    })
  );
  await browser.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const post = request.method() === 'POST';
    if (path.endsWith(`${ROOT}/context`)) {
      await route.fulfill({ json: context });
    } else if (path.endsWith(`${ROOT}/customers`)) {
      const term = url.searchParams.get('name') ?? url.searchParams.get('clientNumber')!;
      const found = [
        CUSTOMER.displayName.toLowerCase(),
        CUSTOMER.number
      ].some((value) => value.includes(term.toLowerCase()));
      await route.fulfill({ json: { pageItems: found ? [CUSTOMER] : [], totalFilteredRecords: found ? 1 : 0 } });
    } else if (path.endsWith(`/clients/${CUSTOMER.id}/identifiers`)) {
      await route.fulfill({
        json: [
          {
            id: 21,
            clientId: CUSTOMER.id,
            documentType: { id: 1, name: 'Voter ID' },
            documentKey: '000012345678',
            status: 'clientIdentifierStatusType.active'
          }
        ]
      });
    } else if (path.endsWith(`${ROOT}/denominations`)) {
      const currency = url.searchParams.get('currencyCode') as 'USD' | 'MXN';
      await route.fulfill({
        json: VALUES[currency].map((value) => ({
          id: `${currency}-${value}`,
          currencyCode: currency,
          type: isCoin(currency, value) ? 'COIN' : 'BANKNOTE',
          value,
          availableQuantity: 40
        }))
      });
    } else if (path.endsWith('/quote') && post) {
      const operation = operationOf(path);
      calls.quotes.push(request.postData()!);
      const sale = operation === 'SALE';
      await route.fulfill({
        json: {
          ...terms(operation),
          usdDirection: sale ? 'OUTFLOW' : 'INFLOW',
          quoteDirection: sale ? 'INFLOW' : 'OUTFLOW',
          maximumUsdAmount: '5000.00'
        }
      });
    } else if (path.includes(ROOT) && path.endsWith('/preview') && post) {
      const trade = { operation: operationOf(path), request: request.postDataJSON() };
      calls.previews.push(trade);
      await route.fulfill({
        json: {
          ...record(trade),
          status: 'READY',
          executable: true,
          previewToken: 'a'.repeat(64),
          expiresAt: '2026-12-21T23:00:00Z'
        }
      });
    } else if (/\/foreign-currency\/(sales|purchases)$/.test(path) && post) {
      const trade = { operation: operationOf(path), request: request.postDataJSON() };
      calls.executions.push(trade);
      await execute(route, trade);
    } else if (path.endsWith(`${ROOT}/transactions`)) {
      const key = url.searchParams.get('idempotencyKey')!;
      calls.lookups.push(key);
      await route.fulfill(
        committed?.request['idempotencyKey'] === key
          ? { json: receiptOf(committed) }
          : domainError('transaction.not.found', 404)
      );
    } else if (path.endsWith(`${ROOT}/transactions/9/receipt`)) {
      calls.receipts++;
      await route.fulfill({ json: receiptOf(committed!) });
    } else if (path.includes('/transaction-history')) {
      await history(route, path);
    } else if (path.endsWith('/notifications')) {
      await route.fulfill({ json: { pageItems: [], totalFilteredRecords: 0 } });
    } else if (path.includes('/configurations')) {
      await route.fulfill({ json: { enabled: false, value: 0 } });
    } else if (path.includes('/actuator/')) {
      await route.fulfill({ json: { status: 'UP' } });
    } else {
      await route.fulfill({ json: [] });
    }
  });
});

async function history(route: Route, path: string): Promise<void> {
  const row = historyRow(committed!);
  if (path.endsWith('/context')) {
    await route.fulfill({
      json: {
        tellers: [{ id: 3, tellerId: 2, code: 'T-3', name: 'Window 3', officeId: 1, officeName: 'Synthetic Matriz' }],
        currencies: context['currencies'],
        statuses: [{ code: 'COMPLETED', label: 'Completed' }],
        types: [],
        operations: [{ code: row.operation, label: 'Backend label' }],
        concepts: [{ code: 'FOREIGN_CURRENCY', label: 'Backend label' }]
      }
    });
  } else if (path.endsWith('/denominations')) {
    const { usdCash, quoteCash } = record(committed!);
    const lines = (direction: string) =>
      [
        usdCash,
        quoteCash
      ]
        .filter((leg) => leg.direction === direction)
        .flatMap((leg) =>
          leg.denominations.map((line) => ({
            currencyCode: line.currencyCode,
            denominationId: line.id,
            denominationValue: line.value,
            quantity: line.quantity,
            amount: line.amount,
            denominationType: line.type
          }))
        );
    await route.fulfill({
      json: {
        historyId: row.historyId,
        operationDenominationsSupported: true,
        operationDenominations: lines('INFLOW'),
        changeDenominationsSupported: true,
        changeDenominations: lines('OUTFLOW'),
        receivedDenominations: lines('INFLOW'),
        deliveredDenominations: lines('OUTFLOW')
      }
    });
  } else if (path.endsWith('/receipt')) {
    await route.fulfill({
      json: {
        historyId: row.historyId,
        sourceType: 'FX_TRANSACTION',
        sourceId: 9,
        receipt: receiptOf(committed!)
      }
    });
  } else if (decodeURIComponent(path).endsWith(row.historyId)) {
    await route.fulfill({
      json: {
        ...row,
        client: { id: CUSTOMER.id, displayName: CUSTOMER.displayName, identification: CUSTOMER.number },
        teller: { id: 3, tellerId: 2, code: 'T-3', name: 'Window 3', officeId: 1, officeName: 'Synthetic Matriz' },
        receiptSupported: true
      }
    });
  } else {
    await route.fulfill({
      json: { items: [row], totalFilteredRecords: 1, offset: 0, limit: 25, totalsByCurrency: [] }
    });
  }
}

async function open(page: Page, options: { spanish?: boolean; dark?: boolean; path?: string } = {}): Promise<void> {
  await page.addInitScript(
    ({ granted, spanish, dark }) => {
      sessionStorage.setItem(
        'mifosXCredentials',
        JSON.stringify({
          authenticated: true,
          base64EncodedAuthenticationKey: 'synthetic-key',
          permissions: granted,
          roles: [],
          userId: 1500,
          username: 'synthetic-teller',
          officeId: 1,
          officeName: 'Synthetic Matriz',
          shouldRenewPassword: false
        })
      );
      localStorage.setItem(
        'mifosXLanguage',
        JSON.stringify(spanish ? { name: 'Español', code: 'es' } : { name: 'English', code: 'en' })
      );
      localStorage.setItem('mifosXThemeDarkEnabled', JSON.stringify(!!dark));
      const state = window as unknown as { prints: number };
      state.prints = 0;
      window.print = () => {
        state.prints++;
        window.dispatchEvent(new Event('afterprint'));
      };
    },
    { granted: permissions, spanish: !!options.spanish, dark: !!options.dark }
  );
  await page.goto(`/#/organization/base-teller/${options.path ?? 'foreign-currency'}`);
}
const prints = (page: Page) => page.evaluate(() => (window as unknown as { prints: number }).prints);
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const quantity = (page: Page, currency: string, value: string) =>
  page.getByRole('spinbutton', { name: `Quantity of ${value.replace('.00', '')} ${currency}`, exact: true });
const panel = (page: Page, currency: string) =>
  page.locator('mifosx-fx-cash-panel').filter({ has: page.getByRole('heading', { name: currency }) });
const dialog = (page: Page) => page.locator('mifosx-fx-general-transaction-dialog');

async function identify(page: Page, operation: Operation): Promise<void> {
  await button(page, operation === 'SALE' ? /Foreign Currency Sale/ : /Foreign Currency Purchase/).click();
  await page.getByRole('searchbox').fill('sofia');
  await button(page, /Synthetic Sofia/).click();
  await page.locator('input.amount').fill(FIXTURES[operation].amount);
  if (operation === 'PURCHASE') {
    await page.locator('mifosx-fx-trade mat-select').click();
    await page.getByRole('option', { name: 'Voter ID •••• 5678' }).click();
    await page.locator('input[formcontrolname=reference]').fill('Synthetic remittance');
  }
}
async function capture(page: Page, operation: Operation): Promise<void> {
  for (const currency of [
    'USD',
    'MXN'
  ] as const) for (const [
      value,
      pieces
    ] of Object.entries(FIXTURES[operation][currency])) await quantity(page, currency, value).fill(String(pieces));
}
async function review(page: Page, operation: Operation): Promise<void> {
  await identify(page, operation);
  await button(page, 'Continue to breakdown').click();
  await capture(page, operation);
  await button(page, 'Review transaction').click();
  await expect(dialog(page)).toBeVisible();
}

const EXPECTED = {
  SALE: {
    summary: /Cash in · MXN\s*6,510\.00.*18\.6000.*Cash out · USD\s*350\.00/,
    cash: /Cash\s*6,510\.00\s*0\.00\s*0\.00\s*350\.00/,
    registered: 'Sale registered',
    history: 'Foreign currency sale',
    inflow: '6,510.00 MXN',
    outflow: '350.00 USD'
  },
  PURCHASE: {
    summary: /Cash in · USD\s*485\.00.*17\.8000.*Cash out · MXN\s*8,633\.00/,
    cash: /Cash\s*0\.00\s*8,633\.00\s*485\.00\s*0\.00/,
    registered: 'Purchase registered',
    history: 'Foreign currency purchase',
    inflow: '485.00 USD',
    outflow: '8,633.00 MXN'
  }
};

for (const operation of [
  'SALE',
  'PURCHASE'
] as const) {
  test(`${operation}: four steps, one execution, a printed receipt and its history row`, async ({ page }, info) => {
    const { amount, folio } = FIXTURES[operation];
    const expected = EXPECTED[operation];
    await open(page);
    await expect(button(page, /Foreign Currency Sale/)).toContainText('18.6000 MXN per US dollar');
    await expect(button(page, /Foreign Currency Purchase/)).toContainText('17.8000 MXN per US dollar');
    await page.screenshot({ path: info.outputPath('0-options.png'), fullPage: true });

    await identify(page, operation);
    await expect(page.locator('mifosx-fx-trade-summary')).toHaveText(expected.summary);
    expect(calls.quotes.at(-1)).toBe(`{"usdAmount":${amount}}`);
    await expect(page.locator('body')).not.toContainText('000012345678');
    await page.screenshot({ path: info.outputPath('1-customer.png'), fullPage: true });

    await button(page, 'Continue to breakdown').click();
    await expect(button(page, 'Review transaction')).toBeDisabled();
    await capture(page, operation);
    if (operation === 'PURCHASE') {
      for (const value of [
        '10.00',
        '2.00',
        '1.00'
      ]) await quantity(page, 'MXN', value).fill('0');
      await expect(panel(page, 'MXN')).toContainText('Remaining amount: MXN 13.00');
      await expect(button(page, 'Review transaction')).toBeDisabled();
      await page.screenshot({ path: info.outputPath('2-remaining.png'), fullPage: true });
      for (const value of [
        '10',
        '2',
        '1'
      ]) await page.getByRole('button', { name: `Add one ${value} MXN`, exact: true }).click();
    }
    await expect(panel(page, 'MXN')).toContainText('Balanced');
    await expect(panel(page, 'USD')).toContainText('Balanced');
    await page.screenshot({ path: info.outputPath('2-breakdown.png'), fullPage: true });

    await button(page, 'Review transaction').click();
    await expect(dialog(page).locator('tbody tr').first()).toHaveText(expected.cash);
    await expect(dialog(page).locator('.reconciliation')).toHaveText(/Balanced.*Balanced/);
    await page.screenshot({ path: info.outputPath('3-general-transaction.png') });
    expect(calls.executions).toHaveLength(0);

    await dialog(page).getByRole('button', { name: 'Finalize and print receipt' }).dblclick();
    await expect(page.getByRole('heading', { name: expected.registered })).toBeVisible();
    await expect.poll(() => prints(page)).toBe(1);
    expect(calls.executions).toHaveLength(1);
    expect(calls.executions[0].request).toEqual({
      ...calls.previews[0].request,
      previewToken: 'a'.repeat(64),
      idempotencyKey: expect.stringMatching(/^[A-Za-z0-9._:-]{1,100}$/)
    });
    const receipt = page.locator('mifosx-transaction-history-receipt');
    for (const printed of [
      'Synthetic Institution',
      'Synthetic Matriz',
      'Window 3',
      'synthetic-teller',
      folio
    ]) await expect(receipt).toContainText(printed);
    await page.screenshot({ path: info.outputPath('4-receipt.png'), fullPage: true });

    await button(page, /Reprint Receipt/).click();
    await expect.poll(() => prints(page)).toBe(2);
    expect(calls.receipts).toBe(1);
    expect(calls.executions).toHaveLength(1);

    await page.goto('/#/organization/base-teller/transaction-history');
    const row = page.locator('tr.mat-mdc-row');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(new RegExp(expected.history, 'i'));
    await expect(row).toContainText(folio);
    await expect(row.locator('.mat-column-inflow')).toHaveText(expected.inflow);
    await expect(row.locator('.mat-column-outflow')).toHaveText(expected.outflow);
    await expect(row.locator('.mat-column-currencyCode')).toContainText('USD / MXN');
    await page.screenshot({ path: info.outputPath('5-history.png'), fullPage: true });
  });
}

test('a lost answer after the commit is recovered by key and never sent again', async ({ page }) => {
  execute = async (route, trade) => {
    committed = trade;
    await route.abort('connectionreset');
  };
  await open(page);
  await review(page, 'SALE');
  await dialog(page).getByRole('button', { name: 'Finalize and print receipt' }).click();
  await expect(page.getByRole('heading', { name: 'Sale registered' })).toBeVisible();
  expect(calls.executions).toHaveLength(1);
  expect(calls.lookups).toEqual([calls.executions[0].request['idempotencyKey']]);
});

test('a trade that never arrived is repeated with the same key', async ({ page }) => {
  const settle = execute;
  execute = async (route) => route.abort('connectionreset');
  await open(page);
  await review(page, 'PURCHASE');
  const finalize = dialog(page).getByRole('button', { name: 'Finalize and print receipt' });
  await finalize.click();
  await expect(dialog(page)).toContainText('You can safely try again');
  expect(await prints(page)).toBe(0);
  execute = settle;
  await finalize.click();
  await expect(page.getByRole('heading', { name: 'Purchase registered' })).toBeVisible();
  expect(calls.executions).toHaveLength(2);
  expect(calls.executions[1]).toEqual(calls.executions[0]);
});

test('a refused trade returns to the same breakdown with the reason of the backend', async ({ page }) => {
  execute = async (route) => route.fulfill(domainError('inventory.insufficient'));
  await open(page);
  await review(page, 'SALE');
  await dialog(page).getByRole('button', { name: 'Finalize and print receipt' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('mifosx-fx-trade [role=alert]').first()).toContainText('does not hold enough pieces');
  await expect(page.locator('body')).not.toContainText('SELECT *');
  await expect(quantity(page, 'MXN', '500.00')).toHaveValue('12');
  expect(calls.lookups).toHaveLength(0);
});

test('returning to the breakdown keeps the cash, and a change asks for another preview', async ({ page }) => {
  await open(page);
  await review(page, 'SALE');
  await dialog(page).getByRole('button', { name: 'Return to breakdown' }).last().click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(quantity(page, 'USD', '20.00')).toHaveValue('2');
  await quantity(page, 'USD', '20.00').fill('1');
  await expect(button(page, 'Review transaction')).toBeDisabled();
  await quantity(page, 'USD', '10.00').fill('3');
  await button(page, 'Review transaction').click();
  await expect(dialog(page)).toBeVisible();
  expect(calls.previews).toHaveLength(2);
  expect(calls.previews[1].request['usdDenominations']).toContainEqual({ denominationId: 'USD-10.00', quantity: 3 });
});

test('a session without an activated rate explains itself and cannot trade', async ({ page }) => {
  context['rateActivation'] = { status: 'NOT_ACTIVATED', publishedRevision: 5, restartRequired: true };
  context['capabilities'] = {
    ...context['capabilities'],
    executionEnabled: false,
    blockers: ['FX_RATE_NOT_ACTIVATED']
  };
  await open(page);
  await expect(page.locator('.notice')).toContainText('Sign out and sign in again');
  await expect(button(page, /Foreign Currency Sale/)).toBeDisabled();
  await expect(button(page, /Foreign Currency Purchase/)).toBeDisabled();
});

test('the route is closed to an operator without the foreign currency permission', async ({ page }) => {
  permissions = ['READ_CLIENT'];
  await open(page);
  await expect(page.locator('mifosx-fx-teller')).toHaveCount(0);
});

for (const [
  name,
  width,
  height
] of [
  [
    'phone',
    390,
    844
  ],
  [
    'tablet',
    820,
    1180
  ]
] as const) {
  test(`${name}, dark and Spanish: nothing overflows the page`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await open(page, { spanish: true, dark: true });
    const fits = () =>
      page
        .locator('mifosx-fx-teller')
        .evaluate((host) => host.scrollWidth <= host.clientWidth && document.body.scrollWidth <= innerWidth);
    await button(page, /Compra de moneda extranjera/).click();
    await page.getByRole('searchbox').fill('000000011');
    await button(page, /Synthetic Sofia/).click();
    await page.locator('input.amount').fill('485.00');
    await page.locator('mifosx-fx-trade mat-select').click();
    await page.getByRole('option', { name: 'Voter ID •••• 5678' }).click();
    await page.locator('input[formcontrolname=reference]').fill('Remesa sintética');
    await expect.poll(fits).toBe(true);
    await page.screenshot({ path: info.outputPath(`${name}-1.png`), fullPage: true });
    await button(page, 'Continuar al desglose').click();
    await expect(page.locator('mifosx-fx-cash-panel')).toHaveCount(2);
    await expect.poll(fits).toBe(true);
    await page.screenshot({ path: info.outputPath(`${name}-2.png`), fullPage: true });
  });
}

test('the printed receipt holds every denomination and nothing of the application', async ({ page }, info) => {
  await open(page);
  await review(page, 'PURCHASE');
  await dialog(page).getByRole('button', { name: 'Finalize and print receipt' }).click();
  await expect(page.getByRole('heading', { name: 'Purchase registered' })).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.result')).toBeHidden();
  await expect(page.locator('mifosx-sidenav, mat-toolbar').first()).toBeHidden();
  const receipt = page.locator('mifosx-transaction-history-receipt');
  await expect(receipt).toBeVisible();
  const clipped = await receipt.evaluate((host) => {
    for (let node: Element | null = host; node; node = node.parentElement)
      if (node.scrollHeight > node.clientHeight + 1 && getComputedStyle(node).overflowY !== 'visible')
        return node.tagName;
    return null;
  });
  expect(clipped).toBeNull();
  await page.pdf({ path: info.outputPath('receipt.pdf'), format: 'A4' });
});
