/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Locator, Page, test } from '@playwright/test';
import type { AcquisitionBoard, AcquisitionStage } from '../../../src/app/savings/models/acquisition-board.model';

test.use({ storageState: { cookies: [], origins: [] } });

const account = '/#/clients/90/savings-accounts/87';
const readPermissions = [
  'READ_CLIENT',
  'READ_SAVINGSACCOUNT',
  'READ_ENROLLMENT_STATUS'
];
const stageOrder = [
  'ONBOARDING',
  'COMPLIANCE',
  'APPROVAL',
  'ACTIVATION',
  'DEPOSIT',
  'WITHDRAWAL'
];

function completed(code: AcquisitionStage['code'], completedOn: string, details: AcquisitionStage['details'] = null) {
  return { code, name: code, status: 'COMPLETED', completedOn, details } satisfies AcquisitionStage;
}

const withdrawalPending: AcquisitionBoard = {
  clientId: 90,
  accountId: 87,
  prospectId: 12,
  currentStage: 'WITHDRAWAL',
  stages: [
    completed('ONBOARDING', '2026-12-01T14:30:00Z', { actorId: 4, actorName: 'Lucía Torres' }),
    completed('COMPLIANCE', '2026-12-03T16:00:00Z', { actorId: 5, actorName: 'Irene Ruiz' }),
    completed('APPROVAL', '2026-12-04', { actorId: 6, actorName: 'Control committee', accountStatus: 'ACTIVE' }),
    completed('ACTIVATION', '2026-12-05', { actorId: 7, actorName: 'Operations desk', accountStatus: 'ACTIVE' }),
    completed('DEPOSIT', '2026-12-06', {
      source: 'm_savings_account_transaction',
      sourceStatus: 'POSTED',
      transactionId: 501,
      amount: 1200,
      amountExact: '1200.000000',
      currencyCode: 'USD'
    }),
    {
      code: 'WITHDRAWAL',
      name: 'WITHDRAWAL',
      status: 'CURRENT',
      completedOn: null,
      details: { source: 'm_savings_account_transaction', sourceStatus: 'NOT_POSTED' }
    }
  ]
};

const approvalRejected: AcquisitionBoard = {
  ...withdrawalPending,
  currentStage: 'APPROVAL',
  stages: [
    withdrawalPending.stages[0],
    withdrawalPending.stages[1],
    {
      code: 'APPROVAL',
      name: 'APPROVAL',
      status: 'REJECTED',
      completedOn: null,
      details: { actorName: 'Control committee', reason: 'Proof of income is missing.', accountStatus: 'REJECTED' }
    },
    ...[
      'ACTIVATION',
      'DEPOSIT',
      'WITHDRAWAL'
    ].map(
      (code) =>
        ({ code, name: code, status: 'PENDING', completedOn: null, details: null }) as unknown as AcquisitionStage
    )
  ]
};

interface MockOptions {
  permissions?: string[];
  dark?: boolean;
  language?: { code: string; name: string };
}

async function mockAccount(
  page: Page,
  { permissions = readPermissions, dark = false, language = { code: 'en', name: 'en-US' } }: MockOptions = {}
) {
  let board: AcquisitionBoard = withdrawalPending;
  let error = 0;
  const reads: URL[] = [];
  const writes: string[] = [];

  await page.addInitScript(
    ({ permissions, dark, language }) => {
      sessionStorage.setItem(
        'mifosXCredentials',
        JSON.stringify({
          authenticated: true,
          base64EncodedAuthenticationKey: 'synthetic-key',
          permissions,
          roles: [],
          userId: 1,
          username: 'Reviewer',
          officeId: 1,
          officeName: 'Central office',
          shouldRenewPassword: false
        })
      );
      localStorage.setItem('mifosXServerURL', location.origin);
      localStorage.setItem('mifosXServerDate', '2026-12-16');
      localStorage.setItem('mifosXLanguage', JSON.stringify(language));
      localStorage.setItem('mifosXThemeDarkEnabled', JSON.stringify(dark));
    },
    { permissions, dark, language }
  );

  await page.route('**/assets/env.js', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'window.env = { productionModeEnableRBAC: true };'
    })
  );
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/^.*\/api\/v\d+/, '');
    let json: unknown = [];
    if (request.method() !== 'GET') {
      writes.push(`${request.method()} ${path}`);
      return route.fulfill({ status: 405, json: {} });
    }
    if (path === '/onboarding/cases/90/accounts/87/acquisition-board') {
      reads.push(url);
      if (error) return route.fulfill({ status: error, json: { developerMessage: 'Private backend details' } });
      json = board;
    } else if (path === '/savingsaccounts/87') {
      json = {
        id: 87,
        accountNo: '000000087',
        clientId: 90,
        clientName: 'Alejandro Domínguez',
        savingsProductName: 'WALLET',
        status: { id: 300, code: 'savingsAccountStatusType.active', value: 'Active', active: true },
        subStatus: { id: 0, code: 'SavingsAccountSubStatusEnum.none', value: 'None', none: true },
        currency: { code: 'USD', name: 'US Dollar', decimalPlaces: 2, displaySymbol: '$', nameCode: 'currency.USD' },
        summary: { accountBalance: 1200, availableBalance: 1200, totalDeposits: 1200 },
        timeline: {},
        charges: [],
        transactions: []
      };
    } else if (path === '/clients/90') {
      json = {
        id: 90,
        displayName: 'Alejandro Domínguez',
        accountNo: 'C000090',
        officeId: 1,
        officeName: 'Central office',
        groups: [],
        active: true,
        status: { id: 300, value: 'Active', code: 'clientStatusType.active' },
        legalForm: { id: 1 },
        timeline: {}
      };
    } else if (path.endsWith('/accounts')) {
      json = { savingsAccounts: [{ id: 87, accountNo: '000000087', productName: 'WALLET', status: { active: true } }] };
    } else if (path.includes('/configurations')) {
      json = { enabled: false, value: 0 };
    } else if (path.endsWith('/notifications')) {
      json = { pageItems: [], totalFilteredRecords: 0 };
    } else if (path.endsWith('/images')) {
      return route.fulfill({ status: 404, json: {} });
    } else if (path.includes('/actuator/')) {
      json = { status: 'UP' };
    }
    return route.fulfill({ json });
  });

  return {
    reads,
    writes,
    setBoard: (value: AcquisitionBoard) => {
      board = value;
    },
    setError: (status: number) => {
      error = status;
    }
  };
}

