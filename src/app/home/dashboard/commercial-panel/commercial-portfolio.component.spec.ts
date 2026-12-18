/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DOCUMENT } from '@angular/common';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, Subject, of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { LoansService } from 'app/loans/loans.service';
import { CREDIT_ORIGINATION_STAGE_CODES } from 'app/loans/models/credit-origination-board.model';
import { environment } from 'environments/environment';
import { COMMERCIAL_PORTFOLIO_SOURCE, CommercialPortfolioSource } from './commercial-portfolio-source';
import {
  CommercialPortfolio,
  PortfolioApplication,
  PortfolioDetail,
  PortfolioQuery,
  portfolioAging
} from './commercial-portfolio.model';
import { CommercialPortfolioComponent } from './commercial-portfolio.component';

const response = {
  inactiveThresholdDays: 10,
  summary: {
    activeApplications: 0,
    stalledRedApplications: 0
  },
  stages: CREDIT_ORIGINATION_STAGE_CODES.map((code) => ({ code, applicationCount: 0 })),
  stalledApplications: { totalFilteredRecords: 0, pageItems: [] as unknown[] }
};

describe('commercial portfolio refresh', () => {
  let fixture: ComponentFixture<CommercialPortfolioComponent>;
  let getDashboard: jest.Mock;
  let document: Document;
  let isHidden: jest.SpyInstance;

  beforeEach(() => {
    getDashboard = jest.fn(() => of(response));
    TestBed.configureTestingModule({
      imports: [
        CommercialPortfolioComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: LoansService, useValue: { getCreditOriginationDashboard: getDashboard } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['READ_LOAN'] }) } }
      ]
    });
    document = TestBed.inject(DOCUMENT);
    isHidden = jest.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    fixture = TestBed.createComponent(CommercialPortfolioComponent);
  });

  afterEach(() => {
    isHidden.mockRestore();
  });

  it('refreshes after one visible minute, skips concurrent refreshes, and stops on destruction', fakeAsync(() => {
    fixture.detectChanges();
    tick(59999);
    expect(getDashboard).toHaveBeenCalledTimes(1);
    const pending = new Subject<unknown>();
    getDashboard.mockReturnValueOnce(pending);
    tick(1);
    expect(getDashboard).toHaveBeenCalledTimes(2);
    fixture.componentInstance.refresh();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(getDashboard).toHaveBeenCalledTimes(2);
    pending.next(response);
    pending.complete();

    isHidden.mockReturnValue(true);
    tick(60000);
    expect(getDashboard).toHaveBeenCalledTimes(2);
    isHidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(getDashboard).toHaveBeenCalledTimes(3);
    fixture.destroy();
    tick(60000);
    expect(getDashboard).toHaveBeenCalledTimes(3);
  }));

  it('cancels a stale request and issues a single new request when a filter changes', fakeAsync(() => {
    const pending = new Subject<unknown>();
    getDashboard.mockReturnValueOnce(pending).mockReturnValueOnce(of({ ...response, officeId: 2 }));
    fixture.detectChanges();
    expect(pending.observed).toBe(true);
    fixture.componentInstance.filters.controls.officeId.setValue(2);
    expect(pending.observed).toBe(false);
    expect(getDashboard).toHaveBeenCalledTimes(2);
    expect(getDashboard.mock.lastCall[0]).toMatchObject({ officeId: 2, offset: 0 });
    expect(fixture.componentInstance.state()).toBe('ready');
    fixture.destroy();
  }));
});

const executiveOptions = [
  { id: 1, name: 'Executive A' },
  { id: 2, name: 'Executive B' }
];

function application(overrides: Partial<PortfolioApplication>): PortfolioApplication {
  return {
    key: 'loan:1',
    applicationId: 'SOL-01',
    creditApplicationId: 1,
    clientId: 101,
    customerName: 'Ada Example',
    customerProfile: 'LEGAL_ENTITY',
    officeId: 1,
    productId: 11,
    currentStage: 'COMPLIANCE',
    currentStageStatus: 'CURRENT',
    executive: 'Executive A',
    executiveId: 1,
    progress: {
      ONBOARDING: 'COMPLETED',
      COMPLIANCE: 'CURRENT',
      PARAMETRIC_SCORE: 'PENDING',
      FILE_INTEGRATION: 'PENDING',
      CREDIT_ANALYSIS: 'PENDING',
      APPROVAL: 'PENDING',
      LEGAL_INSTRUMENTATION: 'PENDING',
      DISBURSEMENT: 'PENDING'
    },
    crmStatus: 'Action Required',
    pendingReason: 'Proof of address pending',
    finalScore: null,
    lastActionOn: '2026-11-01T00:00:00Z',
    responsibleParty: 'Compliance',
    daysInactive: 12,
    outcome: null,
    ...overrides
  };
}

