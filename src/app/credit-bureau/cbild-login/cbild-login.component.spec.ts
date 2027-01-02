/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { EMPTY, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { CbildLoginComponent } from './cbild-login.component';
import { CreditBureauService } from '../credit-bureau.service';

describe('CbildLoginComponent', () => {
  let fixture: ComponentFixture<CbildLoginComponent>;
  let component: CbildLoginComponent;
  let sessionExpired: ReturnType<typeof signal<boolean>>;
  let creditBureauService: { signIn: jest.Mock; sessionExpired: ReturnType<typeof signal<boolean>> };

  beforeEach(async () => {
    sessionExpired = signal(false);
    creditBureauService = {
      signIn: jest.fn(),
      sessionExpired
    };

    await TestBed.configureTestingModule({
      imports: [
        CbildLoginComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [{ provide: CreditBureauService, useValue: creditBureauService }]
    }).compileComponents();

    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    fixture = TestBed.createComponent(CbildLoginComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('does not call signIn when form is invalid', () => {
    component.signIn();
    expect(creditBureauService.signIn).not.toHaveBeenCalled();
  });

  it('emits signedIn and resets form on successful authentication', () => {
    creditBureauService.signIn.mockReturnValue(of(undefined));
    const emitSpy = jest.spyOn(component.signedIn, 'emit');

    component.loginForm.setValue({ username: 'officer_a', password: 'secret' });
    component.signIn();

    expect(creditBureauService.signIn).toHaveBeenCalledWith('officer_a', 'secret');
    expect(emitSpy).toHaveBeenCalledTimes(1);
    expect(component.loginForm.value).toEqual({ username: null, password: null });
    expect(component.errorMessage()).toBeNull();
  });

  it('displays invalidCredentials error on 401', () => {
    creditBureauService.signIn.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 401, statusText: 'Unauthorized' }))
    );

    component.loginForm.setValue({ username: 'officer_a', password: 'wrong' });
    component.signIn();

    expect(component.submitting()).toBe(false);
    expect(component.errorMessage()).toBe('labels.cbild.auth.invalidCredentials');
  });

  it('displays serviceUnavailable error when backend cannot be reached', () => {
    creditBureauService.signIn.mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 0, statusText: 'Unknown Error' }))
    );

    component.loginForm.setValue({ username: 'officer_a', password: 'secret' });
    component.signIn();

    expect(component.submitting()).toBe(false);
    expect(component.errorMessage()).toBe('labels.cbild.auth.serviceUnavailable');
  });

  it('clears submitting state without emitting signedIn when sign-in is cancelled', () => {
    creditBureauService.signIn.mockReturnValue(EMPTY);
    const emitSpy = jest.spyOn(component.signedIn, 'emit');

    component.loginForm.setValue({ username: 'officer_a', password: 'secret' });
    component.signIn();

    expect(component.submitting()).toBe(false);
    expect(emitSpy).not.toHaveBeenCalled();
    expect(component.errorMessage()).toBeNull();
  });

  it('displays unauthorized expiry message when the previous CB-ILD session expired', () => {
    sessionExpired.set(true);
    fixture.detectChanges();

    const alertEl: HTMLElement | null = fixture.nativeElement.querySelector('[role="alert"]');
    expect(alertEl?.textContent).toContain('labels.cbild.errors.unauthorized');
  });
});
