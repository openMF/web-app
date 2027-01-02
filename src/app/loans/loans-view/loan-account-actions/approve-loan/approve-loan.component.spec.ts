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
import { of, Subject } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { ApproveLoanComponent } from './approve-loan.component';

describe('ApproveLoanComponent', () => {
  let loansServiceStub: {
    loanActionButtons: jest.Mock;
    applyWorkingCapitalLoanAccountCommand: jest.Mock;
    getLoanDelinquencyDataForTemplate: jest.Mock;
  };

  /**
   * Builds the component against stubbed collaborators and runs ngOnInit, without rendering the template.
   * @param languageCode The app language, which the page sends as the request locale.
   * @param isWorkingCapital Whether the loan is a Working Capital loan.
   * @returns The initialised component.
   */
  function createComponent(languageCode = 'en', isWorkingCapital = false): ApproveLoanComponent {
    loansServiceStub = {
      loanActionButtons: jest.fn(() => of({})),
      applyWorkingCapitalLoanAccountCommand: jest.fn(() => of({})),
      getLoanDelinquencyDataForTemplate: jest.fn(() => of({}))
    };

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { params: { loanId: '1' } },
            data: of({
              actionButtonData: {
                approvalAmount: 10000,
                expectedDisbursementDate: [
                  2026,
                  10,
                  20
                ],
                discountAmount: 100,
                overrideDiscountDisabled: false,
                currency: { code: 'USD', displaySymbol: '$', decimalPlaces: 2 }
              }
            }),
            pathFromRoot: []
          }
        },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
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
        {
          provide: Dates,
          useValue: { formatDate: () => '17 October 2026', parseDate: () => new Date(2026, 9, 20) }
        }
      ]
    });

    const component = TestBed.runInInjectionContext(() => new ApproveLoanComponent());
    jest.spyOn(component, 'gotoLoanDefaultView').mockImplementation(() => undefined);
    component.ngOnInit();
    return component;
  }

  it('sends the approved amount from Fineract unchanged when it is not edited', () => {
    const component = createComponent();

    component.submit();

    const [
      loanId,
      command,
      data
    ] = loansServiceStub.loanActionButtons.mock.calls[0];
    expect(loanId).toBe('1');
    expect(command).toBe('approve');
    expect(data.approvedLoanAmount).toBe(10000);
    expect(data.locale).toBe('en');
  });

  it('sends a typed approved amount as a number, so 9500.50 in German is not approved as 950050', () => {
    const component = createComponent('de');
    // The amount input gives the text the user typed.
    component.approveLoanForm.controls['approvedLoanAmount'].setValue('9500.50');

    component.submit();

    const data = loansServiceStub.loanActionButtons.mock.calls[0][2];
    expect(data.approvedLoanAmount).toBe(9500.5);
    expect(data.locale).toBe('de');
  });

  it('sends a typed Working Capital approved amount and discount as numbers', () => {
    const component = createComponent('es', true);
    component.approveLoanForm.controls['approvedLoanAmount'].setValue('9500.50');
    component.approveLoanForm.controls['discountAmount'].setValue('120.75');

    component.submit();

    expect(loansServiceStub.loanActionButtons).not.toHaveBeenCalled();
    const [
      loanId,
      command,
      data
    ] = loansServiceStub.applyWorkingCapitalLoanAccountCommand.mock.calls[0];
    expect(loanId).toBe('1');
    expect(command).toBe('approve');
    expect(data.approvedLoanAmount).toBe(9500.5);
    expect(data.discountAmount).toBe(120.75);
    expect(data.locale).toBe('es');
  });

  it('leaves an emptied discount empty instead of sending 0', () => {
    const component = createComponent('de', true);
    component.approveLoanForm.controls['discountAmount'].setValue('');

    component.submit();

    expect(loansServiceStub.applyWorkingCapitalLoanAccountCommand.mock.calls[0][2].discountAmount).toBe('');
  });

  it('keeps the form valid and preserves Date values after a failed approval so the user can retry', () => {
    const component = createComponent();
    const request$ = new Subject<any>();
    loansServiceStub.loanActionButtons.mockReturnValue(request$);

    component.submit();
    request$.error(new Error('Fineract rejected request'));

    expect(component.approveLoanForm.valid).toBe(true);
    expect(component.isSubmitting).toBe(false);
    expect(component.approveLoanForm.value.approvedOnDate).toBeInstanceOf(Date);
    expect(component.approveLoanForm.value.expectedDisbursementDate).toBeInstanceOf(Date);

    loansServiceStub.loanActionButtons.mockReturnValue(of({}));
    component.submit();
    expect(loansServiceStub.loanActionButtons).toHaveBeenCalledTimes(2);
  });

  it('ignores a second submit while the approval request is in flight', () => {
    const component = createComponent();
    const request$ = new Subject<any>();
    loansServiceStub.loanActionButtons.mockReturnValue(request$);

    component.submit();
    component.submit();

    expect(loansServiceStub.loanActionButtons).toHaveBeenCalledTimes(1);
  });
});
