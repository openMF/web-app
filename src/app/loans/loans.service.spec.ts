/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { HttpContext, provideHttpClient } from '@angular/common/http';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';
import { LoansService } from './loans.service';
import { WorkingCapitalTransactionTemplateCommand } from './models/working-capital/working-capital-loan-account.model';
import { CreditOriginationBoard } from './models/credit-origination-board.model';

describe('LoansService - Working Capital transaction template', () => {
  const businessDate = new Date(2026, 0, 10);
  let service: LoansService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        LoansService,
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: SettingsService,
          useValue: { businessDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        { provide: Dates, useValue: { formatDate: () => '10 January 2026' } }
      ]
    });
    service = TestBed.inject(LoansService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it.each([
    false,
    true
  ])('keeps rejection review amounts exact (working capital=%s)', (workingCapital) => {
    const read = workingCapital
      ? service.getWorkingCapitalLoanDetails('42', true)
      : service.getLoanAccountDetails('42', true);
    let result: any;
    read.subscribe((data) => (result = data));
    const req = httpMock.expectOne(
      (request) => request.url === (workingCapital ? '/working-capital-loans/42' : '/loans/42')
    );
    expect(req.request.responseType).toBe('text');
    req.flush('{"id":42,"principal":1234567890123.45,"proposedPrincipal":90071992547409.91}');
    expect(result.principal).toBe('1234567890123.45');
    expect(result.proposedPrincipal).toBe('90071992547409.91');
  });

  it('preserves the exact approval amount in an approval-template read', () => {
    let response: any;
    service.getLoanApprovalTemplate('42', true).subscribe((data) => (response = data));
    const request = httpMock.expectOne((req) => req.url === '/loans/42/template');
    expect(request.request.params.get('templateType')).toBe('approval');
    expect(request.request.params.get('associations')).toBe('delinquency');
    expect(request.request.responseType).toBe('text');
    request.flush('{"approvalAmount":90071992547409.910001,"expectedDisbursementDate":[2026,9,30]}');
    expect(response.approvalAmount).toBe('90071992547409.910001');
    expect(response.expectedDisbursementDate).toEqual([
      2026,
      9,
      30
    ]);
  });

  it('keeps the existing JSON approval-template contract for other callers', () => {
    let response: any;
    service.getLoanApprovalTemplate('42').subscribe((data) => (response = data));
    const request = httpMock.expectOne((req) => req.url === '/loans/42/template');
    expect(request.request.responseType).toBe('json');
    request.flush({ approvalAmount: 1200 });
    expect(response.approvalAmount).toBe(1200);
  });

  it('gets the typed credit origination board from the WEB-1059 endpoint', () => {
    const board: CreditOriginationBoard = {
      creditApplicationId: 87,
      clientId: 90,
      loanId: 87,
      prospectId: null,
      currentStage: 'ONBOARDING',
      stages: []
    };

    service.getCreditOriginationBoard(87).subscribe((result) => expect(result).toEqual(board));
    const req = httpMock.expectOne('/v2/credit-applications/87/origination-board');

    expect(req.request.method).toBe('GET');
    expect(req.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    expect(req.request.context.get(HANDLE_SESSION_EXPIRY)).toBe(true);
    expect(req.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    req.flush(board);
  });

  it('bypasses the HTTP cache for a prospect board so Refresh and polling read current CRM stages', () => {
    service.getCreditProspectOriginationBoard('CRM 42/A').subscribe();
    const req = httpMock.expectOne('/v2/credit-applications/prospects/CRM%2042%2FA/origination-board');

    expect(req.request.method).toBe('GET');
    expect(req.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    expect(req.request.context.get(HANDLE_SESSION_EXPIRY)).toBe(true);
    expect(req.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    req.flush({});
  });

  it('opens the audited file index by loan or by CRM Application ID, always from the server', () => {
    service.getCreditOriginationFileIndex(87).subscribe();
    service.getCreditProspectFileIndex('CRM 42/A').subscribe();
    for (const url of [
      '/v2/credit-applications/87/origination-board/file-index',
      '/v2/credit-applications/prospects/CRM%2042%2FA/origination-board/file-index'
    ]) {
      const req = httpMock.expectOne(url);
      expect(req.request.method).toBe('GET');
      expect(req.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
      expect(req.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
      req.flush({});
    }
  });

  it('omits unselected dashboard filters and sends the default paging', () => {
    service.getCreditOriginationDashboard({ offset: 0, limit: 50 }).subscribe();
    const req = httpMock.expectOne((r) => r.url === '/v2/credit-applications/origination-dashboard');

    expect(req.request.method).toBe('GET');
    expect(req.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    expect(req.request.context.get(HANDLE_SESSION_EXPIRY)).toBe(true);
    expect(req.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    expect(req.request.params.keys().sort()).toEqual([
      'limit',
      'offset'
    ]);
    expect(req.request.params.get('offset')).toBe('0');
    expect(req.request.params.get('limit')).toBe('50');
    req.flush({});
  });

  it('sends a caller-supplied origination context unchanged', () => {
    const context = new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true);
    service.getCreditOriginationDashboard({ offset: 0, limit: 50 }, context).subscribe();
    service.getCreditOriginationBoard(87, context).subscribe();
    service.getCreditProspectOriginationBoard('CRM-42', context).subscribe();
    const requests = [
      httpMock.expectOne((r) => r.url === '/v2/credit-applications/origination-dashboard'),
      httpMock.expectOne('/v2/credit-applications/87/origination-board'),
      httpMock.expectOne('/v2/credit-applications/prospects/CRM-42/origination-board')
    ];

    for (const req of requests) {
      expect(req.request.context).toBe(context);
      expect(req.request.context.get(HANDLE_SESSION_EXPIRY)).toBe(false);
      expect(req.request.context.get(BYPASS_HTTP_CACHE)).toBe(false);
      req.flush({});
    }
  });

  it('sends selected office, product and customer profile and clamps paging to the backend bounds', () => {
    service
      .getCreditOriginationDashboard({
        officeId: 3,
        productId: 9,
        customerProfile: 'SOLE_PROPRIETORSHIP',
        offset: 20000,
        limit: 500
      })
      .subscribe();
    const req = httpMock.expectOne((r) => r.url === '/v2/credit-applications/origination-dashboard');

    expect(req.request.params.get('officeId')).toBe('3');
    expect(req.request.params.get('productId')).toBe('9');
    expect(req.request.params.get('customerProfile')).toBe('SOLE_PROPRIETORSHIP');
    expect(req.request.params.get('offset')).toBe('10000');
    expect(req.request.params.get('limit')).toBe('200');
    req.flush({});
  });

  /**
   * Issues the template request and returns the single outstanding HTTP request, so each test can assert on its params.
   * @param command The template command to request.
   * @returns The captured request.
   */
  function capture(command: WorkingCapitalTransactionTemplateCommand) {
    service.getWorkingCapitalLoanTransactionTemplate('1', command).subscribe();
    const req = httpMock.expectOne((r) => r.url === '/working-capital-loans/1/transactions/template');
    req.flush({});
    return req;
  }

  // The amount these quote comes from what the loan still owes, which is scoped to the date.
  it.each([
    'repayment',
    'goodwillCredit',
    'chargeOff',
    'prepayLoan'
  ])('sends the quote date for %s', (command) => {
    const req = capture(command as WorkingCapitalTransactionTemplateCommand);

    expect(req.request.params.get('transactionDate')).toBe('10 January 2026');
    expect(req.request.params.get('dateFormat')).toBe('dd MMMM yyyy');
    expect(req.request.params.get('locale')).toBe('en');
  });

  // creditBalanceRefund and recoveryPayment read what has been paid or recovered, which does not move with the date;
  // disburse quotes the approved principal; the discount commands quote no amount at all.
  it.each([
    'disburse',
    'creditBalanceRefund',
    'recoveryPayment',
    'discountFee',
    'discountFeeAdjustment'
  ])('sends no quote date for %s, whose amount cannot vary with it', (command) => {
    const req = capture(command as WorkingCapitalTransactionTemplateCommand);

    expect(req.request.params.get('transactionDate')).toBeNull();
    expect(req.request.params.get('command')).toBe(command);
  });

  it('prefers an explicit quote date over the business date', () => {
    service.getWorkingCapitalLoanTransactionTemplate('1', 'prepayLoan', '05 January 2026').subscribe();
    const req = httpMock.expectOne((r) => r.url === '/working-capital-loans/1/transactions/template');
    req.flush({});

    expect(req.request.params.get('transactionDate')).toBe('05 January 2026');
  });
});

describe('LoansService - loan request payload', () => {
  let service: LoansService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        LoansService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: Dates, useValue: { formatDate: () => '06 October 2026' } }
      ]
    });
    service = TestBed.inject(LoansService);
  });

  const build = (terms: { interestCalculationPeriodType: number; allowPartialPeriodInterestCalculation: boolean }) =>
    service.buildLoanRequestPayload(
      { principalAmount: 10000, disbursementData: [], ...terms },
      { clientId: 1 },
      [],
      'en',
      'dd MMMM yyyy'
    );

  it('sends "Calculate interest for exact days in partial period" as chosen', () => {
    expect(
      build({ interestCalculationPeriodType: 1, allowPartialPeriodInterestCalculation: true })
        .allowPartialPeriodInterestCalculation
    ).toBe(true);
    expect(
      build({ interestCalculationPeriodType: 1, allowPartialPeriodInterestCalculation: false })
        .allowPartialPeriodInterestCalculation
    ).toBe(false);
  });

  it('sends false when interest is calculated daily', () => {
    expect(
      build({ interestCalculationPeriodType: 0, allowPartialPeriodInterestCalculation: true })
        .allowPartialPeriodInterestCalculation
    ).toBe(false);
  });

  it('sends the principal typed in the form as a number', () => {
    const payload = service.buildLoanRequestPayload(
      { principalAmount: '1500.75', disbursementData: [] },
      { clientId: 1 },
      [],
      'es',
      'dd MMMM yyyy'
    );

    expect(payload.principal).toBe(1500.75);
    expect(payload.principalAmount).toBeUndefined();
  });

  it('sends every charge and the loan charge id of the saved ones', () => {
    const payload = service.buildLoanRequestPayload(
      {
        principalAmount: 10000,
        disbursementData: [],
        charges: [
          { id: 4, chargeId: 4, amount: 50 },
          { id: 22, chargeId: 4, amount: 50 },
          { chargeId: 4, amount: 60 }
        ]
      },
      { clientId: 1 },
      [],
      'en',
      'dd MMMM yyyy'
    );

    expect(payload.charges).toEqual([
      { id: 4, chargeId: 4, amount: 50 },
      { id: 22, chargeId: 4, amount: 50 },
      { chargeId: 4, amount: 60 }
    ]);
  });

  it('sends the id and the loan charge of a saved tranche', () => {
    const payload = service.buildLoanRequestPayload(
      {
        principalAmount: 10000,
        multiDisburseLoan: true,
        disbursementData: [
          { id: 1, loanChargeId: '21', expectedDisbursementDate: [
              2026,
              2,
              1
            ], principal: 6000 },
          { expectedDisbursementDate: new Date(), principal: 4000 }
        ]
      },
      { clientId: 1 },
      [],
      'en',
      'dd MMMM yyyy'
    );

    expect(payload.disbursementData).toEqual([
      { id: 1, loanChargeId: '21', expectedDisbursementDate: '06 October 2026', principal: 6000 },
      { expectedDisbursementDate: '06 October 2026', principal: 4000 }
    ]);
  });
});

