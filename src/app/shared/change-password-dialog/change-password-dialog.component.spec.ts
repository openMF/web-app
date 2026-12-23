/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injector, runInInjectionContext } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { UntypedFormBuilder } from '@angular/forms';
import { PasswordsUtility } from 'app/core/utils/passwords-utility';

import { ChangePasswordDialogComponent } from './change-password-dialog.component';

describe('ChangePasswordDialogComponent', () => {
  it('uses the shared validator and revalidates the confirmation when the password changes', () => {
    const passwords = new PasswordsUtility();
    const confirmPassword = jest.spyOn(passwords, 'confirmPassword');
    const injector = Injector.create({
      providers: [
        { provide: MatDialogRef, useValue: {} },
        { provide: MAT_DIALOG_DATA, useValue: {} },
        { provide: UntypedFormBuilder, useValue: new UntypedFormBuilder() },
        { provide: PasswordsUtility, useValue: passwords }
      ]
    });
    const component = runInInjectionContext(injector, () => new ChangePasswordDialogComponent());
    component.createChangePasswordForm();

    expect(confirmPassword).toHaveBeenCalledWith('password');
    const form = component.changePasswordForm;
    form.get('password').setValue('FirstPassword1!');
    form.get('repeatPassword').setValue('FirstPassword1!');
    expect(form.get('repeatPassword').errors).toBeNull();
    form.get('password').setValue('SecondPassword2!');
    expect(form.get('repeatPassword').errors).toEqual({ notequal: true });
    form.get('repeatPassword').setValue('SecondPassword2!');
    expect(form.get('repeatPassword').errors).toBeNull();
  });
});
