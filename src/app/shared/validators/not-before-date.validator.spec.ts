/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl } from '@angular/forms';
import { describe, it, expect } from '@jest/globals';
import { notBeforeDateValidator } from './not-before-date.validator';

describe('notBeforeDateValidator', () => {
  const start = new Date(2026, 11, 13);
  const validate = (value: any, earliest: any = start) =>
    notBeforeDateValidator(() => earliest)(new FormControl(value));

  it('should fail for an earlier day', () => {
    expect(validate(new Date(2026, 11, 1))).toEqual({ beforeStartDate: true });
  });

  it('should allow the same day, whatever the time', () => {
    expect(validate(new Date(2026, 11, 13, 23, 59))).toBeNull();
  });

  it('should allow a later day', () => {
    expect(validate(new Date(2027, 0, 1))).toBeNull();
  });

  it('should leave empty values to required', () => {
    expect(validate('')).toBeNull();
    expect(validate(null)).toBeNull();
  });

  it('should not fail while the start date is not set', () => {
    expect(validate(new Date(2026, 11, 1), '')).toBeNull();
    expect(validate(new Date(2026, 11, 1), null)).toBeNull();
  });
});
