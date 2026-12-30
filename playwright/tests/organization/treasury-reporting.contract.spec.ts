/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { readFileSync } from 'node:fs';

import { expect, Locator, Page, Route, test } from '@playwright/test';

// WEB-1704 FE-04. An in-memory treasury answers with the shapes of the savings plugin; nothing reaches a backend.
test.use({ storageState: { cookies: [], origins: [] } });

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const FILE_NAME = 'treasury-report-2026-12-01-to-2026-12-28.xlsx';
const PERIOD = 'fromDate=2026-12-01&toDate=2026-12-28';

const OPTIONS = {
  businessDate: '2026-12-28',
  reports: [
    'REFERENCED_DEPOSITS',
    'CREDIT_ACCESSORIES',
    'STP_INCOMING'
  ],
  classifications: [
    'CUSTOMER',
    'CREDIT_ACCESSORY',
    'ENTITY',
    'UNCLASSIFIED'
  ],
  transactionTypes: [
    'REFERENCED_DEPOSIT',
    'SUPPLIER_PAYMENT'
  ],
  channels: [
    'BANORTE',
    'STP',
    'INTERNAL'
  ],
  directions: [
    'INCOMING',
    'OUTGOING'
  ],
  authorizationStatuses: ['AUTHORIZED'],
  processingStatuses: [
    'DRAFT',
    'SETTLED'
  ],
  reconciliationStatuses: [
    'PENDING',
    'RECONCILED'
  ],
  currencies: [
    'MXN',
    'USD'
  ],
  offices: [
    { id: 1, name: 'Head Office' },
    { id: 2, name: 'North' }
  ],
  worksheets: [
    'Withdrawals',
    'Income'
  ],
  orderBy: [
    'amount',
    'businessDate',
    'channel',
    'recordedAt',
    'reference'
  ],
  maximumDays: 366,
  maximumPage: 200,
  maximumExportedTransactions: 50000,
  canExport: true,
  canReadClients: true,
  canReadInstitution: true
};

const total = (
  currencyCode: string,
  classification: string,
  direction: string,
  transactions: number,
  amount: number
) => ({
  currencyCode,
  classification,
  direction,
  transactions,
  amount
});

const summary = (fromDate: string, toDate: string, changes: object = {}) => ({
  fromDate,
  toDate,
  generatedAt: '2026-12-28T18:30:00Z',
  transactions: 4,
  totals: [
    total('MXN', 'CUSTOMER', 'INCOMING', 1, 50.25),
    total('MXN', 'ENTITY', 'OUTGOING', 2, 60),
    total('USD', 'CUSTOMER', 'OUTGOING', 1, 7.25)
  ],
  figures: [
    { metric: 'INCOMING', transactions: 1, amounts: [total('MXN', 'CUSTOMER', 'INCOMING', 1, 50.25)] },
    { metric: 'SETTLED', transactions: 1, amounts: [total('MXN', 'CUSTOMER', 'INCOMING', 1, 50.25)] },
    { metric: 'UNCERTAIN', transactions: 0, amounts: [] }
  ],
  discardedDrafts: 0,
  unmatchedBankRecords: { records: 3, amounts: [{ currencyCode: 'MXN', records: 3, amount: 12.5 }] },
  unmatchedStatements: null,
  unavailable: ['STATEMENT_LINES_NOT_COUNTED'],
  ...changes
});

const row = (id: number, changes: object = {}) => ({
  id,
  reference: `TRX-20261228-0000${id}`,
  externalReference: `BNK-${id}`,
  trackingReference: null,
  businessDate: '2026-12-28',
  transactionType: 'REFERENCED_DEPOSIT',
  classification: 'CUSTOMER',
  officeId: 2,
  officeName: 'North',
  channel: 'BANORTE',
  direction: 'INCOMING',
  executionMode: 'HOST_TO_HOST',
  currencyCode: 'MXN',
  amount: 50.25,
  authorizationStatus: 'NOT_REQUIRED',
  processingStatus: 'SETTLED',
  reconciliationStatus: 'RECONCILED',
  batchReference: null,
  clientId: 41,
  loanId: null,
  accessoryFolio: null,
  recordedAt: '2026-12-28T18:00:00Z',
  masked: false,
  ...changes
});

