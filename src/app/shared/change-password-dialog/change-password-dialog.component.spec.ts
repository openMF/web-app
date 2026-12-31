/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { UntypedFormBuilder } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { PasswordsUtility } from 'app/core/utils/passwords-utility';
import { ChangePasswordDialogComponent } from './change-password-dialog.component';

describe('ChangePasswordDialogComponent', () => {
  let component: ChangePasswordDialogComponent;
  let passwordsUtility: PasswordsUtility;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        UntypedFormBuilder,
        PasswordsUtility,
        { provide: MatDialogRef, useValue: { close: jest.fn() } },
        { provide: MAT_DIALOG_DATA, useValue: {} }
      ]
    });

    passwordsUtility = TestBed.inject(PasswordsUtility);
    component = TestBed.runInInjectionContext(() => new ChangePasswordDialogComponent());
  });

  it('delegates repeatPassword validation to PasswordsUtility.confirmPassword', () => {
    const confirmSpy = jest.spyOn(passwordsUtility, 'confirmPassword');

    component.ngOnInit();

    expect(confirmSpy).toHaveBeenCalledWith('password');
  });

  it('validates password matching without creating duplicate subscriptions', () => {
    component.ngOnInit();
    const password = component.changePasswordForm.get('password');
    const repeatPassword = component.changePasswordForm.get('repeatPassword');
    const updateSpy = jest.spyOn(repeatPassword, 'updateValueAndValidity');

    password.setValue('Str0ng#Key9!');
    repeatPassword.setValue('Mismatch1!');
    expect(repeatPassword.errors).toEqual({ notequal: true });

    repeatPassword.setValue('Mismatch2!');
    repeatPassword.setValue('Mismatch3!');
    updateSpy.mockClear();

    password.setValue('Mismatch3!');
    expect(updateSpy).toHaveBeenCalledTimes(1);
    expect(repeatPassword.errors).toBeNull();
  });
});
