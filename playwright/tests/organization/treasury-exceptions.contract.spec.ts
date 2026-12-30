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
const EXECUTIVE = 7;
const PERMISSIONS: Record<number, string[]> = {
  [MAKER]: [
    'READ_TREASURY',
    'CREATE_TREASURY_BATCH'
  ],
  [CHECKER]: [
    'READ_TREASURY',
    'APPROVE_TREASURY_BATCH'
  ],
  [EXECUTIVE]: [
    'READ_TREASURY',
    'APPROVE_TREASURY_EXCEPTION'
  ]
};
const HASH = '407bace6b74ae7e733c49f7f28591f00b5fb39f0b6b167ced5d025c17cfb412e';

/** What the backend holds, shared by the users that sign in one after the other. */
function treasury() {
  return {
    requests: [
      { id: 5, status: 'PENDING_EXCEPTION', amount: 1250.75, problems: [] as string[], executive: null as any },
      { id: 6, status: 'PENDING_EXCEPTION', amount: 1999.99, problems: [] as string[], executive: null as any }
    ],
    calls: [] as { path: string; body: any }[]
  };
}

function request({ id, status, amount, problems }: any, userId: number) {
  const pending = status === 'PENDING_EXCEPTION' && userId === EXECUTIVE;
  return {
    id,
    batchId: id + 10,
    reference: `LOT-20261228-00000${id}`,
    businessDate: '2026-12-28',
    serviceCode: 'CUSTOMER_PAYMENTS',
    channel: 'BANORTE',
    classification: 'CUSTOMER',
    currencyCode: 'MXN',
    amount,
    transactionCount: 1,
    officeId: 1,
    officeName: 'Head Office',
    maker: { id: MAKER, username: 'maker', displayName: 'Ana Maker' },
    submittedAt: '2026-12-28T17:06:30Z',
    status,
    processingStatus: status === 'REJECTED' ? 'CANCELLED' : 'DRAFT',
    risk: 'RED',
    requirement: 'EXCEPTION',
    reasons: ['TRANSACTION_LIMIT_EXCEEDED'],
    exceptionRequired: true,
    exceptionReason: 'Agreed with the customer',
    policyReference: 'TEST-POLICY-1',
    configurationVersion: 1,
    problems,
    permittedActions: !pending ? [] : problems.length ? ['REJECT_EXCEPTION'] : [
            'APPROVE_EXCEPTION',
            'REJECT_EXCEPTION'
          ]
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
  if (path.endsWith('/v2/treasury/exceptions')) {
    const status = url.searchParams.get('status');
    const pageItems = store.requests.filter((item) => !status || item.status === status);
    return {
      json: { totalFilteredRecords: pageItems.length, pageItems: pageItems.map((item) => request(item, userId)) }
    };
  }
  const authorization = /\/v2\/treasury\/(authorizations|exceptions)\/(\d+)(?:\/(\w+))?$/.exec(path);
  if (authorization) {
    const item = store.requests.find(({ id }) => id === Number(authorization[2]))!;
    const action = authorization[3];
    if (action === 'transactions') return { json: { totalFilteredRecords: 0, pageItems: [] } };
    if (action === 'history') return { json: [] };
    if (action && method === 'POST') {
      store.calls.push({ path, body });
      if (item.problems.length && action === 'approve') return refused(403, 'configuration.changed');
      item.status = action === 'approve' ? 'AUTHORIZED' : 'REJECTED';
      item.executive = {
        user: { id: userId, username: 'executive', displayName: 'Roberto Executive' },
        decision: action === 'approve' ? 'APPROVED' : 'REJECTED',
        reason: body.reason,
        decidedAt: '2026-12-28T18:00:00Z'
      };
    }
    return {
      json: {
        request: request(item, userId),
        contentHash: HASH,
        accountReference: 'CUSTOMERS',
        layoutVersion: 'TEST-PP-1',
        batchVersion: 1,
        totals: [{ transactionType: 'CUSTOMER_WITHDRAWAL', transactionCount: 1, amount: item.amount }],
        limits: [
          {
            limit: 'TRANSACTION',
            classification: null,
            evaluated: item.amount,
            warning: null,
            maximum: 1000,
            ceiling: 5000,
            outcome: 'EXCEEDED'
          }
        ],
        authorizedAmount: item.status === 'AUTHORIZED' ? item.amount : null,
        checker: {
          user: { id: CHECKER, username: 'checker', displayName: 'Mariana Checker' },
          decision: 'APPROVED',
          reason: 'Reviewed with the branch',
          decidedAt: '2026-12-28T17:30:00Z'
        },
        exceptionApprover: item.executive
      }
    };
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
  await page.unrouteAll({ behavior: 'ignoreErrors' });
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

test('an executive approves one exception with a justification and rejects another', async ({ page }) => {
  const store = treasury();
  await signIn(page, store, EXECUTIVE);
  await open(page, '/exceptions');
  await expect(page.getByRole('tab', { name: 'Executive exceptions' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'LOT-20261228-000005' })).toContainText('1,250.75');

  await page.getByRole('link', { name: 'Review LOT-20261228-000005' }).click();
  await expect(page.getByText('It does not change any limit.')).toBeVisible();
  await expect(page.locator('mifosx-authorization-detail mifosx-exceeded-limits')).toContainText('250.75');
  await page.getByRole('button', { name: 'Approve exception' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Approve exception' }).click();
  await expect(dialog.getByText('Enter a reason.')).toBeVisible();
  expect(store.calls).toHaveLength(0);
  await dialog.getByRole('textbox').fill('Agreed by the committee');
  await dialog.getByRole('button', { name: 'Approve exception' }).click();

  await expect(page.getByText('The batch is authorized. Nothing has been sent to the bank.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve exception' })).toHaveCount(0);
  expect(store.calls).toEqual([
    {
      path: '/v2/treasury/exceptions/5/approve',
      body: { contentHash: HASH, reason: 'Agreed by the committee', idempotencyKey: expect.any(String) }
    }
  ]);

  await open(page, '/exceptions/6');
  await page.getByRole('button', { name: 'Reject exception' }).click();
  await dialog.getByRole('textbox').fill('Too much for one customer');
  await dialog.getByRole('button', { name: 'Reject exception' }).click();
  await expect(page.getByText('The batch was rejected.')).toBeVisible();
  expect(store.calls[1]).toMatchObject({ path: '/v2/treasury/exceptions/6/reject' });

  await open(page, '/exceptions');
  await expect(page.getByText('No batch is waiting for an executive decision.')).toBeVisible();
});

test('an exception signed under an earlier configuration can only be rejected', async ({ page }) => {
  const store = treasury();
  store.requests[0].problems.push('CONFIGURATION_CHANGED');
  await signIn(page, store, EXECUTIVE);
  await open(page, '/exceptions/5');
  await expect(page.getByText('The treasury configuration changed after this request was submitted')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve exception' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reject exception' })).toBeEnabled();
});

test('only an executive gets to the exceptions', async ({ page }) => {
  await signIn(page, treasury(), CHECKER);
  for (const path of [
    '/exceptions',
    '/exceptions/5'
  ]) {
    await open(page, path);
    await expect(page).toHaveURL(/#\/organization$/);
  }
  await open(page, '/authorizations');
  await expect(page).toHaveURL(/treasury\/authorizations$/);
  await expect(page.getByRole('tab', { name: 'Executive exceptions' })).toHaveCount(0);

  await signIn(page, treasury(), EXECUTIVE);
  await open(page, '/authorizations');
  await page.getByRole('tab', { name: 'Executive exceptions' }).click();
  await expect(page).toHaveURL(/treasury\/exceptions$/);
});

test('the pages speak Mexican Spanish', async ({ page }) => {
  await signIn(page, treasury(), EXECUTIVE, 'es');
  await open(page, '/exceptions/5');
  await expect(page.getByRole('button', { name: 'Aprobar excepción' })).toBeVisible();
  await expect(page.getByText('No cambia ningún límite.')).toBeVisible();
  await expect(page.locator('mifosx-treasury')).not.toContainText('treasury.');
  await open(page, '/exceptions?status=ALL');
  await expect(page.getByRole('row').filter({ hasText: 'LOT-20261228-000005' })).toContainText(
    'Pendiente de ejecutivo'
  );
  await expect(page.locator('mifosx-treasury')).not.toContainText('treasury.');
});
