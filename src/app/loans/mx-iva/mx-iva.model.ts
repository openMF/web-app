/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * REST contract of the MX IVA plugin VAT breakdown
 * (`GET /v1/iva/calculation/loans/{loanId}/iva-summary?associations=...`).
 *
 * Money values are decimal strings in the loan currency scale. A value the plugin cannot attribute
 * is `null` with status `UNAVAILABLE`; it is never reported as zero.
 */

export type MxIvaAvailability = 'AVAILABLE' | 'NOT_APPLICABLE' | 'UNAVAILABLE';
export type MxIvaTaxState = 'NOT_CONFIGURED' | 'EXEMPT' | 'DISABLED' | 'TAXABLE';
export type MxIvaAssociation = 'loanSummary';

export type MxIvaSummaryColumn =
  'original' | 'paid' | 'waived' | 'writtenOff' | 'outstanding' | 'overdue' | 'adjustment';

export type MxIvaSummaryAmounts = Record<MxIvaSummaryColumn, string | null> & {
  status: MxIvaAvailability;
  vatRate: string | null;
};

export interface MxIvaNativeSummary {
  principal: MxIvaSummaryAmounts;
  interest: MxIvaSummaryAmounts;
  fees: MxIvaSummaryAmounts;
  penalties: MxIvaSummaryAmounts;
  total: MxIvaSummaryAmounts;
}

export interface MxIvaLoanSummary {
  reconciliationStatus: 'RECONCILED' | 'UNAVAILABLE' | 'NOT_APPLICABLE';
  nativeAmounts?: MxIvaNativeSummary;
  principal?: MxIvaSummaryAmounts;
  ordinaryInterest?: MxIvaSummaryAmounts;
  ordinaryInterestVat?: MxIvaSummaryAmounts;
  fees?: MxIvaSummaryAmounts;
  feeVat?: MxIvaSummaryAmounts;
  moratoryInterest?: MxIvaSummaryAmounts;
  moratoryInterestVat?: MxIvaSummaryAmounts;
  otherPenalties?: MxIvaSummaryAmounts;
  total?: MxIvaSummaryAmounts;
}

export interface MxIvaBreakdown {
  loanId: number;
  configured: boolean;
  taxState: MxIvaTaxState;
  currencyCode: string;
  currencyDigits: number;
  loanSummary?: MxIvaLoanSummary;
}

/**
 * Display state of the VAT breakdown.
 * - `idle`: not requested (feature off, editing or preview); the native view is shown as before.
 * - `notApplicable`: the product has no VAT configuration or is exempt.
 * - `unavailable`: the plugin is not installed or disabled (404) or failed.
 * - `forbidden`: the user may not read the breakdown.
 * - `stale`: the breakdown was built from different native amounts than the ones shown.
 */
export type MxIvaViewState = 'idle' | 'loading' | 'ready' | 'notApplicable' | 'unavailable' | 'forbidden' | 'stale';
