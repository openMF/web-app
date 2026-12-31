/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl, FormGroup, ValidationErrors } from '@angular/forms';
import { describe, expect, it } from '@jest/globals';
import { minNumberValueValidator } from './min-number-value.validator';

type ControlValue = number | string | null | undefined;

describe('minNumberValueValidator', () => {
  function validate(
    controlValue: ControlValue,
    minValue: ControlValue,
    minControlName = 'minValue'
  ): ValidationErrors | null {
    const formGroup = new FormGroup({
      minValue: new FormControl<ControlValue>(minValue),
      value: new FormControl<ControlValue>(controlValue)
    });
    return minNumberValueValidator(minControlName)(formGroup.controls.value);
  }

  it('should return null when control has no parent', () => {
    const control = new FormControl<number>(5);
    expect(minNumberValueValidator('minValue')(control)).toBeNull();
  });

  it('should return null when minControlName is not found in parent form group', () => {
    expect(validate(5, 10, 'nonExistentControl')).toBeNull();
  });

  it.each<{ label: string; value: ControlValue }>([
    { label: 'null', value: null },
    { label: 'undefined', value: undefined },
    { label: 'empty string', value: '' },
    { label: 'zero', value: 0 }
  ])('should return null when control value is empty/falsy ($label)', ({ value }) => {
    expect(validate(value, 10)).toBeNull();
  });

  it.each<{ label: string; minValue: ControlValue; controlValue: ControlValue }>([
    { label: 'minControl is null with positive control value', minValue: null, controlValue: 10 },
    { label: 'minControl is null with negative control value', minValue: null, controlValue: -5 },
    { label: 'minControl is undefined with positive control value', minValue: undefined, controlValue: 10 },
    { label: 'minControl is undefined with negative control value', minValue: undefined, controlValue: -5 }
  ])('should return null when $label', ({ minValue, controlValue }) => {
    expect(validate(controlValue, minValue)).toBeNull();
  });

  it.each<{ controlValue: number; minValue: number; expected: ValidationErrors | null }>([
    { controlValue: 5, minValue: 10, expected: { minValue: { requiredMin: 10, actual: 5 } } },
    { controlValue: 10, minValue: 10, expected: null },
    { controlValue: 15, minValue: 10, expected: null },
    { controlValue: -5, minValue: 0, expected: { minValue: { requiredMin: 0, actual: -5 } } }
  ])('should compare numeric values (control=$controlValue, min=$minValue)', ({ controlValue, minValue, expected }) => {
    expect(validate(controlValue, minValue)).toEqual(expected);
  });

  it.each<{ label: string; controlValue: ControlValue; minValue: ControlValue; expected: ValidationErrors | null }>([
    {
      label: "control='5', min='10'",
      controlValue: '5',
      minValue: '10',
      expected: { minValue: { requiredMin: 10, actual: 5 } }
    },
    { label: "control='10', min='10'", controlValue: '10', minValue: '10', expected: null },
    { label: "control='15', min='10'", controlValue: '15', minValue: '10', expected: null },
    {
      label: "control=5, min='10'",
      controlValue: 5,
      minValue: '10',
      expected: { minValue: { requiredMin: 10, actual: 5 } }
    },
    {
      label: "control='5', min=10",
      controlValue: '5',
      minValue: 10,
      expected: { minValue: { requiredMin: 10, actual: 5 } }
    }
  ])('should coerce string numeric inputs cleanly ($label)', ({ controlValue, minValue, expected }) => {
    expect(validate(controlValue, minValue)).toEqual(expected);
  });

  it.each<{ controlValue: number; minValue: number; expected: ValidationErrors | null }>([
    { controlValue: -10, minValue: -5, expected: { minValue: { requiredMin: -5, actual: -10 } } },
    { controlValue: -5, minValue: -5, expected: null },
    { controlValue: -3, minValue: -5, expected: null }
  ])(
    'should compare negative numbers accurately (control=$controlValue, min=$minValue)',
    ({ controlValue, minValue, expected }) => {
      expect(validate(controlValue, minValue)).toEqual(expected);
    }
  );
});
