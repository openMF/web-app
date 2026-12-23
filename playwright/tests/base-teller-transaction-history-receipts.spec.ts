/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Page, test } from '@playwright/test';

// WEB-1721: Transaction History receipts, denominations, amounts and languages. Synthetic data only; the responses have
// the shape of the Savings Plugin, which omits null properties. The browser never reaches a backend.
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: 'UTC', locale: 'en-US' });

const HISTORY = '/v2/base-teller/transaction-history';
const ALLOCATION = 'CASH_ALLOCATION:7';
const NATIVE = 'CASHIER_TRANSACTION:8';
const TRANSFER = 'ACCOUNT_TRANSFER:9';
const PICKUP = 'CASH_TRANSFER:10';

type Json = Record<string, unknown>;
interface Transaction {
  row: Json;
  detail: Json;
  denominations: Json;
  receipt?: Json;
}

const option = (code: string, label: string) => ({ code, label });
const teller = { id: 31, tellerId: 2, code: 'T-2', name: 'Window 2', officeId: 1, officeName: 'Synthetic Branch' };
const VALUES = [
  1000,
  500,
  200,
  100,
  50,
  20,
  10,
  5,
  2,
  1,
  0.5,
  0.2,
  0.1
];
const typeOf = (value: number) => (value >= 20 ? 'BANKNOTE' : 'COIN');
const applicableDenominations = VALUES.map((value) => ({
  currencyCode: 'MXN',
  denominationId: `MXN-${value}`,
  denominationValue: value,
  denominationType: typeOf(value)
}));
const recorded = (value: number, quantity: number) => ({
  currencyCode: 'MXN',
  denominationId: `MXN-${value}`,
  denominationValue: value,
  denominationType: typeOf(value),
  quantity,
  amount: value * quantity
});

function transaction(
  historyId: string,
  fields: Json & { reference: string },
  denominations: Json,
  receipt?: Json
): Transaction {
  const base = { historyId, transactionDate: '2026-12-14T22:29:53Z', status: 'COMPLETED', ...fields };
  const [
    sourceType,
    sourceId
  ] = historyId.split(':');
  return {
    row: { inflow: 0, outflow: 0, tellerId: 31, ...base },
    detail: { teller, receiptSupported: !!receipt, ...base },
    denominations: {
      historyId,
      operationDenominationsSupported: true,
      operationDenominations: [],
      changeDenominationsSupported: false,
      changeDenominations: [],
      applicableDenominations: [],
      ...denominations
    },
    receipt: receipt && { historyId, sourceType, sourceId: Number(sourceId), receipt }
  };
}

const money = { currencyCode: 'MXN', decimalPlaces: 2 };
const transactions = (): Transaction[] => [
  transaction(
    ALLOCATION,
    {
      ...money,
      operation: 'ALLOCATE_CASH',
      concept: 'HEAD_CASHIER_ALLOCATION',
      reference: 'CA-7',
      inflow: 10000,
      total: 10000
    },
    { operationDenominations: [recorded(1000, 10)], denominationStatus: 'COMPLETE', applicableDenominations },
    {
      reference: 'CA-7',
      operationType: 'HEAD_CASHIER_ALLOCATION',
      businessDate: '2026-12-14',
      officeName: 'Synthetic Branch',
      initiatedByUsername: 'synthetic.head',
      source: 'Synthetic Vault',
      destination: 'Window 2',
      currencyCode: 'MXN',
      totalAmount: 10000,
      // Only the used denomination was stored; the confirmed breakdown completes the printed table.
      denominations: [{ identifier: 'MXN-1000', type: 'BANKNOTE', value: 1000, quantity: 10, subtotal: 10000 }]
    }
  ),
  transaction(
    NATIVE,
    {
      ...money,
      operation: 'CASH_ALLOCATION',
      concept: 'NATIVE_CASHIER_TRANSACTION',
      reference: 'Float',
      inflow: 500,
      total: 500
    },
    { denominationStatus: 'NOT_RECORDED' }
  ),
  transaction(
    TRANSFER,
    { ...money, operation: 'ACCOUNT_TRANSFER', concept: 'TO_THIRD_PARTY', reference: '9', total: 250.5 },
    { denominationStatus: 'NOT_APPLICABLE' },
    {
      transferId: 9,
      reference: 'TR-9',
      businessDate: '2026-12-14',
      status: 'COMPLETED',
      amount: 250.5,
      currencyCode: 'MXN'
    }
  ),
  transaction(
    PICKUP,
    { operation: 'CASH_TRANSFER_BETWEEN_TELLERS', concept: 'CASH_TRANSFER_BETWEEN_TELLERS', reference: 'CT-10' },
    { denominationStatus: 'PARTIAL', operationDenominations: [recorded(500, 1)] }
  )
];

