/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Page, Route, test } from '@playwright/test';
import { Workbook } from 'exceljs';
import { readFileSync } from 'fs';
import { join } from 'path';
import { loggedSleep } from '../utils/sleep';

function loanFixture(id: number, statuses?: object[]) {
  const closed = id % 5 === 0;
  const group = id === 4;
  return {
    id,
    accountNo: String(id).padStart(8, '0'),
    clientId: group ? undefined : id,
    clientName: group ? undefined : `Synthetic Borrower ${id}`,
    clientOfficeId: group ? undefined : (id % 2) + 1,
    group: group ? { id: 99, name: 'Synthetic Group', officeId: 1 } : undefined,
    loanProductId: (id % 2) + 1,
    loanProductName: `Synthetic Product ${(id % 2) + 1}`,
    principal: 1280.75,
    currency: { code: 'USD' },
    status: statuses
      ? statuses[(id - 1) % statuses.length]
      : closed
        ? { id: 600, value: 'Closed', closed: true }
        : { id: 300, value: 'Active', active: true }
  };
}

function clientFixture(id: number) {
  const pending = id % 3 === 1;
  return {
    id,
    accountNumber: String(id),
    displayName: `Synthetic Client ${id}`,
    officeName: 'Synthetic Office',
    status: pending
      ? { code: 'clientStatusType.transfer.in.progress', value: 'Transfer in progress' }
      : { code: 'clientStatusType.active', value: 'Active' }
  };
}

async function prepare(
  page: Page,
  totalLoans = 120,
  customColumn = false,
  locale = 'en-US',
  env: Record<string, string> = {},
  statuses?: object[]
) {
  await page.addInitScript(
    ({ customColumn, locale }) => {
      sessionStorage.setItem(
        'mifosXCredentials',
        JSON.stringify({
          authenticated: true,
          base64EncodedAuthenticationKey: 'synthetic-fixture',
          permissions: ['ALL_FUNCTIONS'],
          roles: [],
          userId: 1,
          username: 'synthetic',
          officeId: 1,
          shouldRenewPassword: false
        })
      );
      localStorage.setItem('mifosXServerURL', location.origin);
      localStorage.setItem('mifosXLanguage', JSON.stringify({ code: locale.slice(0, 2), name: locale }));
      if (customColumn)
        localStorage.setItem(
          'mifosXLoansListColumns',
          JSON.stringify([
            'status',
            'dt:Loan Flags:note'
          ])
        );
    },
    { customColumn, locale }
  );
  await page.route('**/assets/env.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `window.env = Object.assign({ fineractApiUrl: location.origin, fineractApiUrls: location.origin, defaultLanguage: '${locale}', displayBackEndInfo: 'false' }, ${JSON.stringify(env)});`
    })
  );

  const requests: { offset: number; limit: number; order: string }[] = [];
  const clientRequests: { page: number; size: number; request: { text: string } }[] = [];
  const datatableRequests: number[][] = [];
  const handlers = {
    beforeLoans: async (_route: Route, _offset: number, _limit: number): Promise<boolean> => false,
    beforeDatatable: async (_route: Route): Promise<boolean> => false
  };
  await page.route('**/fineract-provider/**', async (route) => {
    const url = new URL(route.request().url());
    const api = decodeURIComponent(url.pathname.replace(/^.*?\/api(?:\/v1)?/, ''));
    if (api === '/loans') {
      const offset = Number(url.searchParams.get('offset'));
      const limit = Number(url.searchParams.get('limit'));
      requests.push({ offset, limit, order: url.searchParams.get('orderBy') ?? '' });
      if (await handlers.beforeLoans(route, offset, limit)) return;
      const pageItems = Array.from({ length: Math.max(0, Math.min(totalLoans - offset, limit)) }, (_, index) =>
        loanFixture(offset + index + 1, statuses)
      );
      await route.fulfill({ json: { pageItems, totalFilteredRecords: totalLoans } });
    } else if (api === '/v2/clients/search') {
      const request = route.request().postDataJSON();
      clientRequests.push(request);
      const records = Array.from({ length: 42694 }, (_, index) => index + 1).filter(
        (id) => !request.request.text || `Synthetic Client ${id}` === request.request.text
      );
      const content = records.slice(request.page * request.size, (request.page + 1) * request.size).map(clientFixture);
      await route.fulfill({ json: { content, totalElements: records.length } });
    } else if (api === '/datatables/Loan Flags/query') {
      const body = route.request().postDataJSON();
      const ids = body.request.columnFilters?.[0]?.filters?.[0]?.values.map(Number) ?? [];
      datatableRequests.push(ids);
      if (await handlers.beforeDatatable(route)) return;
      await route.fulfill({
        json: {
          content: ids.includes(1)
            ? [
                { loan_id: 1, note: 'Recent flag' },
                { loan_id: 1, note: 'Original flag' }
              ]
            : [],
          total: ids.includes(1) ? 2 : 0
        }
      });
    } else {
      const responses: Record<string, object> = {
        '/notifications': { pageItems: [], totalFilteredRecords: 0 },
        '/configurations': { globalConfiguration: [] },
        '/offices': [
          { id: 1, name: 'Synthetic Office 1' },
          { id: 2, name: 'Synthetic Office 2' }
        ],
        '/loanproducts': [
          { id: 1, name: 'Synthetic Product 1' },
          { id: 2, name: 'Synthetic Product 2' }
        ],
        '/datatables': [
          { registeredTableName: 'Loan Flags', columnHeaderData: [{ columnName: 'note', columnDisplayType: 'STRING' }] }
        ]
      };
      await route.fulfill({ json: responses[api] ?? [] });
    }
  });
  return { requests, clientRequests, datatableRequests, handlers };
}

