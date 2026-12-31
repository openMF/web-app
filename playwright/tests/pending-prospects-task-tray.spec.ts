/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Page, Request, test } from '@playwright/test';
import { join } from 'node:path';

const taskTray = '/#/checker-inbox-and-tasks';
const prospectTable = (page: Page) => page.locator('mifosx-pending-prospects');
const prospects = Array.from({ length: 12 }, (_, index) => ({
  prospectId: index + 1,
  displayName: `Synthetic Prospect ${String(index + 1).padStart(2, '0')}`,
  externalRef: `P-${index + 1}`,
  officeId: 1,
  clientId: index === 0 ? null : index + 10,
  registrationStatus: index < 2 ? 'PENDING' : 'IN_PROGRESS',
  createdAt: index < 2 ? '2026-01-10T19:00:00Z' : '2026-02-10T00:00:00Z',
  lastUpdatedAt: '2026-02-11T12:00:00Z',
  currentStage: index === 0 ? 'KYC_LEVEL_1' : 'UNKNOWN',
  lastCompletedStage: index === 0 ? 'COMMERCIAL_REGISTRATION' : 'UNKNOWN',
  stoppedAtStage: index === 0 ? 'KYC_LEVEL_1' : null,
  pendingCreditCount: index === 0 ? 0 : null
}));

// All Fineract traffic is mocked. Requests and Pending Prospects use independent fixtures.
async function mockTaskTray(page: Page) {
  const stub = { response: 'populated', prospectReads: [] as Request[], writes: [] as string[] };
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        base64EncodedAuthenticationKey: 'synthetic-key',
        permissions: ['ALL_FUNCTIONS_READ'],
        roles: [],
        userId: 1690,
        username: 'Synthetic reviewer',
        officeId: 1,
        officeName: 'Synthetic office',
        shouldRenewPassword: false
      })
    );
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXTenantIdentifier', 'synthetic');
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
    localStorage.setItem('mifosXServerDate', '2026-02-11');
  });
  await page.route('**/assets/env.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'window.env = { productionModeEnableRBAC: true, httpCacheEnabled: true };'
    })
  );
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const { pathname, searchParams } = new URL(request.url());
    if (request.method() !== 'GET') {
      stub.writes.push(`${request.method()} ${pathname}`);
      return route.fulfill({ status: 403, json: {} });
    }
    if (pathname.endsWith('/api/v2/prospects')) {
      stub.prospectReads.push(request);
      if (stub.response === 'malformed') return route.fulfill({ json: { pageItems: [] } });
      if (stub.response === 'unavailable') return route.fulfill({ status: 404, json: {} });
      const status = searchParams.get('registrationStatus');
      const from = searchParams.get('createdFrom');
      const to = searchParams.get('createdTo');
      const offset = Number(searchParams.get('offset'));
      const limit = Number(searchParams.get('limit'));
      const rows =
        stub.response === 'empty'
          ? []
          : prospects.filter((row) => {
              const created = row.createdAt.slice(0, 10);
              return (
                (!status || row.registrationStatus === status) && (!from || created >= from) && (!to || created <= to)
              );
            });
      if (searchParams.get('orderBy') === 'displayName' && searchParams.get('sortOrder') === 'DESC') rows.reverse();
      return route.fulfill({
        json: { totalFilteredRecords: rows.length, pageItems: rows.slice(offset, offset + limit) }
      });
    }
    if (pathname.endsWith('/api/v2/credit-applications')) {
      return route.fulfill({
        json: {
          totalFilteredRecords: 1,
          pageItems: [
            {
              loanId: 101,
              accountNo: '000000101',
              clientName: 'Synthetic Loan Applicant',
              productName: 'Standard Loan',
              amount: '1000.00',
              currencyCode: 'USD',
              status: { id: 100, value: 'Submitted and pending approval' }
            }
          ]
        }
      });
    }
    if (pathname.endsWith('/offices')) return route.fulfill({ json: [{ id: 1, name: 'Synthetic office' }] });
    if (pathname.includes('/businessdate'))
      return route.fulfill({ json: { date: [
            2026,
            2,
            11
          ] } });
    if (pathname.includes('/configurations')) return route.fulfill({ json: { enabled: false } });
    if (pathname.includes('/actuator/')) return route.fulfill({ json: { status: 'UP' } });
    return route.fulfill({ json: [] });
  });
  return stub;
}

