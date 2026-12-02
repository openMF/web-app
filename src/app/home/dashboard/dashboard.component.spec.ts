/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Component, Input } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, of } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { TasksService } from 'app/tasks/tasks.service';
import { DashboardComponent } from './dashboard.component';
import { DashboardEngineComponent } from 'app/analytics/dashboard-engine/dashboard-engine.component';
import { OperationsDashboardComponent } from './operations-dashboard/operations-dashboard.component';
import { environment } from 'environments/environment';

@Component({
  selector: 'mifosx-analytics-dashboard',
  standalone: true,
  template: ''
})
class DashboardEngineStubComponent {
  @Input() dashboard: any;
  @Input() offices: any[];
  @Input() products: any[];
  @Input() clientGroups: any[];
}

@Component({ selector: 'mifosx-operations-dashboard', standalone: true, template: '' })
class OperationsStubComponent {}

describe('DashboardComponent', () => {
  let fixture: ComponentFixture<DashboardComponent>;
  let queryParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  const rbacEnabled = environment.productionModeEnableRBAC;

  async function create(permissions: string[] = [], rbac = rbacEnabled): Promise<void> {
    environment.productionModeEnableRBAC = rbac;
    queryParams = new BehaviorSubject(convertToParamMap({}));
    await TestBed.configureTestingModule({
      imports: [
        DashboardComponent,
        RouterTestingModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        { provide: SettingsService, useValue: { server: 'synthetic', tenantIdentifier: 'default' } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ offices: [], products: [], clientGroups: [] }),
            queryParamMap: queryParams
          }
        },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions }) }
        },
        {
          provide: TasksService,
          useValue: {
            getEnrollmentCases: () => of({ totalFilteredRecords: 0, pageItems: [] }),
            getGroupedClientsData: () => of({ pageItems: [] }),
            getAllLoansToBeApproved: () => of({ pageItems: [] }),
            getAllSavingsToBeApproved: () => of({ pageItems: [] })
          }
        }
      ]
    })
      .overrideComponent(DashboardComponent, {
        remove: { imports: [
            DashboardEngineComponent,
            OperationsDashboardComponent
          ] },
        add: { imports: [
            DashboardEngineStubComponent,
            OperationsStubComponent
          ] }
      })
      .compileComponents();

    fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
  }

  const tabLabels = () =>
    Array.from(fixture.nativeElement.querySelectorAll('[role="tab"]')).map((tab: HTMLElement) =>
      tab.textContent?.trim()
    );

  /** Selecting a tab updates the bound signal after the click, so settle a second change-detection pass. */
  async function selectTab(index: number) {
    fixture.nativeElement.querySelectorAll('[role="tab"]')[index].click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => TestBed.resetTestingModule());

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacEnabled;
  });

  it('shows the dashboard tabs and hides Origination without loan read permission', async () => {
    await create([], true);

    expect(tabLabels()).toEqual([
      'labels.heading.Dashboard',
      'labels.heading.Onboarding Board',
      'commercialPipeline.tab',
      'operations.title'
    ]);
    expect(fixture.nativeElement.querySelector('mifosx-origination-dashboard')).toBeNull();
  });

  it('adds the Origination tab for READ_LOAN without requesting data until it is selected', async () => {
    await create(['READ_LOAN'], true);

    expect(tabLabels()).toEqual([
      'labels.heading.Dashboard',
      'labels.heading.Onboarding Board',
      'commercialPipeline.tab',
      'operations.title',
      'creditOrigination.dashboard.tab'
    ]);
    expect(fixture.nativeElement.querySelector('mifosx-origination-dashboard')).toBeNull();
  });

  it('keeps analytics as the landing view and does not load Operations until it is selected', async () => {
    await create();
    const tabs = fixture.nativeElement.querySelectorAll('[role="tab"]');

    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(fixture.nativeElement.querySelector('mifosx-analytics-dashboard')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('mifosx-operations-dashboard')).toBeNull();
    expect(fixture.nativeElement.querySelector('mifosx-onboarding-board')).toBeNull();

    await selectTab(1);
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(fixture.nativeElement.querySelector('mifosx-onboarding-board')).toBeTruthy();

    await selectTab(3);
    expect(tabs[3].getAttribute('aria-selected')).toBe('true');
    expect(fixture.nativeElement.querySelector('mifosx-operations-dashboard')).toBeTruthy();
  });

  it.each([
    { origination: 'without', permissions: [] as string[] },
    { origination: 'with', permissions: ['READ_LOAN'] }
  ])(
    'opens the Operations tab for a task link from a board $origination the Origination tab',
    async ({ permissions }) => {
      await create(permissions, true);
      queryParams.next(convertToParamMap({ operationsTask: 'loan:1:approval' }));
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelectorAll('[role="tab"]')[3].getAttribute('aria-selected')).toBe('true');
      expect(fixture.nativeElement.querySelector('mifosx-operations-dashboard')).toBeTruthy();
    }
  );

  it('clears the task link when leaving Operations so the same link opens it again', async () => {
    await create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(() => {
      queryParams.next(convertToParamMap({}));
      return Promise.resolve(true);
    });
    const tabs = fixture.nativeElement.querySelectorAll('[role="tab"]');
    const link = convertToParamMap({ operationsTask: 'loan:1:approval' });

    await selectTab(1);
    expect(navigate).not.toHaveBeenCalled();

    queryParams.next(link);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(tabs[3].getAttribute('aria-selected')).toBe('true');

    await selectTab(1);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { operationsTask: null }, queryParamsHandling: 'merge', replaceUrl: true })
    );
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');

    queryParams.next(link);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(tabs[3].getAttribute('aria-selected')).toBe('true');
  });

  it('restores the existing dashboard content when switching back', async () => {
    await create();
    const tabs = fixture.nativeElement.querySelectorAll('[role="tab"]');
    await selectTab(1);
    await selectTab(0);

    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(fixture.nativeElement.querySelector('mifosx-analytics-dashboard')).toBeTruthy();
  });
});
