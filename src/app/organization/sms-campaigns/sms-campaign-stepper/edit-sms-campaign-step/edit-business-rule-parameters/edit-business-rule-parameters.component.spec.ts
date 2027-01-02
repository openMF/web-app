/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { CdkStepper } from '@angular/cdk/stepper';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideNativeDateAdapter } from '@angular/material/core';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faArrowRight } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { of } from 'rxjs';

import { Dates } from 'app/core/utils/dates';
import { ReportParameter } from 'app/reports/common-models/report-parameter.model';
import { ReportsService } from 'app/reports/reports.service';
import { SettingsService } from 'app/settings/settings.service';
import { EditBusinessRuleParametersComponent } from './edit-business-rule-parameters.component';

describe('EditBusinessRuleParametersComponent', () => {
  let component: EditBusinessRuleParametersComponent;
  let getSelectOptions: ReturnType<typeof jest.fn>;
  let getRunReportData: ReturnType<typeof jest.fn>;
  let formatDate: ReturnType<typeof jest.fn>;

  const makeParam = (name: string, variable: string, displayType: string) =>
    new ReportParameter([
      name,
      variable,
      name,
      displayType,
      'string',
      '0',
      null,
      null,
      null
    ]);

  beforeEach(() => {
    getSelectOptions = jest.fn(() => of([]));
    getRunReportData = jest.fn(() => of({ columnHeaders: [{ columnName: 'client_id' }] }));
    formatDate = jest.fn((value: string) => `formatted:${value}`);

    TestBed.configureTestingModule({
      imports: [
        EditBusinessRuleParametersComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNoopAnimations(),
        provideNativeDateAdapter(),
        { provide: CdkStepper, useValue: {} },
        { provide: Dates, useValue: { formatDate } },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2026, 9, 15), dateFormat: 'dd MMMM yyyy' }
        },
        {
          provide: ReportsService,
          useValue: { getSelectOptions, getRunReportData }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faArrowLeft, faArrowRight);

    const fixture = TestBed.createComponent(EditBusinessRuleParametersComponent);
    component = fixture.componentInstance;
  });

  it('parses valid paramValue, maps known keys, and preserves reportName without mutation', () => {
    const emitSpy = jest.spyOn(component.templateParameters, 'emit');
    component.paramData = [makeParam('R_officeId', 'officeId', 'text')];
    component.smsCampaign = {
      paramValue: JSON.stringify({ officeId: '7', unknownKey: 'ignored', reportName: 'Active Clients' })
    };

    component.ngOnChanges();

    expect(component.ReportForm.get('R_officeId').value).toBe('7');
    expect(component.paramValue.reportName).toBe('Active Clients');
    expect(getRunReportData).toHaveBeenCalledWith('Active Clients', { R_officeId: '7' });
    expect(emitSpy).toHaveBeenCalledWith([{ columnName: 'client_id' }]);
  });

  it.each([
    undefined,
    '',
    '{malformed',
    '[1,2]',
    'null'
  ])('handles invalid paramValue %p safely without throwing', (badValue) => {
    const emitSpy = jest.spyOn(component.templateParameters, 'emit');
    component.paramData = [makeParam('R_officeId', 'officeId', 'text')];
    component.smsCampaign = { paramValue: badValue };

    expect(() => component.ngOnChanges()).not.toThrow();
    expect(component.paramValue).toEqual({});
    expect(getRunReportData).not.toHaveBeenCalled();
    expect(emitSpy).toHaveBeenCalledWith(null);
    expect(component.ReportForm.disabled).toBe(true);
  });

  it('does not throw when text, date, or select param values are null or missing', () => {
    getSelectOptions.mockReturnValue(of([{ id: '1', name: 'Head Office' }]));
    component.paramData = [
      makeParam('R_note', 'note', 'text'),
      makeParam('R_date', 'date', 'date'),
      makeParam('R_officeId', 'officeId', 'select')
    ];
    component.smsCampaign = {
      paramValue: JSON.stringify({ note: null, reportName: 'Active Clients' })
    };

    expect(() => component.ngOnChanges()).not.toThrow();
    expect(component.ReportForm.get('R_note').value).toBe('');
    expect(component.ReportForm.get('R_date').value).toBe('');
    expect(component.ReportForm.get('R_officeId').value).toBe('');
    expect(formatDate).not.toHaveBeenCalled();
  });

  it('leaves select control unset when the saved option id is absent from fetched options', () => {
    getSelectOptions.mockReturnValue(of([{ id: '1', name: 'Head Office' }]));
    component.paramData = [makeParam('R_officeId', 'officeId', 'select')];
    component.smsCampaign = {
      paramValue: JSON.stringify({ officeId: '999', reportName: 'Active Clients' })
    };

    expect(() => component.ngOnChanges()).not.toThrow();
    expect(component.ReportForm.get('R_officeId').value).toBe('');
  });
});
