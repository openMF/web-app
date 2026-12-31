/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Permission Fineract checks for the refund of a loan charge. */
export const REFUND_LOAN_CHARGE_PERMISSION = 'CHARGEREFUND_LOAN';

/** An installment of an installment fee that still has something to pay. Fineract leaves out the others. */
export interface PendingInstallmentCharge {
  installmentNumber: number;
  amount: number;
  amountOutstanding: number;
  amountWaived?: number;
}

/** The fields of `GET /loans/{id}/charges/{chargeId}` that a refund needs. */
export interface RefundableLoanCharge {
  id: number;
  name?: string;
  amountPaid?: number;
  /** Amount per installment of a flat installment fee, or the percentage of the others. */
  amountOrPercentage?: number;
  penalty?: boolean;
  chargeTimeType?: { id?: number };
  chargeCalculationType?: { id?: number };
  installmentChargeData?: PendingInstallmentCharge[];
}

/** The fields of a loan, read with its transactions and schedule, that a refund needs. */
export interface ChargeRefundLoan {
  currency?: { decimalPlaces?: number };
  status?: { active?: boolean; closedObligationsMet?: boolean; overpaid?: boolean };
  transactions?: {
    type?: { chargeRefund?: boolean; waiveCharges?: boolean };
    manuallyReversed?: boolean;
    reversed?: boolean;
    loanChargePaidByList?: { chargeId?: number; amount?: number; installmentNumber?: number }[];
  }[];
  repaymentSchedule?: {
    periods?: {
      period?: number;
      dueDate?: number[] | string;
      principalOriginalDue?: number;
      interestOriginalDue?: number;
      /** Paid of all fees and of all penalties of the installment together. */
      feeChargesPaid?: number;
      penaltyChargesPaid?: number;
    }[];
  };
}

/** An installment whose fee can be refunded. */
export interface RefundableInstallment {
  installmentNumber: number;
  dueDate?: number[] | string;
  /** Highest amount that can be refunded for it. */
  refundable: number;
}

/** What can be refunded of a charge. */
export interface ChargeRefundOptions {
  /** Highest amount that can be refunded: what was paid, less earlier refunds. */
  refundable: number;
  refunded: number;
  /** Only for an installment fee, which is refunded per installment. */
  installments: RefundableInstallment[] | null;
}
