/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, fakeAsync, flush, TestBed } from '@angular/core/testing';
import { DatePipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faDownload, faFileExport, faFilter, faPlay } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import * as ExcelJS from 'exceljs';
import { BehaviorSubject, config, of, Subject } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { ReportParameter } from '../common-models/report-parameter.model';

import { AlertService } from 'app/core/alert/alert.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { ReportsService } from '../reports.service';
import { RunReportComponent } from './run-report.component';

jest.mock('exceljs', () => ({
  Workbook: jest.fn()
}));

describe('RunReportComponent report output formats', () => {
  let component: RunReportComponent;
  let fixture: ComponentFixture<RunReportComponent>;
  let route: any;

  beforeEach(async () => {
    route = {
      snapshot: { params: { name: 'Client Details' } },
      queryParams: new BehaviorSubject({ type: 'Pentaho', id: 1 }),
      data: new BehaviorSubject({ reportParameters: [], configurations: { globalConfiguration: [] } })
    };
    await TestBed.configureTestingModule({
      imports: [
        RunReportComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: route
        },
        {
          provide: ReportsService,
          useValue: {
            getPentahoParams: jest.fn(() => of([])),
            getBirtParams: jest.fn(() => of([])),
            getSelectOptions: jest.fn(() => of([]))
          }
        },
        {
          provide: SettingsService,
          useValue: {
            language: { code: 'en' },
            dateFormat: 'dd MMMM yyyy',
            maxAllowedDate: new Date(2026, 0, 1)
          }
        },
        { provide: AlertService, useValue: { alert: jest.fn() } },
        { provide: TranslateService, useValue: { instant: jest.fn((key: string) => key) } },
        DatePipe,
        Dates
      ]
    })
      .overrideComponent(RunReportComponent, { set: { template: '' } })
      .compileComponents();

    fixture = TestBed.createComponent(RunReportComponent);
    component = fixture.componentInstance;
  });

  it('includes XML with the existing BIRT and Pentaho output formats', () => {
    expect(component.outputTypeOptions.map((option) => option.value)).toEqual([
      'PDF',
      'HTML',
      'XLS',
      'XLSX',
      'CSV',
      'XML'
    ]);
  });

  it('serializes XML selection as output-type=XML', () => {
    component.setOutputType('XML');

    expect(component.reportForm.get('outputType')?.value).toBe('XML');
    expect(component.formatUserResponse(component.reportForm.value)).toEqual({ 'output-type': 'XML' });
  });

  function openClientReport(name = 'Captacion - CARATULA TU CUENTA GARANTIZADA', type = 'BIRT'): ReportParameter {
    const parameter = new ReportParameter([
      'DefaultClient',
      'clientId',
      'Client',
      'none',
      'number',
      -1,
      '',
      '',
      null
    ]);
    route.snapshot.params.name = name;
    route.queryParams.next({ type, id: 206 });
    route.data.next({ reportParameters: [parameter], configurations: { globalConfiguration: [] } });
    return parameter;
  }

  it('exposes DefaultClient without changing the resolver data or database definition', () => {
    const original = openClientReport();
    expect(original.displayType).toBe('none');
    expect(original.label).toBe('Client');
    expect(component.paramData[0].displayType).toBe('text');
    component.reportForm.get('DefaultClient')?.setValue('6086');
    expect(component.formatUserResponse(component.reportForm.value)).toEqual({
      R_clientId: '6086',
      'output-type': 'PDF'
    });
    expect(component.outputTypeOptions.map((option) => option.value)).toEqual(['PDF']);
  });

  it('retains the client key when the BIRT mapping uses another name', () => {
    const mappings = new Subject<any[]>();
    const service = TestBed.inject(ReportsService);
    (service.getBirtParams as jest.Mock).mockReturnValueOnce(mappings);
    openClientReport();
    mappings.next([{ parameterName: 'DefaultClient', reportParameterName: 'otherClient' }]);
    component.reportForm.get('DefaultClient')?.setValue('6086');
    expect(component.formatUserResponse(component.reportForm.value).R_clientId).toBe('6086');
    expect(component.paramData[0].pentahoName).toBe('R_clientId');
  });

  it('keeps late mappings attached to their original report after route reuse', () => {
    const older = new Subject<any[]>();
    const current = new Subject<any[]>();
    const service = TestBed.inject(ReportsService);
    (service.getBirtParams as jest.Mock).mockReturnValueOnce(older).mockReturnValueOnce(current);
    openClientReport();
    const previousParameter = component.paramData[0];
    const office = new ReportParameter([
      'Office',
      'officeId',
      'Office',
      'text',
      'number',
      '',
      '',
      '',
      null
    ]);
    route.snapshot.params.name = 'Office Report';
    route.queryParams.next({ type: 'BIRT', id: 207 });
    route.data.next({ reportParameters: [office], configurations: { globalConfiguration: [] } });
    current.next([{ parameterName: 'Office', reportParameterName: 'currentOffice' }]);
    older.next([{ parameterName: 'DefaultClient', reportParameterName: 'olderClient' }]);
    expect(component.paramData[0].pentahoName).toBe('R_currentOffice');
    expect(previousParameter.pentahoName).toBe('R_clientId');
  });

  it.each([
    '0',
    '-1',
    '1.5',
    'abc',
    '   ',
    '000'
  ])('rejects invalid client identifier %s', (value) => {
    openClientReport();
    component.reportForm.get('DefaultClient')?.setValue(value);
    component.run();
    expect(component.reportForm.invalid).toBe(true);
    expect(component.isCollapsed).toBe(false);
  });

  it('accepts positive integer input and enforces PDF at submission', () => {
    openClientReport();
    component.reportForm.get('DefaultClient')?.setValue('0006086');
    component.setOutputType('XLS');
    expect(component.reportForm.get('outputType')?.value).toBe('PDF');
    component.reportForm.get('outputType')?.setValue('XLS');
    component.run();
    expect(component.dataObject.formData['output-type']).toBe('PDF');
    expect(component.dataObject.formData.R_clientId).toBe('0006086');
  });

  it.each([
    [
      'Tabla de Amortización Personal back to back',
      'Table'
    ],
    [
      'Tabla de Amortización Personal back to back',
      'Pentaho'
    ]
  ])('preserves hidden parameters for %s (%s)', (name, type) => {
    openClientReport(name, type);
    expect(component.paramData[0].displayType).toBe('none');
    expect(component.isClientReport()).toBe(false);
  });

  it('keeps the regular output options for BIRT reports without a client parameter', () => {
    route.snapshot.params.name = 'Tabla de Amortización Personal back to back';
    route.queryParams.next({ type: 'BIRT', id: 206 });
    route.data.next({ reportParameters: [], configurations: { globalConfiguration: [] } });

    expect(component.isClientReport()).toBe(false);
    expect(component.reportForm.get('DefaultClient')).toBeNull();
    expect(component.outputTypeOptions.map((option) => option.value)).toContain('XLSX');
  });

  it('restores the form and retains a client error when Angular reattaches the control', async () => {
    openClientReport();
    const control = component.reportForm.get('DefaultClient');
    control?.setValue('999999');
    component.run();
    await component.handleBirtError(
      new HttpErrorResponse({
        status: 400,
        error: {
          errors: [{ userMessageGlobalisationCode: 'error.msg.birt.client.not.found' }]
        }
      })
    );
    expect(component.isCollapsed).toBe(false);
    expect(component.hideBirt).toBe(true);
    control?.updateValueAndValidity({ emitEvent: false });
    expect(control?.hasError('birtValidation')).toBe(true);
    expect(control?.touched).toBe(true);
    expect(component.clientReportError).toBe('reports.client.notFound');
    control?.setValue('6086');
    expect(control?.valid).toBe(true);
    expect(component.clientReportError).toBeNull();
  });

  it('does not label an authorization failure as an invalid client', async () => {
    openClientReport();
    component.reportForm.get('DefaultClient')?.setValue('6086');
    await component.handleBirtError(
      new HttpErrorResponse({
        status: 403,
        error: {
          errors: [{ userMessageGlobalisationCode: 'error.msg.birt.client.not.found' }]
        }
      })
    );
    expect(component.clientReportError).toBeNull();
    expect(component.reportForm.get('DefaultClient')?.hasError('birtValidation')).toBe(false);
  });

  it('decodes validation errors delivered as an ArrayBuffer by the report endpoint', async () => {
    openClientReport();
    component.reportForm.get('DefaultClient')?.setValue('6089');
    const error = new TextEncoder().encode(
      JSON.stringify({
        errors: [{ userMessageGlobalisationCode: 'error.msg.birt.client.no.loans' }]
      })
    ).buffer;
    await component.handleBirtError(new HttpErrorResponse({ status: 400, error }));
    expect(component.clientReportError).toBe('reports.client.noLoans');
    expect(component.reportForm.get('DefaultClient')?.hasError('birtValidation')).toBe(true);
  });

  it('writes amounts as number cells in Run and Download Report', async () => {
    const columns = [
      'account',
      'debit'
    ];
    const rows: any[][] = [];
    (ExcelJS.Workbook as unknown as jest.Mock).mockImplementationOnce(() => ({
      addWorksheet: () => ({ addRow: (row: any[]) => rows.push(row) }),
      xlsx: { writeBuffer: async () => new ArrayBuffer(0) }
    }));
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: () => 'blob:report' });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

    try {
      // Trial Balance Table rows as Fineract returns them: the amounts are numbers.
      const reportRow = (...row: any[]) => ({ row });
      await component.exportToXLS(
        'Trial Balance Table',
        [
          reportRow('Vault', -780),
          reportRow('=cmd', 175)
        ],
        columns
      );

      expect(rows).toEqual([
        [
          'account',
          'debit'
        ],
        [
          'Vault',
          -780
        ],
        [
          "'=cmd",
          175
        ]
      ]);
    } finally {
      click.mockRestore();
    }
  });
});

