/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { SavingsAccountTransaction } from 'app/savings/models/savings-account-transaction.model';
import {
  MonthRow,
  StatementOptions,
  axisTicks,
  balanceBefore,
  buildStatement,
  dailyBalances,
  flowOf
} from './statement';

const TYPES: Record<string, object> = {
  deposit: { id: 1, deposit: true },
  withdrawal: { id: 2, withdrawal: true },
  interest: { id: 3, interestPosting: true },
  waive: { id: 6 },
  accrual: { id: 10, accrual: true },
  writtenOff: { id: 16, writtenoff: true },
  escheat: { id: 19 },
  hold: { id: 20, amountHold: true },
  release: { id: 21, amountRelease: true }
};

function transaction(
  id: number,
  date: string,
  type: string,
  amount: number,
  runningBalance: number,
  other: Partial<SavingsAccountTransaction> = {}
): SavingsAccountTransaction {
  return {
    id,
    date: date.split('-').map(Number),
    transactionType: TYPES[type],
    amount,
    runningBalance,
    reversed: false,
    ...other
  } as SavingsAccountTransaction;
}

const options: StatementOptions = {
  sortOrder: 'desc',
  continuesBefore: false,
  continuesAfter: false,
  isFiltered: false
};

/** Newest first, as Fineract sends them. */
const transactions = [
  transaction(6, '2026-03-02', 'hold', 50, 130),
  transaction(5, '2026-02-20', 'interest', 5, 0, { reversed: true }),
  transaction(4, '2026-02-20', 'withdrawal', 70, 130),
  transaction(3, '2026-02-20', 'deposit', 100, 200),
  transaction(1, '2026-01-10', 'deposit', 100, 100)
];

const months = (rows: ReturnType<typeof buildStatement>) => rows.filter((row): row is MonthRow => row.kind === 'month');