const ROWS = [
  row(12),
  row(13, { channel: 'STP', externalReference: 'STP-13', batchReference: 'LOT-20261228-000100' })
];

const event = (id: string, changes: object = {}) => ({
  id,
  source: id.split('-')[0],
  eventType: 'STATUS_CHANGED',
  dimension: 'AUTHORIZATION',
  resource: 'BATCH',
  resourceId: 4,
  reference: 'LOT-20261228-000004',
  correlationReference: null,
  officeId: 1,
  previousStatus: 'PENDING_CHECKER',
  newStatus: 'AUTHORIZED',
  actor: { id: 5, username: 'checker', displayName: 'Ana Checker' },
  clientIp: '192.0.2.10',
  businessDate: '2026-12-28',
  recordedAt: '2026-12-28T18:00:00Z',
  reason: 'Reviewed',
  contentHash: 'abc123',
  details: { policy: 'POLICY-1', amount: 300.3, currency: 'MXN', idempotencyKey: 'not-for-the-screen' },
  masked: false,
  ...changes
});

const EVENTS = [
  event('AUDIT-57'),
  event('FILE-57', {
    eventType: 'FILE_STATUS_CHANGED',
    dimension: 'PROCESSING',
    resource: 'EXCHANGE_FILE',
    reference: 'PAGOS001.pag',
    previousStatus: 'PUBLISHING',
    newStatus: 'OUTCOME_UNKNOWN',
    actor: null,
    reason: null,
    details: null
  })
];

const day = (businessDate: string, recorded: boolean) => {
  const figures = {
    batches: [
      {
        serviceCode: 'SUPPLIER_PAYMENTS',
        classification: 'ENTITY',
        channel: 'BANORTE',
        currencyCode: 'MXN',
        processingStatus: 'DRAFT',
        authorizationStatus: 'PENDING_CHECKER',
        batches: 2,
        transactions: 3,
        amount: 75.5
      }
    ],
    externalMovements: [
      {
        channel: 'INTERNAL',
        classification: 'ADMINISTRATIVE',
        transactionType: 'PAYROLL',
        currencyCode: 'MXN',
        processingStatus: 'DRAFT',
        transactions: 1,
        amount: 8888
      }
    ],
    notBatched: 1,
    nextCycle: 0,
    rejectedMovements: 0,
    openIssues: 0,
    earlierBatchesOpen: 0,
    toReconcile: 8,
    statements: { matched: 0, open: 0, discrepancies: 0, awaitingSettlement: 0 }
  };
  return {
    businessDate,
    status: 'PENDING_AUTHORIZATION',
    conditions: ['PENDING_AUTHORIZATION'],
    figures,
    recorded: recorded
      ? {
          id: 5,
          runId: 3,
          businessDate,
          status: 'COMPLETED_WITH_EXCEPTIONS',
          conditions: ['COMPLETED_WITH_EXCEPTIONS'],
          figures: { ...figures, toReconcile: 33, statements: null },
          createdAt: '2026-12-28T05:50:00Z'
        }
      : null,
    movements: summary(businessDate, businessDate),
    earlier: { oldestBusinessDate: null, transactions: 0, totals: [], figures: [] }
  };
};

interface Setup {
  permissions?: string[];
  options?: object;
  spanish?: boolean;
  /** Answers an export instead of the file. */
  exporting?: (route: Route) => Promise<void>;
}

