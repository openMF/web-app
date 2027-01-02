/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import {
  AllocationRules,
  Installment,
  allocationRules,
  planRepayment,
  readInstallments,
  roundMoney,
  settlesInOrder,
  withoutPenalties
} from './repayment-plan';

const toDate = ([
  year,
  month,
  day
]: number[]) => new Date(year, month - 1, day);

/** Three monthly installments of 100 principal, 10 interest, 5 fees and 2 penalties each. */
function installments(): Installment[] {
  return [
    1,
    2,
    3
  ].map((number) => ({
    number,
    fromDate: new Date(2026, number - 1, 10),
    dueDate: new Date(2026, number, 10),
    total: 117,
    owed: { penalty: 2, fee: 5, interest: 10, principal: 100 }
  }));
}

function advancedLoan(processing = 'HORIZONTAL'): any {
  return {
    transactionProcessingStrategyCode: 'advanced-payment-allocation-strategy',
    loanScheduleProcessingType: { code: processing }
  };
}

function allocation(rules: string[], futureRule = 'NEXT_INSTALLMENT', transactionType = 'DEFAULT'): any {
  return {
    transactionType,
    futureInstallmentAllocationRule: futureRule,
    paymentAllocationOrder: rules.map((paymentAllocationRule, index) => ({ paymentAllocationRule, order: index + 1 }))
  };
}

const PRINCIPAL_FIRST = [
  'PAST_DUE',
  'DUE',
  'IN_ADVANCE'
].flatMap((timing) => [
    'PRINCIPAL',
    'INTEREST',
    'FEE',
    'PENALTY'
  ].map((part) => `${timing}_${part}`));

describe('allocationRules', () => {
  it('reads the fixed order of a standard strategy', () => {
    const rules = allocationRules({ transactionProcessingStrategyCode: 'mifos-standard-strategy' });

    expect(rules.steps.slice(0, 4).map((step) => step.part)).toEqual([
      'penalty',
      'fee',
      'interest',
      'principal'
    ]);
    expect(settlesInOrder(rules)).toBe(true);
  });

  it('knows no order for strategies with rules of their own', () => {
    expect(allocationRules({ transactionProcessingStrategyCode: 'creocore-strategy' })).toBeNull();
    expect(allocationRules(null)).toBeNull();
  });

  it('prefers the order for repayments over the default one', () => {
    const rules = allocationRules(advancedLoan(), [
      allocation(PRINCIPAL_FIRST),
      allocation(['DUE_FEE'], 'LAST_INSTALLMENT', 'REPAYMENT')
    ]);

    expect(rules.steps).toEqual([{ timing: 'due', part: 'fee' }]);
    expect(rules.futureRule).toBe('LAST_INSTALLMENT');
  });

  it('knows no order when the product has none or one it cannot read', () => {
    expect(allocationRules(advancedLoan(), null)).toBeNull();
    expect(allocationRules(advancedLoan(), [allocation(PRINCIPAL_FIRST, 'REAMORTIZATION')])).toBeNull();
    expect(allocationRules(advancedLoan(), [allocation(['SOMETHING_NEW'])])).toBeNull();
  });
});

