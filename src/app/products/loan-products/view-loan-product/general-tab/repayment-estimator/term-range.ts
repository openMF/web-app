/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** What the product allows for one term. */
export interface TermRange {
  min: number | null;
  max: number | null;
}

const SLIDER_STEPS = 100;

/** Positions of a slider that always reaches both limits, or null when the product leaves the term open. */
export function sliderScale({ min, max }: TermRange, smallestStep: number): { step: number; last: number } | null {
  if (min === null || max === null || max <= min) {
    return null;
  }
  const rough = (max - min) / SLIDER_STEPS;
  const step = Math.max(10 ** Math.floor(Math.log10(rough)), smallestStep);
  return { step, last: Math.ceil(Number(((max - min) / step).toFixed(6))) };
}

export function valueAt(position: number, { min, max }: TermRange, { step, last }: { step: number; last: number }) {
  return position >= last ? max : Number((min + position * step).toPrecision(12));
}

export function positionOf(value: number, { min, max }: TermRange, { step, last }: { step: number; last: number }) {
  return value >= max ? last : Math.min(Math.max(Math.round((value - min) / step), 0), last);
}
