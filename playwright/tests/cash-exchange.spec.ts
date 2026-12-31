/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { expect, test, Page } from '@playwright/test';

// WEB-1500. Deterministic synthetic HTTP fixtures only: the browser never reaches a live backend. Inventory
// reconciliation, persistence and idempotency are proven by the Savings Plugin HTTP integration tests.
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: 'UTC', locale: 'en-US' });

const PAGE = '/#/organization/base-teller/cash-exchange';
const ROOT = '/v2/base-teller/cash-exchanges';
const ADMIN = ['ALL_FUNCTIONS'];
const CASHIER = [
  'READ_BASE_TELLER_CASH_EXCHANGE',
  'CREATE_BASE_TELLER_CASH_EXCHANGE',
  'REPRINT_BASE_TELLER_CASH_EXCHANGE'
];
const TELLERS = [
  { id: 7, tellerId: 3, code: 'synthetic.one', name: 'SYNTHETIC, CASHIER ONE', officeId: 1 },
  { id: 8, tellerId: 3, code: 'synthetic.two', name: 'SYNTHETIC, CASHIER TWO', officeId: 1 }
];
const STOCK = [
  { denominationId: 'MXN-B500', type: 'BANKNOTE', value: 500, availableQuantity: 2 },
  { denominationId: 'MXN-B200', type: 'BANKNOTE', value: 200, availableQuantity: 5 },
  { denominationId: 'MXN-B100', type: 'BANKNOTE', value: 100, availableQuantity: 10 },
  { denominationId: 'MXN-C050', type: 'COIN', value: 0.5, availableQuantity: 40 }
];

interface Reply {
  status?: number;
  json: unknown;
}
interface Line {
  denominationId: string;
  quantity: number;
}
interface ExchangeRequest {
  cashierId: number;
  currencyCode: string;
  receivedDenominations: Line[];
  deliveredDenominations: Line[];
  idempotencyKey: string;
}

let scenario: {
  permissions: string[];
  inventory: (cashierId: number, currency: string) => Reply;
  receipt: () => Reply;
};
let calls: { inventory: string[]; previews: ExchangeRequest[]; creates: ExchangeRequest[]; receipts: number };

const inventory = (cashierId: number, currencyCode: string, denominations: unknown[]): Reply => ({
  json: { cashierId, currencyCode, decimalPlaces: 2, denominations }
});
// The real backend reports domain rules as HTTP 403 with the code inside errors[].
const domainError = (code: string): Reply => ({
  status: 403,
  json: {
    httpStatusCode: '403',
    userMessageGlobalisationCode: 'validation.msg.domain.rule.violation',
    errors: [
      {
        userMessageGlobalisationCode: `error.msg.base.teller.cash.exchange.${code}`,
        defaultUserMessage: 'SELECT * FROM m_cashier_transactions'
      }
    ]
  }
});

function detail(lines: Line[]) {
  return lines.map((line) => {
    const stock = STOCK.find((item) => item.denominationId === line.denominationId)!;
    return { ...line, type: stock.type, value: stock.value, amount: stock.value * line.quantity };
  });
}
const sum = (lines: { amount: number }[]) => lines.reduce((total, line) => total + line.amount, 0);

function record(request: ExchangeRequest) {
  const received = detail(request.receivedDenominations);
  const delivered = detail(request.deliveredDenominations);
  return {
    id: 41,
    receiptNumber: 'CE-SYN-000041',
    status: 'COMPLETED',
    businessDate: '2026-12-12',
    officeId: 1,
    tellerId: 3,
    cashierId: request.cashierId,
    tellerName: 'SYNTHETIC, CASHIER ONE',
    currencyCode: request.currencyCode,
    receivedAmount: sum(received),
    deliveredAmount: sum(delivered),
    processedBy: 1500,
    processedByUsername: 'synthetic-user',
    processedAt: '2026-12-12T12:00:00Z',
    receivedDenominations: received,
    deliveredDenominations: delivered
  };
}