describe('LoansService - buildLoanRequestPayload with the semi-monthly frequency', () => {
  let service: LoansService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        LoansService,
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: SettingsService,
          useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        { provide: Dates, useValue: { formatDate: () => '10 January 2026' } }
      ]
    });
    service = TestBed.inject(LoansService);
  });

  const template = { clientId: 1, group: { id: 7 } };
  const calendarOptions = [{ id: 42 }];

  function loansAccount(overrides: Record<string, unknown>): any {
    return { charges: [], disbursementData: [], syncRepaymentsWithMeeting: true, ...overrides };
  }

  it('links a monthly group loan to the meeting calendar', () => {
    const payload = service.buildLoanRequestPayload(
      loansAccount({ repaymentFrequencyType: 2 }),
      template,
      calendarOptions,
      'en',
      'dd MMMM yyyy'
    );

    expect(payload.calendarId).toBe(42);
    expect(payload).not.toHaveProperty('syncRepaymentsWithMeeting');
  });

  it('never sends calendarId for a semi-monthly loan, which the backend rejects', () => {
    const payload = service.buildLoanRequestPayload(
      loansAccount({ repaymentFrequencyType: 6, firstRepaymentDayOfMonth: 10 }),
      template,
      calendarOptions,
      'en',
      'dd MMMM yyyy'
    );

    expect(payload).not.toHaveProperty('calendarId');
    expect(payload).not.toHaveProperty('syncRepaymentsWithMeeting');
    expect(payload.firstRepaymentDayOfMonth).toBe(10);
  });
});

