import { test as base, expect, Page } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';

/**
 * WEB-1671 financial panel (v1.2 of the WEB-1481 operations dashboard). Every `/v2/financial-panel/*` read is
 * answered with typed BE-01 shapes; any write is recorded and refused.
 */
const test = base.extend<{ operationsPermissions: string[] }>({
  operationsPermissions: [
    ['ALL_FUNCTIONS'],
    { option: true }
  ]
});
type Section = 'PROSPECTS' | 'CREDITS' | 'COLLECTIONS';
interface Task {
  taskKey: string;
  section: Section;
  customerName: string;
  applicationId: string | null;
  stage: string;
  days: number | null;
  light: string;
  action: string;
  actionOn: string | null;
  productName: string;
  productType: string;
  clientId: number | null;
  loanId?: number;
  responsible: string;
  score?: number;
}
let writes: string[];
let requests: URL[];
let failSummary: boolean;
let reportFailure: number | null;
const evidence = 'test-results/operations/evidence';
const panel = (page: Page) => page.locator('mifosx-operations-dashboard');
let tasks: Task[];
const taskFixtures: Task[] = [
  {
    taskKey: 'REGISTRATION-1',
    section: 'PROSPECTS',
    customerName: 'María Fernanda López',
    applicationId: 'SOL-26-0481212',
    stage: 'ACTION_REQUIRED',
    days: 12,
    light: 'RED',
    action: 'Human review requested',
    actionOn: '2026-01-08T15:00:00Z',
    productName: 'Simple credit',
    productType: 'CREDIT',
    clientId: 201,
    responsible: 'Assigned Officer',
    score: 72
  },
  {
    taskKey: 'REGISTRATION-2',
    section: 'PROSPECTS',
    customerName: 'Synthetic Eleven',
    applicationId: 'SOL-26-0000011',
    stage: 'KYC_VERIFICATION',
    days: 11,
    light: 'RED',
    action: 'KYC requested',
    actionOn: '2026-01-09T10:00:00Z',
    productName: 'Simple credit',
    productType: 'CREDIT',
    clientId: 202,
    responsible: 'Assigned Officer'
  },
  {
    taskKey: 'REGISTRATION-3',
    section: 'PROSPECTS',
    customerName: 'Synthetic Upload',
    applicationId: 'SOL-26-0000003',
    stage: 'DOCUMENTATION_IN_PROGRESS',
    days: 2,
    light: 'YELLOW',
    action: 'Documents uploaded',
    actionOn: '2026-01-18T09:00:00Z',
    productName: 'Simple credit',
    productType: 'CREDIT',
    clientId: null,
    responsible: 'Prospect'
  },
  {
    taskKey: 'CRM-SOL-D1',
    section: 'PROSPECTS',
    customerName: 'Synthetic Depositor',
    applicationId: 'SOL-D1',
    stage: 'NEW',
    days: null,
    light: 'UNKNOWN',
    action: '',
    actionOn: null,
    productName: 'Term deposit',
    productType: 'DEPOSIT',
    clientId: null,
    responsible: 'CRM desk'
  },
  {
    taskKey: 'LOAN-1',
    section: 'CREDITS',
    customerName: 'Synthetic Credit',
    applicationId: 'SOL-C1',
    stage: 'APPROVAL',
    days: 7,
    light: 'ORANGE',
    action: 'Credit analysis completed',
    actionOn: '2026-01-13T10:00:00Z',
    productName: 'Simple credit',
    productType: 'CREDIT',
    clientId: 101,
    loanId: 1,
    responsible: 'Credit Analyst',
    score: 72
  },
  {
    taskKey: 'LOAN-300',
    section: 'COLLECTIONS',
    customerName: 'Synthetic Arrears',
    applicationId: null,
    stage: 'IN_ARREARS',
    days: 8,
    light: 'ORANGE',
    action: 'Repayment recorded',
    actionOn: '2026-01-12T10:00:00Z',
    productName: 'Simple credit',
    productType: 'CREDIT',
    clientId: 130,
    loanId: 300,
    responsible: 'Ana Officer'
  }
];