async function open(page: Page, options: { spanish?: boolean; dark?: boolean } = {}): Promise<void> {
  await page.addInitScript(
    ({ permissions, spanish, dark }) => {
      sessionStorage.setItem(
        'mifosXCredentials',
        JSON.stringify({
          authenticated: true,
          base64EncodedAuthenticationKey: 'synthetic-key',
          permissions,
          roles: [],
          userId: 1500,
          username: 'synthetic-user',
          officeId: 1,
          officeName: 'Synthetic Branch',
          shouldRenewPassword: false
        })
      );
      localStorage.setItem(
        'mifosXLanguage',
        JSON.stringify(spanish ? { name: 'Español', code: 'es' } : { name: 'English', code: 'en' })
      );
      localStorage.setItem('mifosXThemeDarkEnabled', JSON.stringify(!!dark));
      (window as unknown as { prints: number }).prints = 0;
      window.print = () => (window as unknown as { prints: number }).prints++;
    },
    { permissions: scenario.permissions, spanish: !!options.spanish, dark: !!options.dark }
  );
  await page.goto(PAGE);
}

test.beforeEach(async ({ page }) => {
  calls = { inventory: [], previews: [], creates: [], receipts: 0 };
  scenario = {
    permissions: CASHIER,
    inventory: (cashierId, currency) => inventory(cashierId, currency, currency === 'MXN' ? STOCK : []),
    receipt: () => ({ json: record(calls.creates[0]) })
  };
  await page.context().addInitScript(() => localStorage.setItem('mifosXServerURL', location.origin));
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
    const reply = async ({ status = 200, json }: Reply) => route.fulfill({ status, json });
    if (path.endsWith(`${ROOT}/context`)) {
      await reply({
        json: {
          tellers: TELLERS,
          currencies: [
            { code: 'MXN', name: 'Mexican Peso', decimalPlaces: 2 },
            { code: 'USD', name: 'US Dollar', decimalPlaces: 2 }
          ]
        }
      });
    } else if (path.endsWith(`${ROOT}/denominations`)) {
      const cashierId = Number(url.searchParams.get('cashierId'));
      const currency = url.searchParams.get('currencyCode')!;
      calls.inventory.push(`${cashierId}:${currency}`);
      await reply(scenario.inventory(cashierId, currency));
    } else if (path.endsWith(`${ROOT}/preview`)) {
      const body = request.postDataJSON() as ExchangeRequest;
      calls.previews.push(body);
      const { id, receiptNumber, status, ...preview } = record(body);
      await reply({ json: { ...preview, balanced: true, netMonetaryEffect: 0 } });
    } else if (path.endsWith(ROOT) && request.method() === 'POST') {
      calls.creates.push(request.postDataJSON());
      await reply({ json: record(calls.creates[0]) });
    } else if (path.endsWith(`${ROOT}/41/receipt`)) {
      calls.receipts++;
      await reply(scenario.receipt());
    } else if (path.includes('/configurations')) {
      await reply({ json: { enabled: false, value: 0 } });
    } else if (path.includes('/actuator/')) {
      await reply({ json: { status: 'UP' } });
    } else {
      await reply({ json: [] });
    }
  });
});

async function select(page: Page, label: string, option: string): Promise<void> {
  await page.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option }).click();
}

const quantity = (page: Page, side: 'Cash Received' | 'Cash Delivered', denomination: string) =>
  page.getByRole('spinbutton', { name: `${side} · Quantity · ${denomination}`, exact: true });
const action = (page: Page, name: string) => page.locator('.cash-exchange .actions').getByRole('button', { name });
const finish = (page: Page) => action(page, 'Finish');
const available = (page: Page) => page.locator('.panel.outbound tbody tr > td:nth-child(2)');
const balance = (page: Page) => page.locator('.balance');
// Lets the dialog open transition end before a screenshot; the busy spinner's endless animation is not a transition.
const settled = (page: Page) =>
  page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((item) => item instanceof CSSTransition)
        .map((item) => item.finished)
    )
  );

