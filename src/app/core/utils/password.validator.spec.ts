/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl, ValidatorFn } from '@angular/forms';
import { environment } from '../../../environments/environment';
import { passwordValidator } from './password.validator';

describe('passwordValidator', () => {
  const originalMinPasswordLength = environment.minPasswordLength;
  let validator: ValidatorFn;

  beforeEach(() => {
    validator = passwordValidator();
  });

  afterEach(() => {
    environment.minPasswordLength = originalMinPasswordLength;
  });

  describe('empty and falsy values', () => {
    it.each<[
        string,
        string | null | undefined
      ]>([
      [
        'empty string',
        ''
      ],
      [
        'null',
        null
      ],
      [
        'undefined',
        undefined
      ]
    ])('returns null for %s', (_label, value) => {
      const control = new FormControl<string | null | undefined>(value);

      expect(validator(control)).toBeNull();
    });
  });

  describe('valid passwords', () => {
    it.each<[
        string,
        string
      ]>([
      [
        'minimum default length (8 chars)',
        'Ab1!cdef'
      ],
      [
        'typical strong password',
        'Str0ng#Key9'
      ],
      [
        'non-consecutive repeated characters',
        'Ab1!Ab1!'
      ],
      [
        'maximum allowed length (50 chars)',
        'Ab1!cdef'.repeat(6) + 'A1'
      ]
    ])('returns null for %s', (_label, value) => {
      const control = new FormControl<string>(value);

      expect(validator(control)).toBeNull();
    });
  });

  describe('minLength rule', () => {
    it('returns minLength error when password is shorter than default minPasswordLength', () => {
      const control = new FormControl<string>('Ab1!cde');

      expect(validator(control)).toEqual({
        minLength: `Password must be at least ${environment.minPasswordLength} characters long`
      });
    });

    it('respects a custom environment.minPasswordLength value', () => {
      environment.minPasswordLength = 12;

      const tooShort = new FormControl<string>('Ab1!cdefgh9');
      const exactLength = new FormControl<string>('Ab1!cdefgh9@');

      expect(validator(tooShort)).toEqual({
        minLength: 'Password must be at least 12 characters long'
      });
      expect(validator(exactLength)).toBeNull();
    });
  });

  describe('maxLength rule', () => {
    it('allows a password of exactly 50 characters', () => {
      const control = new FormControl<string>('Ab1!cdef'.repeat(6) + 'A1');

      expect(validator(control)).toBeNull();
    });

    it('returns maxLength error when password exceeds 50 characters', () => {
      const control = new FormControl<string>('Ab1!cdef'.repeat(6) + 'A1!');

      expect(validator(control)).toEqual({
        maxLength: 'Password must be maximum 50 characters long'
      });
    });
  });

  describe('character class rules', () => {
    it('returns uppercase error when missing an uppercase letter', () => {
      const control = new FormControl<string>('ab1!cdef');

      expect(validator(control)).toEqual({
        uppercase: 'Password must contain at least one uppercase letter'
      });
    });

    it('returns lowercase error when missing a lowercase letter', () => {
      const control = new FormControl<string>('AB1!CDEF');

      expect(validator(control)).toEqual({
        lowercase: 'Password must contain at least one lowercase letter'
      });
    });

    it('returns number error when missing a digit', () => {
      const control = new FormControl<string>('Abc!defg');

      expect(validator(control)).toEqual({
        number: 'Password must contain at least one number'
      });
    });

    it.each<[
        string,
        string
      ]>([
      [
        'alphanumeric characters only',
        'Ab1cdefg'
      ],
      [
        'underscore only (treated as word character)',
        'Ab1_cdef'
      ]
    ])('returns specialChar error for %s', (_label, value) => {
      const control = new FormControl<string>(value);

      expect(validator(control)).toEqual({
        specialChar: 'Password must contain at least one special character'
      });
    });
  });

  describe('repeated characters rule', () => {
    it.each<[
        string,
        string
      ]>([
      [
        'consecutive letters',
        'Aa1!bcdd'
      ],
      [
        'consecutive digits',
        'Ab11!cde'
      ],
      [
        'consecutive special characters',
        'Ab1!!cde'
      ]
    ])('returns repeated error for %s', (_label, value) => {
      const control = new FormControl<string>(value);

      expect(validator(control)).toEqual({
        repeated: 'Password must not have consecutive repeating characters'
      });
    });

    it('allows repeated characters that are not consecutive', () => {
      const control = new FormControl<string>('Ab1!Ab1!');

      expect(validator(control)).toBeNull();
    });
  });

  describe('spaces rule', () => {
    it.each<[
        string,
        string
      ]>([
      [
        'a space character',
        'Ab1! cde'
      ],
      [
        'a tab character',
        'Ab1!\tcde'
      ]
    ])('returns spaces error when password contains %s', (_label, value) => {
      const control = new FormControl<string>(value);

      expect(validator(control)).toEqual({
        spaces: 'Password must not contain spaces'
      });
    });
  });

  describe('multiple rule violations', () => {
    it('returns all applicable error keys simultaneously', () => {
      const control = new FormControl<string>('aa ');

      expect(validator(control)).toEqual({
        minLength: `Password must be at least ${environment.minPasswordLength} characters long`,
        uppercase: 'Password must contain at least one uppercase letter',
        number: 'Password must contain at least one number',
        repeated: 'Password must not have consecutive repeating characters',
        specialChar: 'Password must contain at least one special character',
        spaces: 'Password must not contain spaces'
      });
    });

    it('returns maxLength along with missing character class and repeated errors', () => {
      const control = new FormControl<string>('A'.repeat(51));

      expect(validator(control)).toEqual({
        maxLength: 'Password must be maximum 50 characters long',
        lowercase: 'Password must contain at least one lowercase letter',
        number: 'Password must contain at least one number',
        repeated: 'Password must not have consecutive repeating characters',
        specialChar: 'Password must contain at least one special character'
      });
    });
  });

  describe('FormControl integration', () => {
    it('updates control validity when attached as a validator', () => {
      const control = new FormControl<string>('weak', [passwordValidator()]);

      expect(control.invalid).toBe(true);
      expect(control.errors).toEqual({
        minLength: `Password must be at least ${environment.minPasswordLength} characters long`,
        uppercase: 'Password must contain at least one uppercase letter',
        number: 'Password must contain at least one number',
        specialChar: 'Password must contain at least one special character'
      });

      control.setValue('Ab1!cdef');

      expect(control.valid).toBe(true);
      expect(control.errors).toBeNull();
    });
  });
});