const acquisitionRegion = (page: Page, name = 'Acquisition Status') => page.getByRole('region', { name, exact: true });
const journey = (region: Locator, name = 'Acquisition journey') => region.getByRole('list', { name, exact: true });

async function capture(page: Page, region: Locator, path: string) {
  // The account view scrolls inside the app shell, so a full-page screenshot alone would clip the journey.
  const viewport = page.viewportSize()!;
  const bottom = await region.evaluate((element) => Math.ceil(element.getBoundingClientRect().bottom));
  await page.setViewportSize({ width: viewport.width, height: Math.max(viewport.height, bottom + 32) });
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
      .every((animation) => animation.playState !== 'running')
  );
  await page.screenshot({ path, fullPage: true, animations: 'disabled' });
}

async function markerBoxes(region: Locator) {
  const boxes = [];
  for (const marker of await region.locator('.stage-marker').all()) {
    boxes.push((await marker.boundingBox())!);
  }
  return boxes;
}

async function fitsHorizontally(region: Locator) {
  return region.evaluate(
    (element) => element.scrollWidth <= element.clientWidth && element.getBoundingClientRect().right <= innerWidth
  );
}

test('opens the read-only acquisition tab and renders the connected six-stage journey on desktop', async ({
  page
}, testInfo) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  const { reads, writes } = await mockAccount(page);
  await page.goto(`${account}/general`);
  const tab = page.getByRole('tab', { name: 'Acquisition Status' });
  await expect(tab).toBeVisible();
  expect(reads).toHaveLength(0);

  await tab.click();
  await expect(page).toHaveURL(/\/savings-accounts\/87\/acquisition-status$/);
  const region = acquisitionRegion(page);
  const stages = journey(region);
  await expect(stages.locator(':scope > li')).toHaveCount(6);
  expect(
    await stages.locator(':scope > li').evaluateAll((nodes) => nodes.map((node) => (node as HTMLElement).dataset.stage))
  ).toEqual(stageOrder);
  await expect(stages.getByRole('heading', { level: 3 })).toHaveText([
    'Commercial registration / Onboarding',
    'File / Compliance',
    'Approval / Internal control',
    'Account activation',
    'Deposit',
    'Withdrawal'
  ]);

  const summary = region.getByRole('region', { name: 'Acquisition summary' });
  await expect(summary).toContainText('Withdrawal');
  await expect(summary).toContainText('In progress');
  await expect(summary).toContainText('5 of 6 stages completed');
  await expect(summary.getByRole('progressbar')).toHaveAttribute('aria-valuenow', String((5 / 6) * 100));

  const current = stages.locator('[aria-current="step"]');
  await expect(current).toHaveAttribute('data-stage', 'WITHDRAWAL');
  await expect(current).toContainText('Post the first withdrawal from the account.');
  const activation = stages.locator('[data-stage="ACTIVATION"]');
  await expect(activation).toContainText('Operations desk');
  await expect(activation).toContainText('Active');
  await expect(activation).toContainText('Commercial / Operations');
  const deposit = stages.locator('[data-stage="DEPOSIT"]');
  await expect(deposit).toContainText('1,200 USD');
  await expect(deposit).not.toContainText('ATM');
  await expect(current).not.toContainText('ATM');
  await expect(deposit.getByRole('link', { name: 'View transaction 501' })).toHaveAttribute(
    'href',
    '#/clients/90/savings-accounts/87/transactions/501'
  );
  await expect(stages.locator('[data-stage="ONBOARDING"] time')).toHaveAttribute('datetime', '2026-12-01T14:30:00Z');

  // The wide layout is the connected horizontal journey: every marker on one row, left to right.
  const boxes = await markerBoxes(region);
  expect(new Set(boxes.map((box) => Math.round(box.y))).size).toBe(1);
  expect(boxes.map((box) => box.x)).toEqual([...boxes.map((box) => box.x)].sort((a, b) => a - b));
  expect(await fitsHorizontally(region)).toBe(true);

  await expect(region.getByRole('button')).toHaveCount(0);
  expect(writes).toEqual([]);
  expect(reads).toHaveLength(1);
  await capture(page, region, testInfo.outputPath('acquisition-desktop-light.png'));
});

