/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DOCUMENT, DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, Subject, of, throwError } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { LoansService } from 'app/loans/loans.service';
import { CREDIT_ORIGINATION_STAGE_CODES } from 'app/loans/models/credit-origination-board.model';
import { CreditCommercialPortfolioQuery } from 'app/loans/models/credit-origination-dashboard.model';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from 'environments/environment';
import { CommercialPortfolioComponent } from './commercial-portfolio.component';

const STAGES = CREDIT_ORIGINATION_STAGE_CODES.filter((code) => code !== 'RECOVERY');

/** One application as the WEB-1670 backend assembles it; the traffic light is authoritative input. */
interface FakeApplication {
  applicationId: string | null;
  loanId: number | null;
  clientId: number | null;
  loanAccountNo?: string;
  customerName: string;
  officeId: number;
  productId: number;
  profile: string;
  staffId: number | null;
  stage: string;
  status?: string;
  crmStatus?: string | null;
  crmSync?: string;
  days: number | null;
  light: string;
  score?: [
    number,
    string
  ];
  pending?: { code: string; status: string; reason: string | null }[];
  type?: 'NEW' | 'RENEWAL' | 'RESTRUCTURING';
  previousLoan?: { loanId: number | null; accountNo: string | null; reference: string | null };
  /** Result of the updated Bureau rule of a renewal or restructuring. */
  bureau?: 'SATISFIED' | 'MISSING_CONSULTATION' | 'MISSING_AUTHORIZATION' | 'UNKNOWN';
  /** Types of the missing documents; absent when no source reports the file. */
  missing?: string[];
  paused?: boolean;
}

const app = (overrides: Partial<FakeApplication> & Pick<FakeApplication, 'customerName'>): FakeApplication => ({
  applicationId: null,
  loanId: null,
  clientId: null,
  officeId: 2,
  productId: 12,
  profile: 'NATURAL_PERSON',
  staffId: 2,
  stage: 'APPROVAL',
  crmStatus: 'COMMITTEE_DECISION',
  days: 0,
  light: 'NONE',
  ...overrides
});

const fixtures: FakeApplication[] = [
  app({
    applicationId: 'SOL-01',
    loanId: 1,
    clientId: 101,
    customerName: 'Ada Example',
    officeId: 1,
    productId: 11,
    profile: 'LEGAL_ENTITY',
    staffId: 1,
    stage: 'COMPLIANCE',
    crmStatus: 'UNDER_VERIFICATION',
    days: 12,
    light: 'RED',
    pending: [{ code: 'UNDER_VERIFICATION', status: 'CURRENT', reason: 'Proof of address pending' }]
  }),
  app({
    applicationId: 'SOL-02',
    loanId: 2,
    clientId: 102,
    customerName: 'Bea Example',
    stage: 'CREDIT_ANALYSIS',
    crmStatus: 'HUMAN_REVIEW',
    days: 7,
    light: 'ORANGE',
    score: [
      72,
      'HUMAN_REVIEW'
    ],
    type: 'RENEWAL',
    previousLoan: { loanId: 90, accountNo: '000000090', reference: '90' },
    bureau: 'MISSING_CONSULTATION',
    missing: [
      'PROOF_OF_ADDRESS',
      'SIGNED_CONTRACT'
    ]
  }),
  app({
    applicationId: 'SOL-03',
    loanId: 3,
    clientId: 103,
    customerName: 'Chao Example',
    officeId: 1,
    profile: 'LEGAL_ENTITY',
    staffId: 1,
    stage: 'LEGAL_INSTRUMENTATION',
    crmStatus: 'PROPOSAL',
    days: 3,
    light: 'YELLOW',
    score: [
      89,
      'PRE_APPROVED'
    ],
    pending: [{ code: 'PROPOSAL', status: 'CURRENT', reason: 'Electronic signature pending' }],
    type: 'NEW',
    missing: []
  }),
  // CRM-only: no Fineract loan or client yet.
  app({
    applicationId: 'CRM-04',
    customerName: 'Dara Example',
    stage: 'PARAMETRIC_SCORE',
    crmStatus: 'SCORE_EVALUATION',
    crmSync: 'STALE',
    days: null,
    light: 'UNKNOWN',
    pending: [{ code: 'SAT', status: 'IN_PROGRESS', reason: null }]
  }),
  app({
    applicationId: 'CRM-05',
    customerName: 'Eli Example',
    stage: 'ONBOARDING',
    crmStatus: 'NEW',
    days: 0,
    light: 'NONE'
  }),
  // Fineract-only: no verified CRM Application ID.
  app({
    loanId: 6,
    clientId: 106,
    loanAccountNo: '000000006',
    customerName: 'Fio Example',
    officeId: 1,
    staffId: 1,
    stage: 'FILE_INTEGRATION',
    crmStatus: null,
    days: 1,
    light: 'YELLOW',
    paused: true
  }),
  app({
    applicationId: 'SOL-07',
    loanId: 7,
    clientId: 107,
    customerName: 'Gus Example',
    stage: 'DISBURSEMENT',
    status: 'COMPLETED',
    crmStatus: 'WON',
    days: 4,
    light: 'NOT_APPLICABLE'
  }),
  ...[
    [
      5,
      'YELLOW'
    ],
    [
      6,
      'ORANGE'
    ],
    [
      10,
      'ORANGE'
    ],
    [
      11,
      'RED'
    ]
  ].map(
    ([
        days,
        light
      ], index) =>
      app({
        applicationId: `SOL-${String(index + 8).padStart(2, '0')}`,
        loanId: index + 8,
        clientId: index + 108,
        customerName: `Boundary ${days}`,
        days: days as number,
        light: light as string
      })
  )
];

const offices = [
  { id: 1, name: 'Central' },
  { id: 2, name: 'East' }
];
const products = [
  { id: 11, name: 'Product A' },
  { id: 12, name: 'Product B' }
];
const staffNames: Record<number, string> = { 1: 'Executive A', 2: 'Executive B' };

const percent = (numerator: number, denominator: number) =>
  denominator ? Math.round((numerator * 10000) / denominator) / 100 : null;

