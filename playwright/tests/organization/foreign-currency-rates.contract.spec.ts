/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { expect, Locator, Page, test } from '@playwright/test';

// WEB-1863 FE-01. In-memory branch rates answer with the shapes of the savings plugin; nothing reaches a backend.
// The browser is a day ahead of the business date, which has to come from the server.
test.use({ storageState: { cookies: [], origins: [] }, timezoneId: 'Pacific/Kiritimati' });

const TODAY = '2027-01-01';
const OPERATOR = 4;
const OTHER = 5;
const MATRIZ = { id: 2, name: 'Matriz' };
const SILAO = { id: 3, name: 'Silao' };
const ALL = [
  'READ',
  'CREATE',
  'PUBLISH'
].map((action) => `${action}_BASE_TELLER_FX_RATE`);

interface Revision {
  id: number;
  officeId: number;
  effectiveDate: string;
  version: number;
  status: string;
  [field: string]: unknown;
}

function backend() {
  return {
    revisions: [] as Revision[],
    /** Teller sessions per branch, and how many of them signed in after the last publication. */
    sessions: { [MATRIZ.id]: { active: 2, updated: 0 } } as Record<number, { active: number; updated: number }>,
    pending: false,
    writes: [] as { path: string; raw: string; body: any }[]
  };
}
type Backend = ReturnType<typeof backend>;

/** Saves numbers as the backend writes them, so the page has to read and add them exactly. */
function save(
  store: Backend,
  officeId: number,
  values: Partial<Revision> & { rate: number; buy: number; sell: number }
) {
  const { rate, buy, sell, ...rest } = values;
  const effectiveDate = rest.effectiveDate ?? TODAY;
  const previous = store.revisions.find((r) => r.officeId === officeId && r.effectiveDate === effectiveDate);
  const at = `${effectiveDate}T15:00:00Z`;
  store.revisions.unshift({
    id: store.revisions.length + 1,
    officeId,
    officeName: officeId === MATRIZ.id ? MATRIZ.name : SILAO.name,
    effectiveDate,
    baseCurrency: 'USD',
    quoteCurrency: 'MXN',
    dailyBaseRate: rate,
    buyPoints: buy,
    sellPoints: sell,
    purchaseRate: Number((rate + buy).toFixed(4)),
    saleRate: Number((rate + sell).toFixed(4)),
    version: (previous?.version ?? 0) + 1,
    status: 'PUBLISHED',
    createdBy: OPERATOR,
    createdAt: at,
    ...(rest.status === 'DRAFT' ? {} : { publishedBy: rest.createdBy ?? OPERATOR, publishedAt: at }),
    ...(previous ? { previousRevisionId: previous.id } : {}),
    ...rest
  });
}

const refused = (code: string) => ({
  status: 403,
  json: {
    userMessageGlobalisationCode: 'validation.msg.domain.rule.violation',
    errors: [{ userMessageGlobalisationCode: `error.msg.base.teller.fx.${code}` }]
  }
});

function activation(store: Backend, branch: typeof MATRIZ) {
  const publishedRevision = store.revisions.find(
    (r) => r.officeId === branch.id && r.status === 'PUBLISHED' && r.effectiveDate === TODAY
  );
  const { active, updated } = store.sessions[branch.id] ?? { active: 0, updated: 0 };
  const status = !publishedRevision
    ? 'NO_PUBLISHED_RATE'
    : !active
      ? 'NO_ACTIVE_SESSION'
      : updated < active
        ? 'RESTART_PENDING'
        : 'SYNCHRONIZED';
  return {
    officeId: branch.id,
    officeName: branch.name,
    effectiveDate: TODAY,
    status,
    activeSessions: active,
    sessionsPendingRestart: publishedRevision ? active - updated : 0,
    restartRequired: status === 'RESTART_PENDING',
    ...(publishedRevision ? { publishedRevision } : {})
  };
}