async function open(page: Page, route: string) {
  await page.goto(`/#/${route}`);
  const warning = page.getByRole('dialog').filter({ hasText: 'authorized use only' });
  if (await warning.isVisible()) await warning.getByRole('button', { name: 'Close' }).click();
}

const loanRows = (page: Page) => page.locator('mifosx-loans .list-row');

test('renders the first usable loan rows while later pages are delayed', async ({ page }) => {
  const { requests, handlers } = await prepare(page, 45000);
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  handlers.beforeLoans = async (_route, offset) => {
    if (offset > 0) await pending;
    return false;
  };

  const start = performance.now();
  await open(page, 'loans');
  try {
    await expect(loanRows(page).first()).toBeVisible();
    test
      .info()
      .annotations.push({ type: 'first usable rows', description: `${Math.round(performance.now() - start)} ms` });
    await expect(loanRows(page)).toHaveCount(40);
    await expect(page.locator('mifosx-loans .count-badge')).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: 'Loading additional loans' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Synthetic Borrower 1', exact: true })).toHaveAttribute(
      'href',
      /clients\/1\/general/
    );
    await expect(page.getByRole('link', { name: 'Synthetic Group', exact: true })).toHaveAttribute(
      'href',
      /groups\/99\/general/
    );
  } finally {
    release();
  }
  await expect(loanRows(page)).toHaveCount(50);
  expect(requests).toEqual([
    { offset: 0, limit: 50, order: 'id' },
    { offset: 50, limit: 500, order: 'id' }
  ]);
});

test('uses native offsets and totals for the unfiltered all-status listing', async ({ page }) => {
  const { requests } = await prepare(page);
  await open(page, 'loans');
  await expect(loanRows(page)).toHaveCount(50);
  requests.length = 0;
  await page.getByRole('switch', { name: 'Show Closed Accounts' }).click();
  await expect(page.locator('.count-badge')).toHaveText('120 loans');
  await expect(loanRows(page).nth(4)).toContainText('Synthetic Borrower 5');
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(loanRows(page).first()).toContainText('Synthetic Borrower 51');
  expect(requests).toEqual([
    { offset: 0, limit: 50, order: 'id' },
    { offset: 50, limit: 50, order: 'id' }
  ]);
  await page.getByRole('button', { name: 'Last page' }).click();
  await expect(loanRows(page)).toHaveCount(20);
  await expect(loanRows(page).first()).toContainText('Synthetic Borrower 101');
});

test('does not label stale rows as the pending or failed native page', async ({ page }) => {
  const { handlers } = await prepare(page);
  await open(page, 'loans');
  await expect(loanRows(page)).toHaveCount(50);
  await page.getByRole('switch', { name: 'Show Closed Accounts' }).click();
  const pageLabel = page.locator('mifosx-loans .page-info');
  await expect(pageLabel).toHaveText('Page 1 of 3');
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  handlers.beforeLoans = async (route, offset) => {
    if (offset !== 50) return false;
    await pending;
    await route.fulfill({ status: 503, json: {} });
    return true;
  };

  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.locator('mifosx-loans mifosx-page-loader')).toBeVisible();
  await expect(pageLabel).toBeHidden();
  await expect(loanRows(page)).toHaveCount(0);
  release();

  const retry = page.getByRole('button', { name: 'Retry' });
  await expect(retry).toBeVisible();
  await expect(pageLabel).toBeHidden();
  await expect(loanRows(page)).toHaveCount(0);

  handlers.beforeLoans = async () => false;
  await retry.click();
  await expect(pageLabel).toHaveText('Page 2 of 3');
  await expect(loanRows(page).first()).toContainText('Synthetic Borrower 51');
});

