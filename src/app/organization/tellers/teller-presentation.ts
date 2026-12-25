/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** A date, as Fineract returns it: `[year, month, day]`, or an ISO date. */
export type ApiDate = number[] | string;

/** A teller, as `GET /tellers` returns it. */
export interface Teller {
  id: number;
  name: string;
  description?: string;
  officeId?: number;
  officeName?: string;
  startDate?: ApiDate | null;
  endDate?: ApiDate | null;
  status?: string;
}

/** A cashier, as `GET /tellers/{id}/cashiers` returns it. */
export interface Cashier {
  id: number;
  staffName?: string;
  startDate?: ApiDate | null;
  endDate?: ApiDate | null;
  isFullDay?: boolean;
}

/** Status of a teller. */
export type TellerStatus = 'ACTIVE' | 'INACTIVE' | 'PENDING' | 'CLOSED';

/** Which tellers are shown, by status. */
export type StatusFilter = 'ALL' | TellerStatus;

export const STATUS_LABELS: Record<StatusFilter, string> = {
  ALL: 'labels.buttons.All',
  ACTIVE: 'labels.inputs.Active',
  INACTIVE: 'labels.catalogs.Inactive',
  PENDING: 'labels.status.Pending',
  CLOSED: 'labels.status.Closed'
};

/** A period of a teller that today is not in. */
export type OutsidePeriod = 'UPCOMING' | 'EXPIRED';

export const PERIOD_LABELS: Record<OutsidePeriod, string> = {
  UPCOMING: 'labels.text.Upcoming',
  EXPIRED: 'labels.inputs.Expired'
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Status of a teller. One that this page does not know counts as inactive. */
export function statusOf(teller: Teller): TellerStatus {
  switch (teller.status) {
    case 'ACTIVE':
    case 'PENDING':
    case 'CLOSED':
      return teller.status;
    default:
      return 'INACTIVE';
  }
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
 * A date such as 2026-12-25, so it can be searched whatever the date format and language from Settings are.
 * @param date Date to convert.
 * @returns The ISO date, or an empty text when there is no valid date.
 */
export function isoDate(date: ApiDate | null | undefined): string {
  const day = dayNumber(date);
  return day === null ? '' : new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

/**
 * Whether the period of a teller is still to start, or is over.
 * @param teller The teller.
 * @param today Day number of the business date.
 * @returns Nothing when the period includes today.
 */
export function outsidePeriodOf(teller: Teller, today: number): OutsidePeriod | null {
  const start = dayNumber(teller.startDate);
  const end = dayNumber(teller.endDate);
  if (start !== null && start > today) {
    return 'UPCOMING';
  }
  return end !== null && end < today ? 'EXPIRED' : null;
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