function answer(store: Backend, method: string, url: URL, raw: string | null): any {
  const path = url.pathname.split('/api')[1];
  const body = raw ? JSON.parse(raw) : undefined;
  if (path.endsWith('/rates/context')) {
    return {
      json: {
        operatorId: OPERATOR,
        businessDate: TODAY,
        branches: [
          MATRIZ,
          SILAO
        ],
        currencies: [
          { code: 'MXN', name: 'Mexican Peso', decimalPlaces: 2 },
          { code: 'USD', name: 'US Dollar', decimalPlaces: 2 }
        ],
        nationalCurrency: 'MXN',
        rateConvention: 'MXN_PER_USD',
        pointsConvention: 'SIGNED_ADDITIVE',
        rateDisplayDecimals: 4,
        capabilities: {
          publicationEnabled: true,
          executionEnabled: false,
          checksSupported: false,
          vouchersSupported: false,
          blockers: []
        },
        branchActivations: [
          activation(store, MATRIZ),
          activation(store, SILAO)
        ]
      }
    };
  }
  if (path.includes('/v2/foreign-currency/rates') && method === 'POST') {
    store.writes.push({ path, raw: raw!, body });
    const latest = (officeId: number) =>
      store.revisions.find((r) => r.officeId === officeId && r.effectiveDate === body.effectiveDate)?.version ?? 0;
    const stale = body.branches.some((branch: any) => branch.expectedVersion !== latest(branch.officeId));
    if (stale) return refused(path.endsWith('/preview') ? 'version.conflict' : 'preview.stale');
    if (path.endsWith('/preview')) {
      return {
        json: {
          ...body,
          previewToken: `token-${store.writes.length}`,
          changes: body.branches.map((proposed: any) => ({
            branch: proposed.officeId === MATRIZ.id ? MATRIZ : SILAO,
            proposed,
            purchaseRate: Number((body.dailyBaseRate + proposed.buyPoints).toFixed(4)),
            saleRate: Number((body.dailyBaseRate + proposed.sellPoints).toFixed(4))
          }))
        }
      };
    }
    const publish = path.endsWith('/publish');
    if (publish && store.pending) {
      return { json: { status: 'PENDING_APPROVAL', commandId: 54, revisions: [], branchActivations: [] } };
    }
    for (const branch of body.branches) {
      save(store, branch.officeId, {
        rate: body.dailyBaseRate,
        buy: branch.buyPoints,
        sell: branch.sellPoints,
        status: publish ? 'PUBLISHED' : 'DRAFT'
      });
      if (publish && store.sessions[branch.officeId]) store.sessions[branch.officeId].updated = 0;
    }
    return { json: publish ? { status: 'PUBLISHED', revisions: [], branchActivations: [] } : [] };
  }
  if (path.endsWith('/v2/foreign-currency/rates')) {
    const query = (name: string) => url.searchParams.get(name);
    const offset = Number(query('offset') ?? 0);
    return {
      json: store.revisions
        .filter((r) => !query('effectiveDate') || r.effectiveDate === query('effectiveDate'))
        .filter((r) => !query('officeId') || r.officeId === Number(query('officeId')))
        .filter((r) => !query('status') || r.status === query('status'))
        .slice(offset, offset + Number(query('limit') ?? 100))
    };
  }
  if (path.includes('/notifications')) return { json: { pageItems: [], totalFilteredRecords: 0 } };
  return { json: [] };
}

async function open(page: Page, store: Backend, permissions = ALL): Promise<Locator> {
  await page.addInitScript((granted) => {
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        username: 'operator',
        userId: 4,
        officeId: 1,
        officeName: 'Head Office',
        permissions: granted,
        roles: [],
        shouldRenewPassword: false
      })
    );
  }, permissions);
  await page.route('**/fineract-provider/**', async (route) => {
    const sent = route.request();
    await route.fulfill(answer(store, sent.method(), new URL(sent.url()), sent.postData()));
  });
  await page.goto('/#/organization/foreign-currency/rates');
  const rates = page.locator('mifosx-fx-rates');
  await expect(rates.getByRole('heading', { name: 'Foreign Exchange' })).toBeVisible();
  await expect(rates.locator('tr[data-branch]')).toHaveCount(2);
  return rates;
}

const branch = (rates: Locator, { id }: { id: number }) => rates.locator(`tr[data-branch="${id}"]`);
const status = (rates: Locator, of: { id: number }) => branch(rates, of).locator('[data-status]');
const dailyRate = (rates: Locator) => rates.getByRole('textbox', { name: /^Exchange rate for/ });
const points = (rates: Locator, of: { name: string }, side: 'Buy' | 'Sell') =>
  rates.getByRole('textbox', { name: `${side} points · ${of.name}` });

