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
import { of, Subject, throwError } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { LoanCreditBalanceRefundComponent } from './loan-credit-balance-refund.component';

describe('LoanCreditBalanceRefundComponent', () => {
  const businessDate = new Date(2026, 9, 18);
  let loansServiceStub: { submitLoanActionButton: jest.Mock; applyWorkingCapitalLoanActionCommand: jest.Mock };
  let cdr: { markForCheck: jest.Mock };

  function createComponent(isWorkingCapital = false): LoanCreditBalanceRefundComponent {
    loansServiceStub = {
      submitLoanActionButton: jest.fn(() => of({})),
      applyWorkingCapitalLoanActionCommand: jest.fn(() => of({}))
    };
    cdr = { markForCheck: jest.fn() };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ChangeDetectorRef, useValue: cdr },
        { provide: ActivatedRoute, useValue: { snapshot: { params: { loanId: '1' } }, pathFromRoot: [] } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: LoansService, useValue: loansServiceStub },
        {
          provide: LoanProductService,
          useValue: { isLoanProduct: !isWorkingCapital, isWorkingCapital, productType: { value: 'loan' } }
        },
        {
          provide: SettingsService,
          useValue: { businessDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        { provide: Dates, useValue: { formatDate: () => '18 October 2026' } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new LoanCreditBalanceRefundComponent());
    component.dataObject = {
      amount: 75,
      type: { code: 'loanTransactionType.creditBalanceRefund' },
      currency: { code: 'USD', displaySymbol: '$', decimalPlaces: 2 }
    };
    component.ngOnInit();
    return component;
  }

  it('submits the credit balance refund payload and navigates to transactions', () => {
    const component = createComponent();
    const gotoSpy = jest.spyOn(component, 'gotoLoanView').mockImplementation(() => undefined);

    component.submit();

    expect(loansServiceStub.submitLoanActionButton).toHaveBeenCalledWith(
      '1',
      {
        transactionDate: '18 October 2026',
        transactionAmount: 75,
        externalId: '',
        note: '',
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      },
      'creditBalanceRefund'
    );
    expect(gotoSpy).toHaveBeenCalledWith('transactions', {});
  });

  it('ignores repeated submit calls while a request is in flight', () => {
    const component = createComponent();
    const gotoSpy = jest.spyOn(component, 'gotoLoanView').mockImplementation(() => undefined);
    const inFlight = new Subject<any>();
    loansServiceStub.submitLoanActionButton.mockReturnValueOnce(inFlight);

    component.submit();
    component.submit();

    expect(loansServiceStub.submitLoanActionButton).toHaveBeenCalledTimes(1);
    expect(component.isSubmitting).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);

    inFlight.next({});
    expect(gotoSpy).toHaveBeenCalledWith('transactions', {});
    expect(component.isSubmitting).toBe(true);

    inFlight.complete();
    expect(component.isSubmitting).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  it('restores isSubmitting on error and allows retrying', () => {
    const component = createComponent();
    const gotoSpy = jest.spyOn(component, 'gotoLoanView').mockImplementation(() => undefined);
    loansServiceStub.submitLoanActionButton
      .mockReturnValueOnce(throwError(() => new Error('boom')))
      .mockReturnValueOnce(of({}));

    component.submit();
    expect(component.isSubmitting).toBe(false);
    expect(gotoSpy).not.toHaveBeenCalled();

    component.submit();
    expect(loansServiceStub.submitLoanActionButton).toHaveBeenCalledTimes(2);
    expect(gotoSpy).toHaveBeenCalledTimes(1);
  });

  it('does not call the API when the form is invalid', () => {
    const component = createComponent();
    component.creditBalanceLoanForm.controls['transactionAmount'].setValue('');

    component.submit();

    expect(loansServiceStub.submitLoanActionButton).not.toHaveBeenCalled();
    expect(component.isSubmitting).toBe(false);
  });
});
