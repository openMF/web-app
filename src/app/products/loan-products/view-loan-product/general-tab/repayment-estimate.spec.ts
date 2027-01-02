/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from '@jest/globals';

import { FINERACT_SCHEDULES } from './repayment-estimate.fixtures';
import { annualRate, dueDates, estimateRepayments, roundHalfEven, usualPayment } from './repayment-estimate';

const START = new Date(2027, 0, 1);

const PRODUCT: any = {
  currency: { code: 'USD', decimalPlaces: 2 },
  repaymentEvery: 1,
  repaymentFrequencyType: { id: 2 },
  interestRatePerPeriod: 12,
  annualInterestRate: 12,
  interestRateFrequencyType: { id: 3 },
  amortizationType: { id: 1 },
  interestType: { id: 0 },
  interestCalculationPeriodType: { id: 1 },
  daysInYearType: { id: 365 },
  daysInMonthType: { id: 30 },
  charges: []
};

const LOAN = { principal: 1200, repayments: 12, rate: 12 };

function estimate(product = {}, request = {}) {
  return estimateRepayments({ ...PRODUCT, ...product }, { ...LOAN, ...request }, START);
}

function iso(date: Date): string {
  return [
    date.getFullYear(),
    date.getMonth() + 1,
    date.getDate()
  ]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');
}

function charge(time: number, calculation: number, amount: number, more = {}) {
  return { amount, chargeTimeType: { id: time }, chargeCalculationType: { id: calculation }, ...more };
}

