/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';

import { AccountTransfersService } from 'app/account-transfers/account-transfers.service';
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { AdvanceRefundData } from 'app/loans/models/loan-advance-refund.model';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from '../../../../../environments/environment';
import { RefundAdvancePaymentComponent } from './refund-advance-payment.component';

describe('RefundAdvancePaymentComponent', () => {
  const originalRbac = environment.productionModeEnableRBAC;
  const businessDate = new Date(2026, 11, 25);
  let loansService: { submitLoanActionButton: jest.Mock };
  let transfersService: { refundLoanByTransfer: jest.Mock };
  let alertService: { alert: jest.Mock };
  let pendingApproval: { handle: jest.Mock };
  let router: { navigate: jest.Mock };
  let permissions: string[];

  /** Active loan of 1,200 with 500 paid before the first installment is due. */
  function data(): AdvanceRefundData {
    return {
      loan: {
        id: 3,
        clientId: 2,
        clientOfficeId: 1,
        currency: { code: 'USD', name: 'US Dollar', decimalPlaces: 2, displaySymbol: '$' },
        paidInAdvance: { paidInAdvance: 500 },
        summary: { totalOutstanding: 700 },
        transactions: [{ type: { id: 2 }, date: [
              2026,
              12,
              23
            ], amount: 500 }]
      },
      savingsAccounts: [
        {
          id: 9,
          accountNo: '000000009',
          productName: 'Savings',
          status: { active: true },
          currency: { code: 'USD' },
          depositType: { id: 100 }
        }
      ]
    };
  }

  function createComponent(dataObject: any = data()): RefundAdvancePaymentComponent {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: ActivatedRoute, useValue: { snapshot: { params: { loanId: '3' } }, pathFromRoot: [] } },
        { provide: Router, useValue: router },
        { provide: LoansService, useValue: loansService },
        { provide: AccountTransfersService, useValue: transfersService },
        { provide: AlertService, useValue: alertService },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        { provide: PendingApprovalService, useValue: pendingApproval },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        {
          provide: Dates,
          useValue: {
            parseDate: (value: number[]) => new Date(value[0], value[1] - 1, value[2]),
            formatDate: () => '25 December 2026'
          }
        },
        {
          provide: LoanProductService,
          useValue: { isLoanProduct: true, isWorkingCapital: false, productType: { value: 'loan' } }
        },
        {
          provide: SettingsService,
          useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy', businessDate }
        }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new RefundAdvancePaymentComponent());
    component.dataObject = dataObject;
    component.ngOnInit();
    return component;
  }

  beforeEach(() => {
    environment.productionModeEnableRBAC = true;
    permissions = ['ALL_FUNCTIONS'];
    loansService = { submitLoanActionButton: jest.fn(() => of({ resourceId: 5 })) };
    transfersService = { refundLoanByTransfer: jest.fn(() => of({ resourceId: 6 })) };
    alertService = { alert: jest.fn() };
    pendingApproval = { handle: jest.fn(() => false) };
    router = { navigate: jest.fn() };
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = originalRbac;
  });

  it('starts with the whole advance payment as a cash refund', () => {
    const component = createComponent();

    expect(component.methods).toEqual([
      'cash',
      'transfer'
    ]);
    expect(component.form.value).toEqual(
      expect.objectContaining({ method: 'cash', transactionAmount: 500, transactionDate: businessDate })
    );
    expect(component.minDate).toEqual(new Date(2026, 11, 23));
    expect(component.maxDate).toBe(businessDate);
    expect(component.outstandingAfterRefund).toBe(1200);
  });

  it('limits the amount to what was paid in advance', () => {
    const component = createComponent();

    component.amountControl.setValue('500.01');
    expect(component.amountControl.getError('outOfRange')).toEqual({ min: 0.01, max: 500 });
    component.amountControl.setValue('0');
    expect(component.amountControl.hasError('outOfRange')).toBe(true);
    component.submit();

    expect(loansService.submitLoanActionButton).not.toHaveBeenCalled();
  });

  it('sends a cash refund without empty optional fields', () => {
    const component = createComponent();
    component.form.patchValue({ transactionAmount: '150' });
    component.submit();

    expect(loansService.submitLoanActionButton).toHaveBeenCalledWith(
      '3',
      { transactionDate: '25 December 2026', transactionAmount: 150, dateFormat: 'dd MMMM yyyy', locale: 'en' },
      'refundByCash',
      expect.any(String)
    );
    expect(transfersService.refundLoanByTransfer).not.toHaveBeenCalled();
    expect(alertService.alert).toHaveBeenCalledWith({
      type: 'Success',
      message: 'labels.messages.Advance payment refunded'
    });
    expect(router.navigate).toHaveBeenCalledWith(
      [
        '3',
        'transactions'
      ],
      expect.anything()
    );
  });

  it('transfers the refund to the only savings account with a default description', () => {
    const component = createComponent();
    component.form.patchValue({ method: 'transfer', transactionAmount: '100' });
    component.submit();

    expect(transfersService.refundLoanByTransfer.mock.calls[0][0]).toEqual({
      fromOfficeId: 1,
      fromClientId: 2,
      fromAccountType: 1,
      fromAccountId: 3,
      toOfficeId: 1,
      toClientId: 2,
      toAccountType: 2,
      toAccountId: 9,
      transferDate: '25 December 2026',
      transferAmount: 100,
      transferDescription: 'labels.text.Refund of an advance payment',
      dateFormat: 'dd MMMM yyyy',
      locale: 'en'
    });
    expect(loansService.submitLoanActionButton).not.toHaveBeenCalled();
  });

  it('does not send a transfer without a savings account, and allows cash again', () => {
    const component = createComponent({ ...data(), savingsAccounts: [] });
    component.form.patchValue({ method: 'transfer' });
    component.submit();
    expect(transfersService.refundLoanByTransfer).not.toHaveBeenCalled();

    component.form.patchValue({ method: 'cash' });
    component.submit();
    expect(loansService.submitLoanActionButton).toHaveBeenCalledTimes(1);
  });

  it('tells a failed account list apart from an empty one', () => {
    expect(createComponent({ ...data(), savingsAccounts: null }).savingsAccountsUnavailable).toBe(true);
    expect(createComponent({ ...data(), savingsAccounts: [] }).savingsAccountsUnavailable).toBe(false);
  });

  it('offers only cash on a group loan', () => {
    const group = data();
    group.loan.clientId = null;

    expect(createComponent(group).methods).toEqual(['cash']);
  });

  it('offers and preselects only what the user may do', () => {
    permissions = ['REFUNDBYTRANSFER_ACCOUNTTRANSFER'];
    const component = createComponent();

    expect(component.methods).toEqual(['transfer']);
    expect(component.form.value).toEqual(expect.objectContaining({ method: 'transfer', toAccountId: 9 }));
    expect(component.requiredPermission).toBe('REFUNDBYTRANSFER_ACCOUNTTRANSFER');
  });

  it('shows no outstanding preview when the loan recalculates interest', () => {
    const recalculating = data();
    recalculating.loan.isInterestRecalculationEnabled = true;

    expect(createComponent(recalculating).outstandingAfterRefund).toBeNull();
  });

  it('does not report a refund held by maker-checker as done', () => {
    pendingApproval.handle.mockReturnValue(true);
    createComponent().submit();

    expect(alertService.alert).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalled();
  });

  it('sends the refund only once while it is being saved', () => {
    loansService.submitLoanActionButton.mockReturnValue(new Subject());
    const component = createComponent();
    component.submit();
    component.submit();

    expect(loansService.submitLoanActionButton).toHaveBeenCalledTimes(1);
  });

  it('retries the identical refund with the same key when the answer was lost', () => {
    const keys = () => loansService.submitLoanActionButton.mock.calls.map((call) => call[3]);
    loansService.submitLoanActionButton.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    const component = createComponent();
    component.submit();
    component.submit();
    expect(keys()[1]).toBe(keys()[0]);

    component.form.patchValue({ transactionAmount: '150' });
    component.submit();
    expect(keys()[2]).not.toBe(keys()[0]);
  });

  it('uses a new key after Fineract refused the refund', () => {
    loansService.submitLoanActionButton.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403 })));
    const component = createComponent();
    component.submit();
    component.submit();

    const [
      first,
      second
    ] = loansService.submitLoanActionButton.mock.calls;
    expect(second[3]).not.toBe(first[3]);
  });

  it('shows that a note is too long for a transfer when the method changes', () => {
    const component = createComponent();
    component.form.patchValue({ note: 'x'.repeat(201) });
    expect(component.form.controls.note.valid).toBe(true);

    component.form.patchValue({ method: 'transfer' });
    expect(component.form.controls.note.hasError('maxlength')).toBe(true);
    expect(component.form.controls.note.touched).toBe(true);
  });

  it('refunds nothing on a Working Capital loan', () => {
    const component = createComponent({ loan: null, savingsAccounts: [] });
    component.submit();

    expect(component.refundable).toBe(0);
    expect(loansService.submitLoanActionButton).not.toHaveBeenCalled();
  });

  it('lets the user try again when Fineract refuses the refund', () => {
    loansService.submitLoanActionButton.mockReturnValue(throwError(() => ({ status: 403 })));
    const component = createComponent();
    component.submit();

    expect(component.isSubmitting).toBe(false);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('cannot be submitted when nothing was paid in advance', () => {
    const none = data();
    none.loan.paidInAdvance = { paidInAdvance: 0 };
    createComponent(none).submit();

    expect(loansService.submitLoanActionButton).not.toHaveBeenCalled();
  });
});
