/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, Subject, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { EditUserComponent } from './edit-user.component';
import { UsersService } from '../users.service';

interface Staff {
  id: number;
  displayName: string;
}

const HEAD_OFFICE_STAFF: Staff[] = [{ id: 1, displayName: 'S, Ada' }];

const userData = {
  id: 5,
  username: 'ada',
  email: 'ada@example.org',
  firstname: 'Ada',
  lastname: 'Staff',
  passwordNeverExpires: false,
  officeId: 1,
  staff: { id: 1, displayName: 'S, Ada' },
  selectedRoles: [{ id: 3, name: 'Loan Officer' }]
};

const usersTemplate = {
  allowedOffices: [
    { id: 1, name: 'Head Office' },
    { id: 2, name: 'Empty' }
  ],
  availableRoles: [{ id: 3, name: 'Loan Officer' }]
};

describe('EditUserComponent office and staff', () => {
  let fixture: ComponentFixture<EditUserComponent>;
  let appRef: ApplicationRef;
  let usersService: { getStaff: jest.Mock; editUser: jest.Mock };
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
      editUser: jest.fn(() => of({ resourceId: 5 }))
    };

    await TestBed.configureTestingModule({
      imports: [
        EditUserComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideAnimationsAsync(),
        { provide: UsersService, useValue: usersService },
        { provide: ActivatedRoute, useValue: { data: of({ user: userData, usersTemplate }) } }
      ]
    }).compileComponents();

    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    appRef = TestBed.inject(ApplicationRef);
    fixture = TestBed.createComponent(EditUserComponent);
    appRef.attachView(fixture.componentRef.hostView);
    fixture.detectChanges();
  });

  afterEach(() => staffRequests.forEach((request) => request.complete()));

  /** Change detection the way it runs in the app: a tick, which skips OnPush views not marked dirty. */
  const tick = () => appRef.tick();

  const field = (labelKey: string): HTMLElement =>
    Array.from(fixture.nativeElement.querySelectorAll('mat-form-field') as NodeListOf<HTMLElement>).find(
      (candidate) => candidate.querySelector('mat-label')?.textContent?.trim() === labelKey
    )!;

  const shownValue = (labelKey: string): string =>
    field(labelKey).querySelector('.mat-mdc-select-value')?.textContent?.trim() ?? '';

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

  /** Clicks Submit, which only submits when the form is valid and the button enabled. */
  const submit = () => {
    const button = Array.from(fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>).find(
      (candidate) => candidate.textContent?.trim() === 'labels.buttons.Submit'
    )!;
    button.click();
    tick();
  };

  it('keeps the linked staff when the page opens', () => {
    staffRequests[0].next(HEAD_OFFICE_STAFF);
    tick();

    expect(usersService.getStaff).toHaveBeenCalledWith(1);
    expect(fixture.componentInstance.editUserForm.get('staffId').value).toBe(1);
  });

  it('shows the linked staff when the staff list arrives after the first render', async () => {
    expect(shownValue('labels.inputs.Staff')).toBe('');

    staffRequests[0].next(HEAD_OFFICE_STAFF);
    tick();
    // mat-select applies the value to new options asynchronously; the app ticks again once that settles.
    await fixture.whenStable();
    tick();

    expect(shownValue('labels.inputs.Staff')).toBe('S, Ada');
  });

  it('clears the staff when another office is picked and sends null to unlink it', () => {
    staffRequests[0].next(HEAD_OFFICE_STAFF);
    tick();

    pick('labels.inputs.Office', 'Empty');
    staffRequests[1].next([]);
    tick();
    submit();

    expect(usersService.getStaff).toHaveBeenLastCalledWith(2);
    expect(usersService.editUser).toHaveBeenCalledTimes(1);
    expect(usersService.editUser).toHaveBeenCalledWith(5, expect.objectContaining({ officeId: 2, staffId: null }));
  });

  it('ignores a late staff list for the previous office', () => {
    pick('labels.inputs.Office', 'Empty');
    staffRequests[1].next([]);
    staffRequests[0].next(HEAD_OFFICE_STAFF);
    tick();

    expect(fixture.componentInstance.staffData).toEqual([]);
  });

  it('keeps the linked staff when only the email changes', () => {
    staffRequests[0].next(HEAD_OFFICE_STAFF);
    tick();

    const email = field('labels.inputs.Email').querySelector('input') as HTMLInputElement;
    email.value = 'ada.new@example.org';
    email.dispatchEvent(new Event('input'));
    tick();
    submit();

    expect(usersService.editUser).toHaveBeenCalledWith(
      5,
      expect.objectContaining({ email: 'ada.new@example.org', officeId: 1, staffId: 1 })
    );
  });
});

describe('EditUserComponent email', () => {
  let fixture: ComponentFixture<EditUserComponent>;
  let editUser: jest.Mock;

  /** Opens Edit User on the user as Fineract answers it. Create User leaves the email blank when it is not given. */
  async function openEdit(email: string) {
    editUser = jest.fn((_id: number, _user: any) => of({ resourceId: 5 }));
    await TestBed.configureTestingModule({
      imports: [
        EditUserComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        provideAnimationsAsync(),
        { provide: UsersService, useValue: { getStaff: () => of(HEAD_OFFICE_STAFF), editUser } },
        { provide: ActivatedRoute, useValue: { data: of({ user: { ...userData, email }, usersTemplate }) } }
      ]
    }).compileComponents();
    jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    fixture = TestBed.createComponent(EditUserComponent);
    fixture.detectChanges();
  }

  const emailInput = (): HTMLInputElement => fixture.nativeElement.querySelector('input[formcontrolname=email]');

  it('saves a user created without an email and sends no email', async () => {
    await openEdit('');
    const form = fixture.componentInstance.editUserForm;
    form.patchValue({ passwordNeverExpires: true });

    expect(form.valid).toBe(true);
    expect(emailInput().getAttribute('aria-required')).toBe('false');
    fixture.componentInstance.submit();
    expect(editUser.mock.calls[0][1]).toMatchObject({ passwordNeverExpires: true });
    expect(editUser.mock.calls[0][1]).not.toHaveProperty('email');
  });

  it('still needs the email of a user who has one', async () => {
    await openEdit('ada@example.org');
    expect(emailInput().getAttribute('aria-required')).toBe('true');
    fixture.componentInstance.editUserForm.patchValue({ email: '' });

    expect(fixture.componentInstance.editUserForm.valid).toBe(false);
  });
});
