/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
/** Angular Imports */
import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** Custom Imports */
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { Installment, sumParts, timingOn } from '../repayment-plan';
import { PickedAmount, QuickAmount, RepaymentPlanStore } from '../repayment-plan.store';

/** One installment of the strip. The heights are shares of the whole installment, in percent. */
interface Bucket {
  installment: Installment;
  owed: number;
  overdue: boolean;
  /** What earlier payments cover. */
  paid: number;
  /** What this repayment covers. */
  covered: number;
  settled: boolean;
}

/** Shows what the loan owes and fills in an amount with one click. */
@Component({
  selector: 'mifosx-repayment-picker',
  templateUrl: './repayment-picker.component.html',
  styleUrls: ['./repayment-picker.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CurrencyPipe,
    FaIconComponent,
    MatTooltip
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RepaymentPickerComponent {
  readonly store = inject(RepaymentPlanStore);

  readonly picked = output<PickedAmount>();

  readonly buckets = computed<Bucket[]>(() => {
    const covered = new Map(
      this.store.plan()?.covered.map((entry) => [
        entry.installment,
        entry
      ]) ?? []
    );
    const date = this.store.date();
    return this.store.open().map((installment) => {
      const owed = sumParts(installment.owed);
      const total = Math.max(installment.total, owed);
      // An early payoff leaves out future interest, so it settles every installment without a split.
      const amount = this.store.closesLoan() ? owed : (covered.get(installment)?.amount ?? 0);
      return {
        installment,
        owed,
        overdue: !!date && timingOn(installment, date) === 'pastDue',
        paid: ((total - owed) / total) * 100,
        covered: (amount / total) * 100,
        settled: this.store.closesLoan() || covered.get(installment)?.left === 0
      };
    });
  });

  pick({ id, amount, installments }: QuickAmount): void {
    this.picked.emit({ amount, upTo: id === 'everything' ? null : installments[installments.length - 1].number });
  }

  pickUpTo({ number }: Installment): void {
    this.picked.emit({ amount: this.store.amountUpTo(number), upTo: number });
  }
}
