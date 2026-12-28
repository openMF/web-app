/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { LoanAtDate, compareLoanBalances } from './loan-at-date.model';

describe('compareLoanBalances', () => {
  // As returned by Fineract for a loan with a fee of 15 and an unpaid first installment.
  const atDate: LoanAtDate = {
    id: 2,
    principal: { principalOutstanding: 300 },
    interest: { interestOutstanding: 12.08 },
    fee: { feeChargesOutstanding: 15 },
    penalty: { penaltyChargesOutstanding: 0 },
    total: { totalOutstanding: 327.08 },
    arrears: { totalOverdue: 119.03, overDueSince: '2026-12-01' }
  };
  const summary = {
    principalOutstanding: 202,
    interestOutstanding: 6.08,
    feeChargesOutstanding: 0,
    penaltyChargesOutstanding: 5,
    totalOutstanding: 213.08,
    totalOverdue: 0
  };

  const pairs = (rows: ReturnType<typeof compareLoanBalances>) =>
    rows.map(({ label, onDate, today }) => [
      label,
      onDate,
      today
    ]);

  it('puts each figure of the date next to the one of today', () => {
    expect(pairs(compareLoanBalances(atDate, summary))).toEqual([
      [
        'Principal',
        300,
        202
      ],
      [
        'Interest',
        12.08,
        6.08
      ],
      [
        'Fees',
        15,
        0
      ],
      [
        'Penalties',
        0,
        5
      ],
      [
        'Total Outstanding',
        327.08,
        213.08
      ],
      [
        'In Arrears',
        119.03,
        0
      ],
      [
        'Arrears Since',
        '2026-12-01',
        null
      ]
    ]);
  });

  it('leaves a figure Fineract did not send empty instead of showing zero', () => {
    const rows = compareLoanBalances({ id: 2, principal: null }, null);

    expect(rows.every((row) => row.onDate === null && row.today === null)).toBe(true);
  });
});
