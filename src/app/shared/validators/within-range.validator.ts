/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** Inclusive limits for a number. A missing side is not checked. */
export interface NumberRange {
  min?: number | null;
  max?: number | null;
}

/**
 * Builds a range from two limits the server may leave out, keeping only real numbers.
 * @param min Lowest allowed value, if any
 * @param max Highest allowed value, if any
 */
export function numberRange(min: unknown, max: unknown): NumberRange {
  const asLimit = (value: unknown): number | null =>
    typeof value === 'number' && Number.isFinite(value) ? value : null;
  return { min: asLimit(min), max: asLimit(max) };
}

/**
 * Reads the number a control holds: a number, or text with a dot or a comma as the decimal sign.
 * Returns null for an empty value or text that is not a number, which other validators report.
 * @param value Value of the control
 */
function numberIn(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== 'string' || value.trim() === '') {
    return null;
  }
  const parsed = Number(value.trim().replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Translation key of the message for an `outOfRange` error. Its parameters are `field`, `min` and `max`.
 * @param range Limits the error carries
 */
export function outOfRangeMessageKey(range: NumberRange): string {
  const hasMin = range.min !== null && range.min !== undefined;
  const hasMax = range.max !== null && range.max !== undefined;
  if (hasMin && hasMax) {
    return 'errors.validation.mustBeBetween';
  }
  return hasMax ? 'errors.validation.mustBeAtMost' : 'errors.validation.mustBeAtLeast';
}

/**
 * Rejects a number outside an inclusive range with `{ outOfRange: { min, max } }`. The range is read
 * on every check, so the limits can change (for example when another product is picked) without
 * replacing the validator. A range with neither limit accepts everything.
 * @param range Returns the current limits
 */
export function withinRangeValidator(range: () => NumberRange | null | undefined): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const limits = range();
    const value = numberIn(control.value);
    if (!limits || value === null) {
      return null;
    }
    const min = limits.min ?? null;
    const max = limits.max ?? null;
    if ((min !== null && value < min) || (max !== null && value > max)) {
      return { outOfRange: { min, max } };
    }
    return null;
  };
}