describe('RunReportComponent Run and Download Report', () => {
  let fixture: ComponentFixture<RunReportComponent>;
  let reportData: Subject<any>;

  beforeEach(async () => {
    reportData = new Subject<any>();
    await TestBed.configureTestingModule({
      imports: [
        RunReportComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { params: { name: 'Trial Balance Table' } },
            queryParams: new BehaviorSubject({ type: 'Table', id: 193 }),
            data: new BehaviorSubject({ reportParameters: [], configurations: { globalConfiguration: [] } })
          }
        },
        {
          provide: ReportsService,
          useValue: { getRunReportData: jest.fn(() => reportData) }
        },
        {
          provide: SettingsService,
          useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy', maxAllowedDate: new Date(2026, 0, 1) }
        },
        { provide: AlertService, useValue: { alert: jest.fn() } },
        DatePipe,
        Dates
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIcons(faDownload, faFileExport, faFilter, faPlay);
    fixture = TestBed.createComponent(RunReportComponent);
    fixture.detectChanges();
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  /** Run and Download Report, then Run Report. */
  function runButtons(): HTMLButtonElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('.card-foot button.btn-outline, .card-foot #runreport'));
  }

  /** Clicks Run and Download Report and checks that both run buttons are off while the report runs. */
  function runAndDownload() {
    runButtons()[0].click();
    fixture.detectChanges();
    expect(runButtons().map((button) => button.disabled)).toEqual([
      true,
      true
    ]);
  }

  it('turns both run buttons on again when the report comes back', () => {
    runAndDownload();

    reportData.next({ columnHeaders: [], data: [] });
    reportData.complete();
    fixture.detectChanges();

    expect(runButtons().map((button) => button.disabled)).toEqual([
      false,
      false
    ]);
  });

  it('turns both run buttons on again when the report fails', fakeAsync(() => {
    // The page has no error callback, so RxJS reports the error later. Catch it here, so it does not reach the next test.
    const unhandledErrors: unknown[] = [];
    config.onUnhandledError = (error) => unhandledErrors.push(error);
    runAndDownload();

    reportData.error(new HttpErrorResponse({ status: 403, statusText: 'Forbidden' }));
    fixture.detectChanges();
    flush();

    expect(unhandledErrors).toEqual([expect.any(HttpErrorResponse)]);

    expect(runButtons().map((button) => button.disabled)).toEqual([
      false,
      false
    ]);
  }));
});