test('explains a rejected approval in a dark tablet timeline', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  const { setBoard } = await mockAccount(page, { dark: true });
  setBoard(approvalRejected);
  await page.goto(`${account}/acquisition-status`);
  await expect(page.locator('body')).toHaveClass(/dark-theme/);

  const region = acquisitionRegion(page);
  const alert = region.getByRole('alert');
  await expect(alert).toContainText('The acquisition is blocked at Approval / Internal control.');
  await expect(alert).toContainText('Proof of income is missing.');
  const approval = journey(region).locator('[aria-current="step"]');
  await expect(approval).toHaveAttribute('data-stage', 'APPROVAL');
  await expect(approval).toHaveAttribute('data-tone', 'blocked');
  await expect(approval).toContainText('Rejected');
  await expect(approval).toContainText('Control committee');
  await expect(approval).not.toContainText('Pending requirement');
  await expect(journey(region).locator('[data-stage="DEPOSIT"]')).toContainText('Pending');

  // Narrower containers switch to a vertical timeline.
  const boxes = await markerBoxes(region);
  expect(new Set(boxes.map((box) => Math.round(box.x))).size).toBe(1);
  expect(boxes[5].y).toBeGreaterThan(boxes[0].y);
  expect(await fitsHorizontally(region)).toBe(true);
  await capture(page, region, testInfo.outputPath('acquisition-tablet-dark.png'));
});

test('renders the Spanish journey on a mobile screen without horizontal overflow', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockAccount(page, { language: { code: 'es', name: 'es-MX' } });
  await page.goto(`${account}/acquisition-status`);

  const region = acquisitionRegion(page, 'Estado de adquisición');
  const stages = journey(region, 'Proceso de adquisición');
  await expect(stages.getByRole('heading', { level: 3 })).toHaveText([
    'Registro comercial / Incorporación',
    'Expediente / Cumplimiento',
    'Aprobación / Control interno',
    'Activación de la cuenta',
    'Depósito',
    'Retiro'
  ]);
  await expect(region.getByRole('region', { name: 'Resumen de adquisición' })).toContainText(
    '5 de 6 etapas completadas'
  );
  await expect(stages.locator('[aria-current="step"]')).toContainText('En curso');
  await expect(stages.locator('[aria-current="step"]')).toContainText('Registrar el primer retiro de la cuenta.');
  await expect(region).not.toContainText('acquisition.');
  expect(await fitsHorizontally(region)).toBe(true);
  await capture(page, region, testInfo.outputPath('acquisition-mobile-es.png'));
});

test('recovers from a failed read with Retry and keeps backend details private', async ({ page }) => {
  const { reads, setError } = await mockAccount(page);
  setError(500);
  await page.goto(`${account}/acquisition-status`);

  const region = acquisitionRegion(page);
  await expect(region.getByRole('alert')).toContainText('Unable to load acquisition status. Please try again.');
  await expect(region).not.toContainText('Private backend details');
  expect(reads).toHaveLength(1);

  setError(0);
  await region.getByRole('button', { name: 'Retry' }).click();
  await expect(journey(region).locator(':scope > li')).toHaveCount(6);
  await expect(region.getByRole('alert')).toHaveCount(0);
  expect(reads).toHaveLength(2);
});

test('shows a forbidden answer without offering a retry', async ({ page }) => {
  const { setError } = await mockAccount(page);
  setError(403);
  await page.goto(`${account}/acquisition-status`);

  const region = acquisitionRegion(page);
  await expect(region.getByRole('alert')).toContainText('You do not have permission to view this acquisition status.');
  await expect(region.getByRole('button')).toHaveCount(0);
});

test('hides the tab and guards direct access without READ_ENROLLMENT_STATUS', async ({ page }) => {
  const { reads } = await mockAccount(page, { permissions: [
      'READ_CLIENT',
      'READ_SAVINGSACCOUNT'
    ] });
  await page.goto(`${account}/general`);
  await expect(page.getByRole('tab', { name: 'General', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Acquisition Status' })).toHaveCount(0);

  await page.goto(`${account}/acquisition-status`);
  await expect(page).not.toHaveURL(/\/acquisition-status$/);
  await expect(acquisitionRegion(page)).toHaveCount(0);
  expect(reads).toHaveLength(0);
});
