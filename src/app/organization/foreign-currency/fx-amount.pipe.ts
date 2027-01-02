/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { inject, Pipe, PipeTransform } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Decimal, toDecimal } from '../base-teller/workspace/teller-decimal';
import { formatAmount, resolveLocale } from '../base-teller/workspace/teller-workspace.view';

/** Decimals shown for a rate; a rate with more significant decimals shows all of them. */
export const FX_RATE_DECIMALS = 4;

/**
 * An exact amount or rate in the active language, without its currency. At least `decimalPlaces` decimals are shown and
 * nothing is rounded. A missing value is a dash, so it can never be read as zero.
 */
@Pipe({ name: 'fxAmount', pure: false })
export class FxAmountPipe implements PipeTransform {
  private readonly translate = inject(TranslateService);
  private last?: { value: unknown; decimalPlaces: number; locale: string; text: string };

  transform(value: Decimal | string | number | null | undefined, decimalPlaces: number): string {
    const locale = resolveLocale(this.translate.currentLang || this.translate.defaultLang);
    if (
      !this.last ||
      this.last.value !== value ||
      this.last.decimalPlaces !== decimalPlaces ||
      this.last.locale !== locale
    ) {
      const decimal = typeof value === 'object' ? value : toDecimal(value);
      const text = decimal ? formatAmount(decimal, null, locale, decimalPlaces) : '—';
      this.last = { value, decimalPlaces, locale, text };
    }
    return this.last.text;
  }
}
