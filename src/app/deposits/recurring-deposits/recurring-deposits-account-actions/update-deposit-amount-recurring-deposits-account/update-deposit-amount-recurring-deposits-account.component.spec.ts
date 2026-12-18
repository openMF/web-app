/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { RecurringDepositsService } from 'app/deposits/recurring-deposits/recurring-deposits.service';
import { SettingsService } from 'app/settings/settings.service';
import { UpdateDepositAmountRecurringDepositsAccountComponent } from './update-deposit-amount-recurring-deposits-account.component';

describe('UpdateDepositAmountRecurringDepositsAccountComponent', () => {
  /** An active account as the recurring deposit account endpoint returns it. */
  const accountData = {
    id: 230,
    mandatoryRecommendedDepositAmount: 2000,
    currency: { code: 'INR', displaySymbol: '₹' }
  };

  function createComponent(data: any = accountData): UpdateDepositAmountRecurringDepositsAccountComponent {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ recurringDepositsAccountActionData: data }),
            parent: { snapshot: { params: { recurringDepositAccountId: '230' } } }
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        {
          provide: RecurringDepositsService,
          useValue: { executeRecurringDepositsAccountCommand: jest.fn().mockReturnValue(of({})) }
        },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2026, 5, 10), dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        { provide: Dates, useValue: { formatDate: () => '10 June 2026' } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new UpdateDepositAmountRecurringDepositsAccountComponent());
    component.ngOnInit();
    return component;
  }

  it('starts with the deposit amount the account has now', () => {
    const component = createComponent();

    expect(component.updateDepositAmountForm.controls.mandatoryRecommendedDepositAmount.value).toBe(2000);
    expect(component.currency).toEqual(accountData.currency);
  });

  it('is not valid without an amount', () => {
    const component = createComponent({ ...accountData, mandatoryRecommendedDepositAmount: null });

    expect(component.updateDepositAmountForm.valid).toBe(false);
  });

  it('is not valid when the amount is zero, because Fineract only takes an amount above zero', () => {
    const component = createComponent();
    component.updateDepositAmountForm.controls.mandatoryRecommendedDepositAmount.setValue(0);

    expect(component.updateDepositAmountForm.valid).toBe(false);
  });

  it('sends the amount as a number, so the backend does not read it with the locale', () => {
    const component = createComponent();
    const recurringDepositsService = TestBed.inject(RecurringDepositsService);
    // the amount field keeps what the user typed, which is a string
    component.updateDepositAmountForm.controls.mandatoryRecommendedDepositAmount.setValue('2500.50');

    component.submit();

    expect(recurringDepositsService.executeRecurringDepositsAccountCommand).toHaveBeenCalledWith(
      '230',
      'updateDepositAmount',
      expect.objectContaining({ mandatoryRecommendedDepositAmount: 2500.5 })
    );
  });

  it('sends the new amount and the effective date', () => {
    const component = createComponent();
    const recurringDepositsService = TestBed.inject(RecurringDepositsService);
    component.updateDepositAmountForm.controls.mandatoryRecommendedDepositAmount.setValue(2500);

    component.submit();

    expect(recurringDepositsService.executeRecurringDepositsAccountCommand).toHaveBeenCalledWith(
      '230',
      'updateDepositAmount',
      expect.objectContaining({
        mandatoryRecommendedDepositAmount: 2500,
        effectiveDate: '10 June 2026',
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      })
    );
  });
});
