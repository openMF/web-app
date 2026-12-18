/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Page, test } from '@playwright/test';
import type { EnrollmentDashboard } from '../../../src/app/tasks/enrollment-dashboard.models';

const profile = '/#/clients/42';
const readPermissions = [
  'READ_CLIENT',
  'READ_ENROLLMENT_STATUS'
];
const observedAt = '2026-12-16T12:00:00Z';

const enrollment: EnrollmentDashboard = {
  sourceStatus: 'AVAILABLE',
  sourceObservedAt: observedAt,
  status: 'IN_PROGRESS',
  currentStage: 'BIOMETRICS_KYC',
  crmState: 'ACTION_REQUIRED',
  mifosClientId: 42,
  mifosClientActive: false,
  stages: [
    {
      name: 'COMMERCIAL_REGISTRATION',
      status: 'COMPLETED',
      enteredAt: '2026-12-04T14:30:00Z',
      completedAt: '2026-12-08T17:35:00Z',
      responsibleOfficer: 'Lucía Torres',
      responsibleRole: 'Commercial onboarding',
      pendingRequirements: [],
      aging: { days: 7, trafficLight: 'ORANGE', source: 'TWENTY_CRM_TIMELINE' }
    },
    {
      name: 'BIOMETRICS_KYC',
      status: 'IN_PROGRESS',
      enteredAt: '2026-12-08T17:35:00Z',
      responsibleOfficer: 'Daniel Vega',
      responsibleRole: 'Identity verification',
      pendingRequirements: [
        'Upload a legible copy of the identity document',
        'Confirm the current address'
      ],
      actionRequiredReason: 'The identity document image was illegible.',
      kycLevel: 2,
      aging: { days: 6, trafficLight: 'ORANGE', source: 'TWENTY_CRM_TIMELINE' }
    },
    { name: 'COMPLIANCE', status: 'UNKNOWN' },
    { name: 'ACTIVATION', status: 'UNKNOWN' }
  ],
  humanDecisions: [
    {
      type: 'HUMAN_REVIEW',
      decision: 'Identity document needs replacement',
      responsibleUser: 'Daniel Vega',
      decidedAt: '2026-12-10T10:15:00Z'
    },
    {
      type: 'CREDIT_BUREAU_AUTHORIZATION',
      decision: 'Authorized',
      responsibleUser: 'Lucía Torres',
      decidedAt: '2026-12-09T16:30:00Z'
    }
  ]
};

async function mockProfile(page: Page, { permissions = readPermissions, dark = false } = {}) {
  let dashboard = enrollment;
  let error = 0;
  const reads: { url: URL; cacheControl: string }[] = [];
  const writes: string[] = [];

  await page.addInitScript(
    ({ permissions, dark }) => {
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
      localStorage.setItem('mifosXLanguage', JSON.stringify({ code: 'en', name: 'en-US' }));
      localStorage.setItem('mifosXThemeDarkEnabled', JSON.stringify(dark));
    },
    { permissions, dark }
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
      writes.push(request.method());
      return route.fulfill({ status: 405, json: {} });
    }
    if (path === '/onboarding/cases') {
      reads.push({ url, cacheControl: request.headers()['cache-control'] });
      if (error) return route.fulfill({ status: error, json: { developerMessage: 'Private backend details' } });
      json = { totalFilteredRecords: 1, pageItems: [{ clientId: 42, enrollmentDashboard: dashboard }] };
    } else if (path === '/clients/42') {
      json = {
        id: 42,
        displayName: 'Rosa Martínez',
        accountNo: 'C000042',
        officeId: 1,
        officeName: 'Central office',
        groups: [],
        active: dashboard.mifosClientActive,
        status: dashboard.mifosClientActive
          ? { id: 300, value: 'Active', code: 'clientStatusType.active' }
          : { id: 100, value: 'Pending', code: 'clientStatusType.pending' },
        legalForm: { id: 1 },
        timeline: {}
      };
    } else if (path.endsWith('/accounts')) {
      json = {};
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
    setDashboard: (value: EnrollmentDashboard) => {
      dashboard = value;
    },
    setError: (status: number) => {
      error = status;
    }
  };
}

const enrollmentRegion = (page: Page) => page.getByRole('region', { name: 'Enrollment Status', exact: true });

async function captureProfile(page: Page, path: string) {
  const viewport = page.viewportSize()!;
  // The profile scrolls inside the app shell, so a full-page screenshot alone clips the decision history.
  const bottom = await enrollmentRegion(page).evaluate((element) => Math.ceil(element.getBoundingClientRect().bottom));
  await page.setViewportSize({ width: viewport.width, height: Math.max(viewport.height, bottom + 32) });
  await page.screenshot({ path, fullPage: true, animations: 'disabled' });
}

