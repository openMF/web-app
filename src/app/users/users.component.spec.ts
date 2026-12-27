/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import { IconsModule } from 'app/shared/icons.module';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { environment } from '../../environments/environment';
import { ConfigurationWizardService } from '../configuration-wizard/configuration-wizard.service';
import { PopoverService } from '../configuration-wizard/popover/popover.service';
import { SEARCH_DEBOUNCE_MS, User, UsersComponent } from './users.component';

const ADMIN = { id: 1, name: 'Super user', description: 'All permissions' };
const MANAGER = { id: 8, name: 'Branch Manager', description: 'Branch Manager' };
const TELLER = { id: 9, name: 'Teller' };

const USERS: User[] = [
  {
    id: 1,
    username: 'zadmin',
    firstname: 'App',
    lastname: 'Administrator',
    email: 'admin@example.com',
    officeName: 'Head Office',
    passwordNeverExpires: true,
    selectedRoles: [
      TELLER,
      ADMIN,
      MANAGER
    ]
  },
  {
    id: 2,
    username: 'jdoe',
    firstname: 'jane ',
    lastname: 'Doe',
    officeName: 'branch A',
    selectedRoles: [MANAGER],
    staff: { displayName: 'Smith, Jane', mobileNo: '5550100', isLoanOfficer: true }
  },
  { id: 3, username: 'portal', email: 'portal@example.com', officeName: 'Head Office', isSelfServiceUser: true }
];