async function capture(page: Page, name: string) {
  const directory = process.env.WEB1690_EVIDENCE_DIR;
  if (directory) await page.screenshot({ path: join(directory, `${name}.png`), fullPage: true });
}

test('mocked API: Requests still loads, then Pending Prospects filters, sorts and pages its own results', async ({
  page
}) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  const stub = await mockTaskTray(page);
  await page.goto(taskTray);
  await page.getByRole('link', { name: /^Requests/ }).click();
  await expect(
    page.getByRole('region', { name: 'Credit Applications' }).getByText('Synthetic Loan Applicant', { exact: true })
  ).toBeVisible();
  expect(stub.prospectReads).toHaveLength(0);

  await page.getByRole('link', { name: 'Pending Prospects', exact: true }).click();
  const tray = prospectTable(page);
  const rows = tray.locator('tbody tr');
  const range = tray.locator('.mat-mdc-paginator-range-label');
  await expect(rows).toHaveCount(10);
  await expect(tray.getByRole('columnheader')).toHaveCount(9);
  await expect(range).toHaveText(/1\s*[–-]\s*10 of 12/);
  const firstRequest = stub.prospectReads[0];
  expect(firstRequest.headers()['fineract-platform-tenantid']).toBe('synthetic');
  expect(firstRequest.headers()['authorization']).toBe('Basic synthetic-key');
  expect(Object.fromEntries(new URL(firstRequest.url()).searchParams)).toEqual({
    offset: '0',
    limit: '10',
    orderBy: 'lastUpdatedAt',
    sortOrder: 'DESC'
  });
  await expect(tray.getByRole('textbox', { name: 'From Date' })).toHaveValue('');
  await expect(tray.getByRole('textbox', { name: 'To Date' })).toHaveValue('');
  await expect(tray.getByRole('combobox', { name: 'Registration Status' })).toContainText('All');
  const firstRow = rows.filter({ hasText: 'Synthetic Prospect 01' });
  await expect(firstRow.getByRole('button')).toHaveCount(0);
  await expect(firstRow.getByRole('cell', { name: '0', exact: true })).toBeVisible();
  await expect(firstRow.getByRole('cell', { name: 'KYC Level 1', exact: true })).toHaveCount(2);
  await expect(rows.filter({ hasText: 'Synthetic Prospect 02' }).getByRole('cell', { name: '—' })).toBeVisible();
  await capture(page, 'populated');

  await tray.getByRole('button', { name: 'Next page' }).click();
  await expect(range).toHaveText(/11\s*[–-]\s*12 of 12/);
  await expect(rows).toHaveCount(2);
  expect(new URL(stub.prospectReads.at(-1)!.url()).searchParams.get('offset')).toBe('10');

  await tray.getByRole('combobox', { name: 'Registration Status' }).click();
  await page.getByRole('option', { name: 'Pending', exact: true }).click();
  await tray.getByRole('textbox', { name: 'From Date' }).fill('10 January 2026');
  await tray.getByRole('textbox', { name: 'To Date' }).fill('10 January 2026');
  await tray.getByRole('button', { name: 'Advanced Search' }).click();
  await expect(range).toHaveText(/1\s*[–-]\s*2 of 2/);
  await expect(rows).toHaveCount(2);
  expect(Object.fromEntries(new URL(stub.prospectReads.at(-1)!.url()).searchParams)).toMatchObject({
    registrationStatus: 'PENDING',
    createdFrom: '2026-01-10',
    createdTo: '2026-01-10',
    offset: '0'
  });
  await capture(page, 'filtered');

  await tray.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(range).toHaveText(/1\s*[–-]\s*10 of 12/);
  await expect(rows).toHaveCount(10);
  await tray.getByRole('button', { name: 'Prospect', exact: true }).click();
  await tray.getByRole('button', { name: 'Prospect', exact: true }).click();
  await expect(rows.first()).toContainText('Synthetic Prospect 12');
  expect(Object.fromEntries(new URL(stub.prospectReads.at(-1)!.url()).searchParams)).toEqual({
    offset: '0',
    limit: '10',
    orderBy: 'displayName',
    sortOrder: 'DESC'
  });
  expect(stub.writes).toEqual([]);
});

