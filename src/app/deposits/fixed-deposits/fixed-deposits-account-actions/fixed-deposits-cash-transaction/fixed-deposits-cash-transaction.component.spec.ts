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
import { SettingsService } from 'app/settings/settings.service';
import { FixedDepositsService } from '../../fixed-deposits.service';
import { FixedDepositsCashTransactionComponent } from './fixed-deposits-cash-transaction.component';

describe('FixedDepositsCashTransactionComponent', () => {
  const businessDate = new Date(2026, 9, 18);
  let fixedDepositsService: { executeFixedDepositsAccountTransactionsCommand: jest.Mock };
  let router: { navigate: jest.Mock };
  let cdr: { markForCheck: jest.Mock };

  function createComponent(action = 'Deposit'): FixedDepositsCashTransactionComponent {
    fixedDepositsService = { executeFixedDepositsAccountTransactionsCommand: jest.fn(() => of({})) };
    router = { navigate: jest.fn() };
    cdr = { markForCheck: jest.fn() };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        { provide: ChangeDetectorRef, useValue: cdr },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ fixedDepositsAccountActionData: { currency: { code: 'USD' }, paymentTypeOptions: [] } }),
            snapshot: { params: { name: action } },
            parent: { snapshot: { params: { fixedDepositAccountId: '9' } } }
          }
        },
        { provide: Router, useValue: router },
        { provide: FixedDepositsService, useValue: fixedDepositsService },
        {
          provide: SettingsService,
          useValue: { businessDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        { provide: Dates, useValue: { formatDate: () => '18 October 2026' } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new FixedDepositsCashTransactionComponent());
    component.ngOnInit();
    return component;
  }

  it('should submit a valid transaction and navigate', () => {
    const component = createComponent();
    component.accountTransactionForm.patchValue({ transactionAmount: 250, paymentTypeId: 1 });

    component.submit();

    expect(fixedDepositsService.executeFixedDepositsAccountTransactionsCommand).toHaveBeenCalledTimes(1);
    expect(fixedDepositsService.executeFixedDepositsAccountTransactionsCommand).toHaveBeenCalledWith(
      '9',
      'deposit',
      expect.objectContaining({
        transactionAmount: 250,
        transactionDate: '18 October 2026',
        paymentTypeId: 1,
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      })
    );
    expect(router.navigate).toHaveBeenCalledWith(['../../transactions'], {
      relativeTo: TestBed.inject(ActivatedRoute)
    });
  });

  it.each([
    'Deposit',
    'Withdrawal'
  ])('preserves the note for a fixed deposit %s', (action) => {
    const component = createComponent(action);
    component.accountTransactionForm.patchValue({ transactionAmount: 250, paymentTypeId: 1, note: 'Cash received' });

    component.submit();

    expect(fixedDepositsService.executeFixedDepositsAccountTransactionsCommand).toHaveBeenCalledWith(
      '9',
      action.toLowerCase(),
      expect.objectContaining({ transactionAmount: 250, note: 'Cash received' })
    );
  });

  it.each([
    'Deposit',
    'Withdrawal'
  ])('submits an empty note for a fixed deposit %s', (action) => {
    const component = createComponent(action);
    component.accountTransactionForm.patchValue({ transactionAmount: 250, paymentTypeId: 1, note: '' });

    component.submit();

    expect(fixedDepositsService.executeFixedDepositsAccountTransactionsCommand).toHaveBeenCalledWith(
      '9',
      action.toLowerCase(),
      expect.objectContaining({ transactionAmount: 250, note: '' })
    );
  });

  it('should not submit again while the first request is in flight', () => {
    const component = createComponent();
    component.accountTransactionForm.patchValue({ transactionAmount: 250 });
    const inFlight = new Subject<any>();
    fixedDepositsService.executeFixedDepositsAccountTransactionsCommand.mockReturnValueOnce(inFlight);

    component.submit();
    component.submit();

    expect(fixedDepositsService.executeFixedDepositsAccountTransactionsCommand).toHaveBeenCalledTimes(1);
    expect(component.isSubmitting).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);

    inFlight.next({});
    expect(component.isSubmitting).toBe(true);
    expect(router.navigate).toHaveBeenCalledTimes(1);

    inFlight.complete();
    expect(component.isSubmitting).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  it('should reset isSubmitting on error and allow retrying', () => {
    const component = createComponent();
    component.accountTransactionForm.patchValue({ transactionAmount: 250 });
    fixedDepositsService.executeFixedDepositsAccountTransactionsCommand
      .mockReturnValueOnce(throwError(() => new Error('boom')))
      .mockReturnValueOnce(of({}));

    component.submit();
    expect(component.isSubmitting).toBe(false);
    expect(router.navigate).not.toHaveBeenCalled();

    component.submit();
    expect(fixedDepositsService.executeFixedDepositsAccountTransactionsCommand).toHaveBeenCalledTimes(2);
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it('should not call the API when the form is invalid', () => {
    const component = createComponent();
    component.accountTransactionForm.controls['transactionDate'].setValue('');

    component.submit();

    expect(fixedDepositsService.executeFixedDepositsAccountTransactionsCommand).not.toHaveBeenCalled();
    expect(component.isSubmitting).toBe(false);
  });
});
