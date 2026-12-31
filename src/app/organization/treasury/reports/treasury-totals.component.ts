/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

import { TreasuryOperationsTableComponent, cell, columns } from '../shared/treasury-operations-table.component';
import { ReportTotal } from './treasury-report.models';

/**
 * The only numbers that say how much money moved: every transaction once, by currency, owner and
 * direction. The lines stay apart, because neither currencies nor owners may be added up.
 */
@Component({
  selector: 'mifosx-treasury-totals',
  imports: [
    TranslatePipe,
    TreasuryOperationsTableComponent
  ],
  template: `
    <p class="help">{{ 'treasury.reports.totalsHelp' | translate }}</p>
    <mifosx-treasury-operations-table [columns]="columns" [rows]="rows()" label="treasury.reports.totals" />
  `,
  styles: `
    .help {
      margin: 0 0 8px;
      color: var(--ds-text-2);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TreasuryTotalsComponent {
  readonly totals = input.required<ReportTotal[]>();
  readonly columns = columns(['currencyCode'], ['classification'], ['direction'], ['transactions'], ['amount']);
  readonly rows = computed(() =>
    this.totals().map((total, id) => ({
      id,
      cells: {
        currencyCode: cell.text(total.currencyCode),
        classification: cell.code(total.classification, 'classification'),
        direction: cell.code(total.direction, 'direction'),
        transactions: cell.text(total.transactions),
        amount: cell.money(total.amount, total.currencyCode)
      }
    }))
  );
}
