/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { BalanceSteps } from '../savings-funds';

/** One bar per kind of money movement, each starting where the one before it ended, down to the balance. */
@Component({
  selector: 'mifosx-balance-steps',
  templateUrl: './balance-steps.component.html',
  styleUrls: ['./balance-steps.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CurrencyPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class BalanceStepsComponent {
  readonly chart = input.required<BalanceSteps>();
  readonly balance = input.required<number>();
  readonly currencyCode = input.required<string>();
  /** As many decimals as the currency has. */
  readonly digits = input.required<string>();
}