describe('LoansService.isDownPaymentEnabled', () => {
  let service: LoansService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        LoansService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SettingsService, useValue: {} },
        { provide: Dates, useValue: {} }
      ]
    });
    service = TestBed.inject(LoansService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  function resolve(loan: Parameters<TestRequest['flush']>[0]): boolean | undefined {
    let result: boolean | undefined;
    service.isDownPaymentEnabled('7').subscribe((value) => (result = value));
    httpMock.expectOne((r) => r.url === '/loans/7').flush(loan);
    return result;
  }

  it('is true when down payment is enabled on the loan', () => {
    expect(resolve({ enableDownPayment: true })).toBe(true);
  });

  // After skipDownPaymentFee the previous fees are inactive and GET /charges omits them, but the next
  // disbursement still creates a fee from those inactive charge definitions.
  it('is true even when there is no active down payment fee left', () => {
    expect(resolve({ enableDownPayment: true, charges: [] })).toBe(true);
  });

  it('is false when down payment is not enabled on the loan', () => {
    expect(resolve({ enableDownPayment: false })).toBe(false);
  });

  it('reports a failed lookup as an error, not as "disabled"', () => {
    let result: boolean | undefined;
    let failed = false;
    service.isDownPaymentEnabled('7').subscribe({ next: (value) => (result = value), error: () => (failed = true) });
    httpMock.expectOne((r) => r.url === '/loans/7').flush(null, { status: 500, statusText: 'Server Error' });
    expect(failed).toBe(true);
    expect(result).toBeUndefined();
  });
});