test('applies the latest search and preserves exact office and product matching', async ({ page }) => {
  const { handlers } = await prepare(page, 1800);
  await open(page, 'loans');
  await expect(loanRows(page)).toHaveCount(50);
  const search = page.locator('mifosx-loans input').first();
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  let delayed = false;
  handlers.beforeLoans = async (route, offset) => {
    if (!delayed && offset > 0) {
      delayed = true;
      await pending;
      await route.abort().catch(() => {});
      return true;
    }
    return false;
  };
  const oldRequest = page.waitForRequest((request) => request.url().includes('/loans?offset=550'));
  await search.fill('Synthetic Borrower 1247');
  await oldRequest;
  try {
    await search.fill('Synthetic Borrower 23');
    await expect(loanRows(page).first()).toContainText('Synthetic Borrower 23');
  } finally {
    release();
  }
  await expect(loanRows(page).filter({ hasText: 'Synthetic Borrower 1247' })).toHaveCount(0);
  await search.fill('');
  await expect(loanRows(page)).toHaveCount(50);
  const office = page.locator('.filter-panel mat-select').first();
  const product = page.locator('.filter-panel mat-select').nth(1);
  await office.click();
  await page.getByRole('option', { name: 'Synthetic Office 1' }).click();
  await product.click();
  await page.getByRole('option', { name: 'Synthetic Product 2' }).click();
  await expect(page.locator('mifosx-loans .empty-state')).toBeVisible();
  await product.click();
  await page.getByRole('option', { name: 'Synthetic Product 1' }).click();
  await expect(loanRows(page).first()).toContainText('Synthetic Borrower 2');
});

test('waits for a search before it loads loans and clients when preloading is off', async ({ page }) => {
  // The Docker image writes the settings into env.js as strings.
  const { requests, clientRequests } = await prepare(page, 1800, false, 'en-US', {
    preloadLoans: 'false',
    preloadClients: 'false'
  });
  await open(page, 'loans');
  const loanSearch = page.locator('mifosx-loans input').first();
  await expect(loanSearch).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(requests).toHaveLength(0);
  await expect(loanRows(page)).toHaveCount(0);
  await expect(page.locator('mifosx-loans .empty-state')).toBeHidden();
  const hint = page.locator('mifosx-loans .query-hint');
  await expect(hint).toBeVisible();
  await expect(hint).toHaveText('Search or set a filter to see loans');

  await loanSearch.fill('Synthetic Borrower 1247');
  await expect(loanRows(page)).toHaveCount(1);
  await expect(loanRows(page).first()).toContainText('Synthetic Borrower 1247');
  expect(requests.length).toBeGreaterThan(0);
  await expect(hint).toBeHidden();

  await open(page, 'clients');
  const clientSearch = page.locator('mifosx-clients input').first();
  await expect(clientSearch).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(clientRequests).toHaveLength(0);
  const clientHint = page.locator('mifosx-clients .query-hint');
  await expect(clientHint).toBeVisible();
  await expect(clientHint).toHaveText('Search or select a status to see clients');

  await clientSearch.fill('Synthetic Client 7');
  await expect(page.locator('mifosx-clients .list-row')).toHaveCount(1);
  await expect(clientHint).toBeHidden();
  expect(clientRequests).toHaveLength(1);
  expect(clientRequests[0].request.text).toBe('Synthetic Client 7');
});

