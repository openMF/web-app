/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { LoanTransactionType } from 'app/loans/models/loan-transaction-type.model';
import { LoanProducts } from 'app/products/loan-products/loan-products';
import { isDiscountFeeTransaction } from './loan-transaction-type.helper';

/**
 * Availability rules for the Term Loan adjust command
 * (`POST /loans/{loanId}/transactions/{transactionId}`), which reverses the
 * original transaction and, when a positive amount is supplied, also creates a
 * replacement transaction of the same type.
 *
 * The backend applies two independent gates: a transaction must clear the first
 * one to be reversed at all, and both of them to be re-submitted with a new
 * amount. Types are matched by id rather than by the boolean flags because the
 * type codes are not unique (REFUND and REFUND_FOR_ACTIVE_LOAN share one code)
 * and because the flags for ACCRUAL_ACTIVITY and ACCRUAL_ADJUSTMENT are not
 * part of the transaction type model.
 *
 * Working Capital loans expose the same command on their own resource
 * (`POST /working-capital-loans/{loanId}/transactions/{transactionId}`) with
 * narrower gates, kept in a separate set below; their reversals keep going
 * through the dedicated `undo` command.
 */

/**
 * Gate 1 - types the adjust command accepts at all. Mirrors the type check in
 * the backend's LoanAdjustmentServiceImpl#adjustExistingTransaction: accrual
 * related, repayment like, waiver, credit balance refund, deferred income,
 * capitalized income adjustment, buy down fee adjustment or chargeback.
 */
const REVERSIBLE_TRANSACTION_TYPE_IDS: ReadonlySet<number> = new Set([
  2, // REPAYMENT
  4, // WAIVE_INTEREST
  9, // WAIVE_CHARGES
  10, // ACCRUAL
  20, // CREDIT_BALANCE_REFUND
  21, // MERCHANT_ISSUED_REFUND
  22, // PAYOUT_REFUND
  23, // GOODWILL_CREDIT
  24, // CHARGE_REFUND
  25, // CHARGEBACK
  26, // CHARGE_ADJUSTMENT
  28, // DOWN_PAYMENT
  31, // INTEREST_PAYMENT_WAIVER
  32, // ACCRUAL_ACTIVITY
  34, // ACCRUAL_ADJUSTMENT
  35, // CAPITALIZED_INCOME
  37, // CAPITALIZED_INCOME_ADJUSTMENT
  40, // BUY_DOWN_FEE
  41 // BUY_DOWN_FEE_ADJUSTMENT
]);

/**
 * Gate 2 - types that clear gate 1 but reject a positive amount, so they can
 * only be reversed. The first four come from the backend's
 * LoanTransaction#isEditable check; the deferred income ones each raise their
 * own "cannot be adjusted" error.
 */
const REVERSE_ONLY_TRANSACTION_TYPE_IDS: ReadonlySet<number> = new Set([
  21, // MERCHANT_ISSUED_REFUND
  22, // PAYOUT_REFUND
  23, // GOODWILL_CREDIT
  25, // CHARGEBACK
  35, // CAPITALIZED_INCOME
  37, // CAPITALIZED_INCOME_ADJUSTMENT
  40, // BUY_DOWN_FEE
  41 // BUY_DOWN_FEE_ADJUSTMENT
]);

/**
 * Working Capital types the adjust command accepts, i.e. the ones that can be
 * re-submitted from the adjust form. Mirrors the type switch in the backend's
 * WorkingCapitalLoanWritePlatformServiceImpl#adjustTransaction, which routes
 * these four through the repayment like adjustment and rejects every other type
 * outright. A zero amount is a plain reversal on all of them and is offered
 * through the Working Capital undo command instead.
 */
const WORKING_CAPITAL_ADJUSTABLE_TRANSACTION_TYPE_IDS: ReadonlySet<number> = new Set([
  2, // REPAYMENT
  22, // PAYOUT_REFUND
  23, // GOODWILL_CREDIT
  26 // CHARGE_ADJUSTMENT
]);

/**
 * Working Capital types the delta based adjustment accepts
 * (`POST /working-capital-loans/{loanId}/transactions/{transactionId}?command=adjust-by-delta`).
 * Mirrors WorkingCapitalLoanDataValidator#validateAdjustByDeltaIsSupportedForTransaction.
 * Unlike the adjust command, the amount sent is the signed difference: the
 * backend reverses the original and re-creates it with the existing amount
 * plus the difference, or reverses only when the difference cancels it.
 */
