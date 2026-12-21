/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PasswordsUtility } from 'app/core/utils/passwords-utility';
import { IconsModule } from 'app/shared/icons.module';
import { ResetPasswordComponent } from './reset-password.component';

describe('ResetPasswordComponent', () => {
  let component: ResetPasswordComponent;
  let fixture: ComponentFixture<ResetPasswordComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [
        ResetPasswordComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: AuthenticationService, useValue: { resetPassword: jest.fn() } }
      ]
    }).compileComponents();

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      labels: {
        inputs: {
          Password: 'Password',
          'Confirm Password': 'Confirm Password',
          'Password must contain at least one number': 'Password must contain at least one number'
        },
        buttons: { 'Show password': 'Show password', 'Hide password': 'Hide password' },
        commons: {
          'is required': 'is required',
          'Password validation': 'The password should contain a minimum of {{minchar}} characters'
        }
      }
    });
    translate.use('en');

    fixture = TestBed.createComponent(ResetPasswordComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  /** Sets a field the way a user does: types a value, then leaves the field. */
  function fill(name: string, value: string) {
    const control = component.resetPasswordForm.controls[name];
    control.setValue(value);
    control.markAsTouched();
    fixture.detectChanges();
  }

  /** Returns the messages shown under a field (not ones rendered inside the input area). */
  function errors(index: number): string[] {
    const field = fixture.nativeElement.querySelectorAll('mat-form-field')[index];
    return Array.from(field.querySelectorAll('.mat-mdc-form-field-subscript-wrapper mat-error')).map((error: Element) =>
      error.textContent.replace(/\s+/g, ' ').trim()
    );
  }

  it('should ask for the confirm password when only the password is filled in', () => {
    fill('password', 'Valid-Pan7ra');
    fill('repeatPassword', '');

    expect(errors(0)).toEqual([]);
    expect(errors(1)).toEqual(['Confirm Password is required']);
  });

  it('should show the password rules under the password field', () => {
    fill('password', 'Sh0rt!');

    const minLength = TestBed.inject(PasswordsUtility).minPasswordLength;
    expect(errors(0)).toEqual([`The password should contain a minimum of ${minLength} characters`]);
  });

  it('should show the password rules when only an uppercase letter is missing', () => {
    fill('password', 'lowercase-only-pass1');

    expect(component.resetPasswordForm.controls.password.hasError('uppercase')).toBe(true);
    expect(errors(0)).toHaveLength(1);
  });

  it('should also say a number is needed when only the number is missing', () => {
    // Meets every rule in the general message, but has no number.
    fill('password', 'Abcdef!h');

    const minLength = TestBed.inject(PasswordsUtility).minPasswordLength;
    expect(errors(0)).toEqual([
      `The password should contain a minimum of ${minLength} characters Password must contain at least one number`
    ]);
  });

  it('should show and hide the password with a labelled button', () => {
    fill('password', 'Valid-Pan7ra');
    const button: HTMLButtonElement = fixture.nativeElement.querySelector('button[matsuffix]');
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input[formcontrolname="password"]');

    expect(button.getAttribute('aria-label')).toBe('Show password');
    expect(input.type).toBe('password');

    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-label')).toBe('Hide password');
    expect(input.type).toBe('text');

    button.click();
    fixture.detectChanges();
    expect(button.getAttribute('aria-label')).toBe('Show password');
    expect(input.type).toBe('password');
  });

  it('should not repeat password messages under the confirm password field', () => {
    fill('password', '');
    fill('repeatPassword', '');

    expect(errors(0)).toEqual(['Password is required']);
    expect(errors(1)).toEqual(['Confirm Password is required']);
  });
});
