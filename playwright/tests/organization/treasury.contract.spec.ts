/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Page, test } from '@playwright/test';

// WEB-1704. Every API call is answered by an in-memory treasury with synthetic data; nothing reaches a backend.
test.use({ storageState: { cookies: [], origins: [] } });

const MAKER = { id: 4, username: 'maker', displayName: 'Ana Maker' };
const CHECKER = { id: 5, username: 'checker', displayName: 'Mariana Checker' };
const REVIEWER = [
  'READ_TREASURY',
  'APPROVE_TREASURY_BATCH'
];

function request(id: number, changes: object = {}): any {
  return {
    id,
    batchId: id,
    reference: `LOT-20261228-00000${id}`,
    businessDate: '2026-12-28',
    serviceCode: 'CUSTOMER_PAYMENTS',
    channel: 'BANORTE',
    classification: 'CUSTOMER',
    currencyCode: 'MXN',
    amount: 300.3,
    transactionCount: 1,
    officeId: 1,
    officeName: 'Head Office',
    maker: MAKER,
    submittedAt: '2026-12-28T17:06:30.218489Z',
    status: 'PENDING_CHECKER',
    processingStatus: 'DRAFT',
    risk: 'GREEN',
    requirement: 'STANDARD',
    reasons: [],
    exceptionRequired: false,
    exceptionReason: null,
    policyReference: 'TEST-POLICY-1',
    configurationVersion: 1,
    problems: [],
    permittedActions: [
      'APPROVE',
      'REJECT'
    ],
    ...changes
  };
}

const overLimit = {
  risk: 'RED',
  requirement: 'EXCEPTION',
  reasons: ['TRANSACTION_LIMIT_EXCEEDED'],
  exceptionRequired: true,
  exceptionReason: 'Agreed with the customer',
  permittedActions: [
    'REFER',
    'REJECT'
  ]
};

const detail = (item: any) => ({
  request: item,
  contentHash: String(item.contentVersion ?? 1).repeat(64),
  accountReference: 'BANORTE-CUSTOMERS',
  layoutVersion: 'TEST-PP-1',
  batchVersion: 1,
  totals: [
    { transactionType: 'CUSTOMER_WITHDRAWAL', transactionCount: item.transactionCount, amount: item.amount }
  ],
  limits: [
    {
      limit: 'BATCH',
      classification: null,
      evaluated: item.amount,
      warning: 1500.5,
      maximum: 2000,
      ceiling: 6000,
      outcome: 'WITHIN'
    }
  ],
  authorizedAmount: item.status === 'AUTHORIZED' ? item.amount : null,
  checker: item.signature ?? null,
  exceptionApprover: null
});