async function enterBalancedExchange(page: Page): Promise<void> {
  await quantity(page, 'Cash Received', '$500').fill('1');
  await quantity(page, 'Cash Delivered', '$200').fill('2');
  await quantity(page, 'Cash Delivered', '$100').fill('1');
  await expect(balance(page)).toHaveText(/Balanced \(Inbound = Outbound\)/);
}

test('Scenario A: the recorded unknown inventory and empty catalog get distinct, actionable guidance', async ({
  page
}, info) => {
  scenario.permissions = ADMIN;
  scenario.inventory = (cashierId, currency) =>
    cashierId === 8 ? domainError('inventory.unknown') : inventory(cashierId, currency, []);
  await open(page);
  await expect(page.locator('.state.hint')).toHaveText(
    'Select the cash drawer and the currency to load its denominations.'
  );

  await select(page, 'Exchange To', 'SYNTHETIC, CASHIER TWO (synthetic.two)');
  await select(page, 'Currency', 'MXN — Mexican Peso');
  const failure = page.locator('[data-state="inventory-error"]');
  await expect(failure).toContainText('The MXN denomination inventory of this cash drawer could not be reconciled');
  await expect(failure).not.toContainText('Unable to Process Cash Exchange');
  await expect(failure).not.toContainText('SELECT');
  await expect(failure.getByRole('button', { name: 'Retry' })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('a-inventory-unknown.png'), fullPage: true });

  await select(page, 'Exchange To', 'SYNTHETIC, CASHIER ONE (synthetic.one)');
  const empty = page.locator('[data-state="no-denominations"]');
  await expect(empty).toContainText('No active denominations are configured for MXN.');
  await expect(empty.getByRole('link', { name: 'Denomination Catalog' })).toHaveAttribute(
    'href',
    /#\/organization\/base-teller\/denomination-catalog$/
  );
  await expect(page.locator('table')).toHaveCount(0);
  await expect(page.locator('.cash-exchange')).not.toContainText('0.00');
  await expect(finish(page)).toBeDisabled();
  expect(calls.inventory).toEqual([
    '8:MXN',
    '7:MXN'
  ]);
  await page.screenshot({ path: info.outputPath('a-no-denominations-admin.png'), fullPage: true });
});

test('Scenario A: a cashier without catalog permission is told who can configure denominations', async ({ page }) => {
  scenario.inventory = (cashierId, currency) => inventory(cashierId, currency, []);
  await open(page);
  await select(page, 'Exchange To', 'SYNTHETIC, CASHIER ONE (synthetic.one)');
  await select(page, 'Currency', 'MXN — Mexican Peso');
  const empty = page.locator('[data-state="no-denominations"]');
  await expect(empty).toContainText('Ask an authorized administrator to register and activate them');
  await expect(empty.getByRole('link')).toHaveCount(0);
});