function toBackend(row: FakeApplication): Record<string, unknown> {
  const completed = row.light === 'NOT_APPLICABLE';
  const order = STAGES.indexOf(row.stage as (typeof STAGES)[number]);
  return {
    applicationId: row.applicationId,
    references: {
      prospectId: null,
      clientId: row.clientId,
      loanId: row.loanId,
      loanAccountNo: row.loanAccountNo ?? (row.loanId ? String(row.loanId).padStart(9, '0') : null)
    },
    board: row.loanId
      ? { type: 'CREDIT_APPLICATION', key: String(row.loanId) }
      : { type: 'CRM_PROSPECT', key: row.applicationId },
    customerName: row.customerName,
    productId: row.productId,
    productName: products.find((product) => product.id === row.productId)!.name,
    customerProfile: row.profile,
    officeId: row.officeId,
    officeName: offices.find((office) => office.id === row.officeId)!.name,
    executive: row.staffId ? { staffId: row.staffId, name: staffNames[row.staffId], source: 'LOAN_OFFICER' } : null,
    currentStage: row.stage,
    currentStageOrder: order + 1,
    stageStatus: row.status ?? 'CURRENT',
    crmStatus: row.crmStatus,
    responsibleDepartment: 'CREDIT',
    responsibleUser: null,
    progress: {
      completedStages: completed ? 8 : order,
      totalStages: 8,
      stages: STAGES.map((code, index) => ({
        code,
        order: index + 1,
        status: completed || index < order ? 'COMPLETED' : index === order ? 'CURRENT' : 'PENDING'
      }))
    },
    score: row.score
      ? { state: 'FINALIZED', finalScore: row.score[0], outcome: row.score[1], progressionPaused: false }
      : {
          state: row.paused ? 'PAUSED' : 'IN_PROGRESS',
          finalScore: null,
          outcome: null,
          accumulatedPoints: 35,
          projectedOutcome: 'PRE_APPROVED',
          progressionPaused: !!row.paused,
          pauseReason: row.paused ? 'COMMITMENTS_AT_OR_ABOVE_30_PERCENT_OF_INCOME' : null
        },
    aging: {
      lastActionOn: row.days === null ? null : '2026-12-01T10:00:00Z',
      daysSinceLastAction: row.days,
      trafficLight: row.light,
      status: row.light === 'RED' ? 'STALLED' : 'ON_TIME',
      originationStartedOn: '2026-12-01T10:00:00Z',
      daysInOrigination: 19
    },
    pendingItems: (row.pending ?? []).map((item) => ({ ...item, stage: row.stage, source: 'TWENTY_CRM' })),
    application: {
      type: row.type ?? 'UNKNOWN',
      typeSource: row.type ? 'TWENTY_CRM' : null,
      submittedOn: '2026-12-01T06:00:00Z',
      maskedIdHash: '••••••••••9f3a',
      previousLoan: row.previousLoan ?? null
    },
    regulatory: {
      updatedBureau: {
        status: row.bureau ?? (row.type ? 'NOT_APPLICABLE' : 'UNKNOWN'),
        reason: row.bureau === 'MISSING_CONSULTATION' ? 'NO_CONSULTATION' : null,
        blocks: row.bureau?.startsWith('MISSING') ? 'PROPOSAL' : null
      },
      c0441: {
        status: 'NOT_APPLICABLE',
        reason: row.profile === 'LEGAL_ENTITY' ? 'BEFORE_EFFECTIVE_DATE' : 'CUSTOMER_PROFILE',
        effectiveFrom: [
          2028,
          1,
          1
        ]
      },
      retention: { status: 'NOT_STARTED', reason: 'OBLIGATIONS_OUTSTANDING', periodYears: 10, legalHold: false }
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
    crmSync: { status: row.crmSync ?? 'AVAILABLE', observedAt: '2026-12-20T09:00:00Z' }
  };
}

/** The totals that CreditCommercialPortfolioRegulatoryCounter reports for the matching applications. */
function regulatoryTotals(rows: FakeApplication[]): Record<string, unknown> {
  const count = (matches: (row: FakeApplication) => boolean) => rows.filter(matches).length;
  const continuation = (row: FakeApplication) => row.type === 'RENEWAL' || row.type === 'RESTRUCTURING';
  const legalEntities = count((row) => row.profile === 'LEGAL_ENTITY');
  return {
    fileIndex: {
      total: rows.length,
      complete: count((row) => row.missing?.length === 0),
      missingItems: count((row) => row.missing?.length > 0),
      unknown: count((row) => !row.missing),
      missingDocuments: rows.reduce((sum, row) => sum + (row.missing?.length ?? 0), 0)
    },
    updatedBureau: {
      total: count(continuation),
      renewals: count((row) => row.type === 'RENEWAL'),
      restructurings: count((row) => row.type === 'RESTRUCTURING'),
      satisfied: count((row) => row.bureau === 'SATISFIED'),
      missingConsultation: count((row) => row.bureau === 'MISSING_CONSULTATION'),
      missingAuthorization: count((row) => row.bureau === 'MISSING_AUTHORIZATION'),
      unknown: count((row) => row.bureau === 'UNKNOWN'),
      blockedBeforeProposal: count((row) => !!row.bureau?.startsWith('MISSING')),
      typeUnknown: count((row) => !row.type)
    },
    c0441: {
      effectiveFrom: [
        2028,
        1,
        1
      ],
      legalEntities,
      applicable: 0,
      complete: 0,
      incomplete: 0,
      dataUnknown: 0,
      beforeEffectiveDate: legalEntities,
      otherCreditClass: 0,
      applicabilityUnknown: 0,
      profileUnknown: 0
    }
  };
}

const rank = (row: FakeApplication) => (row.light === 'NOT_APPLICABLE' ? 2 : row.days === null ? 1 : 0);

/** Applies filters, ordering and metrics as CreditCommercialPortfolioAggregator does. */
function backendPortfolio(
  rows: FakeApplication[],
  query: CreditCommercialPortfolioQuery,
  crmSync = 'AVAILABLE'
): Record<string, unknown> {
  const q = query.q?.trim().toLowerCase() || null;
  const matching = rows.filter(
    (row) =>
      (!query.officeId || row.officeId === query.officeId) &&
      (!query.productId || row.productId === query.productId) &&
      (!query.executiveId || row.staffId === query.executiveId) &&
      (!query.customerProfile || row.profile === query.customerProfile) &&
      (!query.stage || row.stage === query.stage) &&
      (!query.aging || row.light === query.aging) &&
      (!q ||
        row.applicationId?.toLowerCase().includes(q) ||
        row.customerName.toLowerCase().includes(q) ||
        String(row.loanId) === q)
  );
  const sign = query.sortOrder === 'DESC' ? -1 : 1;
  const ordered = [...matching].sort(
    (left, right) =>
      rank(left) - rank(right) ||
      (left.days === null || right.days === null ? 0 : sign * (left.days - right.days)) ||
      (left.loanId ?? Infinity) - (right.loanId ?? Infinity) ||
      String(left.applicationId).localeCompare(String(right.applicationId))
  );
  const open = matching.filter((row) => row.light !== 'NOT_APPLICABLE');
  const count = (light: string, list = open) => list.filter((row) => row.light === light).length;
  const disbursed = matching.length - open.length;
  const within = count('NONE') + count('YELLOW') + count('ORANGE');
  const reachedExactly = (order: number) =>
    matching.filter((row) =>
      row.light === 'NOT_APPLICABLE' ? order === 9 : STAGES.indexOf(row.stage as never) + 1 === order
    ).length;
  const reached = (order: number) =>
    Array.from({ length: 10 - order }, (_, index) => reachedExactly(order + index)).reduce((a, b) => a + b, 0);
  return {
    businessDate: [
      2026,
      12,
      20
    ],
    period: {
      from: [
        2026,
        12,
        1
      ],
      to: [
        2026,
        12,
        20
      ]
    },
    filters: {
      q: q ? query.q.trim() : null,
      officeId: query.officeId ?? null,
      executiveId: query.executiveId ?? null,
      productId: query.productId ?? null,
      customerProfile: query.customerProfile ?? null,
      stage: query.stage ?? null,
      aging: query.aging ?? null,
      orderBy: 'daysSinceLastAction',
      sortOrder: query.sortOrder
    },
    agingUnit: 'CALENDAR_DAYS',
    inactiveThresholdDays: 10,
    metrics: {
      totalApplications: matching.length,
      inOrigination: open.length,
      disbursedInPeriod: disbursed,
      inactiveOverThreshold: count('RED'),
      aging: {
        none: count('NONE'),
        yellow: count('YELLOW'),
        orange: count('ORANGE'),
        red: count('RED'),
        unknown: count('UNKNOWN')
      },
      tenDayRule: {
        thresholdDays: 10,
        withinThreshold: within,
        measured: within + count('RED'),
        compliancePercent: percent(within, within + count('RED'))
      },
      cycleTime: {
        basis: 'ONBOARDING_ENTRY_TO_DISBURSEMENT',
        unit: 'CALENDAR_DAYS',
        medianDays: disbursed ? 18.5 : null,
        averageDays: disbursed ? 18.5 : null,
        measured: disbursed,
        unmeasured: 0
      },
      actionRequired: {
        definition: 'RECORDED_ACTION_REQUIRED_OVER_PORTFOLIO',
        numerator: matching.filter((row) => row.stage === 'FILE_INTEGRATION').length,
        denominator: matching.length,
        percent: percent(matching.filter((row) => row.stage === 'FILE_INTEGRATION').length, matching.length)
      },
      scoreDistribution: {
        preApproved: matching.filter((row) => row.score?.[1] === 'PRE_APPROVED').length,
        humanReview: matching.filter((row) => row.score?.[1] === 'HUMAN_REVIEW').length,
        rejected: matching.filter((row) => row.score?.[1] === 'REJECTED').length,
        notScored: matching.filter((row) => !row.score).length
      },
      pausedForPaymentCapacity: matching.filter((row) => row.paused).length,
      businessHourSlaCompliance: null,
      businessHourSlaAvailability: 'UNDEFINED'
    },
    regulatory: regulatoryTotals(matching),
    stages: STAGES.map((code, index) => {
      const atStage = open.filter((row) => row.stage === code);
      const previous = index === 0 ? matching.length : reached(index);
      return {
        code,
        order: index + 1,
        displayName: code,
        responsibleDepartment: 'COMMERCIAL',
        sourceStatuses: [] as string[],
        applications: atStage.length,
        completed: code === 'DISBURSEMENT' ? disbursed : 0,
        yellow: count('YELLOW', atStage),
        orange: count('ORANGE', atStage),
        red: count('RED', atStage),
        unknownAging: count('UNKNOWN', atStage),
        blocked: atStage.filter((row) => row.bureau?.startsWith('MISSING')).length,
        reached: reached(index + 1),
        conversion: {
          numerator: reached(index + 1),
          denominator: previous,
          percent: percent(reached(index + 1), previous)
        }
      };
    }),
    applications: {
      totalFilteredRecords: matching.length,
      pageItems: ordered.slice(query.offset, query.offset + query.limit).map(toBackend)
    },
    crmSync: { source: 'TWENTY_CRM', status: crmSync, observedAt: null, maxAgeSeconds: 900, staleCount: 0 }
  };
}

const history = (row: {
  creditApplicationId: number | null;
  applicationId: string | null;
}): Record<string, unknown> => ({
  creditApplicationId: row.creditApplicationId,
  applicationId: row.applicationId,
  events: [
    {
      occurredOn: '2026-12-01T10:00:00Z',
      type: 'STAGE_EVENT',
      stage: 'COMPLIANCE',
      status: 'CURRENT',
      actorName: 'Executive A',
      reason: 'Proof of address pending'
    },
    // As the live savings-plugin sends it: each CRM human decision is an event and a humanDecisions entry.
    {
      occurredOn: '2026-11-25T00:00:00Z',
      type: 'CRM_HUMAN_DECISION',
      subject: 'ONBOARDING_APPROVAL',
      status: 'APPROVED',
      actorName: 'Synthetic Reviewer',
      source: 'TWENTY_CRM'
    },
    { occurredOn: '2026-11-20T00:00:00Z', type: 'LOAN_SUBMITTED', actorName: 'Teller' }
  ],
  truncated: false,
  humanDecisions: [
    {
      type: 'ONBOARDING_APPROVAL',
      decision: 'APPROVED',
      responsibleUser: 'Synthetic Reviewer',
      decidedAt: '2026-11-25T00:00:00Z',
      source: 'TWENTY_CRM'
    }
  ],
  crmSync: { status: 'AVAILABLE' }
});

const overdueResponse = {
  inactiveThresholdDays: 10,
  summary: { activeApplications: 0, stalledRedApplications: 0 },
  stages: CREDIT_ORIGINATION_STAGE_CODES.map((code) => ({ code, applicationCount: 0 })),
  stalledApplications: { totalFilteredRecords: 0, pageItems: [] as unknown[] }
};

/** What the application provides to the date pipes. */
const dateProviders = [
  DatePipe,
  {
    provide: SettingsService,
    useValue: { dateFormat: 'dd MMMM yyyy', datetimeFormat: 'dd MMMM yyyy HH:mm:ss', language: { code: 'en' } }
  }
];

const httpError = (status: number) => throwError(() => new HttpErrorResponse({ status }));

describe('CommercialPortfolioComponent with the production source', () => {
  let fixture: ComponentFixture<CommercialPortfolioComponent>;
  let component: CommercialPortfolioComponent;
  let view: HTMLElement;
  let rows: FakeApplication[];
  let permissions: string[];
  let getPortfolio: jest.Mock;
  let getOverdue: jest.Mock;
  let getHistory: jest.Mock;
  let getProspectHistory: jest.Mock;
  let getFileIndex: jest.Mock;
  let getStaff: jest.Mock;
  let document: Document;
  let isHidden: jest.SpyInstance;
  const originalRbac = environment.productionModeEnableRBAC;

  beforeEach(() => {
    rows = fixtures;
    permissions = [
      'READ_LOAN',
      'READ_CLIENT',
      'READ_STAFF'
    ];
    environment.productionModeEnableRBAC = true;
    getPortfolio = jest.fn((query: CreditCommercialPortfolioQuery) => of(backendPortfolio(rows, query)));
    getOverdue = jest.fn(() => of(overdueResponse));
    getHistory = jest.fn((id: number) =>
      of(history({ creditApplicationId: id, applicationId: rows.find((row) => row.loanId === id)?.applicationId }))
    );
    getProspectHistory = jest.fn((id: string) => of(history({ creditApplicationId: null, applicationId: id })));
    getFileIndex = jest.fn((creditApplicationId: number) =>
      of({
        creditApplicationId,
        applicationId: rows.find((row) => row.loanId === creditApplicationId)?.applicationId,
        status: 'MISSING_ITEMS',
        requiredCount: 9,
        indexedCount: 7,
        missingCount: 2,
        entries: [{ document: 'PROOF_OF_ADDRESS', stage: 'ONBOARDING', status: 'MISSING' }]
      })
    );
    getStaff = jest.fn(() =>
      of([
        { id: 2, displayName: 'Executive B' },
        { id: 1, displayName: 'Executive A' }
      ])
    );
    TestBed.configureTestingModule({
      imports: [
        CommercialPortfolioComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ...dateProviders,
        {
          provide: LoansService,
          useValue: {
            getCreditCommercialPortfolio: getPortfolio,
            getCreditOriginationDashboard: getOverdue,
            getCreditApplicationHistory: getHistory,
            getCreditProspectHistory: getProspectHistory,
            getCreditOriginationFileIndex: getFileIndex
          }
        },
        { provide: HttpClient, useValue: { get: getStaff } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    });
    document = TestBed.inject(DOCUMENT);
    isHidden = jest.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    fixture = TestBed.createComponent(CommercialPortfolioComponent);
    component = fixture.componentInstance;
    view = fixture.nativeElement;
    fixture.componentRef.setInput('offices', offices);
    fixture.componentRef.setInput('products', products);
  });

  afterEach(() => {
    isHidden.mockRestore();
    environment.productionModeEnableRBAC = originalRbac;
  });

  const lastQuery = (): CreditCommercialPortfolioQuery => getPortfolio.mock.lastCall[0];
  const text = (selector: string) => view.querySelector(selector)?.textContent ?? '';
  const texts = (selector: string) =>
    Array.from(view.querySelectorAll(selector)).map((element) => element.textContent.trim());
  const FOLIOS = 'tbody td:first-child > a, tbody td:first-child > strong';
  const rowOf = (folio: string) =>
    Array.from(view.querySelectorAll('tbody tr')).find((row) => row.textContent.includes(folio))!;
  const select = (folio: string) => {
    rowOf(folio).querySelector<HTMLButtonElement>('td:last-child button').click();
    render();
  };
  const categoryButtons = () => Array.from(view.querySelectorAll<HTMLButtonElement>('.aging-categories button'));
  const render = () => {
    fixture.detectChanges();
    fixture.detectChanges();
  };

  it('reads the full portfolio endpoint and renders eligible applications with authoritative metrics', fakeAsync(() => {
    render();
    expect(getPortfolio).toHaveBeenCalledTimes(1);
    expect(getOverdue).not.toHaveBeenCalled();
    expect(lastQuery()).toMatchObject({ offset: 0, limit: 10, sortOrder: 'DESC', aging: null, q: '' });
    expect(component.scope()).toBe('portfolio');
    expect(view.querySelectorAll('tbody tr')).toHaveLength(10);
    expect(texts(FOLIOS)).toEqual([
      'SOL-01',
      'SOL-11',
      'SOL-10',
      'SOL-02',
      'SOL-09',
      'SOL-08',
      'SOL-03',
      '000000006',
      'CRM-05',
      'CRM-04'
    ]);
    expect(texts('.summary-grid.full strong')).toEqual([
      '10',
      '3',
      '3',
      '2',
      'creditOrigination.aging.days',
      '9.1%',
      '77.8%',
      'commercialPipeline.unavailable'
    ]);
    expect(component.data()).toMatchObject({
      total: 11,
      totalApplications: 11,
      disbursedInPeriod: 1,
      cycleTimeDays: 18.5,
      slaCompliance: null,
      period: { from: '2026-12-01', to: '2026-12-20' },
      scores: { preApproved: 1, humanReview: 1, rejected: 0, notFinalized: 9 }
    });
    expect(texts('.funnel > li')[7]).toContain('commercialPortfolio.disbursedCount');
    expect(view.querySelectorAll('.funnel mat-progress-bar')).toHaveLength(8);
    expect(text('.table-heading h3')).toContain('commercialPortfolio.applications');
    expect(view.querySelector('.search-field input')).toBeTruthy();
    // Authoritative per-stage states drive the tracker of every row.
    expect(view.querySelectorAll('tbody tr:first-child .tracker li.completed')).toHaveLength(1);
    expect(text('tbody tr:first-child')).toContain('Proof of address pending');
    expect(text('tbody tr:first-child')).toContain('Central');
    fixture.destroy();
  }));

  it('labels same-day, unknown, completed and boundary aging from the backend traffic light', fakeAsync(() => {
    render();
    const cell = (folio: string) =>
      Array.from(view.querySelectorAll('tbody tr')).find((row) => row.textContent.includes(folio))!;
    const label = (folio: string) => cell(folio).querySelector('td:nth-child(3) small').textContent.trim();
    expect(label('000000006')).toBe('commercialPipeline.onTime');
    expect(label('SOL-08')).toBe('commercialPipeline.onTime');
    expect(label('SOL-09')).toBe('commercialPipeline.atRisk');
    expect(label('SOL-10')).toBe('commercialPipeline.atRisk');
    expect(label('SOL-11')).toBe('commercialPipeline.overdue');
    expect(cell('SOL-11').querySelector('.dot.red')).toBeTruthy();
    expect(label('CRM-05')).toBe('commercialPortfolio.agingToday');
    expect(cell('CRM-05').querySelector('td:nth-child(3) .dot')).toBeNull();
    expect(label('CRM-04')).toBe('commercialPipeline.durationUnknown');
    expect(cell('CRM-04').querySelector('td:nth-child(3) .aging')).toBeNull();

    component.changePage({ pageIndex: 1, pageSize: 10, length: 11 });
    render();
    expect(lastQuery().offset).toBe(10);
    expect(label('SOL-07')).toBe('commercialPortfolio.agingCompleted');
    expect(cell('SOL-07').querySelector('td:nth-child(3) .aging')).toBeNull();
    fixture.destroy();
  }));

  it('switches aging categories on the server and back to All, with verified counts', fakeAsync(() => {
    render();
    const buttons = categoryButtons();
    expect(buttons.map((button) => button.getAttribute('aria-pressed'))).toEqual([
      'true',
      'false',
      'false',
      'false'
    ]);
    expect(texts('.aging-categories .count')).toEqual([
      '11',
      '3',
      '3',
      '2'
    ]);
    for (const [
      index,
      light,
      folios
    ] of [
      [
        1,
        'YELLOW',
        [
          'SOL-08',
          'SOL-03',
          '000000006'
        ]
      ],
      [
        2,
        'ORANGE',
        [
          'SOL-10',
          'SOL-02',
          'SOL-09'
        ]
      ],
      [
        3,
        'RED',
        [
          'SOL-01',
          'SOL-11'
        ]
      ]
    ] as const) {
      categoryButtons()[index].click();
      render();
      expect(lastQuery()).toMatchObject({ aging: light, offset: 0 });
      expect(categoryButtons()[index].getAttribute('aria-pressed')).toBe('true');
      expect(categoryButtons()[index].querySelector('mat-icon')?.textContent).toBe('check');
      expect(texts(FOLIOS)).toEqual(folios);
      expect(component.data().rows.every((row) => row.aging === light)).toBe(true);
      // Counts of the other filters stay visible while a category is selected.
      expect(texts('.aging-categories .count')).toEqual([
        '11',
        '3',
        '3',
        '2'
      ]);
    }
    // Every switch reused the cached category counts: one request per category.
    expect(getPortfolio).toHaveBeenCalledTimes(4);
    categoryButtons()[0].click();
    render();
    expect(lastQuery().aging).toBeNull();
    expect(view.querySelectorAll('tbody tr')).toHaveLength(10);
    expect(component.data().total).toBe(11);
    fixture.destroy();
  }));

  it('combines branch and aging filters and resets pagination', fakeAsync(() => {
    render();
    component.changePage({ pageIndex: 1, pageSize: 10, length: 11 });
    component.filters.controls.officeId.setValue(2);
    render();
    expect(lastQuery()).toMatchObject({ officeId: 2, offset: 0, aging: null });
    component.selectAging('ORANGE');
    render();
    expect(lastQuery()).toMatchObject({ officeId: 2, aging: 'ORANGE', offset: 0 });
    expect(component.data().total).toBe(3);
    expect(component.data().agingCounts).toMatchObject({ ORANGE: 3, YELLOW: 0, RED: 0 });
    expect(texts('.aging-categories .count')).toEqual([
      '8',
      '1',
      '3',
      '1'
    ]);

    // A branch change while a category is selected fetches that branch's category counts once.
    getPortfolio.mockClear();
    component.filters.controls.officeId.setValue(1);
    render();
    expect(getPortfolio).toHaveBeenCalledTimes(2);
    expect(
      getPortfolio.mock.calls.map(([query]) => [
        query.aging,
        query.limit
      ])
    ).toEqual([
      [
        'ORANGE',
        10
      ],
      [
        null,
        1
      ]
    ]);
    expect(view.querySelectorAll('tbody tr')).toHaveLength(0);
    expect(text('.portfolio')).toContain('commercialPortfolio.noCategoryApplications');
    expect(text('.portfolio')).not.toContain('commercialPortfolio.error');
    expect(texts('.aging-categories .count')).toEqual([
      '3',
      '2',
      '0',
      '1'
    ]);
    fixture.destroy();
  }));

  it('filters by an authorized executive and clears the executive when the branch changes', fakeAsync(() => {
    render();
    expect(getStaff).toHaveBeenCalledWith('/staff', expect.objectContaining({ params: { status: 'all' } }));
    expect(component.executives()).toEqual([
      { id: 1, name: 'Executive A' },
      { id: 2, name: 'Executive B' }
    ]);
    component.filters.controls.executiveId.setValue(1);
    render();
    expect(lastQuery()).toMatchObject({ executiveId: 1, offset: 0 });
    expect(component.data().rows.map((row) => row.executive)).toEqual([
      'Executive A',
      'Executive A',
      'Executive A'
    ]);
    component.filters.controls.officeId.setValue(2);
    render();
    expect(lastQuery()).toMatchObject({ officeId: 2, executiveId: null });
    expect(getStaff).toHaveBeenLastCalledWith(
      '/staff',
      expect.objectContaining({ params: { officeId: 2, status: 'all' } })
    );
    fixture.destroy();
  }));

  it('retries a failed executive lookup on the next refresh and reuses a successful one', fakeAsync(() => {
    getStaff.mockReturnValueOnce(httpError(500));
    render();
    expect(getStaff).toHaveBeenCalledTimes(1);
    expect(component.executives()).toBeNull();
    // Another query for the same branch does not repeat the failed lookup.
    component.filters.controls.productId.setValue(11);
    render();
    expect(getStaff).toHaveBeenCalledTimes(1);
    component.refresh();
    render();
    expect(getStaff).toHaveBeenCalledTimes(2);
    expect(component.executives()).toEqual([
      { id: 1, name: 'Executive A' },
      { id: 2, name: 'Executive B' }
    ]);
    component.refresh();
    render();
    expect(getStaff).toHaveBeenCalledTimes(2);
    fixture.destroy();
  }));

  it('clears executive options when the branch changes and drops the previous branch lookup', fakeAsync(() => {
    render();
    const eastStaff = new Subject<unknown>();
    getStaff.mockReturnValueOnce(eastStaff);
    component.filters.controls.officeId.setValue(2);
    expect(component.executives()).toEqual([]);
    expect(eastStaff.observed).toBe(true);
    component.filters.controls.officeId.setValue(1);
    expect(eastStaff.observed).toBe(false);
    eastStaff.next([{ id: 9, displayName: 'Previous branch executive' }]);
    render();
    expect(getStaff).toHaveBeenLastCalledWith(
      '/staff',
      expect.objectContaining({ params: { officeId: 1, status: 'all' } })
    );
    expect(component.executives().map((option) => option.name)).not.toContain('Previous branch executive');
    fixture.destroy();
  }));

  it('reads the overdue scope again when the portfolio endpoint disappears after a rollback', fakeAsync(() => {
    render();
    expect(component.scope()).toBe('portfolio');
    getPortfolio.mockReturnValue(httpError(404));
    component.refresh();
    render();
    expect(getOverdue).toHaveBeenCalledTimes(1);
    expect(component.state()).toBe('ready');
    expect(component.scope()).toBe('overdue');
    expect(component.categoryCounts()).toBeNull();
    fixture.destroy();
  }));

  it('keeps a portfolio-only query unavailable instead of answering it with overdue rows', fakeAsync(() => {
    render();
    component.selectAging('RED');
    render();
    getPortfolio.mockReturnValue(httpError(404));
    component.refresh();
    render();
    expect(getOverdue).not.toHaveBeenCalled();
    expect(component.state()).toBe('unavailable');
    expect(component.scope()).toBe('portfolio');
    fixture.destroy();
  }));

  it('shows the executive filter as unavailable without staff read permission', fakeAsync(() => {
    permissions = [
      'READ_LOAN',
      'READ_CLIENT'
    ];
    render();
    expect(getStaff).not.toHaveBeenCalled();
    expect(component.executives()).toBeNull();
    expect(view.querySelector('[formcontrolname="executiveId"]')).toBeNull();
    fixture.destroy();
  }));

  it('debounces server search, cancels the stale request, and distinguishes no search results', fakeAsync(() => {
    render();
    const input = view.querySelector<HTMLInputElement>('.search-field input');
    input.value = 'SO';
    input.dispatchEvent(new Event('input'));
    tick(250);
    input.value = 'Bea';
    input.dispatchEvent(new Event('input'));
    tick(299);
    expect(getPortfolio).toHaveBeenCalledTimes(1);
    tick(1);
    render();
    expect(lastQuery().q).toBe('Bea');
    expect(texts(FOLIOS)).toEqual(['SOL-02']);
    input.value = 'nobody';
    input.dispatchEvent(new Event('input'));
    tick(300);
    render();
    expect(text('.portfolio')).toContain('commercialPortfolio.noSearchResults');
    // Population metrics are zero, not unavailable; undefined rates stay unavailable.
    expect(texts('.summary-grid.full strong').slice(0, 4)).toEqual([
      '0',
      '0',
      '0',
      '0'
    ]);
    expect(texts('.summary-grid.full strong')[5]).toBe('commercialPipeline.unavailable');
    fixture.destroy();
  }));

  it('sorts by inactivity on the server with unknown and completed applications last', fakeAsync(() => {
    render();
    view.querySelector<HTMLButtonElement>('th[aria-sort] button').click();
    render();
    expect(view.querySelector('th[aria-sort]').getAttribute('aria-sort')).toBe('ascending');
    expect(lastQuery()).toMatchObject({ sortOrder: 'ASC', offset: 0 });
    expect(texts(FOLIOS).slice(0, 2)).toEqual([
      'CRM-05',
      '000000006'
    ]);
    expect(texts(FOLIOS).slice(-2)).toEqual([
      'SOL-01',
      'CRM-04'
    ]);
    component.changePage({ pageIndex: 1, pageSize: 10, length: 11 });
    render();
    expect(texts(FOLIOS)).toEqual(['SOL-07']);
    fixture.destroy();
  }));

  it('loads only the selected history, routes a CRM-only application to its own board, and cancels stale detail', fakeAsync(() => {
    render();
    expect(getHistory).not.toHaveBeenCalled();
    expect(getProspectHistory).not.toHaveBeenCalled();
    select('SOL-01');
    expect(getHistory).toHaveBeenCalledTimes(1);
    expect(getHistory).toHaveBeenCalledWith(1, expect.anything());
    expect(text('.timeline')).toContain('commercialPortfolio.events.STAGE_EVENT');
    expect(text('.timeline')).toContain('Synthetic Reviewer');
    expect(text('.timeline')).toContain('Proof of address pending');
    const entries = Array.from(view.querySelectorAll('.timeline li')) as HTMLElement[];
    expect(entries.map((entry) => entry.querySelector('strong').textContent.trim())).toEqual([
      'commercialPortfolio.events.STAGE_EVENT',
      'creditOrigination.timeline.onboardingApproval',
      'commercialPortfolio.events.LOAN_SUBMITTED'
    ]);
    const parts = (entry: HTMLElement) =>
      Array.from(entry.querySelectorAll('.event-detail > span')).map((part) => part.textContent.trim());
    expect(parts(entries[0])).toEqual([
      'commercialPipeline.stages.COMPLIANCE',
      'creditOrigination.statuses.CURRENT'
    ]);
    // The same labels as the individual board, never the code of the decision or its status.
    expect(parts(entries[1])).toEqual([
      'commercialPipeline.stages.ONBOARDING',
      'labels.status.Approved'
    ]);
    // Fineract records this as a date. Midnight UTC is not shown as the previous evening in Mexico.
    expect(entries[2].textContent).toContain('20 November 2026');
    expect(view.querySelector('.detail-actions a').getAttribute('href')).toBe(
      '/clients/101/loans-accounts/1/origination-status'
    );

    const pending = new Subject<unknown>();
    getHistory.mockReturnValueOnce(pending);
    component.select(component.data().rows[1]);
    expect(pending.observed).toBe(true);
    const crmOnly = component.data().rows.find((row) => row.applicationId === 'CRM-04');
    component.select(crmOnly);
    render();
    expect(pending.observed).toBe(false);
    expect(getProspectHistory).toHaveBeenCalledWith('CRM-04', expect.anything());
    expect(view.querySelector('.detail-actions a').getAttribute('href')).toBe(
      '/dashboard/origination/prospects/CRM-04'
    );
    expect(text('.pending-items')).toContain('creditOrigination.scoring.components.SAT');
    expect(text('.detail-grid')).toContain('commercialPortfolio.crmRowStale');
    fixture.destroy();
  }));

  it('identifies unavailable CRM history for a CRM-only application', fakeAsync(() => {
    getProspectHistory.mockReturnValue(httpError(503));
    render();
    component.select(component.data().rows.find((row) => row.applicationId === 'CRM-05'));
    render();
    expect(component.detailState()).toBe('crmUnavailable');
    expect(text('.detail-grid')).toContain('commercialPortfolio.historyCrmUnavailable');
    fixture.destroy();
  }));

  it('lists page applications needing attention apart from portfolio-wide counts', fakeAsync(() => {
    render();
    expect(
      component.attention().map(({ row, reasons }) => [
        row.applicationId ?? row.loanAccountNo,
        reasons
      ])
    ).toEqual([
      [
        'SOL-01',
        [
          'overdue',
          'pending'
        ]
      ],
      [
        'SOL-11',
        ['overdue']
      ],
      [
        'SOL-10',
        ['atRisk']
      ],
      [
        'SOL-02',
        [
          'atRisk',
          'blocked'
        ]
      ],
      [
        'SOL-09',
        ['atRisk']
      ],
      [
        'SOL-03',
        ['pending']
      ],
      [
        '000000006',
        [
          'paused',
          'actionRequired'
        ]
      ],
      [
        'CRM-04',
        ['pending']
      ]
    ]);
    expect(view.querySelectorAll('.attention-item')).toHaveLength(8);
    expect(text('.attention-card')).toContain('commercialPortfolio.attentionScope');
    expect(text('.attention-card')).toContain('commercialPortfolio.attentionTotals');
    view.querySelectorAll<HTMLButtonElement>('.attention-item button')[2].click();
    render();
    expect(component.selected().applicationId).toBe('SOL-10');
    fixture.destroy();
  }));

  it('never shows rows of a superseded category request', fakeAsync(() => {
    render();
    const slow = new Subject<unknown>();
    getPortfolio.mockReturnValueOnce(slow);
    component.selectAging('RED');
    expect(slow.observed).toBe(true);
    expect(component.data()).toBeNull();
    component.selectAging('YELLOW');
    expect(slow.observed).toBe(false);
    render();
    expect(component.data().rows.every((row) => row.aging === 'YELLOW')).toBe(true);
    fixture.destroy();
  }));

  it('refreshes twice a visible minute, skips overlapping refreshes, and keeps filters and selection', fakeAsync(() => {
    render();
    component.selectAging('ORANGE');
    render();
    component.select(component.data().rows[1]);
    const calls = getPortfolio.mock.calls.length;
    const pending = new Subject<unknown>();
    getPortfolio.mockReturnValueOnce(pending);
    tick(30000);
    // A refresh with a category re-reads the category counts too.
    expect(getPortfolio.mock.calls.length).toBe(calls + 2);
    component.refresh();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(getPortfolio.mock.calls.length).toBe(calls + 2);
    pending.next(backendPortfolio(rows, getPortfolio.mock.calls[calls][0]));
    pending.complete();
    expect(component.state()).toBe('ready');
    expect(lastQuery().aging).toBeNull();
    expect(getPortfolio.mock.calls[calls][0].aging).toBe('ORANGE');
    expect(component.selected().applicationId).toBe('SOL-02');

    isHidden.mockReturnValue(true);
    tick(60000);
    expect(getPortfolio.mock.calls.length).toBe(calls + 2);
    fixture.destroy();
    tick(60000);
    expect(getPortfolio.mock.calls.length).toBe(calls + 2);
  }));

  it('labels CRM incompleteness and keeps the last successful data visibly stale', fakeAsync(() => {
    getPortfolio.mockImplementation((query: CreditCommercialPortfolioQuery) =>
      of(backendPortfolio(rows, query, 'STALE'))
    );
    render();
    expect(text('.portfolio')).toContain('commercialPortfolio.crmStale');
    getPortfolio.mockReturnValueOnce(httpError(503));
    component.refresh();
    render();
    expect(component.state()).toBe('busy');
    expect(text('[role="alert"]')).toContain('commercialPortfolio.stale');
    expect(view.querySelectorAll('tbody tr')).toHaveLength(10);
    fixture.destroy();
  }));

  it.each([
    [
      503,
      ['commercialPortfolio.serviceUnavailable']
    ],
    [
      0,
      ['creditOrigination.dashboard.errors.network']
    ],
    [
      400,
      ['creditOrigination.dashboard.errors.validation']
    ],
    [
      500,
      []
    ]
  ])(
    'says why a refresh failed next to the kept results, HTTP %i',
    fakeAsync((status: number, cause: string[]) => {
      render();
      getPortfolio.mockReturnValueOnce(httpError(status));
      component.refresh();
      render();
      expect(text('[role="alert"]').trim().split(/\s+/)).toEqual([
        'commercialPortfolio.stale',
        ...cause
      ]);
      expect(view.querySelectorAll('tbody tr')).toHaveLength(10);
      component.refresh();
      render();
      expect(view.querySelector('[role="alert"]')).toBeNull();
      fixture.destroy();
    })
  );

  it.each([
    [
      503,
      'commercialPortfolio.serviceUnavailable'
    ],
    [
      0,
      'creditOrigination.dashboard.errors.network'
    ],
    [
      500,
      null
    ]
  ])(
    'says why the history of an application could not be read, HTTP %i',
    fakeAsync((status: number, cause: string | null) => {
      const message = () => text('.detail-grid h4 + p[role="status"]').trim().split(/\s+/);
      render();
      getHistory.mockReturnValueOnce(httpError(status));
      select('SOL-01');
      expect(message()).toEqual([cause ?? 'commercialPipeline.unavailable']);
      component.refresh();
      render();
      expect(view.querySelectorAll('.timeline li')).toHaveLength(3);

      getHistory.mockReturnValueOnce(httpError(status));
      component.refresh();
      render();
      expect(message()).toEqual(
        cause ? [
              'commercialPortfolio.stale',
              cause
            ] : ['commercialPortfolio.stale']
      );
      expect(view.querySelectorAll('.timeline li')).toHaveLength(3);
      fixture.destroy();
    })
  );

  it('clears authorized data and never falls back when access is denied', fakeAsync(() => {
    render();
    getPortfolio.mockReturnValueOnce(httpError(403));
    component.refresh();
    render();
    expect(component.state()).toBe('forbidden');
    expect(component.data()).toBeNull();
    expect(component.selected()).toBeNull();
    expect(view.querySelector('table')).toBeNull();
    expect(text('[role="alert"]')).toContain('creditOrigination.dashboard.errors.forbidden');
    expect(getOverdue).not.toHaveBeenCalled();
    fixture.destroy();
  }));

  it('shows a genuine empty portfolio with measured zero counts', fakeAsync(() => {
    rows = [];
    render();
    expect(text('.portfolio')).toContain('commercialPortfolio.emptyPortfolio');
    expect(texts('.summary-grid.full strong').slice(0, 4)).toEqual([
      '0',
      '0',
      '0',
      '0'
    ]);
    expect(view.querySelector('mat-paginator')).toBeNull();
    fixture.destroy();
  }));

  it('identifies an empty partial result when CRM is unavailable', fakeAsync(() => {
    rows = [];
    getPortfolio.mockImplementation((query: CreditCommercialPortfolioQuery) =>
      of(backendPortfolio(rows, query, 'UNAVAILABLE'))
    );
    render();
    expect(text('.portfolio')).toContain('commercialPortfolio.crmUnavailable');
    expect(text('.portfolio')).toContain('commercialPortfolio.noVisibleApplications');
    expect(text('.portfolio')).not.toContain('commercialPortfolio.emptyPortfolio');
    fixture.destroy();
  }));

  it('hides the individual board link from a user without client read access', fakeAsync(() => {
    permissions = ['READ_LOAN'];
    render();
    component.select(component.data().rows[0]);
    render();
    expect(view.querySelector('.detail-actions a')).toBeNull();
    fixture.destroy();
  }));

  it('links the Application ID to the individual board of the loan, or of the CRM application without one', fakeAsync(() => {
    render();
    const link = (folio: string) => rowOf(folio).querySelector('td:first-child a');
    expect(link('SOL-02').getAttribute('href')).toBe('/clients/102/loans-accounts/2/origination-status');
    expect(link('SOL-02').getAttribute('aria-label')).toBe('commercialPortfolio.openBoardOf');
    expect(link('CRM-05').getAttribute('href')).toBe('/dashboard/origination/prospects/CRM-05');
    expect(rowOf('SOL-02').querySelector('td:last-child button').getAttribute('aria-pressed')).toBe('false');
    select('SOL-02');
    expect(rowOf('SOL-02').querySelector('td:last-child button').getAttribute('aria-pressed')).toBe('true');
    fixture.destroy();
  }));

  it('shows the type, the previous loan, the blocks and the file of each application as the backend reports them', fakeAsync(() => {
    render();
    const renewal = rowOf('SOL-02');
    expect(renewal.querySelector('[data-type]').textContent).toContain('creditOrigination.application.types.RENEWAL');
    expect(renewal.textContent).toContain('000000090');
    expect(renewal.querySelector('[data-blocked]').textContent).toContain(
      'creditOrigination.regulatory.blocksProposal'
    );
    expect(renewal.textContent).toContain('creditOrigination.fileIndex.missing');
    expect(rowOf('SOL-03').querySelector('[data-type]').textContent).toContain(
      'creditOrigination.application.types.NEW'
    );
    expect(rowOf('SOL-03').querySelector('[data-blocked]')).toBeNull();
    expect(rowOf('SOL-03').textContent).toContain('creditOrigination.fileIndex.complete');
    // An unreported type is not shown as new, and an unreported file is neither complete nor missing.
    expect(rowOf('SOL-01').querySelector('[data-type]')).toBeNull();
    expect(rowOf('SOL-01').textContent).toContain('creditOrigination.guidance.notVerified');
    expect(rowOf('000000006').querySelector('[data-paused]')).toBeTruthy();
    expect(texts('.funnel > li')[4]).toContain('commercialPortfolio.blockedCount');
    expect(text('.side-column')).toContain('commercialPortfolio.pausedCount');
    fixture.destroy();
  }));

  it('keeps the regulatory cards on the whole filtered population, not on the page', fakeAsync(() => {
    render();
    const figures = (card: string) => texts(`[data-card="${card}"] dd, [data-card="${card}"] .figure strong`);
    const all = [
      '1',
      '1',
      '2',
      '9'
    ];
    expect(figures('file-index')).toEqual(all);
    expect(figures('updated-bureau')).toEqual([
      '1',
      '0',
      '1',
      '1',
      '0',
      '0'
    ]);
    expect(figures('c0441')).toEqual([
      '2',
      '0',
      '0',
      '0',
      '2',
      '0'
    ]);
    component.changePage({ pageIndex: 1, pageSize: 10, length: 11 });
    render();
    expect(figures('file-index')).toEqual(all);
    component.filters.controls.stage.setValue('CREDIT_ANALYSIS');
    render();
    expect(figures('file-index')).toEqual([
      '0',
      '1',
      '2',
      '0'
    ]);
    fixture.destroy();
  }));

  it('explains the block and the pause of the selected application without its raw identity', fakeAsync(() => {
    render();
    select('SOL-02');
    const alert = view.querySelector('.block-alert').textContent;
    expect(alert).toContain('creditOrigination.regulatory.blocksProposal');
    expect(alert).toContain('creditOrigination.bureau.reasons.NO_CONSULTATION');
    expect(alert).toContain('creditOrigination.bureau.departmentAction');
    expect(text('.detail-fields')).toContain('••••••••••9f3a');
    expect(texts('[data-missing-documents] li')).toEqual([
      'creditOrigination.fileIndex.documents.PROOF_OF_ADDRESS',
      'creditOrigination.fileIndex.documents.SIGNED_CONTRACT'
    ]);
    expect(view.querySelectorAll('[data-rule]')).toHaveLength(3);
    select('000000006');
    expect(view.querySelector('.block-alert').textContent).toContain('creditOrigination.scoring.capacityPause');
    // Points before the final score are named as such.
    expect(text('.detail-fields')).toContain('creditOrigination.scoring.accumulatedPoints');
    expect(text('.detail-fields')).toContain('creditOrigination.scoring.projectedOutcome');
    fixture.destroy();
  }));

  it.each([
    [
      'with regulatory values that block nothing',
      false
    ],
    [
      'from an older plugin without regulatory values',
      true
    ]
  ])(
    'marks a stage recorded as blocked in the table and the summary, %s',
    fakeAsync((_case: string, older: boolean) => {
      rows = rows.map((row) => (row.applicationId === 'SOL-03' ? { ...row, status: 'BLOCKED' } : row));
      getPortfolio.mockImplementation((query: CreditCommercialPortfolioQuery) => {
        const response = backendPortfolio(rows, query);
        const items = (response.applications as { pageItems: Record<string, unknown>[] }).pageItems;
        if (older) items.forEach((item) => delete item.regulatory);
        return of(response);
      });
      render();
      expect(rowOf('SOL-03').querySelector('[data-blocked]').textContent.trim()).toBe(
        'creditOrigination.statuses.BLOCKED'
      );
      select('SOL-03');
      // C-0441 does not apply here, so its reason explains no block.
      expect(texts('.block-alert div > *')).toEqual(['creditOrigination.statuses.BLOCKED']);
      fixture.destroy();
    })
  );

  it('shows recorded text in capitals and leaves out only codes without a label', fakeAsync(() => {
    const reasons = [
      'RFC',
      'INE 2',
      'SOME_UNMAPPED_CODE',
      'COMMITMENTS_AT_OR_ABOVE_30_PERCENT_OF_INCOME'
    ];
    rows = rows.map((row) =>
      row.applicationId === 'SOL-01'
        ? { ...row, pending: reasons.map((reason) => ({ code: 'SAT', status: 'IN_PROGRESS', reason })) }
        : row
    );
    getHistory.mockReturnValue(
      of({
        ...history({ creditApplicationId: 1, applicationId: 'SOL-01' }),
        events: reasons.map((reason) => ({
          occurredOn: '2026-12-01T10:00:00Z',
          type: 'STAGE_EVENT',
          stage: 'COMPLIANCE',
          reason
        })),
        humanDecisions: []
      })
    );
    render();
    select('SOL-01');
    expect(texts('.pending-items small')).toEqual([
      'RFC',
      'INE 2',
      'creditOrigination.scoring.capacityPause'
    ]);
    expect(rowOf('SOL-01').textContent).toContain('RFC');
    expect(text('.timeline')).toContain('RFC');
    expect(text('.timeline')).toContain('INE 2');
    expect(text('.portfolio')).not.toContain('SOME_UNMAPPED_CODE');
    fixture.destroy();
  }));

  it('opens the audited file index only on request and never from a refresh or another selection', fakeAsync(() => {
    render();
    select('SOL-02');
    tick(30000);
    render();
    expect(getFileIndex).not.toHaveBeenCalled();
    view.querySelector<HTMLButtonElement>('mifosx-credit-origination-file-index button').click();
    render();
    expect(getFileIndex).toHaveBeenCalledTimes(1);
    expect(getFileIndex).toHaveBeenCalledWith(2);
    tick(60000);
    render();
    expect(view.querySelector('mifosx-credit-origination-file-index table')).toBeTruthy();
    expect(getFileIndex).toHaveBeenCalledTimes(1);
    select('SOL-03');
    expect(view.querySelector('mifosx-credit-origination-file-index table')).toBeNull();
    expect(getFileIndex).toHaveBeenCalledTimes(1);
    fixture.destroy();
  }));

  it('shows the v1.3 information as unavailable for a plugin that does not report it', fakeAsync(() => {
    getPortfolio.mockImplementation((query: CreditCommercialPortfolioQuery) => {
      const response = backendPortfolio(rows, query);
      delete response.regulatory;
      const page = (response.applications as { pageItems: Record<string, unknown>[] }).pageItems;
      page.forEach((row) => {
        delete row.application;
        delete row.regulatory;
        delete row.fileIndexSummary;
      });
      return of(response);
    });
    render();
    expect(component.data().total).toBe(11);
    expect(view.querySelectorAll('mifosx-commercial-portfolio-regulatory .unavailable')).toHaveLength(3);
    expect(rowOf('SOL-02').querySelector('[data-type]')).toBeNull();
    expect(rowOf('SOL-02').querySelector('td:nth-child(6)').textContent).toContain('commercialPipeline.unavailable');
    select('SOL-02');
    expect(text('.detail-grid')).toContain('creditOrigination.fileIndex.unavailable');
    expect(text('.detail-grid')).toContain('commercialPortfolio.regulatory.unavailable');
    fixture.destroy();
  }));

  it('keeps the funnel, metrics and table in one server scope for stage filters', fakeAsync(() => {
    render();
    const stageButton = view.querySelectorAll<HTMLButtonElement>('.funnel .stage-filter')[5];
    stageButton.click();
    render();
    expect(stageButton.getAttribute('aria-pressed')).toBe('true');
    expect(lastQuery()).toMatchObject({ stage: 'APPROVAL', offset: 0 });
    expect(component.data().rows.every((row) => row.currentStage === 'APPROVAL')).toBe(true);
    expect(component.data().stages.reduce((sum, stage) => sum + stage.count, 0)).toBe(component.data().total);
    component.clearFilters();
    render();
    expect(lastQuery().stage).toBeNull();
    expect(component.data().total).toBe(11);
    fixture.destroy();
  }));
});

describe('CommercialPortfolioComponent compatibility with older backends', () => {
  let fixture: ComponentFixture<CommercialPortfolioComponent>;
  let getPortfolio: jest.Mock;
  let getOverdue: jest.Mock;

  beforeEach(() => {
    getPortfolio = jest.fn(() => httpError(404));
    getOverdue = jest.fn(() => of(overdueResponse));
    TestBed.configureTestingModule({
      imports: [
        CommercialPortfolioComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ...dateProviders,
        {
          provide: LoansService,
          useValue: { getCreditCommercialPortfolio: getPortfolio, getCreditOriginationDashboard: getOverdue }
        },
        { provide: HttpClient, useValue: { get: jest.fn(() => of([])) } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['READ_LOAN'] }) } }
      ]
    });
    fixture = TestBed.createComponent(CommercialPortfolioComponent);
  });

  it('uses the explicitly limited WEB-1669 overdue scope only when the portfolio endpoint is absent', fakeAsync(() => {
    fixture.detectChanges();
    const component = fixture.componentInstance;
    expect(getPortfolio).toHaveBeenCalledTimes(1);
    expect(getOverdue).toHaveBeenCalledTimes(1);
    expect(component.scope()).toBe('overdue');
    expect(component.listLabel()).toBe('commercialPortfolio.overdueList');
    expect(fixture.nativeElement.querySelector('.search-field')).toBeNull();
    expect(fixture.nativeElement.querySelector('.aging-categories')).toBeNull();
    // The scope is confirmed: later reads use the overdue endpoint without probing again.
    component.refresh();
    expect(getPortfolio).toHaveBeenCalledTimes(1);
    expect(getOverdue).toHaveBeenCalledTimes(2);
    fixture.destroy();
  }));

  it('opens the WEB-1479 view only when both dashboard endpoints are absent', fakeAsync(() => {
    getOverdue.mockReturnValue(httpError(404));
    const legacy = jest.fn();
    fixture.componentRef.setInput('allowLegacy', true);
    fixture.componentInstance.legacy.subscribe(legacy);
    fixture.detectChanges();
    expect(legacy).toHaveBeenCalledTimes(1);
    fixture.destroy();
  }));

  it.each([
    [
      500,
      'error'
    ],
    [
      400,
      'validation'
    ],
    [
      0,
      'offline'
    ],
    [
      503,
      'busy'
    ]
  ])(
    'does not fall back after HTTP %i',
    fakeAsync((status: number, state: string) => {
      getPortfolio.mockReturnValue(httpError(status));
      fixture.componentRef.setInput('allowLegacy', true);
      const legacy = jest.fn();
      fixture.componentInstance.legacy.subscribe(legacy);
      fixture.detectChanges();
      expect(fixture.componentInstance.state()).toBe(state);
      expect(getOverdue).not.toHaveBeenCalled();
      expect(legacy).not.toHaveBeenCalled();
      expect(fixture.nativeElement.textContent).not.toContain('commercialPortfolio.noApplications');
      fixture.destroy();
    })
  );

  it('reports a malformed portfolio success as invalid without falling back', fakeAsync(() => {
    getPortfolio.mockReturnValue(of({ applications: { pageItems: [] } }));
    fixture.detectChanges();
    expect(fixture.componentInstance.state()).toBe('invalid');
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'creditOrigination.dashboard.errors.invalid'
    );
    expect(getOverdue).not.toHaveBeenCalled();
    fixture.destroy();
  }));
});