describe('LoansService.getLoanAccountResource', () => {
  let service: LoansService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        LoansService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: Dates, useValue: { formatDate: () => '10 January 2026' } }
      ]
    });
    service = TestBed.inject(LoansService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('keeps the global error alert by default', () => {
    service.getLoanAccountResource('7', 'transactions').subscribe();

    const req = httpMock.expectOne((r) => r.url === '/loans/7' && r.params.get('associations') === 'transactions');
    expect(req.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(false);
    req.flush({});
  });

  it('skips the global error alert when asked to handle errors locally', () => {
    service.getLoanAccountResource('7', 'transactions', true).subscribe();

    const req = httpMock.expectOne((r) => r.url === '/loans/7' && r.params.get('associations') === 'transactions');
    expect(req.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    req.flush({});
  });
});

describe('LoansService - JLG loan application', () => {
  let service: LoansService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        LoansService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: Dates, useValue: { formatDate: () => '19 December 2026' } }
      ]
    });
    service = TestBed.inject(LoansService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  const build = (template: any) =>
    service.buildLoanRequestPayload(
      { principalAmount: 1000, disbursementData: [] },
      template,
      [],
      'en',
      'dd MMMM yyyy'
    );

  it('asks Fineract for the jlg template of the member in the group', () => {
    service.getJlgLoansAccountTemplateResource(2, 1, 5).subscribe();

    const req = httpMock.expectOne((r) => r.url === '/loans/template');
    expect(req.request.params.get('templateType')).toBe('jlg');
    expect(req.request.params.get('groupId')).toBe('2');
    expect(req.request.params.get('clientId')).toBe('1');
    expect(req.request.params.get('productId')).toBe('5');
    req.flush({});
  });

  it('leaves the product out until one is chosen', () => {
    service.getJlgLoansAccountTemplateResource(2, 1).subscribe();

    const req = httpMock.expectOne((r) => r.url === '/loans/template');
    expect(req.request.params.has('productId')).toBe(false);
    req.flush({});
  });

  it('asks Fineract for the bulk template of the group, with the members and their terms for the product', () => {
    service.getJlgBulkLoansAccountTemplateResource(2, 5).subscribe();

    const req = httpMock.expectOne((r) => r.url === '/loans/template');
    expect(req.request.params.get('templateType')).toBe('jlgbulk');
    expect(req.request.params.get('groupId')).toBe('2');
    expect(req.request.params.get('productId')).toBe('5');
    expect(req.request.params.has('clientId')).toBe(false);
    req.flush({});
  });

  it('creates the loans of several members in one transaction', () => {
    const requests = [
      { requestId: 1 },
      { requestId: 2 }
    ];
    service.createJlgLoans(requests).subscribe();

    const req = httpMock.expectOne('/batches?enclosingTransaction=true');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toBe(requests);
    req.flush([]);
  });

  it('sends a loan to a group member as a jlg loan with the client and the group', () => {
    const payload = build({ clientId: 1, group: { id: 2 } });

    expect(payload.loanType).toBe('jlg');
    expect(payload.clientId).toBe(1);
    expect(payload.groupId).toBe(2);
  });

  it('leaves collateral out of a jlg loan, which Fineract would drop without an error', () => {
    const collateral = [{ type: { collateralId: 4 }, value: 2 }];
    const jlg = service.buildLoanRequestPayload(
      { principalAmount: 1000, disbursementData: [], collateral },
      { clientId: 1, group: { id: 2 } },
      [],
      'en',
      'dd MMMM yyyy'
    );
    const individual = service.buildLoanRequestPayload(
      { principalAmount: 1000, disbursementData: [], collateral },
      { clientId: 1 },
      [],
      'en',
      'dd MMMM yyyy'
    );

    expect(jlg).not.toHaveProperty('collateral');
    expect(individual.collateral).toEqual([{ clientCollateralId: 4, quantity: 2 }]);
  });

  it('keeps individual and group loans as they were', () => {
    expect(build({ clientId: 1 }).loanType).toBe('individual');
    expect(build({ clientId: 1 }).groupId).toBeUndefined();
    expect(build({ group: { id: 2 } }).loanType).toBe('group');
    expect(build({ group: { id: 2 } }).clientId).toBeUndefined();
  });

  it('formats the picked Date with dd/MM/yyyy into the charge payload dueDate', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        LoansService,
        Dates,
        DatePipe,
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2026, 0, 10), dateFormat: 'dd/MM/yyyy', language: { code: 'en' } }
        }
      ]
    });
    const realService = TestBed.inject(LoansService);
    const pickedDate = new Date(2027, 10, 5);

    const payload = realService.buildLoanRequestPayload(
      {
        principalAmount: 1000,
        disbursementData: [],
        charges: [
          { id: 1, chargeId: 1, amount: 100, dueDate: pickedDate },
          { id: 2, chargeId: 2, amount: 50, feeOnMonthDay: pickedDate },
          {
            id: 3,
            chargeId: 3,
            amount: 25,
            feeOnMonthDay: [
              11,
              5
            ]
          }
        ]
      },
      { clientId: 1 },
      [],
      'en',
      'dd/MM/yyyy'
    );

    expect(payload.charges[0].dueDate).toBe('05/11/2027');
    expect(payload.charges[1].feeOnMonthDay).toBe('05/11/2027');
    expect(payload.charges[2].feeOnMonthDay).toEqual([
      11,
      5
    ]);
  });
});