async function openTreasury(page: Page, url: string, setup: Setup = {}) {
  const options: any = { ...OPTIONS, ...setup.options };
  /** Every treasury request, and everything that is not a plain read. */
  const backend = { reads: [] as string[], writes: [] as string[], errors: [] as string[] };
  page.on('pageerror', (error) => backend.errors.push(error.message));

  await page.route('**/assets/env.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.env = { fineractApiUrl: location.origin, supportedLanguages: 'en-US,es-MX', defaultLanguage: 'en-US' };`
    })
  );
  await page.addInitScript(
    ({ session, language }) => {
      localStorage.setItem('mifosXServerURL', location.origin);
      localStorage.setItem('mifosXLanguage', JSON.stringify(language));
      sessionStorage.setItem('mifosXCredentials', JSON.stringify(session));
    },
    {
      language: setup.spanish ? { name: 'es-MX', code: 'es' } : { name: 'en-US', code: 'en' },
      session: {
        authenticated: true,
        username: 'analyst',
        userId: 13,
        officeId: 1,
        officeName: 'Head Office',
        permissions: setup.permissions ?? ['READ_TREASURY'],
        roles: [] as object[],
        shouldRenewPassword: false
      }
    }
  );
  await page.route('**/fineract-provider/**', async (route) => {
    const sent = route.request();
    const address = new URL(sent.url());
    const path = address.pathname.split('/v2/treasury')[1];
    const query = address.searchParams;
    if (sent.method() !== 'GET') {
      backend.writes.push(`${sent.method()} ${address.pathname}`);
    }
    if (path === undefined) {
      await route.fulfill({
        json: address.pathname.includes('/notifications')
          ? { pageItems: [], totalFilteredRecords: 0 }
          : address.pathname.endsWith('/currencies')
            ? { selectedCurrencyOptions: [{ code: 'MXN' }] }
            : []
      });
      return;
    }
    backend.reads.push(path + address.search);
    if (path === '/reports/export') {
      await (setup.exporting?.(route) ??
        route.fulfill({
          body: Buffer.from('PK-synthetic-spreadsheet'),
          headers: { 'Content-Type': XLSX, 'Content-Disposition': `attachment; filename="${FILE_NAME}"` }
        }));
      return;
    }
    const businessDate = /^\/reports\/days\/(.+)$/.exec(path)?.[1];
    if (businessDate || path.startsWith('/processing')) {
      await route.fulfill(
        options.canReadInstitution && businessDate
          ? { json: day(businessDate, businessDate === '2026-12-27') }
          : {
              status: 403,
              json: { errors: [{ userMessageGlobalisationCode: 'error.msg.treasury.head.office.required' }] }
            }
      );
      return;
    }
    let json: unknown = { totalFilteredRecords: 0, pageItems: [] };
    if (path === '/reports/filters') {
      json = options;
    } else if (path === '/reports/summary') {
      json = summary(query.get('fromDate') ?? '2026-12-28', query.get('toDate') ?? '2026-12-28');
    } else if (path === '/reports/transactions') {
      const pageItems = ROWS.filter(
        ({ channel, reference }) =>
          (!query.get('channel') || channel === query.get('channel')) &&
          reference.includes(query.get('reference') ?? '')
      ).map((item) => (options.canReadClients ? item : { ...item, clientId: null, masked: true }));
      json = { totalFilteredRecords: pageItems.length, pageItems };
    } else if (path === '/audit/filters') {
      json = {
        eventTypes: [
          'STATUS_CHANGED',
          'FILE_STATUS_CHANGED'
        ],
        dimensions: [
          'PROCESSING',
          'AUTHORIZATION'
        ],
        resources: [
          'BATCH',
          'EXCHANGE_FILE'
        ],
        actors: [{ id: 5, username: 'checker', displayName: 'Ana Checker' }],
        maximumDays: 366
      };
    } else if (path === '/audit') {
      const pageItems = EVENTS.filter(({ dimension }) => dimension === (query.get('dimension') ?? dimension));
      json = { totalFilteredRecords: pageItems.length, pageItems };
    }
    await route.fulfill({ json });
  });
  await page.goto(`/#/organization/treasury${url}`);
  return backend;
}

