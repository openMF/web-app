/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, Input, OnChanges } from '@angular/core';
import { MatTableModule } from '@angular/material/table';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { TransferAccountDetailsComponent } from './account-details.component';
import { TransferPreview, TransferReceipt } from './account-transfer.models';
@Component({
  selector: 'mifosx-transfer-summary',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatTableModule,
    TransferAccountDetailsComponent
  ],
  templateUrl: './transfer-summary.component.html',
  styles: ['.flows { overflow-x: auto; } .flows table { width: 100%; }']
})
export class TransferSummaryComponent implements OnChanges {
  @Input() preview: TransferPreview | null = null;
  @Input() receipt: TransferReceipt | null = null;
  /** Context currencies: each one gets a column, so a currency without movement is shown as zero. */
  @Input() currencies: readonly string[] = [];
  codes: string[] = [];
  columns: string[] = [];
  flows: { label: string; amounts: Record<string, string | number> }[] = [];
  get record() {
    return this.receipt ?? this.preview;
  }
  ngOnChanges() {
    const p = this.preview;
    this.codes = p
      ? [
          ...new Set([
            ...this.currencies,
            ...Object.keys(p.outflowsByCurrency),
            ...Object.keys(p.inflowsByCurrency)
          ])
        ]
      : [];
    this.columns = p ? [
          'concept',
          ...this.codes
        ] : [];
    this.flows = p
      ? [
          { label: 'accountTransfer.outflows', amounts: p.outflowsByCurrency },
          { label: 'accountTransfer.inflows', amounts: p.inflowsByCurrency }
        ]
      : [];
  }
}
