/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';

import { ProfileComponent } from './profile.component';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';

describe('ProfileComponent password change', () => {
  let component: ProfileComponent;

  const mockDialog = { open: jest.fn() };
  const mockAuthenticationService = {
    getCredentials: jest.fn(() => ({ userId: 7, username: 'mifos', roles: [] as unknown[] })),
    changeOwnPassword: jest.fn(() => of({})),
    changePassword: jest.fn(() => of({}))
  };

  const closeDialogWith = (result: unknown) => mockDialog.open.mockReturnValue({ afterClosed: () => of(result) });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialog, useValue: mockDialog },
        { provide: AuthenticationService, useValue: mockAuthenticationService },
        { provide: SettingsService, useValue: { tenantIdentifier: 'default' } }
      ]
    });
    TestBed.overrideComponent(ProfileComponent, { set: { template: '', imports: [] } });
    component = TestBed.createComponent(ProfileComponent).componentInstance;
  });

  it('changes the password through the method that ends the session', () => {
    closeDialogWith({ password: 'new-password', repeatPassword: 'new-password' });

    component.changeUserPassword();

    expect(mockAuthenticationService.changeOwnPassword).toHaveBeenCalledWith(7, {
      password: 'new-password',
      repeatPassword: 'new-password'
    });
    expect(mockAuthenticationService.changePassword).not.toHaveBeenCalled();
  });

  it.each([
    [
      'dismissed',
      undefined
    ],
    [
      'cancelled',
      ''
    ],
    [
      'empty',
      {}
    ]
  ])('does nothing when the dialog is %s', (_label, result) => {
    closeDialogWith(result);

    expect(() => component.changeUserPassword()).not.toThrow();
    expect(mockAuthenticationService.changeOwnPassword).not.toHaveBeenCalled();
  });
});
