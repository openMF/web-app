/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatDatepickerInput } from '@angular/material/datepicker';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { RecurringDepositsService } from 'app/deposits/recurring-deposits/recurring-deposits.service';
import { SettingsService } from 'app/settings/settings.service';
import { UpdateDepositAmountRecurringDepositsAccountComponent } from './update-deposit-amount-recurring-deposits-account.component';

/** An active account as the recurring deposit account endpoint returns it. */
const accountData = {
  id: 230,
  mandatoryRecommendedDepositAmount: 2000,
  currency: { code: 'INR', displaySymbol: '₹' }
};

describe('UpdateDepositAmountRecurringDepositsAccountComponent', () => {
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
          useValue: {
            businessDate: new Date(2026, 5, 10),
            maxFutureDate: new Date(2100, 0, 1),
            dateFormat: 'dd MMMM yyyy',
            language: { code: 'en' }
          }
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

describe('UpdateDepositAmountRecurringDepositsAccountComponent effective date', () => {
  const businessDate = new Date(2026, 5, 10);
  const maxFutureDate = new Date(2100, 0, 1);
  let fixture: ComponentFixture<UpdateDepositAmountRecurringDepositsAccountComponent>;

  /** The `Effective Date` datepicker, as bound in the template. */
  function effectiveDatePicker(): MatDatepickerInput<Date> {
    return fixture.debugElement
      .query(By.css('input[formControlName="effectiveDate"]'))
      .injector.get<MatDatepickerInput<Date>>(MatDatepickerInput);
  }

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [
        UpdateDepositAmountRecurringDepositsAccountComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        provideNativeDateAdapter(),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ recurringDepositsAccountActionData: accountData }),
            parent: { snapshot: { params: { recurringDepositAccountId: '230' } } }
          }
        },
        {
          provide: RecurringDepositsService,
          useValue: { executeRecurringDepositsAccountCommand: jest.fn().mockReturnValue(of({})) }
        },
        {
          provide: SettingsService,
          useValue: { businessDate, maxFutureDate, dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        { provide: Dates, useValue: { formatDate: () => '10 June 2026' } }
      ]
    });
    fixture = TestBed.createComponent(UpdateDepositAmountRecurringDepositsAccountComponent);
    fixture.detectChanges();
  });

  it('allows an effective date after the business date', () => {
    expect(effectiveDatePicker().max).toEqual(maxFutureDate);
  });

  it('still starts on the business date', () => {
    expect(fixture.componentInstance.updateDepositAmountForm.controls.effectiveDate.value).toEqual(businessDate);
  });
});
