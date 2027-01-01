/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatIconButton } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { _ as extract } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { compareDecimal, toDecimal } from '../base-teller/workspace/teller-decimal';
import { Decimal } from './foreign-currency.models';
import { FX_RATE_DECIMALS, FxAmountPipe } from './fx-amount.pipe';
import { FxTradeError } from './fx-trade-error';
import { FxTradeExecutionService, FxTradeOutcome } from './fx-trade-execution.service';
import { FxCashLeg, FxCurrencyMovement, FxTrade, FxTradePreview, FxTradeRequest } from './fx-trade.models';

export interface FxGeneralTransactionData {
  preview: FxTradePreview;
  /** The reviewed request with its preview token and its only idempotency key. */
  request: FxTradeRequest;
  usdDecimals: number;
}
/** Nothing means that the teller went back to the breakdown. */
export type FxGeneralTransactionResult = { trade: FxTrade } | { error: FxTradeError } | undefined;

/**
 * - `review`: nothing was sent yet.
 * - `not-executed`: the backend confirmed that the lost execution committed nothing.
 * - `unknown`: the trade may be committed, so neither leaving nor sending anything new is offered.
 */
type Stage = 'review' | 'executing' | 'not-executed' | 'unknown';

/** Reviews the backend's preview and, once confirmed, registers the trade. */
@Component({
  selector: 'mifosx-fx-general-transaction-dialog',
  templateUrl: './fx-general-transaction-dialog.component.html',
  styleUrls: ['./fx-general-transaction-dialog.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDialogModule,
    MatIcon,
    MatIconButton,
    MatProgressBar,
    FxAmountPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FxGeneralTransactionDialogComponent {
  private readonly data = inject<FxGeneralTransactionData>(MAT_DIALOG_DATA);
  private readonly dialog =
    inject<MatDialogRef<FxGeneralTransactionDialogComponent, FxGeneralTransactionResult>>(MatDialogRef);
  private readonly execution = inject(FxTradeExecutionService);
  private readonly destroyRef = inject(DestroyRef);

  readonly preview = this.data.preview;
  readonly rateDecimals = FX_RATE_DECIMALS;
  readonly stage = signal<Stage>('review');
  readonly movements = this.preview.generalTransaction;
  readonly rows: { label: string; inflow: keyof FxCurrencyMovement; outflow: keyof FxCurrencyMovement }[] = [
    { label: extract('fx.cash'), inflow: 'cashInflow', outflow: 'cashOutflow' },
    { label: extract('web1232.fields.checks'), inflow: 'checkInflow', outflow: 'checkOutflow' },
    { label: extract('fx.trade.vouchers'), inflow: 'voucherInflow', outflow: 'voucherOutflow' }
  ];
  readonly legs = [
    this.reconcile(this.preview.quoteCash, this.preview.quoteAmount),
    this.reconcile(this.preview.usdCash, this.preview.usdAmount)
  ];
  readonly reconciled = this.legs.every((leg) => leg.balanced);

  decimals(currencyCode: string): number {
    return currencyCode === this.preview.baseCurrency ? this.data.usdDecimals : this.preview.rounding.decimalPlaces;
  }

  isZero(value: Decimal): boolean {
    return toDecimal(value)?.units === 0n;
  }

  back(): void {
    if (this.stage() === 'review' || this.stage() === 'not-executed') this.dialog.close();
  }

  /** The same key and the same request every time, so a repetition can only return the original trade. */
  finalize(): void {
    const stage = this.stage();
    if (!this.reconciled || (stage !== 'review' && stage !== 'not-executed')) return;
    const { preview, request } = this.data;
    this.follow(this.execution.execute(preview.operation, request, stage === 'not-executed'));
  }

  checkStatus(): void {
    if (this.stage() !== 'unknown') return;
    const { preview, request } = this.data;
    this.follow(this.execution.resolve({ operation: preview.operation, idempotencyKey: request.idempotencyKey! }));
  }

  private follow(outcome$: Observable<FxTradeOutcome>): void {
    this.stage.set('executing');
    outcome$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((outcome) => {
      switch (outcome.kind) {
        case 'completed':
          return this.dialog.close({ trade: outcome.trade });
        case 'rejected':
          return this.dialog.close({ error: outcome.error });
        default:
          return this.stage.set(outcome.kind);
      }
    });
  }

  private reconcile(leg: FxCashLeg, amount: Decimal) {
    const [
      captured,
      required
    ] = [
      toDecimal(leg.denominationTotal),
      toDecimal(amount)
    ];
    return {
      currencyCode: leg.currencyCode,
      captured,
      required,
      balanced: !!captured && !!required && compareDecimal(captured, required) === 0
    };
  }
}