const WORKING_CAPITAL_DELTA_ADJUSTABLE_TRANSACTION_TYPE_IDS: ReadonlySet<number> = new Set([
  2, // REPAYMENT
  22, // PAYOUT_REFUND
  23, // GOODWILL_CREDIT
  26 // CHARGE_ADJUSTMENT
]);

/**
 * Permission of the Working Capital delta based adjustment, which the backend
 * derives from the command action (ADJUSTBYDELTA) and entity
 * (WORKINGCAPITALLOANTRANSACTION) names.
 */
export const WORKING_CAPITAL_ADJUST_BY_DELTA_PERMISSION = 'ADJUSTBYDELTA_WORKINGCAPITALLOANTRANSACTION';

/** Permission of the Working Capital adjust command. */
export const WORKING_CAPITAL_ADJUST_PERMISSION = 'ADJUST_WORKINGCAPITALLOANTRANSACTION';

/** Permission of the Working Capital undo command. */
export const WORKING_CAPITAL_UNDO_PERMISSION = 'UNDO_WORKINGCAPITALLOANTRANSACTION';

/** Permission of the Working Capital undo write-off command, which acts on the loan and not on the transaction. */
export const WORKING_CAPITAL_UNDO_WRITE_OFF_PERMISSION = 'UNDOWRITEOFF_WORKINGCAPITALLOAN';

/**
 * Interest refund and Fee refund are repayment like, so they clear gate 1, but
 * the backend rejects them before reaching that check: they can be neither
 * reversed nor adjusted directly.
 */
const INTEREST_REFUND_TYPE_ID = 33;
const FEE_REFUND_TYPE_ID = 49;

/** Chargeback clears both gates, but the backend reverses it on progressive loans only. */
const CHARGEBACK_TYPE_ID = 25;

/**
 * Loan statuses the command is allowed to act on even though the loan is no
 * longer active. The backend re-runs the loan lifecycle state machine after the
 * adjustment, which reopens the account.
 */
const REOPENING_LOAN_STATUS_CODES: ReadonlySet<string> = new Set([
  'loanStatusType.closed.obligations.met',
  'loanStatusType.overpaid'
]);

/** True when the amount cannot be changed and the only available mode is a reversal. */
export function isReverseOnlyLoanTransaction(transactionType: LoanTransactionType): boolean {
  return REVERSE_ONLY_TRANSACTION_TYPE_IDS.has(transactionType.id);
}

/**
 * True when the transaction is one side of an account transfer, e.g. a
 * repayment paid from a savings account. The backend rejects undoing,
 * adjusting or charging back such a transaction on its own
 * (`error.msg.loan.transfer.transaction.update.not.allowed`): the whole
 * transfer is undone instead, which reverses both sides.
 * @param transaction Loan transaction as Fineract returns it
 */
export function isAccountTransferTransaction(
  transaction: { transfer?: { id?: number | null } | null } | null | undefined
): boolean {
  return transaction?.transfer?.id != null;
}

/** Refund of money paid in advance on an active loan. Fineract has no way to reverse it. */
const REFUND_FOR_ACTIVE_LOAN_TYPE_ID = 18;

/**
 * True when the account transfer a loan transaction belongs to can be undone.
 * The transfer must still be in effect, and its loan side must not be a
 * disbursement: the backend refuses to undo a loan disbursed to a savings
 * account (`error.msg.account.transfer.undo.loan.disbursement.not.supported`).
 * It also must not be a refund of an advance payment, a type the backend does
 * not reverse (`error.msg.loan.transaction.update.not.allowed`).
 * @param transaction Loan transaction as Fineract returns it
 */
export function canUndoLoanAccountTransfer(
  transaction:
    | {
        transfer?: { id?: number | null; reversed?: boolean } | null;
        type?: { id?: number; disbursement?: boolean; refundForActiveLoans?: boolean; code?: string } | null;
        manuallyReversed?: boolean;
        reversed?: boolean;
      }
    | null
    | undefined
): boolean {
  return (
    isAccountTransferTransaction(transaction) &&
    !transaction.transfer.reversed &&
    !(transaction.manuallyReversed || transaction.reversed) &&
    !(transaction.type?.disbursement || transaction.type?.code === 'loanTransactionType.disbursement') &&
    !(transaction.type?.refundForActiveLoans || transaction.type?.id === REFUND_FOR_ACTIVE_LOAN_TYPE_ID)
  );
}

