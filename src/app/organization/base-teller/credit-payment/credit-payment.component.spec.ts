/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { OfficeDisabledService } from 'app/core/http/office-disabled.service';
import { OrganizationService } from 'app/organization/organization.service';
import { TellerAmlService } from '../aml/teller-aml.service';
import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faArrowLeft, faArrowRight } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { map, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from 'environments/environment';
import {
  BaseTellerService,
  CreditPaymentContext,
  CreditPaymentLoan,
  CreditPaymentReceipt
} from '../base-teller.service';
import { CreditPaymentComponent } from './credit-payment.component';

/** Fineract's ApiGlobalErrorResponse.domainRuleViolation envelope for a Savings Plugin rule code. */
function domainRule(code: string, message = 'Synthetic backend message'): HttpErrorResponse {
  return new HttpErrorResponse({
    status: 403,
    error: {
      developerMessage: 'Request was understood but caused a domain rule violation.',
      httpStatusCode: '403',
      defaultUserMessage: 'Errors contain reason for domain rule violation.',
      userMessageGlobalisationCode: 'validation.msg.domain.rule.violation',
      errors: [
        {
          developerMessage: message,
          defaultUserMessage: message,
          userMessageGlobalisationCode: `error.msg.base.teller.credit.payment.${code}`,
          parameterName: 'id',
          args: []
        }
      ]
    }
  });
}

/** Fineract's ApiGlobalErrorResponse.unAuthorized envelope. */
const notAuthorized = new HttpErrorResponse({
  status: 403,
  error: {
    httpStatusCode: '403',
    defaultUserMessage: 'Insufficient privileges to perform this action.',
    userMessageGlobalisationCode: 'error.msg.not.authorized',
    errors: [
      {
        defaultUserMessage: 'User has no authority to: READ_BASE_TELLER_CREDIT_PAYMENT',
        userMessageGlobalisationCode: 'error.msg.not.authorized',
        parameterName: 'id',
        args: []
      }
    ]
  }
});

// Exercise the retained execution and receipt code independently of the WEB-1421 release hold.
jest.mock('../aml/teller-aml-posting', () => ({ TELLER_AML_POSTING_AVAILABLE: true }));

describe('CreditPaymentComponent', () => {
  let component: CreditPaymentComponent;
  let fixture: ComponentFixture<CreditPaymentComponent>;
  let service: jest.Mocked<BaseTellerService>;
  let permissions: string[];
  let queryParams: Record<string, string>;
  const originalRbac = environment.productionModeEnableRBAC;

  const context: CreditPaymentContext = {
    businessDate: '2026-09-27',
    officeId: 1,
    tellerId: 2,
    cashierId: 3,
    denominations: [{ identifier: 'USD-10', currencyCode: 'USD', value: 10, type: 'BANKNOTE' }],
    banks: [{ id: 4, code: 'BANK', name: 'Test Bank' }],
    paymentTypes: [
      { id: 5, name: 'Cash', isCashPayment: true },
      { id: 6, name: 'Check', isCashPayment: false }
    ]
  };
  const customer = {
    clientId: 7,
    accountNo: 'C-7',
    displayName: 'Ada Lovelace',
    officeId: 1,
    officeName: 'Head Office',
    status: 'Active'
  };
  const loan: CreditPaymentLoan = {
    id: 8,
    accountNo: 'L-8',
    clientId: 7,
    clientName: 'Ada Lovelace',
    officeId: 1,
    status: 'loanStatusType.active',
    payable: true,
    currencyCode: 'USD',
    principalOutstanding: 80,
    interestOutstanding: 10,
    feeOutstanding: 5,
    penaltyOutstanding: 0,
    totalOutstanding: 95,
    principalOverdue: 20,
    interestOverdue: 2,
    feeOverdue: 0,
    penaltyOverdue: 0,
    totalOverdue: 22,
    repaymentSchedule: { periods: [{ period: 1, dueDate: [
            2026,
            10,
            1
          ], totalDueForPeriod: 20 }] },
    transactions: []
  };
  const pendingReceipt: CreditPaymentReceipt = {
    id: 9,
    receiptNumber: 'CP-1',
    status: 'PENDING_COLLECTION',
    paymentMethod: 'CHECK',
    clientId: 7,
    clientName: 'Ada Lovelace',
    loanId: 8,
    loanAccountNo: 'L-8',
    amount: 20,
    tenderAmount: 20,
    changeAmount: 0,
    currencyCode: 'USD',
    paymentTypeId: 6,
    businessDate: '2026-09-27',
    operatorId: 10,
    operatorName: 'teller',
    officeId: 1,
    tellerId: 2,
    cashierId: 3,
    createdOnUtc: '2026-09-27T10:00:00Z',
    denominations: [],
    check: {
      id: 11,
      bankId: 4,
      bankName: 'Test Bank',
      checkType: 'PERSONAL',
      checkNumber: '1001',
      classification: 'SUBJECT_TO_COLLECTION',
      status: 'PENDING_COLLECTION',
      acceptedBy: 10,
      acceptedOnUtc: '2026-09-27T10:00:00Z'
    }
  };

  beforeEach(async () => {
    permissions = [
      'READ_BASE_TELLER_CREDIT_PAYMENT',
      'CREATE_BASE_TELLER_CREDIT_PAYMENT',
      'REPRINT_BASE_TELLER_CREDIT_PAYMENT',
      'RETURN_BASE_TELLER_CREDIT_PAYMENT_CHECK',
      'AUTHORIZE_BASE_TELLER_CHECK_CLEARING',
      'REPAYMENT_LOAN'
    ];
    queryParams = {};
    service = {
      getCreditPaymentContext: jest.fn(() => of(context)),
      searchCreditPaymentCustomers: jest.fn(() => of([customer])),
      getCreditPaymentLoans: jest.fn(() => of([loan])),
      getCreditPaymentLoan: jest.fn(() => of(loan)),
      previewCreditPayment: jest.fn(() =>
        of({
          loanId: 8,
          paymentMethod: 'CASH',
          currencyCode: 'USD',
          businessDate: '2026-09-27',
          paymentAmount: 20,
          tenderAmount: 20,
          changeAmount: 0,
          principalOutstanding: 80,
          interestOutstanding: 10,
          feeOutstanding: 5,
          penaltyOutstanding: 0,
          denominations: [{ denominationId: 'USD-10', value: 10, quantity: 2 }],
          postsRepaymentOnConfirmation: true
        })
      ),
      createCreditPayment: jest.fn(() => of({ ...pendingReceipt, status: 'COMPLETED', paymentMethod: 'CASH' })),
      getCreditPaymentReceipt: jest.fn(() => of(pendingReceipt)),
      clearCreditPaymentCheck: jest.fn(() => of({ ...pendingReceipt, status: 'CLEARED' })),
      returnCreditPaymentCheck: jest.fn(() => of({ ...pendingReceipt, status: 'RETURNED' }))
    } as unknown as jest.Mocked<BaseTellerService>;

    await TestBed.configureTestingModule({
      imports: [
        CreditPaymentComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: OrganizationService,
          useValue: { getOfficeProfile: (officeId: number) => of({ officeId, status: 'ACTIVE' }) }
        },
        { provide: BaseTellerService, useValue: service },
        { provide: TellerAmlService, useValue: { hasPermission: () => false } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              get queryParamMap() {
                return convertToParamMap(queryParams);
              }
            }
          }
        },
        provideAnimationsAsync()
      ]
    }).compileComponents();

    TestBed.inject(FaIconLibrary).addIcons(faArrowLeft, faArrowRight);
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    create();
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = originalRbac;
  });

  /** Creates the screen, which loads its context, so each test controls the first response. */
  function create(): void {
    fixture = TestBed.createComponent(CreditPaymentComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function text(): string {
    return fixture.nativeElement.textContent;
  }

  function selectLoan(): void {
    component.selectCustomer(customer);
    component.selectLoan(loan);
  }

  it('loads backend context and searches customers', () => {
    component.customerForm.controls.search.setValue('Ada');
    component.searchCustomers();

    expect(service.getCreditPaymentContext).toHaveBeenCalledTimes(1);
    expect(service.searchCreditPaymentCustomers).toHaveBeenCalledWith('Ada');
    expect(component.customers).toEqual([customer]);
  });

  it('loads only backend-payable loans and renders authoritative balances', () => {
    service.getCreditPaymentLoans.mockReturnValue(
      of([
        { ...loan, id: 99, payable: false },
        loan
      ])
    );
    component.selectCustomer(customer);
    component.selectLoan(loan);

    expect(component.loans).toEqual([loan]);
    expect(component.selectedLoan?.totalOutstanding).toBe(95);
    expect(component.selectedLoan?.totalOverdue).toBe(22);
  });

  it('discards a stale loan list after the customer selection is reset', () => {
    const loansResponse = new Subject<CreditPaymentLoan[]>();
    service.getCreditPaymentLoans.mockReturnValue(loansResponse);
    component.selectCustomer(customer);

    component.customerForm.controls.search.setValue('Grace');
    component.searchCustomers();
    loansResponse.next([loan]);

    expect(component.selectedCustomer).toBeUndefined();
    expect(component.loans).toEqual([]);
  });

  it('discards stale loan details after a different customer is selected', () => {
    const loanResponse = new Subject<CreditPaymentLoan>();
    service.getCreditPaymentLoan.mockReturnValue(loanResponse);
    component.selectCustomer(customer);
    component.selectLoan(loan);

    service.getCreditPaymentLoans.mockReturnValue(of([]));
    component.selectCustomer({ ...customer, clientId: 12, accountNo: 'C-12', displayName: 'Grace Hopper' });
    loanResponse.next(loan);

    expect(component.selectedCustomer?.clientId).toBe(12);
    expect(component.selectedLoan).toBeUndefined();
  });

  it('calculates cash denomination subtotals with decimal-safe units and previews the exact request', () => {
    selectLoan();
    component.paymentForm.patchValue({ amount: '20', paymentTypeId: 5 });
    component.denominations.at(0).controls.quantity.setValue(2);
    component.requestPreview();

    expect(component.totalCash).toBe('20');
    expect(component.changeAmount).toBe('0');
    expect(service.previewCreditPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        clientId: 7,
        loanId: 8,
        paymentMethod: 'CASH',
        paymentTypeId: 5,
        denominations: [{ denominationId: 'USD-10', value: '10', quantity: 2 }]
      })
    );
  });

  it('blocks a previously previewed payment if the branch closes before confirmation', () => {
    selectLoan();
    component.paymentForm.patchValue({ amount: '20', paymentTypeId: 5 });
    component.denominations.at(0).controls.quantity.setValue(2);
    component.requestPreview();
    expect(component.preview).toBeTruthy();
    jest
      .spyOn(TestBed.inject(OrganizationService), 'getOfficeProfile')
      .mockReturnValue(of({ officeId: 1, officeType: 'FIXED', status: 'DISABLED', statusReason: 'Maintenance' }));
    TestBed.inject(OfficeDisabledService).report({ userMessageGlobalisationCode: 'error.msg.office.disabled' });
    fixture.detectChanges();
    component.submitPayment();
    expect(text()).toContain('Maintenance');
    expect(service.createCreditPayment).not.toHaveBeenCalled();
  });

  it('prevents duplicate submission while the original request is pending', () => {
    const response = new Subject<CreditPaymentReceipt>();
    service.createCreditPayment.mockReturnValue(response);
    selectLoan();
    component.preview = {
      loanId: 8,
      paymentMethod: 'CASH',
      currencyCode: 'USD',
      businessDate: '2026-09-27',
      paymentAmount: 20,
      tenderAmount: 20,
      changeAmount: 0,
      principalOutstanding: 80,
      interestOutstanding: 10,
      feeOutstanding: 5,
      penaltyOutstanding: 0,
      denominations: [],
      postsRepaymentOnConfirmation: true
    };

    component.submitPayment();
    component.submitPayment();

    expect(service.createCreditPayment).toHaveBeenCalledTimes(1);
  });

  it('only replays the unchanged uncertain payment at a disabled branch', () => {
    selectLoan();
    component.paymentForm.patchValue({ amount: '20', paymentTypeId: 5 });
    component.denominations.at(0).controls.quantity.setValue(2);
    component.requestPreview();
    const blocked = jest.fn(() => true);
    Object.assign(component, { branchStatus: () => ({ blocked }) });
    component.submitPayment();
    expect(service.createCreditPayment).not.toHaveBeenCalled();
    blocked.mockReturnValue(false);
    service.createCreditPayment.mockReturnValueOnce(throwError(() => ({ status: 0 })));
    component.submitPayment();
    blocked.mockReturnValue(true);
    expect(component.canReplayPayment()).toBe(true);
    component.submitPayment();
    expect(service.createCreditPayment.mock.calls[1][0]).toEqual(service.createCreditPayment.mock.calls[0][0]);
    expect(component.canReplayPayment()).toBe(false);
  });

  it('keeps the idempotency key for retries and rotates it after a new successful preview', () => {
    service.createCreditPayment.mockReturnValue(throwError(() => new Error('Submission failed')));
    selectLoan();
    component.paymentForm.patchValue({ amount: '20', paymentTypeId: 5 });
    component.denominations.at(0).controls.quantity.setValue(2);
    component.requestPreview();

    component.submitPayment();
    component.submitPayment();

    const firstKey = service.createCreditPayment.mock.calls[0][0].idempotencyKey;
    expect(firstKey).toBeTruthy();
    expect(service.createCreditPayment.mock.calls[1][0].idempotencyKey).toBe(firstKey);

    component.paymentForm.controls.amount.setValue('10');
    const originalPreview = service.previewCreditPayment.getMockImplementation()!;
    service.previewCreditPayment.mockImplementationOnce((request) =>
      originalPreview(request).pipe(map((preview) => ({ ...preview, paymentAmount: 10 })))
    );
    component.requestPreview();
    component.submitPayment();

    expect(service.createCreditPayment.mock.calls[2][0].idempotencyKey).not.toBe(firstKey);
  });

  it('keeps a subject-to-collection receipt pending without a loan transaction', () => {
    component.receipt = pendingReceipt;
    fixture.detectChanges();

    expect(component.receipt.status).toBe('PENDING_COLLECTION');
    expect(component.receipt.loanTransactionId).toBeUndefined();
    expect(fixture.nativeElement.textContent).toContain('creditPayment.messages.pendingReceipt');
  });

  it('keeps authorized clearance and return available for pending checks after closure', () => {
    component.receipt = pendingReceipt;
    jest
      .spyOn(TestBed.inject(OrganizationService), 'getOfficeProfile')
      .mockReturnValue(of({ officeId: 1, officeType: 'FIXED', status: 'DISABLED' }));
    TestBed.inject(OfficeDisabledService).report({ userMessageGlobalisationCode: 'error.msg.office.disabled' });
    fixture.detectChanges();
    component.clearCheck();
    expect(service.clearCreditPaymentCheck).toHaveBeenCalledTimes(1);
    component.receipt = pendingReceipt;
    component.returnForm.controls.reason.setValue('NSF');
    component.returnCheck();
    expect(service.returnCreditPaymentCheck).toHaveBeenCalledWith(11, expect.objectContaining({ reason: 'NSF' }));
  });

  it('clears and returns only pending checks using the backend transitions', () => {
    component.receipt = pendingReceipt;
    component.clearCheck();
    expect(service.clearCreditPaymentCheck).toHaveBeenCalledWith(
      11,
      expect.objectContaining({ idempotencyKey: expect.any(String) })
    );

    component.receipt = pendingReceipt;
    component.returnForm.controls.reason.setValue('NSF');
    component.returnCheck();
    expect(service.returnCreditPaymentCheck).toHaveBeenCalledWith(
      11,
      expect.objectContaining({ idempotencyKey: expect.any(String), reason: 'NSF' })
    );
  });

  it('surfaces backend validation failures without inventing local financial state', () => {
    service.previewCreditPayment.mockReturnValue(
      throwError(() => ({ error: { errors: [{ defaultUserMessage: 'Payment type does not match.' }] } }))
    );
    selectLoan();
    component.paymentForm.patchValue({ amount: '20', paymentTypeId: 5 });
    component.denominations.at(0).controls.quantity.setValue(2);
    component.requestPreview();

    expect(component.errorMessage).toBe('Payment type does not match.');
    expect(component.preview).toBeUndefined();
  });

  describe('teller configuration recovery', () => {
    const recoveryLinks = (): string[] =>
      Array.from<HTMLAnchorElement>(fixture.nativeElement.querySelectorAll('.configuration-recovery a')).map(
        (link) => link.getAttribute('href') ?? ''
      );
    const retryButton = (): HTMLButtonElement | null =>
      fixture.nativeElement.querySelector('.configuration-recovery button');
    const stepper = (): Element | null => fixture.nativeElement.querySelector('mat-stepper');

    function failFirstLoad(error: unknown): void {
      service.getCreditPaymentContext.mockReturnValue(throwError(() => error));
      create();
    }

    function preparePreview(): void {
      selectLoan();
      component.paymentForm.patchValue({ amount: '20', paymentTypeId: 5 });
      component.denominations.at(0).controls.quantity.setValue(2);
      component.requestPreview();
    }

    it('loads the context with local error handling and enables the workflow only for a complete context', () => {
      expect(service.getCreditPaymentContext).toHaveBeenCalledWith({ localErrors: true });
      expect(component.context).toEqual(context);
      expect(stepper()).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.configuration-recovery')).toBeNull();
    });

    it('replaces the recorded staff and office failure with one specific, actionable message', () => {
      environment.productionModeEnableRBAC = true;
      permissions = [
        ...permissions,
        'READ_USER',
        'READ_STAFF'
      ];
      failFirstLoad(domainRule('cashier.context.required', 'Authenticated user must be linked to staff and office.'));

      expect(component.contextIssue).toBe('contextRequired');
      expect(component.context).toBeUndefined();
      expect(text()).toContain('creditPayment.configuration.contextRequired.title');
      expect(text()).toContain('creditPayment.configuration.contextRequired.message');
      expect(text()).toContain('creditPayment.configuration.blocked');
      expect(recoveryLinks()).toEqual([
        '/appusers',
        '/organization/employees'
      ]);
      expect(retryButton()?.textContent).toContain('creditPayment.configuration.retry');
      expect(text()).not.toContain('Authenticated user must be linked to staff and office.');
      expect(text()).not.toContain('creditPayment.errors.configuration');
      expect(component.errorMessage).toBe('');
      expect(stepper()).toBeNull();
    });

    it.each([
      [
        'cashier.context.required',
        'contextRequired'
      ],
      [
        'cashier.office.required',
        'officeRequired'
      ],
      [
        'cashier.context.changed',
        'contextChanged'
      ],
      [
        'cashier.staff.inactive',
        'staffInactive'
      ],
      [
        'cashier.office.mismatch',
        'officeMismatch'
      ],
      [
        'cashier.not.allocated',
        'cashierNotAllocated'
      ],
      [
        'cashier.allocation.ambiguous',
        'allocationAmbiguous'
      ]
    ])('maps the verified %s rule to a recovery state without choosing a cashier', (code, issue) => {
      failFirstLoad(domainRule(code));

      expect(component.contextIssue).toBe(issue);
      expect(component.context).toBeUndefined();
      expect(component.canRetryContext).toBe(true);
      expect(text()).toContain(`creditPayment.configuration.${issue}.title`);
      expect(stepper()).toBeNull();
    });

    it('offers teller management only to operators allowed to open it', () => {
      environment.productionModeEnableRBAC = true;
      failFirstLoad(domainRule('cashier.not.allocated'));

      expect(recoveryLinks()).toEqual([]);
      expect(text()).toContain('creditPayment.configuration.contactAdministrator');
      expect(retryButton()).not.toBeNull();

      permissions = [
        ...permissions,
        'READ_TELLER'
      ];
      failFirstLoad(domainRule('cashier.not.allocated'));

      expect(recoveryLinks()).toEqual(['/organization/tellers']);
      expect(text()).not.toContain('creditPayment.configuration.contactAdministrator');
    });

    it.each([
      [
        'a missing permission',
        notAuthorized,
        'forbidden'
      ],
      [
        'a denial without a structured body',
        new HttpErrorResponse({ status: 403 }),
        'forbidden'
      ],
      [
        'an expired session',
        new HttpErrorResponse({ status: 401 }),
        'sessionExpired'
      ]
    ])('reports %s without suggesting that a retry will help', (_, error, issue) => {
      failFirstLoad(error);

      expect(component.contextIssue).toBe(issue);
      expect(retryButton()).toBeNull();
      expect(recoveryLinks()).toEqual([]);
      expect(text()).not.toContain('creditPayment.configuration.blocked');
    });

    it.each([
      [
        'a network failure',
        new HttpErrorResponse({ status: 0 }),
        'unavailable'
      ],
      [
        'a server failure',
        new HttpErrorResponse({ status: 503 }),
        'unavailable'
      ],
      // Classification uses the code only: the recorded English text under another code is not a staff issue.
      [
        'an unknown rule code',
        domainRule('future.rule', 'Authenticated user must be linked to staff and office.'),
        'unknown'
      ],
      [
        'an unexpected failure',
        new Error('Raw client detail'),
        'unknown'
      ]
    ])('reports %s with a retry and a localized fallback', (_, error, issue) => {
      failFirstLoad(error);

      expect(component.contextIssue).toBe(issue);
      expect(retryButton()).not.toBeNull();
      expect(text()).toContain(
        issue === 'unknown' ? 'creditPayment.errors.configuration' : 'creditPayment.configuration.unavailable.message'
      );
      expect(text()).not.toContain('Authenticated user must be linked');
      expect(text()).not.toContain('Raw client detail');
    });

    it.each([
      [
        'a missing cashier',
        { ...context, cashierId: undefined }
      ],
      [
        'a non-positive teller',
        { ...context, tellerId: 0 }
      ],
      [
        'an unparseable business date',
        { ...context, businessDate: '27/09/2026' }
      ],
      [
        'a missing bank list',
        { ...context, banks: null }
      ],
      [
        'an empty body',
        null
      ]
    ])('rejects a context with %s instead of enabling payments', (_, response) => {
      service.getCreditPaymentContext.mockReturnValue(of(response as unknown as CreditPaymentContext));
      create();

      expect(component.context).toBeUndefined();
      expect(component.contextIssue).toBe('invalidResponse');
      expect(stepper()).toBeNull();
    });

    it('sends one retry at a time and keeps the recovery state visible while it is pending', () => {
      failFirstLoad(domainRule('cashier.not.allocated'));
      const response = new Subject<CreditPaymentContext>();
      service.getCreditPaymentContext.mockClear();
      service.getCreditPaymentContext.mockReturnValue(response);

      retryButton()?.click();
      component.loadContext();
      fixture.detectChanges();

      expect(service.getCreditPaymentContext).toHaveBeenCalledTimes(1);
      expect(retryButton()?.disabled).toBe(true);
      expect(component.context).toBeUndefined();
    });

    it('ignores a context response that arrives after the screen is closed', () => {
      const response = new Subject<CreditPaymentContext>();
      service.getCreditPaymentContext.mockReturnValue(response);
      create();
      expect(fixture.nativeElement.querySelector('.loading-state')).not.toBeNull();

      fixture.destroy();
      response.next(context);

      expect(response.observed).toBe(false);
      expect(component.context).toBeUndefined();
    });

    it('restores the existing payment workflow when Retry Configuration loads a corrected context', () => {
      failFirstLoad(domainRule('cashier.context.required'));
      service.getCreditPaymentContext.mockReturnValue(of(context));

      retryButton()?.click();
      fixture.detectChanges();

      expect(component.contextIssue).toBeUndefined();
      expect(fixture.nativeElement.querySelector('.configuration-recovery')).toBeNull();
      expect(stepper()).not.toBeNull();
      expect(fixture.nativeElement.querySelector('.context-summary').textContent).toContain('2026-09-27');
      preparePreview();
      expect(service.previewCreditPayment).toHaveBeenCalledWith(
        expect.objectContaining({ transactionDate: '2026-09-27', paymentMethod: 'CASH' })
      );
    });

    it('discards a loaded context when a later reload fails, so nothing can be previewed or submitted', () => {
      preparePreview();
      expect(component.preview).toBeDefined();
      service.getCreditPaymentContext.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));

      component.loadContext();
      component.requestPreview();
      component.submitPayment();

      expect(component.context).toBeUndefined();
      expect(component.preview).toBeUndefined();
      expect(service.previewCreditPayment).toHaveBeenCalledTimes(1);
      expect(service.createCreditPayment).not.toHaveBeenCalled();
    });

    it('stops at the recovery state when the backend rejects a payment for its teller configuration', () => {
      preparePreview();
      service.createCreditPayment.mockReturnValue(throwError(() => domainRule('cashier.not.allocated')));

      component.submitPayment();
      component.submitPayment();
      fixture.detectChanges();

      expect(service.createCreditPayment).toHaveBeenCalledTimes(1);
      expect(component.contextIssue).toBe('cashierNotAllocated');
      expect(component.preview).toBeUndefined();
      expect(component.errorMessage).toBe('');
      expect(stepper()).toBeNull();
    });

    it('returns an in-progress payment to review against the corrected configuration', () => {
      preparePreview();
      component.paymentForm.controls.amount.setValue('30');
      component.denominations.at(0).controls.quantity.setValue(3);
      service.previewCreditPayment.mockReturnValue(throwError(() => domainRule('cashier.staff.inactive')));
      component.selectedStepIndex = 3;
      component.requestPreview();
      expect(component.contextIssue).toBe('staffInactive');

      service.getCreditPaymentLoan.mockClear();
      service.getCreditPaymentContext.mockReturnValue(
        of({
          ...context,
          cashierId: 31,
          denominations: [
            ...context.denominations,
            { identifier: 'USD-20', currencyCode: 'USD', value: 20, type: 'BANKNOTE' }
          ]
        })
      );
      component.loadContext();

      expect(component.context?.cashierId).toBe(31);
      expect(component.selectedStepIndex).toBe(2);
      expect(component.preview).toBeUndefined();
      expect(component.selectedLoan?.id).toBe(8);
      expect(service.getCreditPaymentLoan).toHaveBeenCalledWith(8);
      expect(component.paymentForm.controls.paymentTypeId.value).toBe(5);
      expect(component.denominations.controls.map((row) => row.controls.denominationId.value)).toEqual([
        'USD-10',
        'USD-20'
      ]);
      expect(component.totalCash).toBe('0');
    });

    it('keeps cash counts when the corrected configuration offers the same denominations', () => {
      preparePreview();
      service.previewCreditPayment.mockReturnValue(throwError(() => domainRule('cashier.not.allocated')));
      component.paymentForm.controls.amount.setValue('10');
      component.requestPreview();

      component.loadContext();

      expect(component.context).toEqual(context);
      expect(component.totalCash).toBe('20');
    });

    it('keeps cash payments available when no check bank is configured', () => {
      service.getCreditPaymentContext.mockReturnValue(of({ ...context, banks: [] }));
      create();
      preparePreview();
      fixture.detectChanges();

      expect(component.cashAvailable).toBe(true);
      expect(component.checkAvailable).toBe(false);
      expect(service.previewCreditPayment).toHaveBeenCalledWith(expect.objectContaining({ paymentMethod: 'CASH' }));
      expect(component.preview).toBeDefined();
      expect(text()).toContain('creditPayment.configuration.methods.checkNoBanks');
      expect(text()).not.toContain('creditPayment.configuration.methods.cashUnavailable');
    });

    it('selects check payments when only check payments are configured', () => {
      service.getCreditPaymentContext.mockReturnValue(
        of({ ...context, paymentTypes: [{ id: 6, name: 'Check', isCashPayment: false }] })
      );
      create();
      fixture.detectChanges();

      expect(component.paymentMethod).toBe('CHECK');
      expect(component.cashAvailable).toBe(false);
      expect(component.paymentForm.controls.paymentTypeId.value).toBe(6);
      expect(text()).toContain('creditPayment.configuration.methods.cashUnavailable');
      expect(text()).not.toContain('creditPayment.configuration.methods.checkNoBanks');

      component.newPayment();

      expect(component.paymentMethod).toBe('CHECK');
      expect(component.checkAvailable).toBe(true);
      expect(component.paymentForm.controls.paymentTypeId.value).toBe(6);
    });

    it('starts a new payment with cash when cash is configured', () => {
      component.paymentForm.controls.paymentMethod.setValue('CHECK');

      component.newPayment();

      expect(component.paymentMethod).toBe('CASH');
      expect(component.paymentForm.controls.paymentTypeId.value).toBe(5);
    });

    it('applies a loan refresh only while it matches the selected customer and loan', () => {
      preparePreview();
      service.previewCreditPayment.mockReturnValue(throwError(() => domainRule('cashier.not.allocated')));
      component.paymentForm.controls.amount.setValue('10');
      component.requestPreview();
      const refresh = new Subject<CreditPaymentLoan>();
      service.getCreditPaymentLoan.mockReturnValue(refresh);
      component.loadContext();

      refresh.next({ ...loan, clientId: 99 });
      expect(component.selectedLoan).toEqual(loan);

      refresh.next({ ...loan, totalOutstanding: 75 });
      expect(component.selectedLoan?.totalOutstanding).toBe(75);

      service.getCreditPaymentLoans.mockReturnValue(of([]));
      component.selectCustomer({ ...customer, clientId: 12, accountNo: 'C-12', displayName: 'Grace Hopper' });
      refresh.next(loan);

      expect(component.selectedCustomer?.clientId).toBe(12);
      expect(component.selectedLoan).toBeUndefined();
    });

    it('explains a missing check payment type separately from missing banks', () => {
      service.getCreditPaymentContext.mockReturnValue(
        of({ ...context, paymentTypes: [{ id: 5, name: 'Cash', isCashPayment: true }] })
      );
      create();
      fixture.detectChanges();

      expect(component.checkAvailable).toBe(false);
      expect(text()).toContain('creditPayment.configuration.methods.checkNoPaymentType');
      expect(text()).not.toContain('creditPayment.configuration.methods.checkNoBanks');
    });

    it('shows an issued receipt while the teller context is unavailable, without check transitions', () => {
      queryParams = { receiptNumber: 'CP-1' };
      failFirstLoad(domainRule('cashier.not.allocated'));

      expect(service.getCreditPaymentReceipt).toHaveBeenCalledWith('CP-1');
      expect(text()).toContain('CP-1');
      expect(text()).toContain('creditPayment.messages.pendingReceipt');
      expect(text()).toContain('creditPayment.actions.reprint');
      expect(text()).not.toContain('creditPayment.actions.clearCheck');
      expect(text()).not.toContain('creditPayment.actions.returnCheck');
      expect(text()).not.toContain('creditPayment.actions.newPayment');
      expect(stepper()).toBeNull();
    });

    it('does not retrieve a receipt without reprint permission', () => {
      environment.productionModeEnableRBAC = true;
      permissions = permissions.filter((permission) => permission !== 'REPRINT_BASE_TELLER_CREDIT_PAYMENT');
      queryParams = { receiptNumber: 'CP-1' };
      service.getCreditPaymentReceipt.mockClear();
      failFirstLoad(domainRule('cashier.not.allocated'));

      expect(service.getCreditPaymentReceipt).not.toHaveBeenCalled();
    });
  });
});