const choose = async (page: Page, list: string, option: string) => {
  await page.getByRole('combobox', { name: list, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
};
const exportButton = (page: Page) => page.getByRole('button', { name: 'Export to Excel' });
const table = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

test('an analyst narrows a report down, reads its totals and takes out exactly that report', async ({
  page
}, testInfo) => {
  const backend = await openTreasury(page, `/reports?${PERIOD}`);

  await expect(table(page, 'Transactions').getByRole('row')).toHaveCount(3);
  await expect(table(page, 'Totals').getByRole('row')).toHaveText([
    /Currency.*Amount/,
    /MXN.*Customer funds.*Incoming.*50\.25 MXN/,
    /MXN.*Entity funds.*Outgoing.*60\.00 MXN/,
    /USD.*Customer funds.*Outgoing.*7\.25 USD/
  ]);
  await expect(page.getByText('These figures overlap', { exact: false })).toBeVisible();
  // Figures and filters stand side by side with room between them, instead of in one long column.
  const box = async (locator: Locator) => (await locator.boundingBox())!;
  const figures = page.locator('mifosx-treasury-figures > ul > li');
  const [
    first,
    second
  ] = [
    await box(figures.nth(0)),
    await box(figures.nth(1))
  ];
  expect(second.y).toBe(first.y);
  expect(second.x - (first.x + first.width)).toBeGreaterThanOrEqual(8);
  const fields = page.locator('mifosx-treasury-operations-filters mat-form-field');
  const [
    report,
    from
  ] = [
    await box(fields.nth(0)),
    await box(fields.nth(1))
  ];
  expect(from.x - (report.x + report.width)).toBeGreaterThanOrEqual(8);
  await expect(page.getByText('Statement lines: the reports do not count them yet.')).toBeVisible();
  await testInfo.attach('reports', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });

  await choose(page, 'Channel', 'STP');
  await expect(page).toHaveURL(/channel=STP/);
  await expect(table(page, 'Transactions').getByRole('row')).toHaveCount(2);
  await expect(page.getByRole('link', { name: 'LOT-20261228-000100' })).toHaveAttribute(
    'href',
    /authorizations\?reference=LOT-20261228-000100&status=ALL$/
  );

  const waiting = page.waitForEvent('download');
  await exportButton(page).click();
  const file = await waiting;
  expect(file.suggestedFilename()).toBe(FILE_NAME);
  expect(readFileSync(await file.path(), 'utf8')).toBe('PK-synthetic-spreadsheet');
  await expect(page.getByText(`${FILE_NAME} was downloaded.`, { exact: false })).toBeVisible();

  const last = (path: string) => backend.reads.filter((read) => read.startsWith(path)).pop();
  expect(last('/reports/summary')).toBe(`/reports/summary?${PERIOD}&channel=STP`);
  expect(backend.reads.filter((read) => read.startsWith('/reports/export'))).toEqual([
    `/reports/export?${PERIOD}&channel=STP`
  ]);
  expect(backend.writes).toEqual([]);
  expect(backend.errors).toEqual([]);

  // The address is the report: whoever opens it sees the same one.
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Channel', exact: true })).toContainText('STP');
  await expect(table(page, 'Transactions').getByRole('row')).toHaveCount(2);
});

test('only one export runs at a time, and a refusal is explained instead of saved', async ({ page }) => {
  let refuse = () => {};
  const waiting = new Promise<void>((resolve) => (refuse = resolve));
  const downloads: string[] = [];
  page.on('download', (file) => downloads.push(file.suggestedFilename()));
  const backend = await openTreasury(page, '/reports', {
    exporting: async (route) => {
      await waiting;
      await route.fulfill({
        status: 403,
        json: { errors: [{ userMessageGlobalisationCode: 'error.msg.treasury.export.too.large' }] }
      });
    }
  });

  await exportButton(page).click();
  await expect(page.getByText('Preparing the Excel file…')).toBeVisible();
  await expect(exportButton(page)).toBeDisabled();
  refuse();

  await expect(page.getByRole('alert')).toContainText('A file takes at most 50000 transactions');
  await expect(exportButton(page)).toBeEnabled();
  expect(downloads).toEqual([]);
  expect(backend.reads.filter((read) => read.startsWith('/reports/export'))).toHaveLength(1);
});

test('a period that is too long is refused before anything is asked', async ({ page }) => {
  const backend = await openTreasury(page, '/reports?fromDate=2025-01-01&toDate=2026-12-28');

  await expect(page.getByText('Choose a period of at most 366 days.')).toBeVisible();
  await expect(exportButton(page)).toBeDisabled();
  expect(backend.reads).toEqual(['/reports/filters']);
});

test('the audit log shows who did what, and never the technical data of an event', async ({ page }, testInfo) => {
  const backend = await openTreasury(page, `/audit?${PERIOD}`);

  const events = table(page, 'Audit Log');
  await expect(events.getByRole('row')).toHaveCount(3);
  await expect(events.getByRole('row', { name: /FILE-57/ })).toContainText('System');
  await choose(page, 'Area', 'Authorization');
  await expect(events.getByRole('row')).toHaveCount(2);

  await events.getByRole('link', { name: 'AUDIT-57' }).click();
  const detail = page.getByRole('region', { name: 'Event AUDIT-57' });
  await expect(detail).toBeFocused();
  await expect(detail).toContainText('Ana Checker');
  await expect(detail).toContainText('Reviewed');
  await expect(detail).toContainText('300.30 MXN');
  await expect(detail).toContainText('This event has other technical data that is not shown here.');
  await expect(page.getByText('not-for-the-screen')).toHaveCount(0);
  await expect(detail.getByRole('link', { name: 'Open record' })).toHaveAttribute('href', /treasury\/batches\/4$/);
  await testInfo.attach('audit', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });

  await detail.getByRole('link', { name: 'Close' }).click();
  await expect(detail).toHaveCount(0);
  expect(backend.writes).toEqual([]);
  expect(backend.errors).toEqual([]);
});

