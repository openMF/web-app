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
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject, of } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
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

  beforeEach(async () => {
    queryParams = new BehaviorSubject(convertToParamMap({}));
    await TestBed.configureTestingModule({
      imports: [
        DashboardComponent,
        RouterTestingModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ offices: [], products: [], clientGroups: [] }),
            queryParamMap: queryParams
          }
        },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: [] as string[] }) }
        },
        {
          provide: TasksService,
          useValue: {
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
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacEnabled;
  });

  it('shows all dashboard tabs even when the user has no onboarding read permissions', () => {
    environment.productionModeEnableRBAC = true;
    const tabLabels = Array.from(fixture.nativeElement.querySelectorAll('[role="tab"]')).map((tab: HTMLElement) =>
      tab.textContent?.trim()
    );

    expect(tabLabels).toEqual([
      'labels.heading.Dashboard',
      'labels.heading.Onboarding Board',
      'commercialPipeline.tab',
      'operations.title'
    ]);
  });

  /** Selecting a tab updates the bound signal after the click, so settle a second change-detection pass. */
  async function selectTab(index: number) {
    fixture.nativeElement.querySelectorAll('[role="tab"]')[index].click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('keeps analytics as the landing view and does not load Operations until it is selected', async () => {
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

  it('opens the Operations tab for a task link from a board', async () => {
    queryParams.next(convertToParamMap({ operationsTask: 'loan:1:approval' }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('[role="tab"]')[3].getAttribute('aria-selected')).toBe('true');
    expect(fixture.nativeElement.querySelector('mifosx-operations-dashboard')).toBeTruthy();
  });

  it('restores the existing dashboard content when switching back', async () => {
    const tabs = fixture.nativeElement.querySelectorAll('[role="tab"]');
    await selectTab(1);
    await selectTab(0);

    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(fixture.nativeElement.querySelector('mifosx-analytics-dashboard')).toBeTruthy();
  });
});
