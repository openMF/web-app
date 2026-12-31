/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { RepaymentSchedule, RepaymentSchedulePeriod } from 'app/loans/models/loan-account.model';
import {
  LoanDisbursements,
  LoanPhase,
  axisTicks,
  daysBetween,
  filterEntries,
  groupByYear,
  installmentsOf,
  isGroupedByYear,
  loanPhase,
  readSchedule,
  summarize,
  yearToOpen
} from './schedule';

const parseDate = ([
  year,
  month,
  day
]: number[]) => new Date(year, month - 1, day);
const today = new Date(2026, 11, 30);

function period(number: number, dueDate: number[], values: Partial<RepaymentSchedulePeriod> = {}) {
  return {
    period: number,
    dueDate,
    totalDueForPeriod: 100,
    totalPaidForPeriod: 0,
    totalOutstandingForPeriod: 100,
    ...values
  } as RepaymentSchedulePeriod;
}

function paid(number: number, dueDate: number[], paidOn: number[]) {
  return period(number, dueDate, {
    complete: true,
    obligationsMetOnDate: paidOn,
    totalPaidForPeriod: 100,
    totalOutstandingForPeriod: 0
  });
}

function read(periods: RepaymentSchedulePeriod[], phase: LoanPhase = 'OPEN', on = today) {
  return readSchedule({ periods } as RepaymentSchedule, phase, on, parseDate, null);
}

function states(periods: RepaymentSchedulePeriod[], phase?: LoanPhase, on?: Date) {
  return installmentsOf(read(periods, phase, on)).map(({ state }) => state);
}

