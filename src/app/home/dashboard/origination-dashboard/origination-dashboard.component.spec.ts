/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DOCUMENT, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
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
    permissions = ['ALL_FUNCTIONS'],
    route?: object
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
        {
          provide: SettingsService,
          useValue: { dateFormat: 'dd MMMM yyyy', datetimeFormat: 'dd MMMM yyyy HH:mm', language: { code: 'en' } }
        },
        ...(route ? [{ provide: ActivatedRoute, useValue: route }] : [])
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(OriginationDashboardComponent);
    if (route) {
      fixture.detectChanges();
      return;
    }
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

  it('reads its filter options from the route on its own page', async () => {
    await setup(undefined, undefined, {
      component: OriginationDashboardComponent,
      snapshot: { data: { offices: [{ id: 1, name: 'Synthetic Central' }], products: [{ id: 3, name: 'Loan' }] } }
    });

    expect(query('.standalone-page')).toHaveLength(1);
    expect(component().officeOptions).toEqual([{ id: 1, name: 'Synthetic Central' }]);
    expect(component().productOptions).toEqual([{ id: 3, name: 'Loan' }]);
    expect(getCreditOriginationDashboard).toHaveBeenCalledTimes(1);
  });

  it('shows the ten-day rule only for applications whose last action is recorded', async () => {
    const withRule = (inactivityRule: unknown) => (query: CreditOriginationDashboardQuery) => {
      const response = dashboard(query);
      return of({ ...response, summary: { ...response.summary, inactivityRule } });
    };
    await setup(withRule({ thresholdDays: 10, withinThreshold: 3, measured: 4 }));
    expect(query('.attention-rule .kpi-value')[0].textContent).toBe('75%');
    expect(query('.attention-rule')[0].textContent).toContain('creditOrigination.dashboard.kpis.attentionNote');

    for (const rule of [
      undefined,
      { thresholdDays: 10, withinThreshold: 0, measured: 0 },
      { thresholdDays: 10, withinThreshold: 5, measured: 4 }
    ]) {
      TestBed.resetTestingModule();
      await setup(withRule(rule));
      expect(query('.attention-rule .kpi-value')[0].textContent).toBe('creditOrigination.unavailable');
    }
  });

  it('states how fresh the CRM data behind the figures is', async () => {
    await setup((query) => of(dashboard(query, { crmSync: { status: 'STALE', observedAt: '2026-11-26T10:00:00Z' } })));

    expect(query('.crm-sync')[0].textContent).toContain('creditOrigination.sync.stale');
    expect(query('.crm-sync')[0].textContent).toContain('26 November 2026');
  });

  it('never requests the dashboard without loan read permission', async () => {
    await setup(undefined, ['READ_CLIENT']);

    expect(getCreditOriginationDashboard).not.toHaveBeenCalled();
    expect(text()).toContain('creditOrigination.dashboard.errors.forbidden');
  });

  it('requests the first page without unselected filters', async () => {
    await setup();

    expect(getCreditOriginationDashboard).toHaveBeenCalledTimes(1);
    expect(lastQuery()).toEqual({ officeId: null, productId: null, offset: 0, limit: 11 });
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
      'creditOrigination.unavailable',
      'creditOrigination.unavailable',
      'creditOrigination.unavailable',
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

  it('renders all nine stages with stacked application aging and the events-only limitation', async () => {
    await setup();

    const rows = query('.distribution li');
    expect(rows).toHaveLength(9);
    expect(rows[2].querySelector<HTMLElement>('.bar.normal')!.style.width).toBe('60%');
    expect(rows[2].querySelector<HTMLElement>('.bar.stalled')!.style.width).toBe('40%');
    expect(rows[1].querySelector<HTMLElement>('.bar.unknown')!.style.width).toBe('20%');
    expect(rows[1].textContent).toContain('creditOrigination.dashboard.distribution.unknownAging');
    expect(query('.events-only')).toHaveLength(4);
    expect(fixture.nativeElement.querySelector('.scoring-card').textContent).toContain(
      'creditOrigination.dashboard.scoringBreakdown.unavailable'
    );
  });

  it('keeps Recovery applications in the stage total and shows their aging as not applicable', async () => {
    await setup((query) => {
      const response = dashboard(query);
      return of({
        ...response,
        stages: response.stages.map((stage) => (stage.code === 'RECOVERY' ? { ...stage, applicationCount: 3 } : stage))
      });
    });

    const recovery = query('.distribution li').at(-1)!;
    const stage = component().data!.stages.at(-1)!;
    expect(stage.applicationCount).toBe(3);
    expect(component().onTimeApplications(stage)).toBe(0);
    expect(recovery.querySelector('.counts')?.textContent).toContain('creditOrigination.dashboard.kpis.applications');
    expect(recovery.textContent).toContain('creditOrigination.aging.statuses.NOT_APPLICABLE');
    expect(recovery.textContent).not.toContain('creditOrigination.aging.statuses.ON_TIME');
    expect(recovery.querySelector('.bar-track')).toBeNull();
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
    expect(lastQuery()).toEqual({ officeId: 1, productId: 3, offset: 0, limit: 11 });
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

  it('supports profile-scoped metrics and paging when the server echoes the profile filter', async () => {
    await setup((query) => {
      const legacy = dashboard(query);
      const first = legacy.stalledApplications.pageItems[0];
      const response: CreditOriginationDashboard = {
        ...legacy,
        customerProfile: query.customerProfile ?? null,
        inactiveThresholdDays: 10,
        summary: {
          ...legacy.summary,
          activeProspects: query.customerProfile ? 1 : 4,
          scoreDistribution: { preApproved: 1, humanReview: 0, rejected: 0, notFinalized: 0 }
        },
        stages: legacy.stages.map((stage) => ({
          ...stage,
          stalledOrangeApplicationCount: 0,
          stalledRedApplicationCount: stage.stalledApplicationCount
        })),
        stalledApplications: {
          totalFilteredRecords: 1,
          pageItems: [
            {
              ...first,
              applicationId: 'SYN-42',
              creditApplicationId: null,
              clientId: null,
              daysInStage: null,
              daysSinceLastAction: 11,
              responsibleStaffName: null,
              responsibleParty: 'Synthetic executive'
            }
          ]
        }
      };
      return of(response);
    });
    expect(component().customerProfile.enabled).toBe(true);
    component().office.setValue(1);
    component().product.setValue(3);
    component().customerProfile.setValue('LEGAL_ENTITY');
    fixture.detectChanges();

    expect(lastQuery()).toEqual({ officeId: 1, productId: 3, customerProfile: 'LEGAL_ENTITY', offset: 0, limit: 11 });
    expect(component().data?.summary.activeProspects).toBe(1);
    expect(query('.score-counts dd').map((cell) => cell.textContent?.trim())).toEqual([
      '1',
      '0',
      '0',
      '0'
    ]);
    expect(query('.bar.red')).toHaveLength(8);
    expect(query('.legend .swatch.red')).toHaveLength(1);
    expect(query('.legend .swatch.stalled')).toHaveLength(0);
    expect(query('tr.mat-mdc-row')[0].textContent).toContain('SYN-42');
    // A CRM-only row opens its read-only prospect board, never a loan or client route.
    expect(Array.from(query('tr.mat-mdc-row')[0].querySelectorAll('a'), (link) => link.getAttribute('href'))).toEqual([
      '/dashboard/origination/prospects/SYN-42'
    ]);
    expect(query('tr.mat-mdc-row')[0].textContent).toContain('Synthetic executive');

    component().resetFilters();
    expect(lastQuery()).toEqual({ officeId: null, productId: null, offset: 0, limit: 11 });
    expect(component().customerProfile.value).toBeNull();
  });

  it('accepts omitted nulls on the v1.3 dashboard and its CRM-only row', async () => {
    await setup((query) => {
      const response = dashboard(query);
      const { progressRate: _progressRate, ...summary } = response.summary;
      const {
        creditApplicationId: _loan,
        clientId: _client,
        daysInStage: _stageAge,
        ...row
      } = response.stalledApplications.pageItems[0];
      return of({
        ...response,
        summary,
        inactiveThresholdDays: 10,
        stalledApplications: {
          totalFilteredRecords: 1,
          pageItems: [{ ...row, applicationId: 'CRM-42', daysSinceLastAction: 15 }]
        }
      });
    });

    expect(component().customerProfile.enabled).toBe(true);
    expect(component().data?.summary.progressRate).toBeNull();
    expect(component().data?.customerProfile).toBeNull();
    expect(query('.distribution li')).toHaveLength(9);
    const [row] = query('tr.mat-mdc-row');
    expect(row.textContent).toContain('CRM-42');
    expect(row.querySelector('.days')?.textContent?.trim()).toBe('15');
    expect(Array.from(row.querySelectorAll('a'), (link) => link.getAttribute('href'))).toEqual([
      '/dashboard/origination/prospects/CRM-42'
    ]);
    // The red table states that it lists only inactive applications, not the whole population.
    expect(fixture.nativeElement.querySelector('.table-scope').textContent).toContain(
      'creditOrigination.dashboard.stalled.scope'
    );
  });

  it('shows stage days under the legacy column heading', async () => {
    await setup((query) => {
      const response = dashboard(query);
      return of({
        ...response,
        stalledApplications: {
          totalFilteredRecords: 1,
          pageItems: [{ ...response.stalledApplications.pageItems[0], daysInStage: 20, daysSinceLastAction: 15 }]
        }
      });
    });

    expect(query('.days')[0].textContent?.trim()).toBe('20');
  });

  it('filters, orders and labels legacy rows by days in stage even when last-action ages are present', async () => {
    const first = dashboard().stalledApplications.pageItems[0];
    const rows = [
      // Ordered by days in stage, as the legacy endpoint does; last-action ages run the other way.
      { ...first, creditApplicationId: 101, customerName: 'Old stage', daysInStage: 14, daysSinceLastAction: 3 },
      { ...first, creditApplicationId: 102, customerName: 'Red stage', daysInStage: 11, daysSinceLastAction: 30 },
      { ...first, creditApplicationId: 103, customerName: 'Orange stage', daysInStage: 9, daysSinceLastAction: 40 }
    ];
    await setup((query) =>
      of(dashboard(query, { stalledApplications: { totalFilteredRecords: rows.length, pageItems: rows } }))
    );

    expect(component().error).toBeNull();
    expect(query('tr.mat-mdc-row')).toHaveLength(2);
    expect(query('.days').map((cell) => cell.textContent?.trim())).toEqual([
      '14',
      '11'
    ]);
    expect(text()).not.toContain('Orange stage');
    expect(component().pageLength).toBe(2);
  });

  it('rejects legacy rows without days in stage, since the table cannot age them', async () => {
    const first = dashboard().stalledApplications.pageItems[0];
    await setup((query) =>
      of(
        dashboard(query, {
          stalledApplications: {
            totalFilteredRecords: 1,
            pageItems: [{ ...first, daysInStage: null, daysSinceLastAction: 15 }]
          }
        })
      )
    );

    expect(component().error).toBe('invalid');
  });

  it('shows both legend categories when only some stage counts have a split', async () => {
    await setup((query) => {
      const response = dashboard(query);
      return of({
        ...response,
        inactiveThresholdDays: 10,
        stages: response.stages.map((stage, index) => ({
          ...stage,
          stalledOrangeApplicationCount: index === 2 ? 0 : null,
          stalledRedApplicationCount: stage.stalledApplicationCount
        })),
        stalledApplications: {
          ...response.stalledApplications,
          pageItems: response.stalledApplications.pageItems.map((row) => ({
            ...row,
            daysSinceLastAction: row.daysInStage
          }))
        }
      });
    });

    expect(query('.legend .swatch.stalled')).toHaveLength(1);
    expect(query('.legend .swatch.orange')).toHaveLength(1);
    expect(query('.legend .swatch.red')).toHaveLength(1);
    expect(query('.bar.stalled')).toHaveLength(7);
    expect(query('.bar.orange')).toHaveLength(1);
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
    expect(lastQuery()).toEqual({ officeId: null, productId: null, offset: 0, limit: 11 });
  });

  it('pages with server offsets and keeps the filters for the KPI context', async () => {
    await setup((query) =>
      of(
        dashboard(query, {
          inactiveThresholdDays: 10,
          stalledApplications: {
            totalFilteredRecords: 60,
            pageItems: dashboard().stalledApplications.pageItems.map((row) => ({
              ...row,
              daysSinceLastAction: row.daysInStage
            }))
          }
        })
      )
    );
    component().office.setValue(1);

    component().changePage({ pageIndex: 2, pageSize: 25, length: 60 });

    expect(lastQuery()).toEqual({ officeId: 1, productId: null, offset: 50, limit: 26 });
    expect(component().pageLength).toBe(60);
  });

  it('caps the red-only server total at the backend offset limit', async () => {
    await setup((query) =>
      of(
        dashboard(query, {
          inactiveThresholdDays: 10,
          stalledApplications: {
            totalFilteredRecords: 25000,
            pageItems: dashboard().stalledApplications.pageItems.map((row) => ({
              ...row,
              daysSinceLastAction: row.daysInStage
            }))
          }
        })
      )
    );

    expect(component().pageLength).toBe(10010);
    expect(component().pageCapped).toBe(true);
    expect(text()).toContain('creditOrigination.dashboard.stalled.offsetLimit');
  });

  it('uses red lookahead for legacy pages and warns about the offset limit only after seeing an inaccessible red row', async () => {
    const first = dashboard().stalledApplications.pageItems[0];
    let redCount = 12;
    await setup((query) =>
      of(
        dashboard(query, {
          stalledApplications: {
            totalFilteredRecords: 10011,
            pageItems: Array.from({ length: query.limit }, (_, index) => ({
              ...first,
              creditApplicationId: first.creditApplicationId + query.offset + index,
              daysInStage: query.offset + index < redCount ? 11 : 10
            }))
          }
        })
      )
    );

    expect(component().pageLength).toBe(11);
    expect(component().pageCapped).toBe(false);
    expect(text()).not.toContain('creditOrigination.dashboard.stalled.offsetLimit');
    query('.mat-mdc-paginator-navigation-next')[0].click();
    fixture.detectChanges();
    expect(lastQuery().offset).toBe(10);
    expect(query('tr.mat-mdc-row')).toHaveLength(2);
    expect(component().pageLength).toBe(12);

    redCount = 10011;
    component().changePage({ pageIndex: 1000, pageSize: 10, length: 10010 });
    fixture.detectChanges();
    expect(component().pageLength).toBe(10010);
    expect(component().pageCapped).toBe(true);
    expect(text()).toContain('creditOrigination.dashboard.stalled.offsetLimit');
  });

  it('retains the last legacy rows while relocating from a page that no longer has red rows', async () => {
    const first = dashboard().stalledApplications.pageItems[0];
    const stalledPage = (query: CreditOriginationDashboardQuery, redCount: number) =>
      dashboard(query, {
        stalledApplications: {
          totalFilteredRecords: 12,
          pageItems: Array.from({ length: Math.min(query.limit, 12 - query.offset) }, (_, index) => ({
            ...first,
            creditApplicationId: first.creditApplicationId + query.offset + index,
            customerName: `Customer ${query.offset + index}`,
            daysInStage: query.offset + index < redCount ? 11 : 10
          }))
        }
      });
    await setup((query) => of(stalledPage(query, 12)));
    component().changePage({ pageIndex: 1, pageSize: 10, length: 11 });
    fixture.detectChanges();
    expect(query('tr.mat-mdc-row')).toHaveLength(2);

    const replacement = new Subject<CreditOriginationDashboard>();
    getCreditOriginationDashboard.mockImplementation((query) =>
      query.offset ? of(stalledPage(query, 8)) : replacement
    );
    component().refresh();
    fixture.detectChanges();

    expect(lastQuery().offset).toBe(0);
    expect(component().refreshing).toBe(true);
    expect(query('tr.mat-mdc-row')).toHaveLength(2);
    expect(text()).toContain('Customer 10');
    expect(text()).not.toContain('creditOrigination.dashboard.stalled.empty');
    // The paginator keeps describing the retained second-page rows until page one arrives.
    expect(component().pageIndex).toBe(1);
    expect(text()).toContain('11–12');

    replacement.next(stalledPage(lastQuery(), 8));
    fixture.detectChanges();
    expect(component().refreshing).toBe(false);
    expect(component().pageIndex).toBe(0);
    expect(query('tr.mat-mdc-row')).toHaveLength(8);
    expect(text()).toContain('Customer 0');
    expect(component().pageLength).toBe(8);
  });

  it('requests a new page size and shows the table loading until rows of that size arrive', async () => {
    const first = dashboard().stalledApplications.pageItems[0];
    const stalledPage = (query: CreditOriginationDashboardQuery) =>
      dashboard(query, {
        stalledApplications: {
          totalFilteredRecords: 30,
          pageItems: Array.from({ length: Math.min(query.limit, 30 - query.offset) }, (_, index) => ({
            ...first,
            creditApplicationId: first.creditApplicationId + query.offset + index,
            customerName: `Customer ${query.offset + index}`,
            daysInStage: 50 - query.offset - index
          }))
        }
      });
    await setup((query) => of(stalledPage(query)));
    expect(query('tr.mat-mdc-row')).toHaveLength(10);

    const pending = new Subject<CreditOriginationDashboard>();
    getCreditOriginationDashboard.mockReturnValue(pending);
    component().changePage({ pageIndex: 0, pageSize: 25, previousPageIndex: 0, length: 30 });
    fixture.detectChanges();

    expect(lastQuery()).toEqual(expect.objectContaining({ offset: 0, limit: 26 }));
    // Ten retained rows would not match the paginator's 25-row range, so they are hidden.
    expect(query('tr.mat-mdc-row')).toHaveLength(0);
    expect(query('.stalled-card mat-spinner')).toHaveLength(1);

    pending.next(stalledPage(lastQuery()));
    fixture.detectChanges();
    expect(component().pageLoading).toBe(false);
    expect(component().pageSize).toBe(25);
    expect(query('.stalled-card mat-spinner')).toHaveLength(0);
    expect(query('tr.mat-mdc-row')).toHaveLength(25);
    expect(text()).toContain('1–25');
  });

  it('keeps exactly ten days out of the red table and detects the boundary across pages', async () => {
    const first = dashboard().stalledApplications.pageItems[0];
    const ranked = Array.from({ length: 12 }, (_, index) => ({
      ...first,
      creditApplicationId: first.creditApplicationId + index,
      daysInStage: 20 - index
    }));
    await setup((query) =>
      of(
        dashboard(query, {
          stalledApplications: {
            totalFilteredRecords: ranked.length,
            pageItems: ranked.slice(query.offset, query.offset + query.limit)
          }
        })
      )
    );

    expect(query('tr.mat-mdc-row')).toHaveLength(10);
    expect(component().pageLength).toBe(10);
    expect(
      fixture.nativeElement.querySelector('.mat-mdc-paginator-navigation-next').getAttribute('aria-disabled')
    ).toBe('true');
  });

  it('stops automatic refresh after an unsupported response and keeps manual Retry', async () => {
    await setup(() => throwError(() => new HttpErrorResponse({ status: 404 })));
    TestBed.inject(DOCUMENT).dispatchEvent(new Event('visibilitychange'));

    expect(getCreditOriginationDashboard).toHaveBeenCalledTimes(1);
    getCreditOriginationDashboard.mockImplementationOnce((query) => of(dashboard(query)));
    query('[role="alert"] button')[0].click();
    fixture.detectChanges();

    expect(getCreditOriginationDashboard).toHaveBeenCalledTimes(2);
    expect(query('.kpi-card')).toHaveLength(7);
  });

  it('skips overlapping visibility refreshes and cleans them up on destroy', async () => {
    await setup();
    const document = TestBed.inject(DOCUMENT);
    const pending = new Subject<CreditOriginationDashboard>();
    getCreditOriginationDashboard.mockReturnValue(pending);

    document.dispatchEvent(new Event('visibilitychange'));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(getCreditOriginationDashboard).toHaveBeenCalledTimes(2);
    expect(pending.observed).toBe(true);

    fixture.destroy();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(pending.observed).toBe(false);
    expect(getCreditOriginationDashboard).toHaveBeenCalledTimes(2);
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
    expect(query('.kpi-card')).toHaveLength(7);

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

    expect(text()).toContain('creditOrigination.dashboard.emptyAll');
    expect(text()).toContain('creditOrigination.dashboard.stalled.empty');
  });

  it('distinguishes an empty filter result from an empty population', async () => {
    const empty = (query: CreditOriginationDashboardQuery) =>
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
      );
    await setup(empty);
    component().office.setValue(1);
    fixture.detectChanges();

    expect(text()).not.toContain('creditOrigination.dashboard.emptyAll');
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

    expect(query('.kpi-card')).toHaveLength(7);
  });
});
