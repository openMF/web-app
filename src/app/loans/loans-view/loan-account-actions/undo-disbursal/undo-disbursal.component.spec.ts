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
import { LoansService } from 'app/loans/loans.service';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';
import { SettingsService } from 'app/settings/settings.service';
import { UndoDisbursalComponent } from './undo-disbursal.component';

describe('UndoDisbursalComponent', () => {
  let loansServiceStub: {
    loanActionButtons: jest.Mock;
    applyWorkingCapitalLoanAccountCommand: jest.Mock;
  };
  let cdr: { markForCheck: jest.Mock };

  function createComponent(actionName = 'Undo Disbursal'): UndoDisbursalComponent {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ChangeDetectorRef, useValue: cdr },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { params: { loanId: '1' } },
            data: of({}),
            pathFromRoot: []
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: LoansService, useValue: loansServiceStub },
        {
          provide: LoanProductService,
          useValue: {
            isLoanProduct: true,
            isWorkingCapital: false,
            productType: { value: 'loan' }
          }
        },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2026, 0, 10),
            dateFormat: 'dd MMMM yyyy',
            language: { code: 'en' }
          }
        }
      ]
    });

    const component = TestBed.runInInjectionContext(() => new UndoDisbursalComponent());
    component.actionName = actionName;
    component.ngOnInit();
    return component;
  }

  beforeEach(() => {
    loansServiceStub = {
      loanActionButtons: jest.fn(() => of({})),
      applyWorkingCapitalLoanAccountCommand: jest.fn(() => of({}))
    };
    cdr = { markForCheck: jest.fn() };
  });

  it('uses DISBURSALUNDO_LOAN permission for Undo Disbursal and DISBURSALLASTUNDO_LOAN for Undo Last Disbursal', () => {
    expect(createComponent('Undo Disbursal').submitPermission).toBe('DISBURSALUNDO_LOAN');
    expect(createComponent('Undo Last Disbursal').submitPermission).toBe('DISBURSALLASTUNDO_LOAN');
  });

  it('prevents duplicate submissions while a request is in flight and resets isSubmitting on completion', () => {
    const response$ = new Subject<any>();
    loansServiceStub.loanActionButtons.mockReturnValue(response$);
    const component = createComponent('Undo Disbursal');
    const gotoSpy = jest.spyOn(component, 'gotoLoanDefaultView').mockImplementation(() => undefined);

    component.submit();
    expect(component.isSubmitting).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);

    component.submit();
    expect(loansServiceStub.loanActionButtons).toHaveBeenCalledTimes(1);
    expect(loansServiceStub.loanActionButtons).toHaveBeenCalledWith('1', 'undodisbursal', { note: '' });

    response$.next({ resourceId: 1 });
    response$.complete();

    expect(component.isSubmitting).toBe(false);
    expect(gotoSpy).toHaveBeenCalledWith({ resourceId: 1 });
    expect(cdr.markForCheck).toHaveBeenCalledTimes(2);
  });

  it('resets isSubmitting and does not set submitFailed error on note when the request fails', () => {
    loansServiceStub.loanActionButtons.mockReturnValue(throwError(() => new Error('Request failed')));
    const component = createComponent('Undo Last Disbursal');
    component.note.setValue('Reversing last tranche');

    component.submit();

    expect(loansServiceStub.loanActionButtons).toHaveBeenCalledWith('1', 'undolastdisbursal', {
      note: 'Reversing last tranche'
    });
    expect(component.isSubmitting).toBe(false);
    expect(component.note.hasError('submitFailed')).toBe(false);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(2);
  });
});