describe('UsersComponent', () => {
  let component: UsersComponent;
  let harness: RouterTestingHarness;
  let permissions: string[];
  let wizard: Record<string, boolean>;
  const rbacEnabled = environment.productionModeEnableRBAC;
  const openPopover = jest.fn();

  const create = async (users: User[] | null = USERS) => {
    await TestBed.configureTestingModule({
      imports: [
        UsersComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([
          { path: 'appusers', component: UsersComponent, data: { users } },
          { path: '**', children: [] }
        ]),
        { provide: PopoverService, useValue: { open: openPopover } },
        { provide: ConfigurationWizardService, useValue: wizard },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    }).compileComponents();

    harness = await RouterTestingHarness.create();
    component = await harness.navigateByUrl('/appusers', UsersComponent);
    harness.detectChanges();
  };

  const element = (): HTMLElement => harness.routeNativeElement as HTMLElement;
  const panel = () => element().querySelector<HTMLElement>('.users-detail');
  const rows = () => Array.from(element().querySelectorAll<HTMLElement>('.users-row'));
  const shownIds = () =>
    component.dataSource.filteredData
      .map((row) => row.user.id)
      .sort()
      .join();
  const badges = (row: HTMLElement) =>
    Array.from(row.querySelectorAll('.users-roles .users-badge')).map((badge) => badge.textContent?.trim());
  const search = (text: string) => {
    component.searchControl.setValue(text);
    jest.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    harness.detectChanges();
  };
  const sortBy = (column: string) => {
    component.sort.active = column;
    component.sort.direction = 'asc';
    return component.dataSource
      .sortData([...component.dataSource.data], component.sort)
      .map((row) => row.user.id)
      .join();
  };

  beforeEach(() => {
    permissions = ['ALL_FUNCTIONS'];
    wizard = {};
    openPopover.mockReset();
  });

  afterEach(() => {
    jest.useRealTimers();
    environment.productionModeEnableRBAC = rbacEnabled;
  });

  it('shows the users by name, and the login name of those without one', async () => {
    await create();
    const names = rows().map((row) => row.querySelector('.users-name')?.textContent?.trim());
    const initials = rows().map((row) => row.querySelector('.users-avatar')?.textContent?.trim());
    expect(names).toEqual([
      'App Administrator',
      'jane Doe',
      'portal'
    ]);
    expect(initials).toEqual([
      'AA',
      'JD',
      'P'
    ]);
  });

  it('shows the first roles of a user and how many more there are', async () => {
    await create();
    expect(badges(rows()[0])).toEqual([
      'Branch Manager',
      'Super user',
      '+1'
    ]);
    expect(badges(rows()[1])).toEqual(['Branch Manager']);
    expect(badges(rows()[2])).toEqual(['labels.inputs.Unassigned']);
  });

  it('shows a message when there are no users', async () => {
    await create(null);
    expect(element().querySelector('.users-message')).not.toBeNull();
    expect(element().querySelector('.users-message button')).toBeNull();
  });

  it.each([
    [
      'name',
      '1,2,3'
    ],
    [
      'username',
      '2,3,1'
    ],
    [
      'email',
      '2,1,3'
    ],
    [
      'officeName',
      '2,1,3'
    ],
    [
      'roles',
      '3,2,1'
    ]
  ])('sorts by %s', async (column, expected) => {
    await create();
    expect(sortBy(column)).toBe(expected);
  });

  it.each([
    [
      'DOE jane',
      '2'
    ],
    [
      'zadmin',
      '1'
    ],
    [
      'portal@example',
      '3'
    ],
    [
      'head office',
      '1,3'
    ],
    [
      'branch manager',
      '1,2'
    ],
    [
      'smith',
      '2'
    ],
    [
      'nothing',
      ''
    ]
  ])('finds "%s"', async (text, expected) => {
    await create();
    jest.useFakeTimers();
    search(text);
    expect(shownIds()).toBe(expected);
  });

  it('filters by office and role together', async () => {
    await create();
    expect(component.offices()).toEqual([
      'branch A',
      'Head Office'
    ]);
    expect(component.roles().map((role) => role.name)).toEqual([
      'Branch Manager',
      'Super user',
      'Teller'
    ]);
    component.roleControl.setValue(MANAGER.id);
    harness.detectChanges();
    expect(shownIds()).toBe('1,2');
    component.officeControl.setValue('branch A');
    harness.detectChanges();
    expect(shownIds()).toBe('2');
  });

  it('filters the users without a role', async () => {
    await create();
    expect(component.hasUsersWithoutRole()).toBe(true);
    component.roleControl.setValue(component.noRole);
    harness.detectChanges();
    expect(shownIds()).toBe('3');
  });

  it('clears the filters when nothing matches', async () => {
    await create();
    component.officeControl.setValue('branch A');
    component.roleControl.setValue(ADMIN.id);
    harness.detectChanges();
    expect(rows()).toHaveLength(0);
    element().querySelector<HTMLButtonElement>('.users-message button')?.click();
    harness.detectChanges();
    expect(component.hasFilters).toBe(false);
    expect(rows()).toHaveLength(3);
  });

  it('shows the users again as soon as the search is cleared', async () => {
    await create();
    jest.useFakeTimers();
    search('nothing');
    expect(rows()).toHaveLength(0);
    element().querySelector<HTMLButtonElement>('.users-message button')?.click();
    harness.detectChanges();
    expect(rows()).toHaveLength(3);
  });

  it('drops a search that is still waiting when the filters are cleared', async () => {
    await create();
    jest.useFakeTimers();
    component.searchControl.setValue('nothing');
    component.clearFilters();
    jest.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    harness.detectChanges();
    expect(rows()).toHaveLength(3);
  });

  it('opens and closes the details of a user without leaving the page', async () => {
    await create();
    rows()[1].click();
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/appusers');
    expect(panel()?.textContent).toContain('Smith, Jane');
    expect(panel()?.textContent).toContain('5550100');
    expect(panel()?.textContent).not.toContain('Password never expires');
    rows()[1].click();
    harness.detectChanges();
    expect(panel()).toBeNull();
  });

  it('shows every role and the password setting in the details', async () => {
    await create();
    rows()[0].click();
    harness.detectChanges();
    expect(panel()?.querySelectorAll('.users-detail-roles-list li')).toHaveLength(3);
    expect(panel()?.textContent).toContain('All permissions');
    expect(panel()?.textContent).toContain('Password never expires');
  });

  it('returns the focus to the row when the details are closed', async () => {
    await create();
    rows()[1].click();
    harness.detectChanges();
    const focus = jest.spyOn(rows()[1], 'focus');
    panel()?.querySelector<HTMLButtonElement>('header button')?.click();
    harness.detectChanges();
    expect(focus).toHaveBeenCalled();
    expect(panel()).toBeNull();
  });

  it('opens the edit page from the table without opening the details', async () => {
    await create();
    rows()[1].querySelector<HTMLButtonElement>('.users-actions-cell button')?.click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/appusers/2/edit');
    expect(component.selectedId()).toBeNull();
  });

  it('hides the actions that the user has no permission for', async () => {
    environment.productionModeEnableRBAC = true;
    permissions = ['READ_USER'];
    await create();
    rows()[1].click();
    harness.detectChanges();
    expect(element().querySelectorAll('.users-summary button')).toHaveLength(0);
    expect(element().querySelectorAll('.users-row button')).toHaveLength(0);
    expect(panel()?.querySelectorAll('.users-detail-actions button')).toHaveLength(1);
  });

  it.each<[
      step: string,
      target: 'buttonCreateUser' | 'usersTable',
      position: string
    ]>([
    [
      'showUsers',
      'buttonCreateUser',
      'bottom'
    ],
    [
      'showUsersList',
      'usersTable',
      'top'
    ]
  ])('opens the setup wizard popover of %s', async (step, target, position) => {
    wizard = { [step]: true };
    const showPopover = jest.spyOn(UsersComponent.prototype, 'showPopover');
    await create();
    await new Promise((resolve) => setTimeout(resolve));
    expect(showPopover).toHaveBeenCalledWith(expect.anything(), component[target].nativeElement, position, true);
    showPopover.mockRestore();
  });
});