async function type(rates: Locator, of: typeof MATRIZ, buy: string, sell: string) {
  await points(rates, of, 'Buy').fill(buy);
  await points(rates, of, 'Sell').fill(sell);
}

async function confirm(page: Page, rates: Locator) {
  await rates.getByRole('button', { name: 'Update branch points' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Update branch points' }).click();
}

test('publishes the reviewed rates of the selected branch and nothing else', async ({ page }) => {
  const store = backend();
  save(store, SILAO.id, { rate: 18.1, buy: -0.4, sell: 0.4 });
  const rates = await open(page, store);
  await expect(rates.locator('.fx-context')).toContainText('01 January 2027');

  await dailyRate(rates).fill('18.2500');
  await type(rates, MATRIZ, '-0.4500', '+0.3500');
  await expect(branch(rates, MATRIZ)).toContainText('17.8000');
  await expect(branch(rates, MATRIZ)).toContainText('18.6000');
  await expect(branch(rates, SILAO)).toContainText('17.7000');
  await expect(rates.getByText('1 of 2 selected')).toBeVisible();

  const update = rates.getByRole('button', { name: 'Update branch points' });
  await update.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Are you sure you want to update the branch points?');
  await expect(dialog).toContainText(
    'Branches must restart their teller session to operate with the new exchange rates.'
  );
  await expect(dialog).toContainText('17.8000 / 18.6000');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(update).toBeFocused();
  expect(store.writes.filter(({ path }) => path.endsWith('/publish'))).toHaveLength(0);

  await confirm(page, rates);
  await expect(rates.locator('[data-outcome="PUBLISHED"]')).toContainText('Points updated. Branches: 1');
  const sent = store.writes.filter(({ path }) => path.endsWith('/publish'));
  expect(sent).toHaveLength(1);
  expect(sent[0].body).toEqual({
    effectiveDate: TODAY,
    baseCurrency: 'USD',
    quoteCurrency: 'MXN',
    dailyBaseRate: 18.25,
    branches: [{ officeId: MATRIZ.id, expectedVersion: 0, buyPoints: -0.45, sellPoints: 0.35 }],
    previewToken: 'token-2'
  });
  // Numbers, as typed, and not text or floating-point results.
  expect(sent[0].raw).toContain('"dailyBaseRate":18.25');

  await expect(status(rates, MATRIZ)).toHaveAttribute('data-status', 'RESTART_PENDING');
  await expect(status(rates, SILAO)).toHaveAttribute('data-status', 'NO_ACTIVE_SESSION');
  const newest = rates.locator('mifosx-fx-rate-history tbody tr').first();
  await expect(newest).toContainText('Matriz');
  await expect(newest).toContainText('17.8000 / 18.6000');
});

test('follows the restart of teller sessions without touching what is being typed', async ({ page }) => {
  const store = backend();
  save(store, MATRIZ.id, { rate: 18.25, buy: -0.45, sell: 0.35 });
  const rates = await open(page, store);
  await type(rates, SILAO, '-0.1111', '+0.2222');
  await expect(status(rates, MATRIZ)).toHaveAttribute('data-status', 'RESTART_PENDING');
  await expect(branch(rates, MATRIZ)).toContainText('Updated sessions: 0 of 2');

  store.sessions[MATRIZ.id].updated = 2;
  await rates.getByRole('button', { name: 'Refresh status' }).click();
  await expect(status(rates, MATRIZ)).toHaveAttribute('data-status', 'SYNCHRONIZED');
  await expect(points(rates, SILAO, 'Buy')).toHaveValue('-0.1111');

  await page.route('**/rates/context', (route) => route.abort());
  await rates.getByRole('button', { name: 'Refresh status' }).click();
  await expect(status(rates, MATRIZ)).toHaveAttribute('data-status', 'UNAVAILABLE');
  await expect(points(rates, SILAO, 'Buy')).toHaveValue('-0.1111');
});

test('stops a publication that another user has overtaken', async ({ page }) => {
  const store = backend();
  save(store, MATRIZ.id, { rate: 18.25, buy: -0.45, sell: 0.35 });
  const rates = await open(page, store);
  await type(rates, MATRIZ, '-0.55', '+0.45');
  await rates.getByRole('button', { name: 'Update branch points' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  save(store, MATRIZ.id, { rate: 18.31, buy: -0.3, sell: 0.3, createdBy: OTHER });
  await page.getByRole('dialog').getByRole('button', { name: 'Update branch points' }).click();

  await expect(rates.locator('[data-outcome="REJECTED"]')).toBeVisible();
  expect(store.revisions).toHaveLength(2);
  await expect(points(rates, MATRIZ, 'Buy')).toHaveValue('-0.55');
  await expect(dailyRate(rates)).toHaveValue('18.2500');
  await branch(rates, MATRIZ).getByRole('button', { name: 'Use the latest values' }).click();
  await expect(points(rates, MATRIZ, 'Buy')).toHaveValue('-0.3000');
  await expect(dailyRate(rates)).toHaveValue('18.3100');
});

test('tells a request that waits for approval from a publication', async ({ page }) => {
  const store = backend();
  store.pending = true;
  const rates = await open(page, store);
  await dailyRate(rates).fill('18.25');
  await type(rates, MATRIZ, '-0.45', '+0.35');
  await confirm(page, rates);
  await expect(rates.locator('[data-outcome="PENDING"]')).toContainText('Request: 54');
  await expect(status(rates, MATRIZ)).toHaveAttribute('data-status', 'NO_PUBLISHED_RATE');

  save(store, MATRIZ.id, { rate: 18.25, buy: -0.45, sell: 0.35 });
  await rates.getByRole('button', { name: 'Refresh status' }).click();
  await expect(rates.locator('[data-outcome="PUBLISHED"]')).toBeVisible();
});

test('offers each user only what the permissions allow', async ({ page }) => {
  const store = backend();
  save(store, MATRIZ.id, { rate: 18.25, buy: -0.45, sell: 0.35, status: 'DRAFT', createdBy: OTHER });
  let rates = await open(page, store, [
    ALL[0],
    ALL[2]
  ]);
  await expect(rates.getByRole('button', { name: 'Save draft' })).toHaveCount(0);
  await expect(rates.getByRole('textbox')).toHaveCount(0);
  await rates.getByRole('checkbox', { name: 'Select Matriz' }).check();
  await confirm(page, rates);
  await expect(rates.locator('[data-outcome="PUBLISHED"]')).toBeVisible();

  const reader = await page.context().newPage();
  rates = await open(reader, store, [ALL[0]]);
  await expect(rates.getByRole('button', { name: 'Update branch points' })).toHaveCount(0);
  await expect(rates.getByRole('checkbox')).toHaveCount(0);
  await expect(branch(rates, MATRIZ)).toContainText('17.8000');
});

test('opens a past day as a read-only record', async ({ page }) => {
  const store = backend();
  save(store, MATRIZ.id, { rate: 18.19, buy: -0.48, sell: 0.38, effectiveDate: '2026-12-30' });
  const rates = await open(page, store);
  await expect(points(rates, MATRIZ, 'Buy')).toHaveValue('-0.4800');
  await expect(rates.getByText('Previous value: 18.1900, published for 30 December 2026')).toBeVisible();
  await rates.getByRole('button', { name: 'Previous month' }).click();
  await rates.locator('.mat-calendar-body-cell', { hasText: /^\s*30\s*$/ }).click();
  await expect(rates.locator('.fx-context')).toContainText('30 December 2026');
  await expect(branch(rates, MATRIZ)).toContainText('17.7100');
  await expect(rates.getByRole('textbox')).toHaveCount(0);
  await rates.getByRole('button', { name: 'Go to the business date' }).click();
  await expect(rates.locator('.fx-context')).toContainText('01 January 2027');
});

test('fits a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const store = backend();
  save(store, MATRIZ.id, { rate: 18.25, buy: -0.45, sell: 0.35 });
  const rates = await open(page, store);
  await expect(rates.getByText('Select all branches')).toBeVisible();
  const row = await branch(rates, MATRIZ).boundingBox();
  const state = await status(rates, MATRIZ).boundingBox();
  expect(row!.x + row!.width).toBeLessThanOrEqual(390);
  expect(state!.x + state!.width).toBeLessThanOrEqual(row!.x + row!.width);
});