function taskBody(task: Task) {
  return {
    taskKey: task.taskKey,
    section: task.section,
    applicationId: task.applicationId,
    references: {
      prospectId: task.taskKey.startsWith('REGISTRATION-') ? Number(task.taskKey.split('-')[1]) : null,
      prospectExternalRef: null,
      clientId: task.clientId,
      loanId: task.loanId ?? null,
      loanAccountNo: task.loanId ? String(task.loanId).padStart(9, '0') : null
    },
    customerName: task.customerName,
    product: { productId: 1, productName: task.productName, productType: task.productType },
    stage: { code: task.stage, sourceStage: null, status: null, crmStatus: null, displayName: task.stage },
    officeId: 1,
    officeName: 'Synthetic Central',
    responsible: { name: task.responsible, staffId: 7, userId: null, department: null, source: 'synthetic' },
    pendingTask: null,
    pendingRequirements: [],
    lastAction: task.actionOn
      ? {
          type: 'STAGE_EVENT',
          description: task.action,
          occurredOn: task.actionOn,
          timestampPrecision: 'INSTANT',
          responsible: task.responsible,
          responsibleType: 'USER',
          source: 'synthetic',
          sourceReference: '1'
        }
      : null,
    aging: {
      daysSinceLastAction: task.days,
      trafficLight: task.light,
      basis: 'LAST_RECORDED_ACTION',
      unit: 'CALENDAR_DAYS',
      unknownReason: task.days === null ? 'NO_RECORDED_ACTION' : null
    },
    // BE-01 never sends a score for deposit or investment prospects.
    score: task.score ? { state: 'FINALIZED', finalScore: task.score, outcome: 'HUMAN_REVIEW' } : null,
    collection:
      task.section === 'COLLECTIONS'
        ? {
            status: 'IN_ARREARS',
            delinquencyClassification: 'RANGE_1',
            classifiedOn: '2026-01-16',
            overdueSince: '2026-01-15',
            overdueAmount: 150,
            currencyCode: 'USD',
            delinquencyPaused: false,
            disbursedOn: '2026-01-05'
          }
        : null,
    record: { type: 'TASK', key: task.taskKey, path: null, historyPath: null },
    sync:
      task.section === 'COLLECTIONS'
        ? { source: 'MIFOS_X', status: 'LIVE', observedAt: null }
        : { source: 'TWENTY_CRM', status: 'AVAILABLE', observedAt: '2026-01-20T11:59:40Z' }
  };
}

function summary() {
  const sections = ([
      'PROSPECTS',
      'CREDITS',
      'COLLECTIONS'
    ] as Section[]).map((section) => {
    const rows = tasks.filter((task) => task.section === section);
    const count = (light: string) => rows.filter((task) => task.light === light).length;
    return {
      section,
      authorized: true,
      population: rows.length,
      pending: rows.length,
      aging: {
        none: 0,
        yellow: count('YELLOW'),
        orange: count('ORANGE'),
        red: count('RED'),
        unknown: count('UNKNOWN')
      },
      overThreshold: count('RED'),
      coverage: []
    };
  });
  return {
    businessDate: '2026-01-20',
    generatedAt: '2026-01-20T12:00:01Z',
    officeId: null,
    agingUnit: 'CALENDAR_DAYS',
    inactiveThresholdDays: 10,
    sections,
    totals: { pending: tasks.length, yellow: 1, orange: 2, red: 2, unknown: 1 },
    prospectTenDayTarget: { thresholdDays: 10, target: 0, actual: 2, met: false },
    deduplication: { registrationsFoldedIntoApplications: 0, rules: [] },
    sources: [
      {
        source: 'TWENTY_CRM',
        scope: 'CREDIT_PIPELINE',
        status: 'AVAILABLE',
        observedAt: '2026-01-20T11:59:40Z',
        maxAgeSeconds: 60,
        staleCount: 0
      },
      { source: 'MIFOS_X', scope: 'MIFOS_X', status: 'LIVE', observedAt: null, maxAgeSeconds: null, staleCount: null }
    ]
  };
}

function taskPage(url: URL) {
  const params = url.searchParams;
  const section = params.get('section');
  const q = params.get('q')?.toLowerCase() ?? '';
  const offset = Number(params.get('offset') ?? 0);
  const limit = Number(params.get('limit') ?? 50);
  const scoped = tasks.filter(
    (task) => (!section || task.section === section) && (!q || task.taskKey.toLowerCase() === q || [
          task.customerName,
          task.applicationId,
          task.responsible
        ].some((value) => value?.toLowerCase().includes(q)))
  );
  const filtered = scoped
    .filter((task) => !params.get('stage') || task.stage === params.get('stage'))
    .filter((task) => !params.get('aging') || task.light === params.get('aging'))
    .sort((a, b) => {
      const order = params.get('sortOrder') === 'ASC' ? 1 : -1;
      if (a.days === null || b.days === null) return a.days === null ? 1 : -1;
      return order * (a.days - b.days) || a.taskKey.localeCompare(b.taskKey);
    });
  const counts = (key: (task: Task) => string) =>
    Object.entries(
      scoped.reduce<Record<string, number>>((all, task) => ({ ...all, [key(task)]: (all[key(task)] ?? 0) + 1 }), {})
    );
  return {
    businessDate: '2026-01-20',
    generatedAt: '2026-01-20T12:00:01Z',
    filters: { section, offset, limit, sortOrder: params.get('sortOrder') ?? 'DESC' },
    agingUnit: 'CALENDAR_DAYS',
    totalFilteredRecords: filtered.length,
    facets: {
      sections: [],
      stages: counts((task) => `${task.section}|${task.stage}`).map(
        ([
          key,
          count
        ]) => ({
          section: key.split('|')[0],
          code: key.split('|')[1],
          count
        })
      ),
      aging: counts((task) => task.light).map(
        ([
          code,
          count
        ]) => ({ code, count })
      )
    },
    pageItems: filtered.slice(offset, offset + limit).map(taskBody),
    sources: summary().sources
  };
}

