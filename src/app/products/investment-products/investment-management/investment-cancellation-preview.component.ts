/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { ServicingCodePipe, ServicingMoneyPipe } from './investment-management.shared';
import { CancellationPreview } from './investment-servicing.models';

export function applicablePenaltyBand(preview: CancellationPreview) {
  const days = preview.elapsedDays;
  // The backend supplies the inclusive bounds, elapsed day and settlement amounts.
  // A band is applicable only to an eligible early-cancellation assessment.
  if (!preview.requestEligible || days == null || preview.mode !== 'VERSIONED_REFERENCE') return undefined;
  return preview.policy?.definition.bands?.find((band) => band.firstDay <= days && days <= band.lastDay);
}

@Component({
  selector: 'mifosx-investment-cancellation-preview',
  imports: [
    TranslateModule,
    ServicingCodePipe,
    ServicingMoneyPipe
  ],
  templateUrl: './investment-cancellation-preview.component.html',
  styleUrls: [
    '../investment-products.scss',
    './investment-management.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InvestmentCancellationPreviewComponent {
  readonly preview = input.required<CancellationPreview>();
  readonly band = computed(() => applicablePenaltyBand(this.preview()));
  readonly amounts = computed(() => {
    const quote = this.preview();
    return [
      { key: 'originalPrincipal', value: quote.originalPrincipal },
      { key: 'earnedInterest', value: quote.estimatedEarnedInterest },
      { key: 'postedInterest', value: quote.previouslyPostedInterest },
      { key: 'interestPenalty', value: quote.interestPenalty },
      { key: 'principalPenalty', value: quote.principalPenalty },
      { key: 'priorWithholding', value: quote.observedPreviouslyWithheldTax },
      { key: 'grossSettlement', value: quote.estimatedGrossSettlement },
      { key: 'settlementWithholding', value: quote.verifiedSettlementWithholding },
      { key: 'netSettlement', value: quote.estimatedNetSettlement },
      { key: 'nativeEstimate', value: quote.nativePrematureAmountEstimate }
    ];
  });
}