/** True when the transaction can be reversed through the adjust command. */
export function canReverseLoanTransaction(transactionType: LoanTransactionType, alreadyReversed: boolean): boolean {
  return (
    !alreadyReversed &&
    transactionType.id !== INTEREST_REFUND_TYPE_ID &&
    transactionType.id !== FEE_REFUND_TYPE_ID &&
    REVERSIBLE_TRANSACTION_TYPE_IDS.has(transactionType.id)
  );
}

/** True when the transaction can be re-submitted with a new date, amount and payment details. */
export function canAdjustLoanTransaction(transactionType: LoanTransactionType, alreadyReversed: boolean): boolean {
  return canReverseLoanTransaction(transactionType, alreadyReversed) && !isReverseOnlyLoanTransaction(transactionType);
}

/**
 * True when the loan allows reversing the transaction: a chargeback only on a progressive loan.
 * @param transactionType Type of the transaction
 * @param loanScheduleType Schedule type of the loan the transaction belongs to
 */
export function loanAllowsReversal(
  transactionType: LoanTransactionType,
  loanScheduleType: { code?: string } | null | undefined
): boolean {
  return (
    transactionType.id !== CHARGEBACK_TYPE_ID || loanScheduleType?.code === LoanProducts.LOAN_SCHEDULE_TYPE_PROGRESSIVE
  );
}

/**
 * True when a Working Capital transaction can be re-submitted with a new date,
 * amount and payment details through the Working Capital adjust command.
 * @param transactionType Type of the transaction
 * @param alreadyReversed Whether the transaction is already reversed
 */
export function canAdjustWorkingCapitalTransaction(
  transactionType: LoanTransactionType,
  alreadyReversed: boolean
): boolean {
  return !alreadyReversed && WORKING_CAPITAL_ADJUSTABLE_TRANSACTION_TYPE_IDS.has(transactionType.id);
}

/**
 * True when a Working Capital Discount Fee can be drawn down through the
 * dedicated discount fee adjustment command
 * (`POST /working-capital-loans/{loanId}/transactions/{transactionId}?command=discountFeeAdjustment`).
 *
 * This is deliberately not part of the adjust command's gate above. The adjust
 * command reverses a transaction and re-creates it, and its backend switch
 * rejects Discount Fee outright. The discount fee adjustment reverses nothing:
 * it books a new DISCOUNT_FEE_ADJUSTMENT transaction that draws the remaining
 * discount pool down by the submitted amount, which is why it stays available
 * while the pool is not exhausted. Mirrors the gate in the backend's
 * WorkingCapitalLoanDataValidator#validateDiscountAdjustmentTransaction: an
 * active, non-reversed discount fee on a loan that is still open.
 * @param transactionType Type of the transaction
 * @param alreadyReversed Whether the discount fee is already reversed
 * @param loanStatus Status of the loan the transaction belongs to
 */
export function canAdjustWorkingCapitalDiscountFee(
  transactionType: LoanTransactionType,
  alreadyReversed: boolean,
  loanStatus: { active?: boolean } | null | undefined
): boolean {
  return !alreadyReversed && isDiscountFeeTransaction(transactionType) && loanStatus?.active === true;
}

/**
 * True when a Working Capital transaction can be corrected by a signed
 * difference through the delta based adjustment command.
 * @param transactionType Type of the transaction
 * @param alreadyReversed Whether the transaction is already reversed
 */
export function canAdjustWorkingCapitalTransactionByDelta(
  transactionType: LoanTransactionType,
  alreadyReversed: boolean
): boolean {
  return !alreadyReversed && WORKING_CAPITAL_DELTA_ADJUSTABLE_TRANSACTION_TYPE_IDS.has(transactionType.id);
}

/**
 * True when adjusting or reversing a transaction on this loan will reopen it,
 * which is allowed but changes the account the user is looking at.
 * @param loanStatus Status of the loan the transaction belongs to
 */
export function adjustmentReopensLoan(loanStatus: { code?: string } | null | undefined): boolean {
  return !!loanStatus?.code && REOPENING_LOAN_STATUS_CODES.has(loanStatus.code);
}