test('opens the existing read-only profile tab and renders timeline and decision history on desktop', async ({
  page
}, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const { reads, writes } = await mockProfile(page);
  await page.goto(`${profile}/general`);
  const tab = page.getByRole('tab', { name: 'Enrollment Status' });
  await expect(tab).toBeVisible();
  expect(reads).toHaveLength(0);

  await tab.click();
  await expect(page).toHaveURL(/\/clients\/42\/enrollment-status$/);
  const region = enrollmentRegion(page);
  const timeline = region.getByRole('list', { name: 'Enrollment Status' });
  await expect(timeline.locator(':scope > li')).toHaveCount(4);
  await expect(timeline.getByRole('heading')).toHaveText([
    'Commercial Registration',
    'Biometrics and KYC',
    'Compliance',
    'Activation'
  ]);
  const kyc = timeline.locator('[aria-current="step"]');
  await expect(kyc).toContainText('KYC Level 2');
  await expect(kyc).toContainText('Action required');
  await expect(kyc).toContainText('The identity document image was illegible.');
  await expect(kyc).toContainText('Upload a legible copy of the identity document');
  await expect(kyc).toContainText('Needs Attention');
  const history = region.getByRole('region', { name: 'Human decision history' });
  await expect(history).toContainText('Credit Bureau authorization');
  await expect(history).toContainText('Authorized');
  await expect(history).toContainText('Daniel Vega');
  await expect(history.locator('time').first()).toHaveAttribute('datetime', '2026-12-10T10:15:00Z');
  await expect(region.getByRole('button')).toHaveCount(0);
  expect(writes).toEqual([]);
  expect(reads).toHaveLength(1);
  expect(Object.fromEntries(reads[0].url.searchParams)).toEqual({
    view: 'enrollment',
    clientId: '42',
    offset: '0',
    limit: '1'
  });
  expect(reads[0].cacheControl).toBe('no-cache, no-store');
  await captureProfile(page, testInfo.outputPath('enrollment-desktop.png'));
});

test('shows confirmed activation in a dark mobile timeline without horizontal overflow', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { setDashboard } = await mockProfile(page, { dark: true });
  setDashboard({
    ...enrollment,
    crmState: 'WON',
    status: 'COMPLETED',
    currentStage: 'ACTIVATION',
    mifosClientActive: true,
    stages: [
      enrollment.stages[0],
      {
        name: 'BIOMETRICS_KYC',
        status: 'COMPLETED',
        kycLevel: 3,
        enteredAt: '2026-12-08T17:35:00Z',
        completedAt: '2026-12-14T15:00:00Z'
      },
      {
        name: 'COMPLIANCE',
        status: 'COMPLETED',
        enteredAt: '2026-12-14T15:00:00Z',
        completedAt: '2026-12-15T16:30:00Z',
        responsibleOfficer: 'Irene Ruiz'
      },
      { name: 'ACTIVATION', status: 'COMPLETED', enteredAt: '2026-12-16T10:15:00Z' }
    ],
    humanDecisions: [
      {
        type: 'ONBOARDING_APPROVAL',
        decision: 'Approved',
        responsibleUser: 'Irene Ruiz',
        decidedAt: '2026-12-16T10:15:00Z'
      },
      {
        type: 'AML_DECISION',
        decision: 'Cleared',
        responsibleUser: 'Irene Ruiz',
        decidedAt: '2026-12-15T16:30:00Z'
      }
    ]
  });

  await page.goto(`${profile}/enrollment-status`);
  await expect(page.locator('body')).toHaveClass(/dark-theme/);
  const region = enrollmentRegion(page);
  const activation = region.locator('[aria-current="step"]');
  await expect(activation).toContainText('Won');
  await expect(activation).toContainText('Active Customer');
  await expect(activation.getByText('42', { exact: true })).toBeVisible();
  await expect(region).toContainText('AML decision');
  const markers = region.locator('.stage-marker');
  const first = await markers.first().boundingBox();
  const last = await markers.last().boundingBox();
  expect(last?.x).toBe(first?.x);
  expect(last!.y).toBeGreaterThan(first!.y);
  expect(
    await region.evaluate((el) => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth)
  ).toBe(true);
  await captureProfile(page, testInfo.outputPath('enrollment-mobile-dark.png'));
});

test('refreshes stale and failed reads while the tab is open and stops after leaving it', async ({ page }) => {
  await page.clock.install({ time: new Date(observedAt) });
  const { reads, setDashboard, setError } = await mockProfile(page);
  setDashboard({ ...enrollment, sourceStatus: 'STALE' });
  await page.goto(`${profile}/enrollment-status`);

  const region = enrollmentRegion(page);
  await expect(region.getByRole('status')).toContainText('Enrollment data is out of date.');
  await expect(region).not.toContainText('The identity document image was illegible.');
  expect(reads).toHaveLength(1);

  setError(500);
  await page.clock.fastForward(30_000);
  await expect(region.getByRole('alert')).toContainText('Unable to load enrollment status.');
  await expect(region).not.toContainText('Private backend details');

  setDashboard(enrollment);
  setError(0);
  await page.clock.fastForward(30_000);
  await expect(region).toContainText('Action required');
  expect(reads).toHaveLength(3);

  await page.getByRole('tab', { name: 'General', exact: true }).click();
  await expect(region).toHaveCount(0);
  await page.clock.fastForward(60_000);
  expect(reads).toHaveLength(3);
});

test('hides the tab and guards direct access without READ_ENROLLMENT_STATUS', async ({ page }) => {
  const { reads } = await mockProfile(page, { permissions: ['READ_CLIENT'] });
  await page.goto(`${profile}/general`);
  await expect(page.getByRole('tab', { name: 'General', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Enrollment Status' })).toHaveCount(0);

  await page.goto(`${profile}/enrollment-status`);
  await expect(page).not.toHaveURL(/\/enrollment-status$/);
  await expect(enrollmentRegion(page)).toHaveCount(0);
  expect(reads).toHaveLength(0);
});
