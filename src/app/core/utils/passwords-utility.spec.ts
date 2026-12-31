/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormControl, FormGroup } from '@angular/forms';
import { PasswordsUtility } from './passwords-utility';

describe('PasswordsUtility', () => {
  let passwordsUtility: PasswordsUtility;

  beforeEach(() => {
    passwordsUtility = new PasswordsUtility();
  });

  describe('confirmPassword', () => {
    it('returns null when confirmation value is empty or null', () => {
      const form = new FormGroup({
        password: new FormControl('Secret1!'),
        repeatPassword: new FormControl('', passwordsUtility.confirmPassword('password'))
      });
      const repeatPassword = form.controls.repeatPassword;

      expect(repeatPassword.errors).toBeNull();

      repeatPassword.setValue(null);
      expect(repeatPassword.errors).toBeNull();
    });

    it('returns notequal when passwords differ and null when they match', () => {
      const form = new FormGroup({
        password: new FormControl('Secret1!'),
        repeatPassword: new FormControl('', passwordsUtility.confirmPassword('password'))
      });
      const password = form.controls.password;
      const repeatPassword = form.controls.repeatPassword;

      repeatPassword.setValue('Wrong1!');
      expect(repeatPassword.errors).toEqual({ notequal: true });

      repeatPassword.setValue('Secret1!');
      expect(repeatPassword.errors).toBeNull();

      password.setValue('Changed2!');
      expect(repeatPassword.errors).toEqual({ notequal: true });

      password.setValue('Secret1!');
      expect(repeatPassword.errors).toBeNull();
    });

    it('does not create duplicate subscriptions across repeated confirmation edits', () => {
      const form = new FormGroup({
        password: new FormControl('Secret1!'),
        repeatPassword: new FormControl('', passwordsUtility.confirmPassword('password'))
      });
      const password = form.controls.password;
      const repeatPassword = form.controls.repeatPassword;
      const updateSpy = jest.spyOn(repeatPassword, 'updateValueAndValidity');

      repeatPassword.setValue('a');
      repeatPassword.setValue('ab');
      repeatPassword.setValue('abc');

      updateSpy.mockClear();

      password.setValue('Secret2!');

      expect(updateSpy).toHaveBeenCalledTimes(1);
    });

    it('unsubscribes when confirmation value is cleared', () => {
      const form = new FormGroup({
        password: new FormControl('Secret1!'),
        repeatPassword: new FormControl('', passwordsUtility.confirmPassword('password'))
      });
      const password = form.controls.password;
      const repeatPassword = form.controls.repeatPassword;
      const updateSpy = jest.spyOn(repeatPassword, 'updateValueAndValidity');

      repeatPassword.setValue('abc');
      repeatPassword.setValue('');

      updateSpy.mockClear();

      password.setValue('Secret2!');

      expect(updateSpy).not.toHaveBeenCalled();
    });

    it('returns null when the control to compare does not exist', () => {
      const form = new FormGroup({
        repeatPassword: new FormControl('abc', passwordsUtility.confirmPassword('missingPassword'))
      });

      expect(form.controls.repeatPassword.errors).toBeNull();
    });
  });
});
