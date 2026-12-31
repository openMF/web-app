/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  AdvanceRefundLoan,
  AdvanceRefundSavingsAccount,
  AdvanceRefundTransaction
} from 'app/loans/models/loan-advance-refund.model';

/** Deposit type of an ordinary savings account; fixed and recurring deposits do not take a refund. */
const SAVINGS_DEPOSIT_TYPE_ID = 100;

/**
 * Transaction types a refund cannot be dated before. Mirrors `Loan#possibleNextRefundDate` in
 * Fineract: every repayment like type, an earlier refund and a credit balance refund.
 */
const REFUND_DATE_TRANSACTION_TYPE_IDS: ReadonlySet<number> = new Set([
  2, // REPAYMENT
  18, // REFUND_FOR_ACTIVE_LOAN
  20, // CREDIT_BALANCE_REFUND
  21, // MERCHANT_ISSUED_REFUND
  22, // PAYOUT_REFUND
  23, // GOODWILL_CREDIT
  24, // CHARGE_REFUND
  26, // CHARGE_ADJUSTMENT
  28, // DOWN_PAYMENT
  31, // INTEREST_PAYMENT_WAIVER
  33, // INTEREST_REFUND
  37, // CAPITALIZED_INCOME_ADJUSTMENT
  49 // FEE_REFUND
]);

/**
 * Amount Fineract lets staff refund on a loan: what was paid on installments that are not past due.
 * @param loan Loan details, or nothing while they are not loaded.
 */
export function refundableAdvance(loan: Pick<AdvanceRefundLoan, 'paidInAdvance'> | null | undefined): number {
  const paidInAdvance = loan?.paidInAdvance?.paidInAdvance;
  return typeof paidInAdvance === 'number' && paidInAdvance > 0 ? paidInAdvance : 0;
}

/**
 * Savings accounts the refund can be paid into: active ordinary savings accounts in the loan
 * currency that accept deposits.
 * @param accounts Savings accounts of the client.
 * @param currencyCode Currency of the loan.
 */
export function refundTargetAccounts(
  accounts: AdvanceRefundSavingsAccount[] | null | undefined,
  currencyCode: string | null | undefined
): AdvanceRefundSavingsAccount[] {
  return (accounts ?? []).filter(
    (account) =>
      account.status?.active === true &&
      account.currency?.code === currencyCode &&
      (account.depositType?.id ?? SAVINGS_DEPOSIT_TYPE_ID) === SAVINGS_DEPOSIT_TYPE_ID &&
      !account.subStatus?.block &&
      !account.subStatus?.blockCredit
  );
}

/**
 * Earliest date Fineract accepts for the refund: the latest payment or refund on the loan, or the
 * charge-off date when that is later.
 * @param loan Loan read with its transactions.
 * @param parseDate Turns a Fineract date into a `Date`.
 */
export function earliestRefundDate(
  loan: AdvanceRefundLoan,
  parseDate: (value: number[] | string) => Date
): Date | null {
  const dates = (loan.transactions ?? [])
    .filter(
      (transaction: AdvanceRefundTransaction) =>
        REFUND_DATE_TRANSACTION_TYPE_IDS.has(transaction.type?.id) &&
        transaction.date != null &&
        (transaction.amount ?? 0) > 0 &&
        !transaction.manuallyReversed &&
        !transaction.reversed
    )
    .map((transaction) => parseDate(transaction.date));
  if (loan.chargedOff && loan.timeline?.chargedOffOnDate) {
    dates.push(parseDate(loan.timeline.chargedOffOnDate));
  }
  return dates.length ? new Date(Math.max(...dates.map((date) => date.getTime()))) : null;
}
