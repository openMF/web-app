/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { NEVER, Observable, Subject, of, throwError } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { DisburseComponent } from './disburse.component';

describe('DisburseComponent', () => {
  let loansServiceStub: {
    loanActionButtons: jest.Mock;
    applyWorkingCapitalLoanAccountCommand: jest.Mock;
    isDownPaymentEnabled: jest.Mock;
    getLoanAccountResource: jest.Mock;
    getPostDatedChecks: jest.Mock;
  };

  /** Repayment schedule of the loan: a disbursement row, then three installments. */
  const schedule = {
    repaymentSchedule: {
      periods: [
        { dueDate: [
            2026,
            12,
            22
          ] },
        { period: 1, dueDate: [
            2027,
            1,
            22
          ], totalDueForPeriod: 535.58 },
        { period: 2, dueDate: [
            2027,
            2,
            22
          ], totalDueForPeriod: 535.58 },
        { period: 3, dueDate: [
            2027,
            3,
            22
          ], totalDueForPeriod: 535.6 }
      ]
    }
  };

  /**
   * Builds the component against stubbed collaborators and runs ngOnInit, without rendering the template.
   * @param isWorkingCapital Whether the loan is a Working Capital loan.
   * @param downPaymentEnabled$ The down payment lookup result.
   * @param schedule$ The repayment schedule lookup result.
   * @param languageCode The app language, which the page sends as the request locale.
   * @returns The initialised component.
   */
  function createComponent(
    isWorkingCapital = false,
    downPaymentEnabled$: Observable<boolean> = of(true),
    schedule$: Observable<any> = of(schedule),
    languageCode = 'en'
  ): DisburseComponent {
    loansServiceStub = {
      loanActionButtons: jest.fn(() => of({})),
      applyWorkingCapitalLoanAccountCommand: jest.fn(() => of({})),
      isDownPaymentEnabled: jest.fn(() => downPaymentEnabled$),
      getLoanAccountResource: jest.fn(() => schedule$),
      getPostDatedChecks: jest.fn(() => of([]))
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { params: { loanId: '1' } }, pathFromRoot: [] }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: LoansService, useValue: loansServiceStub },
        {
          provide: LoanProductService,
          useValue: { isLoanProduct: !isWorkingCapital, isWorkingCapital, productType: { value: 'loan' } }
        },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2026, 9, 17),
            maxFutureDate: new Date(2027, 0, 1),
            dateFormat: 'dd MMMM yyyy',
            language: { code: languageCode }
          }
        },
        { provide: Dates, useValue: { formatDate: () => '17 October 2026' } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new DisburseComponent());
    component.dataObject = { amount: 1000, discountAmount: null };
    component.ngOnInit();
    return component;
  }

  it('does not send skipDownPaymentFee unless it is checked', () => {
    const component = createComponent();

    component.submit();

    expect(loansServiceStub.loanActionButtons.mock.calls[0][2]).not.toHaveProperty('skipDownPaymentFee');
  });

  it('sends skipDownPaymentFee when it is checked', () => {
    const component = createComponent();
    component.disbursementLoanForm.patchValue({ skipDownPaymentFee: true });

    component.submit();

    expect(loansServiceStub.loanActionButtons.mock.calls[0][2].skipDownPaymentFee).toBe(true);
  });

  it('reports the down payment lookup as pending until it completes', () => {
    const component = createComponent(false, NEVER);
    let shown: boolean | null | undefined;

    component.showSkipDownPaymentFee$.subscribe((value) => (shown = value));

    expect(shown).toBeNull();
  });

  it('offers the skip option when down payment is enabled on the loan', () => {
    const component = createComponent();
    let shown: boolean | null | undefined;

    component.showSkipDownPaymentFee$.subscribe((value) => (shown = value));

    expect(loansServiceStub.isDownPaymentEnabled).toHaveBeenCalledWith('1');
    expect(shown).toBe(true);
  });

  it('offers the skip option when the down payment lookup fails', () => {
    const component = createComponent(
      false,
      throwError(() => new Error('500'))
    );
    let shown: boolean | null | undefined;

    component.showSkipDownPaymentFee$.subscribe((value) => (shown = value));

    expect(shown).toBe(true);
  });

  it('never offers the skip option for a Working Capital loan', () => {
    const component = createComponent(true);
    let shown: boolean | null | undefined;

    component.showSkipDownPaymentFee$.subscribe((value) => (shown = value));

    expect(loansServiceStub.isDownPaymentEnabled).not.toHaveBeenCalled();
    expect(shown).toBe(false);
  });

  it('sends a typed Working Capital discount as a number, so 120.75 in German is not read as 12075', () => {
    const component = createComponent(true, of(true), of(schedule), 'de');
    // The amount inputs give the text the user typed.
    component.disbursementLoanForm.patchValue({ transactionAmount: '1000', discountAmount: '120.75' });

    component.submit();

    const data = loansServiceStub.applyWorkingCapitalLoanAccountCommand.mock.calls[0][2];
    expect(data.transactionAmount).toBe(1000);
    expect(data.discountAmount).toBe(120.75);
    expect(data.locale).toBe('de');
  });

  describe('post-dated checks', () => {
    it('reads the schedule and starts with a check for the first installment', () => {
      const component = createComponent();

      component.togglePostDatedChecks();

      expect(loansServiceStub.getLoanAccountResource).toHaveBeenCalledWith('1', 'repaymentSchedule');
      expect(component.postDatedCheckInstallments?.map((item) => item.installmentId)).toEqual([
        1,
        2,
        3
      ]);
      expect(component.postDatedChecks?.getRawValue()).toEqual([
        { installmentId: 1, name: '', accountNo: '', checkNo: '', amount: 535.58 }
      ]);
    });

    it('copies the bank details to the next check and counts the check number on', () => {
      const component = createComponent();
      component.togglePostDatedChecks();
      component.postDatedChecks
        ?.at(0)
        .patchValue({ name: 'First National Bank', accountNo: '4455667788', checkNo: '100201' });

      component.addPostDatedCheck();

      expect(component.postDatedChecks?.at(1).getRawValue()).toEqual({
        installmentId: 2,
        name: 'First National Bank',
        accountNo: '4455667788',
        checkNo: '100202',
        amount: 535.58
      });
    });

    it('stops offering checks once every installment has one', () => {
      const component = createComponent();
      component.togglePostDatedChecks();
      component.addPostDatedCheck();
      expect(component.allInstallmentsHaveChecks).toBe(false);

      component.addPostDatedCheck();

      expect(component.allInstallmentsHaveChecks).toBe(true);
    });

    it('offers the installment amount when another installment is picked', () => {
      const component = createComponent();
      component.togglePostDatedChecks();
      component.postDatedChecks?.at(0).patchValue({ installmentId: 3 });

      component.onPostDatedCheckInstallmentChange(0);

      expect(component.postDatedChecks?.at(0).get('amount')?.value).toBe(535.6);
    });

    it('rejects two checks for one installment or with one check number', () => {
      const component = createComponent();
      component.togglePostDatedChecks();
      component.addPostDatedCheck();
      const checks = component.postDatedChecks!;

      checks.at(1).patchValue({ installmentId: 1 });
      checks.at(0).patchValue({ checkNo: '7' });
      checks.at(1).patchValue({ checkNo: '7' });

      expect(checks.hasError('duplicateInstallment')).toBe(true);
      expect(checks.hasError('duplicateCheckNo')).toBe(true);
    });

    it('sends the checks with the disbursement as numbers', () => {
      const component = createComponent();
      component.togglePostDatedChecks();
      component.postDatedChecks
        ?.at(0)
        .patchValue({ name: ' First National Bank ', accountNo: '4455667788', checkNo: '100201', amount: '535.58' });

      component.submit();

      expect(loansServiceStub.loanActionButtons.mock.calls[0][2].postDatedChecks).toEqual([
        { installmentId: 1, name: 'First National Bank', accountNo: 4455667788, checkNo: 100201, amount: 535.58 }
      ]);
    });

    it('sends no checks once the section is turned off again', () => {
      const component = createComponent();
      component.togglePostDatedChecks();

      component.togglePostDatedChecks();
      component.submit();

      expect(component.postDatedChecks).toBeNull();
      expect(loansServiceStub.loanActionButtons.mock.calls[0][2]).not.toHaveProperty('postDatedChecks');
    });

    it('reads the schedule only once', () => {
      const component = createComponent();
      component.togglePostDatedChecks();
      component.togglePostDatedChecks();

      component.togglePostDatedChecks();

      expect(loansServiceStub.getLoanAccountResource).toHaveBeenCalledTimes(1);
      expect(component.postDatedChecks?.length).toBe(1);
    });

    it('says so when the schedule can not be read', () => {
      const component = createComponent(
        false,
        of(true),
        throwError(() => new Error('500'))
      );

      component.togglePostDatedChecks();

      expect(component.postDatedChecksLoadFailed).toBe(true);
      expect(component.postDatedChecks?.length).toBe(0);
    });

    it('does not disburse while the schedule is loading', () => {
      const component = createComponent(false, of(true), NEVER);
      component.togglePostDatedChecks();

      component.submit();

      expect(component.postDatedChecksNotReady).toBe(true);
      expect(loansServiceStub.loanActionButtons).not.toHaveBeenCalled();
    });

    it('does not disburse without the checks when the schedule could not be read', () => {
      const component = createComponent(
        false,
        of(true),
        throwError(() => new Error('500'))
      );
      component.togglePostDatedChecks();

      component.submit();

      expect(loansServiceStub.loanActionButtons).not.toHaveBeenCalled();
    });

    it('disburses again once the checks are switched off', () => {
      const component = createComponent(
        false,
        of(true),
        throwError(() => new Error('500'))
      );
      component.togglePostDatedChecks();
      component.togglePostDatedChecks();

      component.submit();

      expect(component.postDatedChecksNotReady).toBe(false);
      expect(loansServiceStub.loanActionButtons).toHaveBeenCalled();
    });

    it('ignores a failure of a lookup that was replaced by a newer one', () => {
      const first = new Subject<any>();
      const second = new Subject<any>();
      const component = createComponent(false, of(true), first);
      loansServiceStub.getLoanAccountResource.mockReturnValueOnce(first).mockReturnValueOnce(second);
      component.togglePostDatedChecks();
      component.togglePostDatedChecks();
      component.togglePostDatedChecks();

      second.next(schedule);
      second.complete();
      first.error(new Error('500'));

      expect(component.postDatedChecksLoadFailed).toBe(false);
      expect(component.postDatedChecksNotReady).toBe(false);
      expect(component.postDatedChecks?.length).toBe(1);
    });

    it('accepts a check amount below one cent', () => {
      const component = createComponent();
      component.togglePostDatedChecks();

      component.postDatedChecks?.at(0).patchValue({ amount: '0.005' });

      expect(component.postDatedChecks?.at(0).get('amount')?.valid).toBe(true);
    });

    it('leaves out installments that already have a check from an earlier tranche', () => {
      const component = createComponent();
      loansServiceStub.getPostDatedChecks.mockReturnValue(of([{ id: 3, installmentId: 1 }]));

      component.togglePostDatedChecks();

      expect(loansServiceStub.getPostDatedChecks).toHaveBeenCalledWith('1');
      expect(component.postDatedCheckInstallments?.map((item) => item.installmentId)).toEqual([
        2,
        3
      ]);
      expect(component.postDatedChecks?.at(0).get('installmentId')?.value).toBe(2);
    });

    it('does not disburse while the branch is blocked, also when the checks are ready', () => {
      const component = createComponent();
      const blocked = jest.fn(() => true);
      Object.defineProperty(component, 'branchStatus', { value: () => ({ blocked }) });

      component.submit();
      component.togglePostDatedChecks();
      expect(component.postDatedChecksNotReady).toBe(false);
      component.submit();

      expect(loansServiceStub.loanActionButtons).not.toHaveBeenCalled();

      blocked.mockReturnValue(false);
      component.submit();

      expect(loansServiceStub.loanActionButtons).toHaveBeenCalledTimes(1);
    });

    it('adds no row when every installment already has a check', () => {
      const component = createComponent();
      component.togglePostDatedChecks();
      component.addPostDatedCheck();
      component.addPostDatedCheck();

      component.addPostDatedCheck();

      expect(component.postDatedChecks?.length).toBe(3);
    });

    it('adds no row for a loan without unpaid installments', () => {
      const component = createComponent(false, of(true), of({ repaymentSchedule: { periods: [] } }));

      component.togglePostDatedChecks();

      expect(component.postDatedCheckInstallments).toEqual([]);
      expect(component.postDatedChecks?.length).toBe(0);
    });

    it('rejects a bank name made of spaces only', () => {
      const component = createComponent();
      component.togglePostDatedChecks();

      component.postDatedChecks?.at(0).patchValue({ name: '   ' });

      expect(component.postDatedChecks?.at(0).get('name')?.hasError('required')).toBe(true);
    });
  });
});
