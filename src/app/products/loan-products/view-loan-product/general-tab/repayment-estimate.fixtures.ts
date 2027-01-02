/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Schedules calculated by Fineract for loans paid out on 1 January 2027. The rows are principal, interest and
 * fees of the first four installments and the last one.
 */
export const FINERACT_SCHEDULES: {
  name: string;
  product: any;
  request: { principal: number; repayments: number; rate: number };
  dueDates: string[];
  interest: number;
  total: number;
  rows: number[][];
}[] = [
  {
    name: 'equal installments with fees, same rate every month',
    product: {
      currency: {
        code: 'USD',
        decimalPlaces: 2,
        inMultiplesOf: 1
      },
      installmentAmountInMultiplesOf: 1,
      repaymentEvery: 1,
      repaymentFrequencyType: {
        id: 2
      },
      interestRatePerPeriod: 12,
      interestRateFrequencyType: {
        id: 3
      },
      annualInterestRate: 12,
      amortizationType: {
        id: 1
      },
      interestType: {
        id: 0
      },
      interestCalculationPeriodType: {
        id: 1
      },
      daysInMonthType: {
        id: 30
      },
      daysInYearType: {
        id: 365
      },
      loanScheduleType: {
        code: 'CUMULATIVE'
      },
      charges: [
        {
          amount: 100,
          chargeTimeType: {
            id: 1
          },
          chargeCalculationType: {
            id: 1
          }
        },
        {
          amount: 5,
          chargeTimeType: {
            id: 8
          },
          chargeCalculationType: {
            id: 1
          }
        },
        {
          amount: 50,
          chargeTimeType: {
            id: 8
          },
          chargeCalculationType: {
            id: 1
          }
        }
      ]
    },
    request: {
      principal: 10000,
      repayments: 12,
      rate: 12
    },
    dueDates: [
      '2027-02-01',
      '2027-03-01',
      '2027-04-01',
      '2027-05-03',
      '2027-06-01',
      '2027-07-01',
      '2027-08-02',
      '2027-09-01',
      '2027-10-01',
      '2027-11-01',
      '2027-12-01',
      '2028-01-03'
    ],
    interest: 662.18,
    total: 11422.18,
    rows: [
      [
        788,
        100,
        55
      ],
      [
        795.88,
        92.12,
        55
      ],
      [
        803.84,
        84.16,
        55
      ],
      [
        811.88,
        76.12,
        55
      ],
      [
        885.33,
        8.85,
        55
      ]
    ]
  },
  {
    name: 'flat interest',
    product: {
      currency: {
        code: 'USD',
        decimalPlaces: 2,
        inMultiplesOf: 1
      },
      repaymentEvery: 1,
      repaymentFrequencyType: {
        id: 2
      },
      interestRatePerPeriod: 18,
      interestRateFrequencyType: {
        id: 3
      },
      annualInterestRate: 18,
      amortizationType: {
        id: 1
      },
      interestType: {
        id: 1
      },
      interestCalculationPeriodType: {
        id: 1
      },
      daysInMonthType: {
        id: 30
      },
      daysInYearType: {
        id: 365
      },
      loanScheduleType: {
        code: 'CUMULATIVE'
      },
      charges: []
    },
    request: {
      principal: 2000,
      repayments: 6,
      rate: 18
    },
    dueDates: [
      '2027-02-01',
      '2027-03-01',
      '2027-04-01',
      '2027-05-03',
      '2027-06-01',
      '2027-07-01'
    ],
    interest: 180,
    total: 2180,
    rows: [
      [
        333.33,
        30,
        0
      ],
      [
        333.33,
        30,
        0
      ],
      [
        333.33,
        30,
        0
      ],
      [
        333.33,
        30,
        0
      ],
      [
        333.35,
        30,
        0
      ]
    ]
  },
  {
    name: 'daily repayments that start later and carry interest over',
    product: {
      currency: {
        code: 'USD',
        decimalPlaces: 2,
        inMultiplesOf: 1
      },
      installmentAmountInMultiplesOf: 1,
      repaymentEvery: 1,
      repaymentFrequencyType: {
        id: 0
      },
      interestRatePerPeriod: 127,
      interestRateFrequencyType: {
        id: 3
      },
      annualInterestRate: 127,
      amortizationType: {
        id: 1
      },
      interestType: {
        id: 0
      },
      interestCalculationPeriodType: {
        id: 0
      },
      daysInMonthType: {
        id: 1
      },
      daysInYearType: {
        id: 1
      },
      loanScheduleType: {
        code: 'CUMULATIVE'
      },
      minimumDaysBetweenDisbursalAndFirstRepayment: 5,
      charges: [
        {
          amount: 100,
          chargeTimeType: {
            id: 1
          },
          chargeCalculationType: {
            id: 1
          }
        }
      ]
    },
    request: {
      principal: 8500,
      repayments: 100,
      rate: 127
    },
    dueDates: [
      '2027-01-06',
      '2027-01-07',
      '2027-01-08',
      '2027-01-11',
      '2027-01-12',
      '2027-01-13',
      '2027-01-14',
      '2027-01-15',
      '2027-01-18',
      '2027-01-19',
      '2027-01-20',
      '2027-01-21',
      '2027-01-22',
      '2027-01-25',
      '2027-01-26',
      '2027-01-27',
      '2027-01-28',
      '2027-01-29',
      '2027-02-01',
      '2027-02-02',
      '2027-02-03',
      '2027-02-04',
      '2027-02-05',
      '2027-02-08',
      '2027-02-09',
      '2027-02-10',
      '2027-02-11',
      '2027-02-12',
      '2027-02-15',
      '2027-02-16',
      '2027-02-17',
      '2027-02-18',
      '2027-02-19',
      '2027-02-22',
      '2027-02-23',
      '2027-02-24',
      '2027-02-25',
      '2027-02-26',
      '2027-03-01',
      '2027-03-02',
      '2027-03-03',
      '2027-03-04',
      '2027-03-05',
      '2027-03-08',
      '2027-03-09',
      '2027-03-10',
      '2027-03-11',
      '2027-03-12',
      '2027-03-15',
      '2027-03-16',
      '2027-03-17',
      '2027-03-18',
      '2027-03-19',
      '2027-03-22',
      '2027-03-23',
      '2027-03-24',
      '2027-03-25',
      '2027-03-26',
      '2027-03-29',
      '2027-03-30',
      '2027-03-31',
      '2027-04-01',
      '2027-04-02',
      '2027-04-05',
      '2027-04-06',
      '2027-04-07',
      '2027-04-08',
      '2027-04-09',
      '2027-04-12',
      '2027-04-13',
      '2027-04-14',
      '2027-04-15',
      '2027-04-16',
      '2027-04-19',
      '2027-04-20',
      '2027-04-21',
      '2027-04-22',
      '2027-04-23',
      '2027-04-26',
      '2027-04-27',
      '2027-04-28',
      '2027-04-29',
      '2027-04-30',
      '2027-05-03',
      '2027-05-04',
      '2027-05-05',
      '2027-05-06',
      '2027-05-07',
      '2027-05-10',
      '2027-05-11',
      '2027-05-12',
      '2027-05-13',
      '2027-05-14',
      '2027-05-17',
      '2027-05-18',
      '2027-05-19',
      '2027-05-20',
      '2027-05-21',
      '2027-05-24',
      '2027-05-25'
    ],
    interest: 2615.81,
    total: 11215.81,
    rows: [
      [
        0,
        101,
        0
      ],
      [
        24.54,
        76.46,
        0
      ],
      [
        71.51,
        29.49,
        0
      ],
      [
        13.28,
        87.72,
        0
      ],
      [
        1112.94,
        3.87,
        0
      ]
    ]
  },
  {
    name: 'a progressive loan with a down payment',
    product: {
      currency: {
        code: 'USD',
        decimalPlaces: 2,
        inMultiplesOf: 1
      },
      installmentAmountInMultiplesOf: 10,
      repaymentEvery: 1,
      repaymentFrequencyType: {
        id: 2
      },
      interestRatePerPeriod: 6,
      interestRateFrequencyType: {
        id: 2
      },
      annualInterestRate: 72,
      amortizationType: {
        id: 1
      },
      interestType: {
        id: 0
      },
      interestCalculationPeriodType: {
        id: 1
      },
      daysInMonthType: {
        id: 30
      },
      daysInYearType: {
        id: 360
      },
      loanScheduleType: {
        code: 'PROGRESSIVE'
      },
      graceOnInterestCharged: 1,
      enableDownPayment: true,
      disbursedAmountPercentageForDownPayment: 35,
      minimumDaysBetweenDisbursalAndFirstRepayment: 5,
      charges: []
    },
    request: {
      principal: 50000,
      repayments: 12,
      rate: 6
    },
    dueDates: [
      '2027-02-01',
      '2027-03-01',
      '2027-04-01',
      '2027-05-03',
      '2027-06-01',
      '2027-07-01',
      '2027-08-02',
      '2027-09-01',
      '2027-10-01',
      '2027-11-01',
      '2027-12-01',
      '2028-01-03'
    ],
    interest: 14000.99,
    total: 64000.99,
    rows: [
      [
        17500,
        0,
        0
      ],
      [
        1930,
        1950,
        0
      ],
      [
        2045.8,
        1834.2,
        0
      ],
      [
        2168.55,
        1711.45,
        0
      ],
      [
        3604.71,
        216.28,
        0
      ]
    ]
  },
  {
    name: 'a progressive loan with daily interest',
    product: {
      currency: {
        code: 'USD',
        decimalPlaces: 2,
        inMultiplesOf: 1
      },
      installmentAmountInMultiplesOf: 1,
      repaymentEvery: 1,
      repaymentFrequencyType: {
        id: 2
      },
      interestRatePerPeriod: 10,
      interestRateFrequencyType: {
        id: 3
      },
      annualInterestRate: 10,
      amortizationType: {
        id: 1
      },
      interestType: {
        id: 0
      },
      interestCalculationPeriodType: {
        id: 0
      },
      daysInMonthType: {
        id: 1
      },
      daysInYearType: {
        id: 1
      },
      loanScheduleType: {
        code: 'PROGRESSIVE'
      },
      charges: []
    },
    request: {
      principal: 10000,
      repayments: 12,
      rate: 10
    },
    dueDates: [
      '2027-02-01',
      '2027-03-01',
      '2027-04-01',
      '2027-05-03',
      '2027-06-01',
      '2027-07-01',
      '2027-08-02',
      '2027-09-01',
      '2027-10-01',
      '2027-11-01',
      '2027-12-01',
      '2028-01-03'
    ],
    interest: 548.82,
    total: 10548.82,
    rows: [
      [
        794.07,
        84.93,
        0
      ],
      [
        808.38,
        70.62,
        0
      ],
      [
        807.68,
        71.32,
        0
      ],
      [
        812.46,
        66.54,
        0
      ],
      [
        871.94,
        7.88,
        0
      ]
    ]
  },
  {
    name: 'a progressive loan saved with equal principal',
    product: {
      currency: {
        code: 'INR',
        decimalPlaces: 2,
        inMultiplesOf: 1
      },
      installmentAmountInMultiplesOf: 10,
      repaymentEvery: 1,
      repaymentFrequencyType: {
        id: 2
      },
      interestRatePerPeriod: 8,
      interestRateFrequencyType: {
        id: 2
      },
      annualInterestRate: 96,
      amortizationType: {
        id: 0
      },
      interestType: {
        id: 0
      },
      interestCalculationPeriodType: {
        id: 1
      },
      daysInMonthType: {
        id: 1
      },
      daysInYearType: {
        id: 365
      },
      loanScheduleType: {
        code: 'PROGRESSIVE'
      },
      enableDownPayment: true,
      disbursedAmountPercentageForDownPayment: 35,
      minimumDaysBetweenDisbursalAndFirstRepayment: 5,
      charges: [
        {
          amount: 1,
          chargeTimeType: {
            id: 1
          },
          chargeCalculationType: {
            id: 1
          }
        }
      ]
    },
    request: {
      principal: 280000,
      repayments: 12,
      rate: 8
    },
    dueDates: [
      '2027-02-01',
      '2027-03-01',
      '2027-04-01',
      '2027-05-03',
      '2027-06-01',
      '2027-07-01',
      '2027-08-02',
      '2027-09-01',
      '2027-10-01',
      '2027-11-01',
      '2027-12-01',
      '2028-01-03'
    ],
    interest: 107809.33,
    total: 387810.33,
    rows: [
      [
        98000,
        0,
        0
      ],
      [
        9590,
        14560,
        0
      ],
      [
        10357.2,
        13792.8,
        0
      ],
      [
        11185.78,
        12964.22,
        0
      ],
      [
        22369.75,
        1789.58,
        0
      ]
    ]
  },
  {
    name: 'daily interest in equal installments',
    product: {
      currency: {
        code: 'INR',
        decimalPlaces: 0,
        inMultiplesOf: 0
      },
      installmentAmountInMultiplesOf: 1,
      repaymentEvery: 1,
      repaymentFrequencyType: {
        id: 2
      },
      interestRatePerPeriod: 12,
      interestRateFrequencyType: {
        id: 2
      },
      annualInterestRate: 144,
      amortizationType: {
        id: 1
      },
      interestType: {
        id: 0
      },
      interestCalculationPeriodType: {
        id: 0
      },
      daysInMonthType: {
        id: 1
      },
      daysInYearType: {
        id: 1
      },
      loanScheduleType: {
        code: 'CUMULATIVE'
      },
      charges: []
    },
    request: {
      principal: 10000,
      repayments: 12,
      rate: 12
    },
    dueDates: [
      '2027-02-01',
      '2027-03-01',
      '2027-04-01',
      '2027-05-03',
      '2027-06-01',
      '2027-07-01',
      '2027-08-02',
      '2027-09-01',
      '2027-10-01',
      '2027-11-01',
      '2027-12-01',
      '2028-01-03'
    ],
    interest: 9455,
    total: 19455,
    rows: [
      [
        379,
        1223,
        0
      ],
      [
        539,
        1063,
        0
      ],
      [
        491,
        1111,
        0
      ],
      [
        517,
        1085,
        0
      ],
      [
        1622,
        211,
        0
      ]
    ]
  },
  {
    name: 'weekly repayments',
    product: {
      currency: {
        code: 'USD',
        decimalPlaces: 2,
        inMultiplesOf: 0
      },
      installmentAmountInMultiplesOf: 1,
      repaymentEvery: 1,
      repaymentFrequencyType: {
        id: 1
      },
      interestRatePerPeriod: 22,
      interestRateFrequencyType: {
        id: 3
      },
      annualInterestRate: 22,
      amortizationType: {
        id: 1
      },
      interestType: {
        id: 0
      },
      interestCalculationPeriodType: {
        id: 1
      },
      daysInMonthType: {
        id: 1
      },
      daysInYearType: {
        id: 1
      },
      loanScheduleType: {
        code: 'CUMULATIVE'
      },
      charges: [
        {
          amount: 1.5,
          chargeTimeType: {
            id: 1
          },
          chargeCalculationType: {
            id: 2
          }
        }
      ]
    },
    request: {
      principal: 2000,
      repayments: 12,
      rate: 22
    },
    dueDates: [
      '2027-01-08',
      '2027-01-15',
      '2027-01-22',
      '2027-01-29',
      '2027-02-05',
      '2027-02-12',
      '2027-02-19',
      '2027-02-26',
      '2027-03-05',
      '2027-03-12',
      '2027-03-19',
      '2027-03-26'
    ],
    interest: 55.5,
    total: 2085.5,
    rows: [
      [
        162.54,
        8.46,
        0
      ],
      [
        163.23,
        7.77,
        0
      ],
      [
        163.92,
        7.08,
        0
      ],
      [
        164.61,
        6.39,
        0
      ],
      [
        173.76,
        0.74,
        0
      ]
    ]
  },
  {
    name: 'amounts in multiples of the currency',
    product: {
      currency: {
        code: 'USD',
        decimalPlaces: 0,
        inMultiplesOf: 50
      },
      installmentAmountInMultiplesOf: 1000,
      repaymentEvery: 1,
      repaymentFrequencyType: {
        id: 2
      },
      interestRatePerPeriod: 28,
      interestRateFrequencyType: {
        id: 3
      },
      annualInterestRate: 28,
      amortizationType: {
        id: 1
      },
      interestType: {
        id: 0
      },
      interestCalculationPeriodType: {
        id: 0
      },
      daysInMonthType: {
        id: 1
      },
      daysInYearType: {
        id: 1
      },
      loanScheduleType: {
        code: 'CUMULATIVE'
      },
      charges: []
    },
    request: {
      principal: 100000,
      repayments: 12,
      rate: 28
    },
    dueDates: [
      '2027-02-01',
      '2027-03-01',
      '2027-04-01',
      '2027-05-03',
      '2027-06-01',
      '2027-07-01',
      '2027-08-02',
      '2027-09-01',
      '2027-10-01',
      '2027-11-01',
      '2027-12-01',
      '2028-01-03'
    ],
    interest: 15300,
    total: 115300,
    rows: [
      [
        7600,
        2400,
        0
      ],
      [
        8000,
        2000,
        0
      ],
      [
        8000,
        2000,
        0
      ],
      [
        8100,
        1900,
        0
      ],
      [
        5150,
        150,
        0
      ]
    ]
  }
];
