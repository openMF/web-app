/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { ReportsService } from './reports.service';
import { SelectOption } from './common-models/select-option.model';
import { ReportParameter } from './common-models/report-parameter.model';
import { ChartData } from './common-models/chart-data.model';
import { environment } from '../../environments/environment';

describe('ReportsService report output formats', () => {
  let service: ReportsService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ReportsService,
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });

    service = TestBed.inject(ReportsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('strips the hierarchy dots Fineract prefixes onto office names', () => {
    let options: SelectOption[];
    service.getSelectOptions('OfficeIdSelectOne').subscribe((response) => (options = response));

    httpMock
      .expectOne((request) => request.url === '/runreports/OfficeIdSelectOne')
      .flush({
        data: [
          { row: [
              1,
              'Head Office'
            ] },
          { row: [
              2,
              '....Saudi Branch'
            ] },
          { row: [
              3,
              '........Dubai Branch'
            ] }
        ]
      });

    expect(options.map((option) => option.name)).toEqual([
      'Head Office',
      'Saudi Branch',
      'Dubai Branch'
    ]);
    expect(options.map((option) => option.id)).toEqual([
      1,
      2,
      3
    ]);
  });

  it('leaves names without leading dots and non-string names untouched', () => {
    let options: SelectOption[];
    service.getSelectOptions('currencyIdSelectAll').subscribe((response) => (options = response));

    httpMock
      .expectOne((request) => request.url === '/runreports/currencyIdSelectAll')
      .flush({
        data: [
          { row: [
              'USD',
              'US Dollar'
            ] },
          { row: [
              'XOF',
              'CFA Franc B.C.E.A.O.'
            ] },
          { row: [
              -10,
              10
            ] }
        ]
      });

    expect(options.map((option) => option.name)).toEqual([
      'US Dollar',
      'CFA Franc B.C.E.A.O.',
      10
    ]);
    expect(options.map((option) => option.id)).toEqual([
      'USD',
      'XOF',
      -10
    ]);
  });

  it('sends XML as the selected Pentaho output type', () => {
    service
      .getPentahoRunReportData('Client Details', { 'output-type': 'XML' }, 'default', 'en', 'dd MMMM yyyy')
      .subscribe();

    const req = httpMock.expectOne((request) => request.url === '/runreports/Client Details');
    expect(req.request.params.get('output-type')).toBe('XML');
    expect(req.request.responseType).toBe('arraybuffer');
    req.flush(new ArrayBuffer(0));
  });

  it('sends XML as the selected BIRT output type', () => {
    service
      .getBirtRunReportData('Client Details', { 'output-type': 'XML' }, 'default', 'en', 'dd MMMM yyyy')
      .subscribe();

    const req = httpMock.expectOne((request) => request.url === '/runreports/Client Details');
    expect(req.request.params.get('output-type')).toBe('XML');
    expect(req.request.responseType).toBe('arraybuffer');
    req.flush(new ArrayBuffer(0));
  });
  it.each([
    [
      'es-MX',
      {},
      'es_MX'
    ],
    [
      'en',
      { locale: 'es-MX' },
      'es_MX'
    ],
    [
      'es_MX',
      {},
      'es_MX'
    ],
    [
      'en',
      {},
      'en'
    ],
    [
      'cs-CS',
      {},
      'cs_CZ'
    ],
    [
      'ko-KO',
      {},
      'ko_KR'
    ],
    [
      'sw-SW',
      {},
      'sw_KE'
    ],
    [
      'ne-NE',
      {},
      'ne_NP'
    ],
    [
      'cs_CS',
      {},
      'cs_CZ'
    ],
    [
      'en',
      { locale: 'ko-KO' },
      'ko_KR'
    ]
  ])('sends the effective BIRT locale in Fineract format (%s, %j)', (locale, formData, expected) => {
    service.getBirtRunReportData('Client Details', formData, 'default', locale, 'dd MMMM yyyy').subscribe();

    const req = httpMock.expectOne((request) => request.url === '/runreports/Client Details');
    expect(req.request.params.get('locale')).toBe(expected);
    req.flush(new ArrayBuffer(0));
  });
  it.each([
    'KYCNaturalPerson',
    'KYCLegalPerson'
  ])('requests %s as PDF for the current client and tenant', (report) => {
    let response: any;
    service
      .getPentahoRunReportData(
        report,
        { 'output-type': 'PDF', R_clientId: '123' },
        'synthetic-tenant',
        'es-MX',
        'yyyy-MM-dd'
      )
      .subscribe((value) => (response = value));
    const request = httpMock.expectOne((req) => req.url === `/runreports/${report}`);
    expect(request.request.method).toBe('GET');
    expect(request.request.responseType).toBe('arraybuffer');
    expect(request.request.params.get('tenantIdentifier')).toBe('synthetic-tenant');
    expect(request.request.params.get('locale')).toBe('es-MX');
    expect(request.request.params.get('dateFormat')).toBe('yyyy-MM-dd');
    expect(request.request.params.get('output-type')).toBe('PDF');
    expect(request.request.params.get('R_clientId')).toBe('123');
    const body = new ArrayBuffer(8);
    request.flush(body, { headers: { 'Content-Type': 'application/pdf' } });
    expect(response.body).toBe(body);
    expect(response.headers.get('Content-Type')).toBe('application/pdf');
  });

  it('propagates a report permission failure without retrying', () => {
    const error = jest.fn();
    service
      .getPentahoRunReportData(
        'KYCLegalPerson',
        { 'output-type': 'PDF', R_clientId: '123' },
        'synthetic-tenant',
        'en',
        'yyyy-MM-dd'
      )
      .subscribe({ error });
    httpMock
      .expectOne((req) => req.url === '/runreports/KYCLegalPerson')
      .flush(new ArrayBuffer(0), { status: 403, statusText: 'Forbidden' });
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ status: 403 }));
  });

  it('fetches the reports list', () => {
    const reports = [{ id: 1, reportName: 'Client Listing' }];
    let result: unknown;
    service.getReports().subscribe((res) => (result = res));

    const req = httpMock.expectOne('/reports');
    expect(req.request.method).toBe('GET');
    req.flush(reports);

    expect(result).toEqual(reports);
  });

  it('parses valid report parameters and ignores malformed entries', () => {
    let params: ReportParameter[] = [];
    service.getReportParams('Active Loans').subscribe((res) => (params = res));

    const req = httpMock.expectOne((r) => r.url === '/runreports/FullParameterList');
    expect(req.request.params.get('R_reportListing')).toBe('Active Loans');
    expect(req.request.params.get('parameterType')).toBe('true');
    req.flush({
      data: [
        { row: [
            'OfficeIdSelectOne',
            'officeId',
            'Office',
            'select',
            'number',
            '1',
            'Y',
            'N',
            null
          ] },
        { row: null },
        {}
      ]
    });

    expect(params).toHaveLength(1);
    expect(params[0]).toBeInstanceOf(ReportParameter);
    expect(params[0].inputName).toBe('R_officeId');
    expect(params[0].label).toBe('Office');
  });

  it.each([
    null,
    {},
    { data: null }
  ])('returns empty report parameters when FullParameterList payload is %j', (payload) => {
    let params: ReportParameter[] = [];
    service.getReportParams('Active Loans').subscribe((res) => (params = res));

    httpMock.expectOne((r) => r.url === '/runreports/FullParameterList').flush(payload);
    expect(params).toEqual([]);
  });

  it.each([
    null,
    {},
    { data: null }
  ])('returns empty select options when payload is %j', (payload) => {
    let options: SelectOption[] = [];
    service.getSelectOptions('OfficeIdSelectOne').subscribe((res) => (options = res));

    httpMock.expectOne((r) => r.url === '/runreports/OfficeIdSelectOne').flush(payload);
    expect(options).toEqual([]);
  });

  it('returns reportParameters for Pentaho and BIRT or falls back to an empty array', () => {
    const pentahoMappings = [{ parameterName: 'Office', reportParameterName: 'officeId' }];
    let pentahoResult: unknown;
    let birtResult: unknown;

    service.getPentahoParams(12).subscribe((res) => (pentahoResult = res));
    const pentahoReq = httpMock.expectOne(
      (r) => r.url === '/reports/12' && r.params.get('fields') === 'reportParameters'
    );
    pentahoReq.flush({ reportParameters: pentahoMappings });
    expect(pentahoResult).toEqual(pentahoMappings);

    service.getBirtParams(13).subscribe((res) => (birtResult = res));
    const birtReq = httpMock.expectOne((r) => r.url === '/reports/13' && r.params.get('fields') === 'reportParameters');
    birtReq.flush(null);
    expect(birtResult).toEqual([]);
  });

  it('skips null and undefined formData entries and handles null formData in getRunReportData', () => {
    service
      .getRunReportData('Active Loans', { R_officeId: 1, R_loanOfficerId: -1, R_empty: undefined, R_null: null })
      .subscribe();
    const req1 = httpMock.expectOne((r) => r.url === '/runreports/Active Loans');
    expect(req1.request.params.get('R_officeId')).toBe('1');
    expect(req1.request.params.get('R_loanOfficerId')).toBe('-1');
    expect(req1.request.params.has('R_empty')).toBe(false);
    expect(req1.request.params.has('R_null')).toBe(false);
    req1.flush({ data: [] });

    service.getRunReportData('Active Loans', null).subscribe();
    const req2 = httpMock.expectOne((r) => r.url === '/runreports/Active Loans');
    expect(req2.request.params.keys()).toEqual([]);
    req2.flush({ data: [] });
  });

  it('maps chart report data safely and guards missing headers or rows', () => {
    let chart: ChartData | undefined;
    service.getChartRunReportData('Loan Chart', { R_officeId: 1 }).subscribe((res) => (chart = res));

    const req1 = httpMock.expectOne((r) => r.url === '/runreports/Loan Chart');
    req1.flush({
      columnHeaders: [
        { columnName: 'Branch' },
        { columnName: 'Amount' }
      ],
      data: [
        { row: [
            'Head Office',
            5000
          ] },
        { row: null }
      ]
    });

    expect(chart).toBeInstanceOf(ChartData);
    expect(chart?.keysLabel).toBe('Branch');
    expect(chart?.valuesLabel).toBe('Amount');
    expect(chart?.keys).toEqual(['Head Office']);
    expect(chart?.values).toEqual([5000]);

    let emptyChart: ChartData | undefined;
    service.getChartRunReportData('Loan Chart', undefined).subscribe((res) => (emptyChart = res));
    httpMock.expectOne((r) => r.url === '/runreports/Loan Chart').flush(null);

    expect(emptyChart).toBeInstanceOf(ChartData);
    expect(emptyChart?.keysLabel).toBe('');
    expect(emptyChart?.valuesLabel).toBe('');
    expect(emptyChart?.keys).toEqual([]);
    expect(emptyChart?.values).toEqual([]);
  });

  it('falls back to environment.fineractPlatformTenantId and skips null formData fields for binary reports', () => {
    service
      .getPentahoRunReportData(
        'Client Details',
        { 'output-type': 'PDF', R_optional: undefined, R_unset: null },
        '',
        'en',
        'dd MMMM yyyy'
      )
      .subscribe();

    const pentahoReq = httpMock.expectOne((r) => r.url === '/runreports/Client Details');
    expect(pentahoReq.request.params.get('tenantIdentifier')).toBe(environment.fineractPlatformTenantId);
    expect(pentahoReq.request.params.get('output-type')).toBe('PDF');
    expect(pentahoReq.request.params.has('R_optional')).toBe(false);
    expect(pentahoReq.request.params.has('R_unset')).toBe(false);
    pentahoReq.flush(new ArrayBuffer(0));

    service.getBirtRunReportData('Client Details', null, '', '', 'dd MMMM yyyy').subscribe();
    const birtReq = httpMock.expectOne((r) => r.url === '/runreports/Client Details');
    expect(birtReq.request.params.get('tenantIdentifier')).toBe(environment.fineractPlatformTenantId);
    expect(birtReq.request.params.get('locale')).toBe('');
    birtReq.flush(new ArrayBuffer(0));
  });
});
