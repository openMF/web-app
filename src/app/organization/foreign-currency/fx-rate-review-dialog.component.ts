/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { FxDraft, FxRateChange, FxRatePreview } from './foreign-currency.models';
import { FxRatePipe, isHigher } from './fx-rate-math';

export interface FxReviewedChange extends FxRateChange {
  /** Published revision of the date that the change replaces for the tellers. */
  inForce?: FxDraft;
  /** Last revision published before the date. */
  earlier?: FxDraft;
}

export interface FxRateReviewData {
  publish: boolean;
  preview: FxRatePreview;
  decimals: number;
  changes: FxReviewedChange[];
}

/** Shows the rates that the backend calculated. Closes with `true` to send exactly them. */
@Component({
  selector: 'mifosx-fx-rate-review-dialog',
  templateUrl: './fx-rate-review-dialog.component.html',
  styleUrls: ['./foreign-currency.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FxRatePipe,
    MatDialogModule,
    MatIcon,
    MatTableModule
  ]
})
export class FxRateReviewDialogComponent {
  readonly data = inject<FxRateReviewData>(MAT_DIALOG_DATA);
  readonly interpreted = this.data.changes.every(({ purchaseRate, saleRate }) => purchaseRate && saleRate);
  readonly columns = [
    'branch',
    'points',
    ...(this.interpreted ? [
          'previous',
          'proposed'
        ] : [])
  ];

  /** Rates that the tellers have until now, from the same date or from the last one that had any. */
  previous(change: FxReviewedChange) {
    return change.inForce ?? change.earlier;
  }

  inverted({ purchaseRate, saleRate }: FxReviewedChange) {
    return !!purchaseRate && !!saleRate && isHigher(purchaseRate, saleRate);
  }
}
