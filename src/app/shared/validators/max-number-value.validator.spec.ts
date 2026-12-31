/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl, FormGroup, ValidationErrors } from '@angular/forms';
import { describe, expect, it } from '@jest/globals';
import { maxNumberValueValidator } from './max-number-value.validator';

type ControlValue = number | string | null | undefined;

describe('maxNumberValueValidator', () => {
  function validate(
    controlValue: ControlValue,
    maxValue: ControlValue,
    maxControlName = 'maxValue'
  ): ValidationErrors | null {
    const formGroup = new FormGroup({
      maxValue: new FormControl<ControlValue>(maxValue),
      value: new FormControl<ControlValue>(controlValue)
    });
    return maxNumberValueValidator(maxControlName)(formGroup.controls.value);
  }

  it('should return null when control has no parent', () => {
    const control = new FormControl<number>(15);
    expect(maxNumberValueValidator('maxValue')(control)).toBeNull();
  });

  it('should return null when maxControlName is not found in parent form group', () => {
    expect(validate(15, 10, 'nonExistentControl')).toBeNull();
  });

  it.each<{ label: string; value: ControlValue }>([
    { label: 'null', value: null },
    { label: 'undefined', value: undefined },
    { label: 'empty string', value: '' },
    { label: 'zero', value: 0 }
  ])('should return null when control value is empty/falsy ($label)', ({ value }) => {
    expect(validate(value, 10)).toBeNull();
  });

  it.each<{ label: string; maxValue: ControlValue; controlValue: ControlValue }>([
    { label: 'maxControl is null with positive control value', maxValue: null, controlValue: 10 },
    { label: 'maxControl is null with negative control value', maxValue: null, controlValue: -5 },
    { label: 'maxControl is undefined with positive control value', maxValue: undefined, controlValue: 10 },
    { label: 'maxControl is undefined with negative control value', maxValue: undefined, controlValue: -5 }
  ])('should return null when $label', ({ maxValue, controlValue }) => {
    expect(validate(controlValue, maxValue)).toBeNull();
  });

  it.each<{ controlValue: number; maxValue: number; expected: ValidationErrors | null }>([
    { controlValue: 15, maxValue: 10, expected: { maxValue: { requiredMax: 10, actual: 15 } } },
    { controlValue: 10, maxValue: 10, expected: null },
    { controlValue: 5, maxValue: 10, expected: null },
    { controlValue: 5, maxValue: 0, expected: { maxValue: { requiredMax: 0, actual: 5 } } }
  ])('should compare numeric values (control=$controlValue, max=$maxValue)', ({ controlValue, maxValue, expected }) => {
    expect(validate(controlValue, maxValue)).toEqual(expected);
  });

  it.each<{ label: string; controlValue: ControlValue; maxValue: ControlValue; expected: ValidationErrors | null }>([
    {
      label: "control='15', max='10'",
      controlValue: '15',
      maxValue: '10',
      expected: { maxValue: { requiredMax: 10, actual: 15 } }
    },
    { label: "control='10', max='10'", controlValue: '10', maxValue: '10', expected: null },
    { label: "control='5', max='10'", controlValue: '5', maxValue: '10', expected: null },
    {
      label: "control=15, max='10'",
      controlValue: 15,
      maxValue: '10',
      expected: { maxValue: { requiredMax: 10, actual: 15 } }
    },
    {
      label: "control='15', max=10",
      controlValue: '15',
      maxValue: 10,
      expected: { maxValue: { requiredMax: 10, actual: 15 } }
    }
  ])('should coerce string numeric inputs cleanly ($label)', ({ controlValue, maxValue, expected }) => {
    expect(validate(controlValue, maxValue)).toEqual(expected);
  });

  it.each<{ controlValue: number; maxValue: number; expected: ValidationErrors | null }>([
    { controlValue: -3, maxValue: -5, expected: { maxValue: { requiredMax: -5, actual: -3 } } },
    { controlValue: -5, maxValue: -5, expected: null },
    { controlValue: -10, maxValue: -5, expected: null }
  ])(
    'should compare negative numbers accurately (control=$controlValue, max=$maxValue)',
    ({ controlValue, maxValue, expected }) => {
      expect(validate(controlValue, maxValue)).toEqual(expected);
    }
  );
});