describe('loan repayment schedule', () => {
  describe('loanPhase', () => {
    it('tells loans that are not disbursed from closed ones', () => {
      expect(loanPhase({ active: true })).toBe('OPEN');
      expect(loanPhase({ active: false, waitingForDisbursal: true })).toBe('PENDING');
      expect(loanPhase({ active: false, pendingApproval: true })).toBe('PENDING');
      expect(loanPhase({ active: false, closed: true })).toBe('CLOSED');
      expect(loanPhase({ active: false, overpaid: true })).toBe('CLOSED');
    });

    it('treats rejected and withdrawn applications as closed', () => {
      expect(loanPhase({ id: 400, active: false, closed: false })).toBe('CLOSED');
      expect(loanPhase({ id: 500, active: false, closed: false })).toBe('CLOSED');
    });

    it('keeps a loan open while its client is transferred to another office', () => {
      expect(loanPhase({ id: 303, active: false, closed: false, overpaid: false })).toBe('OPEN');
      expect(loanPhase({ id: 304, active: false, closed: false, overpaid: false })).toBe('OPEN');
    });
  });

  describe('installment state', () => {
    const schedule = [
      paid(
        1,
        [
          2026,
          10,
          5
        ],
        [
          2026,
          10,
          5
        ]
      ),
      period(
        2,
        [
          2026,
          11,
          5
        ],
        { fromDate: [
            2026,
            10,
            5
          ] }
      ),
      period(
        3,
        [
          2027,
          1,
          5
        ],
        { fromDate: [
            2026,
            11,
            5
          ] }
      ),
      period(
        4,
        [
          2027,
          2,
          5
        ],
        { fromDate: [
            2027,
            1,
            5
          ] }
      )
    ];

    it('follows the due dates while the loan is open', () => {
      expect(states(schedule)).toEqual([
        'PAID',
        'OVERDUE',
        'CURRENT',
        'UPCOMING'
      ]);
    });

    it('is not overdue on the due date itself', () => {
      const [installment] = installmentsOf(
        read([
          period(
            1,
            [
              2026,
              12,
              30
            ],
            { fromDate: [
                2026,
                11,
                30
              ] }
          )
        ])
      );
      expect(installment.state).toBe('CURRENT');
      expect(installment.daysLate).toBeNull();
    });

    it('has one current installment on a due date, the one that is due', () => {
      const dueDay = [
        2026,
        12,
        30
      ];
      const next = period(
        2,
        [
          2027,
          1,
          30
        ],
        { fromDate: dueDay }
      );
      expect(
        states([
          period(1, dueDay, { fromDate: [
              2026,
              11,
              30
            ] }),
          next
        ])
      ).toEqual([
        'CURRENT',
        'UPCOMING'
      ]);
      expect(
        states([
          paid(1, dueDay, dueDay),
          next
        ])
      ).toEqual([
        'PAID',
        'CURRENT'
      ]);
    });

    it('does not call unpaid installments of a closed loan overdue', () => {
      expect(states(schedule, 'CLOSED')).toEqual([
        'PAID',
        'UNPAID',
        'UNPAID',
        'UNPAID'
      ]);
    });

    it('does not call installments overdue before the loan is disbursed', () => {
      expect(
        states(
          [
            period(
              1,
              [
                2026,
                11,
                5
              ]
            )
          ],
          'PENDING'
        )
      ).toEqual(['UPCOMING']);
    });

    it('shows a written off installment as such, although Fineract marks it complete', () => {
      expect(
        states([
          period(
            1,
            [
              2026,
              11,
              5
            ],
            { complete: true, totalWrittenOffForPeriod: 100 }
          )
        ])
      ).toEqual([
        'WRITTEN_OFF'
      ]);
    });
  });

  it('counts the days an installment is late or was paid early', () => {
    const [
      late,
      early,
      overdue
    ] = installmentsOf(
      read([
        paid(
          1,
          [
            2026,
            9,
            5
          ],
          [
            2026,
            9,
            8
          ]
        ),
        paid(
          2,
          [
            2026,
            10,
            5
          ],
          [
            2026,
            10,
            1
          ]
        ),
        period(
          3,
          [
            2026,
            12,
            1
          ]
        )
      ])
    );
    expect(late.daysLate).toBe(3);
    expect(early.daysLate).toBe(-4);
    expect(overdue.daysLate).toBe(29);
  });

  it('counts whole days across a clock change', () => {
    expect(daysBetween(new Date(2026, 2, 1), new Date(2026, 3, 1))).toBe(31);
    expect(daysBetween(new Date(2026, 9, 1), new Date(2026, 10, 1, 23))).toBe(31);
  });

  it('sums up what is overdue and finds the next installment', () => {
    const summary = summarize(
      read([
        paid(
          1,
          [
            2026,
            9,
            5
          ],
          [
            2026,
            9,
            5
          ]
        ),
        period(
          2,
          [
            2026,
            10,
            5
          ],
          { totalPaidForPeriod: 40, totalOutstandingForPeriod: 60 }
        ),
        period(
          3,
          [
            2026,
            11,
            5
          ]
        ),
        period(
          4,
          [
            2027,
            1,
            5
          ]
        )
      ])
    );
    expect(summary.overdueAmount).toBe(160);
    expect(summary.overdueCount).toBe(2);
    expect(summary.overdueSince?.number).toBe(2);
    expect(summary.next?.number).toBe(4);
    expect(summary.progress).toBe(35);
  });

  describe('disbursements', () => {
    const first = [
      2026,
      9,
      1
    ];
    const second = [
      2027,
      3,
      1
    ];

    function disbursed(dates: number[][], loan: LoanDisbursements | null) {
      const periods = dates.map((dueDate) => ({ dueDate, principalDisbursed: 500 }) as RepaymentSchedulePeriod);
      return readSchedule({ periods } as RepaymentSchedule, 'OPEN', today, parseDate, loan).map(
        (entry) => entry.kind === 'DISBURSEMENT' && entry.disbursement.disbursed
      );
    }

    it('are only planned until the loan is disbursed', () => {
      expect(disbursed([first], { timeline: {} })).toEqual([false]);
      expect(disbursed([first], { timeline: { actualDisbursementDate: first } })).toEqual([true]);
    });

    it('are told apart by tranche', () => {
      const timeline = { actualDisbursementDate: first };
      const paidOut = { principal: 500, expectedDisbursementDate: [
          2026,
          8,
          20
        ], actualDisbursementDate: first };
      const planned = { principal: 500, expectedDisbursementDate: second };
      expect(
        disbursed(
          [
            first,
            second
          ],
          { timeline, disbursementDetails: [
              paidOut,
              planned
            ] }
        )
      ).toEqual([
        true,
        false
      ]);
      expect(
        disbursed(
          [
            first,
            first
          ],
          {
            timeline,
            disbursementDetails: [
              paidOut,
              { ...planned, expectedDisbursementDate: first }
            ]
          }
        )
      ).toEqual([
        true,
        false
      ]);
    });
  });

  it('includes charges collected at disbursement in the totals', () => {
    const disbursement = {
      dueDate: [
        2026,
        9,
        1
      ],
      principalDisbursed: 1000,
      totalDueForPeriod: 100,
      totalPaidForPeriod: 100
    } as RepaymentSchedulePeriod;
    const entries = read([
      disbursement,
      period(
        1,
        [
          2027,
          1,
          5
        ]
      )
    ]);
    expect(entries[0]).toMatchObject({ kind: 'DISBURSEMENT', disbursement: { amount: 1000, outstanding: 0 } });
    expect(summarize(entries).progress).toBe(50);
  });

  it('reads a missing schedule as empty', () => {
    const entries = readSchedule(null, 'OPEN', today, parseDate, null);
    expect(entries).toEqual([]);
    expect(summarize(entries)).toEqual({
      progress: 0,
      overdueAmount: 0,
      overdueCount: 0,
      overdueSince: null,
      next: null
    });
    expect(yearToOpen(entries)).toBeNull();
  });

  describe('rows', () => {
    const disbursement = { dueDate: [
        2026,
        1,
        1
      ], principalDisbursed: 1000 } as RepaymentSchedulePeriod;
    const long = read([
      disbursement,
      ...Array.from({ length: 30 }, (_, index) =>
        period(index + 1, [
          2026 + Math.floor((index + 1) / 12),
          ((index + 1) % 12) + 1,
          1
        ])
      )
    ]);

    it('lists disbursements only with the whole schedule', () => {
      const entries = read([
        disbursement,
        period(
          1,
          [
            2026,
            11,
            5
          ]
        )
      ]);
      expect(filterEntries(entries, 'ALL').length).toBe(2);
      expect(filterEntries(entries, 'OVERDUE').map(({ kind }) => kind)).toEqual(['INSTALLMENT']);
    });

    it('groups only long schedules by year', () => {
      expect(isGroupedByYear(long)).toBe(true);
      expect(isGroupedByYear(long.slice(0, 13))).toBe(false);
    });

    it('lists the installments of the expanded years only', () => {
      const rows = groupByYear(long, new Set([2027]));
      expect(rows.filter(({ kind }) => kind === 'YEAR').length).toBe(3);
      expect(rows.filter(({ kind }) => kind === 'INSTALLMENT').length).toBe(12);
      expect(rows[0]).toMatchObject({ kind: 'YEAR', year: 2026, expanded: false, totals: { due: 1100 } });
    });

    it('opens the year of the oldest overdue installment', () => {
      expect(yearToOpen(long)).toBe(2026);
      expect(
        yearToOpen(
          read([
            period(
              1,
              [
                2027,
                1,
                5
              ]
            )
          ])
        )
      ).toBe(2027);
      expect(
        yearToOpen(
          read([
            paid(
              1,
              [
                2025,
                1,
                5
              ],
              [
                2025,
                1,
                5
              ]
            )
          ])
        )
      ).toBe(2025);
    });
  });

  it('picks round axis values that cover the largest amount', () => {
    expect(axisTicks(122500)).toEqual([
      50000,
      100000,
      150000
    ]);
    expect(axisTicks(1)).toEqual([
      0.5,
      1
    ]);
    expect(axisTicks(300)).toEqual([
      100,
      200,
      300
    ]);
    expect(axisTicks(0)).toEqual([]);
  });
});