let data: Transaction[];
let receiptStatus: number;
/** Details that answer only once the test lets them. */
let heldDetails: Record<string, Promise<void>>;
let writes: string[];
let reportRequests: Record<string, string>[];

test.beforeEach(async ({ page }) => {
  data = transactions();
  receiptStatus = 200;
  heldDetails = {};
  writes = [];
  reportRequests = [];
  await page.addInitScript(() => {
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        base64EncodedAuthenticationKey: 'synthetic-key',
        permissions: ['ALL_FUNCTIONS'],
        roles: [],
        userId: 1721,
        username: 'synthetic-teller',
        officeId: 1,
        officeName: 'Synthetic Branch',
        shouldRenewPassword: false
      })
    );
    // The print dialog would block the run; the prepared document stays in place for inspection.
    const state = window as unknown as { prints: number };
    state.prints = 0;
    window.print = () => {
      state.prints += 1;
    };
  });
  // CI builds the app for one language; this screen has to follow a language change.
  await page.route('**/assets/env.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: "window.env = { productionMode: true, supportedLanguages: 'en-US,es-MX' };"
    })
  );
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = decodeURIComponent(url.pathname);
    if (request.method() !== 'GET') {
      writes.push(`${request.method()} ${path}`);
      return route.fulfill({ status: 405, json: { errors: [] } });
    }
    const rows = data.map(({ row }) => row);
    const totalsByCurrency = [{ ...money, totalInflows: 10500, totalOutflows: 0, total: 10500 }];
    if (path.endsWith(`${HISTORY}/context`)) {
      return route.fulfill({
        json: {
          tellers: [teller],
          currencies: [{ code: 'MXN', name: 'Mexican Peso', decimalPlaces: 2 }],
          statuses: [option('COMPLETED', 'Completed')],
          types: [option('INTERNAL_MOVEMENT', 'Internal Movement')],
          operations: [
            option('ALLOCATE_CASH', 'Allocate Cash'),
            option('CASH_ALLOCATION', 'Cash Allocation')
          ],
          concepts: [option('HEAD_CASHIER_ALLOCATION', 'Head Cashier Allocation')]
        }
      });
    }
    if (path.endsWith(`${HISTORY}/report`)) {
      reportRequests.push(Object.fromEntries(url.searchParams));
      const items = Array.from({ length: 90 }, (_, index) => ({ ...rows[0], reference: `CA-${index + 1}` }));
      return route.fulfill({
        json: { generatedAt: '2026-12-14T23:00:00Z', items, totalFilteredRecords: 90, totalsByCurrency }
      });
    }
    if (path.endsWith(HISTORY)) {
      return route.fulfill({
        json: { items: rows, totalFilteredRecords: rows.length, offset: 0, limit: 25, totalsByCurrency }
      });
    }
    const selected = data.find(({ row }) => path.includes(`${HISTORY}/${row['historyId']}`));
    if (selected && path.endsWith('/receipt')) {
      return receiptStatus === 200
        ? route.fulfill({ json: selected.receipt })
        : route.fulfill({ status: receiptStatus, json: { errors: [] } });
    }
    if (selected && path.endsWith('/denominations')) {
      return route.fulfill({ json: selected.denominations });
    }
    if (selected) {
      await heldDetails[String(selected.row['historyId'])];
      return route.fulfill({ json: selected.detail }).catch(() => undefined);
    }
    // The toolbar's notification tray expects a page; an array breaks every later rendering pass of the shell.
    return route.fulfill({
      json: path.endsWith('/notifications') ? { pageItems: [], totalFilteredRecords: 0 } : []
    });
  });
  await page.goto('/#/organization/base-teller/transaction-history');
  await expect(rowOf(page, 'CA-7')).toBeVisible();
});

