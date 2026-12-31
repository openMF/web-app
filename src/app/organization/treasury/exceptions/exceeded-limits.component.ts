/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { TreasuryCountPipe } from '../shared/treasury-count.pipe';
import { TreasuryLabelPipe } from '../shared/treasury-label.pipe';
import { TreasuryMoneyPipe } from '../shared/treasury-money.pipe';
import { COUNT_LIMITS, LimitEvaluation } from '../treasury.models';
import { exceededLimits } from './exceeded-limits';

/** What an exception approval would allow this one batch to exceed, and by how much. */
@Component({
  selector: 'mifosx-exceeded-limits',
  templateUrl: './exceeded-limits.component.html',
  styleUrls: ['./exceeded-limits.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    TreasuryCountPipe,
    TreasuryLabelPipe,
    TreasuryMoneyPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ExceededLimitsComponent {
  readonly limits = input.required<LimitEvaluation[]>();
  readonly currency = input.required<string>();
  readonly exceeded = computed(() => exceededLimits(this.limits()));

  counts(limit: string): boolean {
    return COUNT_LIMITS.includes(limit);
  }
}