test('a day without an end of day never looks completed', async ({ page }, testInfo) => {
  const backend = await openTreasury(page, '/daily');

  await expect(page.getByText('No end of day is recorded for this date', { exact: false })).toBeVisible();
  await expect(page.getByText('Completed', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/8,?888/)).toHaveCount(0);

  const date = page.getByRole('textbox', { name: 'Business date' });
  await date.fill('27 December 2026');
  await date.blur();
  await expect(page).toHaveURL(/businessDate=2026-12-27/);
  const compared = table(page, 'Now compared with the end of day');
  await expect(compared.getByRole('row', { name: 'Transactions to reconcile' })).toContainText(/8\s*33/);
  await expect(compared.getByRole('row', { name: 'Open statement records' })).toContainText(/0\s*Not available/);
  await testInfo.attach('daily', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });

  await page.getByRole('link', { name: 'Open report' }).first().click();
  await expect(page).toHaveURL(/treasury\/reports\?fromDate=2026-12-27&toDate=2026-12-27/);
  await expect(table(page, 'Transactions').getByRole('row')).toHaveCount(3);
  expect(backend.writes).toEqual([]);
  expect(backend.errors).toEqual([]);
});

test('a branch user sees no clients, cannot export and gets no figures of the whole entity', async ({ page }) => {
  const backend = await openTreasury(page, '/reports?folio=ACC-1', {
    options: { canExport: false, canReadClients: false, canReadInstitution: false, offices: [{ id: 2, name: 'North' }] }
  });

  await expect(table(page, 'Transactions').getByRole('row')).toHaveCount(3);
  await expect(page.getByLabel('Accessory folio')).toHaveCount(0);
  await expect(page.getByRole('columnheader', { name: 'Customer', exact: true })).toHaveCount(0);
  await expect(page.getByText('Customers, loans and folios are hidden', { exact: false })).toBeVisible();
  await expect(exportButton(page)).toBeDisabled();
  await expect(exportButton(page)).toHaveAccessibleDescription(
    'You do not have permission to export treasury reports.'
  );
  expect(backend.reads.filter((read) => read.includes('folio'))).toEqual([]);

  await page.getByRole('tab', { name: 'Daily Summary' }).click();
  await expect(page.getByText('Only head office users can see this information.')).toBeVisible();
  expect(backend.reads.filter((read) => read.startsWith('/reports/days'))).toEqual([]);
});

test('nobody opens the reports, the daily summary or the audit log without permission', async ({ page }) => {
  const backend = await openTreasury(page, '/reports', { permissions: ['READ_OFFICE'] });

  await expect(page).toHaveURL(/#\/organization$/);
  for (const path of [
    'daily',
    'audit'
  ]) {
    await page.goto(`/#/organization/treasury/${path}`);
    await expect(page).toHaveURL(/#\/organization$/);
  }
  expect(backend.reads).toEqual([]);
});

test('the reports work in Mexican Spanish on a phone', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const backend = await openTreasury(page, '/reports', { spanish: true });

  await expect(page.getByRole('button', { name: 'Exportar a Excel' })).toBeEnabled();
  await expect(page.getByText('50.25 MXN').first()).toBeVisible();
  await expect(page.getByText(/treasury\.\w+\./)).toHaveCount(0);
  // Wide tables scroll inside their own region, never the page.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await testInfo.attach('phone', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  expect(backend.errors).toEqual([]);
});