test('Scenarios B and D: a balanced exchange is previewed, cancelled, then confirmed exactly once', async ({
  page
}, info) => {
  await open(page);
  await select(page, 'Exchange To', 'SYNTHETIC, CASHIER ONE (synthetic.one)');
  await select(page, 'Currency', 'MXN — Mexican Peso');
  const inbound = page.locator('.panel.inbound');
  const outbound = page.locator('.panel.outbound');
  await expect(inbound.getByRole('heading')).toHaveText('Cash Received (Inbound)');
  await expect(outbound.getByRole('heading')).toHaveText('Cash Delivered (Outbound)');
  await expect(inbound.locator('thead th')).toHaveText([
    'Denomination',
    'Quantity',
    'Amount'
  ]);
  await expect(outbound.locator('thead th')).toHaveText([
    'Denomination',
    'Available',
    'Quantity',
    'Amount'
  ]);
  await expect(inbound.locator('tbody th')).toHaveText([
    '$500',
    '$200',
    '$100',
    '$0.50'
  ]);
  await expect(available(page)).toHaveText([
    '2',
    '5',
    '10',
    '40'
  ]);
  await expect(balance(page)).toHaveText(/Enter denominations/);
  await expect(finish(page)).toBeDisabled();

  await enterBalancedExchange(page);
  await quantity(page, 'Cash Received', '$0.50').fill('3');
  await quantity(page, 'Cash Delivered', '$0.50').fill('3');
  await expect(inbound.locator('.panel-total')).toHaveText(/Inbound MXN Cash\s*\$501\.50/);
  await expect(outbound.locator('.panel-total')).toHaveText(/Outbound MXN Cash\s*\$501\.50/);
  await expect(inbound.locator('tbody tr').last()).toContainText('$1.50');
  await expect(page.locator('.cash-exchange')).not.toContainText('Total');
  await expect(finish(page)).toBeEnabled();
  await page.screenshot({ path: info.outputPath('b-balanced.png'), fullPage: true });

  await finish(page).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading')).toHaveText('General Transaction');
  await expect(dialog).toContainText('The cash exchange will be processed with the following amounts:');
  await expect(dialog).toContainText('SYNTHETIC, CASHIER ONE');
  await expect(dialog.locator('.amount')).toHaveText([
    /Cash Received\s*\$501\.50/,
    /Cash Delivered\s*\$501\.50/
  ]);
  await expect(dialog).toContainText('Do you want to print the ticket?');
  await expect(balance(page)).toHaveText(/Balanced \(Inbound = Outbound\)/);
  await settled(page);
  await page.screenshot({ path: info.outputPath('d-confirmation.png'), fullPage: true });
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
  expect(calls.creates).toEqual([]);
  await expect(quantity(page, 'Cash Received', '$500')).toHaveValue('1');

  const reloads = calls.inventory.length;
  await finish(page).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Do not print' }).click();
  await expect(page.locator('[data-state="success"]')).toContainText('Operation Completed Successfully');
  await expect(page.locator('[data-state="success"]')).toContainText('Receipt Number: CE-SYN-000041');
  expect(calls.previews).toHaveLength(2);
  expect(calls.creates).toEqual([
    {
      cashierId: 7,
      currencyCode: 'MXN',
      receivedDenominations: [
        { denominationId: 'MXN-B500', quantity: 1 },
        { denominationId: 'MXN-C050', quantity: 3 }
      ],
      deliveredDenominations: [
        { denominationId: 'MXN-B200', quantity: 2 },
        { denominationId: 'MXN-B100', quantity: 1 },
        { denominationId: 'MXN-C050', quantity: 3 }
      ],
      idempotencyKey: calls.previews[1].idempotencyKey
    }
  ]);
  expect(calls.previews[0].idempotencyKey).not.toBe(calls.previews[1].idempotencyKey);
  await expect.poll(() => calls.inventory.length).toBe(reloads + 1);
  await expect(quantity(page, 'Cash Received', '$500')).toHaveValue('0');
  expect(calls.receipts).toBe(0);
  await page.screenshot({ path: info.outputPath('d-success.png'), fullPage: true });
});

test('Scenario C: Finish stays disabled for zero, unequal, short, negative, fractional or unknown cash', async ({
  page
}) => {
  scenario.inventory = (cashierId, currency) =>
    cashierId === 8 ? domainError('drawer.closed') : inventory(cashierId, currency, STOCK);
  await open(page);
  await select(page, 'Exchange To', 'SYNTHETIC, CASHIER ONE (synthetic.one)');
  await select(page, 'Currency', 'MXN — Mexican Peso');
  await expect(finish(page)).toBeDisabled();

  await quantity(page, 'Cash Received', '$500').fill('1');
  await quantity(page, 'Cash Delivered', '$100').fill('4');
  await expect(balance(page)).toHaveText(/Not balanced \(Inbound ≠ Outbound\) · Difference \$100\.00/);
  await expect(finish(page)).toBeDisabled();

  await quantity(page, 'Cash Received', '$500').fill('0');
  await quantity(page, 'Cash Received', '$100').fill('15');
  await quantity(page, 'Cash Delivered', '$100').fill('0');
  await quantity(page, 'Cash Delivered', '$500').fill('3');
  await quantity(page, 'Cash Delivered', '$500').blur();
  await expect(page.locator('.panel.outbound mat-error')).toHaveText('Insufficient Cash');
  await expect(balance(page)).toHaveText(/Review the highlighted quantities/);
  await expect(finish(page)).toBeDisabled();

  for (const value of [
    '-1',
    '1.5'
  ]) {
    await action(page, 'Clear').click();
    await quantity(page, 'Cash Received', '$200').fill(value);
    await quantity(page, 'Cash Received', '$200').blur();
    await expect(page.locator('.panel.inbound mat-error')).toHaveText('Enter a non-negative whole quantity.');
    await expect(finish(page)).toBeDisabled();
  }

  await select(page, 'Exchange To', 'SYNTHETIC, CASHIER TWO (synthetic.two)');
  await expect(page.locator('[data-state="inventory-error"]')).toContainText(
    'This cash drawer is already closed for MXN on the current business date.'
  );
  await expect(page.locator('table')).toHaveCount(0);
  await expect(finish(page)).toBeDisabled();
  expect(calls.previews).toEqual([]);
});

