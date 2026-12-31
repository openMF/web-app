/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { FormBuilder } from '@angular/forms';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { AlertService } from 'app/core/alert/alert.service';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { PenaltyManagementService } from 'app/loans/services/penalty-management.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { MakeRepaymentComponent } from './make-repayment.component';

/**
 * This screen is shared by term, progressive and Working Capital loans, so the tests that matter most here are the
 * ones proving the Working Capital re-quote stays off the other two product types entirely.
 */
describe('MakeRepaymentComponent', () => {
  const businessDate = new Date(2026, 0, 10);

  const template = {
    actionName: 'Make Repayment',
    expectedAmount: 8000,
    currency: { code: 'EUR', displaySymbol: '€' },
    paymentTypeOptions: [{ id: 1, name: 'Money Transfer' }],
    classificationOptions: [{ id: 7, name: 'D00' }]
  };

  let loansServiceStub: any;
  let penaltyServiceProvider: any;

  /**
   * Builds the component against stubbed collaborators and runs ngOnInit, without rendering the template.
   * @param isWorkingCapital Which product type the screen is serving.
   * @param dataObject The resolved template.
   * @returns The initialised component.
   */
  function createComponent(isWorkingCapital: boolean, dataObject: any = template): MakeRepaymentComponent {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: ActivatedRoute, useValue: { snapshot: { params: { loanId: '1' } } } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: LoansService, useValue: loansServiceStub },
        {
          provide: LoanProductService,
          useValue: {
            isLoanProduct: !isWorkingCapital,
            isWorkingCapital,
            loanAccountPath: 'loans',
            productType: { value: isWorkingCapital ? 'workingCapital' : 'loan' }
          }
        },
        {
          provide: SettingsService,
          useValue: { businessDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        {
          provide: Dates,
          useValue: {
            formatDate: (date: Date) =>
              date instanceof Date ? `${date.getDate()} January ${date.getFullYear()}` : String(date)
          }
        },
        penaltyServiceProvider,
        { provide: AlertService, useValue: { alert: jest.fn() } },
        { provide: TranslateService, useValue: { instant: (key: string) => key } }
      ]
    });

    const component = TestBed.runInInjectionContext(() => new MakeRepaymentComponent());
    component.dataObject = dataObject;
    component.ngOnInit();
    return component;
  }

  beforeEach(() => {
    loansServiceStub = {
      getWorkingCapitalLoanTransactionTemplate: jest.fn().mockReturnValue(of({ ...template, expectedAmount: 9000 }))
    };
    penaltyServiceProvider = { provide: PenaltyManagementService, useValue: { loadPenalties: jest.fn(() => of([])) } };
  });

  it('re-quotes the amount for Working Capital when the transaction date changes', () => {
    const component = createComponent(true);

    component.repaymentLoanForm.controls['transactionDate'].setValue(new Date(2026, 0, 5));

    expect(loansServiceStub.getWorkingCapitalLoanTransactionTemplate).toHaveBeenCalledWith(
      '1',
      'repayment',
      '5 January 2026'
    );
    expect(component.repaymentLoanForm.value.transactionAmount).toBe(9000);
    expect(component.isQuoteLoading).toBe(false);
  });

  it('issues no template request for a term or progressive loan, whatever the date is set to', () => {
    // The re-quote is gated on the product type rather than on the shape of the payload, so the two other product
    // types this screen serves keep issuing no request at all.
    const component = createComponent(false);

    component.repaymentLoanForm.controls['transactionDate'].setValue(new Date(2026, 0, 5));

    expect(loansServiceStub.getWorkingCapitalLoanTransactionTemplate).not.toHaveBeenCalled();
  });

  it('blocks submitting while a re-quote is in flight, so a stale amount cannot be posted', () => {
    const component = createComponent(true);
    const inFlight = new Subject<any>();
    loansServiceStub.getWorkingCapitalLoanTransactionTemplate.mockReturnValue(inFlight.asObservable());

    component.repaymentLoanForm.controls['transactionDate'].setValue(new Date(2026, 0, 5));

    expect(component.isQuoteLoading).toBe(true);
    component.submit();
    expect(component.isSubmitting).toBe(false);

    inFlight.next({ ...template, expectedAmount: 9000 });
    expect(component.isQuoteLoading).toBe(false);
  });

  it('keeps the previous amount when a re-quote fails', () => {
    const component = createComponent(true);
    loansServiceStub.getWorkingCapitalLoanTransactionTemplate.mockReturnValue(throwError(() => new Error('boom')));

    component.repaymentLoanForm.controls['transactionDate'].setValue(new Date(2026, 0, 5));

    expect(component.repaymentLoanForm.value.transactionAmount).toBe(8000);
    expect(component.isQuoteLoading).toBe(false);
  });

  it('refuses to submit an amount quoted for a different date after a failed re-quote', () => {
    const component = createComponent(true);
    loansServiceStub.getWorkingCapitalLoanTransactionTemplate.mockReturnValue(throwError(() => new Error('boom')));

    component.repaymentLoanForm.controls['transactionDate'].setValue(new Date(2026, 0, 5));
    component.submit();

    expect(component.isQuoteStale).toBe(true);
    expect(component.isSubmitting).toBe(false);
  });

  it('retries the same date after a failed re-quote instead of swallowing it as a duplicate', () => {
    const component = createComponent(true);
    loansServiceStub.getWorkingCapitalLoanTransactionTemplate.mockReturnValueOnce(throwError(() => new Error('boom')));

    component.repaymentLoanForm.controls['transactionDate'].setValue(new Date(2026, 0, 5));
    component.repaymentLoanForm.controls['transactionDate'].setValue(new Date(2026, 0, 5));

    expect(loansServiceStub.getWorkingCapitalLoanTransactionTemplate).toHaveBeenCalledTimes(2);
    expect(component.isQuoteStale).toBe(false);
    expect(component.repaymentLoanForm.value.transactionAmount).toBe(9000);
  });

  it('quotes the goodwill credit template rather than the repayment one for a goodwill credit', () => {
    // Working Capital serves a goodwill credit from its own template; asking for the repayment one would prefill an
    // amount from a different command.
    const component = createComponent(true, { ...template, actionName: 'Goodwill Credit' });

    component.repaymentLoanForm.controls['transactionDate'].setValue(new Date(2026, 0, 5));

    expect(loansServiceStub.getWorkingCapitalLoanTransactionTemplate).toHaveBeenCalledWith(
      '1',
      'goodwillCredit',
      '5 January 2026'
    );
    expect(component).toBeTruthy();
  });

  it('quotes the repayment template for a payout refund, which has no template of its own', () => {
    const component = createComponent(true, { ...template, actionName: 'Payout Refund' });

    component.repaymentLoanForm.controls['transactionDate'].setValue(new Date(2026, 0, 5));

    expect(loansServiceStub.getWorkingCapitalLoanTransactionTemplate).toHaveBeenCalledWith(
      '1',
      'repayment',
      '5 January 2026'
    );
  });

  it('sends feeRefundCalculation false only when Skip Fee Refund is checked on MIR', () => {
    loansServiceStub.submitLoanActionButton = jest.fn().mockReturnValue(of({ resourceId: 1 }));
    const component = createComponent(false, {
      ...template,
      actionName: 'Merchant Issued Refund',
      type: { code: 'loanTransactionType.merchantIssuedRefund' }
    });
    component.command = 'merchantIssuedRefund';
    component.repaymentLoanForm.patchValue({
      transactionAmount: 100,
      skipFeeRefund: true,
      skipInterestRefund: false
    });

    component.submit();

    expect(loansServiceStub.submitLoanActionButton).toHaveBeenCalledWith(
      '1',
      expect.objectContaining({ feeRefundCalculation: false }),
      'merchantIssuedRefund'
    );
    const payload = loansServiceStub.submitLoanActionButton.mock.calls[0][1];
    expect(payload).not.toHaveProperty('skipFeeRefund');
    expect(payload).not.toHaveProperty('interestRefundCalculation');
  });

  it('omits feeRefundCalculation when Skip Fee Refund is unchecked', () => {
    loansServiceStub.submitLoanActionButton = jest.fn().mockReturnValue(of({ resourceId: 1 }));
    const component = createComponent(false, {
      ...template,
      actionName: 'Payout Refund',
      type: { code: 'loanTransactionType.payoutRefund' }
    });
    component.command = 'payoutRefund';
    component.repaymentLoanForm.patchValue({
      transactionAmount: 100,
      skipFeeRefund: false
    });

    component.submit();

    const payload = loansServiceStub.submitLoanActionButton.mock.calls[0][1];
    expect(payload).not.toHaveProperty('feeRefundCalculation');
    expect(payload).not.toHaveProperty('skipFeeRefund');
  });

  describe('waiving penalties with a repayment', () => {
    /**
     * Builds a term loan repayment with the real penalty service, the given penalties selected for waiving.
     * @param penaltyIds The penalty charges on the loan, all of them selected.
     * @param templateFields More fields of the repayment template.
     * @returns The initialised component.
     */
    function createRepaymentWithPenalties(penaltyIds: number[], templateFields: any = {}): MakeRepaymentComponent {
      loansServiceStub.getLoanCharges = jest.fn(() =>
        of(penaltyIds.map((id: number) => ({ id, name: 'Late fee', penalty: true, amountOutstanding: 25 })))
      );
      loansServiceStub.executeLoansAccountChargesCommand = jest.fn(() => of({}));
      loansServiceStub.submitLoanActionButton = jest.fn(() => of({ resourceId: 9 }));
      loansServiceStub.getLoanActionTemplate = jest.fn(() => of({ ...template, amount: 100, ...templateFields }));
      penaltyServiceProvider = PenaltyManagementService;
      const component = createComponent(false, { ...template, amount: 100, ...templateFields });
      component.toggleWaivePenalties();
      component.toggleSelectAllPenalties();
      return component;
    }

    it('does not waive a penalty again when Submit is pressed after a refused repayment', () => {
      const component = createRepaymentWithPenalties([3]);
      loansServiceStub.submitLoanActionButton.mockReturnValueOnce(throwError(() => ({ status: 403 })));
      loansServiceStub.getLoanActionTemplate.mockReturnValueOnce(of({ ...template, amount: 75 }));

      component.submit();
      expect(component.isSubmitting).toBe(false);
      component.submit();

      expect(loansServiceStub.executeLoansAccountChargesCommand).toHaveBeenCalledTimes(1);
      expect(loansServiceStub.executeLoansAccountChargesCommand).toHaveBeenCalledWith('loans', '1', 'waive', {}, 3);
      expect(loansServiceStub.submitLoanActionButton).toHaveBeenCalledTimes(2);
      expect(loansServiceStub.submitLoanActionButton).toHaveBeenLastCalledWith(
        '1',
        expect.objectContaining({ transactionAmount: 75 }),
        'repayment'
      );
    });

    it('waives only the penalties that are left when one waive of several was refused', () => {
      const component = createRepaymentWithPenalties([
        3,
        4
      ]);
      loansServiceStub.executeLoansAccountChargesCommand
        .mockReturnValueOnce(of({}))
        .mockReturnValueOnce(throwError(() => ({ status: 403 })));
      loansServiceStub.getLoanActionTemplate.mockReturnValueOnce(of({ ...template, amount: 75 }));

      component.submit();
      expect(loansServiceStub.submitLoanActionButton).not.toHaveBeenCalled();
      component.submit();

      const waivedIds = loansServiceStub.executeLoansAccountChargesCommand.mock.calls.map((call: any[]) => call[4]);
      expect(waivedIds).toEqual([
        3,
        4,
        4
      ]);
      expect(loansServiceStub.submitLoanActionButton).toHaveBeenCalledTimes(1);
      expect(loansServiceStub.submitLoanActionButton).toHaveBeenCalledWith(
        '1',
        expect.objectContaining({ transactionAmount: 50 }),
        'repayment'
      );
    });

    it('uses the amount Fineract expects after the waive when Waive Penalties is turned off after a refused repayment', () => {
      // Penalty 3 is in the amount and is waived, penalty 4 stays on the list.
      const component = createRepaymentWithPenalties(
        [
          3,
          4
        ],
        { penaltyChargesPortion: 25 }
      );
      component.togglePenaltySelection(4);
      loansServiceStub.submitLoanActionButton.mockReturnValueOnce(throwError(() => ({ status: 403 })));
      loansServiceStub.getLoanActionTemplate.mockReturnValueOnce(
        of({ ...template, amount: 75, penaltyChargesPortion: 0 })
      );

      component.submit();
      component.toggleWaivePenalties();
      expect(component.repaymentLoanForm.value.transactionAmount).toBe(75);
      component.submit();

      expect(loansServiceStub.getLoanActionTemplate).toHaveBeenCalledWith('1', 'repayment');
      expect(loansServiceStub.executeLoansAccountChargesCommand).toHaveBeenCalledTimes(1);
      expect(loansServiceStub.submitLoanActionButton).toHaveBeenCalledTimes(2);
      expect(loansServiceStub.submitLoanActionButton).toHaveBeenLastCalledWith(
        '1',
        expect.objectContaining({ transactionAmount: 75 }),
        'repayment'
      );
    });

    it('sends the full amount again when the waived penalty was of a later installment', () => {
      // Penalty 3 is in the amount and stays, penalty 4 is of a later installment and is waived.
      const component = createRepaymentWithPenalties(
        [
          3,
          4
        ],
        { penaltyChargesPortion: 25 }
      );
      component.togglePenaltySelection(3);
      loansServiceStub.submitLoanActionButton.mockReturnValueOnce(throwError(() => ({ status: 403 })));

      component.submit();
      expect(component.penalties.map((penalty: any) => penalty.id)).toEqual([3]);
      component.submit();

      expect(loansServiceStub.executeLoansAccountChargesCommand).toHaveBeenCalledTimes(1);
      expect(loansServiceStub.executeLoansAccountChargesCommand).toHaveBeenCalledWith('loans', '1', 'waive', {}, 4);
      expect(loansServiceStub.submitLoanActionButton).toHaveBeenLastCalledWith(
        '1',
        expect.objectContaining({ transactionAmount: 100 }),
        'repayment'
      );
    });

    it('keeps Submit off until the amount is loaded again after a waive', () => {
      const component = createRepaymentWithPenalties([3]);
      const reloadedTemplate = new Subject<any>();
      loansServiceStub.submitLoanActionButton.mockReturnValueOnce(throwError(() => ({ status: 403 })));
      loansServiceStub.getLoanActionTemplate.mockReturnValueOnce(reloadedTemplate);

      component.submit();
      expect(component.isSubmitting).toBe(true);
      component.submit();
      reloadedTemplate.next({ ...template, amount: 80 });

      expect(loansServiceStub.submitLoanActionButton).toHaveBeenCalledTimes(1);
      expect(component.isSubmitting).toBe(false);
      expect(component.repaymentLoanForm.value.transactionAmount).toBe(80);
    });

    it('keeps a typed amount when the repayment is refused again with no new waive', () => {
      const component = createRepaymentWithPenalties([3]);
      loansServiceStub.submitLoanActionButton.mockReturnValue(throwError(() => ({ status: 403 })));
      loansServiceStub.getLoanActionTemplate.mockReturnValueOnce(of({ ...template, amount: 75 }));
      component.submit();

      component.repaymentLoanForm.patchValue({ transactionAmount: 30 });
      component.submit();

      expect(loansServiceStub.getLoanActionTemplate).toHaveBeenCalledTimes(1);
      expect(component.repaymentLoanForm.value.transactionAmount).toBe(30);
    });

    it('loads the amount again on the next Submit when the reload after a waive failed', () => {
      const component = createRepaymentWithPenalties([
        3,
        4
      ]);
      component.togglePenaltySelection(4);
      loansServiceStub.submitLoanActionButton.mockReturnValueOnce(throwError(() => ({ status: 403 })));
      loansServiceStub.getLoanActionTemplate
        .mockReturnValueOnce(throwError(() => ({ status: 500 })))
        .mockReturnValueOnce(of({ ...template, amount: 75 }));
      component.submit();
      component.toggleWaivePenalties();

      component.submit();
      expect(loansServiceStub.submitLoanActionButton).toHaveBeenCalledTimes(1);
      expect(component.repaymentLoanForm.value.transactionAmount).toBe(75);
      component.submit();

      expect(loansServiceStub.submitLoanActionButton).toHaveBeenCalledTimes(2);
      expect(loansServiceStub.submitLoanActionButton).toHaveBeenLastCalledWith(
        '1',
        expect.objectContaining({ transactionAmount: 75 }),
        'repayment'
      );
    });

    it('updates All and the zero check when the list gets shorter after a waive', () => {
      const component = createRepaymentWithPenalties(
        [
          3,
          4
        ],
        { amount: 50 }
      );
      component.togglePenaltySelection(4);
      const reloadedTemplate = new Subject<any>();
      loansServiceStub.submitLoanActionButton.mockReturnValueOnce(throwError(() => ({ status: 403 })));
      loansServiceStub.getLoanActionTemplate.mockReturnValueOnce(reloadedTemplate);
      component.submit();

      component.togglePenaltySelection(3);
      component.togglePenaltySelection(4);
      reloadedTemplate.next({ ...template, amount: 25 });
      expect(component.selectAllPenalties).toBe(true);

      component.togglePenaltySelection(4);
      component.repaymentLoanForm.patchValue({ transactionAmount: 0 });
      expect(component.repaymentLoanForm.valid).toBe(false);
    });

    it('takes off no more than the penalty that is in the amount from Fineract', () => {
      const component = createRepaymentWithPenalties(
        [
          3,
          4
        ],
        { penaltyChargesPortion: 25 }
      );
      expect(component.repaymentLoanForm.value.transactionAmount).toBe(75);

      const laterPenaltyOnly = createRepaymentWithPenalties([5], { penaltyChargesPortion: 0 });
      expect(laterPenaltyOnly.repaymentLoanForm.value.transactionAmount).toBe(100);
    });
  });
});
