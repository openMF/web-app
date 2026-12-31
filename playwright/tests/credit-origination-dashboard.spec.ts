/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { test as base, expect, Locator, Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import type {
  CreditOriginationDecision,
  CreditOriginationScoreComponent,
  CreditParametricScore
} from '../../src/app/loans/models/credit-origination-board.model';

const STAGES = [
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
const EVENTS_ONLY = [
  'PARAMETRIC_SCORE',
  'FILE_INTEGRATION',
  'CREDIT_ANALYSIS',
  'LEGAL_INSTRUMENTATION'
];
const evidence = process.env.WEB1412_EVIDENCE || '../WEB-1412-evidence';
const before = !!process.env.WEB1412_BEFORE;

const test = base.extend<{ mifosPermissions: string[] }>({ mifosPermissions: [
    ['ALL_FUNCTIONS'],
    { option: true }
  ] });

interface Stalled {
  prospectId: number | null;
  creditApplicationId: number;
  clientId: number;
  customerName: string;
  currentStage: string;
  currentStageStatus: string;
  enteredOn: string;
  daysInStage: number;
  responsibleStaffId: number | null;
  responsibleStaffName: string | null;
  officeId: number;
  productId: number;
}

let stalled: Stalled[];
let dashboardQueries: URL[];
let boardRequests: string[];
let writes: string[];
let fileRequests: string[];
let dashboardMode: 'ok' | 'unsupported' | 'failure' | 'empty';

function synthetic(index: number): Stalled {
  return {
    prospectId: index % 4 === 0 ? null : 500 + index,
    creditApplicationId: 100 + index,
    clientId: 200 + index,
    customerName: `Synthetic Client ${String(index).padStart(2, '0')}`,
    currentStage: STAGES[index % 8],
    currentStageStatus: index % 5 === 0 ? 'BLOCKED' : 'CURRENT',
    enteredOn: '2026-11-01T12:00:00Z',
    daysInStage: 40 - index,
    responsibleStaffId: index % 3 === 0 ? null : 7,
    responsibleStaffName: index % 3 === 0 ? null : 'Synthetic Officer',
    officeId: index % 2 ? 1 : 2,
    productId: index % 3 ? 3 : 4
  };
}

function dashboard(url: URL) {
  const officeId = url.searchParams.get('officeId');
  const productId = url.searchParams.get('productId');
  const offset = Number(url.searchParams.get('offset') ?? 0);
  const limit = Number(url.searchParams.get('limit') ?? 50);
  const rows =
    dashboardMode === 'empty'
      ? []
      : stalled.filter(
          (row) =>
            (!officeId || String(row.officeId) === officeId) && (!productId || String(row.productId) === productId)
        );
  const clients = new Set(rows.map((row) => row.clientId)).size;
  return {
    businessDate: '2026-11-26',
    stalledThresholdDays: 7,
    agingUnit: 'CALENDAR_DAYS',
    officeId: officeId ? Number(officeId) : null,
    productId: productId ? Number(productId) : null,
    summary: {
      // Synthetic: every stalled client also counts as active, plus fixed on-time activity.
      activeProspects: dashboardMode === 'empty' ? 0 : clients + 5,
      activeApplications: dashboardMode === 'empty' ? 0 : rows.length + 8,
      stalledProspects: clients,
      stalledApplications: rows.length,
      unknownAgingApplications: dashboardMode === 'empty' ? 0 : 2,
      parametricScoreProspects: rows.filter((row) => row.currentStage === 'PARAMETRIC_SCORE').length,
      parametricScoreApplications: rows.filter((row) => row.currentStage === 'PARAMETRIC_SCORE').length + 1,
      progressRate: null,
      progressRateAvailability: 'UNDEFINED'
    },
    stages: STAGES.map((code, index) => {
      const inStage = rows.filter((row) => row.currentStage === code).length;
      return {
        code,
        displayName: code,
        order: index + 1,
        prospectCount: inStage + (index < 3 && dashboardMode !== 'empty' ? 2 : 0),
        applicationCount: inStage + (index < 3 && dashboardMode !== 'empty' ? 3 : 0),
        stalledProspectCount: inStage,
        stalledApplicationCount: inStage,
        unknownAgingApplicationCount: index === 1 && dashboardMode !== 'empty' ? 2 : 0,
        statusAvailability: EVENTS_ONLY.includes(code) ? 'EVENTS_ONLY' : 'DERIVED'
      };
    }),
    stalledApplications: { totalFilteredRecords: rows.length, pageItems: rows.slice(offset, offset + limit) }
  };
}

/** WEB-1696: a Fineract loan approval recorded while compliance has no KYC decision yet. */
const APPROVED_AHEAD = 96;

/** WEB-1696: a Twenty CRM application without a Mifos X loan, opened by its Application ID. */
function prospectBoard(applicationId: string) {
  const base = baseBoard(0);
  return {
    ...base,
    creditApplicationId: null,
    clientId: null,
    loanId: null,
    prospectId: null,
    applicationId,
    currentStage: 'FILE_INTEGRATION',
    responsibleStaffId: null,
    responsibleStaffName: null,
    responsibleParty: 'Synthetic executive',
    currentStageAging: null,
    stages: base.stages.map((stage, index) => ({
      ...stage,
      status: index < 3 ? 'COMPLETED' : index === 3 ? 'CURRENT' : 'PENDING',
      completedOn: index < 3 ? '2026-11-12T16:00:00Z' : null,
      details: null,
      pendingRequirements: null,
      scoreComponents: null
    }))
  };
}

function baseBoard(id: number) {
  const components = [
    {
      code: 'SAT',
      displayName: 'SAT - Tax Authority',
      required: true,
      status: 'COMPLETED',
      evidenceSource: 'SAT_GATEWAY',
      evidenceReference: 'sat-ref-91',
      occurredOn: '2026-11-12T15:00:00Z',
      lastUpdatedOn: '2026-11-12T15:00:05Z',
      reason: null
    },
    {
      code: 'CREDIT_BUREAU',
      displayName: 'Credit Bureau (Buro)',
      required: true,
      status: 'FAILED',
      evidenceSource: 'BURO',
      evidenceReference: 'buro-ref-17',
      occurredOn: '2026-11-13T09:30:00Z',
      lastUpdatedOn: '2026-11-13T09:30:02Z',
      reason: 'Synthetic provider timeout'
    },
    {
      code: 'SYNTAGE',
      displayName: 'Syntage Score',
      required: true,
      status: 'UNAVAILABLE',
      evidenceSource: null,
      evidenceReference: null,
      occurredOn: null,
      lastUpdatedOn: null,
      reason: null
    },
    {
      code: 'RUG',
      displayName: 'RUG - Movable Collateral Registry',
      required: false,
      status: 'IN_PROGRESS',
      evidenceSource: 'RUG',
      evidenceReference: null,
      occurredOn: '2026-11-14T10:00:00Z',
      lastUpdatedOn: null,
      reason: null
    },
    {
      code: 'RPC',
      displayName: 'RPC - Public Commercial Registry',
      required: false,
      status: 'UNAVAILABLE',
      evidenceSource: null,
      evidenceReference: null,
      occurredOn: null,
      lastUpdatedOn: null,
      reason: null
    }
  ];
  return {
    creditApplicationId: id,
    clientId: 90,
    loanId: id,
    prospectId: 12,
    currentStage: 'PARAMETRIC_SCORE',
    officeId: 1,
    productId: 3,
    responsibleStaffId: 7,
    responsibleStaffName: 'Synthetic Officer',
    currentStageAging: {
      stage: 'PARAMETRIC_SCORE',
      enteredOn: '2026-11-11T16:00:00Z',
      enteredOnSource: 'PRIOR_STAGE_COMPLETION',
      businessDate: '2026-11-26',
      daysInStage: 15,
      status: 'STALLED',
      thresholdDays: 7,
      unit: 'CALENDAR_DAYS'
    },
    stages: STAGES.map((code, index) => ({
      code,
      displayName: code,
      status: index < 2 ? 'COMPLETED' : index === 2 ? 'CURRENT' : 'PENDING',
      completedOn: index < 2 ? `2026-11-1${index}T16:00:00Z` : null,
      details:
        index < 2
          ? {
              source: index ? 'm_client_kyc_verification' : 'm_prospect_registration',
              sourceStatus: 'COMPLETED',
              actorId: 3,
              actorName: 'Synthetic Analyst',
              sourceReference: `evidence-${index}`,
              reason: null,
              transactionId: null,
              amount: null,
              currencyCode: null,
              loanStatus: null
            }
          : null,
      enteredOn: index <= 2 ? `2026-11-${String(9 + index).padStart(2, '0')}T16:00:00Z` : null,
      lastUpdatedOn: index < 2 ? `2026-11-1${index}T16:00:00Z` : null,
      pendingRequirements: code === 'PARAMETRIC_SCORE' ? [
              'CREDIT_BUREAU',
              'SYNTAGE'
            ] : null,
      scoreComponents: code === 'PARAMETRIC_SCORE' ? components : null
    }))
  };
}

/** WEB-1839: a renewal whose only Credit Bureau query belongs to the previous loan. */
const RENEWAL = 44;

function renewalBoard() {
  const base = baseBoard(RENEWAL);
  const blocks = (points: number) => [{ component: 'CREDIT_BUREAU', points }];
  return {
    ...base,
    applicationId: 'SYN-44',
    application: {
      type: 'RENEWAL',
      submittedOn: '2026-11-11T16:00:00Z',
      maskedIdHash: '3f9c…b521',
      officeName: 'Synthetic Central',
      productName: 'Synthetic Working Capital',
      previousLoan: { loanId: 12, accountNo: '000000012' }
    },
    currentStageAging: { ...base.currentStageAging, trafficLight: 'ORANGE', daysSinceLastAction: 7 },
    parametricScore: {
      state: 'FILTERS_PENDING',
      customerProfile: 'NATURAL_PERSON',
      maxPoints: 100,
      satisfiedFilters: 2,
      requiredFilters: 2,
      evaluatedBlocks: 3,
      totalBlocks: 4,
      provisionalPoints: 55,
      pendingRequirements: ['UPDATED_BUREAU'],
      projection: {
        minimumPoints: 55,
        maximumPoints: 95,
        provisional: true,
        possibleOutcomes: [
          'PRE_APPROVED',
          'HUMAN_REVIEW',
          'REJECTED'
        ],
        pendingComponents: ['CREDIT_BUREAU'],
        scenarios: [
          { points: 95, outcome: 'PRE_APPROVED', blocks: blocks(40) },
          { points: 85, outcome: 'PRE_APPROVED', blocks: blocks(30) },
          { points: 65, outcome: 'HUMAN_REVIEW', blocks: blocks(10) },
          { points: 55, outcome: 'REJECTED', blocks: blocks(0) }
        ]
      }
    },
    regulatory: {
      updatedBureau: {
        status: 'MISSING_CONSULTATION',
        reason: 'CONSULTED_BEFORE_APPLICATION',
        applicationSubmittedOn: '2026-11-11T16:00:00Z',
        consultedOn: '2025-11-03T16:00:00Z',
        responsibleOfficer: 'Synthetic Officer',
        blocks: 'PROPOSAL'
      },
      c0441: { status: 'NOT_APPLICABLE', applicable: false, reason: 'CUSTOMER_PROFILE', effectiveFrom: '2028-01-01' },
      microcredit: { status: 'UNKNOWN', reason: 'MICROCREDIT_CLASSIFICATION_UNKNOWN' },
      retention: { status: 'NOT_STARTED', periodYears: 10 }
    },
    fileIndexSummary: {
      status: 'MISSING_ITEMS',
      indexedCount: 1,
      requiredCount: 2,
      missingCount: 1,
      missingDocuments: ['BUREAU_CONSULTATION']
    },
    stages: base.stages.map((stage) =>
      stage.code === 'PARAMETRIC_SCORE' ? { ...stage, pendingRequirements: ['UPDATED_BUREAU'] } : stage
    )
  };
}

const renewalFile = {
  creditApplicationId: RENEWAL,
  applicationId: 'SYN-44',
  status: 'MISSING_ITEMS',
  indexedCount: 1,
  requiredCount: 2,
  missingCount: 1,
  entries: [
    {
      document: 'IDENTIFICATION',
      stage: 'ONBOARDING',
      system: 'DIDIT',
      externalId: 'did_synthetic',
      custodian: 'Compliance',
      status: 'INDEXED'
    },
    { document: 'BUREAU_CONSULTATION', stage: 'PARAMETRIC_SCORE', system: 'CREDIT_BUREAU', status: 'MISSING' }
  ],
  accessLog: [
    { accessedAt: '2026-11-26T10:00:00Z', user: 'Synthetic reviewer', role: 'Auditor', resource: 'FILE_INDEX' }
  ]
};

const renewalHistory = {
  creditApplicationId: RENEWAL,
  applicationId: 'SYN-44',
  truncated: true,
  events: [
    {
      occurredOn: '2026-11-19T16:00:00Z',
      type: 'CRM_SCORE_COMPONENT',
      stage: 'PARAMETRIC_SCORE',
      subject: 'SAT',
      status: 'COMPLETED',
      source: 'TWENTY_CRM'
    },
    {
      occurredOn: '2026-11-12T16:00:00Z',
      type: 'CRM_HUMAN_DECISION',
      stage: 'ONBOARDING',
      subject: 'ONBOARDING_APPROVAL',
      status: 'Approved',
      actorName: 'Synthetic reviewer',
      reason: 'Synthetic reason'
    },
    { occurredOn: '2026-11-11T16:00:00Z', type: 'PROSPECT_REGISTERED', stage: 'ONBOARDING' }
  ],
  humanDecisions: []
};

function board(id: number) {
  if (id === RENEWAL) return renewalBoard();
  if (id === APPROVED_AHEAD) {
    const original = baseBoard(87);
    return {
      ...original,
      creditApplicationId: id,
      loanId: id,
      currentStage: 'COMPLIANCE',
      currentStageAging: { ...original.currentStageAging, stage: 'COMPLIANCE' },
      stages: original.stages.map((stage, index) => ({
        ...stage,
        status: index === 0 || stage.code === 'APPROVAL' ? 'COMPLETED' : index === 1 ? 'CURRENT' : 'PENDING',
        completedOn: index === 0 ? stage.completedOn : stage.code === 'APPROVAL' ? '2026-11-20T10:00:00Z' : null,
        details:
          stage.code === 'APPROVAL'
            ? { ...original.stages[0].details, source: 'm_loan', sourceStatus: 'APPROVED', loanStatus: 'APPROVED' }
            : index === 0
              ? stage.details
              : null,
        pendingRequirements: null,
        scoreComponents: null
      }))
    };
  }
  return baseBoard(id);
}

function loan(id: number) {
  return {
    id,
    accountNo: String(id).padStart(9, '0'),
    clientId: 90,
    clientName: 'Synthetic Client',
    clientOfficeId: 1,
    loanProductId: 3,
    loanProductName: 'Synthetic Working Capital',
    loanType: { id: 1, code: 'accountType.individual', value: 'Individual' },
    status: {
      id: 100,
      code: 'loanStatusType.submitted.and.pending.approval',
      value: 'Submitted and pending approval',
      pendingApproval: true,
      active: false,
      closed: false
    },
    currency: { code: 'MXN', name: 'Mexican Peso', decimalPlaces: 2, displaySymbol: '$' },
    principal: 1000,
    approvedPrincipal: 1000,
    proposedPrincipal: 1000,
    timeline: { submittedOnDate: [
        2026,
        11,
        9
      ], expectedDisbursementDate: [
        2026,
        12,
        1
      ] },
    transactions: [],
    repaymentSchedule: { periods: [] },
    charges: [],
    collateral: [],
    multiDisburseLoan: false,
    canDisburse: false,
    isNPA: false,
    delinquent: {}
  };
}

test.beforeEach(async ({ page, mifosPermissions }) => {
  stalled = Array.from({ length: 23 }, (_, index) => synthetic(index + 1));
  dashboardQueries = [];
  boardRequests = [];
  fileRequests = [];
  writes = [];
  dashboardMode = 'ok';
  await page.addInitScript((granted) => {
    sessionStorage.setItem(
      'mifosXCredentials',
      JSON.stringify({
        authenticated: true,
        base64EncodedAuthenticationKey: 'synthetic-key',
        permissions: granted,
        roles: [],
        userId: 1412,
        username: 'Synthetic reviewer',
        officeId: 1,
        officeName: 'Synthetic Central',
        shouldRenewPassword: false
      })
    );
    localStorage.setItem('mifosXServerURL', location.origin);
    localStorage.setItem('mifosXLanguage', JSON.stringify({ name: 'English', code: 'en' }));
    localStorage.setItem('mifosXServerDate', '2026-11-26');
  }, mifosPermissions);
  await page.route('**/assets/env.js', (route) =>
    route.fulfill({ contentType: 'application/javascript', body: 'window.env = { productionModeEnableRBAC: true };' })
  );
  // Every backend request is intercepted; writes are recorded and refused.
  await page.route('**/fineract-provider/**', async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname;
    if (request.method() !== 'GET') {
      writes.push(`${request.method()} ${path}`);
      return route.fulfill({ status: 403, json: { errors: [] } });
    }
    if (path.endsWith('/v2/credit-applications/origination-dashboard')) {
      dashboardQueries.push(url);
      if (dashboardMode === 'unsupported') return route.fulfill({ status: 404, json: {} });
      if (dashboardMode === 'failure') return route.fulfill({ status: 503, json: { errors: [] } });
      return route.fulfill({ json: dashboard(url) });
    }
    if (path.endsWith('/origination-board/file-index')) {
      fileRequests.push(path);
      return route.fulfill({ json: renewalFile });
    }
    if (path.endsWith(`/commercial-portfolio/applications/${RENEWAL}/history`))
      return route.fulfill({ json: renewalHistory });
    const prospectMatch = /\/v2\/credit-applications\/prospects\/([^/]+)\/origination-board$/.exec(path);
    if (prospectMatch) {
      boardRequests.push(`prospect:${decodeURIComponent(prospectMatch[1])}`);
      return route.fulfill({ json: prospectBoard(decodeURIComponent(prospectMatch[1])) });
    }
    const boardMatch = /\/v2\/credit-applications\/(\d+)\/origination-board$/.exec(path);
    if (boardMatch) {
      boardRequests.push(boardMatch[1]);
      return route.fulfill({ json: board(Number(boardMatch[1])) });
    }
    if (/\/loans\/\d+$/.test(path)) return route.fulfill({ json: loan(Number(path.split('/').pop())) });
    let data: unknown = [];
    if (path.endsWith('/offices'))
      data = [
        { id: 1, name: 'Synthetic Central' },
        { id: 2, name: 'Synthetic East' }
      ];
    else if (path.endsWith('/loanproducts'))
      data = [
        { id: 3, name: 'Synthetic Working Capital' },
        { id: 4, name: 'Synthetic Term Loan' }
      ];
    else if (path.includes('/configurations')) data = { value: 0, enabled: true, globalConfiguration: [] };
    else if (path.includes('/businessdate')) data = { date: [
          2026,
          11,
          26
        ] };
    else if (path.includes('/actuator/')) data = { status: 'UP' };
    else if (/\/clients\/\d+$/.test(path))
      data = { id: 90, displayName: 'Synthetic Client', officeId: 1, status: { id: 300, value: 'Active' } };
    else if (/\/(clients|loans|notifications|savingsaccounts)$/.test(path))
      data = { totalFilteredRecords: 0, pageItems: [] };
    return route.fulfill({ json: data });
  });
});

// Both dashboards are read-only: no test may issue a write.
test.afterEach(() => {
  expect(writes).toEqual([]);
});

const dashboardPanel = (page: Page) => page.locator('mifosx-origination-dashboard');
const boardPanel = (page: Page) => page.locator('mifosx-credit-origination-status');

async function openDashboard(page: Page) {
  await page.goto('/#/dashboard');
  await page.getByRole('tab', { name: 'Origination', exact: true }).click();
  await expect(dashboardPanel(page).locator('.kpi-card').first()).toBeVisible();
}

async function openBoard(page: Page, id = 87) {
  await page.goto(`/#/clients/90/loans-accounts/${id}/origination-status?productType=loan`);
  await expect(boardPanel(page).locator('.stage')).toHaveCount(9);
}

const containedHorizontally = (locator: Locator) =>
  locator.evaluate((node) => node.scrollWidth <= node.clientWidth + 1);

test.describe('board localization', () => {
  test.use({ timezoneId: 'America/Mexico_City', viewport: { width: 1920, height: 1100 } });

  test('localizes the open loan board when switching languages', async ({ page }) => {
    const localizationEvidence = process.env.WEB1590_EVIDENCE;
    const requests: string[] = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (path.includes('/fineract-provider/') && !path.endsWith('/notifications')) requests.push(request.url());
    });
    await page.route('**/credit-applications/88/origination-board', (route) => {
      boardRequests.push('88');
      const { responsibleStaffId: _staffId, responsibleStaffName: _staffName, ...response } = board(88);
      return route.fulfill({
        json: {
          ...response,
          currentStage: 'COMPLIANCE',
          currentStageAging: {
            ...response.currentStageAging,
            stage: 'COMPLIANCE',
            enteredOn: '2025-12-08T00:00:00Z',
            businessDate: '2026-12-07',
            daysInStage: 364
          },
          // Recorded at the same moment as the activation date below, but an event has a time.
          humanDecisions: [
            {
              type: 'AML_DECISION',
              stage: 'COMPLIANCE',
              decision: 'Cleared',
              responsibleUser: 'Synthetic reviewer',
              decidedAt: '2025-12-08T00:00:00Z'
            }
          ],
          stages: response.stages.map((stage) => ({
            ...stage,
            ...(stage.code === 'ONBOARDING' && {
              completedOn: '2025-12-08T00:00:00Z',
              details: { source: 'm_client.status_enum,m_client.activation_date', sourceStatus: 'ACTIVE' }
            }),
            status: [
              'ONBOARDING',
              'APPROVAL',
              'DISBURSEMENT'
            ].includes(stage.code) ? 'COMPLETED' : stage.code === 'COMPLIANCE' ? 'CURRENT' : 'PENDING'
          }))
        }
      });
    });
    await openBoard(page, 88);
    const panel = boardPanel(page);
    const language = page.locator('mat-toolbar mifosx-language-selector mat-select');
    const selectLanguage = async (name: RegExp) => {
      await language.click();
      await page.getByRole('option', { name }).click();
    };
    const assertTitle = async (title: string) => {
      await expect(page).toHaveTitle(title);
      await expect(page.locator('.breadcrumb-title')).toHaveText(title);
      await expect(page.locator('.breadcrumb-current')).toHaveText(title);
      await expect(panel.getByRole('heading', { name: title, exact: true })).toBeVisible();
    };

    await assertTitle('Credit Origination Status');
    const start = await page.evaluate(() => performance.timeOrigin);
    const loanUrl = page.url();
    const requestCount = requests.length;
    const spanishResponse = page.waitForResponse('**/assets/translations/es-MX.json*');
    await selectLanguage(/^Español(?: \(Spanish\))?$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'es-MX');
    const catalog = await spanishResponse;
    expect(catalog.ok()).toBe(true);
    expect((await catalog.json()).creditOrigination.progress.title).toBe('Etapas completadas');
    if (localizationEvidence) {
      await mkdir(localizationEvidence, { recursive: true });
      await writeFile(`${localizationEvidence}/${before ? 'before' : 'after'}-es-MX-served.json`, await catalog.body());
      await expect(panel.locator('.progress-card')).toContainText('3 de 9 etapas completadas');
      await page.screenshot({ path: `${localizationEvidence}/${before ? 'before' : 'after'}-spanish.png` });
    }
    if (before) return;

    await assertTitle('Estado de originación del crédito');
    await expect(panel.getByRole('button', { name: 'Actualizar' })).toBeVisible();
    await expect(panel.getByRole('heading', { name: 'Flujo de originación' })).toBeVisible();
    await expect(panel.getByRole('progressbar', { name: 'Etapas completadas' })).toBeVisible();
    await expect(panel.locator('.progress-card')).toContainText('3 de 9 etapas completadas');
    await expect(panel.locator('.aging-card')).toContainText('364 días naturales');
    // A date without a time keeps its day: 364 days before the business date is the 8th, in Mexico as well.
    await expect(panel.locator('.aging-card')).toContainText('08 diciembre 2025');
    await expect(panel.locator('.aging-card')).not.toContainText('18:00:00');
    await expect(panel.locator('.timeline li').filter({ hasText: 'Synthetic reviewer' })).toContainText(
      '07 diciembre 2025 18:00:00'
    );
    await expect(panel.locator('.staff-fact')).toContainText('El personal responsable no está disponible');
    const selected = panel.locator('.stage-button').nth(0);
    await selected.click();
    await expect(panel.locator('.stage-detail h3')).toHaveText('Incorporación');

    await selectLanguage(/^English/);
    await assertTitle('Credit Origination Status');
    await expect(panel.locator('.stage-detail h3')).toHaveText('Onboarding');
    await expect(panel.locator('.aging-card')).toContainText('08 December 2025');
    await selectLanguage(/^Español(?: \(Spanish\))?$/);
    await assertTitle('Estado de originación del crédito');
    await selectLanguage(/^Français/);
    await assertTitle('Statut d’octroi du crédit');
    await expect(panel.locator('.stage-detail h3')).toHaveText('Intégration');
    await expect(panel.locator('.aging-card')).toContainText('364 jours calendaires');
    await expect(panel.locator('.aging-card')).toContainText('08 décembre 2025');
    await expect(selected).toHaveAttribute('aria-pressed', 'true');
    await expect(panel.locator('[aria-current="step"]')).toContainText('Conformité');
    await expect(page).toHaveURL(loanUrl);
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(start);
    expect(boardRequests).toEqual(['88']);
    expect(requests).toHaveLength(requestCount);
  });
});

