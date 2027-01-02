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
import { Decimal } from '../base-teller/workspace/teller-decimal';
import { Decimal as AmountToken } from './foreign-currency.models';
import { FX_RATE_DECIMALS, FxAmountPipe } from './fx-amount.pipe';

export interface FxCashMovement {
  currencyCode: string;
  decimalPlaces: number;
  amount: Decimal | AmountToken | null;
}

/** What enters the drawer, the applied rate and what leaves the drawer, always from the teller's side. */
@Component({
  selector: 'mifosx-fx-trade-summary',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIcon,
    FxAmountPipe
  ],
  template: `
    <dl>
      <div class="cash-in">
        <dt>
          <mat-icon aria-hidden="true">south</mat-icon>{{ 'fx.trade.cashIn' | translate }} · {{ inflow().currencyCode }}
        </dt>
        <dd>{{ inflow().amount | fxAmount: inflow().decimalPlaces }}</dd>
      </div>
      <div class="rate">
        <dt>{{ 'fx.trade.appliedRate' | translate }}</dt>
        <dd>{{ rate() | fxAmount: rateDecimals }}</dd>
      </div>
      <div class="cash-out">
        <dt>
          <mat-icon aria-hidden="true">north</mat-icon>{{ 'fx.trade.cashOut' | translate }} ·
          {{ outflow().currencyCode }}
        </dt>
        <dd>{{ outflow().amount | fxAmount: outflow().decimalPlaces }}</dd>
      </div>
    </dl>
  `,
  styles: `
    dl {
      display: flex;
      flex-wrap: wrap;
      margin: 0;
      overflow: hidden;
      border: 1px solid var(--ds-border);
      border-radius: var(--ds-radius);
    }

    div {
      display: flex;
      flex: 3 1 240px;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 16px;
      min-width: 0;
      padding: 16px 24px;
    }

    dt {
      display: flex;
      flex: 1 1 auto;
      align-items: center;
      gap: 8px;
      font-weight: 600;
    }

    dd {
      margin: 0;
      font-size: 1.75rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      overflow-wrap: anywhere;
    }

    .cash-in {
      color: var(--ds-paid);
      background: var(--ds-paid-bg);
    }

    .cash-out {
      color: var(--ds-blue-700);
      background: var(--ds-blue-50);
    }

    .rate {
      flex: 1 1 160px;
      flex-direction: column;
      justify-content: center;
      gap: 0;
      background: var(--ds-surface-head);
      color: var(--ds-text-1);
      text-align: center;

      dt {
        flex: none;
        color: var(--ds-text-2);
        font-size: 0.875rem;
        font-weight: 400;
      }

      dd {
        font-size: 1.25rem;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FxTradeSummaryComponent {
  readonly base = input.required<FxCashMovement>();
  readonly quote = input.required<FxCashMovement>();
  readonly rate = input.required<AmountToken | null>();
  /** The customer sells dollars, so they enter the drawer. */
  readonly purchase = input.required<boolean>();
  readonly inflow = computed(() => (this.purchase() ? this.base() : this.quote()));
  readonly outflow = computed(() => (this.purchase() ? this.quote() : this.base()));
  readonly rateDecimals = FX_RATE_DECIMALS;
}