describe('repayment estimate', () => {
  it.each(FINERACT_SCHEDULES)(
    'matches Fineract for $name',
    ({ product, request, dueDates: due, interest, total, rows }) => {
      const dates = due.map((date) => {
        const [
          year,
          month,
          day
        ] = date.split('-').map(Number);
        return new Date(year, month - 1, day);
      });
      const result = estimateRepayments(product, request, START, dates);
      const compared = [
        ...result.installments.slice(0, 4),
        result.installments.at(-1)
      ];

      expect(
        compared.map((row) => [
          row.principal,
          row.interest,
          row.fees
        ])
      ).toEqual(rows);
      expect(result.interest).toBeCloseTo(interest, 2);
      expect(result.total).toBeCloseTo(total, 2);
      expect(result.installments.at(-1).balance).toBe(0);
    }
  );

  describe('due dates', () => {
    const dates = (product: any, start: Date, count = 3) => dueDates({ ...PRODUCT, ...product }, start, count).map(iso);

    it('keeps to the last day of shorter months without drifting', () => {
      expect(dates({}, new Date(2027, 0, 31))).toEqual([
        '2027-02-28',
        '2027-03-31',
        '2027-04-30'
      ]);
    });

    it('moves a missing day to the first of the next month when the product says so', () => {
      const product = { monthEndDueDateStrategy: { id: 'FIRST_DAY_OF_NEXT_MONTH' } };
      expect(dates(product, new Date(2027, 0, 31))).toEqual([
        '2027-03-01',
        '2027-03-31',
        '2027-05-01'
      ]);
    });

    it('counts days, weeks and years', () => {
      expect(dates({ repaymentFrequencyType: { id: 0 }, repaymentEvery: 15 }, START, 2)).toEqual([
        '2027-01-16',
        '2027-01-31'
      ]);
      expect(dates({ repaymentFrequencyType: { id: 1 } }, START, 2)).toEqual([
        '2027-01-08',
        '2027-01-15'
      ]);
      expect(dates({ repaymentFrequencyType: { id: 3 } }, START, 2)).toEqual([
        '2028-01-01',
        '2029-01-01'
      ]);
    });

    it('uses the two days of a semi-monthly product after the start', () => {
      const product = {
        repaymentFrequencyType: { id: 6 },
        firstRepaymentDayOfMonth: 5,
        secondRepaymentDayOfMonth: 31
      };
      expect(dates(product, new Date(2027, 0, 10), 4)).toEqual([
        '2027-01-31',
        '2027-02-05',
        '2027-02-28',
        '2027-03-05'
      ]);
    });

    it('keeps a semi-monthly product to its days after the minimum number of days', () => {
      const product = {
        repaymentFrequencyType: { id: 6 },
        firstRepaymentDayOfMonth: 5,
        secondRepaymentDayOfMonth: 20,
        minimumDaysBetweenDisbursalAndFirstRepayment: 19
      };
      expect(dates(product, START, 2)).toEqual([
        '2027-01-20',
        '2027-02-05'
      ]);
      expect(dates({ ...product, minimumDaysBetweenDisbursalAndFirstRepayment: 20 }, START, 1)).toEqual(['2027-02-05']);
    });

    it('moves the first repayment when the product asks for more days before it', () => {
      expect(dates({ minimumDaysBetweenDisbursalAndFirstRepayment: 45 }, START, 2)).toEqual([
        '2027-02-15',
        '2027-03-15'
      ]);
      expect(dates({ minimumDaysBetweenDisbursalAndFirstRepayment: 20 }, START, 1)).toEqual(['2027-02-01']);
    });
  });

  it('pays equal parts of the principal when the product says so', () => {
    const { installments } = estimate({ amortizationType: { id: 0 } });
    expect(installments.map(({ principal }) => principal)).toEqual(Array(12).fill(100));
    expect(installments[0].interest).toBe(12);
    expect(installments[11].interest).toBe(1);
  });

  it('asks only for interest during the grace on principal', () => {
    const { installments } = estimate({ graceOnPrincipalPayment: 2 });
    expect(installments.slice(0, 3).map(({ principal }) => principal > 0)).toEqual([
      false,
      false,
      true
    ]);
    expect(installments[0].interest).toBe(12);
  });

  it('collects the interest of the grace on interest afterwards', () => {
    const { installments } = estimate({ graceOnInterestPayment: 1, amortizationType: { id: 0 } });
    expect(installments[0].interest).toBe(0);
    expect(installments[1].interest).toBe(23);
  });

  it('charges no interest in the interest free period', () => {
    const { installments } = estimate({ graceOnInterestCharged: 1 });
    expect(installments[0].interest).toBe(0);
    expect(installments[1].interest).toBeGreaterThan(0);
  });

  describe('days of a leap year', () => {
    const DAILY = { interestCalculationPeriodType: { id: 0 }, daysInYearType: { id: 1 }, daysInMonthType: { id: 1 } };
    const PROGRESSIVE = { ...DAILY, loanScheduleType: { code: 'PROGRESSIVE' } };
    const firstInterest = (product: any, start: Date) =>
      estimateRepayments({ ...PRODUCT, ...product }, { principal: 1_000_000, repayments: 1, rate: 12 }, start).interest;
    const yearly = 120_000;

    it.each([
      [
        'cumulative',
        DAILY
      ],
      [
        'progressive',
        PROGRESSIVE
      ]
    ])('count for less in a %s schedule', (_, product) => {
      expect(firstInterest(product, new Date(2027, 2, 1))).toBeCloseTo((yearly * 31) / 365, 2);
      expect(firstInterest(product, new Date(2028, 2, 1))).toBeCloseTo((yearly * 31) / 366, 2);
      // 16 days up to December 31 and 15 days after it.
      expect(firstInterest(product, new Date(2027, 11, 15))).toBeCloseTo((yearly * 16) / 365 + (yearly * 15) / 366, 2);
    });

    it('only count for less around February 29 when the product says so', () => {
      const product = { ...PROGRESSIVE, daysInYearCustomStrategy: { id: 'FEB_29_PERIOD_ONLY' } };
      expect(firstInterest(product, new Date(2028, 1, 10))).toBeCloseTo((yearly * 29) / 366, 2);
      expect(firstInterest(product, new Date(2028, 2, 10))).toBeCloseTo((yearly * 31) / 365, 2);
    });

    it('follow the schedule type when every month has 30 days', () => {
      const months = { daysInMonthType: { id: 30 } };
      expect(firstInterest({ ...DAILY, ...months }, new Date(2028, 2, 1))).toBeCloseTo((yearly * 30) / 365, 2);
      expect(firstInterest({ ...PROGRESSIVE, ...months }, new Date(2028, 2, 1))).toBeCloseTo((yearly * 30) / 366, 2);
    });
  });

  describe('flat interest', () => {
    const FLAT = { interestType: { id: 1 } };
    const WHOLE = { ...FLAT, currency: { code: 'JPY', decimalPlaces: 0 } };

    it('is charged only after the interest free period', () => {
      const { installments, interest } = estimate({ ...FLAT, graceOnInterestCharged: 1 });
      expect(installments[0]).toMatchObject({ principal: 100, interest: 0 });
      expect(installments.slice(1).every((row) => row.interest === 12)).toBe(true);
      expect(interest).toBe(132);
    });

    it('never goes below zero in the last installment', () => {
      const { installments, interest } = estimate(WHOLE, { principal: 100, rate: 10 });
      expect(interest).toBe(10);
      expect(installments.map((row) => row.interest)).toEqual([
        ...Array(10).fill(1),
        0,
        0
      ]);
    });

    it('never takes principal back when payments round to less than the interest', () => {
      const { installments } = estimate(
        { ...WHOLE, installmentAmountInMultiplesOf: 10 },
        { principal: 100, repayments: 100, rate: 10 }
      );
      expect(installments.every(({ principal, interest }) => principal >= 0 && interest >= 0)).toBe(true);
      expect(installments[0].balance).toBe(100);
      expect(installments.at(-1).balance).toBe(0);
    });
  });

  it('never asks for a down payment above the loan', () => {
    const product = {
      enableDownPayment: true,
      disbursedAmountPercentageForDownPayment: 90,
      installmentAmountInMultiplesOf: 1000
    };
    const { installments, total } = estimate(product, { principal: 1700 });
    expect(installments[0]).toMatchObject({ number: 0, principal: 1700, balance: 0 });
    expect(installments.slice(1).every((row) => row.total === 0)).toBe(true);
    expect(total).toBe(1700);
  });

  it('adds the fees of the down payment to it', () => {
    const product = {
      enableDownPayment: true,
      disbursedAmountPercentageForDownPayment: 20,
      charges: [
        charge(17, 1, 50),
        charge(17, 2, 10)
      ]
    };
    const { installments, fees, total } = estimate(product, { principal: 1000, rate: 0 });
    // 50, and 10% of the down payment of 200.
    expect(installments[0]).toMatchObject({ principal: 200, fees: 70, total: 270 });
    expect(fees).toBe(70);
    expect(total).toBe(1070);
    expect(estimate({ ...product, enableDownPayment: false }).fees).toBe(0);
  });

  it.each([
    0,
    1
  ])('schedules the whole loan when payments round finer than the currency (amortization %s)', (amortization) => {
    const { installments } = estimate(
      {
        currency: { code: 'XAF', decimalPlaces: 0, inMultiplesOf: 50 },
        installmentAmountInMultiplesOf: 1,
        enableDownPayment: true,
        disbursedAmountPercentageForDownPayment: 2.5,
        amortizationType: { id: amortization }
      },
      { principal: 1000, rate: 0 }
    );
    expect(installments.reduce((sum, { principal }) => sum + principal, 0)).toBe(1000);
  });

  it('rounds the loan to the multiple of its currency', () => {
    const currency = { code: 'XAF', decimalPlaces: 0, inMultiplesOf: 50 };
    const result = estimate({ currency }, { principal: 100025, rate: 0 });
    expect(result.principal).toBe(100000);
    expect(result.total).toBe(100000);
  });

  it('works without interest', () => {
    const result = estimate({}, { rate: 0 });
    expect(result.interest).toBe(0);
    expect(result.installments.every(({ total }) => total === 100)).toBe(true);
  });

  it('adds fees at the disbursement and with every installment, but no penalties or dated fees', () => {
    const result = estimate(
      {
        charges: [
          charge(1, 2, 1),
          charge(8, 1, 5),
          charge(2, 1, 1000),
          charge(9, 1, 1000, { penalty: true })
        ]
      },
      { rate: 0 }
    );
    expect(result.feesAtDisbursement).toBe(12);
    expect(result.installments[0].fees).toBe(5);
    expect(result.fees).toBe(72);
    expect(result.total).toBe(1272);
  });

  it('keeps percentage fees within their caps', () => {
    expect(estimate({ charges: [charge(1, 2, 1, { maxCap: 10 })] }).feesAtDisbursement).toBe(10);
    expect(estimate({ charges: [charge(1, 2, 1, { minCap: 20 })] }).feesAtDisbursement).toBe(20);
  });

  it('turns the rate of the product into a yearly rate', () => {
    expect(annualRate({ ...PRODUCT, interestRatePerPeriod: 2, annualInterestRate: 24 }, 3, 12)).toBe(36);
    expect(
      annualRate(
        { ...PRODUCT, interestRatePerPeriod: 0, annualInterestRate: 0, interestRateFrequencyType: { id: 2 } },
        1,
        12
      )
    ).toBe(12);
  });

  it.each([
    [
      6,
      20
    ],
    [
      12,
      10
    ],
    [
      24,
      5
    ]
  ])('charges a whole term rate once, also over %i repayments', (repayments, yearly) => {
    const product = {
      interestType: { id: 1 },
      interestRateFrequencyType: { id: 4 },
      interestRatePerPeriod: 10,
      annualInterestRate: 20,
      numberOfRepayments: 6
    };
    expect(annualRate({ ...PRODUCT, ...product }, 10, repayments)).toBeCloseTo(yearly, 8);
    expect(estimate(product, { principal: 1000, repayments, rate: 10 }).interest).toBe(100);
  });

  it.each([
    [
      'days',
      0,
      2
    ],
    [
      'weeks',
      1,
      2
    ],
    [
      'years',
      3,
      2
    ],
    [
      'half months',
      6,
      1
    ]
  ])('charges a whole term rate once when repayments are counted in %s', (_, frequency, repaymentEvery) => {
    const product = {
      interestType: { id: 1 },
      interestRateFrequencyType: { id: 4 },
      repaymentFrequencyType: { id: frequency },
      repaymentEvery
    };
    expect(estimate(product, { principal: 1000, repayments: 5, rate: 10 }).interest).toBe(100);
  });

  it('rounds halves to the even neighbour', () => {
    expect(
      [
        0.125,
        0.135,
        2.5,
        3.5
      ].map((value, index) => roundHalfEven(value, index < 2 ? 0.01 : 1))
    ).toEqual([
      0.12,
      0.14,
      2,
      4
    ]);
  });

  it('names the usual payment, or only the range when payments keep changing', () => {
    expect(usualPayment(estimate({ installmentAmountInMultiplesOf: 1 }))).toMatchObject({ usual: 107, isSteady: true });
    expect(usualPayment(estimate({ graceOnPrincipalPayment: 2 })).isSteady).toBe(false);
    const falling = usualPayment(estimate({ amortizationType: { id: 0 } }));
    expect(falling).toEqual({ usual: null, lowest: 101, highest: 112, isSteady: false });
  });
});
