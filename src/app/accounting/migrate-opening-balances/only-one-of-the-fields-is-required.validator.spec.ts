/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl, UntypedFormGroup, ValidationErrors } from '@angular/forms';
import { describe, expect, it } from '@jest/globals';
import { onlyOneOfTheFieldsIsRequiredValidator } from './only-one-of-the-fields-is-required.validator';

type FieldValue = number | string | null | undefined;

describe('onlyOneOfTheFieldsIsRequiredValidator', () => {
  function createForm(debit: FieldValue, credit: FieldValue): UntypedFormGroup {
    const debitControl = new FormControl<FieldValue>(null);
    debitControl.setValue(debit);
    const creditControl = new FormControl<FieldValue>(null);
    creditControl.setValue(credit);
    return new UntypedFormGroup({
      debit: debitControl,
      credit: creditControl
    });
  }

  function validate(debit: FieldValue, credit: FieldValue): ValidationErrors | null {
    return onlyOneOfTheFieldsIsRequiredValidator(createForm(debit, credit));
  }

  it.each<{ label: string; debit: FieldValue; credit: FieldValue }>([
    { label: 'both debit and credit are positive numbers', debit: 100, credit: 50 },
    { label: 'both debit and credit are positive decimals', debit: 0.01, credit: 0.5 },
    { label: 'both debit and credit are positive numeric strings', debit: '10', credit: '20' }
  ])('should return { error: true } when $label', ({ debit, credit }) => {
    expect(validate(debit, credit)).toEqual({ error: true });
  });

  it.each<{ label: string; debit: FieldValue; credit: FieldValue }>([
    { label: 'only debit is positive and credit is zero', debit: 100, credit: 0 },
    { label: 'only debit is positive and credit is null', debit: 100, credit: null },
    { label: 'only debit is positive and credit is empty string', debit: 100, credit: '' },
    { label: 'only debit is positive and credit is undefined', debit: 100, credit: undefined },
    { label: 'only credit is positive and debit is zero', debit: 0, credit: 50 },
    { label: 'only credit is positive and debit is null', debit: null, credit: 50 },
    { label: 'only credit is positive and debit is empty string', debit: '', credit: 50 },
    { label: 'only credit is positive and debit is undefined', debit: undefined, credit: 50 },
    { label: 'both debit and credit are zero', debit: 0, credit: 0 },
    { label: 'both debit and credit are null', debit: null, credit: null },
    { label: 'both debit and credit are empty strings', debit: '', credit: '' },
    { label: 'both debit and credit are undefined', debit: undefined, credit: undefined },
    { label: 'debit is negative and credit is positive', debit: -10, credit: 50 },
    { label: 'debit is positive and credit is negative', debit: 10, credit: -50 },
    { label: 'both debit and credit are negative', debit: -10, credit: -20 },
    { label: 'both debit and credit are non-numeric strings', debit: 'abc', credit: 'def' }
  ])('should return null when $label', ({ debit, credit }) => {
    expect(validate(debit, credit)).toBeNull();
  });
});
