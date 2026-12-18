/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/** Strips the time, so the same day compares as equal. */
function startOfDay(value: Date): number {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
}

/**
 * Fails with `beforeStartDate` when the date is earlier than the date `start` returns.
 * The same day is allowed. Empty values are left to `required`.
 * @param {() => Date | null | undefined} start Returns the earliest allowed date.
 * @returns {ValidatorFn} The validator.
 */
export function notBeforeDateValidator(start: () => Date | null | undefined): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = control.value;
    const earliest = start();
    if (!(value instanceof Date) || !(earliest instanceof Date)) {
      return null;
    }
    return startOfDay(value) < startOfDay(earliest) ? { beforeStartDate: true } : null;
  };
}
