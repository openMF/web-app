/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HTTP_INTERCEPTORS, withInterceptorsFromDi, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { AlertService } from 'app/core/alert/alert.service';
import { TranslateService } from '@ngx-translate/core';
import { BYPASS_HTTP_CACHE, CacheInterceptor } from 'app/core/http/cache.interceptor';
import { HttpCacheService } from 'app/core/http/http-cache.service';
import { environment } from 'environments/environment';
import {
  ErrorHandlerInterceptor,
  HANDLE_HTTP_ERROR_LOCALLY,
  HANDLE_SESSION_EXPIRY
} from 'app/core/http/error-handler.interceptor';
import { CheckerInboxCountService } from './checker-inbox-count.service';
import {
  InvalidMakerCheckerResponse,
  InvalidPendingProspectsResponse,
  makerCheckerReadFailure,
  PendingProspectsResponse,
  TasksService
} from './tasks.service';
import { serializeMakerCheckerDate } from './checker-inbox-and-tasks-tabs/checker-inbox/maker-checker-date-serializer';

describe('TasksService maker-checker search', () => {
  let service: TasksService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        {
          provide: CheckerInboxCountService,
          useValue: {
            count: (): number | null => null,
            scope: () => 'test',
            update: jest.fn(),
            begin: jest.fn(() => 1)
          }
        },
        TasksService,
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(TasksService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('finds the exact audit ID within the filtered checker queue', () => {
    const record = { id: 23, actionName: 'UPDATE', entityName: 'CLIENT', resourceId: 7 };
    let found: unknown;
    service.getPendingCheckerRecord(record, true).subscribe((row) => (found = row));
    const request = httpMock.expectOne((req) => req.url === '/makercheckers');
    expect(request.request.params.keys().sort()).toEqual([
      'actionName',
      'entityName',
      'includeJson',
      'resourceId'
    ]);
    expect(request.request.params.get('resourceId')).toBe('7');
    expect(request.request.params.get('includeJson')).toBe('true');
    request.flush([
      { ...record, id: 24 },
      record
    ]);
    expect(found).toEqual(record);
    expect(TestBed.inject(CheckerInboxCountService).update).not.toHaveBeenCalled();
  });

  it('sends locale-independent Maker Checker dates and preserves the remaining filters', () => {
    const from = serializeMakerCheckerDate(new Date(2016, 0, 2));
    const to = serializeMakerCheckerDate(new Date(2026, 8, 9));
    service
      .getMakerCheckerData({
        makerDateTimeFrom: from,
        makerDateTimeTo: to,
        clientId: 42,
        actionName: 'CREATE',
        entityName: 'CLIENT'
      })
      .subscribe();

    const request = httpMock.expectOne((req) => req.url === '/makercheckers');
    expect(request.request.params.get('makerDateTimeFrom')).toBe('02 January 2016');
    expect(request.request.params.get('makerDateTimeTo')).toBe('09 September 2026');
    expect(request.request.params.has('makerDateTimeto')).toBe(false);
    expect(request.request.params.get('clientId')).toBe('42');
    expect(request.request.params.get('actionName')).toBe('CREATE');
    expect(request.request.params.get('entityName')).toBe('CLIENT');
    expect(request.request.urlWithParams).not.toContain('enero');
    expect(request.request.urlWithParams).not.toContain('septiembre');
    request.flush([]);
  });

  it('serializes the same selected calendar date independently of display locale', () => {
    const englishCalendarSelection = new Date(2016, 0, 2);
    const spanishCalendarSelection = new Date(2016, 0, 2);
    const frenchCalendarSelection = new Date(2016, 0, 2);

    // The serializer deliberately does not use the Web App locale or DatePipe.
    expect(serializeMakerCheckerDate(englishCalendarSelection)).toBe('02 January 2016');
    expect(serializeMakerCheckerDate(spanishCalendarSelection)).toBe('02 January 2016');
    expect(serializeMakerCheckerDate(frenchCalendarSelection)).toBe('02 January 2016');
    expect(serializeMakerCheckerDate(spanishCalendarSelection)).not.toContain('enero');
    expect(serializeMakerCheckerDate(frenchCalendarSelection)).not.toContain('janvier');
  });

  it('preserves a date-only calendar value without a timezone shift', () => {
    const selectedDate = new Date(2026, 8, 9, 23, 30);

    expect(serializeMakerCheckerDate(selectedDate)).toBe('09 September 2026');
  });

  it('pads Maker Checker years below four digits', () => {
    const selectedDate = new Date(0);
    selectedDate.setFullYear(100, 0, 2);

    expect(serializeMakerCheckerDate(selectedDate)).toBe('02 January 0100');
  });

  it('sends only populated Maker Checker date filters and omits invalid values', () => {
    service
      .getMakerCheckerData({
        makerDateTimeFrom: serializeMakerCheckerDate(new Date(2016, 0, 2)),
        makerDateTimeTo: serializeMakerCheckerDate(undefined),
        invalid: serializeMakerCheckerDate(new Date('invalid'))
      })
      .subscribe();

    const fromOnlyRequest = httpMock.expectOne((req) => req.url === '/makercheckers');
    expect(fromOnlyRequest.request.params.get('makerDateTimeFrom')).toBe('02 January 2016');
    expect(fromOnlyRequest.request.params.has('makerDateTimeTo')).toBe(false);
    expect(fromOnlyRequest.request.params.has('invalid')).toBe(false);
    fromOnlyRequest.flush([]);

    service.getMakerCheckerData({ makerDateTimeTo: serializeMakerCheckerDate(new Date(2026, 8, 9)) }).subscribe();

    const toOnlyRequest = httpMock.expectOne((req) => req.url === '/makercheckers');
    expect(toOnlyRequest.request.params.has('makerDateTimeFrom')).toBe(false);
    expect(toOnlyRequest.request.params.get('makerDateTimeTo')).toBe('09 September 2026');
    toOnlyRequest.flush([]);

    service
      .getMakerCheckerData({
        makerDateTimeFrom: serializeMakerCheckerDate(null),
        makerDateTimeTo: serializeMakerCheckerDate(undefined)
      })
      .subscribe();

    const emptyDatesRequest = httpMock.expectOne((req) => req.url === '/makercheckers');
    expect(emptyDatesRequest.request.params.has('makerDateTimeFrom')).toBe(false);
    expect(emptyDatesRequest.request.params.has('makerDateTimeTo')).toBe(false);
    expect(emptyDatesRequest.request.urlWithParams).not.toContain('Invalid%20Date');
    emptyDatesRequest.flush([]);
  });

  it('preserves exact mass-rejection decimal tokens at the HTTP boundary', () => {
    let response: any;
    service.getCreditApplications({ limit: 10, offset: 0 }).subscribe((data) => (response = data));
    const request = httpMock.expectOne((req) => req.url === '/v2/credit-applications');
    expect(request.request.responseType).toBe('text');
    request.flush(
      '{"totalFilteredRecords":1,"pageItems":[{"loanId":42,"amount":90071992547409.91,"accountNo":"0000042"}]}'
    );
    expect(response.pageItems[0].amount).toBe('90071992547409.91');
    expect(response.pageItems[0].accountNo).toBe('0000042');
  });

  it('lets callers with inline error states skip the global error alert', () => {
    service.getCreditApplications({ limit: 1 }).subscribe();
    service.getCreditApplications({ limit: 1 }, false).subscribe();
    service.getEnrollmentCases({ view: 'enrollment' }).subscribe();
    service.getEnrollmentCases({ view: 'enrollment' }, false).subscribe();
    const credit = httpMock.match((req) => req.url === '/v2/credit-applications');
    const enrollment = httpMock.match((req) => req.url === '/v2/onboarding/cases');
    expect(credit.map((req) => req.request.context.get(HANDLE_HTTP_ERROR_LOCALLY))).toEqual([
      true,
      false
    ]);
    expect(enrollment.map((req) => req.request.context.get(HANDLE_HTTP_ERROR_LOCALLY))).toEqual([
      true,
      false
    ]);
    credit.forEach((req) => req.flush('{"totalFilteredRecords":0,"pageItems":[]}'));
    enrollment.forEach((req) => {
      expect(req.request.context.get(BYPASS_HTTP_CACHE)).toBe(false);
      expect(req.request.headers.has('Cache-Control')).toBe(false);
      req.flush({ totalFilteredRecords: 0, pageItems: [] });
    });
  });

  it('requests credit applications with only populated server-side parameters', () => {
    service
      .getCreditApplications({
        submittedFrom: '2026-01-01',
        submittedTo: '',
        productId: 7,
        minAmount: 1000,
        currencyCode: 'USD',
        offset: 20,
        limit: 10,
        orderBy: 'submittedOnDate',
        sortOrder: 'DESC'
      })
      .subscribe();

    const request = httpMock.expectOne((req) => req.url === '/v2/credit-applications');
    expect(request.request.params.get('submittedFrom')).toBe('2026-01-01');
    expect(request.request.params.has('submittedTo')).toBe(false);
    expect(request.request.params.get('productId')).toBe('7');
    expect(request.request.params.get('minAmount')).toBe('1000');
    expect(request.request.params.get('currencyCode')).toBe('USD');
    expect(request.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    expect(request.request.params.get('offset')).toBe('20');
    expect(request.request.params.get('limit')).toBe('10');
    expect(request.request.params.get('orderBy')).toBe('submittedOnDate');
    expect(request.request.params.get('sortOrder')).toBe('DESC');
    request.flush('{"totalFilteredRecords":0,"pageItems":[]}');
  });

  it('preserves numeric credit amount tokens before JSON parsing loses precision', () => {
    let result: any;
    service.getCreditApplications().subscribe((value) => (result = value));
    const request = httpMock.expectOne('/v2/credit-applications');
    expect(request.request.responseType).toBe('text');
    request.flush('{"totalFilteredRecords":1,"pageItems":[{"loanId":42,"amount":9999999999999.99}]}');
    expect(result.pageItems[0].amount).toBe('9999999999999.99');
    expect(result.pageItems[0].loanId).toBe(42);
  });

  it('reads maker-checker lists, pending rechecks and details past the HTTP cache', () => {
    service.getMakerCheckerData().subscribe();
    service.getMakerCheckerData({ actionName: 'UPDATE', makerId: '' }).subscribe();
    service.getPendingCheckerRecord({ id: 23, actionName: 'UPDATE', entityName: 'CLIENT', resourceId: 1 }).subscribe();
    service.getCheckerInboxDetail(23).subscribe();

    const lists = httpMock.match((req) => req.url === '/makercheckers');
    expect(lists.map((req) => req.request.context.get(BYPASS_HTTP_CACHE))).toEqual([
      true,
      true,
      true
    ]);
    // Empty filters are never sent, so an unrestricted search is the plain list.
    expect(lists[0].request.params.keys()).toEqual([]);
    expect(lists[1].request.params.keys()).toEqual(['actionName']);
    expect(lists[2].request.params.get('resourceId')).toBe('1');
    lists.forEach((req) => req.flush([]));
    const detail = httpMock.expectOne('/audits/23');
    expect(detail.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    detail.flush({ id: 23 });
  });

  it('converts the epoch-seconds madeOnDate served by /makercheckers to milliseconds', () => {
    let records: any[];
    service.getMakerCheckerData().subscribe((response: any[]) => (records = response));

    httpMock
      .expectOne((req) => req.url === '/makercheckers')
      .flush([
        { id: 23, madeOnDate: 1789064261.492617 },
        { id: 24 }
      ]);

    expect(records[0].madeOnDate).toBe(1789064261493);
    expect(records[1].madeOnDate).toBeUndefined();
  });

  it('rejects a /makercheckers response that is not a list with a distinguishable error', () => {
    let failure: unknown;
    service.getMakerCheckerData().subscribe({ error: (error: unknown) => (failure = error) });

    httpMock.expectOne((req) => req.url === '/makercheckers').flush({ unexpected: true });

    expect(failure).toBeInstanceOf(InvalidMakerCheckerResponse);
    expect(makerCheckerReadFailure(failure)).toBe('invalid');
  });

  it('classifies a denied maker-checker read as forbidden and any other failure as a load error', () => {
    const outcomes: unknown[] = [];
    for (const status of [
      403,
      500,
      0
    ]) {
      service.getMakerCheckerData().subscribe({ error: (error: unknown) => outcomes.push(error) });
      httpMock
        .expectOne((req) => req.url === '/makercheckers')
        .flush(null, { status, statusText: status ? 'Error' : 'Unknown Error' });
    }

    expect(outcomes.map(makerCheckerReadFailure)).toEqual([
      'forbidden',
      'load',
      'load'
    ]);
    expect(makerCheckerReadFailure(new Error('timeout'))).toBe('load');
    expect(makerCheckerReadFailure(undefined)).toBe('load');
  });

  it('converts the epoch-seconds madeOnDate served by /audits/{id} to milliseconds', () => {
    let detail: any;
    service.getCheckerInboxDetail(23).subscribe((response: any) => (detail = response));

    httpMock.expectOne('/audits/23').flush({ id: 23, madeOnDate: 1789064261.492617 });

    expect(detail.madeOnDate).toBe(1789064261493);
  });

  it('leaves a non-numeric madeOnDate and the rest of the record untouched', () => {
    let records: any[];
    service.getMakerCheckerData().subscribe((response: any[]) => (records = response));

    httpMock
      .expectOne((req) => req.url === '/makercheckers')
      .flush([{ id: 23, madeOnDate: '2026-09-10T18:17:41Z', actionName: 'UPDATE', resourceId: 1 }]);

    expect(records[0]).toEqual({
      id: 23,
      madeOnDate: '2026-09-10T18:17:41Z',
      actionName: 'UPDATE',
      resourceId: 1
    });
  });

  it('requests enrollment cases with only populated server-side parameters', () => {
    service
      .getEnrollmentCases({
        view: 'enrollment',
        clientId: 123,
        offset: 20,
        limit: 10
      })
      .subscribe();

    const request = httpMock.expectOne((req) => req.url === '/v2/onboarding/cases');
    expect(request.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    expect(request.request.params.get('view')).toBe('enrollment');
    expect(request.request.params.get('clientId')).toBe('123');
    expect(request.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    expect(request.request.headers.get('Cache-Control')).toBe('no-cache, no-store');
    expect(request.request.params.get('offset')).toBe('20');
    expect(request.request.params.get('limit')).toBe('10');
    request.flush({ totalFilteredRecords: 0, pageItems: [] });
  });

  it('reads the file index of one client past every cache', () => {
    service.getEnrollmentFileIndex('42').subscribe();
    const request = httpMock.expectOne('/v2/onboarding/cases/42/file-index');
    expect(request.request.method).toBe('GET');
    expect(request.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    expect(request.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    expect(request.request.headers.get('Cache-Control')).toBe('no-cache, no-store');
    request.flush({ status: 'UNKNOWN', entries: null, accessLog: null });
  });

  it('requests pending prospects with only populated server-side parameters', () => {
    service
      .getPendingProspectsPage({
        q: 'acme',
        registrationStatus: 'IN_PROGRESS',
        createdFrom: '2026-01-01',
        createdTo: '2026-01-31',
        offset: 20,
        limit: 10,
        orderBy: 'lastUpdatedAt',
        sortOrder: 'DESC'
      })
      .subscribe();

    const request = httpMock.expectOne((req) => req.url === '/v2/prospects');
    expect(request.request.params.get('q')).toBe('acme');
    expect(request.request.params.get('registrationStatus')).toBe('IN_PROGRESS');
    expect(request.request.params.get('createdFrom')).toBe('2026-01-01');
    expect(request.request.params.get('createdTo')).toBe('2026-01-31');
    expect(request.request.params.get('offset')).toBe('20');
    expect(request.request.params.get('limit')).toBe('10');
    expect(request.request.params.get('orderBy')).toBe('lastUpdatedAt');
    expect(request.request.params.get('sortOrder')).toBe('DESC');
    expect(request.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    expect(request.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    expect(request.request.context.get(HANDLE_SESSION_EXPIRY)).toBe(true);
    expect(request.request.headers.get('Cache-Control')).toBe('no-cache, no-store');
    request.flush({ totalFilteredRecords: 0, pageItems: [] });
  });

  it('uses the verified prospect search and office-scope parameters', () => {
    service
      .getPendingProspectsPage({
        q: 'Synthetic folio',
        officeId: 42,
        offset: 0,
        limit: 10,
        orderBy: 'prospectId',
        sortOrder: 'ASC'
      })
      .subscribe();
    const request = httpMock.expectOne((req) => req.url === '/v2/prospects');
    expect(request.request.method).toBe('GET');
    expect(request.request.params.get('q')).toBe('Synthetic folio');
    expect(request.request.params.get('officeId')).toBe('42');
    expect(request.request.params.has('search')).toBe(false);
    request.flush({ totalFilteredRecords: 0, pageItems: [] });
  });

  it('omits empty pending prospect filters', () => {
    service
      .getPendingProspectsPage({
        q: '',
        registrationStatus: null as any,
        createdFrom: undefined,
        createdTo: '2026-01-31',
        offset: 0,
        limit: 10
      })
      .subscribe();

    const request = httpMock.expectOne((req) => req.url === '/v2/prospects');
    expect(request.request.params.has('q')).toBe(false);
    expect(request.request.params.has('registrationStatus')).toBe(false);
    expect(request.request.params.has('createdFrom')).toBe(false);
    expect(request.request.params.get('createdTo')).toBe('2026-01-31');
    expect(request.request.params.get('offset')).toBe('0');
    expect(request.request.params.get('limit')).toBe('10');
    request.flush({ totalFilteredRecords: 0, pageItems: [] });
  });

  it('reads fresh results after a valid empty page for the same search', () => {
    const emit = jest.fn();
    const first: PendingProspectsResponse = { totalFilteredRecords: 0, pageItems: [] };
    const second: PendingProspectsResponse = {
      totalFilteredRecords: 1,
      pageItems: [{ prospectId: 7, clientId: null, pendingCreditCount: 0 }]
    };
    service.getPendingProspectsPage({}).subscribe(emit);
    httpMock.expectOne('/v2/prospects').flush(first);
    service.getPendingProspectsPage({}).subscribe(emit);
    httpMock.expectOne('/v2/prospects').flush(second);
    expect(emit.mock.calls).toEqual([
      [first],
      [second]
    ]);
  });

  it.each([
    null,
    '<html>Unavailable</html>',
    { pageItems: [] },
    { totalFilteredRecords: 0 },
    { totalFilteredRecords: '0', pageItems: [] },
    { totalFilteredRecords: -1, pageItems: [] },
    { totalFilteredRecords: 1, pageItems: [] },
    { totalFilteredRecords: 0, pageItems: [{ prospectId: 7 }] },
    { totalFilteredRecords: 1, pageItems: [null] },
    { totalFilteredRecords: 1, pageItems: [{ displayName: 'Missing ID' }] },
    { totalFilteredRecords: 1, pageItems: [{ prospectId: 7, currentStage: 4 }] }
  ])('rejects an invalid successful prospect response (%j)', (body) => {
    const next = jest.fn();
    const error = jest.fn();
    service.getPendingProspectsPage({}).subscribe({ next, error });
    const request = httpMock.expectOne('/v2/prospects');
    request.flush(body, { status: 200, statusText: 'OK' });
    expect(next).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(expect.any(InvalidPendingProspectsResponse));
  });
});

describe('TasksService enrollment errors with the application interceptor', () => {
  let httpMock: HttpTestingController;
  let service: TasksService;
  const alert = jest.fn();
  beforeEach(() => {
    alert.mockClear();
    TestBed.configureTestingModule({ providers: [
        TasksService,
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        { provide: HTTP_INTERCEPTORS, useClass: ErrorHandlerInterceptor, multi: true },
        { provide: AlertService, useValue: { alert } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ] });
    service = TestBed.inject(TasksService);
    httpMock = TestBed.inject(HttpTestingController);
  });
  afterEach(() => httpMock.verify());
  it.each([
    401,
    403,
    404,
    500
  ])('passes HTTP %s to the consultation without a global alert', (status) => {
    let errorStatus: number | null = null;
    service.getEnrollmentCases({ view: 'enrollment', limit: 10, offset: 0 }).subscribe({
      error: (error) => (errorStatus = error.status)
    });
    const request = httpMock.expectOne((req) => req.url === '/v2/onboarding/cases');
    request.flush({ defaultUserMessage: 'Resource not found' }, { status, statusText: 'Synthetic error' });
    expect(errorStatus).toBe(status);

    errorStatus = null;
    service.getEnrollmentFileIndex('42').subscribe({ error: (error) => (errorStatus = error.status) });
    httpMock
      .expectOne('/v2/onboarding/cases/42/file-index')
      .flush({ defaultUserMessage: 'Resource not found' }, { status, statusText: 'Synthetic error' });
    expect(errorStatus).toBe(status);
    expect(alert).not.toHaveBeenCalled();
  });
});

describe('TasksService maker-checker reads with the HTTP cache enabled', () => {
  let service: TasksService;
  let httpMock: HttpTestingController;
  let previousCacheSetting: boolean;

  beforeEach(() => {
    previousCacheSetting = environment.httpCacheEnabled;
    environment.httpCacheEnabled = true;
    TestBed.configureTestingModule({
      providers: [
        {
          provide: CheckerInboxCountService,
          useValue: { scope: () => 'test', update: jest.fn(), begin: jest.fn(() => 1) }
        },
        TasksService,
        HttpCacheService,
        { provide: HTTP_INTERCEPTORS, useClass: CacheInterceptor, multi: true },
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(TasksService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    TestBed.inject(HttpCacheService).cleanCache();
    environment.httpCacheEnabled = previousCacheSetting;
  });

  it('never lets an earlier empty inbox hide a request another user submitted since', () => {
    // The search template is cacheable, which shows the cache is active in this test.
    service.getMakerCheckerTemplate().subscribe();
    httpMock.expectOne('/makercheckers/searchtemplate').flush({ actionNames: ['UPDATE'] });
    service.getMakerCheckerTemplate().subscribe();
    httpMock.expectNone('/makercheckers/searchtemplate');

    let first: unknown[];
    service.getMakerCheckerData().subscribe((rows) => (first = rows));
    httpMock.expectOne('/makercheckers').flush([]);
    expect(first).toEqual([]);

    let refreshed: { id: number }[];
    service.getMakerCheckerData().subscribe((rows) => (refreshed = rows));
    httpMock
      .expectOne('/makercheckers')
      .flush([{ id: 41, actionName: 'UPDATE', entityName: 'CLIENT', processingResult: 'awaiting.approval' }]);
    expect(refreshed.map((row) => row.id)).toEqual([41]);

    service.getCheckerInboxDetail(41).subscribe();
    httpMock.expectOne('/audits/41').flush({ id: 41 });
    service.getCheckerInboxDetail(41).subscribe();
    httpMock.expectOne('/audits/41').flush({ id: 41 });
  });
});

describe('TasksService pending loan and savings task queues', () => {
  let httpMock: HttpTestingController;
  let service: TasksService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        TasksService,
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(TasksService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('queries /loans by numeric status 200 without sqlSearch for getAllLoansToBeApproved', () => {
    let result: any;
    service.getAllLoansToBeApproved().subscribe((res) => (result = res));

    const req = httpMock.expectOne((request) => request.url === '/loans');
    expect(req.request.params.has('sqlSearch')).toBe(false);
    expect(req.request.params.get('status')).toBe('200');
    expect(req.request.params.get('offset')).toBe('0');
    expect(req.request.params.get('limit')).toBe('1000');
    expect(req.request.params.get('orderBy')).toBe('id');
    expect(req.request.params.get('sortOrder')).toBe('ASC');

    req.flush({ totalFilteredRecords: 1, pageItems: [{ id: 20, status: { id: 200, waitingForDisbursal: true } }] });

    expect(result.pageItems.map((loan: any) => loan.id)).toEqual([20]);
    expect(result.totalFilteredRecords).toBe(1);
  });

  it('paginates /loans with status=200, deduplicates shifted rows, and isolates repeated subscriptions', () => {
    const queue$ = service.getAllLoansToBeDisbursed();
    let firstResult: any;
    queue$.subscribe((res) => (firstResult = res));

    const firstReq = httpMock.expectOne((req) => req.url === '/loans' && req.params.get('offset') === '0');
    expect(firstReq.request.params.has('sqlSearch')).toBe(false);
    expect(firstReq.request.params.get('status')).toBe('200');
    expect(firstReq.request.params.get('orderBy')).toBe('id');
    expect(firstReq.request.params.get('sortOrder')).toBe('ASC');
    firstReq.flush({
      totalFilteredRecords: 2,
      pageItems: [{ id: 101, status: { id: 200, waitingForDisbursal: true } }]
    });

    const secondReq = httpMock.expectOne((req) => req.url === '/loans' && req.params.get('offset') === '1');
    expect(secondReq.request.params.get('status')).toBe('200');
    secondReq.flush({
      totalFilteredRecords: 2,
      pageItems: [
        { id: 101, status: { id: 200, waitingForDisbursal: true } },
        { id: 1002, status: { id: 200, waitingForDisbursal: true } }
      ]
    });

    expect(firstResult.pageItems.map((loan: any) => loan.id)).toEqual([
      101,
      1002
    ]);

    let secondResult: any;
    queue$.subscribe((res) => (secondResult = res));
    httpMock
      .expectOne((req) => req.url === '/loans' && req.params.get('offset') === '0')
      .flush({ totalFilteredRecords: 1, pageItems: [{ id: 202, status: { id: 200, waitingForDisbursal: true } }] });

    expect(secondResult.pageItems.map((loan: any) => loan.id)).toEqual([202]);
    expect(firstResult.pageItems.map((loan: any) => loan.id)).toEqual([
      101,
      1002
    ]);
  });

  it('fetches /savingsaccounts without sqlSearch and filters out active and closed accounts', () => {
    let result: any;
    service.getAllSavingsToBeApproved().subscribe((res) => (result = res));

    const req = httpMock.expectOne((request) => request.url === '/savingsaccounts');
    expect(req.request.params.has('sqlSearch')).toBe(false);
    expect(req.request.params.get('offset')).toBe('0');
    expect(req.request.params.get('limit')).toBe('1000');
    expect(req.request.params.get('orderBy')).toBe('id');
    expect(req.request.params.get('sortOrder')).toBe('DESC');

    req.flush({
      totalFilteredRecords: 4,
      pageItems: [
        { id: 1, status: { id: 100, value: 'Submitted and pending approval' } },
        { id: 2, status: { id: 200, value: 'Approved' } },
        { id: 3, status: { id: 300, value: 'Active' } },
        { id: 4, status: { id: 600, value: 'Closed' } }
      ]
    });

    expect(result.pageItems.map((account: any) => account.id)).toEqual([
      1,
      2
    ]);
    expect(result.totalFilteredRecords).toBe(2);
  });
});