function transitions(taskKey: string) {
  return [
    {
      taskKey,
      type: 'PROSPECT_REGISTRATION',
      actionDescription: 'Prospect registered',
      responsible: null,
      responsibleType: 'SYSTEM',
      occurredOn: '2026-01-02T09:00:00Z',
      timestampPrecision: 'INSTANT',
      source: 'm_prospect_stage_event',
      sourceReference: '1'
    },
    {
      taskKey,
      type: 'STAGE_EVENT',
      actionDescription: 'Documents uploaded',
      responsible: 'Prospect',
      responsibleType: 'CRM_USER',
      occurredOn: '2026-01-05T09:00:00Z',
      timestampPrecision: 'INSTANT',
      source: 'TWENTY_CRM',
      sourceReference: 'SOL'
    },
    {
      taskKey,
      type: 'CRM_HUMAN_DECISION',
      actionDescription: 'Human review requested',
      previousStatus: 'KYC_VERIFICATION',
      newStatus: 'ACTION_REQUIRED',
      responsible: 'Officer',
      responsibleType: 'CRM_USER',
      occurredOn: '2026-01-08T15:00:00Z',
      timestampPrecision: 'INSTANT',
      source: 'TWENTY_CRM',
      sourceReference: 'SOL'
    }
  ];
}

