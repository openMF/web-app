/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from '@jest/globals';

import {
  FixedDepositAccount,
  axisTicks,
  balanceOn,
  daysBetween,
  depositGrowth,
  depositStage,
  depositStart,
  interestShare,
  nextStep
} from './deposit-growth';

const DEPOSIT = { withdrawal: false };
const TODAY = new Date(2026, 11, 31);

function account(changes: Partial<FixedDepositAccount> = {}): FixedDepositAccount {
  return {
    id: 21,
    status: { value: 'Active', active: true },
    timeline: { submittedOnDate: [
        2026,
        7,
        20
      ], activatedOnDate: [
        2026,
        7,
        22
      ] },
    currency: { code: 'USD' },
    depositAmount: 5000,
    maturityAmount: 5256.32,
    maturityDate: [
      2027,
      7,
      22
    ],
    summary: { accountBalance: 5119.73, totalInterestPosted: 119.73 },
    transactions: [
      { id: 6253, date: [
          2026,
          12,
          31
        ], runningBalance: 5119.73, transactionType: DEPOSIT },
      { id: 57, date: [
          2026,
          8,
          1
        ], runningBalance: 5013.7, transactionType: DEPOSIT },
      { id: 95, date: [
          2026,
          7,
          31
        ], runningBalance: 5006.85, transactionType: DEPOSIT },
      { id: 50, date: [
          2026,
          7,
          22
        ], runningBalance: 5000, transactionType: DEPOSIT }
    ],
    ...changes
  };
}

describe('depositStage', () => {
  it.each([
    [
      { submittedAndPendingApproval: true },
      'pending',
      'Approve'
    ],
    [
      { approved: true },
      'approved',
      'Activate'
    ],
    [
      { active: true },
      'active',
      undefined
    ],
    [
      { matured: true },
      'matured',
      'Close'
    ],
    [
      { closed: true },
      'closed',
      undefined
    ],
    [
      { closed: true, prematureClosed: true },
      'closedEarly',
      undefined
    ],
    [
      { closed: true, rejected: true },
      'stopped',
      undefined
    ],
    [
      { closed: true, withdrawnByApplicant: true },
      'stopped',
      undefined
    ],
    [
      {},
      'stopped',
      undefined
    ]
  ])('reads %j as %s', (flags, stage, action) => {
    expect(depositStage({ value: '', ...flags })).toBe(stage);
    expect(nextStep(depositStage({ value: '', ...flags }))?.name).toBe(action);
  });
});

describe('interestShare', () => {
  it('compares the posted interest with all the interest expected', () => {
    expect(interestShare(account())).toBeCloseTo(119.73 / 256.32, 5);
  });

  it('never goes over the whole', () => {
    expect(interestShare(account({ summary: { totalInterestPosted: 999 } }))).toBe(1);
  });

  it('is unknown when no interest is expected', () => {
    expect(interestShare(account({ maturityAmount: 5000 }))).toBeNull();
    expect(interestShare(account({ maturityAmount: undefined }))).toBeNull();
  });
});

