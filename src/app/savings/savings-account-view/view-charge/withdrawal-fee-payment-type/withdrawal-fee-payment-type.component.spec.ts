/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { ProductsService } from 'app/products/products.service';
import { WithdrawalFeePaymentTypeComponent } from './withdrawal-fee-payment-type.component';

describe('WithdrawalFeePaymentTypeComponent', () => {
  function render(charge: object | Observable<never>, next: Observable<object> = NEVER) {
    const getCharge = jest.fn((chargeId: string): Observable<object> => {
      if (chargeId !== '19') {
        return next;
      }
      return charge instanceof Observable ? charge : of(charge);
    });
    TestBed.configureTestingModule({
      imports: [
        WithdrawalFeePaymentTypeComponent,
        TranslateModule.forRoot()
      ],
      providers: [{ provide: ProductsService, useValue: { getCharge } }]
    });
    const fixture = TestBed.createComponent(WithdrawalFeePaymentTypeComponent);
    fixture.componentRef.setInput('chargeId', 19);
    fixture.detectChanges();
    return { fixture, getCharge, text: fixture.nativeElement.textContent as string };
  }

  it('shows the payment type of the charge definition, without repeating the free withdrawals', () => {
    const { getCharge, text } = render({
      freeWithdrawal: true,
      freeWithdrawalChargeFrequency: 2,
      isPaymentType: true,
      paymentTypeOptions: { id: 7, name: 'ATM' }
    });

    expect(getCharge).toHaveBeenCalledWith('19');
    expect(text).toContain('ATM');
    expect(text).not.toContain('Number of free withdrawals');
  });

  it('loads the payment type again when the charge changes', () => {
    const atm = { isPaymentType: true, paymentTypeOptions: { id: 7, name: 'ATM' } };
    const cash = { isPaymentType: true, paymentTypeOptions: { id: 1, name: 'Cash' } };
    const { fixture } = render(atm, of(cash));

    fixture.componentRef.setInput('chargeId', 20);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Cash');
    expect(fixture.nativeElement.textContent).not.toContain('ATM');
  });

  it('does not keep the previous payment type while the next one loads', () => {
    const { fixture } = render({ isPaymentType: true, paymentTypeOptions: { id: 7, name: 'ATM' } });

    fixture.componentRef.setInput('chargeId', 20);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).not.toContain('ATM');
  });

  it('shows nothing when the charge cannot be loaded', () => {
    expect(render(throwError(() => new Error('forbidden'))).text.trim()).toBe('');
  });

  it('shows nothing when the fee applies to every payment type', () => {
    expect(render({ isPaymentType: false }).text.trim()).toBe('');
  });
});
