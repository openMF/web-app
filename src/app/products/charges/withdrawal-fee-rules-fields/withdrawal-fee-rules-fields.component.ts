/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, Input, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatCheckbox } from '@angular/material/checkbox';
import { OrganizationService } from 'app/organization/organization.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  ChargePaymentType,
  MAX_RULE_NUMBER,
  RESTART_PERIODS,
  WithdrawalFeeRulesFormGroup
} from '../models/withdrawal-fee-rules';

/** Free withdrawals and payment type rules of the create and edit charge forms. */
@Component({
  selector: 'mifosx-withdrawal-fee-rules-fields',
  templateUrl: './withdrawal-fee-rules-fields.component.html',
  styleUrls: ['./withdrawal-fee-rules-fields.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatCheckbox
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class WithdrawalFeeRulesFieldsComponent {
  /** Withdrawal fee rules group of the charge form. */
  @Input({ required: true }) form: WithdrawalFeeRulesFormGroup;
  /** Payment type saved on the charge. Offered even when the list does not have it. */
  @Input() savedPaymentType: ChargePaymentType | null = null;

  readonly restartPeriods = RESTART_PERIODS;
  readonly maxRuleNumber = MAX_RULE_NUMBER;
  readonly paymentTypesFailed = signal(false);
  private readonly paymentTypes = signal<ChargePaymentType[]>([]);

  constructor() {
    inject(OrganizationService)
      .getPaymentTypes()
      .pipe(takeUntilDestroyed())
      .subscribe({
        next: (paymentTypes: ChargePaymentType[]) => this.paymentTypes.set(paymentTypes),
        error: () => this.paymentTypesFailed.set(true)
      });
  }

  get paymentTypeOptions(): ChargePaymentType[] {
    const loaded = this.paymentTypes();
    const saved = this.savedPaymentType;
    return saved && !loaded.some(({ id }) => id === saved.id) ? [
          saved,
          ...loaded
        ] : loaded;
  }
}
