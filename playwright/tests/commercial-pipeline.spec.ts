/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { test as base, expect, Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
interface PendingProspect {
  prospectId: number;
  displayName: string;
  externalRef: string;
  clientId: number;
  officeId: number;
  registrationStatus: string;
  currentStage: string;
  lastCompletedStage: string;
  stoppedAtStage: string;
  createdAt: string;
  lastUpdatedAt: string;
}

const test = base.extend<{ prospectPermissions: string[] }>({ prospectPermissions: [
    ['ALL_FUNCTIONS'],
    { option: true }
  ] });
let rows: PendingProspect[];
let queries: URL[];
let writes: string[];
let failures: boolean;
let malformed: boolean;
let emptyWithPositiveTotal: boolean;
const evidence = '../WEB-1479-evidence';

function synthetic(id: number): PendingProspect {
  return {
    prospectId: id,
    displayName: `Synthetic Prospect ${String(id).padStart(2, '0')}`,
    externalRef: `S-${id}`,
    clientId: id + 100,
    officeId: id % 2 ? 1 : 2,
    registrationStatus: id === 3 ? 'COMPLETED' : 'IN_PROGRESS',
    currentStage: id % 2 ? 'KYC_LEVEL_1' : 'CREDIT_ANALYSIS',
    lastCompletedStage: 'COMMERCIAL_REGISTRATION',
    stoppedAtStage: id % 3 === 0 ? 'UNKNOWN' : 'KYC_LEVEL_1',
    // Neither of these dates is an authoritative stage-entry timestamp.
    createdAt: '2026-11-01T23:30:00Z',
    lastUpdatedAt: '2026-11-14T00:30:00Z'
  };
}

test.beforeEach(async ({ page, prospectPermissions }) => {
  rows = Array.from({ length: 14 }, (_, index) => synthetic(index + 1));
  queries = [];
  writes = [];
  failures = false;
  malformed = false;
  emptyWithPositiveTotal = false;
  await page.addInitScript((permissions) => {
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        base64EncodedAuthenticationKey: 'synthetic-key',
        permissions,
        roles: [],
        userId: 1479,
        username: 'Synthetic reviewer',
        officeId: 1,
        officeName: 'Synthetic Central',
        shouldRenewPassword: false
      })
    );
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
    localStorage.setItem('mifosXServerDate', '2026-11-26');
  }, prospectPermissions);
  await page.route('**/assets/env.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'window.env = { productionModeEnableRBAC: true };'
    })
  );
  // All API requests are mocked. Financial and notification writes are rejected.
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname;
    if (request.method() !== 'GET') {
      writes.push(`${request.method()} ${path}`);
      return route.fulfill({ status: 403, json: { errors: [] } });
    }
    // Older backends: neither the WEB-1670 portfolio nor the WEB-1669 dashboard is deployed.
    if (path.endsWith('/v2/credit-applications/commercial-portfolio')) {
      return route.fulfill({ status: 404, json: { errors: [] } });
    }
    if (path.endsWith('/v2/credit-applications/origination-dashboard')) {
      return route.fulfill({ status: 404, json: { errors: [] } });
    }
    if (path.endsWith('/v2/prospects')) {
      queries.push(url);
      if (failures) return route.fulfill({ status: 503, json: { errors: [] } });
      if (malformed) return route.fulfill({ json: { unexpected: [] } });
      if (emptyWithPositiveTotal) return route.fulfill({ json: { totalFilteredRecords: 2, pageItems: [] } });
      const q = (url.searchParams.get('q') || '').toLowerCase();
      const office = url.searchParams.get('officeId');
      const filtered = rows.filter(
        (row) =>
          (!office || String(row.officeId) === office) &&
          `${row.displayName} ${row.externalRef}`.toLowerCase().includes(q)
      );
      const offset = Number(url.searchParams.get('offset') || 0);
      const limit = Number(url.searchParams.get('limit') || 10);
      return route.fulfill({
        json: { totalFilteredRecords: filtered.length, pageItems: filtered.slice(offset, offset + limit) }
      });
    }
    let data: unknown = [];
    if (path.endsWith('/offices'))
      data = [
        { id: 1, name: 'Synthetic Central' },
        { id: 2, name: 'Synthetic East' }
      ];
    else if (path.includes('/configurations')) data = { value: 0, enabled: true };
    else if (path.includes('/businessdate')) data = { date: [
          2026,
          11,
          26
        ] };
    else if (path.includes('/actuator/')) data = { status: 'UP' };
    else if (/\/(clients|loans|savingsaccounts)$/.test(path)) data = { totalFilteredRecords: 0, pageItems: [] };
    return route.fulfill({ json: data });
  });
});

async function open(page: Page) {
  await page.goto('/#/dashboard');
  await page.getByRole('tab', { name: 'Commercial panel', exact: true }).click();
  await expect(page.locator('mifosx-commercial-panel')).toBeVisible();
}
const panel = (page: Page) => page.locator('mifosx-commercial-panel');

test('keeps both existing dashboard views and lazily loads the commercial view', async ({ page }) => {
  await page.goto('/#/dashboard');
  await expect(page.getByRole('tab', { name: 'Dashboard', exact: true })).toHaveAttribute('aria-selected', 'true');
  expect(queries).toHaveLength(0);
  await page.getByRole('tab', { name: 'Onboarding Board', exact: true }).click();
  await expect(page.locator('mifosx-onboarding-board')).toBeVisible();
  await page.getByRole('tab', { name: 'Commercial panel', exact: true }).click();
  await expect(panel(page).locator('tbody tr')).toHaveCount(10);
  expect(queries[0].searchParams.get('limit')).toBe('10');
  expect(queries[0].searchParams.get('orderBy')).toBe('prospectId');
  expect(writes).toEqual([]);
});