describe('LoansService - post-dated checks', () => {
  let service: LoansService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        LoansService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SettingsService, useValue: {} },
        { provide: Dates, useValue: {} }
      ]
    });
    service = TestBed.inject(LoansService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('reads the checks of a loan', () => {
    service.getPostDatedChecks('7').subscribe();

    const req = httpMock.expectOne('/loans/7/postdatedchecks');
    expect(req.request.method).toBe('GET');
    req.flush([]);
  });

  it('updates a check with editType=update', () => {
    const body = { name: 'Bank', accountNo: 12, amount: 50, locale: 'en' };
    service.updatePostDatedCheck('7', 3, body).subscribe();

    const req = httpMock.expectOne((r) => r.url === '/loans/7/postdatedchecks/3');
    expect(req.request.method).toBe('PUT');
    expect(req.request.params.get('editType')).toBe('update');
    expect(req.request.body).toEqual(body);
    req.flush({});
  });

  it('bounces a check with editType=bounced and the replacement check', () => {
    const body = { installmentId: 2, name: 'Bank', accountNo: 12, checkNo: 99, amount: 50, locale: 'en' };
    service.bouncePostDatedCheck('7', 3, body).subscribe();

    const req = httpMock.expectOne((r) => r.url === '/loans/7/postdatedchecks/3');
    expect(req.request.method).toBe('PUT');
    expect(req.request.params.get('editType')).toBe('bounced');
    expect(req.request.body).toEqual(body);
    req.flush({});
  });

  it('deletes a check', () => {
    service.deletePostDatedCheck('7', 3).subscribe();

    const req = httpMock.expectOne('/loans/7/postdatedchecks/3');
    expect(req.request.method).toBe('DELETE');
    req.flush({});
  });
});

