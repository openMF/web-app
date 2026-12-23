/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, Input, LOCALE_ID, OnInit, inject } from '@angular/core';
import { Currency } from '../models/general.model';
import { UntypedFormControl } from '@angular/forms';
import { CurrencyPipe } from '@angular/common';
import { MatHint } from '@angular/material/form-field';
import { FormatAmountDirective } from '../../directives/format-amount.directive';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { amountValueValidator } from '../validators/amount-value.validator';
import { NumberRange, outOfRangeMessageKey } from '../validators/within-range.validator';

@Component({
  selector: 'mifosx-input-amount',
  templateUrl: './input-amount.component.html',
  styleUrls: ['./input-amount.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FormatAmountDirective,
    MatHint,
    CurrencyPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class InputAmountComponent implements OnInit {
  @Input() isRequired = false;
  @Input() currency: Currency;
  @Input() inputLabel: string;
  @Input() inputFormControl: UntypedFormControl;
  @Input() minVal: number;
  @Input() maxVal: number;
  /**
   * Accepts a leading minus sign. Off by default: amounts are unsigned
   * everywhere except where the field carries a signed difference.
   */
  @Input() allowNegative = false;

  displayHint = false;

  /** Formats range limits like the amount hint under the field. */
  private readonly currencyPipe = new CurrencyPipe(inject(LOCALE_ID));

  constructor() {}

  ngOnInit(): void {
    this.inputFormControl.addValidators(amountValueValidator(this.allowNegative));
    this.inputFormControl.updateValueAndValidity({ emitEvent: false });
  }

  /** Translation key of the message shown when the amount is outside the allowed range. */
  outOfRangeMessageKey(range: NumberRange): string {
    return outOfRangeMessageKey(range);
  }

  /**
   * Shows a range limit the way the field shows its amount: in the field's currency when it has one.
   * @param limit Limit to show
   */
  formatLimit(limit: number | null | undefined): string | number | null {
    if (limit === null || limit === undefined || !this.currency) {
      return limit ?? null;
    }
    return this.currencyPipe.transform(limit, this.currency.code, this.currency.displaySymbol, '1.2-10');
  }

  numberOnly(event: KeyboardEvent): boolean {
    const charCode = event.which ?? event.keyCode;
    const currentValue = String(this.inputFormControl?.value ?? '');

    if (charCode === 46 || event.code === 'NumpadDecimal' || event.key === '.' || event.key === 'Decimal') {
      return !currentValue.includes('.');
    }

    // The minus sign is only meaningful once, in front of the digits.
    if (event.key === '-' || event.code === 'NumpadSubtract') {
      const caretPosition = (event.target as HTMLInputElement | null)?.selectionStart ?? 0;
      return this.allowNegative && !currentValue.includes('-') && caretPosition === 0;
    }

    if (charCode > 31 && (charCode < 48 || charCode > 57)) {
      return false;
    }

    return true;
  }
}
