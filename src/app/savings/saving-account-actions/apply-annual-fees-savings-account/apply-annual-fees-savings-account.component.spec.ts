/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { ApplyAnnualFeesSavingsAccountComponent } from './apply-annual-fees-savings-account.component';

describe('ApplyAnnualFeesSavingsAccountComponent', () => {
  const businessDate = new Date(2026, 9, 18);
  let savingsService: { executeSavingsAccountChargesCommand: jest.Mock };
  let router: { navigate: jest.Mock };
  let cdr: { markForCheck: jest.Mock };
  const annualFee = {
    id: 42,
    name: 'Annual fee - INR',
    amount: 150,
    chargeTimeType: { code: 'chargeTimeType.annualFee' }
  };

  function createComponent(
    savingsAccountActionData: any = { charges: [annualFee] }
  ): ApplyAnnualFeesSavingsAccountComponent {
    savingsService = { executeSavingsAccountChargesCommand: jest.fn(() => of({})) };
    router = { navigate: jest.fn() };
    cdr = { markForCheck: jest.fn() };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        { provide: ChangeDetectorRef, useValue: cdr },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { params: { savingAccountId: '8' } },
            data: of({ savingsAccountActionData })
          }
        },
        { provide: Router, useValue: router },
        { provide: SavingsService, useValue: savingsService },
        {
          provide: SettingsService,
          useValue: { businessDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        { provide: Dates, useValue: { formatDate: () => '18 October 2026' } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new ApplyAnnualFeesSavingsAccountComponent());
    component.ngOnInit();
    return component;
  }

  it('submits the annual fee payment and navigates', () => {
    const component = createComponent();
    component.applyAnnualFeesForm.patchValue({ dueDate: businessDate });

    component.submit();

    expect(savingsService.executeSavingsAccountChargesCommand).toHaveBeenCalledWith(
      '8',
      'paycharge',
      {
        dueDate: '18 October 2026',
        amount: 150,
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      },
      42
    );
    expect(router.navigate).toHaveBeenCalledWith(['../../'], { relativeTo: TestBed.inject(ActivatedRoute) });
  });

  it('ignores repeated submit calls while a request is in flight', () => {
    const component = createComponent();
    component.applyAnnualFeesForm.patchValue({ dueDate: businessDate });
    const inFlight = new Subject<any>();
    savingsService.executeSavingsAccountChargesCommand.mockReturnValueOnce(inFlight);

    component.submit();
    component.submit();

    expect(savingsService.executeSavingsAccountChargesCommand).toHaveBeenCalledTimes(1);
    expect(component.isSubmitting).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);

    inFlight.next({});
    expect(component.isSubmitting).toBe(true);
    expect(router.navigate).toHaveBeenCalledTimes(1);

    inFlight.complete();
    expect(component.isSubmitting).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  it('restores isSubmitting on error and allows retrying', () => {
    const component = createComponent();
    component.applyAnnualFeesForm.patchValue({ dueDate: businessDate });
    savingsService.executeSavingsAccountChargesCommand
      .mockReturnValueOnce(throwError(() => new Error('boom')))
      .mockReturnValueOnce(of({}));

    component.submit();
    expect(component.isSubmitting).toBe(false);
    expect(router.navigate).not.toHaveBeenCalled();

    component.submit();
    expect(savingsService.executeSavingsAccountChargesCommand).toHaveBeenCalledTimes(2);
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it('does not call the API when the form is invalid', () => {
    const component = createComponent();

    component.submit();

    expect(savingsService.executeSavingsAccountChargesCommand).not.toHaveBeenCalled();
    expect(component.isSubmitting).toBe(false);
  });

  it('takes the charge and amount from the annual fee charge, whatever its name', () => {
    const monthlyFee = { id: 3, name: 'Monthly Fee', amount: 5, chargeTimeType: { code: 'chargeTimeType.monthlyFee' } };
    const renamedAnnualFee = { ...annualFee, id: 7, name: 'Cuota anual - MXN', amount: 25 };

    const component = createComponent({ charges: [
        monthlyFee,
        renamedAnnualFee
      ] });

    expect(component.chargeId).toBe(7);
    expect(component.applyAnnualFeesForm.value.amount).toBe(25);
  });

  it('opens without an error and sends nothing when the account has no charges', () => {
    const component = createComponent({});
    component.applyAnnualFeesForm.patchValue({ dueDate: businessDate, amount: 25 });

    component.submit();

    expect(component.chargeId).toBeUndefined();
    expect(savingsService.executeSavingsAccountChargesCommand).not.toHaveBeenCalled();
  });
});