test('renders eight phases, departments and honest unavailable metrics', async ({ page }) => {
  await open(page);
  await expect(panel(page).locator('thead th')).toHaveCount(10);
  await expect(panel(page).locator('.stage-number')).toHaveText([
    '1',
    '2',
    '3',
    '4',
    '5',
    '6',
    '7',
    '8'
  ]);
  await expect(panel(page).locator('thead')).not.toContainText('Recovery');
  await expect(panel(page).locator('.summary-card strong')).toHaveText([
    '—',
    '—',
    '—',
    '—',
    '—'
  ]);
  await expect(panel(page).locator('.summary-grid')).toContainText('Unavailable');
  await expect(panel(page).locator('.stage-marker')).toHaveCount(80);
  await expect(panel(page).locator('.stage-marker').first()).toHaveAccessibleName(/Unknown/);
  await expect(panel(page).locator('.scope-bar')).toContainText('Loaded prospects: 10 · Matching prospects: 14');
  await expect(panel(page).getByRole('button', { name: 'On time · 1–5 days', exact: true })).toBeDisabled();
  await expect(panel(page).locator('.legend')).toContainText('6–10 days');
});

test('searches by q and synchronizes selected summary and attention', async ({ page }) => {
  await open(page);
  await panel(page).getByRole('textbox', { name: 'Search by folio or prospect' }).fill('S-2');
  await expect(panel(page).locator('tbody tr')).toHaveCount(1);
  expect(queries.at(-1)!.searchParams.get('q')).toBe('S-2');
  expect(queries.at(-1)!.searchParams.has('search')).toBe(false);
  await expect(panel(page).locator('.traceability')).toContainText('Synthetic Prospect 02');
  await expect(panel(page).locator('.attention-row')).toHaveCount(1);
  await expect(panel(page).locator('.traceability')).toContainText('COMMERCIAL_REGISTRATION');
  await expect(panel(page).locator('.traceability')).not.toContainText('Missing proof');
});

test('uses actual office IDs and server pagination', async ({ page }) => {
  await open(page);
  await panel(page).getByRole('button', { name: 'Next page' }).click();
  await expect(panel(page).locator('tbody tr')).toHaveCount(4);
  expect(queries.at(-1)!.searchParams.get('offset')).toBe('10');
  await panel(page).getByRole('combobox', { name: 'Branch', exact: true }).click();
  await page.getByRole('option', { name: 'Synthetic East', exact: true }).click();
  await expect(panel(page).locator('tbody tr')).toHaveCount(7);
  expect(queries.at(-1)!.searchParams.get('officeId')).toBe('2');
  expect(queries.at(-1)!.searchParams.get('offset')).toBe('0');
});

test('refresh recovers a removed page and keeps valid pages navigable', async ({ page }) => {
  rows = Array.from({ length: 25 }, (_, index) => synthetic(index + 1));
  await open(page);
  await expect(panel(page).locator('tbody tr')).toHaveCount(10);
  await panel(page).getByRole('button', { name: 'Next page' }).click();
  await expect(panel(page).locator('.prospect-button').first()).toHaveText('Synthetic Prospect 11');
  await panel(page).getByRole('button', { name: 'Next page' }).click();
  await expect(panel(page).locator('tbody tr')).toHaveCount(5);

  rows = rows.slice(0, 19);
  await panel(page).getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(panel(page).locator('tbody tr')).toHaveCount(9);
  expect(queries.slice(-2).map((query) => query.searchParams.get('offset'))).toEqual([
    '20',
    '10'
  ]);
  await expect(panel(page).locator('.scope-bar')).toContainText('Matching prospects: 19');
  await expect(panel(page).getByRole('button', { name: 'Previous page' })).toBeEnabled();
  await expect(panel(page).getByRole('button', { name: 'Next page' })).toBeDisabled();
  await expect(panel(page).locator('.traceability')).toContainText('Synthetic Prospect 11');

  const readsBeforeRefresh = queries.length;
  await panel(page).getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect.poll(() => queries.length).toBe(readsBeforeRefresh + 1);
  await expect(panel(page).locator('.scope-bar')).toContainText('Loaded prospects: 9');
  expect(queries.at(-1)!.searchParams.get('offset')).toBe('10');
});

test('supports keyboard row selection and safe client-note navigation', async ({ page }) => {
  await open(page);
  const button = panel(page).locator('.prospect-button').nth(1);
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(panel(page).locator('.traceability h3')).toContainText('Synthetic Prospect 02');
  await expect(panel(page).getByRole('link', { name: 'View file', exact: true })).toHaveAttribute(
    'href',
    /clients\/102\/general/
  );
  await expect(panel(page).getByRole('link', { name: 'Open client notes', exact: true })).toHaveAttribute(
    'href',
    /clients\/102\/notes/
  );
  expect(writes).toEqual([]);
});

test('shows an empty state without claiming measured zero pipeline metrics', async ({ page }) => {
  rows = [];
  await open(page);
  await expect(panel(page)).toContainText('No prospects match this search.');
  await expect(panel(page).locator('.summary-card strong')).toHaveText([
    '—',
    '—',
    '—',
    '—',
    '—'
  ]);
  await expect(panel(page)).toContainText('Aging could not be assessed.');
});

test('clears stale selection on failure and recovers through Retry', async ({ page }) => {
  await open(page);
  await expect(panel(page).locator('tbody tr')).toHaveCount(10);
  failures = true;
  await panel(page).getByRole('button', { name: 'Refresh', exact: true }).click();
  await expect(panel(page).getByRole('alert')).toContainText('Could not load prospects');
  await expect(panel(page).locator('tbody tr')).toHaveCount(0);
  await expect(panel(page).getByRole('link', { name: 'View file', exact: true })).toHaveCount(0);
  failures = false;
  await panel(page).getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(panel(page).locator('tbody tr')).toHaveCount(10);
});

