/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  ChargeRefundLoan,
  ChargeRefundOptions,
  RefundableInstallment,
  RefundableLoanCharge
} from 'app/loans/models/loan-charge-refund.model';

/** Fineract's ChargeTimeType id of an installment fee. */
const INSTALLMENT_FEE_TIME_TYPE_ID = 8;
/** Fineract's ChargeCalculationType ids of an installment fee. */
const FLAT_CALCULATION_TYPE_ID = 1;
const PERCENT_OF_AMOUNT_CALCULATION_TYPE_ID = 2;
const PERCENT_OF_AMOUNT_AND_INTEREST_CALCULATION_TYPE_ID = 3;
const PERCENT_OF_INTEREST_CALCULATION_TYPE_ID = 4;

type SchedulePeriod = ChargeRefundLoan['repaymentSchedule']['periods'][number];

/** Removes the floating point noise of adding and subtracting amounts. */
function roundAmount(amount: number): number {
  return Math.round(amount * 1e6) / 1e6;
}

/**
 * Amount of an installment fee for one installment. The server does not send it once the installment
 * is settled, so a percentage is worked out from the schedule. Null when it can not be worked out.
 */
function installmentAmount(charge: RefundableLoanCharge, period: SchedulePeriod, decimals: number): number | null {
  const principal = period.principalOriginalDue;
  const interest = period.interestOriginalDue;
  let base: number | undefined;
  switch (charge.chargeCalculationType?.id) {
    case FLAT_CALCULATION_TYPE_ID:
      return charge.amountOrPercentage ?? null;
    case PERCENT_OF_AMOUNT_CALCULATION_TYPE_ID:
      base = principal;
      break;
    case PERCENT_OF_AMOUNT_AND_INTEREST_CALCULATION_TYPE_ID:
      base = principal + interest;
      break;
    case PERCENT_OF_INTEREST_CALCULATION_TYPE_ID:
      base = interest;
      break;
  }
  const amount = (base * charge.amountOrPercentage) / 100;
  return Number.isFinite(amount) ? Number(roundAmount(amount).toFixed(decimals)) : null;
}

/** Whether Fineract takes a charge refund on a loan with this status. */
export function loanAllowsChargeRefund(loan: ChargeRefundLoan | null | undefined): boolean {
  return !!(loan?.status?.active || loan?.status?.closedObligationsMet || loan?.status?.overpaid);
}

/**
 * Works out what can be refunded of a charge. The charge keeps its paid amount after a refund, so
 * earlier refunds are read from the transactions; a refund that was undone does not count.
 * @param charge Charge as returned for a single charge, with its pending installments.
 * @param loan Loan read with its transactions and repayment schedule.
 */
export function chargeRefundOptions(charge: RefundableLoanCharge, loan: ChargeRefundLoan): ChargeRefundOptions {
  const partsOf = (type: 'chargeRefund' | 'waiveCharges') =>
    (loan.transactions ?? [])
      .filter((transaction) => transaction.type?.[type] && !transaction.manuallyReversed && !transaction.reversed)
      .flatMap((transaction) => transaction.loanChargePaidByList ?? [])
      .filter((paidBy) => paidBy.chargeId === charge.id);
  const refunds = partsOf('chargeRefund').filter((paidBy) => (paidBy.amount ?? 0) < 0);
  const refundedFor = (installmentNumber?: number): number =>
    refunds
      .filter((refund) => installmentNumber === undefined || refund.installmentNumber === installmentNumber)
      .reduce((total, refund) => total - refund.amount, 0);

  const refunded = roundAmount(refundedFor());
  const refundable = Math.max(0, roundAmount((charge.amountPaid ?? 0) - refunded));
  if (charge.chargeTimeType?.id !== INSTALLMENT_FEE_TIME_TYPE_ID) {
    return { refundable, refunded, installments: null };
  }

  const pending = new Map(
    (charge.installmentChargeData ?? []).map((row) => [
      row.installmentNumber,
      row
    ])
  );
  const waivers = partsOf('waiveCharges');
  const waivedFor = (installmentNumber: number): number =>
    waivers
      .filter((waiver) => waiver.installmentNumber === installmentNumber)
      .reduce((total, waiver) => total + (waiver.amount ?? 0), 0);
  const paidFor = (period: SchedulePeriod): number => {
    const row = pending.get(period.period);
    if (row) {
      return row.amount - row.amountOutstanding - (row.amountWaived ?? 0);
    }
    // Not pending, so it was paid, waived, or partly paid and then waived.
    const waived = waivedFor(period.period);
    const isFlat = charge.chargeCalculationType?.id === FLAT_CALCULATION_TYPE_ID;
    // The amount of a percentage fee is worked out, so it is only used where a waiver has to be taken off.
    const amount = isFlat || waived > 0 ? installmentAmount(charge, period, loan.currency?.decimalPlaces ?? 2) : null;
    return amount === null ? (charge.amountPaid ?? 0) : amount - waived;
  };
  const installments: RefundableInstallment[] = (loan.repaymentSchedule?.periods ?? [])
    .filter((period) => period.period != null)
    .map((period) => ({
      installmentNumber: period.period,
      dueDate: period.dueDate,
      // The schedule caps it for a percentage fee, whose exact amount per installment is not known.
      refundable: Math.min(
        refundable,
        roundAmount(
          Math.min(paidFor(period), (charge.penalty ? period.penaltyChargesPaid : period.feeChargesPaid) ?? Infinity) -
            refundedFor(period.period)
        )
      )
    }))
    .filter((installment) => installment.refundable > 0);
  return { refundable, refunded, installments };
}
