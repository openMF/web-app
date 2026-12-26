/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl } from '@angular/forms';
import { rangeValidator } from './percentage.validator';

describe('rangeValidator', () => {
  it('returns null for null, undefined, and empty string even when 0 is out of range', () => {
    const validator = rangeValidator(1, 100);

    expect(validator(new FormControl(null))).toBeNull();
    expect(validator(new FormControl(undefined))).toBeNull();
    expect(validator(new FormControl(''))).toBeNull();
  });

  it('still validates 0 against the range bounds', () => {
    expect(rangeValidator(0, 100)(new FormControl(0))).toBeNull();
    expect(rangeValidator(1, 100)(new FormControl(0))).toEqual({ range: true });
    expect(rangeValidator(-10, -1)(new FormControl(0))).toEqual({ range: true });
  });

  it('returns null for values within range (inclusive)', () => {
    const validator = rangeValidator(0, 100);

    expect(validator(new FormControl(0))).toBeNull();
    expect(validator(new FormControl(50))).toBeNull();
    expect(validator(new FormControl(100))).toBeNull();
    expect(validator(new FormControl('42.5'))).toBeNull();
  });

  it('returns range error for out-of-range or NaN values', () => {
    const validator = rangeValidator(0, 100);

    expect(validator(new FormControl(-0.01))).toEqual({ range: true });
    expect(validator(new FormControl(100.01))).toEqual({ range: true });
    expect(validator(new FormControl(NaN))).toEqual({ range: true });
    expect(validator(new FormControl('abc'))).toEqual({ range: true });
  });
});
