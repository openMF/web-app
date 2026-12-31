/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { _ as extract } from '@ngx-translate/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { CheckClearingStatus, clearingLabels } from './deposit-checks.models';

/** Everything the teller confirms. Figures are formatted server values or the exact request; nothing is a ledger. */
export interface DepositReview {
  method: 'CASH' | 'CHECK';
  customer: string;
  account: string;
  product: string;
  amount: string;
  currency: string;
  businessDate: string;
  paymentType: string;
  sessionReference: string | null;
  clearing: CheckClearingStatus | null;
  checks: Array<{
    checkType: string;
    bank: string;
    checkNumber: string;
    amount: string;
    clearingStatus: CheckClearingStatus;
  }>;
  cashCount: Array<{ label: string; total: string }>;
  currentBalance: string;
  cashReceived: string | null;
  changeReturned: string | null;
  availableCash: string | null;
  remainingAfter: string | null;
  verifiedAt: string;
}

@Component({
  selector: 'mifosx-deposit-review',
  templateUrl: './deposit-review.component.html',
  styleUrls: ['./deposit-review.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIcon
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DepositReviewComponent {
  readonly review = input.required<DepositReview>();
  readonly clearingLabels = clearingLabels;

  impact(review: DepositReview): string {
    if (review.method === 'CASH') return extract('depositReview.impact.cash');
    return review.clearing === 'CLEARED'
      ? extract('depositReview.impact.cleared')
      : extract('depositReview.impact.pending');
  }
}
