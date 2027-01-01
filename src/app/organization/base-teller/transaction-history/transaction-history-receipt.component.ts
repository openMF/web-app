/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, Input, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { Decimal } from '../workspace/teller-decimal';
import { formatAmount, formatMoney, resolveLocale } from '../workspace/teller-workspace.view';
import { ReceiptDenominationTable, ReceiptDocument, ReceiptMoney } from './transaction-history-receipt';

/** Printable layout of one reprinted receipt. Values are interpolated as text; no HTML is inserted. */
@Component({
  selector: 'mifosx-transaction-history-receipt',
  templateUrl: './transaction-history-receipt.component.html',
  styleUrls: ['./transaction-history-receipt.component.scss'],
  imports: [...STANDALONE_SHARED_IMPORTS],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TransactionHistoryReceiptComponent {
  private readonly translate = inject(TranslateService);

  @Input({ required: true }) document!: ReceiptDocument;

  get locale(): string {
    return resolveLocale(this.translate.currentLang || this.translate.defaultLang);
  }

  /** Exact amount in the active language, followed by the currency code so `$` is never ambiguous. */
  money(value: ReceiptMoney): string {
    return `${this.format(value.amount, value.currencyCode, value.decimalPlaces)} ${value.currencyCode}`;
  }

  /** Every significant decimal of the rate, and at least four. */
  rate(value: Decimal): string {
    return formatAmount(value, null, this.locale, 4);
  }

  /** Denomination cells omit the code: the table heading already names the currency. */
  lineMoney(table: ReceiptDenominationTable, value: Decimal): string {
    return this.format(value, table.currencyCode, table.decimalPlaces);
  }

  private format(value: Decimal, currencyCode: string, decimalPlaces: number | null): string {
    return formatMoney(value, currencyCode, this.locale, decimalPlaces, Infinity);
  }
}
