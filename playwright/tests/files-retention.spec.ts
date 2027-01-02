/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { test as base, expect, Page } from '@playwright/test';
import { transitionFixture } from '../../src/app/home/dashboard/operations-dashboard/financial-panel.fixtures';
import {
  applicationFixture,
  c0441Fixture,
  fileFixture,
  filesFixture,
  regulatorySummaryFixture
} from '../../src/app/home/dashboard/files-retention/regulatory.fixtures';

/**
 * WEB-1841 Files and Retention, inside the financial panel. Every read is answered with synthetic data in the shape of
 * the plugin; any write is recorded and refused.
 */
const test = base.extend<{ granted: string[] }>({
  granted: [
    [
      'READ_FINANCIAL_PANEL',
      'READ_LOAN',
      'READ_CLIENT'
    ],
    { option: true }
  ]
});
type Json = Record<string, unknown>;

let writes: string[];
let requests: URL[];
let summary: Json;
let files: Json[];
let failFiles: number | null;

const section = (page: Page) => page.locator('mifosx-files-retention');
const detail = (page: Page) => page.locator('mifosx-credit-file-detail');
const reads = (suffix: string) => requests.filter((url) => url.pathname.endsWith(suffix));
const lastRead = (suffix: string) => reads(suffix).at(-1)!.searchParams;
const FILES = '/v2/financial-panel/regulatory/files';
const SUMMARY = '/v2/financial-panel/regulatory/summary';
const INDEX = '/origination-board/file-index';

const index = (): Json => ({
  creditApplicationId: 877,
  applicationId: 'SOL-26-00877',
  status: 'COMPLETE',
  indexedCount: 3,
  requiredCount: 3,
  missingCount: 0,
  entries: [
    {
      document: 'IDENTIFICATION',
      stage: 'ONBOARDING',
      system: 'DIDIT',
      externalId: 'did_synthetic',
      custodian: 'Compliance',
      status: 'INDEXED',
      certification: { status: 'CERTIFIED', reference: 'nom-synthetic', certifiedOn: '2026-01-10T16:00:00Z' }
    },
    {
      document: 'SIGNED_CONTRACT',
      system: 'MIFIEL',
      externalId: 'mf_synthetic',
      custodian: 'Legal',
      status: 'INDEXED',
      certification: { status: 'MISSING' }
    },
    {
      document: 'NATIVE_LOAN',
      system: 'MIFOS_X',
      externalId: '000000877',
      custodian: 'Operations',
      status: 'INDEXED',
      certification: { status: 'NOT_APPLICABLE', reason: 'SYSTEM_RECORD' }
    }
  ],
  accessLog: [
    {
      accessedAt: '2026-12-17T17:20:00Z',
      user: 'synthetic.inspector',
      role: 'Reader',
      resource: 'FILE_INDEX',
      category: 'CNBV',
      reason: 'Quarterly review',
      requestReference: 'CNBV-REQ-118'
    },
    { accessedAt: '2026-12-16T15:05:00Z', user: 'synthetic.teller', role: 'Teller', resource: 'FILE_INDEX' }
  ]
});

