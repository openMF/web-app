/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CurrencyPipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { LoanProduct } from '../../../models/loan-product.model';
import { feeGroups, isNpaSet, lateFees, overdueSteps } from './product-rules';

/** When a borrower pays fees, and what happens when a payment is late. */
@Component({
  selector: 'mifosx-product-rules',
  templateUrl: './product-rules.component.html',
  styleUrls: ['./product-rules.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CurrencyPipe,
    DecimalPipe,
    NgTemplateOutlet
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ProductRulesComponent {
  readonly product = input.required<LoanProduct>();

  readonly steps = computed(() => overdueSteps(this.product()));
  readonly groups = computed(() => feeGroups(this.product()));
  readonly lateFees = computed(() => lateFees(this.product()));
  readonly isNpaSet = computed(() => isNpaSet(this.product()));
  readonly decimalPlaces = computed(() => this.product().currency.decimalPlaces ?? 2);
}
