/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UntypedFormControl, UntypedFormGroup } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, of, throwError } from 'rxjs';
import { OrganizationService } from 'app/organization/organization.service';
import { addWithdrawalFeeRules, WithdrawalFeeRules, WithdrawalFeeRulesFormGroup } from '../models/withdrawal-fee-rules';
import { WithdrawalFeeRulesDetailsComponent } from '../withdrawal-fee-rules-details/withdrawal-fee-rules-details.component';
import { WithdrawalFeeRulesFieldsComponent } from './withdrawal-fee-rules-fields.component';

const cash = { id: 1, name: 'Cash' };
const atm = { id: 7, name: 'ATM' };

function configure(paymentTypes: Observable<unknown> = of([cash])) {
  TestBed.configureTestingModule({
    imports: [
      WithdrawalFeeRulesFieldsComponent,
      WithdrawalFeeRulesDetailsComponent,
      NoopAnimationsModule,
      TranslateModule.forRoot()
    ],
    providers: [{ provide: OrganizationService, useValue: { getPaymentTypes: () => paymentTypes } }]
  });
}

describe('WithdrawalFeeRulesFieldsComponent', () => {
  function render(switches: { freeWithdrawals?: boolean; onlyPaymentType?: boolean }) {
    const chargeForm = new UntypedFormGroup({
      chargeAppliesTo: new UntypedFormControl(2),
      chargeTimeType: new UntypedFormControl(5)
    });
    addWithdrawalFeeRules(chargeForm, TestBed.inject(DestroyRef));
    const form = chargeForm.get('withdrawalFeeRules') as WithdrawalFeeRulesFormGroup;
    form.patchValue(switches);
    const fixture = TestBed.createComponent(WithdrawalFeeRulesFieldsComponent);
    fixture.componentRef.setInput('form', form);
    fixture.detectChanges();
    const controls = Array.from<Element>(fixture.nativeElement.querySelectorAll('[formcontrolname]')).map((element) =>
      element.getAttribute('formcontrolname')
    );
    return { fixture, controls };
  }

  it('shows only the switches while both rules are off', () => {
    configure();

    expect(render({}).controls).toEqual([
      'freeWithdrawals',
      'onlyPaymentType'
    ]);
  });

  it('shows the fields of the rules that are on', () => {
    configure();

    expect(render({ freeWithdrawals: true, onlyPaymentType: true }).controls).toEqual([
      'freeWithdrawals',
      'freeWithdrawalCount',
      'restartEvery',
      'restartPeriod',
      'onlyPaymentType',
      'paymentTypeId'
    ]);
  });

  it('says when a number is too large', () => {
    configure();
    const { fixture } = render({ freeWithdrawals: true });
    const { freeWithdrawalCount } = fixture.componentInstance.form.controls;
    freeWithdrawalCount.setValue('10000');
    freeWithdrawalCount.markAsTouched();
    fixture.componentRef.changeDetectorRef.markForCheck();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('mat-error').textContent).toContain('periodRange');
  });

  it('offers the saved payment type once, also when it is not in the list', () => {
    configure();
    const { fixture } = render({ onlyPaymentType: true });

    fixture.componentRef.setInput('savedPaymentType', atm);
    expect(fixture.componentInstance.paymentTypeOptions).toEqual([
      atm,
      cash
    ]);
    fixture.componentRef.setInput('savedPaymentType', cash);
    expect(fixture.componentInstance.paymentTypeOptions).toEqual([cash]);
  });

  it('says when the payment types could not be loaded', () => {
    configure(throwError(() => new Error('forbidden')));

    expect(render({ onlyPaymentType: true }).fixture.nativeElement.textContent).toContain(
      'Payment types could not be loaded'
    );
  });
});

describe('WithdrawalFeeRulesDetailsComponent', () => {
  function text(charge: WithdrawalFeeRules): string {
    configure();
    const fixture = TestBed.createComponent(WithdrawalFeeRulesDetailsComponent);
    fixture.componentRef.setInput('charge', charge);
    fixture.detectChanges();
    return fixture.nativeElement.textContent.replace(/\s+/g, ' ').trim();
  }

  it('shows nothing for a charge without rules', () => {
    expect(text({ freeWithdrawal: false, freeWithdrawalChargeFrequency: 0, isPaymentType: false })).toBe('');
  });

  it('shows both rules of a charge', () => {
    const shown = text({
      freeWithdrawal: true,
      freeWithdrawalChargeFrequency: 2,
      restartFrequency: 1,
      restartFrequencyEnum: 2,
      isPaymentType: true,
      paymentTypeOptions: atm
    });

    expect(shown).toContain('Number of free withdrawals 2');
    expect(shown).toMatch(/Count starts again every 1 \S*Months/);
    expect(shown).toContain('ATM');
  });

  it('shows the free withdrawals of a savings account charge', () => {
    expect(
      text({ isFreeWithdrawal: true, freeWithdrawalChargeFrequency: 3, restartFrequency: 1, restartFrequencyEnum: 0 })
    ).toMatch(/Number of free withdrawals 3 .*Days/);
  });
});
