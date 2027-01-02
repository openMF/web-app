/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { Dates } from 'app/core/utils/dates';
import { LoansService } from 'app/loans/loans.service';
import { RepaymentPlanStore } from './repayment-plan.store';

describe('RepaymentPlanStore', () => {
  let loansService: any;
  let store: RepaymentPlanStore;

  const period = (number: number, more: any = {}) => ({
    period: number,
    fromDate: [
      2026,
      number,
      10
    ],
    dueDate: [
      2026,
      number + 1,
      10
    ],
    totalDueForPeriod: 110,
    principalOutstanding: 100,
    interestOutstanding: 10,
    ...more
  });

  const loan = (more: any = {}) => ({
    loanProductId: 7,
    currency: { code: 'USD', decimalPlaces: 2 },
    transactionProcessingStrategyCode: 'mifos-standard-strategy',
    repaymentSchedule: { periods: [
        { dueDate: [
            2026,
            1,
            10
          ] },
        period(1),
        period(2),
        period(3)
      ] },
    ...more
  });

  function open(data: any, date: Date, amount = 0): void {
    loansService.getRepaymentPlanLoan.mockReturnValue(of(data));
    store.date.set(date);
    store.amount.set(amount);
    store.load('1');
    TestBed.tick();
  }

  const offered = () =>
    store.quickAmounts().map(({ id, amount }) => [
      id,
      amount
    ]);

  beforeEach(() => {
    loansService = {
      getRepaymentPlanLoan: jest.fn(),
      getLoanProductPaymentAllocation: jest.fn(() => of([])),
      getLoanPayoffQuote: jest.fn(() =>
        of({ amount: 305, principalPortion: 300, interestPortion: 3, penaltyChargesPortion: 2 })
      )
    };
    TestBed.configureTestingModule({
      providers: [
        RepaymentPlanStore,
        { provide: LoansService, useValue: loansService },
        { provide: Dates, useValue: { parseDate: ([
              y,
              m,
              d
            ]: number[]) => new Date(y, m - 1, d) } }
      ]
    });
    store = TestBed.inject(RepaymentPlanStore);
  });

  it('offers the next installment, everything due by the date and everything owed', () => {
    open(loan(), new Date(2026, 2, 10));

    expect(offered()).toEqual([
      [
        'next',
        110
      ],
      [
        'dueByDate',
        220
      ],
      [
        'everything',
        330
      ]
    ]);
  });

  it('offers an amount only once', () => {
    open(loan(), new Date(2026, 1, 20));
    expect(offered()).toEqual([
      [
        'next',
        110
      ],
      [
        'everything',
        330
      ]
    ]);

    store.date.set(new Date(2026, 5, 1));
    expect(offered()).toEqual([
      [
        'next',
        110
      ],
      [
        'everything',
        330
      ]
    ]);
  });

  it('shows what is owed and overdue before and after the repayment', () => {
    open(loan(), new Date(2026, 2, 20), 150);

    expect([
      store.owedBefore(),
      store.owedAfter()
    ]).toEqual([
      330,
      180
    ]);
    expect([
      store.overdueBefore(),
      store.overdueAfter()
    ]).toEqual([
      220,
      70
    ]);
    expect(store.plan().parts).toEqual({ penalty: 0, fee: 0, interest: 20, principal: 130 });
  });

  it('closes the loan and reports the surplus', () => {
    open(loan(), new Date(2026, 2, 20), 340);

    expect(store.closesLoan()).toBe(true);
    expect([
      store.owedAfter(),
      store.overdueAfter(),
      store.surplus()
    ]).toEqual([
      0,
      0,
      10
    ]);
    expect(loansService.getLoanPayoffQuote).not.toHaveBeenCalled();
  });

  it('asks Fineract what closes a loan whose interest depends on the date, again for each date', () => {
    open(loan({ isInterestRecalculationEnabled: true }), new Date(2026, 1, 1), 305);

    expect(store.payoff().amount).toBe(305);
    expect(store.closesLoan()).toBe(true);
    expect(store.plan()).toEqual({
      covered: [],
      parts: { penalty: 2, fee: 0, interest: 3, principal: 300 },
      surplus: 0
    });
    expect(store.amountUpTo(3)).toBe(305);

    const next = new Subject<any>();
    loansService.getLoanPayoffQuote.mockReturnValue(next);
    store.date.set(new Date(2026, 1, 5));
    TestBed.tick();
    expect(store.payoff()).toBeNull();
    next.next({ amount: 306 });
    expect(store.payoff().amount).toBe(306);
  });

  it('shows no split for an early payment when the interest depends on the date', () => {
    // LoanChargeOff-Part3.feature, C3519: Fineract takes 0.26 interest here, the schedule has 0.58.
    const periods = [
      period(1, {
        fromDate: [
          2024,
          1,
          1
        ],
        dueDate: [
          2024,
          2,
          1
        ],
        totalDueForPeriod: 17.01,
        principalOutstanding: 16.43,
        interestOutstanding: 0.58
      }),
      period(2, {
        fromDate: [
          2024,
          2,
          1
        ],
        dueDate: [
          2024,
          3,
          1
        ],
        totalDueForPeriod: 17.01,
        principalOutstanding: 16.52,
        interestOutstanding: 0.49
      })
    ];
    loansService.getLoanPayoffQuote.mockReturnValue(of({ amount: 100.26 }));
    const data = { isInterestRecalculationEnabled: true, repaymentSchedule: { periods } };
    open(loan(data), new Date(2024, 0, 15), 17.01);
    expect(store.rules()).not.toBeNull();
    expect(store.plan()).toBeNull();

    // On the due date the whole interest of the installment is owed, so the split is known.
    store.date.set(new Date(2024, 1, 1));
    TestBed.tick();
    expect(store.plan().parts).toEqual({ penalty: 0, fee: 0, interest: 0.58, principal: 16.43 });

    // Part of this payment is early again, and the overdue total after it is left out with the split.
    store.date.set(new Date(2024, 1, 10));
    store.amount.set(20);
    TestBed.tick();
    expect(store.plan()).toBeNull();
    expect(store.overdueBefore()).toBe(17.01);
    expect(store.overdueAfter()).toBeNull();
  });

  it('keeps the quote when the form hands over the same date again', () => {
    open(loan({ isInterestRecalculationEnabled: true }), new Date(2026, 1, 1));

    store.date.set(new Date(2026, 1, 1));
    store.amount.set(305);
    TestBed.tick();

    expect(loansService.getLoanPayoffQuote).toHaveBeenCalledTimes(1);
    expect(store.owedAfter()).toBe(0);
  });

  it('does not offer to pay everything when the quote fails', () => {
    loansService.getLoanPayoffQuote.mockReturnValue(throwError(() => ({ status: 400 })));
    open(loan({ isInterestRecalculationEnabled: true }), new Date(2026, 1, 1), 1000);

    expect(offered()).toEqual([[
        'next',
        110
      ]]);
    expect(store.closesLoan()).toBe(false);
  });

  it('takes waived penalties off what is owed and off the quote', () => {
    const penalty = { dueDate: new Date(2026, 1, 5), amount: 2 };
    const periods = [period(1, { penaltyChargesOutstanding: 2, totalDueForPeriod: 112 })];
    open(loan({ repaymentSchedule: { periods } }), new Date(2026, 1, 20));
    store.waived.set([penalty]);
    expect(store.owedBefore()).toBe(110);

    open(loan({ isInterestRecalculationEnabled: true }), new Date(2026, 1, 1));
    expect(store.payoff()).toEqual({ amount: 303, parts: { penalty: 0, fee: 0, interest: 3, principal: 300 } });
  });

  it('reports the whole payment as surplus when the waived penalties were all the loan owed', () => {
    const periods = [
      period(1, { principalOutstanding: 0, interestOutstanding: 0, penaltyChargesOutstanding: 2 })
    ];
    open(loan({ repaymentSchedule: { periods } }), new Date(2026, 1, 20), 10);
    store.waived.set([{ dueDate: new Date(2026, 1, 5), amount: 2 }]);

    expect(store.surplus()).toBe(10);
    expect(store.owedAfter()).toBe(0);
  });

  it('shows no split for a waived penalty without a due date, but takes it off what is owed', () => {
    const periods = [period(1, { penaltyChargesOutstanding: 2 })];
    open(loan({ repaymentSchedule: { periods } }), new Date(2026, 1, 20), 110);
    expect(store.plan()).not.toBeNull();

    store.waived.set([{ amount: 2 }]);

    expect(store.plan()).toBeNull();
    expect(store.owedBefore()).toBe(110);
    expect(store.owedAfter()).toBe(0);
    expect(store.inOrder()).toBe(false);
  });

  it('keeps a waived penalty without a due date in the amount up to an installment', () => {
    const periods = [
      period(1, { penaltyChargesOutstanding: 20 }),
      period(2),
      period(3, { penaltyChargesOutstanding: 20 })
    ];
    open(loan({ repaymentSchedule: { periods } }), new Date(2026, 2, 20));
    expect(store.amountUpTo(2)).toBe(240);

    store.waived.set([{ amount: 20 }]);
    expect(store.amountUpTo(2)).toBe(240);

    store.waived.set([
      { amount: 20 },
      { dueDate: new Date(2026, 1, 5), amount: 20 }
    ]);
    expect(store.amountUpTo(2)).toBe(220);
    expect(store.amountUpTo(null)).toBe(330);
  });

  it('does not offer the next installment when the payment would be spread over several', () => {
    const rules = [
      'PAST_DUE',
      'DUE',
      'IN_ADVANCE'
    ].flatMap((timing) => [
      `${timing}_PRINCIPAL`,
      `${timing}_INTEREST`
    ]);
    loansService.getLoanProductPaymentAllocation.mockReturnValue(
      of([
        {
          transactionType: 'DEFAULT',
          futureInstallmentAllocationRule: 'NEXT_INSTALLMENT',
          paymentAllocationOrder: rules.map((paymentAllocationRule, order) => ({ paymentAllocationRule, order }))
        }
      ])
    );
    open(
      loan({
        transactionProcessingStrategyCode: 'advanced-payment-allocation-strategy',
        loanScheduleProcessingType: { code: 'VERTICAL' }
      }),
      new Date(2026, 2, 20)
    );

    expect(offered()).toEqual([
      [
        'dueByDate',
        220
      ],
      [
        'everything',
        330
      ]
    ]);
  });

  it('offers only to pay everything while a waived penalty does not tell its installment', () => {
    open(loan(), new Date(2026, 2, 10));
    store.waived.set([{ amount: 2 }]);

    expect(offered()).toEqual([[
        'everything',
        330
      ]]);
  });

  it('ignores an older answer that arrives after a newer one', () => {
    const older = new Subject<any>();
    loansService.getRepaymentPlanLoan.mockReturnValueOnce(older);
    store.load('1');
    loansService.getRepaymentPlanLoan.mockReturnValue(of(loan({ accountNo: 'new' })));
    store.reload();

    older.next(loan({ accountNo: 'old' }));

    expect(store.loan().accountNo).toBe('new');
    expect(store.state()).toBe('ready');
  });

  it('still works without a split when the payment order cannot be read', () => {
    loansService.getLoanProductPaymentAllocation.mockReturnValue(throwError(() => ({ status: 403 })));
    open(
      loan({ transactionProcessingStrategyCode: 'advanced-payment-allocation-strategy' }),
      new Date(2026, 2, 20),
      50
    );

    expect(loansService.getLoanProductPaymentAllocation).toHaveBeenCalledWith(7);
    expect(store.state()).toBe('ready');
    expect(store.plan()).toBeNull();
    expect(store.owedAfter()).toBe(280);
    expect(store.overdueAfter()).toBeNull();
  });

  it('warns about a later repayment that was not reversed', () => {
    const repayment = (date: number[], manuallyReversed = false) => ({
      date,
      manuallyReversed,
      type: { repayment: true }
    });
    open(
      loan({
        transactions: [
          repayment([
            2026,
            2,
            15
          ]),
          repayment(
            [
              2026,
              2,
              28
            ],
            true
          ),
          { date: [
              2026,
              3,
              1
            ], type: { accrual: true } }
        ]
      }),
      new Date(2026, 1, 12)
    );
    expect(store.laterRepayment()).toEqual(new Date(2026, 1, 15));

    store.date.set(new Date(2026, 1, 15));
    expect(store.laterRepayment()).toBeNull();
  });

  it('can load again after a failure', () => {
    loansService.getRepaymentPlanLoan.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    store.load('1');
    expect(store.state()).toBe('failed');

    loansService.getRepaymentPlanLoan.mockReturnValue(of(loan()));
    store.reload();
    expect(store.state()).toBe('ready');
    expect(loansService.getRepaymentPlanLoan).toHaveBeenLastCalledWith('1');
  });
});
