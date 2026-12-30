/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from '@jest/globals';
import {
  FineractDate,
  RunRecord,
  dateOfDay,
  dayNumber,
  daysPerBar,
  failureReason,
  groupByInstruction,
  matchesSearch,
  toBars,
  toStretches,
  toTicks
} from './run-history';

function run(id: number, date: FineractDate, status: string, extra: Partial<RunRecord> = {}): RunRecord {
  return {
    standingInstructionId: id,
    name: `Instruction ${id}`,
    fromClient: { id: id * 10, displayName: `Client ${id}` },
    fromAccountType: { id: 2 },
    fromAccount: { id: id * 100, accountNo: `S-${id}`, productName: 'Savings' },
    toClient: { id: id * 10, displayName: `Client ${id}` },
    toAccountType: { id: 1 },
    toAccount: { id: id * 1000, accountNo: `L-${id}`, productName: 'Loan' },
    status,
    executionTime: date,
    ...extra
  };
}

const day = (date: string) => dayNumber(date);

describe('run history', () => {
  it('reads dates as text, as arrays and as Date objects', () => {
    expect(dayNumber('2026-12-30')).toBe(
      dayNumber([
        2026,
        12,
        30
      ])
    );
    expect(dayNumber(new Date(2026, 11, 30, 23, 59))).toBe(day('2026-12-30'));
    expect(dayNumber(null)).toBeNull();
    expect(dateOfDay(day('2026-03-29'))).toEqual(new Date(2026, 2, 29));
  });

  it('reads the reason from the texts Fineract stores', () => {
    expect(failureReason('InsufficientAccountBalance Exception ')).toBe('NOT_ENOUGH_MONEY');
    expect(failureReason('Validation exception while trasfering funds x')).toBe('INVALID');
    expect(failureReason('Platform exception while trasfering funds x')).toBe('PLATFORM');
    expect(failureReason('Exception while trasfering funds x')).toBe('OTHER');
    expect(failureReason(undefined)).toBe('OTHER');
  });

  it('puts failing instructions first, the longest row of failures on top', () => {
    const histories = groupByInstruction([
      run(1, '2026-12-01', 'success', { amount: 10 }),
      run(2, '2026-12-01', 'failed'),
      run(2, '2026-12-02', 'success', { amount: 5 }),
      run(3, '2026-12-01', 'success', { amount: 5 }),
      run(3, '2026-12-02', 'failed'),
      run(4, '2026-12-01', 'failed'),
      run(4, '2026-12-02', 'failed')
    ]);

    expect(
      histories.map(({ id, health, failuresInARow }) => [
        id,
        health,
        failuresInARow
      ])
    ).toEqual([
      [
        4,
        'FAILING',
        2
      ],
      [
        3,
        'FAILING',
        1
      ],
      [
        2,
        'RECOVERED',
        0
      ],
      [
        1,
        'WORKING',
        0
      ]
    ]);
  });

  it('counts runs and adds only the amounts that were moved', () => {
    const [history] = groupByInstruction([
      run(1, '2026-12-01', 'success', { amount: 93.5 }),
      run(1, '2026-12-02', 'failed', { amount: 100 }),
      run(1, '2026-12-03', 'success', { amount: 6.5 })
    ]);

    expect(history).toMatchObject({ failedCount: 1, succeededCount: 2, amountMoved: 100 });
    expect(history.runs.map((item) => item.day)).toEqual([
      day('2026-12-03'),
      day('2026-12-02'),
      day('2026-12-01')
    ]);
  });

  it('takes the first run listed as the later one on a day with both outcomes', () => {
    const [recovered] = groupByInstruction([
      run(1, '2026-12-01', 'success'),
      run(1, '2026-12-01', 'failed')
    ]);
    expect(recovered.health).toBe('RECOVERED');

    const [failing] = groupByInstruction([
      run(1, '2026-12-01', 'failed'),
      run(1, '2026-12-01', 'success')
    ]);
    expect(failing).toMatchObject({ health: 'FAILING', failuresInARow: 1 });
  });

  it('ends a row of failures with a partial run, and adds the amount it moved', () => {
    const [history] = groupByInstruction([
      run(1, '2026-12-01', 'failed'),
      run(1, '2026-12-02', 'partial', { amount: 150 }),
      run(1, '2026-12-02', 'failed'),
      run(1, '2026-12-03', 'success', { amount: 50 })
    ]);
    expect(history).toMatchObject({
      health: 'RECOVERED',
      failuresInARow: 0,
      failedCount: 2,
      partialCount: 1,
      succeededCount: 1,
      amountMoved: 200
    });

    const [failingAgain] = groupByInstruction([
      run(1, '2026-12-01', 'partial'),
      run(1, '2026-12-02', 'failed')
    ]);
    expect(failingAgain).toMatchObject({ health: 'FAILING', failuresInARow: 1 });

    const [onlyPartial] = groupByInstruction([run(1, '2026-12-01', 'partial')]);
    expect(onlyPartial.health).toBe('WORKING');
  });

  it('keeps partial runs apart from full and failed ones', () => {
    const [history] = groupByInstruction([
      run(1, '2026-12-01', 'success', { amount: 10 }),
      run(1, '2026-12-02', 'partial', { amount: 4 }),
      run(1, '2026-12-03', 'partial', { amount: 3 }),
      run(1, '2026-12-03', 'failed')
    ]);

    expect(
      toStretches(history.runs).map(({ count, partial, failed, amount }) => ({ count, partial, failed, amount }))
    ).toEqual([
      { count: 1, partial: true, failed: false, amount: 3 },
      { count: 1, partial: false, failed: true, amount: 0 },
      { count: 1, partial: true, failed: false, amount: 4 },
      { count: 1, partial: false, failed: false, amount: 10 }
    ]);
    const bars = toBars(history.runs, { from: day('2026-12-01'), to: day('2026-12-03') });
    expect(bars.map((bar) => bar.outcome)).toEqual([
      'SUCCEEDED',
      'PARTIAL',
      'MIXED'
    ]);
  });

  it('links accounts of clients only', () => {
    const [history] = groupByInstruction([run(1, '2026-12-01', 'success', { toClient: undefined })]);

    expect(history.from.link).toEqual([
      '/clients',
      10,
      'savings-accounts',
      100,
      'general'
    ]);
    expect(history.to.link).toBeNull();
  });

  it('searches clients, client IDs and account numbers', () => {
    const [history] = groupByInstruction([run(7, '2026-12-01', 'success')]);

    expect(matchesSearch(history, '')).toBe(true);
    expect(matchesSearch(history, 'client 7')).toBe(true);
    expect(matchesSearch(history, '70')).toBe(true);
    expect(matchesSearch(history, 'l-7')).toBe(true);
    expect(matchesSearch(history, 'client 8')).toBe(false);
  });

  it('joins equal runs in a row and splits on another reason', () => {
    const [history] = groupByInstruction([
      run(1, '2026-12-01', 'success', { amount: 4 }),
      run(1, '2026-12-02', 'success', { amount: 6 }),
      run(1, '2026-12-03', 'failed', { errorLog: 'InsufficientAccountBalance Exception ' }),
      run(1, '2026-12-04', 'failed', { errorLog: 'InsufficientAccountBalance Exception ' }),
      run(1, '2026-12-05', 'failed', { errorLog: 'Validation exception' })
    ]);

    expect(toStretches(history.runs)).toEqual([
      {
        fromDay: day('2026-12-05'),
        toDay: day('2026-12-05'),
        count: 1,
        failed: true,
        partial: false,
        reason: 'INVALID',
        amount: 0
      },
      {
        fromDay: day('2026-12-03'),
        toDay: day('2026-12-04'),
        count: 2,
        failed: true,
        partial: false,
        reason: 'NOT_ENOUGH_MONEY',
        amount: 0
      },
      {
        fromDay: day('2026-12-01'),
        toDay: day('2026-12-02'),
        count: 2,
        failed: false,
        partial: false,
        reason: null,
        amount: 10
      }
    ]);
  });

  it('draws one bar for each day, and leaves out runs outside the period', () => {
    const [history] = groupByInstruction([
      run(1, '2026-11-30', 'failed'),
      run(1, '2026-12-01', 'failed'),
      run(1, '2026-12-03', 'success'),
      run(1, '2026-12-04', 'success'),
      run(1, '2026-12-04', 'failed'),
      run(1, '2026-12-05', 'failed')
    ]);

    const bars = toBars(history.runs, { from: day('2026-12-01'), to: day('2026-12-04') });
    expect(bars.map((bar) => bar.outcome)).toEqual([
      'FAILED',
      'NONE',
      'SUCCEEDED',
      'MIXED'
    ]);
  });

  it('joins days in a long period, and ends on the last day', () => {
    const window = { from: day('2026-01-01'), to: day('2026-12-31') };
    const [history] = groupByInstruction([
      run(1, '2026-01-01', 'failed'),
      run(1, '2026-12-31', 'success')
    ]);

    const bars = toBars(history.runs, window);
    expect(daysPerBar(window)).toBe(7);
    expect(bars[0]).toMatchObject({ fromDay: window.from, failed: 1 });
    expect(bars[bars.length - 1]).toMatchObject({ toDay: window.to, succeeded: 1 });
    expect(bars.reduce((days, bar) => days + bar.toDay - bar.fromDay + 1, 0)).toBe(365);
  });

  it('spreads a few dates under the strips and always names the last day', () => {
    [
      1,
      7,
      30,
      90,
      365,
      4000
    ].forEach((days) => {
      const ticks = toTicks({ from: 1000, to: 1000 + days - 1 });
      expect(ticks.length).toBeLessThanOrEqual(6);
      expect(ticks[ticks.length - 1].day).toBe(1000 + days - 1);
      expect(ticks.every((tick) => tick.position > 0 && tick.position < 100)).toBe(true);
    });
  });
});