test.beforeEach(async ({ page, granted }) => {
  writes = [];
  requests = [];
  failFiles = null;
  summary = regulatorySummaryFixture();
  files = [
    fileFixture(),
    fileFixture({
      fileKey: 'LOAN-900',
      loanId: 900,
      loanAccountNo: '000000900',
      applicationId: 'SOL-26-00902',
      customerName: 'Synthetic Held',
      retention: {
        status: 'ACTIVE',
        periodYears: 10,
        terminatedOn: '2015-02-01',
        retainUntil: '2025-02-01',
        legalHold: true,
        extended: true,
        extensionReason: 'LITIGATION',
        deletionBlock: 'LEGAL_HOLD'
      }
    }),
    applicationFixture()
  ];
  await page.clock.install({ time: new Date('2026-12-18T17:00:00Z') });
  await page.addInitScript((permissions) => {
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        base64EncodedAuthenticationKey: 'synthetic-key',
        permissions,
        roles: [],
        userId: 1841,
        username: 'Synthetic reviewer',
        officeId: 1,
        officeName: 'Head Office',
        shouldRenewPassword: false
      })
    );
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXServerDate', '2026-12-18');
    localStorage.setItem('mifosXServerBusinessDateEnabled', 'true');
    if (!localStorage.getItem('mifosXLanguage'))
      localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
  }, granted);
  await page.route('**/assets/env.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'window.env = { productionModeEnableRBAC: true, supportedLanguages: "en-US,es-MX" };'
    })
  );
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const query = url.searchParams;
    if (request.method() !== 'GET') {
      writes.push(`${request.method()} ${path}`);
      return route.fulfill({ status: 403, json: { errors: [] } });
    }
    requests.push(url);
    if (path.endsWith(SUMMARY)) {
      const quarter = query.get('quarter');
      const officeId = query.get('officeId');
      return route.fulfill({
        json: {
          ...summary,
          ...(officeId ? { officeId: Number(officeId) } : {}),
          ...(quarter ? { c0441: { ...(summary.c0441 as Json), quarter } } : {})
        }
      });
    }
    if (path.endsWith(FILES)) {
      if (failFiles) return route.fulfill({ status: failFiles, json: { errors: [] } });
      const rows = files.filter(
        (file) =>
          (!query.get('q') || `${file.applicationId} ${file.customerName}`.includes(query.get('q')!)) &&
          (query.get('legalHold') !== 'YES' || (file.retention as Json).legalHold === true)
      );
      const { q, officeId, ...filters } = Object.fromEntries(query);
      const offset = Number(query.get('offset'));
      const limit = Number(query.get('limit'));
      return route.fulfill({
        json: filesFixture(
          rows.slice(offset, offset + limit),
          { ...filters, ...(officeId ? { officeId: Number(officeId) } : {}), offset, limit },
          rows.length
        )
      });
    }
    const key = /\/regulatory\/files\/([^/]+)$/.exec(path)?.[1];
    if (key) {
      const found = files.find((file) => file.fileKey === decodeURIComponent(key));
      return found ? route.fulfill({ json: found }) : route.fulfill({ status: 404, json: { errors: [] } });
    }
    const history = /\/v2\/financial-panel\/tasks\/([^/]+)\/history$/.exec(path)?.[1];
    if (history) {
      const taskKey = decodeURIComponent(history);
      const event = { taskKey, timestampPrecision: 'DATE', previousStatus: null, newStatus: null };
      return route.fulfill({
        json: {
          taskKey,
          complete: true,
          completeness: [],
          transitions: [
            transitionFixture({
              ...event,
              type: 'LOAN_DISBURSED',
              actionDescription: 'Loan disbursed',
              occurredOn: '2026-01-15T00:00:00Z'
            }),
            transitionFixture({
              ...event,
              type: 'LOAN_CLOSED',
              actionDescription: 'Loan closed',
              occurredOn: '2026-12-15T00:00:00Z'
            })
          ]
        }
      });
    }
    if (path.endsWith(INDEX)) return route.fulfill({ json: index() });
    // The operational panel above the section is not under test here.
    if (path.includes('/v2/financial-panel/')) return route.fulfill({ status: 503, json: { errors: [] } });
    let data: unknown = [];
    if (path.endsWith('/offices'))
      data = [
        { id: 1, name: 'Head Office' },
        { id: 2, name: 'South' }
      ];
    else if (path.includes('/configurations')) data = { value: 0, enabled: true };
    else if (path.includes('/businessdate')) data = { date: [
          2026,
          12,
          18
        ] };
    else if (path.includes('/actuator/')) data = { status: 'UP' };
    else if (/\/(clients|savingsaccounts|loans)$/.test(path)) data = { pageItems: [], totalFilteredRecords: 0 };
    return route.fulfill({ json: data });
  });
});

test.afterEach(() => expect(writes).toEqual([]));

async function open(page: Page) {
  await page.goto('/#/dashboard?financialPanel=files');
  await expect(section(page).locator('tbody tr').first()).toBeVisible();
}

async function choose(page: Page, label: string, option: string | RegExp) {
  await section(page).getByRole('combobox', { name: label, exact: true }).click();
  await page.getByRole('option', { name: option }).click();
}

