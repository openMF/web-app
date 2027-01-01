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
import { RecurringDepositsService } from '../../recurring-deposits.service';
import { DepositRecurringDepositsAccountComponent } from './deposit-recurring-deposits-account.component';

describe('DepositRecurringDepositsAccountComponent', () => {
  const businessDate = new Date(2026, 9, 18);
  let recurringDepositsService: { executeRecurringDepositsAccountCommand: jest.Mock };
  let router: { navigate: jest.Mock };
  let cdr: { markForCheck: jest.Mock };

  /**
   * Builds the component for an action with the given transaction template, without rendering the template.
   * @param action Route action name (Deposit or Withdrawal).
   * @param template What GET /recurringdepositaccounts/{id}/transactions/template returns.
   * @returns The initialised component.
   */
  function createComponent(action: string, template: any): DepositRecurringDepositsAccountComponent {
    recurringDepositsService = { executeRecurringDepositsAccountCommand: jest.fn(() => of({})) };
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
            data: of({ recurringDepositsAccountActionData: template }),
            snapshot: { params: { name: action } },
            parent: { snapshot: { params: { recurringDepositAccountId: '5' } } }
          }
        },
        { provide: Router, useValue: router },
        { provide: RecurringDepositsService, useValue: recurringDepositsService },
        {
          provide: SettingsService,
          useValue: { businessDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        { provide: Dates, useValue: { formatDate: () => '18 October 2026' } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new DepositRecurringDepositsAccountComponent());
    component.ngOnInit();
    return component;
  }

  it('should start a deposit with the amount due and the business date', () => {
    const component = createComponent('Deposit', { amount: 100, paymentTypeOptions: [] });

    expect(component.depositRecurringDepositForm.value.transactionAmount).toBe(100);
    expect(component.depositRecurringDepositForm.value.transactionDate).toBe(businessDate);
  });

  it('should add outstanding charges to the deposit amount', () => {
    const component = createComponent('Deposit', { amount: 100, outstandingChargeAmount: 15, paymentTypeOptions: [] });

    expect(component.depositRecurringDepositForm.value.transactionAmount).toBe(115);
  });

  it('should not prefill a withdrawal with the deposit amount', () => {
    const component = createComponent('Withdrawal', { amount: 100, paymentTypeOptions: [] });

    expect(component.depositRecurringDepositForm.value.transactionAmount).toBe(0);
  });

  it('should submit the prefilled deposit amount', () => {
    const component = createComponent('Deposit', { amount: 100, paymentTypeOptions: [] });
    component.depositRecurringDepositForm.patchValue({ paymentTypeId: 1 });

    component.submit();

    expect(recurringDepositsService.executeRecurringDepositsAccountCommand).toHaveBeenCalledWith(
      '5',
      'deposit',
      expect.objectContaining({ transactionAmount: 100, transactionDate: '18 October 2026', paymentTypeId: 1 })
    );
  });

  it.each([
    'Deposit',
    'Withdrawal'
  ])('preserves the note for a recurring deposit %s', (action) => {
    const component = createComponent(action, { amount: 100, paymentTypeOptions: [] });
    component.depositRecurringDepositForm.patchValue({
      transactionAmount: 250,
      paymentTypeId: 1,
      note: 'Cash received'
    });

    component.submit();

    expect(recurringDepositsService.executeRecurringDepositsAccountCommand).toHaveBeenCalledWith(
      '5',
      action.toLowerCase(),
      expect.objectContaining({ transactionAmount: 250, note: 'Cash received' })
    );
  });

  it.each([
    'Deposit',
    'Withdrawal'
  ])('submits an empty note for a recurring deposit %s', (action) => {
    const component = createComponent(action, { amount: 100, paymentTypeOptions: [] });
    component.depositRecurringDepositForm.patchValue({ transactionAmount: 250, paymentTypeId: 1, note: '' });

    component.submit();

    expect(recurringDepositsService.executeRecurringDepositsAccountCommand).toHaveBeenCalledWith(
      '5',
      action.toLowerCase(),
      expect.objectContaining({ transactionAmount: 250, note: '' })
    );
  });

  it('should not submit again while the first request is in flight', () => {
    const component = createComponent('Deposit', { amount: 100, paymentTypeOptions: [] });
    component.depositRecurringDepositForm.patchValue({ paymentTypeId: 1 });
    const inFlight = new Subject<any>();
    recurringDepositsService.executeRecurringDepositsAccountCommand.mockReturnValueOnce(inFlight);

    component.submit();
    component.submit();

    expect(recurringDepositsService.executeRecurringDepositsAccountCommand).toHaveBeenCalledTimes(1);
    expect(component.isSubmitting).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);

    inFlight.next({});
    expect(component.isSubmitting).toBe(true);
    expect(router.navigate).toHaveBeenCalledWith(['../../'], { relativeTo: TestBed.inject(ActivatedRoute) });

    inFlight.complete();
    expect(component.isSubmitting).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  it('should reset isSubmitting on error and allow retrying', () => {
    const component = createComponent('Deposit', { amount: 100, paymentTypeOptions: [] });
    component.depositRecurringDepositForm.patchValue({ paymentTypeId: 1 });
    recurringDepositsService.executeRecurringDepositsAccountCommand
      .mockReturnValueOnce(throwError(() => new Error('boom')))
      .mockReturnValueOnce(of({}));

    component.submit();
    expect(component.isSubmitting).toBe(false);
    expect(router.navigate).not.toHaveBeenCalled();

    component.submit();
    expect(recurringDepositsService.executeRecurringDepositsAccountCommand).toHaveBeenCalledTimes(2);
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it('should not call the API when the form is invalid', () => {
    const component = createComponent('Deposit', { amount: 100, paymentTypeOptions: [] });

    component.submit();

    expect(recurringDepositsService.executeRecurringDepositsAccountCommand).not.toHaveBeenCalled();
    expect(component.isSubmitting).toBe(false);
  });
});
