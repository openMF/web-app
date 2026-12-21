/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl } from '@angular/forms';

import { NumberRange, numberRange, outOfRangeMessageKey, withinRangeValidator } from './within-range.validator';

describe('withinRangeValidator', () => {
  const check = (value: unknown, range: NumberRange | null) =>
    withinRangeValidator(() => range)(new FormControl(value));

  it.each([
    [1000],
    [3000],
    [5000],
    ['1000'],
    [' 4999.99 '],
    ['2500,5']
  ])('accepts %p inside an inclusive range of 1000 to 5000', (value) => {
    expect(check(value, { min: 1000, max: 5000 })).toBeNull();
  });

  it.each([
    [999.99],
    [5000.01],
    ['10000'],
    ['0,5']
  ])('rejects %p outside a range of 1000 to 5000 and names the limits', (value) => {
    expect(check(value, { min: 1000, max: 5000 })).toEqual({ outOfRange: { min: 1000, max: 5000 } });
  });

  it('checks only the side of the range that is set', () => {
    expect(check(1, { min: null, max: 12 })).toBeNull();
    expect(check(13, { min: null, max: 12 })).toEqual({ outOfRange: { min: null, max: 12 } });
    expect(check(100, { min: 6 })).toBeNull();
    expect(check(5, { min: 6 })).toEqual({ outOfRange: { min: 6, max: null } });
  });

  it.each([
    [{}],
    [null],
    [undefined]
  ])('accepts any number when there is no range (%p)', (range) => {
    expect(check(1_000_000, range as NumberRange | null)).toBeNull();
  });

  it.each([
    [''],
    ['   '],
    [null],
    [undefined],
    ['abc'],
    [Number.NaN]
  ])('leaves an empty or non-numeric value (%p) to the other validators', (value) => {
    expect(check(value, { min: 1, max: 3 })).toBeNull();
  });

  it('reads the range on every check, so new limits apply without a new validator', () => {
    let range: NumberRange = { min: 1, max: 3 };
    const control = new FormControl(
      10,
      withinRangeValidator(() => range)
    );
    expect(control.hasError('outOfRange')).toBe(true);

    range = { min: 1, max: 20 };
    control.updateValueAndValidity();

    expect(control.valid).toBe(true);
  });
});

describe('numberRange', () => {
  it('keeps limits that are numbers', () => {
    expect(numberRange(1000, 5000)).toEqual({ min: 1000, max: 5000 });
    expect(numberRange(0, 0)).toEqual({ min: 0, max: 0 });
  });

  it.each([
    [undefined],
    [null],
    ['10'],
    [Number.NaN],
    [Number.POSITIVE_INFINITY]
  ])('drops a limit the server left out or sent as %p', (limit) => {
    expect(numberRange(limit, limit)).toEqual({ min: null, max: null });
  });
});

describe('outOfRangeMessageKey', () => {
  it('describes a range with both limits', () => {
    expect(outOfRangeMessageKey({ min: 6, max: 12 })).toBe('errors.validation.mustBeBetween');
  });

  it('describes a range with only a lower limit', () => {
    expect(outOfRangeMessageKey({ min: 6, max: null })).toBe('errors.validation.mustBeAtLeast');
  });

  it('describes a range with only an upper limit', () => {
    expect(outOfRangeMessageKey({ min: null, max: 12 })).toBe('errors.validation.mustBeAtMost');
  });
});
