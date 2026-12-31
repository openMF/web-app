/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Ids of the frequency options in the calendar template. */
export const MeetingFrequency = { DAILY: 1, WEEKLY: 2, MONTHLY: 3, YEARLY: 4 } as const;

/** Values of repeatsOnNthDayOfMonth that are not a week of the month (1 to 4). */
export const LAST = -1;
export const ON_DAY = -2;

/** The latest day that every month has. */
export const SHORTEST_MONTH = 28;

/** When a meeting takes place. Only the fields of its frequency are set. */
export interface MeetingRule {
  frequency: number;
  interval: number;
  /** Weekday of a weekly or an nth weekday meeting: 1 (Monday) to 7 (Sunday). */
  weekday?: number;
  /** Week of the month of a monthly weekday meeting: 1 to 4, or -1 for the last one. */
  week?: number;
  /** Day of the month of any other monthly meeting: 1 to 31, or -1 for the last day. */
  dayOfMonth?: number;
}

/**
 * Reads the rule of a saved meeting.
 * @param {any} calendar Calendar as returned by the calendars API.
 * @param {Date} startDate Start date of the meeting. A monthly meeting without a rule repeats on this day.
 */
export function readMeetingRule(calendar: any, startDate: Date): MeetingRule {
  const frequency = calendar.frequency?.id;
  // An interval of 1 is saved without an interval and comes back as -1.
  const interval = calendar.interval > 0 ? calendar.interval : 1;
  const weekday = calendar.repeatsOnDay?.id || undefined;
  if (frequency === MeetingFrequency.WEEKLY) {
    return { frequency, interval, weekday };
  }
  if (frequency === MeetingFrequency.MONTHLY) {
    const week = calendar.repeatsOnNthDayOfMonth?.id;
    if (weekday && (week === LAST || week > 0)) {
      return { frequency, interval, week, weekday };
    }
    return { frequency, interval, dayOfMonth: calendar.repeatsOnDayOfMonth || startDate?.getDate() };
  }
  return { frequency, interval };
}

/**
 * Lists the dates on which a meeting takes place, the way the server creates them. A month or year without the day
 * is left out.
 * @param {MeetingRule} rule When the meeting takes place.
 * @param {Date} startDate Start date of the meeting.
 * @param {Date} from Earliest date to list.
 * @param {number} count Number of dates to list.
 */
export function nextMeetingDates(rule: MeetingRule, startDate: Date, from: Date, count: number): Date[] {
  const dates: Date[] = [];
  const earliest = from > startDate ? from : startDate;
  // The limit only guards against a rule that never matches.
  for (let step = 0; dates.length < count && step < 40000; step++) {
    const date = meetingDate(rule, startDate, step * rule.interval);
    if (date && date >= earliest) {
      dates.push(date);
    }
  }
  return dates;
}

/**
 * Whether the server would move meetings of this rule to a wrong day. When a monthly meeting starts on day 29, 30 or
 * 31, the server puts every date from the 28th on back on the day of the start date.
 */
export function needsEarlierStartDate(rule: MeetingRule, startDate: Date): boolean {
  const startDay = startDate.getDate();
  if (rule.frequency !== MeetingFrequency.MONTHLY || startDay <= SHORTEST_MONTH) {
    return false;
  }
  if (rule.week) {
    return rule.week === LAST || rule.week === 4;
  }
  return rule.dayOfMonth === SHORTEST_MONTH || (rule.dayOfMonth === LAST && startDay < 31);
}

/** The meeting date a number of days, weeks, months or years after the start date, if there is one. */
function meetingDate(rule: MeetingRule, startDate: Date, offset: number): Date | null {
  const year = startDate.getFullYear();
  const month = startDate.getMonth();
  const day = startDate.getDate();
  switch (rule.frequency) {
    case MeetingFrequency.DAILY:
      return new Date(year, month, day + offset);
    case MeetingFrequency.WEEKLY:
      return new Date(year, month, day - weekdayOf(startDate) + rule.weekday + offset * 7);
    case MeetingFrequency.MONTHLY:
      return rule.week
        ? nthWeekday(year, month + offset, rule.week, rule.weekday)
        : dayOfMonth(year, month + offset, rule.dayOfMonth);
    case MeetingFrequency.YEARLY:
      return dayOfMonth(year + offset, month, day);
    default:
      return null;
  }
}

function dayOfMonth(year: number, month: number, day: number): Date | null {
  const lastDay = new Date(year, month + 1, 0);
  if (day === LAST) {
    return lastDay;
  }
  return day <= lastDay.getDate() ? new Date(year, month, day) : null;
}

function nthWeekday(year: number, month: number, week: number, weekday: number): Date {
  if (week === LAST) {
    const lastDay = new Date(year, month + 1, 0);
    return new Date(year, month + 1, -((weekdayOf(lastDay) - weekday + 7) % 7));
  }
  const firstDay = new Date(year, month, 1);
  return new Date(year, month, 1 + ((weekday - weekdayOf(firstDay) + 7) % 7) + (week - 1) * 7);
}

/** 1 (Monday) to 7 (Sunday). */
function weekdayOf(date: Date): number {
  return date.getDay() || 7;
}

/** Whether a monthly meeting has no date in some months, e.g. on day 31. */
export function skipsMonths(rule: MeetingRule, startDate: Date): boolean {
  if (rule.frequency !== MeetingFrequency.MONTHLY || !(rule.dayOfMonth > SHORTEST_MONTH)) {
    return false;
  }
  // Four years include a leap year. After 12 meetings the months of the year repeat.
  return Array.from({ length: 48 }).some((_, step) => !meetingDate(rule, startDate, step * rule.interval));
}
