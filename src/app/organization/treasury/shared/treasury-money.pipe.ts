/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

/**
 * Shows an exact decimal of the backend without converting it to a number, so nothing is rounded:
 * digits beyond the usual ones of the currency stay visible.
 */
@Pipe({ name: 'treasuryMoney', pure: false })
export class TreasuryMoneyPipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  transform(value: string | null | undefined, currency: string): string {
    const parts = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value ?? '');
    if (!parts) {
      return '—';
    }
    const [
      ,
      sign,
      whole,
      fraction = ''
    ] = parts;
    const locale = this.translate.currentLang || 'en-US';
    const digits = fraction.replace(/0+$/, '').padEnd(minorDigits(currency), '0');
    const separator =
      new Intl.NumberFormat(locale).formatToParts(1.1).find((part) => part.type === 'decimal')?.value ?? '.';
    return `${sign}${new Intl.NumberFormat(locale).format(BigInt(whole))}${digits && separator + digits} ${currency}`;
  }
}

function minorDigits(currency: string): number {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}
