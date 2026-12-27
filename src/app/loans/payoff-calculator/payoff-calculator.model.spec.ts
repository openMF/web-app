/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { PayoffCalculatorFormValue, buildPayoffScheduleRequest } from './payoff-calculator.model';

const base: PayoffCalculatorFormValue = {
  currencyCode: 'USD',
  amount: 5000,
  annualNominalInterestRate: 24,
  startDate: new Date(2026, 11, 22),
  repaymentEvery: 1,
  repaymentFrequencyUnit: 'M',
  mode: 'term',
  numberOfInstallments: 12,
  fixedPaymentAmount: 800,
  daysInMonthType: 1,
  daysInYearType: 1
};

describe('buildPayoffScheduleRequest', () => {
  it('sends the term as the frequency times the number of installments, and no fixed payment', () => {
    const request = buildPayoffScheduleRequest(
      { ...base, repaymentEvery: 2, repaymentFrequencyUnit: 'W', numberOfInstallments: 6 },
      '22 December 2026',
      'dd MMMM yyyy',
      'en'
    );

    expect(request).toEqual({
      currencyCode: 'USD',
      amount: 5000,
      annualNominalInterestRate: 24,
      startDate: '22 December 2026',
      dateFormat: 'dd MMMM yyyy',
      locale: 'en',
      frequency: 'P2W',
      term: 'P12W',
      daysInMonthType: 1,
      daysInYearType: 1
    });
    expect(request).not.toHaveProperty('fixedPaymentAmount');
  });

  it('sends the fixed payment and no term in fixed payment mode', () => {
    const request = buildPayoffScheduleRequest(
      { ...base, mode: 'fixedPayment', repaymentFrequencyUnit: 'D', repaymentEvery: 14 },
      '22 December 2026',
      'dd MMMM yyyy',
      'en'
    );

    expect(request.frequency).toBe('P14D');
    expect(request.fixedPaymentAmount).toBe(800);
    expect(request).not.toHaveProperty('term');
  });

  it('sends a missing rate as 0 and keeps the day count settings', () => {
    const request = buildPayoffScheduleRequest(
      { ...base, annualNominalInterestRate: null, daysInMonthType: 30, daysInYearType: 360 },
      '22 December 2026',
      'dd MMMM yyyy',
      'en'
    );

    expect(request.annualNominalInterestRate).toBe(0);
    expect(request.daysInMonthType).toBe(30);
    expect(request.daysInYearType).toBe(360);
  });
});
