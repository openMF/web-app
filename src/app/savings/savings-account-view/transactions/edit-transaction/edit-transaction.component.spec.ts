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
import { provideNativeDateAdapter } from '@angular/material/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { EditTransactionComponent } from './edit-transaction.component';

describe('Savings EditTransactionComponent', () => {
  /** A deposit as the savings transaction template endpoint returns it. */
  const depositTemplate = {
    id: 1,
    date: [
      2026,
      6,
      1
    ],
    amount: 500,
    // Fineract returns the payment type only inside paymentDetailData, never as a flat paymentTypeId.
    paymentDetailData: { id: 3, paymentType: { id: 4, name: 'Cash' } },
    currency: { code: 'USD', displaySymbol: '$' },
    paymentTypeOptions: [{ id: 4, name: 'Cash' }]
  };

  function createComponent(template: any = depositTemplate): EditTransactionComponent {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        FormBuilder,
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ savingsAccountTransactionTemplate: template }),
            snapshot: { params: { savingAccountId: '1' } }
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        {
          provide: SavingsService,
          useValue: { executeSavingsAccountTransactionsCommand: jest.fn().mockReturnValue(of({})) }
        },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2026, 5, 10), dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        {
          provide: Dates,
          useValue: {
            parseDate: (value: number[]) => new Date(value[0], value[1] - 1, value[2]),
            formatDate: () => '01 June 2026'
          }
        }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new EditTransactionComponent());
    component.ngOnInit();
    return component;
  }

  it('prefills the payment type from the payment detail of the transaction', () => {
    const component = createComponent();

    expect(component.editTransactionForm.controls.paymentTypeId.value).toBe(4);
    expect(component.editTransactionForm.controls.transactionAmount.value).toBe(500);
  });

  it('leaves the payment type empty when the transaction has no payment detail', () => {
    const component = createComponent({ ...depositTemplate, paymentDetailData: null });

    expect(component.editTransactionForm.controls.paymentTypeId.value).toBe('');
  });

  it('keeps the saved receipt number when only the amount is changed', () => {
    const component = createComponent({
      ...depositTemplate,
      paymentDetailData: { id: 3, paymentType: { id: 4, name: 'Cash' }, receiptNumber: 'R-1' }
    });
    const savingsService = TestBed.inject(SavingsService);

    expect(component.showPaymentDetails).toBe(true);
    component.editTransactionForm.controls.transactionAmount.setValue(450);
    component.submit();

    expect(savingsService.executeSavingsAccountTransactionsCommand).toHaveBeenCalledWith(
      '1',
      'modify',
      expect.objectContaining({ transactionAmount: 450, paymentTypeId: 4, receiptNumber: 'R-1', checkNumber: '' }),
      1
    );
  });

  it('sends a typed amount as a number, so 60.5 in German is not saved as 605', () => {
    const component = createComponent();
    TestBed.inject(SettingsService).language.code = 'de';
    const savingsService = TestBed.inject(SavingsService);

    // The amount input gives the typed text, and it takes only a dot for the cents.
    component.editTransactionForm.controls.transactionAmount.setValue('60.5');
    component.submit();

    expect(savingsService.executeSavingsAccountTransactionsCommand).toHaveBeenCalledWith(
      '1',
      'modify',
      expect.objectContaining({ transactionAmount: 60.5, locale: 'de' }),
      1
    );
  });

  it('keeps the saved receipt number when the payment details are hidden and shown again', () => {
    const component = createComponent({
      ...depositTemplate,
      paymentDetailData: { id: 3, paymentType: { id: 4, name: 'Cash' }, receiptNumber: 'R-1' }
    });
    const savingsService = TestBed.inject(SavingsService);

    component.addPaymentDetails();
    expect(component.showPaymentDetails).toBe(false);
    component.submit();
    expect(savingsService.executeSavingsAccountTransactionsCommand).toHaveBeenCalledWith(
      '1',
      'modify',
      expect.objectContaining({ receiptNumber: 'R-1' }),
      1
    );

    component.addPaymentDetails();
    expect(component.editTransactionForm.controls['receiptNumber'].value).toBe('R-1');
  });

  it('does not open the payment details when the transaction has none', () => {
    const component = createComponent();

    expect(component.showPaymentDetails).toBe(false);
    expect(component.editTransactionForm.controls['receiptNumber']).toBeUndefined();
  });

  describe('minimum transaction amount', () => {
    it.each([
      { code: 'USD', decimalPlaces: 2, tooSmall: 0.001, smallest: 0.01 },
      { code: 'JPY', decimalPlaces: 0, tooSmall: 0.4, smallest: 1 },
      { code: 'KWD', decimalPlaces: 3, tooSmall: 0.0004, smallest: 0.001 }
    ])('takes $smallest $code but not $tooSmall $code', ({ code, decimalPlaces, tooSmall, smallest }) => {
      const component = createComponent({ ...depositTemplate, currency: { code, displaySymbol: code, decimalPlaces } });
      const amount = component.editTransactionForm.controls.transactionAmount;
      expect(component.editTransactionForm.valid).toBe(true);

      amount.setValue(String(tooSmall));
      expect(amount.hasError('min')).toBe(true);
      expect(component.editTransactionForm.valid).toBe(false);

      amount.setValue(String(smallest));
      expect(component.editTransactionForm.valid).toBe(true);
    });

    it('does not take zero when the currency is not known', () => {
      const component = createComponent({ ...depositTemplate, currency: null });
      const amount = component.editTransactionForm.controls.transactionAmount;

      amount.setValue('0');
      expect(amount.hasError('min')).toBe(true);

      amount.setValue('0.000001');
      expect(amount.valid).toBe(true);
    });

    it('disables Submit and names the minimum when the amount rounds to zero', () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [
          EditTransactionComponent,
          NoopAnimationsModule,
          TranslateModule.forRoot()
        ],
        providers: [
          provideRouter([]),
          provideNativeDateAdapter(),
          {
            provide: ActivatedRoute,
            useValue: {
              data: of({
                savingsAccountTransactionTemplate: {
                  ...depositTemplate,
                  currency: { code: 'USD', displaySymbol: '$', decimalPlaces: 2 }
                }
              }),
              snapshot: { params: { savingAccountId: '1' } }
            }
          },
          { provide: SavingsService, useValue: {} },
          {
            provide: SettingsService,
            useValue: { businessDate: new Date(2026, 5, 10), dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
          },
          { provide: Dates, useValue: { parseDate: () => new Date(2026, 5, 1) } }
        ]
      });
      const fixture = TestBed.createComponent(EditTransactionComponent);
      fixture.detectChanges();
      const submit: HTMLButtonElement = fixture.nativeElement.querySelector('button[color="primary"]');
      expect(submit.disabled).toBe(false);

      const amount = fixture.componentInstance.editTransactionForm.controls.transactionAmount;
      amount.setValue('0.001');
      amount.markAsTouched();
      fixture.debugElement.injector.get(ChangeDetectorRef).markForCheck();
      fixture.detectChanges();

      expect(submit.disabled).toBe(true);
      expect(fixture.nativeElement.querySelector('mat-error').textContent).toContain('0.01');
    });
  });
});