test('starts the loan and client search only after 3 characters', async ({ page }) => {
  const { requests, clientRequests } = await prepare(page);
  await open(page, 'loans');
  await expect(loanRows(page)).toHaveCount(50);
  const loanRequests = requests.length;
  const loanSearch = page.locator('mifosx-loans input').first();
  await loanSearch.fill('zz');
  await expect(page.locator('mifosx-loans .search-hint')).toHaveText('Type at least 3 characters to search');
  await loggedSleep(500, 'Let the 200 ms loan search debounce pass, to show that 2 characters do not filter');
  await expect(loanRows(page)).toHaveCount(50);
  expect(requests).toHaveLength(loanRequests);
  await loanSearch.fill('Synthetic Borrower 117');
  await expect(loanRows(page)).toHaveCount(1);
  await expect(page.locator('mifosx-loans .search-hint')).toHaveCount(0);

  await open(page, 'clients');
  const clientRows = page.locator('mifosx-clients .list-row');
  await expect(clientRows).toHaveCount(50);
  clientRequests.length = 0;
  const clientSearch = page.locator('mifosx-clients .search input');
  await clientSearch.fill('Sy');
  await clientSearch.press('Enter');
  await expect(page.locator('mifosx-clients .search-hint')).toHaveText('Type at least 3 characters to search');
  await loggedSleep(800, 'Let the 500 ms client search debounce pass, to show that 2 characters send no request');
  expect(clientRequests).toHaveLength(0);
  await expect(clientRows).toHaveCount(50);
  await clientSearch.fill('Synthetic Client 7');
  await expect(clientRows).toHaveCount(1);
  expect(clientRequests.map((request) => request.request.text)).toEqual(['Synthetic Client 7']);
});

test('keeps customer pagination and uses the exact pending bucket with 43 bounded requests', async ({ page }) => {
  const { clientRequests } = await prepare(page);
  await open(page, 'clients');
  const rows = page.locator('mifosx-clients .list-row');
  await expect(rows).toHaveCount(50);
  expect(clientRequests).toHaveLength(1);
  expect(clientRequests[0].size).toBe(50);
  clientRequests.length = 0;
  await page.getByRole('combobox', { name: 'Status' }).click();
  await page.getByRole('option', { name: 'Pending', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('mifosx-clients .count-badge')).toContainText('14,232');
  expect(clientRequests).toHaveLength(43);
  expect(clientRequests.every((request) => request.size === 1000)).toBe(true);
  await expect(rows.nth(1)).toContainText('Synthetic Client 4');
});

test('distinguishes initial and additional failures and can retry', async ({ page }) => {
  const { handlers } = await prepare(page);
  let failAt = 0;
  handlers.beforeLoans = async (route, offset) => {
    if (offset !== failAt) return false;
    await route.fulfill({ status: 503, json: {} });
    return true;
  };
  await open(page, 'loans');
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  await expect(page.locator('mifosx-loans .empty-state')).toBeHidden();
  failAt = 50;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText(/results are incomplete/i)).toBeVisible();
  await expect(loanRows(page)).toHaveCount(40);
  await expect(page.getByRole('button', { name: 'Export' })).toBeDisabled();
  failAt = -1;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(loanRows(page)).toHaveCount(50);
});

test('batches visible datatable IDs and reports a truncated custom lookup', async ({ page }) => {
  const { datatableRequests, handlers } = await prepare(page, 120, true);
  let blocked = true;
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  handlers.beforeDatatable = async (route) => {
    if (!blocked) return false;
    await pending;
    await route.fulfill({ json: { content: [], total: 20001 } });
    return true;
  };
  await open(page, 'loans');
  try {
    await expect(loanRows(page)).toHaveCount(50);
    await expect.poll(() => datatableRequests.length).toBe(1);
    expect(datatableRequests[0]).toHaveLength(50);
    expect(datatableRequests[0]).not.toContain(5);
  } finally {
    release();
  }
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  blocked = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(loanRows(page).first()).toContainText('Original flag');
});

test('exports all matching loans, preserves global sort and refuses a partial workbook', async ({ page }) => {
  const { handlers } = await prepare(page, 600);
  await open(page, 'loans');
  await expect(loanRows(page)).toHaveCount(50);
  handlers.beforeLoans = async (route, offset, limit) => {
    if (offset !== 500 || limit !== 500) return false;
    await route.fulfill({ status: 503, json: {} });
    return true;
  };
  const exportButton = page.getByRole('button', { name: 'Export' });
  const downloads: string[] = [];
  page.on('download', (download) => downloads.push(download.suggestedFilename()));
  await exportButton.click();
  await expect(page.getByText('Loans could not be exported. Try again.')).toBeVisible();
  expect(downloads).toHaveLength(0);

  handlers.beforeLoans = async () => false;
  const sort = page.getByRole('button', { name: 'Loan Account' });
  await sort.click();
  await expect(loanRows(page)).toHaveCount(50);
  await sort.click();
  await expect(loanRows(page).first()).toContainText('Synthetic Borrower 599');
  const download = page.waitForEvent('download');
  await exportButton.click();
  const workbook = new Workbook();
  await workbook.xlsx.readFile((await (await download).path())!);
  const sheet = workbook.getWorksheet('Loans')!;
  expect(sheet.rowCount).toBe(481);
  expect(sheet.getCell('A2').value).toBe('Synthetic Borrower 599');
  expect(sheet.getCell('A481').value).toBe('Synthetic Borrower 1');
});

