/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Currency } from 'app/shared/models/general.model';

/** Fineract stores amounts with six decimals, so it is also the limit when the currency is not known. */
const STORED_DECIMALS = 6;

/**
 * Smallest amount that is still more than zero in the currency, such as 0.01 for USD or 1 for JPY.
 * Fineract rounds a transaction to the decimals of the currency, so a smaller amount can be saved as zero.
 */
export function smallestTransactionAmount(currency: Currency | null | undefined): number {
  const decimalPlaces = Math.min(currency?.decimalPlaces ?? STORED_DECIMALS, STORED_DECIMALS);
  return 1 / Math.pow(10, decimalPlaces);
}
