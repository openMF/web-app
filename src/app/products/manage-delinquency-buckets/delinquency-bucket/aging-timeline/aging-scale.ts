/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** A delinquency range as Fineract sends it. Without a maximum, the range has no end. */
export interface AgingRange {
  id: number;
  classification: string;
  minimumAgeDays: number;
  maximumAgeDays?: number | null;
}

/** The days shown on a timeline, from day 1 to `end`. */
export interface AgingScale {
  end: number;
  ticks: number[];
}

/** A part of a timeline: a range, or a gap when no range covers its days. */
export interface AgingSegment {
  range?: AgingRange;
  from: number;
  to: number | null;
  /** Position and size on the timeline, in percent. */
  start: number;
  width: number;
  /** How late the first day is, from 0 to 100. The same day has the same shade on every timeline. */
  severity: number;
}

const TICK_STEPS = [
  1,
  5,
  10,
  30,
  60,
  90,
  180,
  365,
  730
];
const MAX_TICKS = 8;
/** Ranges that start on this day or later have the darkest shade. */
const DARKEST_DAY = 181;

const lastDay = (range: AgingRange): number => range.maximumAgeDays ?? Infinity;

/** The ranges from the first day to the last, without changing the given list. */
export function sortRanges(ranges: readonly AgingRange[]): AgingRange[] {
  return [...ranges].sort((a, b) => a.minimumAgeDays - b.minimumAgeDays);
}

/** Whether both ranges cover the same day. Fineract refuses a bucket with such ranges. */
export function overlaps(a: AgingRange, b: AgingRange): boolean {
  return Math.max(a.minimumAgeDays, b.minimumAgeDays) <= Math.min(lastDay(a), lastDay(b));
}

/** The range that a loan falls in after the given number of delinquent days. */
export function rangeOnDay(ranges: readonly AgingRange[], day: number): AgingRange | undefined {
  return ranges.find((range) => range.minimumAgeDays <= day && day <= lastDay(range));
}

/** A scale that fits all the given ranges, with some room for those that have no end. */
export function toScale(ranges: readonly AgingRange[]): AgingScale {
  const known = Math.max(1, ...ranges.map((range) => range.maximumAgeDays ?? range.minimumAgeDays));
  const needsRoom = !ranges.length || ranges.some((range) => range.maximumAgeDays == null);
  const end = needsRoom ? Math.max(30, Math.ceil(known * 1.25)) : known;
  const step = TICK_STEPS.find((candidate) => end / candidate <= MAX_TICKS) ?? Math.ceil(end / MAX_TICKS);
  const ticks = Array.from({ length: Math.floor(end / step) }, (_, index) => (index + 1) * step);
  return { end, ticks };
}

/** The parts of the timeline of a bucket, with the gaps before and between its ranges. */
export function toSegments(ranges: readonly AgingRange[], scale: AgingScale): AgingSegment[] {
  const segments: AgingSegment[] = [];
  let nextDay = 1;
  for (const range of sortRanges(ranges)) {
    if (range.minimumAgeDays > nextDay) {
      segments.push(toSegment(nextDay, range.minimumAgeDays - 1, scale));
    }
    segments.push(toSegment(range.minimumAgeDays, range.maximumAgeDays ?? null, scale, range));
    nextDay = Math.max(nextDay, lastDay(range) + 1);
  }
  return segments;
}

function toSegment(from: number, to: number | null, scale: AgingScale, range?: AgingRange): AgingSegment {
  const start = ((from - 1) / scale.end) * 100;
  const end = (Math.min(to ?? scale.end, scale.end) / scale.end) * 100;
  const severity = Math.min(100, Math.round(((from - 1) / (DARKEST_DAY - 1)) * 100));
  return { range, from, to, start, width: Math.max(0, end - start), severity };
}

/** Where a slider from day 1 to the end of the scale has its thumb, in percent. */
export function dayPosition(day: number, scale: AgingScale): number {
  return scale.end > 1 ? ((day - 1) / (scale.end - 1)) * 100 : 0;
}

/** The days as text, such as "31 – 60", or "91+" without an end. */
export function formatDays(from: number, to?: number | null): string {
  if (to == null) {
    return `${from}+`;
  }
  return from === to ? `${from}` : `${from} – ${to}`;
}
