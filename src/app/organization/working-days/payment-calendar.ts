/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Ids of the repayment reschedule types of Fineract. */
export enum RescheduleType {
  SameDay = 1,
  NextWorkingDay = 2,
  NextMeetingDay = 3,
  PreviousWorkingDay = 4
}

/** One date of the calendar. */
export interface CalendarDay {
  date: Date;
  /** False for the dates of the previous and next month that fill the first and last week. */
  inMonth: boolean;
  isToday: boolean;
  isWorkingDay: boolean;
  /** When a payment due on this closed day is collected. Null on working days, or when it depends on the loan. */
  movedTo: Date | null;
  /** The closed days whose payments are collected on this day. */
  receivesFrom: Date[];
}

/** Adds whole days. The time is dropped, so daylight saving can't change the date. */
export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Position of a date in a week that starts on Monday. */
export function weekdayIndex(date: Date): number {
  return (date.getDay() + 6) % 7;
}

/**
 * Finds when a payment is collected.
 * @param {Date} date Due date.
 * @param {boolean[]} workingDays Working days from Monday to Sunday.
 * @param {number} rescheduleType Repayment reschedule type id.
 * @returns {Date | null} Null when the weekly pattern alone can't tell the date.
 */
export function collectionDate(date: Date, workingDays: boolean[], rescheduleType: number): Date | null {
  if (workingDays[weekdayIndex(date)] || rescheduleType === RescheduleType.SameDay) {
    return addDays(date, 0);
  }
  const step =
    rescheduleType === RescheduleType.NextWorkingDay
      ? 1
      : rescheduleType === RescheduleType.PreviousWorkingDay
        ? -1
        : 0;
  if (!step || !workingDays.includes(true)) {
    return null;
  }
  let moved = addDays(date, step);
  while (!workingDays[weekdayIndex(moved)]) {
    moved = addDays(moved, step);
  }
  return moved;
}

/**
 * Builds the weeks of a month, from Monday to Sunday.
 * @param {Date} month Any date of the month.
 * @param {Date} today Date to mark as today.
 * @param {boolean[]} workingDays Working days from Monday to Sunday.
 * @param {number} rescheduleType Repayment reschedule type id.
 */
export function buildCalendar(
  month: Date,
  today: Date,
  workingDays: boolean[],
  rescheduleType: number
): CalendarDay[][] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = addDays(first, -weekdayIndex(first));
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const weekCount = Math.ceil((weekdayIndex(first) + daysInMonth) / 7);

  // Payments can also arrive from closed days just outside the shown weeks.
  const received = new Map<number, Date[]>();
  for (let i = -7; i < (weekCount + 1) * 7; i++) {
    const date = addDays(start, i);
    const movedTo = collectionDate(date, workingDays, rescheduleType);
    if (movedTo && movedTo.getTime() !== date.getTime()) {
      received.set(movedTo.getTime(), [
        ...(received.get(movedTo.getTime()) ?? []),
        date
      ]);
    }
  }

  return Array.from({ length: weekCount }, (_week, week) =>
    Array.from({ length: 7 }, (_day, day) => {
      const date = addDays(start, week * 7 + day);
      const isWorkingDay = workingDays[day];
      return {
        date,
        inMonth: date.getMonth() === month.getMonth(),
        isToday: date.getTime() === addDays(today, 0).getTime(),
        isWorkingDay,
        movedTo: isWorkingDay ? null : collectionDate(date, workingDays, rescheduleType),
        receivesFrom: received.get(date.getTime()) ?? []
      };
    })
  );
}
