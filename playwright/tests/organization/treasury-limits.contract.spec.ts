/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Page, test } from '@playwright/test';

// WEB-1704 FE-02. An in-memory treasury answers with the shapes of the savings plugin; nothing reaches a backend.
test.use({ storageState: { cookies: [], origins: [] } });

const MAKER = 4;
const CHECKER = 5;
const READER = 7;
const PERMISSIONS: Record<number, string[]> = {
  [MAKER]: [
    'READ_TREASURY',
    'CREATE_TREASURY_BATCH',
    'UPDATE_TREASURY_CONFIGURATION'
  ],
  [CHECKER]: [
    'READ_TREASURY',
    'APPROVE_TREASURY_BATCH',
    'APPROVE_TREASURY_CONFIGURATION'
  ],
  [READER]: ['READ_TREASURY']
};

/** Amounts are sent as the numbers the backend writes, so the page has to read them exactly. */
const CONFIGURATION = {
  schemaVersion: 1,
  treasuryEnabled: true,
  businessTimezone: 'America/Mexico_City',
  currencies: ['MXN'],
  hostToHost: {
    enabled: true,
    environment: 'TEST',
    transportProfileReference: 'vault:test/transport',
    encryptionKeyReference: 'vault:test/bank',
    signingKeyReference: 'vault:test/signing',
    certificateReference: 'vault:test/certificate'
  },
  dailyBatch: { enabled: true, cutoffTime: '12:00' },
  accounts: [{ reference: 'CUSTOMERS', currencyCode: 'MXN', classifications: ['CUSTOMER'] }],
  services: [
    {
      code: 'CUSTOMER_PAYMENTS',
      classification: 'CUSTOMER',
      channel: 'BANORTE',
      accountReference: 'CUSTOMERS',
      limits: {
        maximumTransactionAmount: 1000,
        maximumBatchAmount: 2000,
        warningBatchAmount: 1500.5,
        maximumBatchItems: 3,
        ceilingTransactionAmount: 5000,
        ceilingBatchAmount: 6000,
        ceilingBatchItems: 6
      }
    }
  ],
  classificationRules: [{ id: 'WITHDRAWAL', sourceSystem: 'CORE' }],
  dailyLimits: [
    {
      currencyCode: 'MXN',
      classification: null,
      warningAmount: 9000,
      maximumAmount: 10000,
      maximumOperations: 50,
      ceilingAmount: 12000,
      ceilingOperations: 60
    }
  ],
  authorization: { policyReference: 'TEST-POLICY-1', limitExceeded: 'EXCEPTION_APPROVAL' },
  stp: { enabled: false, profileReference: null },
  reconciliation: { toleranceDays: 2 }
};

/** What the backend holds, shared by the users that sign in one after the other. */
function treasury() {
  return {
    versions: [
      version(1, CONFIGURATION, { status: 'APPROVED', checkerId: CHECKER, decidedAt: '2026-12-01T11:00:00Z' })
    ],
    calls: [] as { path: string; body: any }[]
  };
}

function version(number: number, configuration: unknown, changes: object = {}) {
  return {
    version: number,
    status: 'PENDING_APPROVAL',
    configuration,
    configurationHash: `hash-${number}`,
    makerId: MAKER,
    submittedAt: '2026-12-01T10:00:00Z',
    checkerId: null as number | null,
    decidedAt: null as string | null,
    reason: null as string | null,
    ...changes
  };
}

const refused = (status: number, code: string) => ({
  status,
  json: {
    userMessageGlobalisationCode: 'validation.msg.domain.rule.violation',
    errors: [{ userMessageGlobalisationCode: `error.msg.treasury.${code}` }]
  }
});

/** No transactions today, as the report service says it. */
const NO_MOVEMENTS = {
  fromDate: '2026-12-28',
  toDate: '2026-12-28',
  generatedAt: '2026-12-28T18:30:00Z',
  transactions: 0,
  totals: [] as object[],
  figures: [] as object[],
  discardedDrafts: 0,
  unmatchedBankRecords: null as object | null,
  unmatchedStatements: null as number | null,
  unavailable: [] as string[]
};

