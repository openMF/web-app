/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CdkStepper } from '@angular/cdk/stepper';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideNativeDateAdapter } from '@angular/material/core';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faArrowRight } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { NEVER, Subject } from 'rxjs';
import { beforeEach, describe, expect, it } from '@jest/globals';

import { Dates } from 'app/core/utils/dates';
import { ReportParameter } from 'app/reports/common-models/report-parameter.model';
import { ReportsService } from 'app/reports/reports.service';
import { SettingsService } from 'app/settings/settings.service';
import { EditSmsCampaignStepComponent } from './edit-sms-campaign-step.component';

/** Shows the step the way Edit SMS Campaign does, so an OnPush step that is not marked stays as it was. */
@Component({
  template: `<mifosx-edit-sms-campaign-step
    [smsCampaignTemplate]="template"
    [smsCampaign]="campaign"
  ></mifosx-edit-sms-campaign-step>`,
  imports: [EditSmsCampaignStepComponent]
})
class HostComponent {
  template = {
    triggerTypeOptions: [{ id: 1, value: 'Direct' }],
    smsProviderOptions: [] as any[],
    businessRulesOptions: [{ reportId: 1, reportName: 'Active Clients' }]
  };
  campaign = {
    campaignName: 'New year offer',
    triggerType: { id: 1 },
    runReportId: 1,
    reportName: 'Active Clients',
    paramValue: '{"officeId":"7","reportName":"Active Clients"}'
  };
}

describe('EditSmsCampaignStepComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let parameters: Subject<ReportParameter[]>;
  let options: Subject<any[]>;

  /** The Office parameter as the report API sends it. */
  const office = (displayType: string) =>
    new ReportParameter([
      'officeId',
      'officeId',
      'Office',
      displayType,
      'number',
      '0',
      null,
      null,
      null
    ]);

  const field = (): HTMLElement =>
    fixture.nativeElement.querySelector('mifosx-edit-business-rule-parameters mat-form-field');

  beforeEach(async () => {
    parameters = new Subject();
    options = new Subject();
    TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideNativeDateAdapter(),
        { provide: CdkStepper, useValue: {} },
        { provide: Dates, useValue: {} },
        { provide: SettingsService, useValue: { businessDate: new Date(2026, 9, 15) } },
        {
          provide: ReportsService,
          useValue: {
            getReportParams: () => parameters,
            getSelectOptions: () => options,
            getRunReportData: () => NEVER
          }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faArrowLeft, faArrowRight);
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    // The form fields mark the step while they render, so let that settle before the answers arrive.
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('shows the saved parameters as soon as they are loaded', () => {
    expect(field()).toBeNull();

    parameters.next([office('text')]);
    fixture.detectChanges();

    expect(field().querySelector('mat-label').textContent).toContain('Office');
    expect(field().querySelector('input').value).toBe('7');
  });

  it('shows the saved option as soon as the options are loaded', async () => {
    parameters.next([office('select')]);
    fixture.detectChanges();
    options.next([{ id: '7', name: 'East Branch' }]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(field().textContent).toContain('East Branch');
  });
});
