/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';

import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { TreasuryCountPipe } from '../../shared/treasury-count.pipe';
import { TreasuryLabelPipe } from '../../shared/treasury-label.pipe';
import { TreasuryMoneyPipe } from '../../shared/treasury-money.pipe';
import { policyDifferences } from '../treasury-policy';
import { TreasuryConfiguration } from '../treasury-policy.models';

/** Every value that a proposal changes, next to the approved value it replaces. */
@Component({
  selector: 'mifosx-policy-changes',
  templateUrl: './policy-changes.component.html',
  styleUrls: ['./policy-changes.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIcon,
    TreasuryCountPipe,
    TreasuryLabelPipe,
    TreasuryMoneyPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PolicyChangesComponent {
  /** Null when nothing was in force before the proposal. */
  readonly previous = input.required<TreasuryConfiguration | null>();
  readonly proposed = input.required<TreasuryConfiguration>();
  readonly differences = computed(() => policyDifferences(this.previous(), this.proposed()));
}
