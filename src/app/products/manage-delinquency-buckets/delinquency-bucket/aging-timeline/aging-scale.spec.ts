/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from '@jest/globals';
import {
  AgingRange,
  dayPosition,
  formatDays,
  overlaps,
  rangeOnDay,
  sortRanges,
  toScale,
  toSegments
} from './aging-scale';

const range = (id: number, minimumAgeDays: number, maximumAgeDays?: number): AgingRange => ({
  id,
  classification: `R${id}`,
  minimumAgeDays,
  maximumAgeDays
});

describe('aging scale', () => {
  it('sorts by the first day without changing the given list', () => {
    const ranges = [
      range(2, 31, 60),
      range(1, 1, 30)
    ];
    expect(sortRanges(ranges).map(({ id }) => id)).toEqual([
      1,
      2
    ]);
    expect(ranges[0].id).toBe(2);
  });

  it('finds overlaps on a shared day, but not between neighbours', () => {
    expect(overlaps(range(1, 1, 30), range(2, 31, 60))).toBe(false);
    expect(overlaps(range(1, 1, 30), range(2, 30, 60))).toBe(true);
    expect(overlaps(range(1, 61), range(2, 90, 120))).toBe(true);
    expect(overlaps(range(1, 61), range(2, 31, 60))).toBe(false);
  });

  it('fills the days before and between ranges with gaps', () => {
    const ranges = [
      range(2, 61, 90),
      range(1, 11, 30)
    ];
    const segments = toSegments(ranges, toScale(ranges));
    expect(
      segments.map(({ range: item, from, to }) => [
        item?.id,
        from,
        to
      ])
    ).toEqual([
      [
        undefined,
        1,
        10
      ],
      [
        1,
        11,
        30
      ],
      [
        undefined,
        31,
        60
      ],
      [
        2,
        61,
        90
      ]
    ]);
    expect(segments[3].start + segments[3].width).toBeCloseTo(100);
  });

  it('leaves room for a range without an end', () => {
    const ranges = [
      range(1, 1, 90),
      range(2, 91)
    ];
    const scale = toScale(ranges);
    expect(scale.end).toBeGreaterThan(91);
    const last = toSegments(ranges, scale)[1];
    expect(last.to).toBeNull();
    expect(last.width).toBeGreaterThan(0);
  });

  it('works without ranges and with a single day', () => {
    expect(toScale([]).end).toBeGreaterThan(1);
    expect(toSegments([], toScale([]))).toEqual([]);
    expect(dayPosition(1, toScale([range(1, 1, 1)]))).toBe(0);
  });

  it('keeps the number of ticks small on long scales', () => {
    expect(toScale([range(1, 1, 20000)]).ticks.length).toBeLessThanOrEqual(8);
    expect(toScale([range(1, 1, 120)]).ticks).toEqual([
      30,
      60,
      90,
      120
    ]);
  });

  it('marks a day inside the range that covers it', () => {
    const ranges = [
      range(1, 1, 30),
      range(2, 31, 60),
      range(3, 61, 120)
    ];
    const scale = toScale(ranges);
    const segments = toSegments(ranges, scale);
    for (let day = 1; day <= scale.end; day++) {
      const match = rangeOnDay(ranges, day);
      const { start, width } = segments.find((segment) => segment.range === match)!;
      expect(dayPosition(day, scale)).toBeGreaterThanOrEqual(start - 1e-9);
      expect(dayPosition(day, scale)).toBeLessThanOrEqual(start + width + 1e-9);
    }
    expect(rangeOnDay(ranges, 121)).toBeUndefined();
    expect(rangeOnDay([range(4, 61)], 5000)?.id).toBe(4);
  });

  it('writes the days as text', () => {
    expect(formatDays(31, 60)).toBe('31 – 60');
    expect(formatDays(5, 5)).toBe('5');
    expect(formatDays(91)).toBe('91+');
  });
});