describe('planRepayment', () => {
  const standard = allocationRules({ transactionProcessingStrategyCode: 'mifos-standard-strategy' });

  function split(rules: AllocationRules, amount: number, date: Date) {
    const plan = planRepayment(installments(), rules, amount, date, 2);
    return {
      parts: plan.parts,
      surplus: plan.surplus,
      covered: plan.covered.map(({ installment, amount: paid, left }) => [
        installment.number,
        paid,
        left
      ])
    };
  }

  it('settles one installment before the next', () => {
    expect(split(standard, 130, new Date(2026, 2, 20))).toEqual({
      parts: { penalty: 4, fee: 10, interest: 16, principal: 100 },
      surplus: 0,
      covered: [
        [
          1,
          117,
          0
        ],
        [
          2,
          13,
          104
        ]
      ]
    });
  });

  it('settles a part in all overdue installments first when the loan is processed vertically', () => {
    const rules = allocationRules(advancedLoan('VERTICAL'), [allocation(PRINCIPAL_FIRST)]);

    expect(settlesInOrder(rules)).toBe(false);
    expect(split(rules, 210, new Date(2026, 2, 20)).covered).toEqual([
      [
        1,
        110,
        7
      ],
      [
        2,
        100,
        17
      ]
    ]);
  });

  it('pays overdue installments first and then the last one when the product says so', () => {
    const rules = allocationRules(advancedLoan(), [allocation(PRINCIPAL_FIRST, 'LAST_INSTALLMENT')]);

    expect(split(rules, 150, new Date(2026, 1, 20)).covered).toEqual([
      [
        1,
        117,
        0
      ],
      [
        3,
        33,
        84
      ]
    ]);
  });

  it('pays the running installment before the last one', () => {
    const rules = allocationRules(advancedLoan(), [allocation(PRINCIPAL_FIRST, 'NEXT_LAST_INSTALLMENT')]);

    expect(split(rules, 120, new Date(2026, 0, 20)).covered).toEqual([
      [
        1,
        117,
        0
      ],
      [
        3,
        3,
        114
      ]
    ]);
  });

  it('reports money that is more than the loan owes', () => {
    const result = split(standard, 400, new Date(2026, 0, 20));

    expect(result.surplus).toBe(49);
    expect(result.covered).toHaveLength(3);
  });

  it('does not drift when it adds up cents', () => {
    const cents = installments().map((entry) => ({
      ...entry,
      owed: { penalty: 0.1, fee: 0.2, interest: 0, principal: 0 }
    }));

    expect(planRepayment(cents, standard, 0.3, new Date(2026, 0, 20), 2).covered).toEqual([
      expect.objectContaining({ amount: 0.3, left: 0 })
    ]);
  });
});

describe('roundMoney', () => {
  it.each([
    [
      10.075,
      2,
      10.08
    ],
    [
      1.005,
      2,
      1.01
    ],
    [
      10.074,
      2,
      10.07
    ],
    [
      0.1 + 0.2,
      2,
      0.3
    ],
    [
      1e-9,
      2,
      0
    ],
    [
      1234.5,
      0,
      1235
    ]
  ])('rounds %p to %p decimals', (amount, decimals, expected) => {
    expect(roundMoney(amount, decimals)).toBe(expected);
  });
});

describe('readInstallments', () => {
  it('leaves out the disbursement and what was waived or written off', () => {
    const [
      installment,
      ...others
    ] = readInstallments(
      {
        periods: [
          { dueDate: [
              2026,
              1,
              10
            ], principalDisbursed: 1000 },
          {
            period: 1,
            fromDate: [
              2026,
              1,
              10
            ],
            dueDate: [
              2026,
              2,
              10
            ],
            totalDueForPeriod: 120,
            totalWaivedForPeriod: 15,
            totalWrittenOffForPeriod: 5,
            principalOutstanding: 80
          }
        ]
      },
      toDate
    );

    expect(others).toEqual([]);
    expect(installment).toEqual({
      number: 1,
      fromDate: new Date(2026, 0, 10),
      dueDate: new Date(2026, 1, 10),
      total: 100,
      owed: { penalty: 0, fee: 0, interest: 0, principal: 80 }
    });
  });

  it('reads a loan without a schedule as empty', () => {
    expect(readInstallments(undefined, toDate)).toEqual([]);
  });
});

describe('withoutPenalties', () => {
  it('takes a waived penalty off the installment its due date is in', () => {
    const before = installments();
    const after = withoutPenalties(before, [{ dueDate: new Date(2026, 2, 10), amount: 1.5 }], 2);

    expect(
      after.map(({ owed, total }) => [
        owed.penalty,
        total
      ])
    ).toEqual([
      [
        2,
        117
      ],
      [
        0.5,
        115.5
      ],
      [
        2,
        117
      ]
    ]);
    expect(before[1].owed.penalty).toBe(2);
  });

  it('never takes off more than the installment owes, and takes a penalty without a date off the first ones owing one', () => {
    const after = withoutPenalties(
      installments(),
      [
        { amount: 3 },
        { dueDate: new Date(2026, 1, 1), amount: 50 }
      ],
      2
    );

    expect(after.map(({ owed }) => owed.penalty)).toEqual([
      0,
      0,
      1
    ]);
  });
});
