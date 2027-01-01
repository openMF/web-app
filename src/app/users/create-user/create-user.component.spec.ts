/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick as flushTick } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, Subject, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, jest } from '@jest/globals';

import { CreateUserComponent } from './create-user.component';
import { UsersService } from '../users.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { ConfigurationWizardService } from 'app/configuration-wizard/configuration-wizard.service';

interface Staff {
  id: number;
  displayName: string;
}

const usersTemplate = {
  allowedOffices: [
    { id: 1, name: 'Head Office' },
    { id: 2, name: 'Branch' }
  ],
  availableRoles: [{ id: 3, name: 'Loan Officer' }]
};

describe('CreateUserComponent office and staff', () => {
  let fixture: ComponentFixture<CreateUserComponent>;
  let appRef: ApplicationRef;
  let usersService: { getStaff: jest.Mock; createUser: jest.Mock; getActivePasswordPolicy: jest.Mock };
  /** One pending staff request per getStaff call, answered by the test outside any event handler. */
  let staffRequests: Subject<Staff[]>[];

  beforeEach(async () => {
    staffRequests = [];
    usersService = {
      getStaff: jest.fn((): Observable<Staff[]> => {
        const request = new Subject<Staff[]>();
        staffRequests.push(request);
        return request.asObservable();
      }),
      createUser: jest.fn(() => of({ resourceId: 9 })),
      getActivePasswordPolicy: jest.fn(() => of({ description: '' }))
    };

    await TestBed.configureTestingModule({
      imports: [
        CreateUserComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideAnimationsAsync(),
        { provide: UsersService, useValue: usersService },
        { provide: ActivatedRoute, useValue: { data: of({ usersTemplate }) } },
        { provide: PopoverService, useValue: { open: jest.fn() } },
        { provide: ConfigurationWizardService, useValue: { showUsersForm: false } },
        { provide: MatDialog, useValue: { open: jest.fn() } }
      ]
    }).compileComponents();

    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    appRef = TestBed.inject(ApplicationRef);
    fixture = TestBed.createComponent(CreateUserComponent);
    appRef.attachView(fixture.componentRef.hostView);
    fixture.detectChanges();

    fixture.componentInstance.userForm.patchValue({
      username: 'new.user',
      email: 'new.user@example.org',
      firstname: 'New',
      lastname: 'User',
      roles: [3]
    });
    tick();
  });

  afterEach(() => staffRequests.forEach((request) => request.complete()));

  /** Change detection the way it runs in the app: a tick, which skips OnPush views not marked dirty. */
  const tick = () => appRef.tick();

  const field = (labelKey: string): HTMLElement =>
    Array.from(fixture.nativeElement.querySelectorAll('mat-form-field') as NodeListOf<HTMLElement>).find(
      (candidate) => candidate.querySelector('mat-label')?.textContent?.trim() === labelKey
    )!;

  /** Opens the select and clicks the option, as a user does. Options live in the overlay. */
  const pick = (labelKey: string, optionText: string) => {
    (field(labelKey).querySelector('.mat-mdc-select-trigger') as HTMLElement).click();
    tick();
    const option = Array.from(document.querySelectorAll('mat-option') as NodeListOf<HTMLElement>).find(
      (candidate) => candidate.textContent?.trim() === optionText
    );
    if (!option) {
      throw new Error(`No "${optionText}" option in ${labelKey}`);
    }
    option.click();
    tick();
  };

  const pickOffice = (officeName: string, staff: Staff[]) => {
    pick('labels.inputs.Office', officeName);
    staffRequests[staffRequests.length - 1].next(staff);
    tick();
  };

  /** Clicks Submit, which only submits when the form is valid and the button enabled. */
  const submit = () => {
    const button = Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>).find(
      (candidate) => candidate.textContent?.trim() === 'labels.buttons.Submit'
    )!;
    button.click();
    tick();
  };

  it('leaves the staff out when another office is picked after choosing staff', () => {
    pickOffice('Head Office', [{ id: 1, displayName: 'S, Ada' }]);
    pick('labels.inputs.Staff', 'S, Ada');
    pickOffice('Branch', []);
    submit();

    expect(usersService.createUser).toHaveBeenCalledTimes(1);
    const payload = usersService.createUser.mock.calls[0][0] as Record<string, unknown>;
    expect(payload.officeId).toBe(2);
    expect(payload).not.toHaveProperty('staffId');
  });

  it('ignores a late staff list for the previous office', () => {
    pick('labels.inputs.Office', 'Head Office');
    pick('labels.inputs.Office', 'Branch');
    staffRequests[1].next([{ id: 7, displayName: 'B, Bea' }]);
    staffRequests[0].next([{ id: 1, displayName: 'S, Ada' }]);
    tick();

    expect(fixture.componentInstance.staffData).toEqual([{ id: 7, displayName: 'B, Bea' }]);
  });

  it('sends the staff picked after the office change', () => {
    pickOffice('Head Office', [{ id: 1, displayName: 'S, Ada' }]);
    pick('labels.inputs.Staff', 'S, Ada');
    pickOffice('Branch', [{ id: 7, displayName: 'B, Bea' }]);
    pick('labels.inputs.Staff', 'B, Bea');
    submit();

    expect(usersService.createUser).toHaveBeenCalledWith(expect.objectContaining({ officeId: 2, staffId: 7 }));
  });

  it('ignores dismissal of the continue setup wizard dialog', fakeAsync(() => {
    const dialog = fixture.debugElement.injector.get(MatDialog);
    const wizard = TestBed.inject(ConfigurationWizardService);
    const navigateSpy = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    jest.spyOn(dialog, 'open').mockReturnValue({ afterClosed: () => of(undefined) } as any);
    wizard.showUsersForm = true;

    fixture.componentInstance.openDialog();
    flushTick();

    expect(wizard.showUsersForm).toBe(true);
    expect(navigateSpy).not.toHaveBeenCalled();
  }));
});