const processingStatus = (pending: number) => ({
  integration: {
    treasuryEnabled: true,
    dailyBatchEnabled: true,
    environment: 'TEST',
    agentIntervalMinutes: 15,
    cutoffTime: '12:00',
    authorizationDeadline: '13:45',
    transmissionTime: '14:00',
    businessTimezone: 'America/Mexico_City',
    problems: ['EXCHANGE_NOT_INSTALLED']
  },
  jobs: [],
  running: null,
  figures: {
    pendingAuthorizationBatches: pending,
    authorizedAwaitingProcessing: 0,
    expiredBatches: 0,
    publishedFiles: null,
    pendingBankResponses: null,
    unknownOutcomes: null,
    rejectedBatches: 0,
    failedBatches: 0,
    rejectedMovements: 0,
    waitingRetries: 0,
    requiringReview: 0,
    readyForReconciliation: 0
  },
  stp: {
    enabled: false,
    environment: 'DISABLED',
    contractVersion: null,
    problems: ['STP_DISABLED'],
    ordersToSend: 0,
    ordersAwaitingAnswer: 0,
    unknownOrders: 0,
    eventsToProcess: 0,
    unmatchedDeposits: 0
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

async function openOrganization(page: Page, options: { user?: any; permissions?: string[]; spanish?: boolean } = {}) {
  const user = options.user ?? CHECKER;
  const requests = [
    request(1),
    request(2, overLimit),
    request(3, { maker: CHECKER, permittedActions: ['WITHDRAW'] })
  ];
  const history = new Map<number, any[]>(
    requests.map((item) => [
      item.id,
      [
        {
          id: 1,
          type: 'STATUS_CHANGED',
          dimension: 'AUTHORIZATION',
          fromStatus: 'UNSUBMITTED',
          toStatus: 'PENDING_CHECKER',
          actor: item.maker,
          clientIp: null,
          businessDate: '2026-12-28',
          recordedAt: item.submittedAt,
          reason: null,
          contentHash: null,
          details: null
        }
      ]
    ])
  );
  /** Decisions that arrived, every other write, and answers to give instead of the next decision. */
  const backend = { requests, decisions: [] as any[], writes: [] as string[], refuse: [] as (() => object | null)[] };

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
      language: options.spanish ? { name: 'es-MX', code: 'es' } : { name: 'en-US', code: 'en' },
      session: {
        authenticated: true,
        username: user.username,
        userId: user.id,
        officeId: 1,
        officeName: 'Head Office',
        permissions: options.permissions ?? REVIEWER,
        roles: [] as object[],
        shouldRenewPassword: false
      }
    }
  );
  await page.route('**/fineract-provider/**', async (route) => {
    const sent = route.request();
    const url = new URL(sent.url());
    const path = url.pathname.split('/v2/treasury')[1];
    if (sent.method() !== 'GET') {
      backend.writes.push(`${sent.method()} ${path ?? url.pathname}`);
    }
    if (path === undefined) {
      const json = url.pathname.includes('/notifications')
        ? { pageItems: [], totalFilteredRecords: 0 }
        : url.pathname.endsWith('/currencies')
          ? { selectedCurrencyOptions: [{ code: 'MXN' }] }
          : url.pathname.endsWith('/offices')
            ? [{ id: 1, name: 'Head Office' }]
            : [];
      await route.fulfill({ json });
      return;
    }
    const [
      ,
      id,
      part
    ] = /^\/authorizations\/(\d+)(?:\/(\w+))?$/.exec(path) ?? [];
    const item = requests.find((one) => one.id === Number(id));
    if (sent.method() === 'POST') {
      const body = sent.postDataJSON();
      backend.decisions.push({ id: item.id, action: part, body });
      const refusal = backend.refuse.shift()?.();
      if (refusal !== undefined) {
        await (refusal === null ? route.abort() : route.fulfill(refusal));
        return;
      }
      const from = item.status;
      item.status = part === 'reject' ? 'REJECTED' : item.risk === 'RED' ? 'PENDING_EXCEPTION' : 'AUTHORIZED';
      item.permittedActions = [];
      item.signature = {
        user,
        decision: part === 'reject' ? 'REJECTED' : 'APPROVED',
        reason: body.reason,
        decidedAt: '2026-12-28T18:00:00Z'
      };
      history.get(item.id)!.push({
        ...history.get(item.id)![0],
        id: 2,
        fromStatus: from,
        toStatus: item.status,
        actor: user,
        reason: body.reason
      });
      await route.fulfill({ json: detail(item) });
      return;
    }
    let json: unknown = { totalFilteredRecords: 0, pageItems: [] };
    if (part === 'history') {
      json = history.get(item.id)!.filter((event) => event.id > Number(url.searchParams.get('afterId') ?? 0));
    } else if (part === 'transactions') {
      json = {
        totalFilteredRecords: 1,
        pageItems: [
          {
            lineNumber: 1,
            transactionId: 9,
            reference: 'TRX-20261228-000009',
            transactionType: 'CUSTOMER_WITHDRAWAL',
            currencyCode: 'MXN',
            amount: item.amount,
            processingStatus: 'DRAFT',
            clientId: null,
            loanId: null,
            folio: null,
            destinationAccountReference: null,
            masked: true
          }
        ]
      };
    } else if (item) {
      json = detail(item);
    } else if (path === '/authorizations') {
      const { status, submittedByMe, reference } = Object.fromEntries(url.searchParams);
      const pageItems = requests.filter(
        (one) =>
          (!status || one.status === status) &&
          (!submittedByMe || one.maker.id === user.id) &&
          (!reference || one.reference.includes(reference))
      );
      json = { totalFilteredRecords: pageItems.length, pageItems };
    } else if (path === '/processing/status') {
      json = processingStatus(requests.filter((one) => one.status === 'PENDING_CHECKER').length);
    } else if (path === '/reports/summary') {
      json = NO_MOVEMENTS;
    }
    await route.fulfill({ json });
  });
  await page.goto('/#/organization');
  return backend;
}

const card = (page: Page, title: string) => page.locator('.cards').getByRole('listitem').filter({ hasText: title });
const dialog = (page: Page) => page.getByRole('dialog');

test('a checker goes from the menu to a request, authorizes it, and nothing is sent to a bank', async ({
  page
}, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const backend = await openOrganization(page);

  await page.getByText('Treasury Operations', { exact: true }).click();
  await expect(card(page, 'Pending authorization')).toContainText('3');
  await expect(card(page, 'Pending bank responses')).toContainText('Not available');
  await expect(page.getByText('The file exchange is not installed on the server.')).toBeVisible();
  await testInfo.attach('dashboard', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });

  await page.getByRole('link', { name: 'Open inbox' }).click();
  await expect(page.getByRole('row')).toHaveCount(4);
  await expect(page.getByRole('row', { name: /LOT-20261228-000003/ })).toContainText('Your request');
  await page.getByRole('searchbox', { name: 'Search by reference' }).fill('000001');
  await expect(page.getByRole('row')).toHaveCount(2);
  await expect(page).toHaveURL(/reference=000001/);
  await testInfo.attach('inbox', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  await page.getByRole('link', { name: 'Review LOT-20261228-000001' }).click();

  await expect(page.getByText('300.30 MXN').first()).toBeVisible();
  await expect(page.getByRole('row', { name: /TRX-20261228-000009/ })).toContainText('Hidden');
  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(dialog(page)).toContainText('LOT-20261228-000001');
  await dialog(page).getByRole('button', { name: 'Approve', exact: true }).click();

  await expect(page.getByText('The batch is authorized. Nothing has been sent to the bank.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reject', exact: true })).toHaveCount(0);
  expect(backend.decisions).toHaveLength(1);
  expect(Object.keys(backend.decisions[0].body).sort()).toEqual([
    'contentHash',
    'idempotencyKey',
    'reason'
  ]);
  expect(backend.writes).toEqual(['POST /authorizations/1/approve']);

  await page.reload();
  await expect(page.getByText('Mariana Checker').first()).toBeVisible();
  // The role, the name and the date of a signature each have a line of their own; only a reason is in italics.
  const signature = page.locator('.signatures > li').filter({ hasText: 'Mariana Checker' });
  await expect(signature.locator('strong')).toHaveCSS('display', 'block');
  await expect(signature.locator('strong')).toHaveCSS('font-style', 'normal');
  await testInfo.attach('signatures', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  await page.getByRole('link', { name: 'Back to the inbox' }).click();
  await expect(page.getByRole('searchbox', { name: 'Search by reference' })).toHaveValue('000001');
  await expect(page.getByText('No requests match the filters.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a request that changed has to be reviewed again before it is referred to an executive', async ({ page }) => {
  const backend = await openOrganization(page);
  backend.refuse.push(() => {
    Object.assign(backend.requests[1], { amount: 999.99, contentVersion: 2 });
    return { status: 409, json: { userMessageGlobalisationCode: 'error.msg.treasury.conflict', errors: [] } };
  });
  await page.goto('/#/organization/treasury/authorizations/2');

  await page.getByRole('button', { name: 'Approve and refer' }).click();
  await dialog(page).getByRole('textbox').fill('Known supplier');
  await dialog(page).getByRole('button', { name: 'Approve and refer' }).click();

  await expect(page.getByText('The request changed or somebody else decided first.', { exact: false })).toBeVisible();
  await expect(page.getByText('999.99 MXN').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve and refer' })).toHaveCount(0);
  await page.getByRole('button', { name: 'I have reviewed it' }).click();
  await page.getByRole('button', { name: 'Approve and refer' }).click();
  await dialog(page).getByRole('textbox').fill('Known supplier');
  await dialog(page).getByRole('button', { name: 'Approve and refer' }).click();

  await expect(page.getByText('The batch now waits for an executive.', { exact: false })).toBeVisible();
  const [
    stale,
    current
  ] = backend.decisions.map((decision) => decision.body);
  expect(stale.contentHash).toBe('1'.repeat(64));
  expect(current.contentHash).toBe('2'.repeat(64));
  expect(current.idempotencyKey).not.toBe(stale.idempotencyKey);
});

test('a rejection needs a reason, and is repeated with the same key when the answer got lost', async ({ page }) => {
  const backend = await openOrganization(page);
  backend.refuse.push(() => null);
  await page.goto('/#/organization/treasury/authorizations/1');

  await page.getByRole('button', { name: 'Reject', exact: true }).click();
  await dialog(page).getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(dialog(page)).toContainText('Enter a reason.');
  await dialog(page).getByRole('textbox').fill('Wrong account');
  await dialog(page).getByRole('button', { name: 'Reject', exact: true }).click();

  await expect(page.getByText('The server did not confirm your decision', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Send again' }).click();

  await expect(page.getByRole('listitem').filter({ hasText: 'Wrong account' }).first()).toBeVisible();
  expect(backend.decisions).toHaveLength(2);
  expect(backend.decisions[1]).toEqual(backend.decisions[0]);
});

test('makers cannot decide on their own request, and nobody enters without permission', async ({ page, context }) => {
  await openOrganization(page);
  await page.goto('/#/organization/treasury/authorizations/3');
  await expect(page.getByText('You submitted this request, so another user has to review it.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0);

  // Another number in the address is another request, not the one that was open.
  await page.goto('/#/organization/treasury/authorizations/1');
  await expect(page.getByRole('heading', { name: 'LOT-20261228-000001' })).toBeVisible();
  await expect(page.getByText('LOT-20261228-000003')).toHaveCount(0);

  const other = await context.newPage();
  await openOrganization(other, { permissions: ['READ_OFFICE'] });
  await expect(other.getByText('Manage Offices', { exact: true })).toBeVisible();
  await expect(other.getByText('Treasury Operations')).toHaveCount(0);
  await other.goto('/#/organization/treasury/authorizations');
  await expect(other).toHaveURL(/#\/organization$/);
});

test('works in Mexican Spanish on a phone', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openOrganization(page, { spanish: true });
  await page.goto('/#/organization/treasury/authorizations');

  const row = page.getByRole('row', { name: /LOT-20261228-000001/ });
  await expect(row).toContainText('Pendiente de autorizador');
  const box = (await row.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await expect(page.getByRole('columnheader')).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Ordenar por' }).click();
  await page.getByRole('option', { name: 'Monto' }).click();
  await expect(page).toHaveURL(/sort=amount&order=desc/);
  await testInfo.attach('phone', { body: await page.screenshot({ fullPage: true }), contentType: 'image/png' });
  await row.getByRole('link', { name: 'LOT-20261228-000001', exact: true }).click();
  await expect(page.getByText('Su decisión no envía nada al banco.')).toBeVisible();
});
