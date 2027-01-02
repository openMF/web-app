/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faEdit, faPlus, faTrash } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { config, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { SystemService } from 'app/system/system.service';
import { CreateReportComponent } from './create-report/create-report.component';
import { EditReportComponent } from './edit-report/edit-report.component';

/** The Report Parameters table works the same way on Create Report and Edit Report. */
describe.each<[
    string,
    Type<CreateReportComponent | EditReportComponent>
  ]>([
  [
    'CreateReportComponent',
    CreateReportComponent
  ],
  [
    'EditReportComponent',
    EditReportComponent
  ]
])('Report Parameters table of %s', (_name, componentType) => {
  let fixture: ComponentFixture<CreateReportComponent | EditReportComponent>;
  let dialogOpen: jest.Mock;
  let saveReport: jest.Mock;

  const allowedParameters = [
    { id: 1, parameterName: 'officeIdSelectOne' },
    { id: 2, parameterName: 'loanOfficerIdSelectAll' },
    { id: 3, parameterName: 'currencyIdSelectAll' }
  ];

  const closeDialogWith = (response: any) =>
    dialogOpen.mockReturnValueOnce({ afterClosed: () => of(response) } as never);

  const addParameter = (parameterName: number, reportParameterName: string) => {
    closeDialogWith({ parameterName, reportParameterName });
    fixture.componentInstance.addReportParameter();
    fixture.detectChanges();
  };

  /** The names passed to the report engine, in the order shown. */
  const shownNames = () =>
    Array.from<HTMLElement>(fixture.nativeElement.querySelectorAll('td.mat-column-parameterNamePassed')).map((cell) =>
      cell.textContent.trim()
    );

  beforeEach(() => {
    dialogOpen = jest.fn();
    saveReport = jest.fn();
    const report = {
      id: 5,
      reportName: 'My loans',
      reportType: 'Table',
      reportSql: 'select 1',
      coreReport: false,
      reportParameters: [] as any[],
      allowedParameters
    };
    const reportTemplate = {
      allowedParameters,
      allowedReportTypes: ['Table'],
      allowedReportSubTypes: ['Bar']
    };
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { data: of({ report, reportTemplate }) } },
        { provide: SystemService, useValue: { createReport: saveReport, updateReport: saveReport } },
        { provide: PendingApprovalService, useValue: { handle: jest.fn() } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['ALL_FUNCTIONS'] }) } }
      ]
    });
    TestBed.overrideProvider(MatDialog, { useValue: { open: dialogOpen } });
    TestBed.inject(FaIconLibrary).addIcons(faEdit, faPlus, faTrash);
    fixture = TestBed.createComponent<CreateReportComponent | EditReportComponent>(componentType);
    fixture.detectChanges();
  });

  it('sorts by the name passed to the report engine, also when a parameter is added', () => {
    addParameter(1, 'branch');
    addParameter(2, 'officer');
    fixture.nativeElement.querySelector('th.mat-column-parameterNamePassed').click();
    fixture.detectChanges();
    addParameter(3, 'alpha');

    expect(shownNames()).toEqual([
      'alpha',
      'branch',
      'officer'
    ]);
    // Sorting only changes what is shown, not the order that is saved.
    expect(
      fixture.componentInstance.reportParametersData.map((parameter: any) => parameter.reportParameterName)
    ).toEqual([
      'branch',
      'officer',
      'alpha'
    ]);
  });

  it('counts the added parameters in the paginator', async () => {
    addParameter(1, 'branch');
    addParameter(2, 'officer');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.mat-mdc-paginator-range-label').textContent).toContain('of 2');
  });

  it('changes nothing when a parameter dialog is closed with Escape', async () => {
    // RxJS reports errors of a subscriber later, so they do not reach the test by themselves.
    const onUnhandledError = jest.fn();
    config.onUnhandledError = onUnhandledError;
    addParameter(1, 'branch');

    closeDialogWith(undefined);
    fixture.componentInstance.addReportParameter();
    closeDialogWith(undefined);
    fixture.componentInstance.editReportParameter(fixture.componentInstance.reportParametersData[0]);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    config.onUnhandledError = null;

    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(shownNames()).toEqual(['branch']);
  });

  it('keeps the parameter names on the page when the report is not saved', async () => {
    config.onUnhandledError = jest.fn();
    saveReport.mockReturnValue(throwError(() => new Error('400')) as never);
    addParameter(1, 'branch');
    addParameter(2, 'officer');

    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    config.onUnhandledError = null;

    const shownParameters = Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll('td.mat-column-parameterName')
    ).map((cell) => cell.textContent.trim());
    expect(shownParameters).toEqual([
      'officeIdSelectOne',
      'loanOfficerIdSelectAll'
    ]);
    // Fineract gets the parameters without their names.
    const sent: any = saveReport.mock.lastCall.at(-1);
    expect(JSON.parse(JSON.stringify(sent.reportParameters))).toEqual([
      { id: '', parameterId: 1, reportParameterName: 'branch' },
      { id: '', parameterId: 2, reportParameterName: 'officer' }
    ]);
  });
});