test('scopes a global custom sort to batches of authorized loans', async ({ page }) => {
  const { datatableRequests } = await prepare(page, 600, true);
  await open(page, 'loans');
  await expect(loanRows(page).first()).toContainText('Original flag');
  datatableRequests.length = 0;
  const sort = page.getByRole('button', { name: 'Note', exact: true });
  await sort.click();
  await expect(page.locator('mifosx-loans .count-badge')).toContainText('480');
  expect(datatableRequests.map((ids) => ids.length)).toEqual([
    200,
    200,
    200
  ]);
  expect(new Set(datatableRequests.flat()).size).toBe(600);
  await sort.click();
  await expect(loanRows(page).first()).toContainText('Original flag');
});

test('exports the current native portfolio and fills custom cells only for uncovered loan IDs', async ({ page }) => {
  const { requests, datatableRequests, handlers } = await prepare(page, 120, true);
  await open(page, 'loans');
  await expect(loanRows(page).first()).toContainText('Original flag');
  const sort = page.getByRole('button', { name: 'Note', exact: true });
  await sort.click();
  await expect(page.locator('mifosx-loans .count-badge')).toContainText('96');
  await sort.click();
  await expect(loanRows(page).first()).toContainText('Original flag');
  await sort.click();
  await expect(sort).not.toHaveClass(/\bactive\b/);

  // Simulate a same-count change, so a count comparison cannot validate the old prefix.
  handlers.beforeLoans = async (route, offset, limit) => {
    const pageItems = Array.from({ length: Math.min(limit, 120 - offset) }, (_, index) => {
      const id = offset + index + 1;
      return loanFixture(id === 120 ? 121 : id);
    });
    await route.fulfill({ json: { pageItems, totalFilteredRecords: 120 } });
    return true;
  };
  handlers.beforeDatatable = async (route) => {
    await route.fulfill({ json: { content: [{ loan_id: 121, note: 'New loan flag' }], total: 1 } });
    return true;
  };
  datatableRequests.length = 0;

  await page.getByRole('switch', { name: 'Show Closed Accounts' }).click();
  await expect(page.locator('mifosx-loans .count-badge')).toContainText('120');
  requests.length = 0;
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  const workbook = new Workbook();
  await workbook.xlsx.readFile((await (await download).path())!);
  const sheet = workbook.getWorksheet('Loans')!;
  expect(sheet.rowCount).toBe(121);
  expect(sheet.getCell('A121').value).toBe('Synthetic Borrower 121');
  expect(sheet.getCell('C121').value).toBe('New loan flag');
  expect(requests).toEqual([{ offset: 0, limit: 500, order: 'id' }]);
  expect(datatableRequests).toEqual([[121]]);

  await page.getByRole('button', { name: 'Last page' }).click();
  const row = loanRows(page).filter({ hasText: 'Synthetic Borrower 121' });
  await expect(row).toContainText('New loan flag');
  expect(datatableRequests).toEqual([
    [121],
    [121]
  ]);
});

test('shows localized progressive feedback in the dark theme on mobile', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 840 });
  await page.addInitScript(() => localStorage.setItem('mifosXThemeDarkEnabled', 'true'));
  const { handlers } = await prepare(page, 120, false, 'es-MX');
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  handlers.beforeLoans = async (_route, offset) => {
    if (offset > 0) await pending;
    return false;
  };
  await open(page, 'loans');
  try {
    await expect(page.locator('body')).toHaveClass(/\bdark-theme\b/);
    await expect(loanRows(page).first()).toBeVisible();
    await expect(page.getByText('Cargando más créditos…')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('mobile-es-MX-dark.png') });
  } finally {
    release();
  }
  await expect(loanRows(page)).toHaveCount(50);
});