describe('LoansService.deleteGuarantor', () => {
  let service: LoansService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        LoansService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: Dates, useValue: { formatDate: () => '23 December 2026' } }
      ]
    });
    service = TestBed.inject(LoansService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('names the active pledge of a guarantor who pledged savings', () => {
    const guarantor = {
      id: 5,
      guarantorFundingDetails: [
        { id: 2, status: { id: 300, code: 'guarantorFundStatusType.withdrawn', value: 'WITHDRAWN' } },
        { id: 3, status: { id: 100, code: 'guarantorFundStatusType.active', value: 'ACTIVE' } }
      ]
    };

    service.deleteGuarantor('39', guarantor).subscribe();

    const req = httpMock.expectOne((r) => r.method === 'DELETE' && r.url === '/loans/39/guarantors/5');
    expect(req.request.params.get('guarantorFundingId')).toBe('3');
    req.flush({ loanId: 39, resourceId: 5, subResourceId: 3 });
  });

  it('sends no pledge when no pledge of the guarantor is active', () => {
    const guarantor = {
      id: 7,
      guarantorFundingDetails: [
        { id: 4, status: { id: 300, code: 'guarantorFundStatusType.withdrawn', value: 'WITHDRAWN' } }
      ]
    };

    service.deleteGuarantor('39', guarantor).subscribe();

    const req = httpMock.expectOne((r) => r.method === 'DELETE' && r.url === '/loans/39/guarantors/7');
    expect(req.request.params.keys()).toEqual([]);
    req.flush({ loanId: 39, resourceId: 7 });
  });

  it('sends no pledge for a guarantor without one', () => {
    service.deleteGuarantor('39', { id: 6 }).subscribe();

    const req = httpMock.expectOne((r) => r.method === 'DELETE' && r.url === '/loans/39/guarantors/6');
    expect(req.request.params.keys()).toEqual([]);
    req.flush({ loanId: 39, resourceId: 6 });
  });
});

describe('LoansService - loan at a date', () => {
  let service: LoansService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        LoansService,
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SettingsService, useValue: { dateFormat: 'dd MMMM yyyy', language: { code: 'en' } } },
        { provide: Dates, useValue: { formatDate: jest.fn(() => '15 November 2026') } }
      ]
    });
    service = TestBed.inject(LoansService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('reads the loan on the date and leaves its errors to the caller', () => {
    const date = new Date(2026, 10, 15);
    let result: unknown;
    service.getLoanAtDate(7, date).subscribe((loan) => (result = loan));

    const req = httpMock.expectOne((r) => r.url === '/loans/at-date/7');
    expect(req.request.method).toBe('GET');
    expect(TestBed.inject(Dates).formatDate).toHaveBeenCalledWith(date, 'dd MMMM yyyy');
    expect(req.request.params.get('date')).toBe('15 November 2026');
    expect(req.request.params.get('dateFormat')).toBe('dd MMMM yyyy');
    expect(req.request.params.get('locale')).toBe('en');
    expect(req.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    expect(req.request.context.get(HANDLE_SESSION_EXPIRY)).toBe(true);
    expect(req.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    req.flush({ id: 7 });
    expect(result).toEqual({ id: 7 });
  });

  it('reads the current balances past the cache and leaves its errors to the caller', () => {
    service.getCurrentLoanBalance(7).subscribe();

    const req = httpMock.expectOne('/loans/7');
    expect(req.request.method).toBe('GET');
    expect(req.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    expect(req.request.context.get(HANDLE_SESSION_EXPIRY)).toBe(true);
    expect(req.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    req.flush({});
  });
});