test.describe('Files and Retention', () => {
  test('is a section of the panel that reads nothing until it is opened', async ({ page }) => {
    await page.goto('/#/dashboard');
    await page.getByRole('tab', { name: 'Onboarding Board', exact: true }).click();
    await expect(page.locator('.files-retention-panel')).toBeVisible();
    expect(reads(SUMMARY)).toHaveLength(0);

    await page.getByRole('button', { name: 'Files and Retention' }).first().click();
    await expect(section(page).getByRole('heading', { name: 'Regulatory compliance' })).toBeInViewport();
    await expect(section(page).locator('tbody tr')).toHaveCount(3);
    expect(reads(SUMMARY)).toHaveLength(1);
    expect(reads(FILES)).toHaveLength(1);
    await expect(page).toHaveURL(/financialPanel=files/);
  });

  test('shows the regulatory figures and leaves R1 to R6 undefined', async ({ page }) => {
    await open(page);
    await expect(section(page).locator('[data-tile="completeness"] .figure')).toContainText('18');
    await expect(section(page).locator('[data-tile="certification"] .figure')).toContainText('142');
    await expect(section(page).locator('[data-tile="cnbv"]')).toContainText('Consultations logged for the CNBV');
    await expect(section(page).locator('[data-tile="retention"] .figure')).toContainText('64');
    await expect(section(page).locator('.deadlines .undefined')).toHaveText([
      'R1 · to be defined',
      'R2 · to be defined',
      'R3 · to be defined',
      'R4 · to be defined',
      'R5 · to be defined',
      'R6 · to be defined'
    ]);
    await expect(section(page).locator('[data-tile="submission"]')).toContainText('Not yet applicable');
    await expect(section(page).locator('[data-tile="next"]')).toContainText('30 April 2028');
  });

  test('never shows an unreported figure as zero', async ({ page }) => {
    summary = regulatorySummaryFixture({
      completeness: { total: 21, unknown: 21 },
      certification: { filesWithoutIndex: 21 },
      cnbv: { authorized: true, status: 'UNAVAILABLE' },
      c0441: c0441Fixture({
        complete: undefined,
        incomplete: undefined,
        submission: { status: 'EVIDENCE_UNAVAILABLE', dueOn: '2028-04-30', recipients: [] }
      })
    });
    await open(page);
    for (const tile of [
      'completeness',
      'certification',
      'cnbv',
      'c0441'
    ]) await expect(section(page).locator(`[data-tile="${tile}"] .figure`)).toContainText('Not reported');
    await expect(section(page).locator('[data-tile="submission"]')).toContainText('Evidence not available');
  });

  test('changes the quarter without reloading the list and lists the credits behind it', async ({ page }) => {
    await open(page);
    await choose(page, 'Quarter', '2027-Q4');
    await expect.poll(() => lastRead(SUMMARY).get('quarter')).toBe('2027-Q4');
    expect(reads(FILES)).toHaveLength(1);
    await section(page).getByRole('button', { name: 'Show the credits of this quarter' }).click();
    await expect.poll(() => lastRead(FILES).get('c0441')).toBe('APPLICABLE');
    expect(lastRead(FILES).get('quarter')).toBe('2027-Q4');
    await expect(section(page).getByRole('columnheader', { name: 'C-0441 data' })).toBeVisible();
  });

  test('filters, searches and sorts on the server', async ({ page }) => {
    await open(page);
    await choose(page, 'Active legal hold', /^Yes/);
    await expect(section(page).locator('tbody tr')).toHaveCount(1);
    await expect(section(page).locator('tbody tr')).toContainText('Synthetic Held');
    await section(page).getByRole('button', { name: 'Clear filters' }).click();
    await expect(section(page).locator('tbody tr')).toHaveCount(3);

    await section(page).getByLabel('Search by Application ID, customer or credit number').fill('SOL-26-00900');
    await expect(section(page).locator('tbody tr')).toHaveCount(1);
    await section(page).getByRole('button', { name: 'Keep until' }).click();
    await expect.poll(() => lastRead(FILES).get('sortOrder')).toBe('DESC');
    expect(lastRead(FILES).get('orderBy')).toBe('retainUntil');
    // None of this concerns the totals.
    expect(reads(SUMMARY)).toHaveLength(1);
  });

  test('opens a file, keeps it protected and returns to the same list', async ({ page }) => {
    await open(page);
    await section(page).getByLabel('Search by Application ID, customer or credit number').fill('SOL-26-00877');
    await expect(section(page).locator('tbody tr')).toHaveCount(1);
    await section(page).getByRole('link', { name: 'SOL-26-00877' }).click();

    await expect(detail(page).getByRole('heading', { level: 1 })).toHaveText('Synthetic Settled');
    const retention = detail(page).locator('mifosx-credit-file-retention');
    await expect(retention).toContainText('Retention remaining: 9 years, 11 months, 27 days');
    await expect(retention).toContainText('15 December 2036');
    await expect(retention.getByRole('button')).toBeDisabled();
    await expect(retention.getByRole('button')).toContainText('blocked until 15 December 2036');
    await expect(detail(page).locator('.timeline li')).toHaveText([
      /Keep until 15 December 2036.*not a recorded event/,
      /Loan closed.*15 December 2026/,
      /Loan disbursed.*15 January 2026/
    ]);
    // Opening the page is not a consultation of the file.
    expect(reads(INDEX)).toHaveLength(0);

    await page.goBack();
    await expect(section(page).locator('tbody tr')).toHaveCount(1);
    await expect(section(page).getByLabel('Search by Application ID, customer or credit number')).toHaveValue(
      'SOL-26-00877'
    );
  });

  test('declares a consultation for the CNBV and filters the access history', async ({ page }) => {
    await page.goto('/#/dashboard/files/LOAN-877');
    await detail(page).getByRole('combobox', { name: 'Purpose of the consultation' }).click();
    await page.getByRole('option', { name: 'CNBV', exact: true }).click();
    await detail(page).getByRole('button', { name: 'Open file index' }).click();
    await expect(detail(page)).toContainText('Enter the reference of the CNBV request.');
    expect(reads(INDEX)).toHaveLength(0);

    await detail(page).getByLabel('Request reference').fill('CNBV-REQ-118');
    await detail(page).getByRole('button', { name: 'Open file index' }).click();
    await expect(detail(page).locator('tbody tr')).toHaveCount(3);
    expect(reads(INDEX)).toHaveLength(1);
    expect(Object.fromEntries(lastRead(INDEX))).toEqual({
      consultationCategory: 'CNBV',
      requestReference: 'CNBV-REQ-118'
    });
    await expect(detail(page).locator('td.mat-column-certification')).toHaveText([
      /^Certified/,
      'Without certificate',
      'Not applicable'
    ]);

    const log = detail(page).locator('.access-log li');
    await expect(log).toHaveCount(2);
    await detail(page).getByRole('option', { name: 'CNBV · 1' }).click();
    await expect(log).toHaveCount(1);
    await expect(log).toContainText('CNBV-REQ-118 · Quarterly review');

    // The refresh of the page must not add a consultation.
    await page.clock.runFor(61_000);
    await expect.poll(() => reads(`${FILES}/LOAN-877`).length).toBeGreaterThan(1);
    expect(reads(INDEX)).toHaveLength(1);
  });

  test('keeps a file under a legal hold after its period ended', async ({ page }) => {
    await page.goto('/#/dashboard/files/LOAN-900');
    const retention = detail(page).locator('mifosx-credit-file-retention');
    await expect(retention).toContainText('Litigation');
    await expect(retention).toContainText('A legal hold is active.');
    await expect(retention.getByRole('button')).toHaveText(/Delete · blocked\s*$/);
    await expect(retention.getByRole('button')).toBeDisabled();
  });

  test('says nothing about a file the server does not return', async ({ page }) => {
    await page.goto('/#/dashboard/files/LOAN-1');
    await expect(detail(page).getByRole('alert')).toContainText('This file does not exist, you cannot read it');
    await expect(detail(page).locator('mat-card')).toHaveCount(0);
  });

  test('keeps the totals when the list fails, and recovers', async ({ page }) => {
    failFiles = 500;
    await page.goto('/#/dashboard?financialPanel=files');
    await expect(section(page).getByRole('alert')).toContainText('The credit files could not be loaded');
    await expect(section(page).locator('[data-tile="completeness"]')).toBeVisible();
    failFiles = null;
    await section(page).getByRole('button', { name: 'Refresh' }).click();
    await expect(section(page).locator('tbody tr')).toHaveCount(3);
  });

  for (const width of [
    390,
    768,
    1280,
    1920
  ])
    for (const dark of [
      false,
      true
    ])
      test(`fits ${width}px in the ${dark ? 'dark' : 'light'} theme`, async ({ page }) => {
        await page.setViewportSize({ width, height: 1200 });
        await page.addInitScript(
          (value) => localStorage.setItem('mifosXThemeDarkEnabled', JSON.stringify(value)),
          dark
        );
        await open(page);
        await expect(page.locator('body')).toHaveClass(new RegExp(dark ? 'dark-theme' : 'light-theme'));
        const overflows = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
        expect(await overflows()).toBe(false);
        expect(await section(page).evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(false);
        await page.goto('/#/dashboard/files/LOAN-877');
        await detail(page).getByRole('button', { name: 'Open file index' }).click();
        await expect(detail(page).locator('.access-log')).toBeVisible();
        expect(await overflows()).toBe(false);
      });
});

test.describe('without permission to read loans', () => {
  test.use({ granted: [
      'READ_FINANCIAL_PANEL',
      'READ_CLIENT'
    ] });

  test('offers neither the section nor a file', async ({ page }) => {
    await page.goto('/#/dashboard?financialPanel=files');
    await expect(page.locator('mifosx-operations-dashboard')).toBeVisible();
    await expect(page.locator('.files-retention-panel')).toHaveCount(0);
    await page.goto('/#/dashboard/files/LOAN-877');
    await expect(detail(page)).toHaveCount(0);
    expect(reads(FILES)).toHaveLength(0);
    expect(reads(`${FILES}/LOAN-877`)).toHaveLength(0);
  });
});
