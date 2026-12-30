/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  MeetingRule,
  needsEarlierStartDate,
  nextMeetingDates,
  readMeetingRule,
  skipsMonths
} from './meeting-recurrence';

const iso = (date: Date) =>
  [
    date.getFullYear(),
    date.getMonth() + 1,
    date.getDate()
  ]
    .map((part) => `${part}`.padStart(2, '0'))
    .join('-');

const list = (rule: MeetingRule, startDate: Date, count = 4, from = startDate) =>
  nextMeetingDates(rule, startDate, from, count).map(iso);

describe('meeting recurrence', () => {
  // The expected dates of these cases were read from the server.
  it('lists the 2nd Tuesday of each month', () => {
    expect(list({ frequency: 3, interval: 1, week: 2, weekday: 2 }, new Date(2027, 0, 5))).toEqual([
      '2027-01-12',
      '2027-02-09',
      '2027-03-09',
      '2027-04-13'
    ]);
  });

  it('lists the last Friday of each month', () => {
    expect(list({ frequency: 3, interval: 1, week: -1, weekday: 5 }, new Date(2027, 0, 5))).toEqual([
      '2027-01-29',
      '2027-02-26',
      '2027-03-26',
      '2027-04-30'
    ]);
  });

  it('starts next month when the day of the first month is before the start date', () => {
    expect(list({ frequency: 3, interval: 1, dayOfMonth: 15 }, new Date(2027, 0, 20), 2)).toEqual([
      '2027-02-15',
      '2027-03-15'
    ]);
  });

  it('leaves out the months without the day', () => {
    expect(list({ frequency: 3, interval: 1, dayOfMonth: 31 }, new Date(2027, 0, 31), 6)).toEqual([
      '2027-01-31',
      '2027-03-31',
      '2027-05-31',
      '2027-07-31',
      '2027-08-31',
      '2027-10-31'
    ]);
  });

  it('lists the last day of each month', () => {
    expect(list({ frequency: 3, interval: 1, dayOfMonth: -1 }, new Date(2027, 0, 10), 3)).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31'
    ]);
  });

  it('lists daily, weekly and yearly meetings with their interval', () => {
    const startDate = new Date(2027, 0, 6);
    expect(list({ frequency: 1, interval: 3 }, startDate, 2)).toEqual([
      '2027-01-06',
      '2027-01-09'
    ]);
    // The Monday of the first week is before the start date.
    expect(list({ frequency: 2, interval: 2, weekday: 1 }, startDate, 2)).toEqual([
      '2027-01-18',
      '2027-02-01'
    ]);
    expect(list({ frequency: 4, interval: 1 }, new Date(2028, 1, 29), 2)).toEqual([
      '2028-02-29',
      '2032-02-29'
    ]);
  });

  it('lists only dates from the given day on', () => {
    expect(
      list({ frequency: 3, interval: 1, dayOfMonth: 15 }, new Date(2020, 0, 15), 1, new Date(2027, 0, 16))
    ).toEqual(['2027-02-15']);
  });

  it('finds the rules that the server moves to the day of a late start date', () => {
    const late = new Date(2027, 0, 29);
    const lastFriday = { frequency: 3, interval: 1, week: -1, weekday: 5 };
    expect(needsEarlierStartDate(lastFriday, late)).toBe(true);
    expect(needsEarlierStartDate({ ...lastFriday, week: 4 }, late)).toBe(true);
    expect(needsEarlierStartDate({ frequency: 3, interval: 1, dayOfMonth: 28 }, late)).toBe(true);
    expect(needsEarlierStartDate({ frequency: 3, interval: 1, dayOfMonth: -1 }, late)).toBe(true);

    expect(needsEarlierStartDate({ frequency: 3, interval: 1, dayOfMonth: -1 }, new Date(2027, 0, 31))).toBe(false);
    expect(needsEarlierStartDate({ frequency: 3, interval: 1, dayOfMonth: 29 }, late)).toBe(false);
    expect(needsEarlierStartDate({ ...lastFriday, week: 2 }, late)).toBe(false);
    expect(needsEarlierStartDate(lastFriday, new Date(2027, 0, 28))).toBe(false);
  });

  it('knows whether the day is missing in some months', () => {
    expect(skipsMonths({ frequency: 3, interval: 1, dayOfMonth: 31 }, new Date(2027, 0, 31))).toBe(true);
    expect(skipsMonths({ frequency: 3, interval: 1, dayOfMonth: 29 }, new Date(2027, 0, 29))).toBe(true);
    expect(skipsMonths({ frequency: 3, interval: 1, dayOfMonth: 28 }, new Date(2027, 0, 28))).toBe(false);
    // January, March (day 31) and so on: every second month from January lacks it in September and November.
    expect(skipsMonths({ frequency: 3, interval: 2, dayOfMonth: 31 }, new Date(2027, 0, 31))).toBe(true);
  });

  it('reads the rule of a saved meeting', () => {
    const startDate = new Date(2027, 0, 31);
    const monthly = { frequency: { id: 3 }, interval: -1 };
    expect(
      readMeetingRule({ ...monthly, repeatsOnDay: { id: 2 }, repeatsOnNthDayOfMonth: { id: 2 } }, startDate)
    ).toEqual({ frequency: 3, interval: 1, week: 2, weekday: 2 });
    expect(
      readMeetingRule(
        { ...monthly, repeatsOnDay: { id: 0 }, repeatsOnNthDayOfMonth: { id: -2 }, repeatsOnDayOfMonth: 15 },
        startDate
      )
    ).toEqual({ frequency: 3, interval: 1, dayOfMonth: 15 });
    expect(readMeetingRule(monthly, startDate)).toEqual({ frequency: 3, interval: 1, dayOfMonth: 31 });
    expect(readMeetingRule({ frequency: { id: 2 }, interval: 2, repeatsOnDay: { id: 4 } }, startDate)).toEqual({
      frequency: 2,
      interval: 2,
      weekday: 4
    });
  });
});