/** WEB-1556: every Fineract loan status, as the loans API returns it. */
const fineractLoanStatuses = [
  {
    id: 100,
    code: 'loanStatusType.submitted.and.pending.approval',
    value: 'Submitted and pending approval',
    pendingApproval: true
  },
  { id: 200, code: 'loanStatusType.approved', value: 'Approved', waitingForDisbursal: true },
  { id: 300, code: 'loanStatusType.active', value: 'Active', active: true },
  { id: 303, code: 'loanStatusType.transfer.in.progress', value: 'Transfer in progress' },
  { id: 304, code: 'loanStatusType.transfer.on.hold', value: 'Transfer on hold' },
  { id: 700, code: 'loanStatusType.overpaid', value: 'Overpaid', overpaid: true },
  { id: 400, code: 'loanStatusType.withdrawn.by.client', value: 'Withdrawn by applicant' },
  { id: 500, code: 'loanStatusType.rejected', value: 'Rejected', rejected: true },
  { id: 600, code: 'loanStatusType.closed.obligations.met', value: 'Closed (obligations met)', closed: true },
  { id: 601, code: 'loanStatusType.closed.written.off', value: 'Closed (written off)', closed: true },
  {
    id: 602,
    code: 'loanStatusType.closed.reschedule.outstanding.amount',
    value: 'Closed (rescheduled)',
    closed: true
  }
];

function statusLabels(locale: string): string[] {
  const { status } = JSON.parse(
    readFileSync(join(__dirname, '../../src/assets/translations', `${locale}.json`), 'utf8')
  ).labels;
  return fineractLoanStatuses.map(({ value }) => status[value]);
}

test('WEB-1556 localizes loan status pills and tooltips while filtering on Fineract statuses', async ({
  page
}, testInfo) => {
  await prepare(page, fineractLoanStatuses.length, false, 'es-MX', {}, fineractLoanStatuses);
  await open(page, 'loans');
  const spanish = statusLabels('es-MX');
  const pills = page.locator('mifosx-loans .list-row .status-pill');

  // Withdrawn, rejected and closed loans stay hidden by their Fineract status, not by label text.
  await expect(loanRows(page)).toHaveCount(6);
  await expect(pills.locator('.label')).toHaveText(spanish.slice(0, 6));
  for (const [
    index,
    label
  ] of spanish.slice(0, 6).entries()) {
    await expect(pills.nth(index)).toHaveAttribute('title', label);
  }
  await expect(pills.nth(0)).toHaveClass(/\bpending\b/);
  await expect(pills.nth(2)).toHaveClass(/\bactive\b/);
  await expect(pills.nth(5)).toHaveClass(/\bpending\b/);
  await expect(page.locator('mifosx-loans .list')).not.toContainText(/Submitted and pending approval|labels\./);
  await page.screenshot({ path: testInfo.outputPath('loans-es-MX.png'), fullPage: true });

  await page.getByRole('switch', { name: 'Mostrar Cuentas Cerradas' }).click();
  await expect(loanRows(page)).toHaveCount(fineractLoanStatuses.length);
  await expect(pills.locator('.label')).toHaveText(spanish);
  await expect(pills.nth(8)).toHaveText('Cerrado (obligaciones cumplidas)');
  await expect(pills.nth(9)).toHaveText('Cerrado (castigado)');
  await page.screenshot({ path: testInfo.outputPath('loans-es-MX-closed.png'), fullPage: true });

  await page.locator('.white-text-language mat-select').click();
  await page.getByRole('option', { name: /^English/ }).click();
  await expect(pills.locator('.label')).toHaveText(statusLabels('en-US'));
  await expect(pills.first()).toHaveAttribute('title', 'Submitted and pending approval');
});

test('WEB-1556 exports the localized loan statuses', async ({ page }) => {
  await prepare(page, fineractLoanStatuses.length, false, 'es-MX', {}, fineractLoanStatuses);
  await open(page, 'loans');
  await page.getByRole('switch', { name: 'Mostrar Cuentas Cerradas' }).click();
  await expect(loanRows(page)).toHaveCount(fineractLoanStatuses.length);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar' }).click();
  const workbook = new Workbook();
  await workbook.xlsx.readFile((await (await download).path())!);
  const sheet = workbook.getWorksheet('Loans')!;
  expect(sheet.getCell('B1').value).toBe('Estado');
  expect(fineractLoanStatuses.map((_, index) => sheet.getCell(`B${index + 2}`).value)).toEqual(statusLabels('es-MX'));
});