describe('depositGrowth', () => {
  it('orders the balances by date and not by transaction id', () => {
    expect(depositGrowth(account(), TODAY).actual).toEqual([
      { day: 0, balance: 5000 },
      { day: 9, balance: 5006.85 },
      { day: 10, balance: 5013.7 },
      { day: 162, balance: 5119.73 }
    ]);
  });

  it('expects an active deposit to grow from today to the maturity amount', () => {
    const growth = depositGrowth(account(), new Date(2027, 0, 5));

    expect(growth.knownUntil).toBe(167);
    expect(growth.expected).toEqual({ from: { day: 167, balance: 5119.73 }, to: { day: 365, balance: 5256.32 } });
  });

  it('keeps the last balance of a day and skips reversed and accrual transactions', () => {
    const growth = depositGrowth(
      account({
        transactions: [
          { id: 3, date: [
              2026,
              7,
              22
            ], runningBalance: 4990 },
          { id: 1, date: [
              2026,
              7,
              22
            ], runningBalance: 5000 },
          { id: 4, date: [
              2026,
              7,
              25
            ], runningBalance: 1, reversed: true },
          { id: 5, date: [
              2026,
              7,
              26
            ], runningBalance: 2, transactionType: { accrual: true } }
        ]
      }),
      TODAY
    );

    expect(growth.actual).toEqual([{ day: 0, balance: 4990 }]);
  });

  it('expects nothing more once the maturity date has passed', () => {
    const late = depositGrowth(account(), new Date(2027, 8, 1));
    expect(late.expected).toBeNull();
    expect(late.knownUntil).toBe(365);

    const matured = depositGrowth(account({ status: { value: 'Matured', matured: true } }), new Date(2027, 8, 1));
    expect(matured.expected).toBeNull();
  });

  it('draws only the plan before the deposit is made', () => {
    const growth = depositGrowth(
      account({
        status: { value: 'Approved', approved: true },
        timeline: { submittedOnDate: [
            2026,
            7,
            20
          ], approvedOnDate: [
            2026,
            8,
            5
          ] },
        maturityDate: [
          2027,
          7,
          20
        ],
        transactions: undefined
      }),
      TODAY
    );

    expect(growth.start).toEqual(new Date(2026, 6, 20));
    expect(growth.actual).toEqual([]);
    expect(growth.knownUntil).toBeNull();
    expect(growth.expected).toEqual({ from: { day: 0, balance: 5000 }, to: { day: 365, balance: 5256.32 } });
  });

  it('gives no estimate when the interest is moved to the linked savings account', () => {
    const growth = depositGrowth(account({ transferInterestToSavings: true }), new Date(2027, 0, 5));

    expect(growth.expected).toBeNull();
    expect(growth.knownUntil).toBe(167);
    expect(growth.lastDay).toBe(167);

    const planned = account({
      status: { value: 'Approved', approved: true },
      transactions: undefined,
      transferInterestToSavings: true
    });
    expect(depositGrowth(planned, TODAY)).toBeNull();

    const madeToday = account({ transferInterestToSavings: true, transactions: account().transactions.slice(-1) });
    expect(depositGrowth(madeToday, depositStart(madeToday))).toBeNull();
  });

  it('leaves the payout of a closed deposit out of the line', () => {
    const growth = depositGrowth(
      account({
        status: { value: 'Closed', closed: true },
        timeline: { activatedOnDate: [
            2026,
            7,
            22
          ], closedOnDate: [
            2026,
            8,
            1
          ] },
        maturityDate: [
          2026,
          8,
          1
        ],
        transactions: [
          { id: 4, date: [
              2026,
              8,
              1
            ], runningBalance: 0, transactionType: { withdrawal: true } },
          { id: 3, date: [
              2026,
              8,
              1
            ], runningBalance: 5013.7, transactionType: DEPOSIT },
          { id: 1, date: [
              2026,
              7,
              22
            ], runningBalance: 5000, transactionType: DEPOSIT }
        ]
      }),
      TODAY
    );

    expect(growth.actual.at(-1)).toEqual({ day: 10, balance: 5013.7 });
  });

  it('draws nothing without a stretch of time', () => {
    expect(depositGrowth(account({ maturityDate: undefined }), TODAY)).toBeNull();
    expect(depositGrowth(account({ status: { value: 'Rejected', closed: true, rejected: true } }), TODAY)).toBeNull();
    expect(depositGrowth(account({ transactions: [] }), TODAY)).toBeNull();
    expect(
      depositGrowth(
        account({
          status: { value: 'Premature Closed', prematureClosed: true },
          timeline: { activatedOnDate: [
              2026,
              7,
              22
            ], closedOnDate: [
              2026,
              7,
              22
            ] },
          maturityDate: [
            2026,
            7,
            22
          ]
        }),
        TODAY
      )
    ).not.toBeNull();
  });
});

describe('balanceOn', () => {
  const growth = depositGrowth(account(), TODAY);

  it('gives the known balance up to today', () => {
    expect(balanceOn(growth, 9)).toEqual({ balance: 5006.85, isExpected: false });
    expect(balanceOn(growth, 100)).toEqual({ balance: 5013.7, isExpected: false });
    expect(balanceOn(growth, 162)).toEqual({ balance: 5119.73, isExpected: false });
  });

  it('gives an expected balance after today that ends at the maturity amount', () => {
    const halfway = balanceOn(growth, 263);
    expect(halfway.isExpected).toBe(true);
    expect(halfway.balance).toBeGreaterThan(5119.73);
    expect(halfway.balance).toBeLessThan((5119.73 + 5256.32) / 2);
    expect(balanceOn(growth, 365).balance).toBeCloseTo(5256.32, 6);
  });
});

describe('axisTicks', () => {
  it('surrounds the values with round ones', () => {
    expect(
      axisTicks([
        5000,
        5256.32
      ])
    ).toEqual([
      5000,
      5100,
      5200,
      5300
    ]);
  });

  it('copes with tiny and missing differences', () => {
    expect(
      axisTicks([
        100,
        100.02
      ])
    ).toEqual([
      100,
      100.01,
      100.02
    ]);
    const flat = axisTicks([5000]);
    expect(flat.length).toBeGreaterThan(1);
    expect(flat[0]).toBeLessThanOrEqual(5000);
    expect(flat.at(-1)).toBeGreaterThanOrEqual(5000);
  });
});

describe('daysBetween', () => {
  it('counts calendar days in both directions', () => {
    expect(daysBetween(new Date(2026, 2, 1), new Date(2026, 3, 1))).toBe(31);
    expect(daysBetween(new Date(2026, 3, 1), new Date(2026, 2, 1))).toBe(-31);
  });
});