test.afterEach(() => {
  // Viewing and printing only read.
  expect(writes).toEqual([]);
});

const history = (page: Page) => page.locator('mifosx-transaction-history');
const rowOf = (page: Page, reference: string) =>
  history(page)
    .getByRole('row')
    .filter({ has: page.getByRole('cell', { name: reference, exact: true }) });
const field = (page: Page, label: string) =>
  history(page)
    .locator('.detail-grid > div')
    .filter({ has: page.locator('dt', { hasText: new RegExp(`^\\s*${label}\\s*$`) }) })
    .locator('dd');
const paper = (page: Page) => page.locator('mifosx-transaction-history-receipt');
const denominationRows = (page: Page) => history(page).locator('.denomination-table tbody tr');

async function select(page: Page, reference: string, referenceLabel = 'Reference'): Promise<void> {
  await rowOf(page, reference).getByRole('button').click();
  await expect(field(page, referenceLabel)).toHaveText(reference);
}

/** Prepares a document for printing; the page then holds exactly what the browser prints. */
async function print(page: Page, action: string): Promise<void> {
  await history(page).getByRole('button', { name: action }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { prints: number }).prints)).toBe(1);
}

/** Pages of the PDF Chromium exports. Exporting ends print mode, so inspect the document first. */
async function pdfPages(page: Page, height: string): Promise<number> {
  const pdf = await page.pdf({ width: '8.5in', height, margin: { top: '0.4in', bottom: '0.4in' } });
  return pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g)?.length ?? 0;
}

async function useLanguage(page: Page, name: string): Promise<void> {
  await page.locator('mifosx-toolbar mifosx-language-selector mat-select').first().click();
  await page.getByRole('option', { name }).click();
}

test('completes a confirmed breakdown on screen and on the receipt, and prints every page', async ({ page }) => {
  await select(page, 'CA-7');
  await expect(rowOf(page, 'CA-7')).toHaveAttribute('aria-current', 'true');
  await expect(history(page).locator('#transaction-detail-heading')).toBeInViewport();
  await history(page).getByRole('button', { name: 'Denomination Details' }).click();
  await expect(history(page).locator('.denomination-table th')).toHaveText([
    'Denomination',
    'Type',
    'Quantity',
    'Amount'
  ]);
  await expect(denominationRows(page)).toHaveCount(VALUES.length);
  await expect(denominationRows(page).first()).toContainText(/1,000\.00.*Banknote\s*10\s*10,000\.00/);
  await expect(denominationRows(page).last()).toContainText(/0\.10.*Coin\s*0\s*0\.00/);

  await print(page, 'Reprint Receipt');
  await expect(paper(page).locator('h1')).toHaveText('Receipt');
  await expect(paper(page).locator('.receipt-table tbody tr')).toHaveCount(VALUES.length);
  await expect(paper(page).locator('.receipt-table tbody tr').last()).toContainText('$0.10');
  expect(
    await paper(page)
      .locator('thead')
      .evaluate((head) => getComputedStyle(head).display)
  ).toBe('table-header-group');
  await expect(paper(page).getByRole('button')).toHaveCount(0);
  // The page used to be clipped to one viewport, so rows past the first sheet never reached the paper.
  expect(await pdfPages(page, '5in')).toBeGreaterThan(1);
});

test('prints a receipt that fits on one sheet without a blank page', async ({ page }) => {
  await select(page, '9');
  await print(page, 'Reprint Receipt');
  expect(await pdfPages(page, '11in')).toBe(1);
});

test('prints the whole filtered report across pages', async ({ page }) => {
  await history(page).getByRole('combobox', { name: 'Operation' }).click();
  await page.getByRole('option', { name: 'Allocate Cash', exact: true }).click();
  await history(page).getByRole('button', { name: 'Search' }).click();
  await print(page, 'Print Results');
  expect(reportRequests).toEqual([expect.objectContaining({ operation: 'ALLOCATE_CASH' })]);
  await expect(history(page).locator('.report-print tbody tr')).toHaveCount(90);
  await expect(history(page).locator('.report-print tbody tr').first()).toContainText(/10,000\.00\s*0\.00\s*MXN/);
  expect(await pdfPages(page, '11in')).toBeGreaterThan(2);
});

