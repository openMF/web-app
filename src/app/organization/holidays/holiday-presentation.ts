/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** A date, as Fineract returns it: `[year, month, day]`, or an ISO date. */
export type ApiDate = number[] | string;

/** A holiday, as `GET /holidays` returns it. */
export interface Holiday {
  id: number;
  name: string;
  description?: string;
  fromDate: ApiDate;
  toDate: ApiDate;
  repaymentsRescheduledTo?: ApiDate | null;
  reschedulingType?: number;
  status?: { id: number; code?: string; value?: string };
}

/** The part of an office that the office selector uses. */
export interface HolidayOffice {
  id: number;
  name: string;
  hierarchy?: string;
}

/** Which holidays are shown, by when they take place. */
export type TimingFilter = 'ALL' | 'UPCOMING' | 'ONGOING' | 'COMPLETED';

/** Which holidays are shown, by status. */
export type StatusFilter = 'ALL' | 'ACTIVE' | 'PENDING';

export const TIMING_LABELS: Record<TimingFilter, string> = {
  ALL: 'labels.buttons.All',
  UPCOMING: 'labels.text.Upcoming',
  ONGOING: 'labels.inputs.Ongoing',
  COMPLETED: 'labels.inputs.Completed'
};

export const STATUS_LABELS: Record<StatusFilter, string> = {
  ALL: 'labels.buttons.All',
  ACTIVE: 'labels.status.Active',
  PENDING: 'labels.status.Pending'
};

/** Fineract HolidayStatusType. */
const PENDING_STATUS = 100;
const ACTIVE_STATUS = 300;
const DELETED_STATUS = 600;

/** Fineract RescheduleType: repayments due in the holiday move to the next repayment date. */
const NEXT_REPAYMENT_DATE = 1;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Status of a holiday, or nothing when it is one that this page does not know. */
export function statusOf(holiday: Holiday): StatusFilter | null {
  switch (holiday.status?.id) {
    case ACTIVE_STATUS:
      return 'ACTIVE';
    case PENDING_STATUS:
      return 'PENDING';
    default:
      return null;
  }
}

export function isDeleted(holiday: Holiday): boolean {
  return holiday.status?.id === DELETED_STATUS;
}

export function movesToNextRepaymentDate(holiday: Holiday): boolean {
  return holiday.reschedulingType === NEXT_REPAYMENT_DATE;
}

/**
 * Days since 1970 of a date, to sort and compare by. It does not depend on the time zone.
 * @param date Date to convert.
 * @returns The day, or nothing when there is no valid date.
 */
export function dayNumber(date: ApiDate | Date | null | undefined): number | null {
  if (!date) {
    return null;
  }
  let parts: number[];
  if (date instanceof Date) {
    parts = [
      date.getFullYear(),
      date.getMonth() + 1,
      date.getDate()
    ];
  } else {
    parts = Array.isArray(date) ? date : date.slice(0, 10).split('-').map(Number);
  }
  const [
    year,
    month,
    day
  ] = parts;
  const time = Date.UTC(year, month - 1, day);
  return Number.isNaN(time) ? null : time / MS_PER_DAY;
}

/**
 * A date such as 2026-12-25, so it can be searched whatever the date format and language of the page are.
 * @param date Date to write.
 */
export function isoDate(date: ApiDate | null | undefined): string {
  const day = dayNumber(date);
  return day === null ? '' : new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Number of days of a holiday, counting the first and the last. */
export function durationOf(holiday: Holiday): number {
  const from = dayNumber(holiday.fromDate);
  const to = dayNumber(holiday.toDate);
  return from === null || to === null ? 0 : Math.max(to - from + 1, 0);
}

/**
 * When a holiday takes place, compared to today.
 * @param holiday The holiday.
 * @param today Day number of the business date.
 */
export function timingOf(holiday: Holiday, today: number): TimingFilter | null {
  const from = dayNumber(holiday.fromDate);
  const to = dayNumber(holiday.toDate);
  if (from === null || to === null) {
    return null;
  }
  if (from > today) {
    return 'UPCOMING';
  }
  return to < today ? 'COMPLETED' : 'ONGOING';
}

/** Whether a text has every word of the search. */
export function matchesSearch(text: string, search: string): boolean {
  const searched = text.toLowerCase();
  return search
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => searched.includes(word));
}

/** Depth of an office in the hierarchy, such as 2 for `.18.22.`. */
export function officeDepth(office: HolidayOffice): number {
  return (office.hierarchy ?? '').split('.').filter(Boolean).length;
}

/** The highest office of the ones the user can see, which the page opens with. */
export function topOffice(offices: HolidayOffice[]): HolidayOffice | undefined {
  return offices.reduce<HolidayOffice | undefined>(
    (top, office) => (!top || officeDepth(office) < officeDepth(top) ? office : top),
    undefined
  );
}