test.beforeEach(async ({ page, operationsPermissions }) => {
  tasks = [...taskFixtures];
  writes = [];
  requests = [];
  failSummary = false;
  reportFailure = null;
  // Keep the browser clock and the business date on the fixture date so tests do not depend on the day they run.
  await page.clock.setFixedTime(new Date('2026-01-20T12:00:00Z'));
  await page.addInitScript((permissions) => {
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        base64EncodedAuthenticationKey: 'synthetic-key',
        permissions,
        roles: [],
        userId: 1671,
        staffId: 7,
        username: 'Synthetic reviewer',
        officeId: 1,
        officeName: 'Synthetic Central',
        shouldRenewPassword: false
      })
    );
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
    localStorage.setItem('mifosXServerDate', '2026-01-20');
  }, operationsPermissions);
  await page.route('**/assets/env.js', (route) =>
    route.fulfill({ contentType: 'application/javascript', body: 'window.env = { productionModeEnableRBAC: true };' })
  );
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname;
    if (request.method() !== 'GET') {
      writes.push(`${request.method()} ${path}`);
      return route.fulfill({ status: 403, json: { errors: [] } });
    }
    requests.push(url);
    if (path.endsWith('/v2/financial-panel/summary'))
      return failSummary ? route.fulfill({ status: 500, json: { errors: [] } }) : route.fulfill({ json: summary() });
    if (path.endsWith('/v2/financial-panel/tasks')) return route.fulfill({ json: taskPage(url) });
    const history = /\/v2\/financial-panel\/tasks\/([^/]+)\/history$/.exec(path);
    if (history)
      return route.fulfill({
        json: {
          taskKey: decodeURIComponent(history[1]),
          transitions: transitions(decodeURIComponent(history[1])),
          complete: false,
          completeness: [{ source: 'm_loan', status: 'PARTIAL', detail: 'dates only' }],
          sources: []
        }
      });
    if (path.endsWith('/v2/financial-panel/time-and-motion-report')) {
      if (reportFailure)
        return route.fulfill({
          status: reportFailure,
          json: { errors: [{ userMessageGlobalisationCode: 'validation.msg.financialPanel.scope.too.large' }] }
        });
      // Like BE-01, a section scope holds only that section's transitions; no section means every authorized one.
      const section = url.searchParams.get('section');
      const rows = tasks
        .filter((task) => !section || task.section === section)
        .flatMap((task) => transitions(task.taskKey));
      return route.fulfill({
        json: {
          generatedAt: '2026-01-20T12:00:02Z',
          scope: {
            from: url.searchParams.get('fromDate') ?? '2026-01-01',
            to: url.searchParams.get('toDate') ?? '2026-01-20',
            section: url.searchParams.get('section'),
            officeId: null
          },
          timeZone: 'UTC',
          maxTransitions: 20000,
          totalTransitions: rows.length,
          transitions: rows,
          complete: true,
          completeness: [],
          sources: []
        }
      });
    }
    // The Commercial Panel still links to the Financial Panel using a WEB-1481 key. Without the WEB-1693 portfolio
    // and WEB-1669 dashboard endpoints it shows the WEB-1479 prospect view that carries the link.
    if (
      path.endsWith('/v2/credit-applications/commercial-portfolio') ||
      path.endsWith('/v2/credit-applications/origination-dashboard')
    )
      return route.fulfill({ status: 404, json: { errors: [] } });
    if (path.endsWith('/v2/prospects'))
      return route.fulfill({
        json: {
          pageItems: [
            {
              prospectId: 1,
              clientId: 201,
              displayName: 'María Fernanda López',
              externalRef: 'P-1',
              registrationStatus: 'PENDING',
              createdAt: '2026-01-01',
              currentStage: 'COMMERCIAL_REGISTRATION'
            }
          ],
          totalFilteredRecords: 1
        }
      });
    let data: unknown = [];
    if (path.endsWith('/offices')) data = [{ id: 1, name: 'Synthetic Central' }];
    else if (path.endsWith('/staff')) data = [{ id: 8, displayName: 'Bruno Staff' }];
    else if (path.includes('/configurations')) data = { value: 0, enabled: true };
    else if (path.includes('/businessdate'))
      data = {
        date: [
          2026,
          1,
          20
        ]
      };
    else if (path.includes('/actuator/')) data = { status: 'UP' };
    else if (path.endsWith('/loans'))
      data = {
        pageItems: [
          {
            id: 1,
            clientId: 101,
            accountNo: '000000001',
            clientName: 'Synthetic Credit',
            status: { id: 100 },
            timeline: { submittedOnDate: '2026-01-10' },
            officeName: 'Synthetic Central'
          }
        ],
        totalFilteredRecords: 1
      };
    else if (/\/(clients|savingsaccounts)$/.test(path)) data = { pageItems: [], totalFilteredRecords: 0 };
    return route.fulfill({ json: data });
  });
});

const panelReads = () => requests.filter((url) => url.pathname.includes('/v2/financial-panel/'));
const taskReads = () => requests.filter((url) => url.pathname.endsWith('/v2/financial-panel/tasks'));

/** Analytics stays the landing tab; the panel opens from its tab or from an `operationsTask` link. */
async function gotoPanel(page: Page, query = '') {
  await page.goto('/#/dashboard' + query);
  if (!query.includes('operationsTask='))
    await page.getByRole('tab', { name: 'Onboarding Board', exact: true }).click();
}
async function open(page: Page, query = '') {
  await gotoPanel(page, query);
  await expect(panel(page).getByRole('heading', { name: 'Onboarding Board', exact: true })).toBeVisible();
  await expect(panel(page).locator('tbody tr').first()).toBeVisible();
}

