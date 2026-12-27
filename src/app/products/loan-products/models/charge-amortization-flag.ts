/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DeferredIncomeRecognition } from '../loan-product-stepper/loan-product-payment-strategy-step/payment-allocation-model';

/** Loan product flag that allows amortized charges on the product. */
export interface ChargeAmortizationFlag {
  enableChargeAmortization?: boolean;
}

/**
 * Reads the flag from a loan product template, a saved product or the deferred income form.
 * Undefined when the server does not return the flag, which hides the switch and keeps it unsent.
 */
export function readChargeAmortization(
  source: ChargeAmortizationFlag | null | undefined
): Pick<DeferredIncomeRecognition, 'chargeAmortization'> {
  return typeof source?.enableChargeAmortization === 'boolean'
    ? { chargeAmortization: { enableChargeAmortization: source.enableChargeAmortization } }
    : {};
}

/** Field to add to the payload of a progressive loan product; empty when the server does not support it. */
export function chargeAmortizationFlagPayload(
  deferredIncomeRecognition: DeferredIncomeRecognition | null | undefined
): ChargeAmortizationFlag {
  return { ...deferredIncomeRecognition?.chargeAmortization };
}
