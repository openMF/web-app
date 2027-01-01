/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  OnInit,
  output,
  signal,
  viewChild
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatIcon } from '@angular/material/icon';
import { _ as extract } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { buildReceiptDocument, ReceiptDocument } from '../base-teller/transaction-history/transaction-history-receipt';
import { TransactionHistoryReceiptComponent } from '../base-teller/transaction-history/transaction-history-receipt.component';
import { TransactionHistoryDetail } from '../base-teller/transaction-history/transaction-history.models';
import { hasFxPermission } from './foreign-currency.guard';
import { ForeignCurrencyService } from './foreign-currency.service';
import { FxAmountPipe } from './fx-amount.pipe';
import { FxTrade } from './fx-trade.models';

/** The committed trade and its persisted receipt. Printing and reprinting never touch the transaction itself. */
@Component({
  selector: 'mifosx-fx-trade-receipt',
  templateUrl: './fx-trade-receipt.component.html',
  styleUrls: ['./fx-trade-receipt.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIcon,
    FxAmountPipe,
    TransactionHistoryReceiptComponent
  ],
  host: { '(window:afterprint)': 'printed()' },
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FxTradeReceiptComponent implements OnInit, AfterViewInit {
  private readonly api = inject(ForeignCurrencyService);
  private readonly auth = inject(AuthenticationService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly logo = viewChild.required<ElementRef<HTMLImageElement>>('logo');
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  readonly trade = input.required<FxTrade>();
  readonly usdDecimals = input(2);
  /** Opens the print dialog at once, as the teller asked for when finalizing. */
  readonly autoPrint = input(false);
  readonly newTransaction = output<void>();

  readonly sale = computed(() => this.trade().operation === 'SALE');
  readonly usd = computed(() => ({
    amount: this.trade().usdAmount,
    currencyCode: this.trade().baseCurrency,
    decimals: this.usdDecimals()
  }));
  readonly quote = computed(() => ({
    amount: this.trade().quoteAmount,
    currencyCode: this.trade().quoteCurrency,
    decimals: this.trade().rounding.decimalPlaces
  }));
  readonly document = signal<ReceiptDocument | null>(null);
  /** The print dialog was closed once. Whether paper came out is unknown, so nothing claims that it did. */
  readonly dialogClosed = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');

  get canReprint(): boolean {
    return hasFxPermission(this.auth.getCredentials()?.permissions ?? [], 'REPRINT_BASE_TELLER_FX');
  }

  ngOnInit(): void {
    this.document.set(this.receipt(this.trade(), true));
    if (!this.document()) this.error.set(extract('fx.trade.errors.receipt'));
  }

  ngAfterViewInit(): void {
    this.heading().nativeElement.focus();
    if (this.autoPrint()) this.print();
  }

  /** Waits for the logo, which the first print would otherwise miss. */
  print(): void {
    if (!this.document()) return;
    const open = () => {
      if (!this.destroyRef.destroyed) window.print();
    };
    const decoded = this.logo().nativeElement.decode?.() ?? Promise.resolve();
    void decoded.then(open, open);
  }

  /** Prints the persisted receipt again, marked as a reprint. */
  reprint(): void {
    if (this.loading() || !this.canReprint) return;
    const { id, folio } = this.trade();
    this.loading.set(true);
    this.error.set('');
    this.api
      .getReceipt(id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.loading.set(false))
      )
      .subscribe({
        next: (trade) => {
          const document = trade?.id === id && trade.folio === folio ? this.receipt(trade, false) : null;
          if (!document) {
            this.error.set(extract('fx.trade.errors.receipt'));
            return;
          }
          this.document.set(document);
          this.cdr.detectChanges();
          this.print();
        },
        error: () => this.error.set(extract('fx.trade.errors.receipt'))
      });
  }

  printed(): void {
    this.dialogClosed.set(true);
    this.document.set(this.receipt(this.trade(), true));
  }

  /** The same receipt that Transaction History prints for this trade. */
  private receipt(trade: FxTrade, original: boolean): ReceiptDocument | null {
    const historyId = `FX_TRANSACTION:${trade.id}`;
    const detail: TransactionHistoryDetail = {
      historyId,
      transactionDate: trade.executedAt,
      operation: `FOREIGN_CURRENCY_${trade.operation}`,
      concept: 'FOREIGN_CURRENCY',
      reference: trade.folio,
      status: trade.status,
      receiptSupported: true
    };
    const result = buildReceiptDocument(
      { historyId, sourceType: 'FX_TRANSACTION', sourceId: trade.id, receipt: trade },
      detail
    );
    return 'document' in result ? { ...result.document, original } : null;
  }
}
