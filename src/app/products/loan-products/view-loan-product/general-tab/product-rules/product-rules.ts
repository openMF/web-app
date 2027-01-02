/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { LoanProduct } from '../../../models/loan-product.model';
import { CHARGE_CALCULATION, CHARGE_TIME } from '../repayment-estimate';

/** Something that happens to a loan once a payment has been overdue for some days. */
export interface OverdueStep {
  kind: 'arrears' | 'delinquency' | 'npa';
  /** First day overdue on which it applies. */
  day: number;
  /** Name of the delinquency range. */
  name?: string;
}

export type FeeMoment = 'atDisbursement' | 'downPayment' | 'perInstallment' | 'onDate';

export interface ProductFee {
  id: number;
  name: string;
  amount: number;
  currencyCode: string;
  decimalPlaces: number;
  /** What a percentage is taken of, null for a fixed amount. */
  percentOf: string | null;
}

export interface FeeGroup {
  moment: FeeMoment;
  fees: ProductFee[];
}

export function isNpaSet(product: LoanProduct): boolean {
  return (product.overdueDaysForNPA ?? null) !== null;
}

/** What happens to an overdue loan, in the order of the days. */
export function overdueSteps(product: LoanProduct): OverdueStep[] {
  const steps: OverdueStep[] = (product.delinquencyBucket?.ranges ?? []).map((range) => ({
    kind: 'delinquency',
    day: range.minimumAgeDays,
    name: range.classification
  }));
  // Both settings are the days a loan may be overdue, so the change comes on the next day.
  // Without a grace a loan is in arrears from the first day, but it only becomes non-performing when the days are set.
  steps.push({ kind: 'arrears', day: (product.graceOnArrearsAgeing ?? 0) + 1 });
  if (isNpaSet(product)) {
    steps.push({ kind: 'npa', day: product.overdueDaysForNPA + 1 });
  }
  return steps.sort((a, b) => a.day - b.day);
}

function momentOf(charge: any): FeeMoment {
  switch (charge.chargeTimeType?.id) {
    case CHARGE_TIME.DISBURSEMENT:
    case CHARGE_TIME.TRANCHE_DISBURSEMENT:
      return 'atDisbursement';
    case CHARGE_TIME.DOWN_PAYMENT:
      return 'downPayment';
    case CHARGE_TIME.INSTALLMENT:
      return 'perInstallment';
    default:
      return 'onDate';
  }
}

function toFee(charge: any, product: LoanProduct): ProductFee {
  const isFlat = charge.chargeCalculationType?.id === CHARGE_CALCULATION.FLAT;
  return {
    id: charge.id,
    name: charge.name,
    amount: charge.amount,
    currencyCode: charge.currency?.code ?? product.currency.code,
    decimalPlaces: charge.currency?.decimalPlaces ?? product.currency.decimalPlaces ?? 2,
    percentOf: isFlat ? null : charge.chargeCalculationType?.value
  };
}

/** The fees every borrower pays, by the moment they pay them. */
export function feeGroups(product: LoanProduct): FeeGroup[] {
  const moments: FeeMoment[] = [
    'atDisbursement',
    'downPayment',
    'perInstallment',
    'onDate'
  ];
  const charges = (product.charges ?? []).filter((charge) => !charge.penalty);
  return moments
    .map((moment) => ({
      moment,
      fees: charges.filter((charge) => momentOf(charge) === moment).map((charge) => toFee(charge, product))
    }))
    .filter(({ fees }) => fees.length > 0);
}

/** The fees added only when a payment is late. */
export function lateFees(product: LoanProduct): ProductFee[] {
  return (product.charges ?? []).filter((charge) => charge.penalty).map((charge) => toFee(charge, product));
}