describe('CommercialPortfolioComponent overdue-scope refresh', () => {
  it('cancels a stale overdue request when a filter changes', fakeAsync(() => {
    const getOverdue = jest.fn<Observable<unknown>, [unknown]>(() => of({ ...overdueResponse, officeId: 2 }));
    TestBed.configureTestingModule({
      imports: [
        CommercialPortfolioComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        ...dateProviders,
        {
          provide: LoansService,
          useValue: { getCreditCommercialPortfolio: () => httpError(404), getCreditOriginationDashboard: getOverdue }
        },
        { provide: HttpClient, useValue: { get: jest.fn(() => of([])) } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['READ_LOAN'] }) } }
      ]
    });
    const pending = new Subject<unknown>();
    getOverdue.mockReturnValueOnce(of(overdueResponse)).mockReturnValueOnce(pending);
    const fixture = TestBed.createComponent(CommercialPortfolioComponent);
    fixture.detectChanges();
    fixture.componentInstance.filters.controls.productId.setValue(5);
    expect(pending.observed).toBe(true);
    fixture.componentInstance.filters.controls.officeId.setValue(2);
    expect(pending.observed).toBe(false);
    expect(getOverdue.mock.lastCall[0]).toMatchObject({ officeId: 2, offset: 0 });
    fixture.destroy();
  }));
});