test.describe('Financial panel', () => {
  test('shows the read-only header, the three lifecycle steps and the ten-day rule', async ({ page }) => {
    await open(page);
    await expect(panel(page).locator('.header-badges')).toContainText('Read only');
    await expect(panel(page).locator('.badge.sync')).toContainText(
      'Twenty CRM + Mifos X synchronization · Synchronized'
    );
    await expect(panel(page).locator('.badge.sla')).toContainText('max 1 min');
    const cards = panel(page).locator('.lifecycle-card');
    await expect(cards).toHaveCount(3);
    await expect(cards.locator('.source')).toHaveText([
      'Twenty CRM',
      'Twenty CRM + Mifos X',
      'Mifos X'
    ]);
    await expect(cards.locator('.count')).toHaveText([
      '4',
      '1',
      '1'
    ]);
    await expect(cards.first().locator('.aging-legend')).toContainText('2 overdue');
    await expect(cards.first().locator('.aging-legend')).toContainText('1 unknown');
    await expect(panel(page).locator('.rule-card .count')).toHaveText('2');
    await expect(panel(page).locator('.rule-card')).toContainText('Target: 0');
    await expect(panel(page).getByRole('button', { name: /Assign|Escalate|Approve|Move/ })).toHaveCount(0);
    expect(writes).toEqual([]);
  });

  test('lists pending prospects by inactivity with red, yellow and unknown aging from recorded actions', async ({
    page
  }) => {
    await open(page);
    const rows = panel(page).locator('tbody tr');
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0)).toContainText('María Fernanda López');
    await expect(rows.nth(1).locator('.age-chip.red')).toHaveText('11 days');
    // A partial upload two days ago resets aging even though the prospect registered earlier.
    await expect(rows.nth(2)).toContainText('Documents uploaded');
    await expect(rows.nth(2).locator('.age-chip.yellow')).toHaveText('2 days');
    await expect(rows.nth(3).locator('.age-chip.unknown')).toHaveText('Unknown');
    await expect(rows.nth(3)).toContainText('No recorded action');
    expect(taskReads().at(-1)?.searchParams.get('orderBy')).toBe('daysSinceLastAction');
    expect(taskReads().at(-1)?.searchParams.get('sortOrder')).toBe('DESC');
  });

  test('switches sections from the cards and updates the stage chips', async ({ page }) => {
    await open(page);
    await expect(panel(page).getByRole('option', { name: /^KYC verification/ })).toBeVisible();
    await panel(page).locator('.lifecycle-card').nth(1).click();
    await expect(panel(page).getByRole('heading', { name: 'Pending credits' })).toBeVisible();
    await expect(panel(page).getByRole('option', { name: /^Parametric score/ })).toBeVisible();
    await expect(panel(page).getByRole('option', { name: /^KYC verification/ })).toHaveCount(0);
    await expect(panel(page).locator('tbody tr')).toHaveCount(1);
    expect(taskReads().at(-1)?.searchParams.get('section')).toBe('CREDITS');
    await panel(page).locator('.lifecycle-card').nth(2).click();
    await expect(panel(page).locator('.detail-card')).toContainText('Selected collection');
    await expect(panel(page).locator('.detail-card')).toContainText('Mifos X · Live');
    await expect(panel(page).locator('.detail-card')).toContainText('150.00 USD');
  });

  test('filters on the server by stage, aging and search', async ({ page }) => {
    await open(page);
    await panel(page)
      .getByRole('option', { name: /^Action required/ })
      .click();
    await expect(panel(page).locator('tbody tr')).toHaveCount(1);
    expect(taskReads().at(-1)?.searchParams.get('stage')).toBe('ACTION_REQUIRED');
    await panel(page).locator('.chips').first().getByRole('option', { name: /^All/ }).click();
    await panel(page)
      .getByRole('option', { name: /^Over 10 days/ })
      .click();
    await expect(panel(page).locator('tbody tr')).toHaveCount(2);
    await panel(page).getByLabel('Search by application, customer or responsible person').fill('SOL-26-0000003');
    await expect(panel(page).locator('tbody tr')).toHaveCount(0);
    await expect(panel(page)).toContainText('No pending tasks match these filters.');
    expect(taskReads().at(-1)?.searchParams.get('q')).toBe('SOL-26-0000003');
    expect(taskReads().at(-1)?.searchParams.get('aging')).toBe('RED');
  });

  test('paginates on the server and keeps the authoritative lifecycle count', async ({ page }) => {
    const example = taskFixtures.find((task) => task.section === 'PROSPECTS')!;
    tasks.push(
      ...Array.from({ length: 9 }, (_, index) => ({
        ...example,
        taskKey: `REGISTRATION-${100 + index}`,
        customerName: `Synthetic prospect ${100 + index}`
      }))
    );
    await open(page);
    await expect(panel(page).locator('.lifecycle-card .count').first()).toHaveText('13');
    await expect(panel(page).locator('tbody tr')).toHaveCount(10);
    await panel(page).getByRole('button', { name: 'Next page' }).click();
    await expect(panel(page).locator('tbody tr')).toHaveCount(3);
    expect(taskReads().at(-1)?.searchParams.get('offset')).toBe('10');
    expect(taskReads().at(-1)?.searchParams.get('limit')).toBe('10');
    await expect(panel(page).locator('.lifecycle-card .count').first()).toHaveText('13');
  });

  test('works from the keyboard', async ({ page }) => {
    await open(page);
    await panel(page).locator('.lifecycle-card').nth(1).focus();
    await page.keyboard.press('Enter');
    await expect(panel(page).locator('.lifecycle-card').nth(1)).toHaveAttribute('aria-pressed', 'true');
    await panel(page).locator('.lifecycle-card').first().focus();
    await page.keyboard.press('Space');
    await expect(panel(page).locator('tbody tr')).toHaveCount(4);
    await panel(page).getByRole('button', { name: 'Synthetic Eleven' }).focus();
    await page.keyboard.press('Enter');
    await expect(panel(page).locator('.detail-card h2')).toHaveText('Synthetic Eleven');
  });

  test('shows the selected prospect timeline, human decision and encrypted file link', async ({ page }) => {
    await open(page);
    const detail = panel(page).locator('.detail-card');
    await expect(detail).toContainText('Selected prospect');
    await expect(detail).toContainText('Application: SOL-26-0481212');
    await expect(detail).toContainText('12 days without action');
    await expect(detail.locator('.timeline li')).toHaveCount(3);
    await expect(detail.locator('.timeline li').first()).toContainText('Human review requested');
    await expect(detail.locator('.timeline li').first()).toContainText('Human decision');
    await expect(detail.locator('.timeline li').last()).toContainText('Prospect registered');
    await expect(detail).toContainText('Business-hour SLAs are pending definition.');
    await expect(detail).toContainText('Parametric score');
    await expect(detail.getByRole('link', { name: 'Open encrypted customer file' })).toHaveAttribute(
      'href',
      '#/clients/201/general'
    );
    await panel(page).getByRole('button', { name: 'Synthetic Depositor' }).click();
    await expect(detail).not.toContainText('Parametric score');
    await expect(detail).toContainText('Aging is unknown: no action has been recorded.');
    await expect(detail.getByRole('link', { name: 'Open encrypted customer file' })).toHaveCount(0);
    expect(writes).toEqual([]);
  });

  test('downloads the complete time-and-motion report for the selected scope', async ({ page }, testInfo) => {
    await open(page);
    await panel(page).getByRole('button', { name: 'Time and motion report' }).click();
    await panel(page).getByLabel('From').fill('2026-01-01');
    await panel(page).getByLabel('To', { exact: true }).fill('2026-01-20');
    const download = page.waitForEvent('download');
    await panel(page).getByRole('button', { name: 'Download CSV' }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe('time-and-motion-2026-01-01-2026-01-20-prospects.csv');
    const path = testInfo.outputPath('report.csv');
    await file.saveAs(path);
    const csv = (await readFile(path, 'utf8')).replace(/^﻿/, '');
    const lines = csv.trim().split('\r\n');
    const header = lines.findIndex((line) => line.startsWith('"taskKey"'));
    const prospects = tasks.filter((task) => task.section === 'PROSPECTS');
    const rows = lines.slice(header + 1);
    expect(rows).toHaveLength(prospects.length * 3);
    // Only prospect tasks: no credit or collection keys leak into a prospects export.
    const keys = new Set(rows.map((line) => line.split(',')[0].replace(/"/g, '')));
    expect([...keys].sort()).toEqual(prospects.map((task) => task.taskKey).sort());
    expect(csv).toContain('"Officer","CRM_USER","2026-01-08T15:00:00Z"');
    await expect(panel(page)).toContainText(`Report downloaded with ${prospects.length * 3} transitions.`);
    const reportRequest = requests.filter((url) => url.pathname.endsWith('/time-and-motion-report')).at(-1)!;
    expect(reportRequest.searchParams.get('section')).toBe('PROSPECTS');
    expect(reportRequest.searchParams.get('fromDate')).toBe('2026-01-01');

    // All authorized sections: every transition, and no section parameter.
    await panel(page).getByLabel('Sections').click();
    await page.getByRole('option', { name: 'All authorized sections' }).click();
    const all = page.waitForEvent('download');
    await panel(page).getByRole('button', { name: 'Download CSV' }).click();
    const allFile = await all;
    expect(allFile.suggestedFilename()).toBe('time-and-motion-2026-01-01-2026-01-20-all.csv');
    await expect(panel(page)).toContainText(`Report downloaded with ${tasks.length * 3} transitions.`);
    expect(tasks.length * 3).toBe(18);
    expect(
      requests
        .filter((url) => url.pathname.endsWith('/time-and-motion-report'))
        .at(-1)!
        .searchParams.has('section')
    ).toBe(false);
  });

  test('explains a report scope that is too large without downloading', async ({ page }) => {
    reportFailure = 400;
    await open(page);
    let downloaded = false;
    page.on('download', () => (downloaded = true));
    await panel(page).getByRole('button', { name: 'Time and motion report' }).click();
    await panel(page).getByRole('button', { name: 'Download CSV' }).click();
    await expect(panel(page).getByRole('alert')).toContainText('The scope has too many transitions.');
    await expect(page.locator('mat-snack-bar-container')).toHaveCount(0);
    expect(downloaded).toBe(false);
  });

  test('keeps the table when the summary fails and recovers on refresh', async ({ page }) => {
    failSummary = true;
    await open(page);
    await expect(panel(page).getByRole('alert').first()).toContainText('The summary could not be loaded.');
    await expect(panel(page).locator('.lifecycle-card .count').first()).toHaveText('—');
    await expect(page.locator('mat-snack-bar-container')).toHaveCount(0);
    failSummary = false;
    await panel(page).getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect(panel(page).locator('.lifecycle-card .count').first()).toHaveText('4');
  });

  test('refreshes when the browser tab becomes visible and keeps the selection', async ({ page }) => {
    await open(page);
    await panel(page).getByRole('button', { name: 'Synthetic Eleven' }).click();
    const before = panelReads().length;
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect.poll(() => panelReads().length).toBeGreaterThan(before);
    await expect(panel(page).locator('.detail-card h2')).toHaveText('Synthetic Eleven');
    await expect(panel(page).locator('tbody tr.selected')).toContainText('Synthetic Eleven');
  });

  test('keeps analytics as the landing tab and reads the panel only when opened', async ({ page }) => {
    await page.goto('/#/dashboard');
    await expect(page.getByRole('tab', { name: 'Dashboard', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('mifosx-analytics-dashboard')).toBeVisible();
    expect(panelReads()).toHaveLength(0);
    await page.getByRole('tab', { name: 'Onboarding Board', exact: true }).click();
    await expect(panel(page).locator('tbody tr')).toHaveCount(4);
  });

  test('opens a Commercial Panel bookmark and restores tabs on browser back and forward', async ({ page }) => {
    await page.goto('/#/dashboard');
    const commercial = page.getByRole('tab', { name: 'Commercial panel', exact: true });
    const onboarding = page.getByRole('tab', { name: 'Onboarding Board', exact: true });
    await expect(page.getByRole('tab')).toHaveText([
      'Dashboard',
      'Onboarding Board',
      'Commercial panel',
      'Origination'
    ]);
    await commercial.click();
    await page.getByRole('link', { name: 'Open dashboard task' }).click();
    await expect(onboarding).toHaveAttribute('aria-selected', 'true');
    await expect(panel(page).locator('.detail-card h2')).toHaveText('María Fernanda López');
    const lookups = () => taskReads().filter((url) => url.searchParams.get('q') === 'REGISTRATION-1');
    expect(lookups()).toHaveLength(1);
    await page.goBack();
    await expect(commercial).toHaveAttribute('aria-selected', 'true');
    await expect(panel(page)).toHaveCount(0);
    await page.goForward();
    await expect(onboarding).toHaveAttribute('aria-selected', 'true');
    await expect(panel(page).locator('.detail-card h2')).toHaveText('María Fernanda López');
    expect(lookups()).toHaveLength(2);
    await page.reload();
    await expect(onboarding).toHaveAttribute('aria-selected', 'true');
    await expect(panel(page).locator('.detail-card h2')).toHaveText('María Fernanda López');
    expect(lookups()).toHaveLength(3);
    await commercial.click();
    await expect(page).not.toHaveURL(/operationsTask=/);
    expect(writes).toEqual([]);
  });

  for (const key of [
    'loan:1:approval',
    'loan:1:disbursement',
    'LOAN-1'
  ]) {
    test(`resolves the credit bookmark ${key} inside Onboarding Board`, async ({ page }) => {
      await open(page, `?operationsTask=${encodeURIComponent(key)}`);
      await expect(panel(page).locator('.detail-card h2')).toHaveText('Synthetic Credit');
      await expect(panel(page).getByRole('heading', { name: 'Pending credits' })).toBeVisible();
      expect(taskReads().filter((url) => url.searchParams.get('q') === 'LOAN-1')).toHaveLength(1);
      expect(requests.filter((url) => url.pathname.endsWith('/loans'))).toHaveLength(0);
    });
  }

  for (const key of [
    'REGISTRATION-1',
    'CRM-SOL-D1'
  ]) {
    test(`resolves the Financial Panel key ${key}`, async ({ page }) => {
      await open(page, `?operationsTask=${key}`);
      await expect(panel(page).locator('.detail-card h2')).toHaveText(
        taskFixtures.find((task) => task.taskKey === key)!.customerName
      );
      const search = key.startsWith('CRM-') ? key.slice(4) : key;
      expect(taskReads().filter((url) => url.searchParams.get('q') === search)).toHaveLength(1);
    });
  }

  test('offers the existing client route for an activation bookmark without a task lookup', async ({ page }) => {
    await open(page, '?operationsTask=enrollment:12:ACTIVATION');
    await expect(panel(page).locator('.detail-card a')).toHaveAttribute('href', /clients\/12\/general/);
    await expect(panel(page).locator('.detail-card h2')).toHaveCount(0);
    expect(taskReads().filter((url) => url.searchParams.has('q'))).toHaveLength(0);
  });

  test('refreshes every minute only while Onboarding Board is selected', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-20T12:00:00Z') });
    await open(page);
    const summaries = () => panelReads().filter((url) => url.pathname.endsWith('/summary'));
    expect(summaries()).toHaveLength(1);
    expect(taskReads()).toHaveLength(1);
    expect(requests.filter((url) => /\/(loans|savingsaccounts)$/.test(url.pathname))).toHaveLength(0);
    await page.clock.fastForward(60000);
    await expect.poll(() => summaries().length).toBe(2);
    await expect(panel(page).locator('.detail-card h2')).toBeVisible();
    await page.getByRole('tab', { name: 'Dashboard', exact: true }).click();
    await expect(panel(page)).toHaveCount(0);
    await page.clock.fastForward(120000);
    expect(summaries()).toHaveLength(2);
  });

  test('handles a missing linked task without showing another customer', async ({ page }) => {
    await page.goto('/#/dashboard?operationsTask=LOAN-999');
    await expect(panel(page).locator('.detail-card')).toContainText('The linked task is not on the financial panel');
    await expect(panel(page).locator('.detail-card h2')).toHaveCount(0);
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
    ]) {
      test(`responsive ${width}px ${dark ? 'dark' : 'light'}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 1400 });
        await page.addInitScript((dark) => localStorage.setItem('mifosXThemeDarkEnabled', JSON.stringify(dark)), dark);
        await open(page);
        await expect(page.locator('body')).toHaveClass(new RegExp(`\\b${dark ? 'dark-theme' : 'light-theme'}\\b`));
        expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
        expect(await panel(page).evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(false);
        // Legend text keeps the card ink in both themes; only the dot is coloured (no global .red leak).
        const legend = panel(page).locator('.lifecycle-card .aging-legend').first();
        expect(await legend.locator('.red').evaluate((span) => getComputedStyle(span).color)).toBe(
          await legend.evaluate((element) => getComputedStyle(element).color)
        );
        const table = await panel(page).locator('.task-card').boundingBox();
        const detail = await panel(page).locator('.detail-card').boundingBox();
        if (width >= 1920) {
          // Desktop: the table takes about 70% next to the detail panel.
          expect(detail!.y).toBeLessThan(table!.y + 10);
          expect(table!.width / (table!.width + detail!.width)).toBeGreaterThan(0.6);
        } else if (width <= 768) {
          // Smaller screens stack the detail panel below the table.
          expect(detail!.y).toBeGreaterThan(table!.y + table!.height - 1);
        }
        await mkdir(evidence, { recursive: true });
        await page.screenshot({ path: `${evidence}/after-${width}-${dark ? 'dark' : 'light'}.png`, fullPage: true });
        expect(writes).toEqual([]);
      });
    }
});

test.describe('Permission restrictions', () => {
  test.describe('without the financial panel permission', () => {
    test.use({ operationsPermissions: [
        'READ_PROSPECT',
        'READ_LOAN'
      ] });
    test('does not read the panel, the report or customer files', async ({ page }) => {
      await gotoPanel(page);
      await expect(panel(page)).toContainText('You do not have permission to read the financial panel.');
      expect(panelReads()).toHaveLength(0);
      await expect(panel(page).getByRole('button', { name: 'Time and motion report' })).toHaveCount(0);
      await expect(panel(page).getByRole('link', { name: 'Open encrypted customer file' })).toHaveCount(0);
    });
  });
  test.describe('without client read permission', () => {
    test.use({ operationsPermissions: [
        'READ_FINANCIAL_PANEL',
        'READ_PROSPECT'
      ] });
    test('shows the task but not the customer file', async ({ page }) => {
      await open(page);
      await expect(page.getByRole('tab', { name: 'Origination', exact: true })).toHaveCount(0);
      await expect(panel(page).locator('.detail-card')).toContainText('María Fernanda López');
      await expect(panel(page).getByRole('link', { name: 'Open encrypted customer file' })).toHaveCount(0);
      await expect(panel(page).locator('.detail-card')).toContainText(
        'You do not have permission to open this customer file.'
      );
    });
  });
});
