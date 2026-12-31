/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { CdkStepper } from '@angular/cdk/stepper';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideNativeDateAdapter } from '@angular/material/core';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faArrowRight } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { beforeEach, describe, expect, it } from '@jest/globals';

import { Dates } from 'app/core/utils/dates';
import { ReportParameter } from 'app/reports/common-models/report-parameter.model';
import { ReportsService } from 'app/reports/reports.service';
import { SettingsService } from 'app/settings/settings.service';
import { SmsCampaignStepComponent } from './sms-campaign-step.component';

/** Shows the step the way Create SMS Campaign does, so an OnPush step that is not marked stays as it was. */
@Component({
  template: `<mifosx-sms-campaign-step [smsCampaignTemplate]="template"></mifosx-sms-campaign-step>`,
  imports: [SmsCampaignStepComponent]
})
class HostComponent {
  template = {
    triggerTypeOptions: [{ id: 1, value: 'Direct' }],
    smsProviderOptions: [] as any[],
    businessRulesOptions: [
      { reportId: 1, reportName: 'Active Clients', reportSubType: null as string },
      { reportId: 2, reportName: 'Loan Rejected', reportSubType: null as string }
    ]
  };
}

describe('SmsCampaignStepComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let requests: Record<string, Subject<any[]>>;

  /** Parameter as the report API sends it. */
  const parameter = (name: string, label: string, displayType = 'text', parent: string = null) =>
    new ReportParameter([
      name,
      name,
      label,
      displayType,
      'number',
      '0',
      null,
      null,
      parent
    ]);

  const request = (name: string) => (requests[name] ??= new Subject<any[]>());

  const step = (): SmsCampaignStepComponent =>
    fixture.debugElement.query(By.directive(SmsCampaignStepComponent)).componentInstance;

  const selectBusinessRule = (reportId: number) => {
    step().smsCampaignDetailsForm.get('runReportId').setValue(reportId);
    fixture.debugElement
      .query(By.directive(SmsCampaignStepComponent))
      .query(By.css('input'))
      .triggerEventHandler('blur');
    fixture.detectChanges();
  };

  const answer = (name: string, response: any[]) => {
    request(name).next(response);
    fixture.detectChanges();
  };

  const fields = () =>
    Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll('mifosx-business-rule-parameters mat-form-field mat-label')
    ).map((label) => label.textContent.trim());

  beforeEach(() => {
    requests = {};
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
        { provide: ReportsService, useValue: { getReportParams: request, getSelectOptions: request } }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faArrowLeft, faArrowRight);
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    step().smsCampaignDetailsForm.get('triggerType').setValue(1);
  });

  it('shows the parameters as soon as they are loaded', () => {
    selectBusinessRule(1);
    expect(fields()).toEqual([]);

    answer('Active Clients', [
      parameter('officeId', 'Office'),
      parameter('loanOfficerId', 'Loan Officer')
    ]);

    expect(fields()).toEqual([
      'Office',
      'Loan Officer'
    ]);
  });

  it('ignores a late answer for the business rule that was selected before', () => {
    selectBusinessRule(1);
    selectBusinessRule(2);
    answer('Loan Rejected', [parameter('loanId', 'Loan')]);
    answer('Active Clients', [parameter('officeId', 'Office')]);

    expect(fields()).toEqual(['Loan']);
  });

  it('shows the parameters of another business rule after one with dependent parameters', () => {
    selectBusinessRule(1);
    answer('Active Clients', [
      parameter('officeId', 'Office'),
      parameter('loanOfficerId', 'Loan Officer', 'text', 'officeId')
    ]);
    selectBusinessRule(2);

    answer('Loan Rejected', [parameter('loanId', 'Loan')]);

    expect(fields()).toEqual(['Loan']);
  });
});
