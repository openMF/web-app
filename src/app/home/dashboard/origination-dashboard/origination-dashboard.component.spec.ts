/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Observable, Subject, of, throwError } from 'rxjs';
import { describe, expect, it, jest } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { LoansService } from 'app/loans/loans.service';
import { CREDIT_ORIGINATION_STAGE_CODES } from 'app/loans/models/credit-origination-board.model';
import {
  CreditOriginationDashboard,
  CreditOriginationDashboardQuery,
  CreditOriginationStageDistribution,
  CreditOriginationStalledApplication
} from 'app/loans/models/credit-origination-dashboard.model';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from 'environments/environment';
import { OriginationDashboardComponent } from './origination-dashboard.component';

/** Valid fixtures use the response type, so a DTO change fails to compile here. */
function dashboard(
  query: Partial<CreditOriginationDashboardQuery> = {},
  overrides: Partial<CreditOriginationDashboard> = {}
): CreditOriginationDashboard {
  return {
    businessDate: '2026-11-26',
    stalledThresholdDays: 7,
    agingUnit: 'CALENDAR_DAYS',
    officeId: query.officeId ?? null,
    productId: query.productId ?? null,
    summary: {
      activeProspects: 4,
      activeApplications: 6,
      stalledProspects: 2,
      stalledApplications: 3,
      unknownAgingApplications: 1,
      parametricScoreProspects: 1,
      parametricScoreApplications: 2,
      progressRate: null,
      progressRateAvailability: 'UNDEFINED'
    },
    stages: CREDIT_ORIGINATION_STAGE_CODES.map((code, index): CreditOriginationStageDistribution => ({
      code,
      displayName: code,
      order: index + 1,
      prospectCount: index === 2 ? 4 : index === 1 ? 2 : 0,
      applicationCount: index === 2 ? 5 : index === 1 ? 1 : 0,
      stalledProspectCount: index === 2 ? 1 : 0,
      stalledApplicationCount: index === 2 ? 2 : 0,
      unknownAgingApplicationCount: index === 1 ? 1 : 0,
      statusAvailability: [
        2,
        3,
        4,
        6
      ].includes(index) ? 'EVENTS_ONLY' : 'DERIVED'
    })),
    stalledApplications: {
      totalFilteredRecords: 3,
      pageItems: <CreditOriginationStalledApplication[]>[
        {
          prospectId: 12,
          creditApplicationId: 87,
          clientId: 90,
          customerName: 'Synthetic Client',
          currentStage: 'PARAMETRIC_SCORE',
          currentStageStatus: 'CURRENT',
          enteredOn: '2026-11-10T00:00:00Z',
          daysInStage: 16,
          responsibleStaffId: 5,
          responsibleStaffName: 'Synthetic Officer',
          officeId: 1,
          productId: 3
        },
        {
          prospectId: null,
          creditApplicationId: 88,
          clientId: 91,
          customerName: 'Second Client',
          currentStage: 'COMPLIANCE',
          currentStageStatus: 'BLOCKED',
          enteredOn: '2026-11-15T00:00:00Z',
          daysInStage: 11,
          responsibleStaffId: null,
          responsibleStaffName: null,
          officeId: 1,
          productId: 3
        }
      ]
    },
    ...overrides
  };
}

