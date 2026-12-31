/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';

import { ViewUserComponent } from './view-user.component';
import { UsersService } from '../users.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

describe('ViewUserComponent', () => {
  let component: ViewUserComponent;

  const mockDialog = { open: jest.fn() };
  const mockRouter = { navigate: jest.fn() };
  const mockUsersService = { changePassword: jest.fn(() => of({})), deleteUser: jest.fn(() => of({})) };
  const mockAuthenticationService = {
    getCredentials: jest.fn(() => ({ userId: 1, username: 'mifos' })),
    changeOwnPassword: jest.fn(() => of({}))
  };
  const mockPendingApproval = { handle: jest.fn() };
  const held = { commandId: 9, rollbackTransaction: true };
  const passwords = { password: 'new-password', repeatPassword: 'new-password' };

  const createComponent = (user: { id: number; firstname: string }) => {
    TestBed.configureTestingModule({
      providers: [
        { provide: MatDialog, useValue: mockDialog },
        { provide: Router, useValue: mockRouter },
        { provide: ActivatedRoute, useValue: { data: of({ user }) } },
        { provide: UsersService, useValue: mockUsersService },
        { provide: AuthenticationService, useValue: mockAuthenticationService },
        { provide: PendingApprovalService, useValue: mockPendingApproval }
      ]
    });
    TestBed.overrideComponent(ViewUserComponent, { set: { template: '', imports: [] } });
    component = TestBed.createComponent(ViewUserComponent).componentInstance;
  };

  beforeEach(() => mockDialog.open.mockReturnValue({ afterClosed: () => of(passwords) }));

  it('ends the session when admins change their own password', () => {
    createComponent({ id: 1, firstname: 'App' });

    component.changeUserPassword();

    expect(mockAuthenticationService.changeOwnPassword).toHaveBeenCalledWith(1, { ...passwords, firstname: 'App' });
    expect(mockUsersService.changePassword).not.toHaveBeenCalled();
    expect(mockRouter.navigate).not.toHaveBeenCalled();
  });

  it("changes another user's password without touching the session", () => {
    createComponent({ id: 2, firstname: 'Other' });

    component.changeUserPassword();

    expect(mockUsersService.changePassword).toHaveBeenCalledWith(2, { ...passwords, firstname: 'Other' });
    expect(mockAuthenticationService.changeOwnPassword).not.toHaveBeenCalled();
    expect(mockRouter.navigate).toHaveBeenCalledWith(['/appusers']);
  });

  it('does nothing when the dialog is dismissed', () => {
    createComponent({ id: 1, firstname: 'App' });
    mockDialog.open.mockReturnValue({ afterClosed: () => of(undefined) });

    expect(() => component.changeUserPassword()).not.toThrow();
    expect(mockAuthenticationService.changeOwnPassword).not.toHaveBeenCalled();
    expect(mockUsersService.changePassword).not.toHaveBeenCalled();
    expect(mockRouter.navigate).not.toHaveBeenCalled();
  });

  it('stays on the user when the password change of another user waits for approval', () => {
    createComponent({ id: 2, firstname: 'Other' });
    mockUsersService.changePassword.mockReturnValueOnce(of(held));
    mockPendingApproval.handle.mockReturnValueOnce(true);

    component.changeUserPassword();

    expect(mockPendingApproval.handle).toHaveBeenCalledWith(held);
    expect(mockRouter.navigate).not.toHaveBeenCalled();
  });

  it('opens the list after the user is deleted', () => {
    createComponent({ id: 2, firstname: 'Other' });
    mockDialog.open.mockReturnValue({ afterClosed: () => of({ delete: true }) });

    component.delete();

    expect(mockUsersService.deleteUser).toHaveBeenCalledWith(2);
    expect(mockRouter.navigate).toHaveBeenCalledWith(['/appusers']);
  });

  it('stays on the user when the delete waits for approval', () => {
    createComponent({ id: 2, firstname: 'Other' });
    mockDialog.open.mockReturnValue({ afterClosed: () => of({ delete: true }) });
    mockUsersService.deleteUser.mockReturnValueOnce(of(held));
    mockPendingApproval.handle.mockReturnValueOnce(true);

    component.delete();

    expect(mockPendingApproval.handle).toHaveBeenCalledWith(held);
    expect(mockRouter.navigate).not.toHaveBeenCalled();
  });
});
