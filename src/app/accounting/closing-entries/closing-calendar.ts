/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** A date as Fineract returns it: ISO text or `[year, month, day]`. */
export type ApiDate = string | number[];

/** An accounting closure of Fineract. */
export interface Closure {
  id: number;
  officeId: number;
  officeName?: string;
  closingDate: ApiDate;
  comments?: string;
  createdByUsername?: string;
  createdDate?: ApiDate;
}

export interface ClosureOffice {
  id: number;
  name: string;
  parentId?: number;
  openingDate?: ApiDate;
}

/** A closure with its date read. */
export interface OfficeClosure extends Closure {
  date: Date;
}

/** An office with its closures. Closing an office doesn't close its sub-offices, so each one has its own. */
export interface OfficeBooks {
  id: number;
  name: string;
  /** Depth in the office tree. */
  level: number;
  /** Ids of the offices below it, at any depth. */
  subOfficeIds: number[];
  openingDate: Date | null;
  /** Latest first. */
  closures: OfficeClosure[];
  /** Last day that no longer takes entries, or null when the office was never closed. */
  closedThrough: Date | null;
}

/**
 * Whether an office is closed through a date:
 * `later` offices opened after it, `behind` ones are closed through an earlier date only.
 */
export type BooksStatus = 'closed' | 'behind' | 'never' | 'later';

export interface CalendarMonth {
  /** First day of the month. */
  start: Date;
  /** Last day of the month, or today in the current month. Null in future months, which can't be closed yet. */
  through: Date | null;
}

/** Part of a year, in percent of its width. */
export interface YearSpan {
  start: number;
  width: number;
}

/** What the calendar draws for an office in a year. */
export interface OfficeYear {
  closed: YearSpan | null;
  open: YearSpan | null;
  /** Where each closing date is. */
  marks: number[];
}

/** Reads a date without its time zone, so it can't move to the day before. */
export function toDate(value: ApiDate | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  const [
    year,
    month,
    day
  ] = Array.isArray(value) ? value : value.slice(0, 10).split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Adds whole days. The time is dropped, so daylight saving can't change the date. */
export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function dayNumber(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

/** Last day of the month before a date. */
export function lastMonthEnd(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 0);
}

/**
 * Lists the offices in tree order with their closures.
 * @param offices The offices, or null when the user can't read them: the offices of the closures are used instead.
 * @param closures The closures of all the offices. Those of offices that are not in the list are left out, because
 * Fineract returns them also to users of a branch, who must not see or close the offices outside it.
 */
export function toOfficeBooks(offices: ClosureOffice[] | null, closures: Closure[]): OfficeBooks[] {
  const byId = new Map<number, ClosureOffice>(
    (offices ?? []).map((office) => [
      office.id,
      office
    ])
  );
  const closuresOf = new Map<number, OfficeClosure[]>();
  for (const closure of closures) {
    const date = toDate(closure.closingDate);
    if (!date) {
      continue;
    }
    if (!byId.has(closure.officeId)) {
      if (offices) {
        continue;
      }
      byId.set(closure.officeId, { id: closure.officeId, name: closure.officeName ?? `#${closure.officeId}` });
    }
    closuresOf.set(closure.officeId, [
      ...(closuresOf.get(closure.officeId) ?? []),
      { ...closure, date }
    ]);
  }

  const children = new Map<number | null, ClosureOffice[]>();
  for (const office of byId.values()) {
    // The parent is not in the list when the user belongs to a branch.
    const parentId = byId.has(office.parentId) && office.parentId !== office.id ? office.parentId : null;
    children.set(parentId, [
      ...(children.get(parentId) ?? []),
      office
    ]);
  }

  const addOffices = (parentId: number | null, level: number): OfficeBooks[] =>
    [...(children.get(parentId) ?? [])]
      .sort((a, b) => a.name.localeCompare(b.name))
      .flatMap((office) => {
        const below = addOffices(office.id, level + 1);
        const own = (closuresOf.get(office.id) ?? []).sort((a, b) => b.date.getTime() - a.date.getTime());
        return [
          {
            id: office.id,
            name: office.name,
            level,
            subOfficeIds: below.map((subOffice) => subOffice.id),
            openingDate: toDate(office.openingDate),
            closures: own,
            closedThrough: own[0]?.date ?? null
          },
          ...below
        ];
      });
  return addOffices(null, 0);
}

/** Whether an office is closed through a date. */
export function booksStatus(office: OfficeBooks, through: Date): BooksStatus {
  if (office.closedThrough && office.closedThrough >= through) {
    return 'closed';
  }
  if (office.openingDate && office.openingDate > through) {
    return 'later';
  }
  return office.closedThrough ? 'behind' : 'never';
}

/** First day that still takes entries, or null when the office was never closed and its opening date is unknown. */
export function openSince(office: OfficeBooks): Date | null {
  return office.closedThrough ? addDays(office.closedThrough, 1) : office.openingDate;
}

/** Number of days up to today that still take entries. */
export function openDays(office: OfficeBooks, today: Date): number | null {
  const since = openSince(office);
  return since ? Math.max(0, dayNumber(today) - dayNumber(since) + 1) : null;
}

/** The months of a year, with the date each one can be closed through. */
export function yearMonths(year: number, today: Date): CalendarMonth[] {
  return Array.from({ length: 12 }, (_month, index) => {
    const start = new Date(year, index, 1);
    const end = new Date(year, index + 1, 0);
    return { start, through: start > today ? null : end < today ? end : today };
  });
}

/** Where a day starts in the calendar of a year, in percent. Every month has the same width, as in its header. */
export function dayPosition(date: Date, year: number): number {
  if (date.getFullYear() !== year) {
    return date.getFullYear() < year ? 0 : 100;
  }
  const daysInMonth = new Date(year, date.getMonth() + 1, 0).getDate();
  return ((date.getMonth() + (date.getDate() - 1) / daysInMonth) / 12) * 100;
}

/** What the calendar draws for an office: its closed days, then the open ones up to today. */
export function officeYear(office: OfficeBooks, year: number, today: Date): OfficeYear {
  const yearStart = new Date(year, 0, 1);
  const opening = office.openingDate ?? yearStart;
  const openFrom = office.closedThrough ? addDays(office.closedThrough, 1) : opening;
  const span = (from: Date, until: Date): YearSpan | null => {
    const start = dayPosition(from, year);
    const width = dayPosition(until, year) - start;
    return width > 0 ? { start, width } : null;
  };
  return {
    closed: office.closedThrough ? span(opening, openFrom) : null,
    open: span(openFrom, addDays(today, 1)),
    marks: office.closures
      .filter((closure) => closure.date.getFullYear() === year)
      .map((closure) => dayPosition(addDays(closure.date, 1), year))
  };
}
