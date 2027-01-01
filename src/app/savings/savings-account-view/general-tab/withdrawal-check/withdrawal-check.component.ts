/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { WithdrawalCheck } from '../savings-funds';

/** Tells before a withdrawal is made whether it is possible, what it costs and what is left. Saves nothing. */
@Component({
  selector: 'mifosx-withdrawal-check',
  templateUrl: './withdrawal-check.component.html',
  styleUrls: ['./withdrawal-check.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CurrencyPipe,
    FormsModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class WithdrawalCheckComponent {
  /** Result for the amount, or for an amount of zero while none that can be withdrawn is entered. */
  readonly check = input.required<WithdrawalCheck>();
  /** Largest amount that can be withdrawn. */
  readonly most = input.required<number>();
  /** Smallest amount that the withdrawal page accepts. */
  readonly least = input.required<number>();
  readonly currencyCode = input.required<string>();
  /** As many decimals as the currency has. */
  readonly digits = input.required<string>();
  readonly hasFee = input(false);
  /** Amount as entered, or null while the field is empty. */
  readonly amount = model.required<number | null>();
  readonly withdraw = output<void>();

  readonly isPossible = computed(() => !this.check().overBy);
}
