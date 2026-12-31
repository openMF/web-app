/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { LOCALE_ID, Pipe, PipeTransform, inject } from '@angular/core';
import { formatExact } from './mx-iva-amount';

/** Formats an exact decimal string from the MX IVA plugin without rounding it. */
@Pipe({ name: 'mxIvaAmount' })
export class MxIvaAmountPipe implements PipeTransform {
  private locale = inject(LOCALE_ID);

  /** With a currency code, the amount is shown with its currency symbol, as the native totals are. */
  transform(value: string | null | undefined, fractionDigits = 2, currencyCode?: string): string {
    return formatExact(value, this.locale, fractionDigits, currencyCode);
  }
}
