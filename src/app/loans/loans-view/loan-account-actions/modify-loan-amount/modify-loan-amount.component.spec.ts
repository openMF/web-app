/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';

import { AlertService } from 'app/core/alert/alert.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { LoansService } from 'app/loans/loans.service';
import {
  MODIFY_APPROVED_AMOUNT_ACTION,
  MODIFY_AVAILABLE_DISBURSEMENT_AMOUNT_ACTION
} from 'app/loans/models/loan-approved-amount.model';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { ModifyLoanAmountComponent, ModifyLoanAmountData } from './modify-loan-amount.component';

describe('ModifyLoanAmountComponent', () => {
  let loansService: {
    modifyLoanApprovedAmount: jest.Mock;
    modifyLoanAvailableDisbursementAmount: jest.Mock;
  };
  let alertService: { alert: jest.Mock };
  let pendingApproval: { handle: jest.Mock };
  let router: { navigate: jest.Mock };

  /** Active tranche loan: 10,000 applied, 11,000 approved, 6,000 disbursed, 4,000 planned. */
  function data(): ModifyLoanAmountData {
    return {
      loan: {
        proposedPrincipal: 10000,
        approvedPrincipal: 11000,
        status: { active: true },
        currency: { code: 'USD', name: 'US Dollar', decimalPlaces: 2, displaySymbol: '$' },
        summary: { totalPrincipal: 6000 },
        disbursementDetails: [
          { principal: 6000, actualDisbursementDate: [
              2026,
              12,
              1
            ] },
          { principal: 4000, actualDisbursementDate: null }
        ]
      },
      product: {
        allowApprovedDisbursedAmountsOverApplied: true,
        overAppliedCalculationType: 'percentage',
        overAppliedNumber: 20
      },
      history: [
        { loanId: 3, oldApprovedAmount: 10000, newApprovedAmount: 12000, dateOfChange: '2026-12-21T10:00:00Z' },
        { loanId: 3, oldApprovedAmount: 12000, newApprovedAmount: 11000, dateOfChange: '2026-12-21T11:00:00Z' }
      ]
    };
  }

  function createComponent(actionName: string, dataObject: any = data()): ModifyLoanAmountComponent {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { params: { loanId: '3' } }, pathFromRoot: [] }
        },
        { provide: Router, useValue: router },
        { provide: LoansService, useValue: loansService },
        { provide: AlertService, useValue: alertService },
        { provide: PendingApprovalService, useValue: pendingApproval },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        {
          provide: LoanProductService,
          useValue: { isLoanProduct: true, isWorkingCapital: false, productType: { value: 'loan' } }
        },
        { provide: SettingsService, useValue: { language: { code: 'en' } } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new ModifyLoanAmountComponent());
    component.modification =
      actionName === MODIFY_AVAILABLE_DISBURSEMENT_AMOUNT_ACTION ? 'availableDisbursementAmount' : 'approvedAmount';
    component.dataObject = dataObject;
    component.ngOnInit();
    return component;
  }

  beforeEach(() => {
    loansService = {
      modifyLoanApprovedAmount: jest.fn(() => of({ resourceId: 3 })),
      modifyLoanAvailableDisbursementAmount: jest.fn(() => of({ resourceId: 3 }))
    };
    alertService = { alert: jest.fn() };
    pendingApproval = { handle: jest.fn(() => false) };
    router = { navigate: jest.fn() };
  });

  describe('Modify Approved Amount', () => {
    it('starts from the current approved amount and its limits', () => {
      const component = createComponent(MODIFY_APPROVED_AMOUNT_ACTION);

      expect(component.isApprovedAmount).toBe(true);
      expect(component.amountControl.value).toBe(11000);
      expect(component.allowedRange).toEqual({ min: 10000, max: 12000 });
      expect(component.isUnchanged).toBe(true);
    });

    it('lists the newest change of the approved amount first', () => {
      const component = createComponent(MODIFY_APPROVED_AMOUNT_ACTION);

      expect(component.history.map((change) => change.newApprovedAmount)).toEqual([
        11000,
        12000
      ]);
    });

    it('marks an amount above the over-applied limit as out of range', () => {
      const component = createComponent(MODIFY_APPROVED_AMOUNT_ACTION);
      component.amountControl.setValue('13000');

      expect(component.amountControl.getError('outOfRange')).toEqual({ min: 10000, max: 12000 });
      expect(component.preview).toBeNull();
    });

    it('marks an amount below what is disbursed and planned as out of range', () => {
      const component = createComponent(MODIFY_APPROVED_AMOUNT_ACTION);
      component.amountControl.setValue('9999.99');

      expect(component.amountControl.hasError('outOfRange')).toBe(true);
    });

    it('previews the available amount the new approved amount leaves', () => {
      const component = createComponent(MODIFY_APPROVED_AMOUNT_ACTION);
      component.amountControl.setValue('10500');

      expect(component.preview).toEqual({ approvedAmount: 10500, availableDisbursementAmount: 500 });
    });

    it('sends the new approved amount as a number and returns to the loan', () => {
      const component = createComponent(MODIFY_APPROVED_AMOUNT_ACTION);
      component.amountControl.setValue('10500');
      component.submit();

      expect(loansService.modifyLoanApprovedAmount).toHaveBeenCalledWith('3', 10500, 'en');
      expect(loansService.modifyLoanAvailableDisbursementAmount).not.toHaveBeenCalled();
      expect(alertService.alert).toHaveBeenCalledWith({
        type: 'Success',
        message: 'labels.messages.Approved amount changed'
      });
      expect(router.navigate).toHaveBeenCalled();
    });

    it('does not report a change held by maker-checker as done', () => {
      pendingApproval.handle.mockReturnValue(true);
      const component = createComponent(MODIFY_APPROVED_AMOUNT_ACTION);
      component.amountControl.setValue('10500');
      component.submit();

      expect(alertService.alert).not.toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalled();
    });

    it('rounds the entered amount to the currency decimals before sending it', () => {
      const component = createComponent(MODIFY_APPROVED_AMOUNT_ACTION);
      component.amountControl.setValue('10500.255');

      expect(component.preview).toEqual({ approvedAmount: 10500.26, availableDisbursementAmount: 500.26 });

      component.submit();

      expect(loansService.modifyLoanApprovedAmount).toHaveBeenCalledWith('3', 10500.26, 'en');
    });

    it('treats an amount that rounds to the current one as unchanged', () => {
      const component = createComponent(MODIFY_APPROVED_AMOUNT_ACTION);
      component.amountControl.setValue('11000.004');

      expect(component.isUnchanged).toBe(true);
      component.submit();
      expect(loansService.modifyLoanApprovedAmount).not.toHaveBeenCalled();
    });

    it('sends nothing while the amount is unchanged or invalid', () => {
      const component = createComponent(MODIFY_APPROVED_AMOUNT_ACTION);
      component.submit();
      component.amountControl.setValue('13000');
      component.submit();
      component.amountControl.setValue('');
      component.submit();

      expect(loansService.modifyLoanApprovedAmount).not.toHaveBeenCalled();
    });

    it('sends the change only once while it is being saved', () => {
      loansService.modifyLoanApprovedAmount.mockReturnValue(of());
      const component = createComponent(MODIFY_APPROVED_AMOUNT_ACTION);
      component.amountControl.setValue('10500');
      component.submit();
      component.submit();

      expect(loansService.modifyLoanApprovedAmount).toHaveBeenCalledTimes(1);
    });

    it('lets the user try again when Fineract refuses the change', () => {
      loansService.modifyLoanApprovedAmount.mockReturnValue(throwError(() => ({ status: 403 })));
      const component = createComponent(MODIFY_APPROVED_AMOUNT_ACTION);
      component.amountControl.setValue('10500');
      component.submit();

      expect(component.isSubmitting).toBe(false);
      expect(router.navigate).not.toHaveBeenCalled();
    });
  });

  describe('Modify Available Disbursement Amount', () => {
    it('starts from the current available amount and its limits', () => {
      const component = createComponent(MODIFY_AVAILABLE_DISBURSEMENT_AMOUNT_ACTION);

      expect(component.isApprovedAmount).toBe(false);
      expect(component.amountControl.value).toBe(1000);
      expect(component.allowedRange).toEqual({ min: 0, max: 2000 });
    });

    it('previews the approved amount the new available amount leads to', () => {
      const component = createComponent(MODIFY_AVAILABLE_DISBURSEMENT_AMOUNT_ACTION);
      component.amountControl.setValue('1500');

      expect(component.preview).toEqual({ approvedAmount: 11500, availableDisbursementAmount: 1500 });
    });

    it('rounds the entered available amount before previewing and sending it', () => {
      const component = createComponent(MODIFY_AVAILABLE_DISBURSEMENT_AMOUNT_ACTION);
      component.amountControl.setValue('1500.105');

      expect(component.preview).toEqual({ approvedAmount: 11500.11, availableDisbursementAmount: 1500.11 });

      component.submit();

      expect(loansService.modifyLoanAvailableDisbursementAmount).toHaveBeenCalledWith('3', 1500.11, 'en');
    });

    it('sends the new available amount to its own endpoint', () => {
      const component = createComponent(MODIFY_AVAILABLE_DISBURSEMENT_AMOUNT_ACTION);
      component.amountControl.setValue('0');
      component.submit();

      expect(loansService.modifyLoanAvailableDisbursementAmount).toHaveBeenCalledWith('3', 0, 'en');
      expect(loansService.modifyLoanApprovedAmount).not.toHaveBeenCalled();
      expect(alertService.alert).toHaveBeenCalledWith({
        type: 'Success',
        message: 'labels.messages.Available disbursement amount changed'
      });
    });
  });

  it('takes its mode from the parent, not from the action name in the data', () => {
    const component = createComponent(MODIFY_AVAILABLE_DISBURSEMENT_AMOUNT_ACTION, {
      ...data(),
      actionName: MODIFY_APPROVED_AMOUNT_ACTION
    });

    expect(component.isApprovedAmount).toBe(false);
  });

  it('says the history could not be loaded instead of calling it empty', () => {
    const failed = createComponent(MODIFY_APPROVED_AMOUNT_ACTION, { ...data(), history: null });
    expect(failed.historyUnavailable).toBe(true);
    expect(failed.history).toEqual([]);

    const empty = createComponent(MODIFY_APPROVED_AMOUNT_ACTION, { ...data(), history: [] });
    expect(empty.historyUnavailable).toBe(false);
  });

  it('does not return to the loan when the answer arrives after the page was left', () => {
    const answer = new Subject<unknown>();
    loansService.modifyLoanApprovedAmount.mockReturnValue(answer);
    const component = createComponent(MODIFY_APPROVED_AMOUNT_ACTION);
    component.amountControl.setValue('10500');
    component.submit();

    TestBed.resetTestingModule();
    answer.next({ resourceId: 3 });

    expect(alertService.alert).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('reports when no amount fits the limits', () => {
    const loan = data();
    loan.product = { allowApprovedDisbursedAmountsOverApplied: false };
    loan.loan.summary = { totalPrincipal: 8000 };
    const component = createComponent(MODIFY_APPROVED_AMOUNT_ACTION, loan);

    expect(component.allowedRange).toEqual({ min: 12000, max: 10000 });
    expect(component.hasNoValidAmount).toBe(true);
    expect(component.limitsUnavailable).toBe(false);
  });

  it('says the limits could not be loaded when the product could not be read', () => {
    const loan = data();
    loan.product = null;
    loan.productUnavailable = true;
    loan.loan.summary = { totalPrincipal: 8000 };
    const component = createComponent(MODIFY_APPROVED_AMOUNT_ACTION, loan);

    // The applied amount stays the conservative maximum, but the page no longer calls the range empty.
    expect(component.allowedRange).toEqual({ min: 12000, max: 10000 });
    expect(component.hasNoValidAmount).toBe(true);
    expect(component.limitsUnavailable).toBe(true);
  });

  it('still flags the limits as not loaded when the fallback range is not empty', () => {
    const loan = data();
    loan.product = null;
    loan.productUnavailable = true;
    const component = createComponent(MODIFY_APPROVED_AMOUNT_ACTION, loan);

    // Without the product the applied amount is the maximum, which may be lower than what the product allows.
    expect(component.allowedRange).toEqual({ min: 10000, max: 10000 });
    expect(component.hasNoValidAmount).toBe(false);
    expect(component.limitsUnavailable).toBe(true);
  });
});