test('mocked API: an empty page is distinct from an unavailable endpoint and a retry reads fresh data', async ({
  page
}) => {
  const stub = await mockTaskTray(page);
  stub.response = 'empty';
  await page.goto(`${taskTray}/pending-prospects`);
  const tray = prospectTable(page);
  const emptyMessage = tray.getByRole('status').filter({ hasText: 'No pending prospects found' });
  await expect(emptyMessage).toBeVisible();
  await expect(tray.locator('.mat-mdc-paginator-range-label')).toHaveText('0 of 0');

  stub.response = 'unavailable';
  await tray.getByRole('button', { name: 'Advanced Search' }).click();
  await expect(tray.getByRole('alert')).toContainText('Prospect search is currently unavailable.');
  await expect(emptyMessage).toHaveCount(0);

  stub.response = 'populated';
  await tray.getByRole('button', { name: 'Retry' }).click();
  await expect(tray.getByText('Synthetic Prospect 01', { exact: true })).toBeVisible();
  expect(stub.prospectReads).toHaveLength(3);
});

test('mocked API: malformed HTTP 200 is reported instead of showing the empty state', async ({ page }) => {
  const stub = await mockTaskTray(page);
  stub.response = 'malformed';
  await page.goto(`${taskTray}/pending-prospects`);
  const tray = prospectTable(page);
  await expect(tray.locator('.alert')).toBeVisible();
  await expect(tray.getByText('Loading pending prospects', { exact: true })).toBeHidden();
  await capture(page, 'malformed-response');
  await expect(tray.getByRole('alert')).toContainText('The server returned an invalid prospect response.');
  await expect(tray.getByText(/No pending prospects found/)).toHaveCount(0);
  await expect(tray.locator('mat-paginator')).toHaveCount(0);
});

for (const width of [
  390,
  768
]) {
  test(`mocked API: dark layout and page-size changes at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const stub = await mockTaskTray(page);
    await page.addInitScript(() => localStorage.setItem('mifosXThemeDarkEnabled', 'true'));
    await page.goto(`${taskTray}/pending-prospects`);
    const tray = prospectTable(page);
    await expect(page.locator('.dark-theme').first()).toBeAttached();
    const region = tray.getByRole('region', { name: 'Pending Prospects' });
    await region.focus();
    await expect(region).toBeFocused();
    const search = tray.getByRole('button', { name: 'Advanced Search' });
    await search.scrollIntoViewIfNeeded();
    await expect(search).toBeInViewport();
    const paginator = tray.locator('mat-paginator');
    await paginator.getByRole('button', { name: 'Next page' }).click();
    await expect(paginator).toContainText(/11\s*[–-]\s*12 of 12/);
    await paginator.getByRole('combobox').press('Enter');
    await page.getByRole('option', { name: '25', exact: true }).click();
    await expect(paginator).toContainText(/1\s*[–-]\s*12 of 12/);
    expect(Object.fromEntries(new URL(stub.prospectReads.at(-1)!.url()).searchParams)).toMatchObject({
      offset: '0',
      limit: '25'
    });
    await capture(page, `populated-dark-${width}`);
  });
}
