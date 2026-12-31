/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** Custom Imports */
import {
  WithdrawableAccount,
  currencyDigits,
  forceWithdrawableBalance,
  hasAmountOnHold,
  hasWithdrawalFee,
  roundToCurrency
} from 'app/savings/shared/withdrawable-balance';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Shows what a forced withdrawal does to the balance of a savings account, and warns when the
 * account ends below zero or the amount is more than it allows.
 */
@Component({
  selector: 'mifosx-force-withdrawal-summary',
  templateUrl: './force-withdrawal-summary.component.html',
  styleUrls: ['./force-withdrawal-summary.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CurrencyPipe,
    FaIconComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ForceWithdrawalSummaryComponent {
  readonly account = input.required<WithdrawableAccount>();
  /** How far below zero a forced withdrawal may take the account. */
  readonly limit = input.required<number>();
  /** Amount as typed in the form, so it can also be empty or a string. */
  readonly amount = input<number | string | null>(0);

  protected readonly currencyCode = computed(() => this.account().currency?.code ?? '');
  /** As many decimals as the currency has, so that the shown maximum is the one the form accepts. */
  protected readonly digits = computed(() => currencyDigits(this.account().currency));
  protected readonly currentBalance = computed(() => this.account().summary?.accountBalance ?? 0);
  protected readonly amountOnHold = computed(() => this.account().savingsAmountOnHold ?? 0);
  protected readonly onHold = computed(() => hasAmountOnHold(this.account()));
  protected readonly withdrawalFee = computed(() => hasWithdrawalFee(this.account()));
  protected readonly mostAllowed = computed(() => forceWithdrawableBalance(this.account(), this.limit()));
  private readonly requested = computed(() => Number(this.amount()) || 0);
  protected readonly balanceAfter = computed(() =>
    roundToCurrency(this.currentBalance() - this.requested(), this.account().currency)
  );
  protected readonly pastLimit = computed(() => {
    const most = this.mostAllowed();
    return most !== undefined && this.requested() > most;
  });
  protected readonly belowZero = computed(() => this.requested() > 0 && !this.pastLimit() && this.balanceAfter() < 0);
}
