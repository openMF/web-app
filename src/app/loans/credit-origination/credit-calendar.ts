/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { addDecimal, compareDecimal, toDecimal } from 'app/organization/base-teller/workspace/teller-decimal';
import { AmortizationPreview, CostPayment, CostPreview, Money, SchedulePeriod } from './credit-quotation.model';

export interface CalendarRow {
  period: SchedulePeriod;
  payment: CostPayment;
}

function sameAmount(left: Money, right: Money) {
  if (left === null || right === null) return left === right;
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  // JSON decimals have already been expanded to plain notation by the quotation service.
  const normalize = (value: string) => value.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  return normalize(left) === normalize(right);
}

function sameInstallmentCharges(payment: CostPayment, otherCharges: Money): boolean {
  // The schedule can withhold installment charges when the quotation is incomplete.
  if (otherCharges === null) return true;
  if (typeof otherCharges !== 'string' || typeof payment.feeAmount !== 'string' || typeof payment.feeVat !== 'string')
    return false;

  const scheduleCharges = toDecimal(otherCharges);
  const fee = toDecimal(payment.feeAmount);
  const feeVat = toDecimal(payment.feeVat);
  return !!scheduleCharges && !!fee && !!feeVat && compareDecimal(addDecimal(fee, feeVat), scheduleCharges) === 0;
}

/** Cost amounts can only be displayed alongside the matching schedule and its installments. */
export function reconcileCalendar(preview: AmortizationPreview, cost: CostPreview): CalendarRow[] | null {
  const periods = preview.schedule?.periods;
  if (!periods || !Array.isArray(cost.payments) || periods.length !== cost.payments.length) return null;

  const payments = new Map(
    cost.payments.map((payment) => [
      payment.period,
      payment
    ])
  );
  const rows: CalendarRow[] = [];
  for (const period of periods) {
    const payment = payments.get(period.period);
    if (
      !payment ||
      payment.date !== period.dueDate ||
      !sameAmount(payment.principal, period.principal) ||
      !sameAmount(payment.interestAmount, period.interest) ||
      !sameAmount(payment.recoveredGraceInterest, period.deferredInterest) ||
      !sameAmount(payment.interestVat, period.interestVat) ||
      !sameInstallmentCharges(payment, period.otherCharges) ||
      !sameAmount(payment.totalPayment, period.totalPayment)
    )
      return null;

    rows.push({ period, payment });
    payments.delete(period.period);
  }
  return rows;
}