test.describe('verification', () => {
  test.skip(before, 'Baseline capture only');

  test('renders the individual board from backend evidence only', async ({ page }) => {
    await openBoard(page);
    const panel = boardPanel(page);

    await expect(panel.locator('[aria-current="step"]')).toHaveCount(1);
    await expect(panel.locator('.stage').nth(2).locator('[aria-current="step"]')).toHaveCount(1);
    await expect(panel.locator('.stage.co-status-completed')).toHaveCount(2);
    await expect(panel.locator('.progress-card')).toContainText('2 of 9 stages completed');
    await expect(panel.locator('.aging-card')).toContainText('15 calendar days');
    await expect(panel.locator('.aging-card')).toContainText('Stalled');
    await expect(panel.locator('.staff-fact')).toContainText('Synthetic Officer');
  });

  test('renders v1.3 points, applicability and a recorded decision using the existing board request', async ({
    page
  }) => {
    const score: CreditParametricScore = {
      state: 'FINALIZED',
      customerProfile: 'NATURAL_PERSON',
      scoringProfile: 'NATURAL_PERSON',
      accumulatedPoints: 100,
      maxPoints: 100,
      finalScore: 100,
      outcome: 'PRE_APPROVED',
      projectedOutcome: null,
      pendingRequirements: [],
      pauseReason: null
    };
    const components: CreditOriginationScoreComponent[] = [
      { code: 'IDENTITY', displayName: 'Identity', required: true, status: 'COMPLETED', kind: 'FILTER' },
      {
        code: 'BANK_STATEMENTS',
        displayName: 'Bank statements',
        required: true,
        status: 'COMPLETED',
        kind: 'FILTER',
        measuredValue: 3,
        requiredValue: 3
      },
      {
        code: 'LEGAL_DOCUMENTATION',
        displayName: 'Legal documentation',
        required: false,
        status: 'UNAVAILABLE',
        evaluation: 'NOT_APPLICABLE',
        applicability: 'NOT_APPLICABLE',
        kind: 'FILTER'
      },
      ...[
        { code: 'CREDIT_BUREAU', maxPoints: 40 },
        { code: 'PAYMENT_CAPACITY', maxPoints: 40 },
        { code: 'SYNTAGE', maxPoints: 15 },
        { code: 'SAT', maxPoints: 5 }
      ].map(({ code, maxPoints }): CreditOriginationScoreComponent => ({
        code,
        displayName: code,
        required: true,
        status: 'COMPLETED',
        evaluation: 'COMPLETED',
        kind: 'BLOCK',
        points: maxPoints,
        maxPoints
      })),
      { code: 'RUG', displayName: 'RUG', required: false, status: 'PENDING', kind: 'OPTIONAL' }
    ];
    const decision: CreditOriginationDecision = {
      type: 'CREDIT_BUREAU_AUTHORIZATION',
      decision: 'Authorized',
      responsibleUser: 'Synthetic reviewer',
      decidedAt: '2026-11-10T11:00:00Z',
      source: 'Twenty CRM'
    };

    await page.route('**/credit-applications/87/origination-board', (route) => {
      const original = board(87);
      return route.fulfill({
        json: {
          ...original,
          applicationId: 'SYN-87',
          parametricScore: score,
          humanDecisions: [decision],
          stages: original.stages.map((stage) =>
            stage.code === 'PARAMETRIC_SCORE'
              ? { ...stage, scoreComponents: components, pendingRequirements: [] }
              : stage
          )
        }
      });
    });
    await openBoard(page);
    const panel = boardPanel(page);

    await expect(panel).toContainText('SYN-87');
    await expect(panel.locator('.score-result')).toContainText('100/100');
    await expect(panel.locator('.score-result')).toContainText('Pre-approved');
    await expect(panel.locator('.weighted-components .points')).toHaveText([
      '40/40',
      '40/40',
      '15/15',
      '5/5'
    ]);
    await expect(panel.locator('.score-status.co-status-not-applicable')).toHaveText('Not applicable');
    await expect(panel.locator('.timeline li').filter({ hasText: 'Synthetic reviewer' })).toContainText(
      'Human decision'
    );
  });

  test('shows score components in reference order with required and missing evidence', async ({ page }) => {
    await openBoard(page);
    const items = boardPanel(page).locator('.score-item');

    await expect(items.locator('strong')).toHaveText([
      'Credit Bureau',
      'Syntage Score',
      'SAT – Tax Authority',
      'RUG – Movable Collateral Registry',
      'RPC – Public Commercial Registry'
    ]);
    await expect(items.locator('.pill:not(.score-status)')).toHaveText([
      'Required',
      'Required',
      'Required',
      'Optional',
      'Optional'
    ]);
    await expect(items.locator('.score-status')).toHaveText([
      'Failed',
      'No evidence',
      'Completed',
      'In progress',
      'No evidence'
    ]);
    await expect(boardPanel(page).locator('.score-item.missing')).toHaveCount(2);
    await expect(boardPanel(page).locator('.requirements li')).toHaveText([
      /Credit Bureau/,
      /Syntage Score/
    ]);
    await expect(items.nth(0)).toContainText('Synthetic provider timeout');
  });

  test('inspects another stage without moving the current stage and opens existing tabs', async ({ page }) => {
    await openBoard(page);
    const panel = boardPanel(page);

    await panel.locator('.stage-button').nth(0).focus();
    await page.keyboard.press('Enter');
    await expect(panel.locator('.stage-detail')).toContainText('Selected stage');
    await expect(panel.locator('.stage-detail')).toContainText('Prospect registration');
    await expect(panel.locator('.stage-detail')).toContainText(
      'The server does not publish requirements for this stage.'
    );
    await expect(panel.locator('.stage').nth(2).locator('[aria-current="step"]')).toHaveCount(1);

    await panel.getByRole('link', { name: 'Loan documents' }).click();
    await expect(page).toHaveURL(/#\/clients\/90\/loans-accounts\/87\/loan-documents\?productType=loan$/);
  });

  test('explains the next action when an approval is recorded ahead of compliance', async ({ page }) => {
    await openBoard(page, APPROVED_AHEAD);
    const panel = boardPanel(page);
    const card = panel.locator('.next-action-card');

    // The recorded approval is kept; nothing is completed, downgraded or reordered.
    const approval = panel.locator('.stage').nth(STAGES.indexOf('APPROVAL'));
    await expect(approval).toHaveClass(/co-status-completed/);
    await expect(approval).toHaveClass(/out-of-sequence/);
    await expect(approval).toContainText('Recorded ahead');
    await expect(panel.locator('.stage').nth(1).locator('[aria-current="step"]')).toHaveCount(1);
    await expect(panel.locator('.stage.missing-prerequisite')).toHaveCount(3);

    await expect(card.getByRole('heading', { name: 'Next required action' })).toBeVisible();
    await expect(card).toContainText('Compliance has no recorded completion yet');
    await expect(card).toContainText('Compliance, with system verification');
    await expect(card).toContainText('Synthetic Officer');
    await expect(card).toContainText('Following stage');
    await expect(card).toContainText('cannot be confirmed here');
    await expect(card).toContainText('Guidance from the origination specification (not a verified list)');
    await expect(card).not.toContainText('No pending requirements');
    await expect(card.locator('.sequence-warning li')).toHaveText([
      'Compliance',
      'Parametric Score',
      'File Integration',
      'Credit Analysis'
    ]);
    // No stage command exists; the only button besides stage selection and the timeline filter is refresh.
    const commands = panel.locator('button:not(.stage-button):not(.mat-button-toggle-button)');
    await expect(commands).toHaveCount(1);
    await expect(commands).toContainText('Refresh');

    await card.getByRole('link', { name: 'Client profile' }).click();
    await expect(page).toHaveURL(/#\/clients\/90\/general$/);
  });

  test('opens a CRM application without a loan read-only by its Application ID', async ({ page }) => {
    await page.goto('/#/dashboard/origination/prospects/CRM-42');
    const panel = boardPanel(page);
    await expect(panel.locator('.stage')).toHaveCount(9);
    expect(boardRequests).toEqual(['prospect:CRM-42']);

    await expect(panel.locator('.stage').nth(3).locator('[aria-current="step"]')).toHaveCount(1);
    await expect(panel).toContainText('This application has no Mifos X loan yet.');
    await expect(panel.locator('.next-action-card')).toContainText('Synthetic executive');
    await expect(panel.locator('.next-action-card')).toContainText('is not available to you here');
    await expect(panel.locator('.quick-actions a')).toHaveCount(0);
  });

  test('blocks a renewal without its own Bureau query and keeps the projection apart from a score', async ({
    page
  }) => {
    await openBoard(page, RENEWAL);
    const panel = boardPanel(page);

    await expect(panel.locator('.application-facts')).toContainText('3f9c…b521');
    await expect(panel.locator('.application-facts a')).toHaveAttribute(
      'href',
      '#/clients/90/loans-accounts/12/general'
    );
    const alert = panel.locator('[data-alert="bureau"]');
    await expect(alert).toContainText('Missing consultation');
    await expect(alert).toContainText('03 November 2025');
    await expect(alert).toContainText('11 November 2026');
    await expect(panel.locator('[data-alert="inactivity"]')).toContainText('7');
    await expect(panel.locator('.score-result')).toContainText('55/100');
    await expect(panel.locator('.score-result')).not.toContainText('Final score');
    const projection = panel.locator('mifosx-credit-origination-projection');
    await expect(projection).toContainText('55–95');
    await expect(projection.locator('.scenarios li')).toHaveCount(4);
    await expect(panel.locator('[data-rule="updated-bureau"]')).toContainText('Blocks Proposal');
    await expect(panel.locator('[data-rule="microcredit"]')).toContainText('Not verified');
  });

  test('consults the audited file index once per opening and never while polling', async ({ page }) => {
    await page.clock.install();
    await openBoard(page, RENEWAL);
    const card = boardPanel(page).locator('.file-index-card');
    await expect(card).toContainText('1 of 2');
    await expect(card).not.toContainText('did_synthetic');
    const polled = boardRequests.length;
    await page.clock.fastForward(30_000);
    await expect.poll(() => boardRequests.length).toBe(polled + 1);
    expect(fileRequests).toEqual([]);

    await card.getByRole('button').click();
    await expect(card).toContainText('did_synthetic');
    await expect(card.locator('.access-log')).toContainText('Synthetic reviewer');
    await page.clock.fastForward(30_000);
    await expect.poll(() => boardRequests.length).toBe(polled + 2);
    await expect(card).toContainText('did_synthetic');
    expect(fileRequests).toEqual([
      `/fineract-provider/api/v2/credit-applications/${RENEWAL}/origination-board/file-index`
    ]);
  });

  test('filters the recorded history by stage and by human decisions', async ({ page }) => {
    await openBoard(page, RENEWAL);
    const timeline = boardPanel(page).locator('mifosx-credit-origination-timeline');

    await expect(timeline.locator('.timeline li')).toHaveCount(3);
    await expect(timeline).toContainText('Only the newest 500 recorded events are shown.');
    await timeline.getByRole('radio', { name: /Human decisions/ }).click();
    await expect(timeline.locator('.timeline li')).toHaveCount(1);
    await expect(timeline.locator('.timeline li')).toContainText('Synthetic reason');
    await timeline.getByRole('radio', { name: /Stage 3/ }).click();
    await expect(timeline.locator('.timeline li')).toContainText(['SAT']);
  });

  test('opens the dashboard from the first entry of the side menu', async ({ page }) => {
    await page.goto('/#/home');
    await page.getByRole('dialog', { name: 'Warning' }).getByRole('button', { name: 'Close' }).click();
    const entry = page.locator('mifosx-sidenav mat-nav-list mat-list-item').first();
    await expect(entry).toContainText('Origination dashboard');
    await entry.click();

    await expect(page).toHaveURL(/#\/dashboard\/origination$/);
    await expect(dashboardPanel(page).locator('.kpi-card')).toHaveCount(7);
    await expect(dashboardPanel(page).getByRole('combobox', { name: 'Branch' })).toBeEnabled();
    expect(dashboardQueries).toHaveLength(1);
  });

  test('renders KPI cards, the undefined progress rate and nine stage bars', async ({ page }) => {
    await openDashboard(page);
    const panel = dashboardPanel(page);

    expect(dashboardQueries).toHaveLength(1);
    expect(Object.fromEntries(dashboardQueries[0].searchParams)).toEqual({ offset: '0', limit: '11' });
    await expect(panel.locator('.kpi-value')).toHaveText([
      '28',
      '23',
      '3',
      'Not available',
      'Not available',
      'Not available',
      'Not available'
    ]);
    await expect(panel.locator('.kpi-card').nth(0)).toContainText('31 applications');
    await expect(panel.locator('.progress-rate')).not.toContainText('%');
    await expect(panel.locator('.distribution li')).toHaveCount(9);
    await expect(panel.locator('.events-only')).toHaveCount(4);
    await expect(panel.locator('.scoring-card')).toContainText('does not provide per-component scoring totals');
    await expect(panel.locator('tbody tr')).toHaveCount(10);
  });

  test('filters and pages through the server-side stalled list', async ({ page }) => {
    await openDashboard(page);
    const panel = dashboardPanel(page);

    await panel.getByRole('button', { name: 'Next page' }).click();
    await expect(panel.locator('tbody tr').first()).toContainText('Synthetic Client 11');
    expect(dashboardQueries.at(-1)!.searchParams.get('offset')).toBe('10');

    await panel.getByRole('combobox', { name: 'Branch' }).click();
    await page.getByRole('option', { name: 'Synthetic East' }).click();
    await expect(panel.locator('.kpi-value').nth(1)).toHaveText('11');
    expect(Object.fromEntries(dashboardQueries.at(-1)!.searchParams)).toEqual({
      offset: '0',
      limit: '11',
      officeId: '2'
    });
    await expect(panel.locator('.scope-bar')).toContainText('Synthetic East');

    await panel.getByRole('combobox', { name: 'Loan product' }).click();
    await page.getByRole('option', { name: 'Synthetic Term Loan' }).click();
    await expect(panel.locator('tbody tr')).toHaveCount(3);
    expect(dashboardQueries.at(-1)!.searchParams.get('productId')).toBe('4');

    await panel.getByRole('button', { name: 'Reset filters' }).click();
    await expect(panel.locator('.kpi-value').nth(1)).toHaveText('23');
    expect(Object.fromEntries(dashboardQueries.at(-1)!.searchParams)).toEqual({ offset: '0', limit: '11' });
  });

  test('polls the visible dashboard and stops after leaving it', async ({ page }) => {
    await page.clock.install();
    await openDashboard(page);
    const requests = dashboardQueries.length;

    await page.clock.fastForward(30_000);
    await expect.poll(() => dashboardQueries.length).toBe(requests + 1);

    await page.getByRole('tab', { name: 'Dashboard', exact: true }).click();
    await expect(dashboardPanel(page)).toHaveCount(0);
    await page.clock.fastForward(60_000);
    expect(dashboardQueries).toHaveLength(requests + 1);
  });

  test('navigates from a stalled row to its credit application board', async ({ page }) => {
    await openDashboard(page);
    const row = dashboardPanel(page).locator('tbody tr').first();
    await expect(row).toContainText('Prospect 501');

    await row.getByRole('link', { name: 'Open origination status for application 101' }).click();
    await expect(page).toHaveURL(/#\/clients\/201\/loans-accounts\/101\/origination-status$/);
    await expect(boardPanel(page).locator('.stage')).toHaveCount(9);
    expect(boardRequests).toEqual(['101']);
  });

  test('reports an unsupported endpoint instead of zero prospects and retries failures', async ({ page }) => {
    dashboardMode = 'unsupported';
    await page.goto('/#/dashboard');
    await page.getByRole('tab', { name: 'Origination', exact: true }).click();
    const panel = dashboardPanel(page);
    await expect(panel.getByRole('alert')).toContainText('does not provide the origination dashboard');
    await expect(panel.locator('.kpi-card')).toHaveCount(0);

    dashboardMode = 'failure';
    await panel.getByRole('button', { name: 'Retry' }).click();
    await expect(panel.getByRole('alert')).toContainText('Unable to load the origination dashboard');

    dashboardMode = 'empty';
    await panel.getByRole('button', { name: 'Retry' }).click();
    // Without filters an empty response describes the whole authorized population.
    await expect(panel).toContainText('No active credit applications are recorded in your office hierarchy.');
    await expect(panel).toContainText('No applications are past the red cutoff of 10 calendar days for these filters.');
  });
});

test.describe('restricted permissions', () => {
  test.skip(before, 'Baseline capture only');
  test.use({ mifosPermissions: ['READ_CLIENT'] });

  test('hides the tab, blocks the direct board route and sends no origination requests', async ({ page }) => {
    await page.goto('/#/dashboard');
    await expect(page.getByRole('tab', { name: 'Commercial panel', exact: true })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Origination', exact: true })).toHaveCount(0);

    await page.goto('/#/clients/90/loans-accounts/87/origination-status?productType=loan');
    // The READ_LOAN guard redirects to '/', which the shell routes to /home; wait for that before asserting.
    await expect(page).toHaveURL(/#\/home$/);
    await expect(page.locator('mifosx-home')).toBeVisible();
    await expect(boardPanel(page)).toHaveCount(0);
    expect(dashboardQueries).toEqual([]);
    expect(boardRequests).toEqual([]);
  });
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
    const theme = dark ? 'dark' : 'light';
    test(`lays out both dashboards at ${width}px in the ${theme} theme`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1200 });
      await page.addInitScript(
        (enabled) => localStorage.setItem('mifosXThemeDarkEnabled', JSON.stringify(enabled)),
        dark
      );
      await mkdir(evidence, { recursive: true });
      const prefix = `${evidence}/${before ? 'before' : 'after'}-${width}-${theme}`;

      await page.goto('/#/dashboard');
      await expect(page.getByRole('tab', { name: 'Dashboard', exact: true })).toBeVisible();
      if (before) {
        await page.screenshot({ path: `${prefix}-dashboard.png`, fullPage: true });
        await page.goto('/#/clients/90/loans-accounts/87/origination-status?productType=loan');
        await expect(page.locator('mifosx-credit-origination-status .stage')).toHaveCount(9);
        await page.screenshot({ path: `${prefix}-board.png`, fullPage: true });
        return;
      }

      await page.getByRole('tab', { name: 'Origination', exact: true }).click();
      await expect(dashboardPanel(page).locator('.kpi-card')).toHaveCount(7);
      await expect(page.locator('body')).toHaveClass(new RegExp(`\\b${theme}-theme\\b`));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      expect(await containedHorizontally(dashboardPanel(page))).toBe(true);
      await page.screenshot({ path: `${prefix}-dashboard.png`, fullPage: true });

      await openBoard(page);
      const panel = boardPanel(page);
      expect(await containedHorizontally(panel)).toBe(true);
      await page.screenshot({ path: `${prefix}-board.png`, fullPage: true });
      await panel.locator('.score-card').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${prefix}-board-scoring.png` });
    });
  }
}