function answer(store: ReturnType<typeof treasury>, userId: number, method: string, url: URL, body: any): any {
  const path = url.pathname.split('/api')[1];
  const configuration = /\/v2\/treasury\/configuration\/versions(?:\/(\d+)\/(approve|reject))?$/.exec(path);
  if (configuration) {
    if (method === 'GET') return { json: store.versions };
    store.calls.push({ path: path + url.search, body });
    if (!configuration[1]) {
      store.versions.unshift(version(store.versions[0].version + 1, body));
      return { json: store.versions[0] };
    }
    const decided = store.versions.find((item) => item.version === Number(configuration[1]))!;
    if (decided.makerId === userId) return refused(403, 'self.approval');
    decided.status = configuration[2] === 'approve' ? 'APPROVED' : 'REJECTED';
    decided.checkerId = userId;
    decided.decidedAt = '2026-12-28T19:00:00Z';
    decided.reason = body.reason;
    return { json: decided };
  }
  if (path.endsWith('/currencies')) {
    return { json: { selectedCurrencyOptions: [{ code: 'MXN', name: 'Mexican Peso', decimalPlaces: 2 }] } };
  }
  if (path.endsWith('/offices')) return { json: [{ id: 1, name: 'Head Office' }] };
  if (path.endsWith('/v2/treasury/reports/summary')) return { json: NO_MOVEMENTS };
  if (path.includes('/notifications') || path.includes('/v2/treasury/')) {
    return { json: { pageItems: [], totalFilteredRecords: 0 } };
  }
  return { json: [] };
}

async function signIn(page: Page, store: ReturnType<typeof treasury>, userId: number, language = 'en') {
  await page.addInitScript(
    ({ id, permissions, code }) => {
      localStorage.setItem('mifosXServerURL', location.origin);
      localStorage.setItem(
        'mifosXLanguage',
        JSON.stringify(code === 'es' ? { name: 'es-MX', code: 'es' } : { name: 'English', code: 'en' })
      );
      sessionStorage.setItem(
        'mifosXCredentials',
        JSON.stringify({
          authenticated: true,
          username: `user-${id}`,
          userId: id,
          officeId: 1,
          officeName: 'Head Office',
          permissions,
          roles: [],
          shouldRenewPassword: false
        })
      );
    },
    { id: userId, permissions: PERMISSIONS[userId], code: language }
  );
  await page.route('**/fineract-provider/**', async (route) => {
    const sent = route.request();
    await route.fulfill(answer(store, userId, sent.method(), new URL(sent.url()), sent.postDataJSON()));
  });
}

async function open(page: Page, path: string) {
  await page.goto('about:blank');
  await page.goto(`/#/organization/treasury${path}`);
}