describe('savings statement', () => {
  describe('flowOf', () => {
    it.each([
      [
        'deposit',
        'in'
      ],
      [
        'interest',
        'in'
      ],
      [
        'withdrawal',
        'out'
      ],
      [
        'waive',
        'none'
      ],
      [
        'accrual',
        'none'
      ],
      [
        'hold',
        'none'
      ],
      [
        'release',
        'none'
      ]
    ])('says a %s moves money %s', (type, flow) => {
      expect(flowOf(transaction(1, '2026-01-01', type, 10, 10))).toBe(flow);
    });

    it('follows the entry type when the transaction type does not say', () => {
      expect(flowOf(transaction(1, '2026-01-01', 'writtenOff', 10, 0, { entryType: 'DEBIT' }))).toBe('out');
    });

    it('does not count an escheat as money out although Fineract calls it a debit', () => {
      const escheat = transaction(1, '2026-01-01', 'escheat', 10, 100, { entryType: 'DEBIT' });

      expect(flowOf(escheat)).toBe('none');
      expect(balanceBefore(escheat)).toBeNull();
    });

    it('does not count a hold as money out although Fineract calls it a debit', () => {
      expect(flowOf(transaction(1, '2026-01-01', 'hold', 10, 100, { entryType: 'DEBIT' }))).toBe('none');
    });
  });

  describe('balanceBefore', () => {
    it('takes the transaction back out of the balance', () => {
      expect(balanceBefore(transaction(1, '2026-01-01', 'deposit', 0.1, 0.3))).toBe(0.2);
      expect(balanceBefore(transaction(1, '2026-01-01', 'withdrawal', 70, 130))).toBe(200);
    });

    it('is not known for a reversed transaction and not needed for one that leaves the balance alone', () => {
      expect(balanceBefore(transactions[1])).toBeNull();
      expect(balanceBefore(transactions[0])).toBeNull();
    });
  });

  describe('buildStatement', () => {
    it('puts a heading before the transactions of each month', () => {
      const rows = buildStatement(transactions, options);

      expect(rows.map((row) => (row.kind === 'month' ? row.date.getMonth() + 1 : `#${row.transaction.id}`))).toEqual([
        3,
        '#6',
        2,
        '#5',
        '#4',
        '#3',
        1,
        '#1'
      ]);
    });

    it('adds up the months without reversed transactions and holds', () => {
      expect(months(buildStatement(transactions, options))).toEqual([
        expect.objectContaining({ totals: { in: 0, out: 0 }, closingBalance: 130 }),
        expect.objectContaining({ totals: { in: 100, out: 70 }, closingBalance: 130 }),
        expect.objectContaining({ totals: { in: 100, out: 0 }, closingBalance: 100 })
      ]);
    });

    it('finds the same closing balances with the oldest transactions first', () => {
      const rows = buildStatement([...transactions].reverse(), { ...options, sortOrder: 'asc' });

      expect(months(rows).map(({ closingBalance }) => closingBalance)).toEqual([
        100,
        130,
        130
      ]);
    });

    it('gives no totals for a month that goes on on another page', () => {
      const rows = buildStatement(transactions, { ...options, continuesBefore: true, continuesAfter: true });

      expect(months(rows).map(({ totals }) => totals === null)).toEqual([
        true,
        false,
        true
      ]);
      expect(months(rows).map(({ closingBalance }) => closingBalance)).toEqual([
        null,
        130,
        null
      ]);
    });

    it('gives no closing balance when a filter leaves transactions out', () => {
      const rows = buildStatement(transactions, { ...options, isFiltered: true });

      expect(months(rows).every(({ closingBalance }) => closingBalance === null)).toBe(true);
      expect(months(rows)[1].totals).toEqual({ in: 100, out: 70 });
    });

    it('marks the first transaction of each day', () => {
      const rows = buildStatement(transactions, options);

      expect(rows.flatMap((row) => (row.kind === 'transaction' ? [row.startsDay] : []))).toEqual([
        true,
        true,
        false,
        false,
        true
      ]);
    });

    it('is empty without transactions', () => {
      expect(buildStatement([], options)).toEqual([]);
    });
  });

  describe('dailyBalances', () => {
    it('gives the last balance of each day, oldest first', () => {
      expect(dailyBalances(transactions, options)).toEqual([
        { date: new Date(2026, 0, 10), balance: 100, in: 100, out: 0, transactionIds: [1] },
        { date: new Date(2026, 1, 20), balance: 130, in: 100, out: 70, transactionIds: [
            3,
            4
          ] },
        { date: new Date(2026, 2, 2), balance: 130, in: 0, out: 0, transactionIds: [6] }
      ]);
      expect(dailyBalances([...transactions].reverse(), { ...options, sortOrder: 'asc' })).toEqual(
        dailyBalances(transactions, options)
      );
    });

    it.each([
      'asc',
      'desc'
    ] as const)('does not guess the days that go on on another page, sorted %s', (sortOrder) => {
      const listed = sortOrder === 'asc' ? [...transactions].reverse() : transactions;
      const balances = (olderOnOtherPage: boolean, newerOnOtherPage: boolean) =>
        dailyBalances(listed, {
          sortOrder,
          continuesBefore: sortOrder === 'asc' ? olderOnOtherPage : newerOnOtherPage,
          continuesAfter: sortOrder === 'asc' ? newerOnOtherPage : olderOnOtherPage
        }).map((day) => [
          day.balance,
          day.in,
          day.out
        ]);

      expect(balances(true, false)).toEqual([
        [
          100,
          0,
          0
        ],
        [
          130,
          100,
          70
        ],
        [
          130,
          0,
          0
        ]
      ]);
      expect(balances(false, true)).toEqual([
        [
          100,
          100,
          0
        ],
        [
          130,
          100,
          70
        ]
      ]);
    });

    it('keeps the other days when the transaction at the end of the page is reversed', () => {
      const page = [
        transaction(7, '2026-03-05', 'deposit', 5, 0, { reversed: true }),
        ...transactions
      ];

      expect(dailyBalances(page, { ...options, continuesBefore: true })).toHaveLength(3);
    });

    it('is empty without transactions', () => {
      expect(dailyBalances([], { ...options, continuesBefore: true, continuesAfter: true })).toEqual([]);
    });
  });

  describe('with accruals whose balance leaves out the posted interest', () => {
    const accruals = [
      transaction(5, '2026-03-01', 'accrual', 1, 1000),
      transaction(4, '2026-02-02', 'accrual', 1, 1000),
      transaction(3, '2026-02-01', 'accrual', 1, 1000),
      transaction(2, '2026-02-01', 'interest', 5, 1005),
      transaction(1, '2026-01-10', 'deposit', 1000, 1000)
    ];

    it('closes the months with the last balance that a transaction changed', () => {
      const closing = (rows: ReturnType<typeof buildStatement>) =>
        months(rows).map(({ closingBalance }) => closingBalance);

      expect(closing(buildStatement(accruals, options))).toEqual([
        1005,
        1005,
        1000
      ]);
      expect(closing(buildStatement([...accruals].reverse(), { ...options, sortOrder: 'asc' }))).toEqual([
        1000,
        1005,
        1005
      ]);
    });

    it('shows no drop on the days with only accruals', () => {
      expect(dailyBalances(accruals, options).map(({ balance }) => balance)).toEqual([
        1000,
        1005,
        1005,
        1005
      ]);
    });

    it('uses the balance of the accruals when there is nothing else', () => {
      const onlyAccruals = accruals.slice(0, 2);

      expect(months(buildStatement(onlyAccruals, options)).map(({ closingBalance }) => closingBalance)).toEqual([
        1000,
        1000
      ]);
      expect(dailyBalances(onlyAccruals, options).map(({ balance }) => balance)).toEqual([
        1000,
        1000
      ]);
    });
  });

  describe('axisTicks', () => {
    it('uses round steps from zero past the highest balance', () => {
      expect(
        axisTicks([
          100,
          2300
        ])
      ).toEqual([
        0,
        1000,
        2000,
        3000
      ]);
    });

    it('goes below zero for an overdraft', () => {
      const ticks = axisTicks([
        -150,
        400
      ]);

      expect(ticks[0]).toBeLessThanOrEqual(-150);
      expect(ticks).toContain(0);
      expect(ticks.at(-1)).toBeGreaterThanOrEqual(400);
    });

    it('has one tick when the balance was always zero', () => {
      expect(
        axisTicks([
          0,
          0
        ])
      ).toEqual([0]);
    });
  });
});
