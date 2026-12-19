import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { OrganizationService } from 'app/organization/organization.service';
import { SettingsService } from 'app/settings/settings.service';
import { Loaded, OperationsDataService } from './operations-data.service';
import { pageFixture, summaryFixture, taskFixture } from './financial-panel.fixtures';
import { TasksQuery } from './operations-task.model';

describe('OperationsDataService financial panel contract', () => {
  let service: OperationsDataService;
  let http: HttpTestingController;
  let permissions: string[];
  const organization = { getStaff: jest.fn() };
  const query: TasksQuery = {
    section: 'PROSPECTS',
    q: ' SOL-1 ',
    stage: 'ACTION_REQUIRED',
    aging: 'RED',
    responsibleStaffId: 7,
    sortOrder: 'DESC',
    offset: 0,
    limit: 10
  };
  const last = <T>(source: { subscribe: (next: (value: T) => void) => unknown }): T => {
    let value: T;
    source.subscribe((next) => (value = next));
    return value!;
  };

  beforeEach(() => {
    permissions = [
      'READ_FINANCIAL_PANEL',
      'READ_CLIENT',
      'READ_LOAN',
      'READ_STAFF'
    ];
    organization.getStaff.mockReset().mockReturnValue(
      of([
        { id: 7, displayName: 'Officer, Ana' },
        { id: 8, displayName: '  ' },
        { id: -1, displayName: 'Invalid' }
      ])
    );
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: OrganizationService, useValue: organization },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions, staffId: 7, officeId: 1, userId: 3 }) }
        },
        {
          provide: SettingsService,
          useValue: { serverHost: 'host', tenantIdentifier: 'default', businessDate: new Date(2026, 0, 20) }
        }
      ]
    });
    service = TestBed.inject(OperationsDataService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the summary with locally handled, uncached errors', () => {
    let result: Loaded<unknown> | undefined;
    service.summary().subscribe((value) => (result = value));
    const request = http.expectOne('/v2/financial-panel/summary');
    expect(request.request.method).toBe('GET');
    expect(request.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    expect(request.request.context.get(HANDLE_SESSION_EXPIRY)).toBe(true);
    expect(request.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    request.flush(summaryFixture);
    expect(result?.state).toBe('ready');
  });

  it('sends every task filter to the server and keeps the default inactivity order', () => {
    let result: Loaded<unknown> | undefined;
    service.list(query).subscribe((value) => (result = value));
    const request = http.expectOne((req) => req.url === '/v2/financial-panel/tasks');
    expect(request.request.params.keys().sort()).toEqual([
      'aging',
      'limit',
      'offset',
      'orderBy',
      'q',
      'responsibleStaffId',
      'section',
      'sortOrder',
      'stage'
    ]);
    expect(request.request.params.get('q')).toBe('SOL-1');
    expect(request.request.params.get('orderBy')).toBe('daysSinceLastAction');
    request.flush(pageFixture([taskFixture()]));
    expect(result?.state).toBe('ready');
  });

  it('makes no request without the financial panel permission', () => {
    permissions = ['READ_PROSPECT'];
    expect(last(service.summary())).toEqual({ state: 'forbidden' });
    expect(last(service.list(query))).toEqual({ state: 'forbidden' });
    expect(last(service.history('LOAN-1'))).toEqual({ state: 'forbidden' });
    http.expectNone(() => true);
  });

  it.each([
    [
      403,
      {},
      'forbidden'
    ],
    [
      404,
      {},
      'unavailable'
    ],
    [
      503,
      {},
      'unavailable'
    ],
    [
      500,
      {},
      'error'
    ],
    [
      400,
      { errors: [{ userMessageGlobalisationCode: 'validation.msg.financialPanel.scope.too.large' }] },
      'tooLarge'
    ]
  ])('maps a %s report failure to %s', (status, body, state) => {
    let result: Loaded<unknown> | undefined;
    service
      .report({ fromDate: '2026-01-01', toDate: '2026-01-20', section: null })
      .subscribe((value) => (result = value));
    const request = http.expectOne((req) => req.url === '/v2/financial-panel/time-and-motion-report');
    expect(request.request.params.get('fromDate')).toBe('2026-01-01');
    expect(request.request.params.has('section')).toBe(false);
    request.flush(body, { status, statusText: 'failure' });
    expect(result).toEqual({ state });
  });

  it('treats a malformed body as an error instead of empty data', () => {
    let result: Loaded<unknown> | undefined;
    service.list(query).subscribe((value) => (result = value));
    http.expectOne((req) => req.url === '/v2/financial-panel/tasks').flush({ pageItems: [], totalFilteredRecords: 5 });
    expect(result).toEqual({ state: 'error' });
  });

  it('looks up a task key with one exact search and never substitutes another task', () => {
    let result: Loaded<unknown> | undefined;
    service.lookup('LOAN-5').subscribe((value) => (result = value));
    const request = http.expectOne((req) => req.url === '/v2/financial-panel/tasks');
    expect(request.request.params.get('q')).toBe('LOAN-5');
    expect(request.request.params.has('section')).toBe(false);
    request.flush(pageFixture([taskFixture({ taskKey: 'LOAN-55' })], { section: null, limit: 50 }));
    expect(result).toEqual({ state: 'ready', data: null });
  });

  it('finds a CRM opportunity written back with a loan by its application ID', () => {
    let result: Loaded<{ taskKey: string } | null> | undefined;
    service.lookup('CRM-SOL-W').subscribe((value) => (result = value as typeof result));
    const request = http.expectOne((req) => req.url === '/v2/financial-panel/tasks');
    expect(request.request.params.get('q')).toBe('SOL-W');
    request.flush(
      pageFixture([taskFixture({ taskKey: 'LOAN-110', applicationId: 'SOL-W' })], { section: null, limit: 50 })
    );
    expect(result?.state === 'ready' && result.data?.taskKey).toBe('LOAN-110');
  });

  it('encodes the task key in the history path', () => {
    service.history('CRM-SOL 1').subscribe();
    http
      .expectOne('/v2/financial-panel/tasks/CRM-SOL%201/history')
      .flush({ taskKey: 'CRM-SOL 1', transitions: [], complete: true });
  });

  it('offers valid staff of the user office only when staff may be read', () => {
    expect(last(service.staff())).toEqual([{ id: 7, name: 'Officer, Ana' }]);
    expect(organization.getStaff).toHaveBeenCalledWith(1);
    permissions = ['READ_FINANCIAL_PANEL'];
    expect(last(service.staff())).toEqual([]);
    expect(organization.getStaff).toHaveBeenCalledTimes(1);
  });

  it('opens the customer file only with client (and loan) read permission', () => {
    const prospect = { section: 'PROSPECTS', clientId: 70, loanId: null } as never;
    const loan = { section: 'COLLECTIONS', clientId: 30, loanId: 300 } as never;
    expect(service.fileRoute(prospect)).toEqual([
      '/clients',
      70,
      'general'
    ]);
    expect(service.fileRoute(loan)).toEqual([
      '/clients',
      30,
      'loans-accounts',
      300
    ]);
    permissions = [
      'READ_FINANCIAL_PANEL',
      'READ_CLIENT'
    ];
    expect(service.fileRoute(loan)).toBeNull();
    permissions = ['READ_FINANCIAL_PANEL'];
    expect(service.fileRoute(prospect)).toBeNull();
    expect(service.fileRoute({ section: 'PROSPECTS', clientId: null } as never)).toBeNull();
  });

  it('accepts ALL_FUNCTIONS_READ for read permissions only', () => {
    permissions = ['ALL_FUNCTIONS_READ'];
    expect(service.canRead()).toBe(true);
    expect(service.hasPermission('APPROVE_LOAN')).toBe(false);
  });
});
