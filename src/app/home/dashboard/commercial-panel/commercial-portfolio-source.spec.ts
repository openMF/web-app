/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';
import { Dates } from 'app/core/utils/dates';
import { CREDIT_ORIGINATION_STAGE_CODES } from 'app/loans/models/credit-origination-board.model';
import { SettingsService } from 'app/settings/settings.service';
import { COMMERCIAL_PORTFOLIO_SOURCE, CommercialPortfolioSource } from './commercial-portfolio-source';
import { PortfolioApplication, PortfolioQuery } from './commercial-portfolio.model';

const STAGES = [
  'ONBOARDING',
  'COMPLIANCE',
  'PARAMETRIC_SCORE',
  'FILE_INTEGRATION',
  'CREDIT_ANALYSIS',
  'APPROVAL',
  'LEGAL_INSTRUMENTATION',
  'DISBURSEMENT'
];

const query: PortfolioQuery = {
  search: '',
  officeId: null,
  productId: null,
  customerProfile: null,
  executiveId: null,
  stage: null,
  aging: null,
  agingOrder: 'DESC',
  offset: 0,
  limit: 10
};

/** Minimal valid WEB-1670 response for the given query, with one CRM-only application. */
function portfolio(request: PortfolioQuery, total = 1): Record<string, unknown> {
  return {
    businessDate: [
      2026,
      12,
      20
    ],
    period: { from: '2026-12-01', to: '2026-12-20' },
    filters: {
      q: request.search || null,
      officeId: request.officeId,
      executiveId: request.executiveId,
      productId: request.productId,
      customerProfile: request.customerProfile,
      stage: request.stage,
      aging: request.aging,
      orderBy: 'daysSinceLastAction',
      sortOrder: request.agingOrder
    },
    agingUnit: 'CALENDAR_DAYS',
    inactiveThresholdDays: 10,
    metrics: {
      totalApplications: total,
      inOrigination: total,
      disbursedInPeriod: 0,
      inactiveOverThreshold: 0,
      aging: { none: 0, yellow: total, orange: 0, red: 0, unknown: 0 },
      tenDayRule: { thresholdDays: 10, withinThreshold: total, measured: total, compliancePercent: 100 },
      cycleTime: { medianDays: null, averageDays: null, measured: 0, unmeasured: 0 },
      actionRequired: { numerator: 0, denominator: total, percent: 0 },
      scoreDistribution: { preApproved: 0, humanReview: 0, rejected: 0, notScored: total },
      businessHourSlaCompliance: null,
      businessHourSlaAvailability: 'UNDEFINED'
    },
    stages: STAGES.map((code, index) => ({
      code,
      order: index + 1,
      applications: index === 0 ? total : 0,
      completed: 0,
      yellow: index === 0 ? total : 0,
      orange: 0,
      red: 0,
      unknownAging: 0,
      reached: total,
      conversion: { percent: total ? 100 : null }
    })),
    applications: {
      totalFilteredRecords: total,
      pageItems: total
        ? [
            {
              applicationId: 'SOL/26 01',
              references: { prospectId: null, clientId: null, loanId: null, loanAccountNo: null },
              customerName: 'CRM only',
              currentStage: 'ONBOARDING',
              stageStatus: 'CURRENT',
              progress: {
                stages: STAGES.map((code) => ({ code, status: code === 'ONBOARDING' ? 'CURRENT' : 'PENDING' }))
              },
              aging: { lastActionOn: '2026-12-18T10:00:00Z', daysSinceLastAction: 2, trafficLight: 'YELLOW' },
              pendingItems: [],
              crmSync: { status: 'AVAILABLE' }
            }
          ]
        : []
    },
    crmSync: { source: 'TWENTY_CRM', status: 'AVAILABLE', staleCount: 0 }
  };
}

