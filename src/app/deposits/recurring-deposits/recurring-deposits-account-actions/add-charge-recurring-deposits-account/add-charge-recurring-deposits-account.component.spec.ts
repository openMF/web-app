/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, of, Subject, throwError } from 'rxjs';

import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { SavingsService } from 'app/savings/savings.service';
import { AddChargeRecurringDepositsAccountComponent } from './add-charge-recurring-deposits-account.component';

describe('AddChargeRecurringDepositsAccountComponent', () => {
  let fixture: ComponentFixture<AddChargeRecurringDepositsAccountComponent>;
  let getChargeTemplate: jest.Mock;
  let createSavingsCharge: jest.Mock;
  let navigate: jest.SpyInstance;

  beforeEach(async () => {
    getChargeTemplate = jest.fn(() =>
      of({
        amount: 25,
        chargeCalculationType: { id: 1 },
        chargeTimeType: { id: 2, value: 'Specified due date' }
      })
    );
    createSavingsCharge = jest.fn();
    await TestBed.configureTestingModule({
      imports: [
        AddChargeRecurringDepositsAccountComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNativeDateAdapter(),
        provideAnimationsAsync(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              recurringDepositsAccountActionData: {
                chargeOptions: [
                  { id: 3, name: 'Statement fee', currency: { name: 'US Dollar' } },
                  { id: 4, name: 'Withdrawal fee', currency: { name: 'US Dollar' } }
                ]
              }
            }),
            parent: { snapshot: { params: { recurringDepositAccountId: '12' } } }
          }
        },
        { provide: SavingsService, useValue: { getChargeTemplate, createSavingsCharge } },
        { provide: PendingApprovalService, useValue: { handle: () => false } },
        {
          provide: SettingsService,
          useValue: { maxFutureDate: new Date(2030, 0, 1), dateFormat: 'dd MMMM yyyy', language: { code: 'en' } }
        },
        {
          provide: Dates,
          // Only a date picked in the form can be formatted; text means it was formatted before.
          useValue: { formatDate: (date: unknown) => (date instanceof Date ? '28 December 2026' : 'formatted twice') }
        }
      ]
    }).compileComponents();
    navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(AddChargeRecurringDepositsAccountComponent);
    fixture.detectChanges();
    const form = fixture.componentInstance.recurringDepositsChargeForm;
    form.patchValue({ chargeId: 3 });
    form.patchValue({ dueDate: new Date(2026, 11, 28) });
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
  });

  const submitButton = (): HTMLButtonElement =>
    fixture.nativeElement.querySelector('mat-card-actions button[color="primary"]');
  const amountInput = (): HTMLInputElement | null =>
    fixture.nativeElement.querySelector('input[formControlName="amount"]');

  /** Picks the withdrawal fee instead, with its details still on their way (or failing). */
  const pickWithdrawalFee = (details: Observable<any>) => {
    getChargeTemplate.mockReturnValueOnce(details);
    fixture.componentInstance.recurringDepositsChargeForm.controls.chargeId.setValue(4);
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
  };

  it('waits for the details of a newly picked charge before it can be submitted', () => {
    const details = new Subject<any>();
    createSavingsCharge.mockReturnValue(of({ resourceId: 9 }));
    pickWithdrawalFee(details);

    // The statement fee's amount and due date are not sent with the withdrawal fee.
    submitButton().click();
    fixture.componentInstance.submit();
    expect(createSavingsCharge).not.toHaveBeenCalled();
    expect(submitButton().disabled).toBe(true);
    expect(amountInput()).toBeNull();

    details.next({ amount: 40, chargeCalculationType: { id: 1 }, chargeTimeType: { id: 5, value: 'Withdrawal Fee' } });
    fixture.detectChanges();
    expect(amountInput().value).toBe('40');
    submitButton().click();

    expect(createSavingsCharge).toHaveBeenCalledTimes(1);
    const sent = createSavingsCharge.mock.calls[0][2];
    expect(sent).toEqual(expect.objectContaining({ chargeId: 4, amount: 40 }));
    expect(sent).not.toHaveProperty('dueDate');
  });

  it('does not submit a newly picked charge whose details failed to load', () => {
    pickWithdrawalFee(throwError(() => new Error('Network error')));

    submitButton().click();
    fixture.componentInstance.submit();
    expect(createSavingsCharge).not.toHaveBeenCalled();
    expect(submitButton().disabled).toBe(true);
    expect(amountInput()).toBeNull();
  });

  it('adds the charge once when Submit is clicked again before Fineract answers', () => {
    const added = new Subject<any>();
    createSavingsCharge.mockReturnValue(added);

    submitButton().click();
    submitButton().click();
    fixture.detectChanges();

    expect(createSavingsCharge).toHaveBeenCalledTimes(1);
    expect(createSavingsCharge).toHaveBeenCalledWith(
      '12',
      'charges',
      expect.objectContaining({ chargeId: 3, amount: 25, dueDate: '28 December 2026' })
    );
    expect(submitButton().disabled).toBe(true);

    added.next({ resourceId: 9 });

    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('lets the user submit the same charge again after Fineract refuses it', () => {
    const refused = new Subject<any>();
    createSavingsCharge.mockReturnValueOnce(refused).mockReturnValueOnce(of({ resourceId: 9 }));

    submitButton().click();
    refused.error(new Error('Refused'));
    fixture.detectChanges();
    expect(submitButton().disabled).toBe(false);

    submitButton().click();

    expect(createSavingsCharge).toHaveBeenCalledTimes(2);
    expect(createSavingsCharge.mock.calls[1][2]).toEqual(createSavingsCharge.mock.calls[0][2]);
    expect(createSavingsCharge.mock.calls[1][2].dueDate).toBe('28 December 2026');
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('keeps Submit usable when the charge details have not loaded yet', () => {
    const component = fixture.componentInstance;
    const details = component.chargeDetails;
    // The charge template request failed, so the details are missing and nothing can be sent yet.
    component.chargeDetails = undefined;

    component.submit();
    expect(createSavingsCharge).not.toHaveBeenCalled();
    expect(component.isSubmitting).toBe(false);

    component.chargeDetails = details;
    createSavingsCharge.mockReturnValue(of({ resourceId: 9 }));
    submitButton().click();

    expect(createSavingsCharge).toHaveBeenCalledTimes(1);
  });

  it('adds and renders the feeInterval control for Monthly Fee charges', () => {
    pickWithdrawalFee(
      of({
        amount: 50,
        chargeCalculationType: { id: 1 },
        chargeTimeType: { id: 7, value: 'Monthly Fee' },
        feeInterval: 2
      })
    );

    const component = fixture.componentInstance;
    expect(component.recurringDepositsChargeForm.contains('feeInterval')).toBe(true);
    expect(component.recurringDepositsChargeForm.get('feeInterval')?.value).toBe(2);
    const feeIntervalInput: HTMLInputElement | null = fixture.nativeElement.querySelector(
      'input[formControlName="feeInterval"]'
    );
    expect(feeIntervalInput).not.toBeNull();
    expect(feeIntervalInput?.value).toBe('2');

    pickWithdrawalFee(
      of({
        amount: 60,
        chargeCalculationType: { id: 1 },
        chargeTimeType: { id: 7, value: 'Monthly Fee' },
        feeInterval: 6
      })
    );
    expect(component.recurringDepositsChargeForm.get('feeInterval')?.value).toBe(6);
    expect(fixture.nativeElement.querySelector('input[formControlName="feeInterval"]')?.value).toBe('6');

    const feeIntervalControl = component.recurringDepositsChargeForm.get('feeInterval');
    feeIntervalControl?.setValue('abc');
    expect(feeIntervalControl?.hasError('pattern')).toBe(true);
    feeIntervalControl?.setValue('1.5');
    expect(feeIntervalControl?.hasError('pattern')).toBe(true);
    feeIntervalControl?.setValue('13');
    expect(feeIntervalControl?.hasError('max')).toBe(true);
    feeIntervalControl?.setValue('2');
    expect(feeIntervalControl?.valid).toBe(true);

    pickWithdrawalFee(
      of({
        amount: 40,
        chargeCalculationType: { id: 1 },
        chargeTimeType: { id: 5, value: 'Withdrawal Fee' }
      })
    );
    expect(component.recurringDepositsChargeForm.contains('feeInterval')).toBe(false);
    expect(fixture.nativeElement.querySelector('input[formControlName="feeInterval"]')).toBeNull();
  });
});
