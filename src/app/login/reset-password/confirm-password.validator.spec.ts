/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl, UntypedFormGroup, ValidationErrors } from '@angular/forms';
import { describe, expect, it } from '@jest/globals';
import { confirmPasswordValidator } from './confirm-password.validator';

type FieldValue = string | null | undefined;

interface ResetPasswordControls {
  password?: FieldValue;
  repeatPassword?: FieldValue;
}

describe('confirmPasswordValidator', () => {
  function createForm(values: ResetPasswordControls): UntypedFormGroup {
    const controls: Record<string, FormControl<FieldValue>> = {};
    (Object.keys(values) as Array<keyof ResetPasswordControls>).forEach((key) => {
      const control = new FormControl<FieldValue>(null);
      control.setValue(values[key]);
      controls[key] = control;
    });
    return new UntypedFormGroup(controls);
  }

  function validate(values: ResetPasswordControls): ValidationErrors | null {
    return confirmPasswordValidator(createForm(values));
  }

  it.each<{ label: string; values: ResetPasswordControls }>([
    {
      label: 'missing password control',
      values: { repeatPassword: 'secret' }
    },
    {
      label: 'missing repeatPassword control',
      values: { password: 'secret' }
    },
    {
      label: 'empty UntypedFormGroup with no controls',
      values: {}
    }
  ])('should return null when a required control is missing ($label)', ({ values }) => {
    expect(validate(values)).toBeNull();
  });

  it.each<{ label: string; values: ResetPasswordControls }>([
    {
      label: 'equal non-empty strings',
      values: { password: 'Password123!', repeatPassword: 'Password123!' }
    },
    {
      label: 'both null',
      values: { password: null, repeatPassword: null }
    },
    {
      label: 'both empty strings',
      values: { password: '', repeatPassword: '' }
    },
    {
      label: 'both undefined',
      values: { password: undefined, repeatPassword: undefined }
    }
  ])('should return null when password and repeatPassword match ($label)', ({ values }) => {
    expect(validate(values)).toBeNull();
  });

  it.each<{ label: string; values: ResetPasswordControls }>([
    {
      label: 'different strings',
      values: { password: 'Password123!', repeatPassword: 'DifferentPassword123!' }
    },
    {
      label: 'null vs empty string',
      values: { password: null, repeatPassword: '' }
    },
    {
      label: 'empty string vs undefined',
      values: { password: '', repeatPassword: undefined }
    }
  ])(
    'should return { passwordsDoNotMatch: true } when password and repeatPassword do not match ($label)',
    ({ values }) => {
      expect(validate(values)).toEqual({ passwordsDoNotMatch: true });
    }
  );
});
