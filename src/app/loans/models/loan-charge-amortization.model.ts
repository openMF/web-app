/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Currency } from 'app/shared/models/general.model';

/** Balance of one amortized fee, as returned by the server. Dates are ISO strings (`2026-12-01`). */
export interface LoanDeferredCharge {
  loanChargeId: number;
  amount: number;
  adjustment: number;
  recognized: number;
  unrecognized: number;
  chargedOff: number;
  date: string;
  windowEndDate?: string;
  periodType?: string;
  amortizationDays?: number;
  calculationType?: string;
  incomeType?: string;
}

/** Projected against recognized fee income in one repayment period. */
export interface LoanChargeAmortizationPeriod {
  period: number;
  fromDate: string;
  dueDate: string;
  projectedAmount: number;
  actualAmount: number;
}

export interface LoanChargeAmortizationSchedule {
  loanChargeId?: number;
  periods?: LoanChargeAmortizationPeriod[] | null;
}

/** Totals of the amortized fees in the loan summary. Servers without the feature do not return them. */
export interface LoanDeferredChargeTotals {
  totalDeferredChargeIncome?: number | null;
  totalDeferredChargeIncomeRecognized?: number | null;
  totalDeferredChargeIncomeUnrecognized?: number | null;
}

/** Fields of the loan details the fee amortization is shown from. */
export interface ChargeAmortizationLoan {
  id: number;
  currency?: Currency;
  summary?: LoanDeferredChargeTotals | null;
  charges?: { id: number; name?: string }[] | null;
}

/**
 * True when the loan has fee income that is spread over time. The totals are in the summary only when
 * the server supports it, and stay zero until the first amortized fee is charged.
 */
export function hasChargeAmortization(loan: { summary?: LoanDeferredChargeTotals | null } | null | undefined): boolean {
  return Number(loan?.summary?.totalDeferredChargeIncome ?? 0) > 0;
}

/** Adds amounts, rounded to the decimals of the currency so that no floating point rest is left. */
export function sumAmounts(amounts: (number | null | undefined)[], decimals: number): number {
  return Number(amounts.reduce((sum: number, amount) => sum + Number(amount ?? 0), 0).toFixed(decimals));
}