test('a limit changes only after a second user approves the proposal', async ({ page, context }) => {
  const store = treasury();
  await signIn(page, store, MAKER);
  await open(page, '/configuration');
  const services = page.getByRole('region', { name: 'Limits per service' });
  await expect(services).toContainText('2,000.00');
  await page.getByRole('link', { name: 'Propose a change' }).click();

  const maximum = page
    .getByRole('group', { name: /CUSTOMER_PAYMENTS/ })
    .getByRole('textbox', { name: 'Maximum per batch', exact: true });
  await maximum.fill('7000');
  await page.getByRole('button', { name: 'Review the change' }).click();
  await expect(page.getByText('Correct the marked values first.')).toBeVisible();
  await maximum.fill('3000.25');
  await page.getByRole('button', { name: 'Review the change' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('2,000.00');
  await expect(dialog).toContainText('3,000.25');
  await dialog.getByRole('button', { name: 'Submit for approval' }).click();

  await expect(page.getByText('The proposal was submitted and is waiting for approval.')).toBeVisible();
  await expect(page.getByText('You proposed this version')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  const expected = structuredClone(CONFIGURATION);
  expected.services[0].limits.maximumBatchAmount = 3000.25;
  expect(store.calls).toEqual([{ path: '/v2/treasury/configuration/versions?baseVersion=1', body: expected }]);

  await open(page, '/configuration');
  await expect(page.getByText('Version 2 is waiting for approval.')).toBeVisible();
  await expect(services).toContainText('2,000.00');
  await expect(services).not.toContainText('3,000.25');
  await expect(page.getByRole('link', { name: 'Propose a change' })).toHaveCount(0);

  // A page keeps the sign-in script it was given, so the second user gets a page of their own.
  await page.close();
  const checkerPage = await context.newPage();
  await signIn(checkerPage, store, CHECKER);
  await open(checkerPage, '/configuration');
  await checkerPage.getByRole('link', { name: 'Review the proposal' }).click();
  await checkerPage.getByRole('button', { name: 'Approve' }).click();
  const decision = checkerPage.getByRole('dialog');
  await expect(decision).toContainText('must then be built and signed again');
  await decision.getByRole('button', { name: 'Approve' }).click();
  await expect(checkerPage.getByText('The version was approved and is now in force.')).toBeVisible();

  await open(checkerPage, '/configuration');
  await expect(checkerPage.getByRole('region', { name: 'Limits per service' })).toContainText('3,000.25');
  const history = checkerPage.getByRole('region', { name: 'Version history' });
  await expect(history.getByRole('link', { name: 'Version 1' })).toBeVisible();
  await expect(history.getByRole('row').filter({ hasText: 'Version 2' })).toContainText('In force');
});

test('a proposal that was rejected while its answer was lost is not shown as waiting', async ({ page }) => {
  const store = treasury();
  await signIn(page, store, MAKER);
  await page.route('**/v2/treasury/configuration/versions?baseVersion=1', async (route) => {
    const decision = { status: 'REJECTED', checkerId: CHECKER, decidedAt: '2026-12-28T19:00:00Z', reason: 'Too high' };
    store.versions.unshift(version(2, route.request().postDataJSON(), decision));
    await route.abort();
  });
  await open(page, '/configuration/edit');
  await page
    .getByRole('group', { name: /CUSTOMER_PAYMENTS/ })
    .getByRole('textbox', { name: 'Maximum per batch', exact: true })
    .fill('3000.25');
  await page.getByRole('button', { name: 'Review the change' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Submit for approval' }).click();

  await expect(page).toHaveURL(/configuration\/versions\/2$/);
  await expect(page.getByText('The proposal was rejected. The policy in force has not changed.')).toBeVisible();
  await expect(page.getByText('The proposal was submitted and is waiting for approval.')).toHaveCount(0);
  expect(store.versions).toHaveLength(2);
});

test('everybody with access reads the policy, and only its editors get to the editor', async ({ page }) => {
  await signIn(page, treasury(), READER);
  await page.goto('/#/organization');
  await page.getByRole('link', { name: 'Treasury Operations' }).click();
  await page.getByRole('tab', { name: 'Limits and rules' }).click();
  await expect(page).toHaveURL(/treasury\/configuration$/);
  await expect(page.getByRole('region', { name: 'Limits per service' })).toContainText('2,000.00');
  await expect(page.getByRole('link', { name: 'Propose a change' })).toHaveCount(0);
  await open(page, '/configuration/edit');
  await expect(page).toHaveURL(/#\/organization$/);
});

test('the pages speak Mexican Spanish', async ({ page }) => {
  await signIn(page, treasury(), MAKER, 'es');
  await open(page, '/configuration');
  await expect(page.getByRole('heading', { name: 'Límites y reglas de autorización' })).toBeVisible();
  await expect(page.locator('mifosx-treasury')).not.toContainText('treasury.');
  await open(page, '/configuration/edit');
  await expect(page.getByRole('button', { name: 'Revisar el cambio' })).toBeVisible();
  await expect(page.locator('mifosx-treasury')).not.toContainText('treasury.');
  await open(page, '/configuration/versions/1');
  await expect(page.getByRole('heading', { name: 'Versión 1' })).toBeVisible();
  await expect(page.locator('mifosx-treasury')).not.toContainText('treasury.');
});