const applications = [
  application({}),
  application({
    key: 'loan:2',
    applicationId: 'SOL-02',
    creditApplicationId: 2,
    clientId: 102,
    customerName: 'Bea Example',
    executive: 'Executive B',
    executiveId: 2,
    officeId: 2,
    productId: 12,
    customerProfile: 'NATURAL_PERSON',
    currentStage: 'CREDIT_ANALYSIS',
    progress: { CREDIT_ANALYSIS: 'CURRENT' },
    daysInactive: 7,
    finalScore: 72,
    outcome: 'HUMAN_REVIEW',
    crmStatus: 'Under review',
    pendingReason: null
  }),
  application({
    key: 'loan:3',
    applicationId: 'SOL-03',
    creditApplicationId: 3,
    clientId: 103,
    customerName: 'Chao Example',
    productId: 12,
    currentStage: 'LEGAL_INSTRUMENTATION',
    progress: { LEGAL_INSTRUMENTATION: 'CURRENT' },
    daysInactive: 3,
    finalScore: 89,
    outcome: 'PRE_APPROVED',
    crmStatus: 'Proposal',
    pendingReason: 'Electronic signature pending'
  }),
  application({
    key: 'loan:4',
    applicationId: 'SOL-04',
    creditApplicationId: 4,
    clientId: 104,
    customerName: 'Dara Example',
    officeId: 2,
    productId: 12,
    executive: 'Executive B',
    executiveId: 2,
    currentStage: 'PARAMETRIC_SCORE',
    progress: { PARAMETRIC_SCORE: 'CURRENT' },
    daysInactive: null,
    lastActionOn: null,
    finalScore: 40,
    outcome: 'REJECTED',
    crmStatus: 'Scored',
    pendingReason: null
  }),
  ...Array.from({ length: 7 }, (_, index) =>
    application({
      key: `loan:${index + 5}`,
      applicationId: `SOL-${index + 5}`,
      creditApplicationId: index + 5,
      clientId: index + 105,
      customerName: `Customer ${index + 5}`,
      officeId: 2,
      productId: 12,
      executive: 'Executive B',
      executiveId: 2,
      daysInactive: 0,
      crmStatus: 'Under verification',
      pendingReason: null
    })
  )
];

/** Test-only implementation of the view contract, using the complete synthetic cohort. */
function fullFixture() {
  const list = jest.fn((query: PortfolioQuery) => {
    const search = query.search.toLowerCase();
    const cohort = applications.filter(
      (row) => (!search || [
            row.applicationId,
            row.customerName
          ].some((value) =>
            value?.toLowerCase().includes(search)
          )) && (!query.officeId || row.officeId === query.officeId) && (!query.productId || row.productId === query.productId) && (!query.customerProfile || row.customerProfile === query.customerProfile) && (!query.executiveId || row.executiveId === query.executiveId) && (!query.stage || row.currentStage === query.stage) && (!query.aging || portfolioAging(row) === query.aging)
    );
    const aged = cohort.filter((row) => portfolioAging(row) !== 'unknown');
    const overdue = aged.filter((row) => portfolioAging(row) === 'overdue');
    const sign = query.agingOrder === 'DESC' ? -1 : 1;
    const sorted = [
      ...aged.sort((left, right) => sign * (left.daysInactive - right.daysInactive)),
      ...cohort.filter((row) => portfolioAging(row) === 'unknown')
    ];
    const countOutcome = (outcome: string | null) => cohort.filter((row) => row.outcome === outcome).length;
    const data: CommercialPortfolio = {
      activeApplications: cohort.length,
      overdue: overdue.length,
      cycleTimeDays: cohort.length === applications.length ? 9 : null,
      actionRequiredRate: cohort.length
        ? cohort.filter((row) => row.crmStatus === 'Action Required').length / cohort.length
        : null,
      tenDayCompliance: aged.length ? (aged.length - overdue.length) / aged.length : null,
      slaCompliance: cohort.length === applications.length ? 0.8 : null,
      scores: {
        preApproved: countOutcome('PRE_APPROVED'),
        humanReview: countOutcome('HUMAN_REVIEW'),
        rejected: countOutcome('REJECTED'),
        notFinalized: countOutcome(null)
      },
      stages: CREDIT_ORIGINATION_STAGE_CODES.map((code) => {
        const matching = cohort.filter((row) => row.currentStage === code);
        return {
          code,
          count: matching.length,
          conversionRate: cohort.length === applications.length && code === 'COMPLIANCE' ? 0.9 : null,
          attention: matching.filter((row) => portfolioAging(row) === 'attention').length,
          atRisk: matching.filter((row) => portfolioAging(row) === 'atRisk').length,
          overdue: matching.filter((row) => portfolioAging(row) === 'overdue').length,
          eventsOnly: false
        };
      }),
      executives: executiveOptions,
      rows: sorted.slice(query.offset, query.offset + query.limit),
      crmStatus: 'AVAILABLE',
      total: cohort.length
    };
    return of(data);
  });
  const detail = jest.fn((row: PortfolioApplication): Observable<PortfolioDetail> =>
    of({
      stages: [],
      finalScore: row.finalScore,
      outcome: row.outcome,
      encryptedFileRoute: row.key === 'loan:1' ? [
              '/test-encrypted-file',
              row.applicationId
            ] : null,
      timeline: [
        {
          type: 'DOCUMENT_REQUESTED',
          decision: 'Proof of address requested',
          actor: row.executive,
          timestamp: '2026-11-01T00:00:00Z'
        }
      ]
    })
  );
  return { scope: 'portfolio', list, detail } satisfies CommercialPortfolioSource;
}

