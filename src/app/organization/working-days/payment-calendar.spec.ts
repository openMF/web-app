/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { buildCalendar, collectionDate, RescheduleType } from './payment-calendar';

const mondayToFriday = [
  true,
  true,
  true,
  true,
  true,
  false,
  false
];
const allClosed = mondayToFriday.map(() => false);
const saturday = new Date(2027, 0, 2);
const sunday = new Date(2027, 0, 3);
const monday = new Date(2027, 0, 4);

describe('collectionDate', () => {
  it('keeps the due date on a working day', () => {
    expect(collectionDate(monday, mondayToFriday, RescheduleType.NextWorkingDay)).toEqual(monday);
  });

  it('moves over several closed days', () => {
    expect(collectionDate(saturday, mondayToFriday, RescheduleType.NextWorkingDay)).toEqual(monday);
  });

  it('moves back into the previous year', () => {
    expect(collectionDate(sunday, mondayToFriday, RescheduleType.PreviousWorkingDay)).toEqual(new Date(2027, 0, 1));
    const closedFriday = mondayToFriday.map((open, i) => open && i !== 4);
    expect(collectionDate(sunday, closedFriday, RescheduleType.PreviousWorkingDay)).toEqual(new Date(2026, 11, 31));
  });

  it('keeps the closed day when payments stay on the same day', () => {
    expect(collectionDate(sunday, mondayToFriday, RescheduleType.SameDay)).toEqual(sunday);
  });

  it('gives no date for the next meeting day, which depends on the loan', () => {
    expect(collectionDate(sunday, mondayToFriday, RescheduleType.NextMeetingDay)).toBeNull();
  });

  it('gives no date when every day is closed', () => {
    expect(collectionDate(sunday, allClosed, RescheduleType.NextWorkingDay)).toBeNull();
    expect(collectionDate(sunday, allClosed, RescheduleType.PreviousWorkingDay)).toBeNull();
  });
});

describe('buildCalendar', () => {
  it('fills whole weeks from Monday to Sunday', () => {
    const weeks = buildCalendar(monday, monday, mondayToFriday, RescheduleType.NextWorkingDay);

    expect(weeks).toHaveLength(5);
    expect(weeks[0][0].date).toEqual(new Date(2026, 11, 28));
    expect(weeks[4][6].date).toEqual(new Date(2027, 0, 31));
    expect(weeks[0].map((day) => day.inMonth)).toEqual([
      false,
      false,
      false,
      false,
      true,
      true,
      true
    ]);
    expect(weeks.flat().filter((day) => day.isToday)).toEqual([weeks[1][0]]);
  });

  it('lists the closed days a working day collects for, also from outside the shown weeks', () => {
    const weeks = buildCalendar(monday, monday, mondayToFriday, RescheduleType.NextWorkingDay);

    expect(weeks[1][0].receivesFrom).toEqual([
      saturday,
      sunday
    ]);
    expect(weeks[0][0].receivesFrom).toEqual([
      new Date(2026, 11, 26),
      new Date(2026, 11, 27)
    ]);
    expect(weeks[1][1].receivesFrom).toEqual([]);
  });
});
