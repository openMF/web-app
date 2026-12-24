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
import { TranslateService } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { AlertService } from 'app/core/alert/alert.service';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { ChargeOffComponent } from './charge-off.component';

describe('ChargeOffComponent', () => {
  let loansServiceStub: { submitLoanActionButton: jest.Mock };
  let cdr: { markForCheck: jest.Mock };
  let alertStub: { alert: jest.Mock };
  let routerStub: { navigate: jest.Mock };

  /**
   * Builds the component against stubbed collaborators and runs ngOnInit, without rendering the template.
   * @returns The initialised component.
   */
  function createComponent(response: object = {}): ChargeOffComponent {
    loansServiceStub = { submitLoanActionButton: jest.fn(() => of(response)) };
    cdr = { markForCheck: jest.fn() };
    alertStub = { alert: jest.fn() };
    routerStub = { navigate: jest.fn() };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ChangeDetectorRef, useValue: cdr },
        { provide: ActivatedRoute, useValue: { snapshot: { params: { loanId: '1' } }, pathFromRoot: [] } },
        { provide: Router, useValue: routerStub },
        { provide: AlertService, useValue: alertStub },
        { provide: TranslateService, useValue: { instant: (key: string) => key } },
        { provide: LoansService, useValue: loansServiceStub },
        {
          provide: LoanProductService,
          useValue: { isLoanProduct: true, isWorkingCapital: false, productType: { value: 'loan' } }
        },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2026, 9, 17), dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        { provide: Dates, useValue: { formatDate: () => '17 October 2026' } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new ChargeOffComponent());
    component.dataObject = { chargeOffReasonOptions: [{ id: 5, name: 'Fraud' }] };
    component.ngOnInit();
    return component;
  }

  it('does not send a reason when none is selected', () => {
    const component = createComponent();

    component.submit();

    const [
      loanId,
      data,
      command
    ] = loansServiceStub.submitLoanActionButton.mock.calls[0];
    expect(loanId).toBe('1');
    expect(command).toBe('charge-off');
    expect(data).not.toHaveProperty('chargeOffReasonId');
    expect(data).toMatchObject({ transactionDate: '17 October 2026', dateFormat: 'dd MMMM yyyy', locale: 'en' });
  });

  it('sends the selected reason', () => {
    const component = createComponent();
    component.chargeoffLoanForm.patchValue({ chargeOffReasonId: 5 });

    component.submit();

    const data = loansServiceStub.submitLoanActionButton.mock.calls[0][1];
    expect(data.chargeOffReasonId).toBe(5);
  });

  it('ignores repeated submit calls while a request is in flight', () => {
    const component = createComponent();
    const gotoSpy = jest.spyOn(component, 'gotoLoanDefaultView').mockImplementation(() => undefined);
    const inFlight = new Subject<any>();
    loansServiceStub.submitLoanActionButton.mockReturnValueOnce(inFlight);

    component.submit();
    component.submit();

    expect(loansServiceStub.submitLoanActionButton).toHaveBeenCalledTimes(1);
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
    component.chargeoffLoanForm.controls['transactionDate'].setValue('');

    component.submit();

    expect(loansServiceStub.submitLoanActionButton).not.toHaveBeenCalled();
    expect(component.isSubmitting).toBe(false);
  });

  it('says the charge-off was sent for approval when maker-checker holds it', () => {
    const component = createComponent({ commandId: 7, rollbackTransaction: true });

    component.submit();

    expect(alertStub.alert).toHaveBeenCalledWith({
      type: 'Pending Approval',
      message: 'labels.text.Request sent for approval'
    });
    expect(routerStub.navigate).toHaveBeenCalled();
  });

  it('shows no approval notice when the charge-off runs straight away', () => {
    const component = createComponent({ loanId: 1, resourceId: 10 });

    component.submit();

    expect(alertStub.alert).not.toHaveBeenCalled();
    expect(routerStub.navigate).toHaveBeenCalled();
  });
});
