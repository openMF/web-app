/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl, ValidationErrors } from '@angular/forms';
import { describe, expect, it } from '@jest/globals';
import { positiveIntegerValidator } from './positive-integer.validator';

type ControlValue = number | string | null | undefined;

describe('positiveIntegerValidator', () => {
  const validator = positiveIntegerValidator();

  function validate(value: ControlValue): ValidationErrors | null {
    return validator(new FormControl<ControlValue>({ value, disabled: false }));
  }

  it.each<{ label: string; value: ControlValue }>([
    { label: 'null', value: null },
    { label: 'undefined', value: undefined },
    { label: 'empty string', value: '' }
  ])('should return null for empty value ($label)', ({ value }) => {
    expect(validate(value)).toBeNull();
  });

  it.each<{ label: string; value: ControlValue }>([
    { label: 'zero', value: 0 },
    { label: 'one', value: 1 },
    { label: 'positive integer 42', value: 42 },
    { label: '32-bit signed integer max (2147483647)', value: 2147483647 },
    { label: "numeric string '0'", value: '0' },
    { label: "numeric string '123'", value: '123' },
    { label: "numeric string '2147483647'", value: '2147483647' }
  ])('should return null for valid non-negative integer ($label)', ({ value }) => {
    expect(validate(value)).toBeNull();
  });

  it.each<{ label: string; value: ControlValue }>([
    { label: '-1', value: -1 },
    { label: '-100', value: -100 },
    { label: "'-5'", value: '-5' }
  ])('should return positiveInteger error for negative integer ($label)', ({ value }) => {
    expect(validate(value)).toEqual({ positiveInteger: true });
  });

  it.each<{ label: string; value: ControlValue }>([
    { label: '2147483648', value: 2147483648 },
    { label: "'2147483648'", value: '2147483648' },
    { label: 'Number.MAX_SAFE_INTEGER', value: Number.MAX_SAFE_INTEGER }
  ])('should return positiveInteger error for value exceeding 32-bit signed integer max ($label)', ({ value }) => {
    expect(validate(value)).toEqual({ positiveInteger: true });
  });

  it.each<{ label: string; value: ControlValue }>([
    { label: '1.5', value: 1.5 },
    { label: '0.1', value: 0.1 },
    { label: "'3.14'", value: '3.14' },
    { label: "'abc'", value: 'abc' },
    { label: 'NaN', value: Number.NaN },
    { label: 'Infinity', value: Number.POSITIVE_INFINITY },
    { label: '-Infinity', value: Number.NEGATIVE_INFINITY }
  ])('should return positiveInteger error for non-integer value ($label)', ({ value }) => {
    expect(validate(value)).toEqual({ positiveInteger: true });
  });
});
