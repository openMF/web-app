/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  ChargePaymentType,
  chargedPaymentType,
  hasFreeWithdrawals,
  RESTART_PERIODS,
  WithdrawalFeeRules
} from '../models/withdrawal-fee-rules';

/** Withdrawal fee rules of a charge or a savings account charge. Shows nothing when there are none. */
@Component({
  selector: 'mifosx-withdrawal-fee-rules-details',
  templateUrl: './withdrawal-fee-rules-details.component.html',
  styleUrls: ['./withdrawal-fee-rules-details.component.scss'],
  imports: [...STANDALONE_SHARED_IMPORTS],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class WithdrawalFeeRulesDetailsComponent {
  @Input({ required: true }) charge: WithdrawalFeeRules;

  get hasFreeWithdrawals(): boolean {
    return hasFreeWithdrawals(this.charge);
  }

  get restartPeriod(): string {
    return RESTART_PERIODS.find(({ id }) => id === this.charge.restartFrequencyEnum)?.value ?? '';
  }

  get paymentType(): ChargePaymentType | null {
    return chargedPaymentType(this.charge);
  }
}
