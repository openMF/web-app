/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  Closure,
  booksStatus,
  dayPosition,
  lastMonthEnd,
  officeYear,
  openDays,
  openSince,
  toDate,
  toOfficeBooks,
  yearMonths
} from './closing-calendar';

const OFFICES = [
  { id: 1, name: 'Head Office', openingDate: [
      2020,
      1,
      1
    ] },
  { id: 3, name: 'West', parentId: 1, openingDate: '2026-07-01' },
  { id: 2, name: 'East', parentId: 1, openingDate: [
      2025,
      3,
      1
    ] },
  { id: 4, name: 'East Market', parentId: 2, openingDate: [
      2026,
      12,
      10
    ] }
];
const CLOSURES: Closure[] = [
  { id: 10, officeId: 2, closingDate: [
      2026,
      9,
      30
    ] },
  { id: 11, officeId: 2, closingDate: '2026-10-31' },
  { id: 12, officeId: 1, closingDate: '2026-11-30' }
];
const TODAY = new Date(2026, 11, 15);
const NOVEMBER = new Date(2026, 10, 30);

describe('closing calendar', () => {
  const books = toOfficeBooks(OFFICES, CLOSURES);
  const office = (name: string) => books.find((item) => item.name === name);

  it('lists the offices as a tree, with the latest closure first', () => {
    expect(
      books.map((item) => [
        item.name,
        item.level,
        item.subOfficeIds
      ])
    ).toEqual([
      [
        'Head Office',
        0,
        [
          2,
          4,
          3
        ]
      ],
      [
        'East',
        1,
        [4]
      ],
      [
        'East Market',
        2,
        []
      ],
      [
        'West',
        1,
        []
      ]
    ]);
    expect(office('East').closures.map((closure) => closure.id)).toEqual([
      11,
      10
    ]);
    expect(office('East').closedThrough).toEqual(new Date(2026, 9, 31));
  });

  it('uses the offices of the closures when the offices cannot be read', () => {
    const result = toOfficeBooks(null, [{ id: 1, officeId: 7, officeName: 'North', closingDate: '2026-01-31' }]);
    expect(
      result.map((item) => [
        item.name,
        item.openingDate
      ])
    ).toEqual([[
        'North',
        null
      ]]);
  });

  it('leaves out the closures of offices that are not in the list', () => {
    const closures = [
      ...CLOSURES,
      { id: 13, officeId: 7, officeName: 'North', closingDate: '2026-11-30' }
    ];
    const branch = OFFICES.filter((item) => item.name.startsWith('East'));
    expect(toOfficeBooks(branch, closures).map((item) => item.name)).toEqual([
      'East',
      'East Market'
    ]);
    expect(toOfficeBooks([], closures)).toEqual([]);
  });

  it('keeps an office whose parent is not in the list', () => {
    expect(toOfficeBooks([{ id: 5, name: 'Branch', parentId: 1 }], [])[0].level).toBe(0);
  });

  it('tells whether an office is closed through a date', () => {
    expect(books.map((item) => booksStatus(item, NOVEMBER))).toEqual([
      'closed',
      'behind',
      'later',
      'never'
    ]);
    expect(booksStatus(office('East'), new Date(2026, 9, 31))).toBe('closed');
  });

  it('counts the open days, with today', () => {
    expect(openSince(office('Head Office'))).toEqual(new Date(2026, 11, 1));
    expect(openDays(office('Head Office'), TODAY)).toBe(15);
    expect(openDays(office('East Market'), TODAY)).toBe(6);
    expect(openDays(office('Head Office'), NOVEMBER)).toBe(0);
  });

  it('closes months through their last day, and the current one through today', () => {
    const months = yearMonths(2026, TODAY);
    expect(months[1].through).toEqual(new Date(2026, 1, 28));
    expect(months[11].through).toEqual(TODAY);
    expect(yearMonths(2027, TODAY)[0].through).toBeNull();
    expect(lastMonthEnd(new Date(2027, 0, 5))).toEqual(new Date(2026, 11, 31));
  });

  it('gives every month the same width', () => {
    expect(dayPosition(new Date(2026, 6, 1), 2026)).toBe(50);
    expect(dayPosition(new Date(2025, 11, 31), 2026)).toBe(0);
    expect(dayPosition(new Date(2027, 0, 1), 2026)).toBe(100);
  });

  it('draws the closed days, then the open ones up to today', () => {
    const { closed, open, marks } = officeYear(office('East'), 2026, TODAY);
    expect(closed.start).toBe(0);
    expect(closed.width).toBeCloseTo((10 / 12) * 100);
    expect(open.start).toBeCloseTo((10 / 12) * 100);
    expect(open.start + open.width).toBeCloseTo(dayPosition(new Date(2026, 11, 16), 2026));
    expect(marks.length).toBe(2);
  });

  it('draws nothing before an office opened', () => {
    expect(officeYear(office('West'), 2026, TODAY)).toMatchObject({ closed: null, open: { start: 50 }, marks: [] });
    expect(officeYear(office('West'), 2025, TODAY)).toEqual({ closed: null, open: null, marks: [] });
  });

  it('reads dates without moving them to another day', () => {
    expect(toDate('2026-12-26')).toEqual(new Date(2026, 11, 26));
    expect(
      toDate([
        2026,
        12,
        26
      ])
    ).toEqual(new Date(2026, 11, 26));
    expect(toDate(undefined)).toBeNull();
    expect(toDate('unknown')).toBeNull();
  });
});
