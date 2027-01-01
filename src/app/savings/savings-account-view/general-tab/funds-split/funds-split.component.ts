/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { SavingsFunds, fundsParts } from '../savings-funds';

/** The balance as a bar: what can be withdrawn, what is held and what has to stay, with the sum below it. */
@Component({
  selector: 'mifosx-funds-split',
  templateUrl: './funds-split.component.html',
  styleUrls: ['./funds-split.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CurrencyPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FundsSplitComponent {
  readonly funds = input.required<SavingsFunds>();
  /** Amount and fees of the withdrawal being checked. */
  readonly leaving = input(0);
  /** Nothing can be withdrawn now, whatever the sum gives. */
  readonly blocked = input(false);
  readonly currencyCode = input.required<string>();
  /** As many decimals as the currency has. */
  readonly digits = input.required<string>();

  readonly parts = computed(() => fundsParts(this.funds(), this.leaving()));
  /** With nothing to take off or to add, the sum would only repeat the balance. */
  readonly hasSum = computed(() => {
    const { onHold, guarantees, minimum, overdraft, fee } = this.funds();
    return onHold + guarantees + minimum + overdraft + fee > 0;
  });
}
