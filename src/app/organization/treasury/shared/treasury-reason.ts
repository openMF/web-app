/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl, Validators } from '@angular/forms';

/** Characters that the backend stores of a reason. */
export const REASON_LENGTH = 1000;

export function reasonControl(required: boolean): FormControl<string> {
  return new FormControl('', {
    nonNullable: true,
    validators: [
      Validators.maxLength(REASON_LENGTH),
      ...(required
        ? [
            Validators.required,
            // `oneLine` drops control characters, so they are no reason.
            Validators.pattern(/[^\s\p{Cc}]/u)
          ]
        : [])
    ]
  });
}

/** The backend stores a reason as one line and refuses control characters such as line breaks. */
export function oneLine(reason: string): string | null {
  return reason.replace(/\p{Cc}+/gu, ' ').trim() || null;
}
