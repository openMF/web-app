/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { DepositGrowth, balanceOn, daysBetween } from '../deposit-growth';

/**
 * Compares closing the deposit on a day with waiting for maturity. It only uses the loaded account: the
 * calculatePrematureAmount command of Fineract saves its result on the account, so it must not run on a view page.
 */
@Component({
  selector: 'mifosx-early-closure',
  templateUrl: './early-closure.component.html',
  styleUrls: ['./early-closure.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CurrencyPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EarlyClosureComponent {
  readonly growth = input.required<DepositGrowth>();
  readonly currencyCode = input.required<string>();
  readonly maturityAmount = input.required<number>();
  /** First day the deposit can be closed on: today. */
  readonly from = input.required<Date>();
  /** Last day before the deposit matures. */
  readonly until = input.required<Date>();
  readonly date = model.required<Date>();
  readonly closeAccount = output<void>();

  readonly isToday = computed(() => daysBetween(this.from(), this.date()) === 0);
  readonly balance = computed(() => balanceOn(this.growth(), daysBetween(this.growth().start, this.date())).balance);
  readonly lessThanMaturity = computed(() => Math.max(this.maturityAmount() - this.balance(), 0));

  /** Takes a day from the field, which goes back to the last accepted day when this one is ignored. */
  pick(date: Date | null): void {
    if (date && daysBetween(this.from(), date) >= 0 && daysBetween(date, this.until()) >= 0) {
      this.date.set(date);
    }
  }
}
