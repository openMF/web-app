/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** A date, as Fineract returns it: `[year, month, day]`, or an ISO date. */
export type ApiDate = number[] | string;

/** The rate that applies from a date until the next period starts. */
export interface FloatingRatePeriod {
  id?: number;
  fromDate: ApiDate;
  interestRate: number;
  isDifferentialToBaseLendingRate?: boolean;
  isActive?: boolean;
}

/** A floating rate. `GET /floatingrates` leaves out the periods, `GET /floatingrates/{id}` has them. */
export interface FloatingRate {
  id: number;
  name: string;
  isBaseLendingRate: boolean;
  isActive: boolean;
  createdBy?: string;
  createdOn?: ApiDate;
  modifiedBy?: string;
  modifiedOn?: ApiDate;
  ratePeriods?: FloatingRatePeriod[] | null;
}

/** Which floating rates are shown, by status. */
export type StatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE';

export const STATUS_LABELS: Record<StatusFilter, string> = {
  ALL: 'labels.buttons.All',
  ACTIVE: 'labels.catalogs.Active',
  INACTIVE: 'labels.catalogs.Inactive'
};

/** When a period applies, compared to today. */
export type PeriodTiming = 'UPCOMING' | 'CURRENT' | 'PREVIOUS';

export const TIMING_LABELS: Record<PeriodTiming, string> = {
  UPCOMING: 'labels.text.Upcoming',
  CURRENT: 'labels.inputs.Current',
  PREVIOUS: 'labels.inputs.Previous'
};

/** A period with when it applies. */
export interface TimedPeriod extends FloatingRatePeriod {
  timing: PeriodTiming;
  /** Shown before the rate: a differential rate is added to the base lending rate. */
  sign: '+' | '';
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function statusOf(rate: FloatingRate): 'ACTIVE' | 'INACTIVE' {
  return rate.isActive ? 'ACTIVE' : 'INACTIVE';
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
 * The periods of a floating rate, latest first. A period applies until the next one starts,
 * so the current one is the latest that has already started.
 * @param periods Periods, in any order.
 * @param today Day number of the business date.
 */
export function timePeriods(periods: FloatingRatePeriod[] | null | undefined, today: number): TimedPeriod[] {
  const latestFirst = (periods ?? [])
    .filter((period) => period.isActive !== false)
    .sort((a, b) => (dayNumber(b.fromDate) ?? 0) - (dayNumber(a.fromDate) ?? 0));
  const current = latestFirst.findIndex((period) => (dayNumber(period.fromDate) ?? 0) <= today);
  return latestFirst.map((period, index) => {
    let timing: PeriodTiming = 'PREVIOUS';
    if (current === -1 || index < current) {
      timing = 'UPCOMING';
    } else if (index === current) {
      timing = 'CURRENT';
    }
    const sign = period.isDifferentialToBaseLendingRate && period.interestRate >= 0 ? '+' : '';
    return { ...period, timing, sign };
  });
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