test('Scenario E: refresh keeps safe quantities, revalidates availability and blocks a failed refresh', async ({
  page
}, info) => {
  let stock: unknown[] = STOCK;
  let failure: Reply | undefined;
  scenario.inventory = (cashierId, currency) =>
    failure ?? inventory(cashierId, currency, currency === 'MXN' ? stock : []);
  await open(page);
  await select(page, 'Exchange To', 'SYNTHETIC, CASHIER ONE (synthetic.one)');
  await select(page, 'Currency', 'MXN — Mexican Peso');
  await enterBalancedExchange(page);
  const refresh = action(page, 'Refresh Inventory');

  await refresh.click();
  await expect.poll(() => calls.inventory.length).toBe(2);
  await expect(quantity(page, 'Cash Delivered', '$200')).toHaveValue('2');
  await expect(finish(page)).toBeEnabled();

  stock = STOCK.map((line) => (line.denominationId === 'MXN-B200' ? { ...line, availableQuantity: 1 } : line));
  await refresh.click();
  await expect(available(page)).toHaveText([
    '2',
    '1',
    '10',
    '40'
  ]);
  await expect(page.locator('.panel.outbound mat-error')).toHaveText('Insufficient Cash');
  await expect(quantity(page, 'Cash Delivered', '$200')).toHaveValue('2');
  await expect(finish(page)).toBeDisabled();
  await page.screenshot({ path: info.outputPath('e-reduced-availability.png'), fullPage: true });

  await quantity(page, 'Cash Delivered', '$200').fill('1');
  await quantity(page, 'Cash Delivered', '$100').fill('3');
  await expect(finish(page)).toBeEnabled();

  failure = { status: 503, json: {} };
  await refresh.click();
  const stale = page.locator('[data-state="stale"]');
  await expect(stale).toContainText('The cash drawer inventory could not be loaded.');
  await expect(stale).toContainText('The quantities shown are a draft');
  await expect(quantity(page, 'Cash Delivered', '$100')).toHaveValue('3');
  await expect(finish(page)).toBeDisabled();
  await page.screenshot({ path: info.outputPath('e-stale-draft.png'), fullPage: true });

  failure = undefined;
  stock = (stock as typeof STOCK).filter((line) => line.denominationId !== 'MXN-B100');
  await refresh.click();
  await expect(stale).toHaveCount(0);
  await expect(page.getByText('Some denominations changed since the last refresh')).toBeVisible();
  await expect(quantity(page, 'Cash Delivered', '$100')).toHaveCount(0);
  await expect(balance(page)).toHaveText(/Not balanced/);

  await select(page, 'Currency', 'USD — US Dollar');
  await expect(page.locator('[data-state="no-denominations"]')).toContainText(
    'No active denominations are configured for USD.'
  );
  expect(calls.previews).toEqual([]);
});

