/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { FormatNumberPipe } from 'app/pipes/format-number.pipe';
import { IndustryClass, Occupation } from 'app/shared/economic-classification/economic-classification.models';

/**
 * "Summary": the activity, occupation and employer on screen, followed by the declared monthly
 * income and source of funds, which come from the client's transactional profile and are read only.
 */
@Component({
  selector: 'mifosx-economic-activity-summary',
  imports: [
    TranslatePipe,
    FormatNumberPipe
  ],
  providers: [DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="summary" aria-labelledby="economic-summary-title">
      <h3 id="economic-summary-title">{{ 'labels.economicActivity.summary.title' | translate }}</h3>
      <p class="activity" data-testid="summary-activity">
        {{ industryClass()?.name || ('labels.economicActivity.summary.noActivity' | translate) }}
      </p>
      @if (industryClass(); as cls) {
        <p class="code">
          {{ 'labels.economicActivity.summary.scian' | translate: { code: cls.code } }}
          @if (sectorName(); as sector) {
            · {{ sector }}
          }
        </p>
      }
      <dl>
        <div>
          <dt>{{ 'labels.economicActivity.summary.occupation' | translate }}</dt>
          <dd data-testid="summary-occupation">{{ occupation()?.name || '—' }}</dd>
        </div>
        <div>
          <dt>{{ 'labels.economicActivity.summary.employer' | translate }}</dt>
          <dd data-testid="summary-employer">{{ employerName() || '—' }}</dd>
        </div>
        <div>
          <dt>{{ 'labels.economicActivity.summary.monthlyIncome' | translate }}</dt>
          <dd data-testid="summary-income">{{ monthlyIncome() | formatNumber: '—' }}</dd>
        </div>
        <div>
          <dt>{{ 'labels.economicActivity.summary.sourceOfFunds' | translate }}</dt>
          <dd data-testid="summary-source">{{ sourceOfFunds() || '—' }}</dd>
        </div>
      </dl>
      <p class="origin">{{ 'labels.economicActivity.summary.profileSource' | translate }}</p>
    </section>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .summary {
      padding: 16px;
      border-radius: var(--ds-radius-lg);
      color: var(--ds-action-on-fill);
      background: var(--ds-blue-900);
      box-shadow: var(--ds-shadow-sm);
    }

    h3 {
      margin: 0 0 8px;
      font-size: 0.75rem;
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      opacity: 0.8;
    }

    p {
      margin: 0;
    }

    .activity {
      font-size: 1.125rem;
      font-weight: 600;
      overflow-wrap: anywhere;
    }

    .code {
      margin-block-start: 4px;
      font-size: 0.875rem;
      opacity: 0.8;
    }

    dl {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      margin: 16px 0 0;
      padding-block-start: 16px;
      border-block-start: 1px solid color-mix(in srgb, currentcolor 24%, transparent);
    }

    dt {
      font-size: 0.75rem;
      opacity: 0.8;
    }

    dd {
      margin: 0;
      font-weight: 600;
      overflow-wrap: anywhere;
    }

    .origin {
      margin-block-start: 16px;
      font-size: 0.75rem;
      opacity: 0.7;
    }
  `
})
export class EconomicActivitySummaryComponent {
  readonly industryClass = input<IndustryClass | null>(null);
  readonly occupation = input<Occupation | null>(null);
  readonly employerName = input<string | null>(null);
  readonly monthlyIncome = input<number | null>(null);
  readonly sourceOfFunds = input<string | null>(null);

  readonly sectorName = computed(
    () => this.industryClass()?.path?.find((node) => node.level === 'SECTOR')?.name ?? null
  );
}
