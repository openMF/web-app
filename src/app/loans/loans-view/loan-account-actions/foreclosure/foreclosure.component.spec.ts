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
import { ForeclosureComponent } from './foreclosure.component';

describe('ForeclosureComponent', () => {
  const businessDate = new Date(2026, 9, 18);
  let loansServiceStub: { getForeclosureData: jest.Mock; loanForclosureData: jest.Mock };
  let cdr: { markForCheck: jest.Mock };

  function createComponent(): ForeclosureComponent {
    loansServiceStub = {
      getForeclosureData: jest.fn(() => of({})),
      loanForclosureData: jest.fn(() => of({}))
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
          useValue: { isLoanProduct: true, isWorkingCapital: false, productType: { value: 'loan' } }
        },
        {
          provide: SettingsService,
          useValue: { businessDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        {
          provide: Dates,
          useValue: {
            parseDate: () => businessDate,
            formatDate: () => '18 October 2026'
          }
        }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new ForeclosureComponent());
    component.dataObject = {
      date: '2026-10-18',
      principalPortion: 100,
      interestPortion: 10,
      feeChargesPortion: 0,
      penaltyChargesPortion: 0,
      amount: 110
    };
    component.ngOnInit();
    return component;
  }

  it('submits the foreclosure payload and navigates to default loan view', () => {
    const component = createComponent();
    const gotoSpy = jest.spyOn(component, 'gotoLoanDefaultView').mockImplementation(() => undefined);
    component.foreclosureForm.patchValue({ note: 'Closing early' });

    component.submit();

    expect(loansServiceStub.loanForclosureData).toHaveBeenCalledWith('1', {
      transactionDate: '18 October 2026',
      note: 'Closing early',
      dateFormat: 'dd MMMM yyyy',
      locale: 'en'
    });
    expect(gotoSpy).toHaveBeenCalledTimes(1);
  });

  it('ignores repeated submit calls while a request is in flight', () => {
    const component = createComponent();
    const gotoSpy = jest.spyOn(component, 'gotoLoanDefaultView').mockImplementation(() => undefined);
    component.foreclosureForm.patchValue({ note: 'Closing early' });
    const inFlight = new Subject<any>();
    loansServiceStub.loanForclosureData.mockReturnValueOnce(inFlight);

    component.submit();
    component.submit();

    expect(loansServiceStub.loanForclosureData).toHaveBeenCalledTimes(1);
    expect(component.isSubmitting).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);

    inFlight.next({});
    expect(gotoSpy).toHaveBeenCalledTimes(1);
    expect(component.isSubmitting).toBe(true);

    inFlight.complete();
    expect(component.isSubmitting).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  it('restores isSubmitting on error and allows retrying', () => {
    const component = createComponent();
    const gotoSpy = jest.spyOn(component, 'gotoLoanDefaultView').mockImplementation(() => undefined);
    component.foreclosureForm.patchValue({ note: 'Closing early' });
    loansServiceStub.loanForclosureData
      .mockReturnValueOnce(throwError(() => new Error('boom')))
      .mockReturnValueOnce(of({}));

    component.submit();
    expect(component.isSubmitting).toBe(false);
    expect(gotoSpy).not.toHaveBeenCalled();

    component.submit();
    expect(loansServiceStub.loanForclosureData).toHaveBeenCalledTimes(2);
    expect(gotoSpy).toHaveBeenCalledTimes(1);
  });

  it('shows the total for the new date when the date changes', () => {
    const component = createComponent();
    loansServiceStub.getForeclosureData.mockReturnValueOnce(
      of({ principalPortion: 100, interestPortion: 4, feeChargesPortion: 0, penaltyChargesPortion: 0, amount: 104 })
    );

    component.foreclosureForm.controls.transactionDate.setValue(new Date(2026, 9, 1));

    expect(component.foreclosureForm.getRawValue()).toEqual(
      expect.objectContaining({ outstandingInterestPortion: 4, transactionAmount: 104 })
    );
  });

  it('keeps the total of the date picked last when the answer for the date before comes later', () => {
    const component = createComponent();
    const first = new Subject<any>();
    const second = new Subject<any>();
    loansServiceStub.getForeclosureData.mockReturnValueOnce(first).mockReturnValueOnce(second);

    component.foreclosureForm.controls.transactionDate.setValue(new Date(2026, 9, 1));
    component.foreclosureForm.controls.transactionDate.setValue(new Date(2026, 9, 10));
    expect(first.observed).toBe(false);
    second.next({
      principalPortion: 100,
      interestPortion: 7,
      feeChargesPortion: 0,
      penaltyChargesPortion: 0,
      amount: 107
    });
    first.next({
      principalPortion: 100,
      interestPortion: 4,
      feeChargesPortion: 0,
      penaltyChargesPortion: 0,
      amount: 104
    });

    expect(component.foreclosureForm.getRawValue()).toEqual(
      expect.objectContaining({ outstandingInterestPortion: 7, transactionAmount: 107 })
    );
  });

  it('does not call the API when the form is invalid', () => {
    const component = createComponent();

    component.submit();

    expect(loansServiceStub.loanForclosureData).not.toHaveBeenCalled();
    expect(component.isSubmitting).toBe(false);
  });
});