test('Scenario F: Yes, print retrieves the stored receipt, and a receipt failure never repeats the exchange', async ({
  page
}, info) => {
  scenario.receipt = () => ({ status: 500, json: {} });
  await open(page);
  await select(page, 'Exchange To', 'SYNTHETIC, CASHIER ONE (synthetic.one)');
  await select(page, 'Currency', 'MXN — Mexican Peso');
  await enterBalancedExchange(page);
  await finish(page).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Yes, print' }).click();

  await expect(page.locator('[data-state="operation-error"]')).toContainText(
    'The exchange was completed, but its receipt could not be retrieved.'
  );
  await expect(page.locator('[data-state="success"]')).toContainText('CE-SYN-000041');
  await expect(page.locator('[data-state="operation-error"]').getByRole('button')).toHaveCount(0);
  expect(calls.creates).toHaveLength(1);
  expect(calls.receipts).toBe(1);

  scenario.receipt = () => ({ json: record(calls.creates[0]) });
  await page.getByRole('button', { name: 'Print Receipt' }).click();
  const receipt = page.locator('.receipt');
  await expect(receipt).toContainText('CE-SYN-000041');
  await expect(receipt).toContainText('$500 × 1 = $500.00');
  await expect(receipt).toContainText('$200 × 2 = $400.00');
  await expect(receipt).toContainText('synthetic-user');
  await expect(page.locator('[data-state="operation-error"]')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window as unknown as { prints: number }).prints)).toBe(1);
  expect(calls.creates).toHaveLength(1);
  expect(calls.receipts).toBe(2);
  await page.screenshot({ path: info.outputPath('f-receipt.png'), fullPage: true });
});

