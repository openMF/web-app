/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Unit of the repayment frequency, as the last letter of an ISO-8601 period: days, weeks or months. */
export type PayoffFrequencyUnit = 'D' | 'W' | 'M';

/** How the schedule is sized: over a number of installments, or by a fixed payment until the amount is paid off. */
export type PayoffCalculationMode = 'term' | 'fixedPayment';

/** Highest number of units in one ISO-8601 period that Fineract accepts, as in `P9999D`. */
export const MAX_PERIOD_UNITS = 9999;

/** Values of the payoff calculator form. */
export interface PayoffCalculatorFormValue {
  currencyCode: string;
  amount: number;
  annualNominalInterestRate: number;
  startDate: Date;
  /** Number of units between two installments, such as 2 for every two weeks. */
  repaymentEvery: number;
  repaymentFrequencyUnit: PayoffFrequencyUnit;
  mode: PayoffCalculationMode;
  /** Number of installments; term mode only. */
  numberOfInstallments: number | null;
  /** Amount paid each period; fixed payment mode only. */
  fixedPaymentAmount: number | null;
  daysInMonthType: number;
  daysInYearType: number;
}

/** Body of `POST /payoff-schedule-preview`. */
export interface PayoffSchedulePreviewRequest {
  currencyCode: string;
  amount: number;
  annualNominalInterestRate: number;
  startDate: string;
  dateFormat: string;
  locale: string;
  /** Single-unit ISO-8601 period, such as `P1M` or `P2W`. */
  frequency: string;
  /** Single-unit ISO-8601 period in the unit of `frequency`; sent only in term mode. */
  term?: string;
  /** Sent only in fixed payment mode. */
  fixedPaymentAmount?: number;
  daysInMonthType: number;
  daysInYearType: number;
}

/** One installment of a payoff schedule preview. Dates are ISO dates (`yyyy-MM-dd`). */
export interface PayoffScheduleInstallment {
  installmentNumber: number;
  fromDate: string;
  dueDate: string;
  principalDue: number;
  interestDue: number;
  totalDue: number;
  outstandingPrincipalBalance: number;
}

/** Response of `POST /payoff-schedule-preview`. */
export interface PayoffSchedulePreview {
  currencyCode: string;
  amount: number;
  annualNominalInterestRate: number;
  interestMethod: string;
  /** Omitted in fixed payment mode. */
  term?: string;
  frequency: string;
  startDate: string;
  numberOfInstallments: number;
  totalPrincipal: number;
  totalInterest: number;
  totalRepayment: number;
  installments: PayoffScheduleInstallment[];
}

/**
 * Builds the request for a payoff schedule preview.
 *
 * Fineract takes the frequency and the term as ISO-8601 periods and requires the term to use the frequency's unit and
 * be an exact multiple of it, so the term is the frequency times the number of installments. Only the field of the
 * chosen mode is sent, because Fineract accepts exactly one of `term` and `fixedPaymentAmount`.
 * @param {PayoffCalculatorFormValue} value Form values.
 * @param {string} startDate Start date, already formatted with `dateFormat`.
 * @param {string} dateFormat Date format of `startDate`.
 * @param {string} locale Locale of the request.
 */
export function buildPayoffScheduleRequest(
  value: PayoffCalculatorFormValue,
  startDate: string,
  dateFormat: string,
  locale: string
): PayoffSchedulePreviewRequest {
  const request: PayoffSchedulePreviewRequest = {
    currencyCode: value.currencyCode,
    amount: value.amount,
    annualNominalInterestRate: value.annualNominalInterestRate ?? 0,
    startDate,
    dateFormat,
    locale,
    frequency: `P${value.repaymentEvery}${value.repaymentFrequencyUnit}`,
    daysInMonthType: value.daysInMonthType,
    daysInYearType: value.daysInYearType
  };
  if (value.mode === 'term') {
    request.term = `P${value.repaymentEvery * value.numberOfInstallments}${value.repaymentFrequencyUnit}`;
  } else {
    request.fixedPaymentAmount = value.fixedPaymentAmount;
  }
  return request;
}
