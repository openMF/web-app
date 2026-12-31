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
import { CommercialPanelComponent } from './commercial-panel/commercial-panel.component';
import { DashboardEngineComponent } from 'app/analytics/dashboard-engine/dashboard-engine.component';
import { FilesRetentionComponent } from './files-retention/files-retention.component';
import { OnboardingBoardComponent } from './onboarding-board/onboarding-board.component';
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

@Component({ selector: 'mifosx-files-retention', standalone: true, template: '' })
class FilesRetentionStubComponent {
  @Input() offices: any[];
}

@Component({ selector: 'mifosx-commercial-panel', standalone: true, template: '' })
class CommercialPanelStubComponent {
  @Input() offices: any[];
  @Input() products: any[];
}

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
            getAllSavingsToBeApproved: () => of({ pageItems: [] })
          }
        }
      ]
    })
      .overrideComponent(DashboardComponent, {
        remove: { imports: [
            DashboardEngineComponent,
            CommercialPanelComponent
          ] },
        add: { imports: [
            DashboardEngineStubComponent,
            CommercialPanelStubComponent
          ] }
      })
      .overrideComponent(OnboardingBoardComponent, {
        remove: { imports: [
            OperationsDashboardComponent,
            FilesRetentionComponent
          ] },
        add: { imports: [
            OperationsStubComponent,
            FilesRetentionStubComponent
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
      'commercialPipeline.tab'
    ]);
    expect(fixture.nativeElement.querySelector('mifosx-origination-dashboard')).toBeNull();
  });

  it('adds the Origination tab for READ_LOAN without requesting data until it is selected', async () => {
    await create(['READ_LOAN'], true);

    expect(tabLabels()).toEqual([
      'labels.heading.Dashboard',
      'labels.heading.Onboarding Board',
      'commercialPipeline.tab',
      'creditOrigination.dashboard.tab'
    ]);
    expect(fixture.nativeElement.querySelector('mifosx-origination-dashboard')).toBeNull();
  });

  it('keeps analytics as the landing view and loads only one Financial Panel inside Onboarding Board', async () => {
    await create();
    const tabs = fixture.nativeElement.querySelectorAll('[role="tab"]');

    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(fixture.nativeElement.querySelector('mifosx-analytics-dashboard')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('mifosx-operations-dashboard')).toBeNull();
    expect(fixture.nativeElement.querySelector('mifosx-onboarding-board')).toBeNull();

    await selectTab(1);
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(fixture.nativeElement.querySelector('mifosx-onboarding-board')).toBeTruthy();

    expect(fixture.nativeElement.querySelectorAll('mifosx-onboarding-board mifosx-operations-dashboard')).toHaveLength(
      1
    );
    expect(fixture.nativeElement.querySelector('mifosx-onboarding-tasks')).toBeNull();

    await selectTab(2);
    expect(tabs[2].getAttribute('aria-selected')).toBe('true');
    expect(fixture.nativeElement.querySelector('mifosx-commercial-panel')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('mifosx-operations-dashboard')).toBeNull();
  });

  it.each([
    { origination: 'without', permissions: [] as string[] },
    { origination: 'with', permissions: ['READ_LOAN'] }
  ])(
    'opens Onboarding Board for a task link from a board $origination the Origination tab',
    async ({ permissions }) => {
      await create(permissions, true);
      queryParams.next(convertToParamMap({ operationsTask: 'loan:1:approval' }));
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelectorAll('[role="tab"]')[1].getAttribute('aria-selected')).toBe('true');
      expect(fixture.nativeElement.querySelector('mifosx-operations-dashboard')).toBeTruthy();
    }
  );

  it('clears the task link when leaving Onboarding Board so the same link opens it again', async () => {
    await create();
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(() => {
      queryParams.next(convertToParamMap({}));
      return Promise.resolve(true);
    });
    const tabs = fixture.nativeElement.querySelectorAll('[role="tab"]');
    const link = convertToParamMap({ operationsTask: 'loan:1:approval' });

    await selectTab(2);
    expect(navigate).not.toHaveBeenCalled();

    queryParams.next(link);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');

    await selectTab(2);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { operationsTask: null }, queryParamsHandling: 'merge', replaceUrl: true })
    );
    expect(tabs[2].getAttribute('aria-selected')).toBe('true');

    queryParams.next(link);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
  });

  it('restores the existing dashboard content when switching back', async () => {
    await create();
    const tabs = fixture.nativeElement.querySelectorAll('[role="tab"]');
    await selectTab(1);
    await selectTab(0);

    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(fixture.nativeElement.querySelector('mifosx-analytics-dashboard')).toBeTruthy();
  });

  it('opens Files and Retention from its link, and drops the link with the tab', async () => {
    await create(
      [
        'READ_FINANCIAL_PANEL',
        'READ_LOAN'
      ],
      true
    );
    const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockImplementation((_commands, extras) => {
      queryParams.next(convertToParamMap({ financialPanel: extras?.queryParams?.['financialPanel'] ?? undefined }));
      return Promise.resolve(true);
    });
    const tabs = fixture.nativeElement.querySelectorAll('[role="tab"]');
    const panel = () => fixture.nativeElement.querySelector('.files-retention-panel');

    queryParams.next(convertToParamMap({ financialPanel: 'files' }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    expect(panel().classList).toContain('mat-expanded');
    expect(fixture.nativeElement.querySelectorAll('mifosx-files-retention')).toHaveLength(1);
    expect(navigate).not.toHaveBeenCalled();

    await selectTab(2);
    expect(navigate).toHaveBeenCalledWith(
      [],
      expect.objectContaining({ queryParams: { operationsTask: null, financialPanel: null }, replaceUrl: true })
    );

    await selectTab(1);
    expect(panel().classList).not.toContain('mat-expanded');
    panel().querySelector('mat-expansion-panel-header').click();
    fixture.detectChanges();
    expect(navigate).toHaveBeenLastCalledWith(
      [],
      expect.objectContaining({ queryParams: { financialPanel: 'files' } })
    );
  });
});