test('states what is missing instead of showing a bare currency or a zero', async ({ page }) => {
  await expect(rowOf(page, 'CA-7').getByText('MXN')).toHaveCount(1);
  await expect(rowOf(page, 'CA-7')).toContainText('10,000.00');

  await select(page, 'CA-7');
  await expect(field(page, 'Cash Received')).toHaveText('Not Applicable');
  await expect(field(page, 'Total')).toHaveText('10,000.00');

  await select(page, 'CT-10');
  await expect(field(page, 'Currency')).toHaveText('Multiple Currencies');
  await expect(field(page, 'Total')).toHaveText('Not Applicable');
  await history(page).getByRole('button', { name: 'Denomination Details' }).click();
  await expect(history(page)).toContainText('some may be missing');
  await expect(denominationRows(page)).toHaveCount(1);

  await select(page, '9');
  await history(page).getByRole('button', { name: 'Denomination Details' }).click();
  await expect(history(page)).toContainText('did not move physical cash');
});

test('offers a summary, not a receipt, for a native cashier transaction', async ({ page }) => {
  await select(page, 'Float');
  await expect(history(page).getByRole('button', { name: 'Reprint Receipt' })).toHaveCount(0);
  await print(page, 'Print Transaction Summary');
  await expect(paper(page).locator('h1')).toHaveText('Transaction Summary');
  await expect(paper(page)).toContainText('Not a receipt');
  await expect(paper(page)).toContainText('$500.00 MXN');
  await expect(paper(page)).toContainText('No denomination details available for this transaction.');
});

test('translates system values at runtime and keeps recorded data as entered', async ({ page }) => {
  await select(page, 'Float');
  await expect(field(page, 'Operation')).toHaveText('Cash Allocation');

  await useLanguage(page, 'Español (Spanish)');
  await expect(field(page, 'Operación')).toHaveText('Asignación de efectivo');
  await expect(field(page, 'Concepto')).toHaveText('Transacción de caja');
  await expect(field(page, 'Estado')).toHaveText('Completado');
  await expect(field(page, 'Referencia')).toHaveText('Float');
  await expect(field(page, 'Total')).toHaveText('500.00');
  await expect(rowOf(page, 'CA-7')).toContainText('Asignar efectivo');
  await expect(rowOf(page, 'CA-7')).toContainText('Dotación de efectivo');
  await expect(rowOf(page, '9')).toContainText('Transferencia entre cuentas');
  await expect(history(page)).not.toContainText(/Allocate Cash|Completed|transactionHistory\./);

  await select(page, 'CA-7', 'Referencia');
  await print(page, 'Reimprimir recibo');
  await expect(paper(page)).toContainText('Asignar efectivo');
  await expect(paper(page).locator('.receipt-table tbody tr').first()).toContainText('Billete');
});

test('keeps the last selection when an earlier one answers late', async ({ page }) => {
  let release = () => {};
  heldDetails[ALLOCATION] = new Promise((resolve) => (release = resolve));
  await rowOf(page, 'CA-7').getByRole('button').click();
  await rowOf(page, 'Float').getByRole('button').click();
  await expect(field(page, 'Reference')).toHaveText('Float');
  release();
  await history(page).getByRole('button', { name: 'Denomination Details' }).click();
  await expect(history(page)).toContainText('No denomination details available for this transaction.');
  await expect(field(page, 'Reference')).toHaveText('Float');
  await expect(rowOf(page, 'Float')).toHaveAttribute('aria-current', 'true');
});

test('explains a receipt the user may not reprint and prints nothing', async ({ page }) => {
  receiptStatus = 403;
  await select(page, 'CA-7');
  await history(page).getByRole('button', { name: 'Reprint Receipt' }).click();
  await expect(history(page)).toContainText('You do not have permission to reprint this receipt.');
  expect(await page.evaluate(() => (window as unknown as { prints: number }).prints)).toBe(0);
});
