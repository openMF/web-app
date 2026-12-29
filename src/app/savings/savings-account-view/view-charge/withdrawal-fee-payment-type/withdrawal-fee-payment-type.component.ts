/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { of } from 'rxjs';
import { catchError, map, startWith, switchMap } from 'rxjs/operators';
import { WithdrawalFeeRules } from 'app/products/charges/models/withdrawal-fee-rules';
import { WithdrawalFeeRulesDetailsComponent } from 'app/products/charges/withdrawal-fee-rules-details/withdrawal-fee-rules-details.component';
import { ProductsService } from 'app/products/products.service';

/**
 * Payment type a savings withdrawal fee is limited to. The savings account charge does not have it,
 * so it is read from the charge definition.
 */
@Component({
  selector: 'mifosx-withdrawal-fee-payment-type',
  template: `
    @if (rules(); as rules) {
      <mifosx-withdrawal-fee-rules-details [charge]="rules"></mifosx-withdrawal-fee-rules-details>
    }
  `,
  styles: ':host { display: contents; }',
  imports: [WithdrawalFeeRulesDetailsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class WithdrawalFeePaymentTypeComponent {
  private productsService = inject(ProductsService);

  /** Id of the charge definition. */
  readonly chargeId = input.required<number>();

  /** Payment type rule of the charge. Empty until it is loaded, and when it cannot be loaded. */
  readonly rules = toSignal(
    toObservable(this.chargeId).pipe(
      switchMap((chargeId) =>
        this.productsService.getCharge(String(chargeId)).pipe(
          map(({ isPaymentType, paymentTypeOptions }: WithdrawalFeeRules): WithdrawalFeeRules => ({
            isPaymentType,
            paymentTypeOptions
          })),
          catchError(() => of(null)),
          startWith(null)
        )
      )
    ),
    { initialValue: null }
  );
}