describe('commercial portfolio with a test-only full cohort', () => {
  let fixture: ComponentFixture<CommercialPortfolioComponent>;
  let component: CommercialPortfolioComponent;
  let source: ReturnType<typeof fullFixture>;
  let permissions: string[];
  const originalRbac = environment.productionModeEnableRBAC;

  beforeEach(() => {
    source = fullFixture();
    permissions = [
      'READ_LOAN',
      'READ_CLIENT'
    ];
    environment.productionModeEnableRBAC = true;
    TestBed.configureTestingModule({
      imports: [
        CommercialPortfolioComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        { provide: COMMERCIAL_PORTFOLIO_SOURCE, useValue: source },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    });
    fixture = TestBed.createComponent(CommercialPortfolioComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('offices', [
      { id: 1, name: 'Central' },
      { id: 2, name: 'East' }
    ]);
    fixture.componentRef.setInput('products', [
      { id: 11, name: 'Product A' },
      { id: 12, name: 'Product B' }
    ]);
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = originalRbac;
  });

  it('renders the full paginated table, cohort metrics, conversion, stages and audit timeline', fakeAsync(() => {
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    expect(view.querySelectorAll('.funnel > li')).toHaveLength(8);
    expect(view.querySelector('.funnel mat-progress-bar')?.getAttribute('aria-valuenow')).toBe('90');
    expect(view.querySelectorAll('tbody tr')).toHaveLength(10);
    expect(view.querySelectorAll('tr.selected-row')).toHaveLength(1);
    expect(view.querySelector('tr.selected-row')?.textContent).toContain('Proof of address pending');
    expect(view.querySelector('tr.selected-row .tracker li')?.textContent).toContain('✓');
    expect(view.querySelectorAll('tr.selected-row .tracker li')).toHaveLength(8);
    expect(view.querySelector('.timeline')?.textContent).toContain('Executive A');
    expect(view.querySelector('.timeline')?.textContent).toContain('Proof of address requested');
    expect(view.querySelector('.detail-actions a[href*="origination-status"]')).toBeTruthy();
    expect(view.querySelector('.detail-actions a[href*="test-encrypted-file"]')).toBeTruthy();
    expect(component.data()).toMatchObject({
      total: 11,
      activeApplications: 11,
      overdue: 1,
      cycleTimeDays: 9,
      slaCompliance: 0.8,
      scores: { preApproved: 1, humanReview: 1, rejected: 1, notFinalized: 8 }
    });
    expect(view.querySelector('tbody tr:nth-child(2)')?.textContent).toContain('72');
    expect(view.querySelector('tbody tr:nth-child(2) .dot.atRisk')).toBeTruthy();
    expect(view.querySelector('tbody tr:nth-child(3) .dot.attention')).toBeTruthy();

    component.changePage({ pageIndex: 1, pageSize: 10, length: 11 });
    fixture.detectChanges();
    expect(source.list.mock.lastCall[0].offset).toBe(10);
    expect(view.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(view.querySelector('tr.selected-row')?.textContent).toContain('Dara Example');
    expect(view.querySelector('tr.selected-row .dot')).toBeNull();
    expect(view.querySelector('tr.selected-row')?.textContent).toContain('commercialPipeline.durationUnknown');
    expect(view.querySelector('tr.selected-row')?.textContent).toContain('commercialPortfolio.scores.REJECTED');
    expect(component.data().scores.rejected).toBe(1);
    fixture.destroy();
  }));

  it.each([
    { currentStage: 'APPROVAL' } as const,
    { currentStageStatus: 'PENDING' }
  ])(
    'discards cached and pending detail when refresh changes the selected phase ($currentStage $currentStageStatus)',
    fakeAsync((change: Partial<Pick<PortfolioApplication, 'currentStage' | 'currentStageStatus'>>) => {
      fixture.detectChanges();
      const originalSelection = component.selected();
      const cached = component.detail();
      expect(cached).not.toBeNull();

      const pending = new Subject<PortfolioDetail>();
      source.detail.mockReturnValueOnce(pending);
      component.refresh();
      component.refresh();
      expect(pending.observed).toBe(true);
      expect(component.detail()).toBe(cached);
      expect(source.detail).toHaveBeenCalledTimes(2);

      const updated = { ...originalSelection, ...change };
      const portfolio = component.data();
      source.list.mockReturnValueOnce(
        of({ ...portfolio, rows: [
            updated,
            ...portfolio.rows.slice(1)
          ] })
      );
      const replacement = new Subject<PortfolioDetail>();
      source.detail.mockReturnValueOnce(replacement);
      component.refresh();

      expect(pending.observed).toBe(false);
      expect(source.detail).toHaveBeenCalledTimes(3);
      expect(source.detail).toHaveBeenLastCalledWith(updated);
      expect(component.selected()).toBe(updated);
      expect(component.detail()).toBeNull();

      const refreshed: PortfolioDetail = { ...cached, timeline: [] };
      replacement.next(refreshed);
      expect(component.detail()).toBe(refreshed);
      fixture.destroy();
    })
  );

  it('keeps the funnel, metrics and table in the same scope for every filter and clear', fakeAsync(() => {
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    for (const [
      filter,
      value,
      total
    ] of [
      [
        'officeId',
        1,
        2
      ],
      [
        'productId',
        11,
        1
      ],
      [
        'customerProfile',
        'NATURAL_PERSON',
        1
      ],
      [
        'executiveId',
        1,
        2
      ],
      [
        'aging',
        'atRisk',
        1
      ]
    ] as const) {
      expect(view.querySelector(`[formcontrolname="${filter}"]`)).toBeTruthy();
      component.filters.patchValue({ [filter]: value });
      expect(source.list.mock.lastCall[0]).toMatchObject({ [filter]: value, offset: 0 });
      expect(component.data().total).toBe(total);
      expect(component.data().activeApplications).toBe(total);
      expect(component.data().stages.reduce((sum, stage) => sum + stage.count, 0)).toBe(total);
      component.clearFilters();
    }

    const stageButton = view.querySelectorAll<HTMLButtonElement>('.funnel .stage-filter')[1];
    stageButton.click();
    fixture.detectChanges();
    expect(stageButton.getAttribute('aria-pressed')).toBe('true');
    expect(source.list.mock.lastCall[0].stage).toBe('COMPLIANCE');
    expect(component.data().rows.every((row) => row.currentStage === 'COMPLIANCE')).toBe(true);
    view.querySelector<HTMLButtonElement>('.toolbar > button').click();
    expect(component.data().total).toBe(11);
    expect(source.list.mock.lastCall[0].stage).toBeNull();
    fixture.destroy();
  }));

  it('debounces customer and application search and toggles server sorting with unknown ages last', fakeAsync(() => {
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    const input = view.querySelector<HTMLInputElement>('.search-field input');
    input.value = 'SO';
    input.dispatchEvent(new Event('input'));
    tick(250);
    input.value = 'Bea';
    input.dispatchEvent(new Event('input'));
    tick(299);
    expect(source.list).toHaveBeenCalledTimes(1);
    tick(1);
    expect(source.list.mock.lastCall[0].search).toBe('Bea');
    expect(component.data().rows.map((row) => row.applicationId)).toEqual(['SOL-02']);
    input.value = 'SOL-03';
    input.dispatchEvent(new Event('input'));
    tick(300);
    expect(component.data().rows.map((row) => row.customerName)).toEqual(['Chao Example']);

    component.clearFilters();
    fixture.detectChanges();
    view.querySelector<HTMLButtonElement>('th[aria-sort] button').click();
    fixture.detectChanges();
    expect(view.querySelector('th[aria-sort]')?.getAttribute('aria-sort')).toBe('ascending');
    expect(source.list.mock.lastCall[0].agingOrder).toBe('ASC');
    expect(component.data().rows[0].daysInactive).toBe(0);
    component.changePage({ pageIndex: 1, pageSize: 10, length: 11 });
    expect(component.data().rows[0].lastActionOn).toBeNull();
    fixture.destroy();
  }));

  it('hides both protected links from a user without client read access', fakeAsync(() => {
    permissions = ['READ_LOAN'];
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.detail-actions a')).toBeNull();
    fixture.destroy();
  }));
});
