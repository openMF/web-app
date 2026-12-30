/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

import { TreasuryLabelPipe } from '../shared/treasury-label.pipe';
import { TreasuryMoneyPipe } from '../shared/treasury-money.pipe';
import { ReportFigure } from './treasury-report.models';

/** Views of the same transactions by what they are or wait for. They overlap, and the screen says so. */
@Component({
  selector: 'mifosx-treasury-figures',
  imports: [
    TranslatePipe,
    TreasuryLabelPipe,
    TreasuryMoneyPipe
  ],
  template: `
    <p>{{ 'treasury.reports.figuresHelp' | translate }}</p>
    <ul class="figures">
      @for (figure of figures(); track figure.metric) {
        <li>
          <h4>{{ figure.metric | treasuryLabel: 'metric' }}</h4>
          <span>{{ 'treasury.fields.transactionCount' | translate: { count: figure.transactions } }}</span>
          @if (figure.amounts.length) {
            <ul>
              @for (amount of figure.amounts; track amount.currencyCode + amount.classification) {
                <li>
                  <span>{{ amount.classification | treasuryLabel: 'classification' }}</span>
                  <strong>{{ amount.amount | treasuryMoney: amount.currencyCode }}</strong>
                </li>
              }
            </ul>
          }
        </li>
      }
    </ul>
  `,
  styleUrl: './treasury-figures.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TreasuryFiguresComponent {
  readonly figures = input.required<ReportFigure[]>();
}
