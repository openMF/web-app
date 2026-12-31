/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { addRowCounts, countRows, dayOf, matchesRunFilter, sortRuns, statusOf } from './bulk-import-presentation';

describe('bulk import presentation', () => {
  const now = new Date(2026, 11, 30, 1);
  const run = { importId: 1, importTime: [
      2026,
      12,
      30
    ], completed: true, totalRecords: 4 };

  it('tells the status of a completed import from its rows', () => {
    expect(statusOf({ ...run, successCount: 4, failureCount: 0 }, now)).toBe('COMPLETED');
    expect(statusOf({ ...run, successCount: 3, failureCount: 1 }, now)).toBe('PARTIAL');
    expect(statusOf({ ...run, successCount: 0, failureCount: 4 }, now)).toBe('FAILED');
  });

  it('takes an import from an earlier day that never ended as stopped', () => {
    expect(statusOf({ ...run, completed: false }, now)).toBe('IN_PROGRESS');
    // The organization can be in another time zone, where it is still yesterday.
    expect(
      statusOf(
        { ...run, completed: false, importTime: [
            2026,
            12,
            29
          ] },
        now
      )
    ).toBe('IN_PROGRESS');
    expect(
      statusOf(
        { ...run, completed: false, importTime: [
            2026,
            7,
            7
          ] },
        now
      )
    ).toBe('STOPPED');
  });

  it('counts the rows without a result', () => {
    expect(countRows({ ...run, successCount: 1, failureCount: 1 })).toEqual({
      total: 4,
      imported: 1,
      failed: 1,
      open: 2
    });
    expect(countRows({ importId: 1 })).toEqual({ total: 0, imported: 0, failed: 0, open: 0 });
  });

  it('adds up the rows of several imports', () => {
    const runs = [
      { ...run, successCount: 4 },
      { ...run, successCount: 1, failureCount: 2 }
    ];

    expect(addRowCounts(runs)).toEqual({ total: 8, imported: 5, failed: 2, open: 1 });
  });

  it('filters by status', () => {
    const failed = { ...run, successCount: 1, failureCount: 3 };
    const stopped = { ...run, completed: false, importTime: [
        2020,
        1,
        1
      ] };

    expect(matchesRunFilter('FAILED', failed)).toBe(true);
    expect(matchesRunFilter('COMPLETED', failed)).toBe(false);
    expect(matchesRunFilter('UNFINISHED', stopped)).toBe(true);
    expect(matchesRunFilter('ALL', stopped)).toBe(true);
  });

  it('reads dates as lists and as texts', () => {
    expect(
      dayOf([
        2026,
        12,
        30
      ])
    ).toBe(new Date(2026, 11, 30).getTime());
    expect(dayOf('2026-12-30T00:00:00')).toBe(new Date(2026, 11, 30).getTime());
    expect(dayOf(null)).toBe(0);
    expect(dayOf('not a date')).toBe(0);
  });

  it('sorts the newest first without changing the list', () => {
    const runs = [
      { importId: 1 },
      { importId: 3 },
      { importId: 2 }
    ];

    expect(sortRuns(runs).map((entry) => entry.importId)).toEqual([
      3,
      2,
      1
    ]);
    expect(runs[0].importId).toBe(1);
  });
});