test('shows an error for an empty first page with a positive total and can retry', async ({ page }) => {
  emptyWithPositiveTotal = true;
  await open(page);
  await expect(panel(page).getByRole('alert')).toBeVisible();
  await expect(panel(page)).not.toContainText('No prospects match this search.');
  await expect(panel(page).locator('tbody tr')).toHaveCount(0);
  emptyWithPositiveTotal = false;
  await panel(page).getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(panel(page).locator('tbody tr')).toHaveCount(10);
  await expect(panel(page).getByRole('alert')).toHaveCount(0);
});

test('rejects malformed success instead of presenting an empty success', async ({ page }) => {
  malformed = true;
  await open(page);
  await expect(panel(page).getByRole('alert')).toBeVisible();
  await expect(panel(page)).not.toContainText('No prospects match this search.');
});

for (const width of [
  390,
  768,
  1280,
  1920
]) {
  for (const dark of [
    false,
    true
  ]) {
    test(`keeps shell contained at ${width}px in ${dark ? 'dark' : 'light'} theme`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 1080 : 2400 });
      await page.addInitScript((dark) => localStorage.setItem('mifosXThemeDarkEnabled', JSON.stringify(dark)), dark);
      await open(page);
      await expect(panel(page).locator('.scope-bar')).toContainText('Loaded prospects: 10');
      if (width === 390) {
        await expect(panel(page).locator('.table-scroll')).toBeHidden();
        await expect(panel(page).locator('.mobile-prospect')).toHaveCount(10);
        await expect(panel(page).locator('.mobile-prospect').first().locator('li')).toHaveCount(8);
      } else {
        await expect(panel(page).locator('.table-scroll')).toBeVisible();
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await expect(page.locator('body')).toHaveClass(new RegExp(`\\b${dark ? 'dark-theme' : 'light-theme'}\\b`));
      await expect(page.locator('body')).not.toHaveClass(new RegExp(`\\b${dark ? 'light-theme' : 'dark-theme'}\\b`));
      await mkdir(evidence, { recursive: true });
      await page.screenshot({ path: `${evidence}/after-${width}-${dark ? 'dark' : 'light'}.png`, fullPage: true });
      await panel(page).locator('.traceability').scrollIntoViewIfNeeded();
      await expect(panel(page).locator('.traceability')).toBeInViewport();
      await page.screenshot({
        path: `${evidence}/after-${width}-${dark ? 'dark' : 'light'}-details.png`,
        fullPage: true
      });
    });
  }
}

test.describe('limited permissions', () => {
  test.use({ prospectPermissions: ['READ_PROSPECT'] });
  test('preserves prospect access without exposing client or note links', async ({ page }) => {
    await open(page);
    await expect(panel(page).locator('tbody tr')).toHaveCount(10);
    await expect(panel(page).getByRole('link', { name: 'View file', exact: true })).toHaveCount(0);
    await expect(panel(page).getByRole('link', { name: 'Open client notes', exact: true })).toHaveCount(0);
  });
});

test.describe('no prospect permission', () => {
  test.use({ prospectPermissions: ['READ_CLIENT'] });
  test('does not issue a prospect request', async ({ page }) => {
    await open(page);
    await expect(panel(page)).toContainText('You do not have permission');
    expect(queries).toEqual([]);
  });
});

const stageCodes = [
  'ONBOARDING',
  'COMPLIANCE',
  'PARAMETRIC_SCORE',
  'FILE_INTEGRATION',
  'CREDIT_ANALYSIS',
  'APPROVAL',
  'LEGAL_INSTRUMENTATION',
  'DISBURSEMENT',
  'RECOVERY'
];