test('Scenario G: Mexican Spanish, dark mode, a narrow screen and keyboard-only entry', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, { spanish: true, dark: true });
  await expect(page.locator('body')).toHaveClass(/dark-theme/);
  await expect(page.locator('.state.hint')).toHaveText(
    'Seleccione la caja y la moneda para cargar sus denominaciones.'
  );

  await page.getByRole('combobox', { name: 'Cambiar con' }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.getByRole('combobox', { name: 'Moneda' }).focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(page.locator('.panel.inbound h3')).toHaveText('Efectivo recibido (Entrada)');
  await expect(page.locator('.panel.outbound h3')).toHaveText('Efectivo entregado (Salida)');
  await expect(page.locator('.panel.outbound thead th')).toHaveText([
    'Denominación',
    'Disponible',
    'Cantidad',
    'Importe'
  ]);

  const received = page.getByRole('spinbutton', { name: 'Efectivo recibido · Cantidad · $500' });
  await received.focus();
  await page.keyboard.type('1');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
  await expect(page.getByRole('spinbutton', { name: 'Efectivo entregado · Cantidad · $500' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.type('2');
  await page.keyboard.press('Tab');
  await page.keyboard.type('1');
  await expect(balance(page)).toHaveText(/Cuadrado \(Entrada = Salida\)/);
  await expect(page.locator('.panel.inbound .panel-total')).toHaveText(/Efectivo MXN Entrada\s*\$500\.00/);

  const panels = await page.locator('.panel').evaluateAll((items) => items.map((item) => item.getBoundingClientRect()));
  expect(panels[1].top).toBeGreaterThanOrEqual(panels[0].bottom);
  const overflow = await page
    .locator('.cash-exchange .table-scroll')
    .evaluateAll((items) => items.map((item) => item.scrollWidth - item.clientWidth));
  expect(overflow).toEqual([
    0,
    0
  ]);
  await page.screenshot({ path: info.outputPath('g-es-mx-dark-mobile.png'), fullPage: true });

  await action(page, 'Finalizar').focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading')).toHaveText('Transacción general');
  await expect(dialog).toContainText('¿Desea imprimir el ticket?');
  await expect(dialog.getByRole('button', { name: 'Sí, imprimir' })).toBeFocused();
  await settled(page);
  await page.screenshot({ path: info.outputPath('g-es-mx-dark-confirmation.png'), fullPage: true });
  await dialog.getByRole('button', { name: 'Cancelar' }).focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  expect(calls.creates).toEqual([]);
});

test('Scenario H: with the HTTP cache on, Refresh Inventory finds a catalog and cash that arrived meanwhile', async ({
  page
}, info) => {
  await page.context().route('**/assets/env.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'window.env = { productionModeEnableRBAC: true, productionMode: true, httpCacheEnabled: "true" };'
    })
  );
  scenario.permissions = ADMIN;
  let stock: unknown[] = [];
  scenario.inventory = (cashierId, currency) => inventory(cashierId, currency, stock);
  await open(page);
  await select(page, 'Exchange To', 'SYNTHETIC, CASHIER ONE (synthetic.one)');
  await select(page, 'Currency', 'MXN — Mexican Peso');
  await expect(page.locator('[data-state="no-denominations"]')).toBeVisible();

  stock = STOCK.map((line) => ({ ...line, availableQuantity: 0 }));
  await action(page, 'Refresh Inventory').click();
  const empty = page.locator('[data-state="no-stock"]');
  await expect(empty).toContainText('This cash drawer has no MXN cash on the current business date.');
  await expect(empty.getByRole('link', { name: 'Cash Drawer Opening and Provisioning' })).toHaveAttribute(
    'href',
    /#\/organization\/base-teller\/cash-allocations$/
  );
  await expect(available(page)).toHaveText([
    '0',
    '0',
    '0',
    '0'
  ]);
  await expect(finish(page)).toBeDisabled();
  await page.screenshot({ path: info.outputPath('h-confirmed-zero-stock.png'), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  // The shell animates to its phone layout first.
  const overflow = () =>
    empty.getByRole('link').evaluate((link) => {
      const box = link.getBoundingClientRect();
      const label = link.querySelector('.mdc-button__label')!.getBoundingClientRect();
      return label.height > box.height || label.left < box.left || label.right > box.right;
    });
  await expect.poll(overflow).toBe(false);

  stock = STOCK;
  await action(page, 'Refresh Inventory').click();
  await expect(empty).toHaveCount(0);
  await expect(available(page)).toHaveText([
    '2',
    '5',
    '10',
    '40'
  ]);
  expect(calls.inventory).toHaveLength(3);
});

test('Scenario I: a drawer that changed after it was loaded is named and revalidated, never overspent', async ({
  page
}, info) => {
  let stock = STOCK;
  let session = false;
  scenario.inventory = (cashierId, currency) =>
    session ? domainError('multi.deposit.session.active') : inventory(cashierId, currency, stock);
  await open(page);
  await select(page, 'Exchange To', 'SYNTHETIC, CASHIER ONE (synthetic.one)');
  await select(page, 'Currency', 'MXN — Mexican Peso');
  await enterBalancedExchange(page);
  stock = STOCK.map((line) => (line.denominationId === 'MXN-B200' ? { ...line, availableQuantity: 1 } : line));
  await page.context().route(`**${ROOT}/preview`, (route) => {
    const { status, json } = domainError(session ? 'multi.deposit.session.active' : 'inventory.insufficient');
    return route.fulfill({ status, json });
  });

  await finish(page).click();
  await expect(page.locator('[data-state="operation-error"]')).toHaveText(/Insufficient Cash/);
  await expect(available(page)).toHaveText([
    '2',
    '1',
    '10',
    '40'
  ]);
  await expect(page.locator('.panel.outbound mat-error')).toHaveText('Insufficient Cash');
  await expect(quantity(page, 'Cash Delivered', '$200')).toHaveValue('2');
  await expect(finish(page)).toBeDisabled();
  await page.screenshot({ path: info.outputPath('i-rejected-then-revalidated.png'), fullPage: true });

  await quantity(page, 'Cash Delivered', '$200').fill('1');
  await quantity(page, 'Cash Delivered', '$100').fill('3');
  session = true;
  await finish(page).click();
  const stale = page.locator('[data-state="stale"]');
  await expect(stale).toContainText('A multi-deposit session is holding customer cash in this drawer.');
  await expect(page.locator('[data-state="operation-error"]')).toHaveCount(0);
  await expect(finish(page)).toBeDisabled();
  expect(calls.creates).toEqual([]);
});