describe('production commercial portfolio source', () => {
  let source: CommercialPortfolioSource;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SettingsService, useValue: { businessDate: new Date(2026, 11, 20) } },
        { provide: Dates, useValue: {} }
      ]
    });
    source = TestBed.inject(COMMERCIAL_PORTFOLIO_SOURCE);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the full WEB-1670 portfolio with every verified parameter and no unselected filter', async () => {
    const request: PortfolioQuery = {
      ...query,
      search: '  Ada  ',
      officeId: 2,
      executiveId: 7,
      productId: 3,
      customerProfile: 'LEGAL_ENTITY',
      stage: 'COMPLIANCE',
      aging: 'ORANGE',
      agingOrder: 'ASC',
      offset: 20,
      limit: 10
    };
    const result = firstValueFrom(source.list(request, 'portfolio'));
    const call = http.expectOne((req) => req.url === '/v2/credit-applications/commercial-portfolio');
    expect(call.request.method).toBe('GET');
    expect(
      Object.fromEntries(
        call.request.params.keys().map((key) => [
          key,
          call.request.params.get(key)
        ])
      )
    ).toEqual({
      orderBy: 'daysSinceLastAction',
      sortOrder: 'ASC',
      offset: '20',
      limit: '10',
      q: 'Ada',
      officeId: '2',
      executiveId: '7',
      productId: '3',
      customerProfile: 'LEGAL_ENTITY',
      stage: 'COMPLIANCE',
      aging: 'ORANGE'
    });
    expect(call.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    expect(call.request.context.get(HANDLE_SESSION_EXPIRY)).toBe(true);
    call.flush(portfolio({ ...request, search: 'Ada' }, 21));
    // Offset 20 of 21 holds one application.
    await expect(result).resolves.toMatchObject({ scope: 'portfolio', total: 21 });
  });

  it('omits the aging parameter for All and keeps a CRM-only application without loan identifiers', async () => {
    const result = firstValueFrom(source.list(query, 'portfolio'));
    const call = http.expectOne((req) => req.url === '/v2/credit-applications/commercial-portfolio');
    expect(call.request.params.has('aging')).toBe(false);
    expect(call.request.params.has('q')).toBe(false);
    expect(call.request.params.has('executiveId')).toBe(false);
    call.flush(portfolio(query));
    const data = await result;
    expect(data).toMatchObject({ scope: 'portfolio', activeApplications: 1, agingCounts: { YELLOW: 1 } });
    expect(typeof data === 'object' && data.rows[0]).toMatchObject({
      key: 'crm:SOL/26 01',
      applicationId: 'SOL/26 01',
      creditApplicationId: null,
      clientId: null,
      aging: 'YELLOW',
      daysInactive: 2
    });
  });

  it.each([
    404,
    501
  ])('reports an absent endpoint (%i) as unsupported instead of an empty portfolio', async (status) => {
    const result = firstValueFrom(source.list(query, 'portfolio'));
    http
      .expectOne((req) => req.url === '/v2/credit-applications/commercial-portfolio')
      .flush({ errors: [] }, { status, statusText: 'Absent' });
    await expect(result).resolves.toBe('unsupported');
  });

  it.each([
    400,
    401,
    403,
    500,
    503,
    0
  ])('propagates HTTP %i instead of treating it as an absent endpoint', async (status) => {
    const result = firstValueFrom(source.list(query, 'portfolio'));
    const call = http.expectOne((req) => req.url === '/v2/credit-applications/commercial-portfolio');
    if (status === 0) call.error(new ProgressEvent('error'));
    else call.flush({ errors: [] }, { status, statusText: 'Failure' });
    await expect(result).rejects.toBeInstanceOf(HttpErrorResponse);
  });

  it('rejects a malformed success and a response computed for other filters', async () => {
    const malformed = firstValueFrom(source.list(query, 'portfolio'));
    http.expectOne((req) => req.url === '/v2/credit-applications/commercial-portfolio').flush({ unexpected: [] });
    await expect(malformed).resolves.toBeNull();

    const mismatched = firstValueFrom(source.list({ ...query, aging: 'RED' }, 'portfolio'));
    http.expectOne((req) => req.url === '/v2/credit-applications/commercial-portfolio').flush(portfolio(query));
    await expect(mismatched).resolves.toBeNull();
  });

  it("recognizes the pre-v1.3 dashboard contract and sends only that endpoint's filters", async () => {
    const result = firstValueFrom(source.list({ ...query, search: 'ignored', aging: 'RED' }, 'overdue'));
    const call = http.expectOne((req) => req.url === '/v2/credit-applications/origination-dashboard');
    expect(call.request.params.keys().sort()).toEqual([
      'limit',
      'offset'
    ]);
    call.flush({
      stalledThresholdDays: 7,
      summary: {
        activeProspects: 0,
        activeApplications: 0,
        stalledProspects: 0,
        stalledApplications: 0,
        unknownAgingApplications: 0,
        parametricScoreProspects: 0,
        parametricScoreApplications: 0,
        progressRateAvailability: 'UNDEFINED'
      },
      stages: CREDIT_ORIGINATION_STAGE_CODES.map((code, index) => ({
        code,
        order: index + 1,
        prospectCount: 0,
        applicationCount: 0,
        stalledProspectCount: 0,
        stalledApplicationCount: 0,
        unknownAgingApplicationCount: 0,
        statusAvailability: 'DERIVED'
      })),
      stalledApplications: { totalFilteredRecords: 0, pageItems: [] }
    });
    await expect(result).resolves.toBe('legacy');
  });

  it('rejects a malformed overdue success without treating it as a legacy contract', async () => {
    const result = firstValueFrom(source.list(query, 'overdue'));
    http
      .expectOne((req) => req.url === '/v2/credit-applications/origination-dashboard')
      .flush({ summary: { activeApplications: 1 }, stages: [], stalledApplications: {} });
    await expect(result).resolves.toBeNull();
  });

  it('reads the history of a linked application and an encoded CRM application', async () => {
    const row = { key: 'loan:7', creditApplicationId: 7, applicationId: 'SOL-7' } as PortfolioApplication;
    const linked = firstValueFrom(source.detail(row, 'portfolio'));
    http.expectOne('/v2/credit-applications/commercial-portfolio/applications/7/history').flush({
      creditApplicationId: 7,
      applicationId: 'SOL-7',
      events: [{ type: 'LOAN_SUBMITTED', occurredOn: '2026-12-01T00:00:00Z', actorName: 'Teller' }],
      truncated: true,
      humanDecisions: [],
      crmSync: { status: 'STALE' }
    });
    await expect(linked).resolves.toMatchObject({
      truncated: true,
      crmSync: 'STALE',
      timeline: [{ type: 'LOAN_SUBMITTED', actor: 'Teller' }]
    });

    const crm = { key: 'crm:SOL/26 01', creditApplicationId: null, applicationId: 'SOL/26 01' } as PortfolioApplication;
    const prospect = firstValueFrom(source.detail(crm, 'portfolio'));
    http
      .expectOne('/v2/credit-applications/commercial-portfolio/prospects/SOL%2F26%2001/history')
      .flush({ errors: [] }, { status: 503, statusText: 'CRM unavailable' });
    await expect(prospect).rejects.toMatchObject({ status: 503 });
  });

  it('keeps the individual origination board for the overdue scope', async () => {
    const row = { key: 'crm:SOL 9', creditApplicationId: null, applicationId: 'SOL 9' } as PortfolioApplication;
    const result = firstValueFrom(source.detail(row, 'overdue'));
    http
      .expectOne('/v2/credit-applications/prospects/SOL%209/origination-board')
      .flush({ applicationId: 'SOL 9', stages: [] });
    await expect(result).resolves.toMatchObject({ stages: [], timeline: [] });
  });

  it('reads authorized staff of the whole hierarchy or of one branch, and reports failures as unavailable', async () => {
    const all = firstValueFrom(source.executives(null));
    const everyone = http.expectOne((req) => req.url === '/staff');
    expect(everyone.request.params.get('status')).toBe('all');
    expect(everyone.request.params.has('officeId')).toBe(false);
    everyone.flush([
      { id: 2, displayName: 'Zoe Officer' },
      { id: 1, displayName: ' Ana Officer ' },
      { id: 0, displayName: 'Invalid' },
      { id: 3, displayName: ' ' }
    ]);
    await expect(all).resolves.toEqual([
      { id: 1, name: 'Ana Officer' },
      { id: 2, name: 'Zoe Officer' }
    ]);

    const branch = firstValueFrom(source.executives(4));
    const scoped = http.expectOne((req) => req.url === '/staff');
    expect(scoped.request.params.get('officeId')).toBe('4');
    scoped.flush({ errors: [] }, { status: 403, statusText: 'Forbidden' });
    await expect(branch).resolves.toBeNull();
  });
});
