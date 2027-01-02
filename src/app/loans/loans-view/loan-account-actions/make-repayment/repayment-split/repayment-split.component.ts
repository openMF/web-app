/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
/** Angular Imports */
import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';

/** Custom Imports */
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PARTS, Part, sumParts } from '../repayment-plan';
import { RepaymentPlanStore } from '../repayment-plan.store';

const PART_LABELS: Readonly<Record<Part, string>> = {
  penalty: 'labels.inputs.Penalties',
  fee: 'labels.inputs.Fees',
  interest: 'labels.inputs.Interest',
  principal: 'labels.inputs.Principal'
};

/** Shows what the entered amount pays and what the loan still owes after it. */
@Component({
  selector: 'mifosx-repayment-split',
  templateUrl: './repayment-split.component.html',
  styleUrls: ['./repayment-split.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CurrencyPipe,
    FaIconComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RepaymentSplitComponent {
  readonly store = inject(RepaymentPlanStore);

  /** The parts of the payment, each with its share of the bar. */
  readonly parts = computed(() => {
    const plan = this.store.plan();
    if (!plan) {
      return [];
    }
    const total = sumParts(plan.parts);
    return PARTS.filter((part) => plan.parts[part] > 0).map((part) => ({
      part,
      labelKey: PART_LABELS[part],
      amount: plan.parts[part],
      share: (plan.parts[part] / total) * 100
    }));
  });
}