test.describe('WEB-1669 portfolio data', () => {
  test.use({ prospectPermissions: [
      'READ_LOAN',
      'READ_CLIENT'
    ] });

  test('renders the backend cohort and keeps filters, paging, and selected board together', async ({ page }) => {
    const requests: URL[] = [];
    const entries = Array.from({ length: 11 }, (_, index) => ({
      creditApplicationId: index + 1,
      clientId: index + 100,
      applicationId: `SOL-${index + 1}`,
      customerName: `Application ${index + 1}`,
      officeId: 2,
      productId: 3,
      currentStage: 'COMPLIANCE',
      currentStageStatus: 'CURRENT',
      customerProfile: 'LEGAL_ENTITY',
      daysSinceLastAction: 21 - index,
      lastActionOn: '2026-11-01T00:00:00Z',
      trafficLight: 'RED',
      scoreOutcome: 'PRE_APPROVED',
      responsibleStaffName: 'Synthetic Executive'
    }));
    let error = false;
    await page.route('**/loanproducts*', (route) => route.fulfill({ json: [{ id: 3, name: 'Credit product' }] }));
    await page.route('**/v2/credit-applications/origination-dashboard?*', (route) => {
      const url = new URL(route.request().url());
      requests.push(url);
      if (error) return route.fulfill({ status: 503, json: { errors: [] } });
      const offset = Number(url.searchParams.get('offset'));
      const limit = Number(url.searchParams.get('limit'));
      const officeId = Number(url.searchParams.get('officeId')) || null;
      const productId = Number(url.searchParams.get('productId')) || null;
      const customerProfile = url.searchParams.get('customerProfile');
      const filtered = officeId || productId || customerProfile ? entries.slice(0, 1) : entries;
      const total = filtered.length;
      return route.fulfill({
        json: {
          officeId,
          productId,
          customerProfile,
          inactiveThresholdDays: 10,
          crmSync: { status: 'AVAILABLE' },
          summary: {
            activeApplications: total + 2,
            stalledRedApplications: total,
            inactivityRule: { thresholdDays: 10, withinThreshold: 2, measured: total + 2 },
            scoreDistribution: { preApproved: total, humanReview: 1, rejected: 0, notFinalized: 1 }
          },
          stages: stageCodes.map((code) => ({
            code,
            applicationCount: code === 'COMPLIANCE' ? total : 0,
            stalledOrangeApplicationCount: 0,
            stalledRedApplicationCount: code === 'COMPLIANCE' ? total : 0
          })),
          stalledApplications: { pageItems: filtered.slice(offset, offset + limit), totalFilteredRecords: total }
        }
      });
    });
    await page.route('**/v2/credit-applications/*/origination-board', (route) => {
      const id = Number(new URL(route.request().url()).pathname.split('/').at(-2));
      return route.fulfill({
        json: {
          creditApplicationId: id,
          stages: stageCodes.map((code, index) => ({
            code,
            status: index === 0 ? 'COMPLETED' : index === 1 ? 'CURRENT' : 'PENDING',
            ...(index === 1
              ? {
                  details: { source: 'TWENTY_CRM', sourceStatus: 'Under verification', reason: 'Awaiting verification' }
                }
              : {})
          })),
          parametricScore: { state: 'FINALIZED', finalScore: 84, outcome: 'PRE_APPROVED' },
          humanDecisions: [
            {
              type: 'BUREAU_AUTHORIZATION',
              decision: 'Authorized',
              responsibleUser: 'Synthetic Reviewer',
              decidedAt: '2026-11-04T00:00:00Z'
            }
          ]
        }
      });
    });
    await open(page);
    const portfolio = page.locator('mifosx-commercial-portfolio');
    await expect(portfolio.getByRole('heading', { name: 'Applications inactive for more than 10 days' })).toBeVisible();
    await expect(portfolio.getByRole('textbox', { name: 'Search by application ID or customer' })).toHaveCount(0);
    await expect(portfolio.getByRole('combobox', { name: 'Executive', exact: true })).toHaveCount(0);
    await expect(portfolio.locator('.summary-grid strong')).toHaveText([
      '13',
      '11',
      'Unavailable',
      'Unavailable',
      '15.4%',
      'Unavailable'
    ]);
    await expect(portfolio.locator('.funnel > li')).toHaveCount(8);
    await expect(portfolio.locator('.funnel > li').nth(1)).toContainText('Applications · 11');
    await expect(portfolio.locator('.score-distribution dd')).toHaveText([
      '11',
      '1',
      '0',
      '1'
    ]);
    await expect(portfolio.locator('tbody tr')).toHaveCount(10);
    await expect(portfolio.locator('tr.selected-row')).toContainText('Awaiting verification');
    await expect(portfolio.locator('tr.selected-row')).toContainText('84');
    await expect(portfolio.locator('.timeline')).toContainText('Synthetic Reviewer');
    await portfolio.getByRole('button', { name: 'View summary of SOL-2', exact: true }).click();
    await expect(portfolio.getByRole('link', { name: 'Open individual dashboard', exact: true })).toHaveAttribute(
      'href',
      /clients\/101\/loans-accounts\/2\/origination-status$/
    );
    await portfolio.getByRole('button', { name: 'Next page' }).click();
    await expect(portfolio.locator('tbody tr')).toHaveCount(1);
    expect(requests.at(-1)?.searchParams.get('offset')).toBe('10');
    await expect(portfolio.locator('tr.selected-row')).toContainText('SOL-11');

    for (const [
      label,
      option
    ] of [
      [
        'Branch',
        'Synthetic East'
      ],
      [
        'Product',
        'Credit product'
      ],
      [
        'Customer profile',
        'Legal entity'
      ]
    ]) {
      await portfolio.getByRole('combobox', { name: label, exact: true }).press('Enter');
      await page.getByRole('option', { name: option, exact: true }).click();
    }
    await expect(portfolio.locator('.summary-grid strong').first()).toHaveText('3');
    expect(requests.at(-1)?.searchParams.get('offset')).toBe('0');
    expect(requests.at(-1)?.searchParams.get('officeId')).toBe('2');
    expect(requests.at(-1)?.searchParams.get('productId')).toBe('3');
    expect(requests.at(-1)?.searchParams.get('customerProfile')).toBe('LEGAL_ENTITY');
    await expect(portfolio.locator('.funnel > li').nth(1)).toContainText('Applications · 1');

    error = true;
    await portfolio.getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect(portfolio.getByRole('alert')).toContainText('Showing the last successful results');
    await expect(portfolio.locator('tbody tr')).toHaveCount(1);
    error = false;
    await portfolio.getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect(portfolio.getByRole('alert')).toHaveCount(0);
    await portfolio.getByRole('button', { name: 'Reset filters' }).click();
    await expect(portfolio.locator('tbody tr')).toHaveCount(10);
    expect(writes).toEqual([]);

    for (const width of [
      390,
      768
    ]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(portfolio.locator('.funnel > li')).toHaveCount(8);
      expect(await portfolio.evaluate((element) => element.getBoundingClientRect().right)).toBeLessThanOrEqual(
        width + 1
      );
    }
  });

  test('clears the rejected session when the portfolio request returns 401', async ({ page }) => {
    await page.route('**/v2/credit-applications/origination-dashboard?*', (route) =>
      route.fulfill({ status: 401, json: { errors: [] } })
    );
    await page.goto('/#/dashboard');
    await page.getByRole('tab', { name: 'Commercial panel', exact: true }).click();

    await expect(page).toHaveURL(/#\/login(?:\?|$)/);
    expect(await page.evaluate(() => sessionStorage.getItem('mifosXCredentials'))).toBeNull();
  });

  test('does not fall back to the prospect page when the backend denies access', async ({ page }) => {
    await page.route('**/v2/credit-applications/origination-dashboard?*', (route) =>
      route.fulfill({ status: 403, json: { errors: [] } })
    );
    await open(page);
    await expect(panel(page).getByRole('alert')).toHaveText(
      'You do not have permission to view the origination dashboard.'
    );
    expect(queries).toEqual([]);
  });
});

/** WEB-1670 BE-01 application, as CreditCommercialPortfolioProjector assembles it (synthetic data). */
interface PortfolioRow {
  applicationId: string | null;
  loanId: number | null;
  clientId: number | null;
  customerName: string;
  officeId: number;
  staffId: number;
  stage: string;
  days: number | null;
  light: string;
  pendingReason?: string;
  type?: 'NEW' | 'RENEWAL';
  previousLoan?: string;
  /** Types of the missing documents; absent when no source system reports the file. */
  missing?: string[];
}

const portfolioStages = stageCodes.slice(0, 8);
const portfolioEvidence = '../WEB-1840-evidence/browser';

function portfolioRows(): PortfolioRow[] {
  const rows: PortfolioRow[] = [
    {
      applicationId: 'SOL-0001',
      loanId: 1,
      clientId: 101,
      customerName: 'Synthetic Overdue',
      officeId: 2,
      staffId: 7,
      stage: 'COMPLIANCE',
      days: 14,
      light: 'RED',
      type: 'NEW',
      missing: [],
      pendingReason: 'Proof of address pending'
    },
    {
      applicationId: 'CRM-0002',
      loanId: null,
      clientId: null,
      customerName: 'Synthetic CRM Prospect',
      officeId: 2,
      staffId: 8,
      stage: 'ONBOARDING',
      days: 8,
      light: 'ORANGE'
    },
    {
      applicationId: 'SOL-0003',
      loanId: 3,
      clientId: 103,
      customerName: 'Synthetic On Time',
      officeId: 1,
      staffId: 7,
      stage: 'CREDIT_ANALYSIS',
      days: 2,
      light: 'YELLOW',
      type: 'RENEWAL',
      previousLoan: '000000090',
      missing: ['PROOF_OF_ADDRESS']
    },
    {
      applicationId: 'CRM-0004',
      loanId: null,
      clientId: null,
      customerName: 'Synthetic Today',
      officeId: 1,
      staffId: 8,
      stage: 'ONBOARDING',
      days: 0,
      light: 'NONE'
    },
    {
      applicationId: 'CRM-0005',
      loanId: null,
      clientId: null,
      customerName: 'Synthetic Unknown',
      officeId: 2,
      staffId: 8,
      stage: 'PARAMETRIC_SCORE',
      days: null,
      light: 'UNKNOWN'
    }
  ];
  for (let index = 0; index < 9; index++) {
    rows.push({
      applicationId: `SOL-${String(index + 10).padStart(4, '0')}`,
      loanId: index + 10,
      clientId: index + 110,
      customerName: `Synthetic Applicant ${index + 10}`,
      officeId: index % 2 ? 1 : 2,
      staffId: index % 2 ? 7 : 8,
      stage: portfolioStages[index % 7],
      days: index + 1,
      light: index < 5 ? 'YELLOW' : index < 9 ? 'ORANGE' : 'RED'
    });
  }
  return rows;
}

function portfolioResponse(rows: PortfolioRow[], url: URL) {
  const param = (name: string) => url.searchParams.get(name);
  const q = (param('q') || '').toLowerCase();
  const matching = rows.filter(
    (row) =>
      (!param('officeId') || String(row.officeId) === param('officeId')) &&
      (!param('executiveId') || String(row.staffId) === param('executiveId')) &&
      (!param('stage') || row.stage === param('stage')) &&
      (!param('aging') || row.light === param('aging')) &&
      (!q || `${row.applicationId} ${row.customerName}`.toLowerCase().includes(q))
  );
  const sign = param('sortOrder') === 'ASC' ? 1 : -1;
  const ordered = [...matching].sort(
    (left, right) =>
      Number(left.days === null) - Number(right.days === null) ||
      (left.days === null || right.days === null ? 0 : sign * (left.days - right.days)) ||
      String(left.applicationId).localeCompare(String(right.applicationId))
  );
  const count = (light: string, list = matching) => list.filter((row) => row.light === light).length;
  const offset = Number(param('offset')),
    limit = Number(param('limit'));
  const within = count('NONE') + count('YELLOW') + count('ORANGE');
  const renewals = matching.filter((row) => row.type === 'RENEWAL').length;
  return {
    filters: {
      q: param('q'),
      officeId: param('officeId') ? Number(param('officeId')) : null,
      executiveId: param('executiveId') ? Number(param('executiveId')) : null,
      productId: null,
      customerProfile: null,
      stage: param('stage'),
      aging: param('aging'),
      orderBy: param('orderBy'),
      sortOrder: param('sortOrder')
    },
    period: { from: '2026-11-01', to: '2026-11-26' },
    agingUnit: 'CALENDAR_DAYS',
    inactiveThresholdDays: 10,
    metrics: {
      totalApplications: matching.length,
      inOrigination: matching.length,
      disbursedInPeriod: 0,
      aging: {
        none: count('NONE'),
        yellow: count('YELLOW'),
        orange: count('ORANGE'),
        red: count('RED'),
        unknown: count('UNKNOWN')
      },
      tenDayRule: { compliancePercent: within + count('RED') ? (within * 100) / (within + count('RED')) : null },
      cycleTime: { averageDays: 21.5 },
      actionRequired: { percent: matching.length ? 25 : null },
      scoreDistribution: { preApproved: 1, humanReview: 0, rejected: 0, notScored: Math.max(0, matching.length - 1) },
      businessHourSlaCompliance: null,
      businessHourSlaAvailability: 'UNDEFINED'
    },
    regulatory: {
      fileIndex: {
        total: matching.length,
        complete: matching.filter((row) => row.missing?.length === 0).length,
        missingItems: renewals,
        unknown: matching.filter((row) => !row.missing).length,
        missingDocuments: renewals
      },
      updatedBureau: {
        total: renewals,
        renewals,
        restructurings: 0,
        satisfied: 0,
        missingConsultation: renewals,
        missingAuthorization: 0,
        unknown: 0,
        blockedBeforeProposal: renewals,
        typeUnknown: matching.filter((row) => !row.type).length
      },
      c0441: {
        effectiveFrom: '2028-01-01',
        legalEntities: matching.length,
        applicable: 0,
        complete: 0,
        incomplete: 0,
        dataUnknown: 0,
        beforeEffectiveDate: matching.length,
        otherCreditClass: 0,
        applicabilityUnknown: 0,
        profileUnknown: 0
      }
    },
    stages: portfolioStages.map((code) => {
      const atStage = matching.filter((row) => row.stage === code);
      return {
        code,
        applications: atStage.length,
        completed: 0,
        yellow: count('YELLOW', atStage),
        orange: count('ORANGE', atStage),
        red: count('RED', atStage),
        unknownAging: count('UNKNOWN', atStage),
        blocked: atStage.filter((row) => row.type === 'RENEWAL').length,
        conversion: { percent: matching.length ? 50 : null }
      };
    }),
    applications: {
      totalFilteredRecords: matching.length,
      pageItems: ordered.slice(offset, offset + limit).map((row) => ({
        applicationId: row.applicationId,
        references: {
          clientId: row.clientId,
          loanId: row.loanId,
          loanAccountNo: row.loanId ? `00000${row.loanId}` : null
        },
        customerName: row.customerName,
        productId: 3,
        productName: 'Synthetic Credit',
        customerProfile: 'LEGAL_ENTITY',
        officeId: row.officeId,
        officeName: row.officeId === 1 ? 'Synthetic Central' : 'Synthetic East',
        executive: { staffId: row.staffId, name: row.staffId === 7 ? 'Synthetic Executive' : 'Synthetic Officer' },
        currentStage: row.stage,
        stageStatus: 'CURRENT',
        crmStatus: row.loanId ? 'UNDER_VERIFICATION' : 'NEW',
        progress: {
          stages: portfolioStages.map((code, index) => ({
            code,
            status:
              index < portfolioStages.indexOf(row.stage) ? 'COMPLETED' : code === row.stage ? 'CURRENT' : 'PENDING'
          }))
        },
        score: { state: 'IN_PROGRESS', finalScore: null, outcome: null },
        aging: {
          lastActionOn: row.days === null ? null : '2026-11-12T00:00:00Z',
          daysSinceLastAction: row.days,
          trafficLight: row.light
        },
        pendingItems: row.pendingReason
          ? [{ code: 'UNDER_VERIFICATION', status: 'CURRENT', reason: row.pendingReason }]
          : [],
        application: {
          type: row.type ?? 'UNKNOWN',
          submittedOn: '2026-11-01T06:00:00Z',
          maskedIdHash: '••••••••••9f3a',
          previousLoan: row.previousLoan ? { loanId: 90, accountNo: row.previousLoan, reference: '90' } : null
        },
        regulatory: {
          updatedBureau:
            row.type === 'RENEWAL'
              ? { status: 'MISSING_CONSULTATION', reason: 'NO_CONSULTATION', blocks: 'PROPOSAL' }
              : { status: row.type ? 'NOT_APPLICABLE' : 'UNKNOWN' },
          c0441: { status: 'NOT_APPLICABLE', reason: 'BEFORE_EFFECTIVE_DATE', effectiveFrom: '2028-01-01' },
          retention: {
            status: 'NOT_STARTED',
            reason: 'OBLIGATIONS_OUTSTANDING',
            periodYears: 10,
            legalHold: false
          }
        },
        fileIndexSummary: row.missing
          ? {
              status: row.missing.length ? 'MISSING_ITEMS' : 'COMPLETE',
              requiredCount: 9,
              indexedCount: 9 - row.missing.length,
              missingCount: row.missing.length,
              missingDocuments: row.missing
            }
          : { status: 'UNKNOWN' },
        crmSync: { status: 'AVAILABLE' }
      }))
    },
    crmSync: { status: 'AVAILABLE', staleCount: 0 }
  };
}

test.describe('WEB-1693 commercial portfolio data', () => {
  test.use({ prospectPermissions: [
      'READ_LOAN',
      'READ_CLIENT',
      'READ_STAFF'
    ] });
  let requests: URL[];
  let histories: string[];
  let portfolioStatus: number;

  test.beforeEach(async ({ page }) => {
    requests = [];
    histories = [];
    portfolioStatus = 200;
    const rows = portfolioRows();
    await page.route('**/v2/credit-applications/commercial-portfolio?*', (route) => {
      const url = new URL(route.request().url());
      requests.push(url);
      if (portfolioStatus !== 200) return route.fulfill({ status: portfolioStatus, json: { errors: [] } });
      return route.fulfill({ json: portfolioResponse(rows, url) });
    });
    await page.route('**/v2/credit-applications/commercial-portfolio/*/*/history', (route) => {
      const path = new URL(route.request().url()).pathname;
      histories.push(path.slice(path.indexOf('/commercial-portfolio/')));
      const id = decodeURIComponent(path.split('/').at(-2)!);
      const loanId = /^\d+$/.test(id) && path.includes('/applications/') ? Number(id) : null;
      const row = rows.find((item) => (loanId ? item.loanId === loanId : item.applicationId === id));
      return route.fulfill({
        json: {
          creditApplicationId: loanId,
          applicationId: row?.applicationId ?? null,
          events: [
            {
              occurredOn: '2026-11-12T10:00:00Z',
              type: 'CRM_STAGE_ACTION',
              stage: row?.stage,
              actorName: 'Synthetic Executive',
              reason: 'Requested proof of address'
            },
            { occurredOn: '2026-11-02T09:00:00Z', type: 'PROSPECT_REGISTERED', actorName: 'Synthetic Teller' }
          ],
          truncated: false,
          humanDecisions: [],
          crmSync: { status: 'AVAILABLE' }
        }
      });
    });
    await page.route('**/fineract-provider/api/v1/staff?*', (route) =>
      route.fulfill({
        json: [
          { id: 8, displayName: 'Synthetic Officer' },
          { id: 7, displayName: 'Synthetic Executive' }
        ]
      })
    );
  });

  const portfolio = (page: Page) => page.locator('mifosx-commercial-portfolio');
  const categories = (page: Page) => portfolio(page).getByRole('group', { name: 'Days without action' });
  const folios = (page: Page) => portfolio(page).locator('tbody td:first-child > a, tbody td:first-child > strong');

  test('shows eligible prospects and switches aging categories on the server', async ({ page }) => {
    await open(page);
    await expect(folios(page)).toHaveCount(10);
    expect(requests[0].searchParams.get('orderBy')).toBe('daysSinceLastAction');
    expect(requests[0].searchParams.get('sortOrder')).toBe('DESC');
    expect(requests[0].searchParams.has('aging')).toBe(false);
    expect(queries).toEqual([]);
    await expect(portfolio(page).locator('.summary-grid.full strong')).toHaveText([
      '14',
      '6',
      '5',
      '1',
      '21.5 calendar days',
      '25%',
      '92.3%',
      'Unavailable'
    ]);
    await expect(folios(page).first()).toHaveText('SOL-0001');
    await expect(portfolio(page).locator('tbody')).toContainText('CRM-0002');
    await expect(categories(page).getByRole('button')).toHaveCount(4);
    for (const [
      index,
      name
    ] of [
      'All 14',
      'On time · 1–5 days 6',
      'At risk · 6–10 days 5',
      'Overdue · more than 10 days 1'
    ].entries()) {
      await expect(categories(page).getByRole('button').nth(index)).toHaveAccessibleName(name);
    }
    await mkdir(portfolioEvidence, { recursive: true });
    await page.screenshot({ path: `${portfolioEvidence}/after-all-1280.png`, fullPage: true });

    for (const [
      name,
      light,
      expected
    ] of [
      [
        'On time',
        'YELLOW',
        6
      ],
      [
        'At risk',
        'ORANGE',
        5
      ],
      [
        'Overdue',
        'RED',
        1
      ]
    ] as const) {
      await categories(page)
        .getByRole('button', { name: new RegExp(`^${name}`) })
        .click();
      await expect(categories(page).getByRole('button', { name: new RegExp(`^${name}`) })).toHaveAttribute(
        'aria-pressed',
        'true'
      );
      await expect(folios(page)).toHaveCount(expected);
      expect(requests.at(-1)!.searchParams.get('aging')).toBe(light);
      expect(requests.at(-1)!.searchParams.get('offset')).toBe('0');
    }
    await expect(portfolio(page).locator('tbody')).toContainText('Proof of address pending');
    await page.screenshot({ path: `${portfolioEvidence}/after-overdue-1280.png`, fullPage: true });
    await categories(page).getByRole('button', { name: /^All/ }).click();
    await expect(folios(page)).toHaveCount(10);
    expect(requests.at(-1)!.searchParams.has('aging')).toBe(false);
    expect(writes).toEqual([]);
  });

  test('combines branch, executive and aging filters with server pagination and sorting', async ({ page }) => {
    await open(page);
    await expect(folios(page)).toHaveCount(10);
    await portfolio(page).getByRole('button', { name: 'Next page' }).click();
    await expect(folios(page)).toHaveCount(4);
    expect(requests.at(-1)!.searchParams.get('offset')).toBe('10');
    await portfolio(page).getByRole('combobox', { name: 'Branch', exact: true }).click();
    await page.getByRole('option', { name: 'Synthetic East', exact: true }).click();
    await expect(folios(page)).toHaveCount(8);
    expect(requests.at(-1)!.searchParams.get('officeId')).toBe('2');
    expect(requests.at(-1)!.searchParams.get('offset')).toBe('0');
    await categories(page)
      .getByRole('button', { name: /^At risk/ })
      .click();
    await expect(folios(page)).toHaveText([
      'SOL-0018',
      'CRM-0002',
      'SOL-0016'
    ]);
    expect(requests.at(-1)!.searchParams.get('officeId')).toBe('2');
    expect(requests.at(-1)!.searchParams.get('aging')).toBe('ORANGE');
    await portfolio(page).getByRole('combobox', { name: 'Executive', exact: true }).click();
    await page.getByRole('option', { name: 'Synthetic Officer', exact: true }).click();
    await expect(folios(page)).toHaveCount(3);
    expect(requests.at(-1)!.searchParams.get('executiveId')).toBe('8');
    await portfolio(page)
      .getByRole('button', { name: /Days without action/ })
      .click();
    await expect(folios(page)).toHaveText([
      'SOL-0016',
      'CRM-0002',
      'SOL-0018'
    ]);
    expect(requests.at(-1)!.searchParams.get('sortOrder')).toBe('ASC');
    await portfolio(page).getByRole('button', { name: 'Reset filters' }).click();
    await expect(folios(page)).toHaveCount(10);
    expect(requests.at(-1)!.searchParams.has('officeId')).toBe(false);
    expect(requests.at(-1)!.searchParams.has('executiveId')).toBe(false);
  });

  test('searches the server after typing stops and shows a search-specific empty state', async ({ page }) => {
    await open(page);
    await expect(folios(page)).toHaveCount(10);
    const reads = requests.length;
    await portfolio(page).getByRole('textbox', { name: 'Search by application ID or customer' }).fill('CRM Prospect');
    await expect(folios(page)).toHaveText(['CRM-0002']);
    expect(requests.length).toBe(reads + 1);
    expect(requests.at(-1)!.searchParams.get('q')).toBe('CRM Prospect');
    await portfolio(page).getByRole('textbox', { name: 'Search by application ID or customer' }).fill('nobody');
    await expect(portfolio(page)).toContainText('No applications match this search.');
    await expect(portfolio(page)).not.toContainText('Unable to load');
  });

  test('loads history and links the board of linked and CRM-only applications', async ({ page }) => {
    await open(page);
    await expect(folios(page)).toHaveCount(10);
    expect(histories).toEqual([]);
    await portfolio(page)
      .locator('tbody')
      .getByRole('button', { name: 'View summary of SOL-0001', exact: true })
      .click();
    await expect(portfolio(page).locator('.timeline')).toContainText('Requested proof of address');
    expect(histories[0]).toBe('/commercial-portfolio/applications/1/history');
    await expect(portfolio(page).getByRole('link', { name: 'Open individual dashboard', exact: true })).toHaveAttribute(
      'href',
      /clients\/101\/loans-accounts\/1\/origination-status$/
    );
    await portfolio(page)
      .locator('tbody')
      .getByRole('button', { name: 'View summary of CRM-0002', exact: true })
      .click();
    await expect(portfolio(page).locator('.timeline')).toContainText('Prospect registered');
    expect(histories.at(-1)).toBe('/commercial-portfolio/prospects/CRM-0002/history');
    await expect(portfolio(page).getByRole('link', { name: 'Open individual dashboard', exact: true })).toHaveAttribute(
      'href',
      /dashboard\/origination\/prospects\/CRM-0002$/
    );
    await expect(portfolio(page).locator('.attention-card')).toContainText('SOL-0001');
    await expect(portfolio(page).locator('.attention-card')).toContainText('1 overdue');
    await portfolio(page).locator('.detail-grid').scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${portfolioEvidence}/after-traceability-1280.png`, fullPage: true });
    expect(writes).toEqual([]);
  });

  test('follows the regulatory requirements and opens the audited file index only on request', async ({ page }) => {
    const fileReads: string[] = [];
    await page.route('**/v2/credit-applications/3/origination-board/file-index', (route) => {
      fileReads.push(route.request().url());
      return route.fulfill({
        json: {
          creditApplicationId: 3,
          applicationId: 'SOL-0003',
          status: 'MISSING_ITEMS',
          requiredCount: 9,
          indexedCount: 8,
          missingCount: 1,
          entries: [{ document: 'PROOF_OF_ADDRESS', stage: 'ONBOARDING', status: 'MISSING' }],
          accessLog: [{ user: 'Synthetic Reviewer', role: 'Origination', accessedAt: '2026-11-26T10:00:00Z' }]
        }
      });
    });
    await open(page);
    const card = (name: string) => portfolio(page).locator(`[data-card="${name}"]`);
    await expect(card('file-index')).toContainText('of 14 files complete to date');
    await expect(card('updated-bureau')).toContainText('Renewals: 1 · Restructurings: 0');
    await expect(card('c0441')).toContainText('issued, renewed or restructured from');
    const renewal = portfolio(page).locator('tbody tr', { hasText: 'SOL-0003' });
    await expect(renewal).toContainText('Renewal');
    await expect(renewal).toContainText('Previous loan · 000000090');
    await expect(renewal).toContainText('Blocks Proposal');
    await expect(renewal).toContainText('Missing to date: 1');
    await expect(renewal.getByRole('link', { name: 'Open individual dashboard of SOL-0003' })).toHaveAttribute(
      'href',
      /clients\/103\/loans-accounts\/3\/origination-status$/
    );
    await renewal.getByRole('button', { name: 'View summary of SOL-0003' }).click();
    const alert = portfolio(page).locator('.block-alert');
    await expect(alert).toContainText('No consultation is recorded for this application.');
    await expect(portfolio(page).locator('[data-missing-documents]')).toHaveText('Proof of address');
    await portfolio(page).getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect(portfolio(page).getByRole('button', { name: 'Refresh', exact: true })).toBeEnabled();
    expect(fileReads).toEqual([]);
    await portfolio(page).getByRole('button', { name: 'Open file index' }).click();
    await expect(portfolio(page).getByRole('table', { name: 'File index' })).toContainText('Proof of address');
    expect(fileReads).toHaveLength(1);
    // The cards keep the whole filtered population; a filter narrows them together with the table.
    await categories(page)
      .getByRole('button', { name: /^Overdue/ })
      .click();
    await expect(card('file-index')).toContainText('of 1 files complete to date');
    await expect(card('updated-bureau')).toContainText('Renewals: 0 · Restructurings: 0');
    expect(writes).toEqual([]);
  });

  test('does not fall back to older views when the portfolio refuses access', async ({ page }) => {
    portfolioStatus = 403;
    await open(page);
    await expect(portfolio(page).getByRole('alert')).toHaveText(
      'You do not have permission to view the origination dashboard.'
    );
    expect(queries).toEqual([]);
  });

  for (const [
    width,
    dark
  ] of [
    [
      390,
      true
    ],
    [
      768,
      false
    ],
    [
      1920,
      true
    ]
  ] as const) {
    test(`keeps the portfolio contained at ${width}px in ${dark ? 'dark' : 'light'} theme`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1200 });
      await page.addInitScript((dark) => localStorage.setItem('mifosXThemeDarkEnabled', JSON.stringify(dark)), dark);
      await open(page);
      await expect(folios(page)).toHaveCount(10);
      await categories(page)
        .getByRole('button', { name: /^At risk/ })
        .focus();
      await page.keyboard.press('Enter');
      await expect(folios(page)).toHaveCount(5);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await mkdir(portfolioEvidence, { recursive: true });
      await page.screenshot({
        path: `${portfolioEvidence}/after-at-risk-${width}-${dark ? 'dark' : 'light'}.png`,
        fullPage: true
      });
    });
  }
});