describe('OriginationDashboardComponent', () => {
  let fixture: ComponentFixture<OriginationDashboardComponent>;
  let getCreditOriginationDashboard: jest.Mock<(query: CreditOriginationDashboardQuery) => Observable<unknown>>;
  const rbacEnabled = environment.productionModeEnableRBAC;

  async function setup(
    respond: (query: CreditOriginationDashboardQuery) => Observable<unknown> = (query) => of(dashboard(query)),
    permissions = ['ALL_FUNCTIONS']
  ): Promise<void> {
    environment.productionModeEnableRBAC = true;
    getCreditOriginationDashboard = jest.fn(respond);
    await TestBed.configureTestingModule({
      imports: [
        OriginationDashboardComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        DatePipe,
        { provide: LoansService, useValue: { getCreditOriginationDashboard } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(OriginationDashboardComponent);
    fixture.componentRef.setInput('offices', [
      { id: 1, name: 'Synthetic Central' },
      { id: 2, name: 'Synthetic East' },
      { id: 'x', name: 'Malformed' }
    ]);
    fixture.componentRef.setInput('products', [{ id: 3, name: 'Working Capital' }]);
    fixture.detectChanges();
  }

  const component = () => fixture.componentInstance;
  const text = () => fixture.nativeElement.textContent as string;
  const query = (selector: string) => Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll(selector));
  const lastQuery = () => getCreditOriginationDashboard.mock.calls.at(-1)![0];

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacEnabled;
    TestBed.resetTestingModule();
  });

  it('never requests the dashboard without loan read permission', async () => {
    await setup(undefined, ['READ_CLIENT']);

    expect(getCreditOriginationDashboard).not.toHaveBeenCalled();
    expect(text()).toContain('creditOrigination.dashboard.errors.forbidden');
  });

  it('requests the first page without unselected filters', async () => {
    await setup();

    expect(getCreditOriginationDashboard).toHaveBeenCalledTimes(1);
    expect(lastQuery()).toEqual({ officeId: null, productId: null, offset: 0, limit: 10 });
  });

  it('offers only valid authorized office options', async () => {
    await setup();

    expect(component().officeOptions.map((office) => office.id)).toEqual([
      1,
      2
    ]);
  });

  it('maps KPI cards to prospect counts and labels the matching application counts', async () => {
    await setup();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation(
      'en',
      { creditOrigination: { dashboard: { kpis: { applications: '{{count}} applications' } } } },
      true
    );
    translate.use('en');
    fixture.detectChanges();

    const cards = query('.kpi-card');
    expect(cards.map((card) => card.querySelector('.kpi-value')?.textContent?.trim())).toEqual([
      '4',
      '2',
      '1',
      'creditOrigination.unavailable'
    ]);
    expect(cards[0].textContent).toContain('6 applications');
    expect(cards[1].textContent).toContain('3 applications');
    expect(cards[1].textContent).toContain('creditOrigination.dashboard.kpis.unknownAging');
    expect(cards[2].textContent).toContain('2 applications');
  });

  it('shows the undefined progress rate as not available rather than zero', async () => {
    await setup();

    const rate = fixture.nativeElement.querySelector('.progress-rate');
    expect(rate.textContent).toContain('creditOrigination.unavailable');
    expect(rate.textContent).toContain('creditOrigination.dashboard.kpis.progressRateNote');
    expect(rate.textContent).not.toMatch(/\d/);
  });

  it('renders all nine stages with prospect and stalled bars and the events-only limitation', async () => {
    await setup();

    const rows = query('.distribution li');
    expect(rows).toHaveLength(9);
    expect(rows[2].querySelector<HTMLElement>('.bar.prospects')!.style.width).toBe('100%');
    expect(rows[2].querySelector<HTMLElement>('.bar.stalled')!.style.width).toBe('25%');
    expect(rows[1].querySelector<HTMLElement>('.bar.prospects')!.style.width).toBe('50%');
    expect(rows[1].textContent).toContain('creditOrigination.dashboard.distribution.unknownAging');
    expect(query('.events-only')).toHaveLength(4);
    expect(fixture.nativeElement.querySelector('.scoring-card').textContent).toContain(
      'creditOrigination.dashboard.scoringBreakdown.unavailable'
    );
  });

  it('links stalled rows to the real application and client without inventing prospect links', async () => {
    await setup();

    const rows = query('tr.mat-mdc-row');
    expect(rows).toHaveLength(2);
    const firstLinks = Array.from(rows[0].querySelectorAll('a')).map((link) => link.getAttribute('href'));
    expect(firstLinks).toEqual([
      '/clients/90/loans-accounts/87/origination-status',
      '/clients/90/general'
    ]);
    expect(rows[0].textContent).toContain('creditOrigination.dashboard.stalled.prospect');
    expect(rows[1].textContent).toContain('creditOrigination.dashboard.stalled.noProspect');
    expect(rows[1].textContent).toContain('creditOrigination.dashboard.stalled.unassigned');
    expect(rows[1].textContent).toContain('creditOrigination.statuses.BLOCKED');
  });

  it('shows customer names without client links when client read permission is missing', async () => {
    await setup(undefined, ['READ_LOAN']);

    const links = query('tr.mat-mdc-row')[0].querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(query('tr.mat-mdc-row')[0].textContent).toContain('Synthetic Client');
  });

  it('resets paging and refreshes every section for a filter change, ignoring the stale response', async () => {
    const pending: Subject<unknown>[] = [];
    await setup((query) => {
      if (!query.officeId && !query.productId) return of(dashboard(query));
      const response = new Subject<unknown>();
      pending.push(response);
      return response;
    });
    component().changePage({ pageIndex: 1, pageSize: 10, length: 30 });

    component().office.setValue(1);
    component().product.setValue(3);
    expect(lastQuery()).toEqual({ officeId: 1, productId: 3, offset: 0, limit: 10 });
    expect(component().data).toBeNull();

    pending[1].next(
      dashboard({ officeId: 1, productId: 3 }, { summary: { ...dashboard().summary, activeProspects: 9 } })
    );
    pending[0].next(dashboard({ officeId: 1 }, { summary: { ...dashboard().summary, activeProspects: 1 } }));
    fixture.detectChanges();

    expect(component().data?.summary.activeProspects).toBe(9);
    expect(text()).toContain('Synthetic Central');
    expect(text()).toContain('Working Capital');
  });

  it('rejects a response that describes different filters than requested', async () => {
    await setup((query) => of(dashboard(query, { officeId: 2 })));

    expect(text()).toContain('creditOrigination.dashboard.errors.invalid');
    expect(query('.kpi-card')).toHaveLength(0);
  });

  it('resets filters to all branches and products in one request', async () => {
    await setup();
    component().office.setValue(2);
    const calls = getCreditOriginationDashboard.mock.calls.length;

    component().resetFilters();

    expect(getCreditOriginationDashboard.mock.calls.length).toBe(calls + 1);
    expect(lastQuery()).toEqual({ officeId: null, productId: null, offset: 0, limit: 10 });
  });

  it('pages with server offsets and keeps the filters for the KPI context', async () => {
    await setup((query) =>
      of(
        dashboard(query, {
          stalledApplications: { totalFilteredRecords: 45, pageItems: dashboard().stalledApplications.pageItems }
        })
      )
    );
    component().office.setValue(1);

    component().changePage({ pageIndex: 2, pageSize: 25, length: 45 });

    expect(lastQuery()).toEqual({ officeId: 1, productId: null, offset: 50, limit: 25 });
    expect(component().pageLength).toBe(45);
  });

  it('does not offer pages beyond the backend offset limit', async () => {
    await setup((query) =>
      of(
        dashboard(query, {
          stalledApplications: { totalFilteredRecords: 25000, pageItems: dashboard().stalledApplications.pageItems }
        })
      )
    );

    expect(component().pageLength).toBe(10010);
    expect(component().pageCapped).toBe(true);
    expect(text()).toContain('creditOrigination.dashboard.stalled.offsetLimit');
  });

  it('reloads the last existing page when the stalled set shrinks under the current page', async () => {
    await setup((query) =>
      of(
        dashboard(query, {
          stalledApplications:
            query.offset >= 20
              ? { totalFilteredRecords: 12, pageItems: [] }
              : { totalFilteredRecords: 12, pageItems: dashboard().stalledApplications.pageItems }
        })
      )
    );

    component().changePage({ pageIndex: 2, pageSize: 10, length: 30 });

    expect(lastQuery().offset).toBe(10);
    expect(component().pageIndex).toBe(1);
    expect(query('tr.mat-mdc-row')).toHaveLength(2);
  });

  it('keeps the previous results visible while refreshing, then replaces them', async () => {
    const refresh = new Subject<unknown>();
    await setup();
    getCreditOriginationDashboard.mockReturnValue(refresh);

    component().refresh();
    fixture.detectChanges();
    expect(component().refreshing).toBe(true);
    expect(query('.kpi-card')).toHaveLength(4);

    refresh.next(dashboard({}, { summary: { ...dashboard().summary, activeProspects: 5 } }));
    fixture.detectChanges();
    expect(component().refreshing).toBe(false);
    expect(component().data?.summary.activeProspects).toBe(5);
  });

  it('shows the empty state for a valid response with no active applications', async () => {
    await setup((query) =>
      of(
        dashboard(query, {
          summary: {
            ...dashboard().summary,
            activeProspects: 0,
            activeApplications: 0,
            stalledProspects: 0,
            stalledApplications: 0,
            unknownAgingApplications: 0
          },
          stalledApplications: { totalFilteredRecords: 0, pageItems: [] }
        })
      )
    );

    expect(text()).toContain('creditOrigination.dashboard.empty');
    expect(text()).toContain('creditOrigination.dashboard.stalled.empty');
  });

  it.each([
    [
      404,
      'unsupported'
    ],
    [
      403,
      'forbidden'
    ],
    [
      401,
      'unauthorized'
    ],
    [
      400,
      'validation'
    ],
    [
      0,
      'network'
    ],
    [
      500,
      'generic'
    ]
  ])('maps HTTP %s to the %s state without showing zero activity', async (status, key) => {
    await setup(() => throwError(() => new HttpErrorResponse({ status: status as number })));

    expect(text()).toContain(`creditOrigination.dashboard.errors.${key}`);
    expect(query('.kpi-card')).toHaveLength(0);
  });

  it('rejects an empty first page when the server reports stalled applications', async () => {
    await setup((query) => of(dashboard(query, { stalledApplications: { totalFilteredRecords: 3, pageItems: [] } })));

    expect(text()).toContain('creditOrigination.dashboard.errors.invalid');
    expect(query('.kpi-card')).toHaveLength(0);
  });

  it('rejects an invalid nested stalled-application identifier', async () => {
    await setup((query) => {
      const valid = dashboard(query);
      const malformed: unknown = {
        ...valid,
        stalledApplications: {
          totalFilteredRecords: 1,
          pageItems: [{ ...valid.stalledApplications.pageItems[0], clientId: '90' }]
        }
      };
      return of(malformed);
    });

    expect(text()).toContain('creditOrigination.dashboard.errors.invalid');
  });

  it('treats a malformed success as invalid and retries safely', async () => {
    const malformed: unknown = { summary: {} };
    await setup(() => of(malformed));
    expect(text()).toContain('creditOrigination.dashboard.errors.invalid');

    getCreditOriginationDashboard.mockImplementation((query) => of(dashboard(query)));
    fixture.nativeElement.querySelector('[role="alert"] button').click();
    fixture.detectChanges();

    expect(query('.kpi-card')).toHaveLength(4);
  });
});
