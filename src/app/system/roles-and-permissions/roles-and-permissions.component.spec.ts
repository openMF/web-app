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
import { Observable, Subject, of, throwError } from 'rxjs';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import { IconsModule } from 'app/shared/icons.module';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { environment } from '../../../environments/environment';
import { PermissionData } from '../permission-tree/permission-tree-page';
import { SystemService } from '../system.service';
import { Role, descriptionKey, grantedPermissions } from './role-presentation';
import { RolesAndPermissionsComponent, SEARCH_DEBOUNCE_MS } from './roles-and-permissions.component';

const ROLES: Role[] = [
  { id: 1, name: 'Super user', description: 'This role provides all application permissions', disabled: false },
  { id: 2, name: 'Loan Officer', description: 'Creates loans', disabled: false },
  { id: 3, name: 'accountant', description: 'Closes the books', disabled: true },
  { id: 4, name: 'Teller', disabled: false }
];

const permission = (grouping: string, code: string, selected: boolean): PermissionData => ({
  grouping,
  code,
  selected
});

const PERMISSIONS: PermissionData[] = [
  permission('special', 'ALL_FUNCTIONS', false),
  permission('accounting', 'CREATE_GLACCOUNT', true),
  permission('portfolio', 'CREATE_LOAN', true),
  permission('portfolio', 'READ_LOAN', true),
  permission('portfolio', 'DELETE_LOAN', false)
];

type RoleResponse = { permissionUsageData?: PermissionData[] };

describe('RolesAndPermissionsComponent', () => {
  let component: RolesAndPermissionsComponent;
  let harness: RouterTestingHarness;
  let permissions: string[];
  let wizard: Partial<ConfigurationWizardService>;
  const rbacEnabled = environment.productionModeEnableRBAC;
  const getRole = jest.fn<(roleId: number) => Observable<RoleResponse>>();
  const openPopover = jest.fn();

  const create = async (roles: Role[] | null = ROLES) => {
    await TestBed.configureTestingModule({
      imports: [
        RolesAndPermissionsComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([
          { path: 'roles', component: RolesAndPermissionsComponent, data: { roles } },
          { path: '**', children: [] }
        ]),
        { provide: SystemService, useValue: { getRole } },
        { provide: ConfigurationWizardService, useValue: wizard },
        { provide: PopoverService, useValue: { open: openPopover } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } }
      ]
    }).compileComponents();

    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      labels: {
        inputs: {
          Enabled: 'Enabled',
          Disabled: 'Disabled',
          'This role provides all application permissions': 'This role provides all application permissions.'
        },
        catalogs: { portfolio: 'Portfolio', accounting: 'Accounting' }
      }
    });
    translate.setTranslation('fr', {
      labels: { inputs: { Enabled: 'Activé', Disabled: 'Désactivé' }, catalogs: { portfolio: 'Portefeuille' } }
    });
    translate.use('en');

    harness = await RouterTestingHarness.create();
    component = await harness.navigateByUrl('/roles', RolesAndPermissionsComponent);
    harness.detectChanges();
  };

  const element = (): HTMLElement => harness.routeNativeElement as HTMLElement;
  const panel = () => element().querySelector<HTMLElement>('.roles-detail');
  const rows = () => Array.from(element().querySelectorAll<HTMLElement>('.roles-row'));
  const names = () => Array.from(element().querySelectorAll('td.roles-name-cell')).map((td) => td.textContent?.trim());
  const groups = () =>
    Array.from(element().querySelectorAll('.roles-group')).map((group) =>
      Array.from(group.children, (part) => part.textContent?.trim()).join(' ')
    );
  const select = (name: string) => {
    rows()
      .find((row) => row.textContent?.includes(name))
      ?.click();
    harness.detectChanges();
  };
  const search = (text: string) => {
    jest.useFakeTimers();
    component.searchControl.setValue(text);
    jest.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    jest.useRealTimers();
    harness.detectChanges();
  };

  beforeEach(() => {
    permissions = ['ALL_FUNCTIONS'];
    wizard = {};
    openPopover.mockReset();
    getRole.mockReset();
    getRole.mockReturnValue(of({ permissionUsageData: PERMISSIONS }));
  });

  afterEach(() => {
    jest.useRealTimers();
    environment.productionModeEnableRBAC = rbacEnabled;
  });

  it('shows the roles by name, whatever the case', async () => {
    await create();
    expect(names()).toEqual([
      'accountant',
      'Loan Officer',
      'Super user',
      'Teller'
    ]);
    expect(getRole).not.toHaveBeenCalled();
  });

  it('sorts by status', async () => {
    await create();
    component.sort.sort({ id: 'status', start: 'asc', disableClear: false });
    harness.detectChanges();
    expect(names()[0]).toBe('accountant');
  });

  it('shows a message without a clear button when there are no roles', async () => {
    await create(null);
    expect(element().querySelector('.roles-message')).not.toBeNull();
    expect(element().querySelector('.roles-message button')).toBeNull();
  });

  it.each([
    [
      'LOAN officer',
      ['Loan Officer']
    ],
    [
      'books',
      ['accountant']
    ],
    [
      'disabled',
      ['accountant']
    ]
  ])('finds roles by "%s"', async (text, expected) => {
    await create();
    search(text);
    expect(names()).toEqual(expected);
  });

  it('filters by status and counts the roles that match the search', async () => {
    await create();
    expect(component.statusCounts()).toEqual({ ALL: 4, ENABLED: 3, DISABLED: 1 });

    component.statusControl.setValue('DISABLED');
    harness.detectChanges();
    expect(names()).toEqual(['accountant']);

    search('loan');
    expect(names()).toEqual([]);
    expect(component.statusCounts()).toEqual({ ALL: 1, ENABLED: 1, DISABLED: 0 });
  });

  it('selects All again when the selected status is cleared', async () => {
    await create();
    component.statusControl.setValue(null as never);
    expect(component.statusControl.value).toBe('ALL');
  });

  it('clears the search and the status', async () => {
    await create();
    component.statusControl.setValue('DISABLED');
    search('nothing');
    jest.useFakeTimers();
    element().querySelector<HTMLButtonElement>('.roles-message button')?.click();
    jest.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    jest.useRealTimers();
    harness.detectChanges();
    expect(names()).toHaveLength(4);
    expect(component.hasFilters).toBe(false);
  });

  it('shows the permissions of the selected role in each group, and hides them again', async () => {
    await create();
    select('Loan Officer');
    expect(getRole).toHaveBeenCalledWith(2);
    expect(panel()?.textContent).toContain('Creates loans');
    expect(groups()).toEqual([
      'Portfolio 2 / 3',
      'Accounting 1 / 1'
    ]);

    select('Loan Officer');
    expect(panel()).toBeNull();
  });

  it('does not count the permissions of the Super user, nor offers to edit it', async () => {
    await create();
    select('Super user');
    expect(getRole).not.toHaveBeenCalled();
    expect(panel()?.textContent).toContain('labels.text.Super user role cannot be edited');
    expect(panel()?.textContent).toContain('This role provides all application permissions.');
    expect(panel()?.querySelectorAll('.roles-detail-actions button')).toHaveLength(1);
    expect(rows()[2].querySelector('button')).toBeNull();
  });

  it('says when a role can do everything', async () => {
    getRole.mockReturnValue(of({ permissionUsageData: [permission('special', 'ALL_FUNCTIONS', true)] }));
    await create();
    select('Teller');
    expect(panel()?.textContent).toContain('labels.text.Role has all functions');
  });

  it('ignores the permissions of a role that is no longer selected', async () => {
    const late = new Subject<RoleResponse>();
    getRole.mockReturnValueOnce(late);
    await create();
    select('Teller');
    expect(component.permissionsLoading()).toBe(true);
    select('Loan Officer');
    late.next({ permissionUsageData: [] });
    harness.detectChanges();
    expect(groups()).toHaveLength(2);
  });

  it('offers to try again when the permissions fail to load', async () => {
    getRole.mockReturnValueOnce(throwError(() => new Error('failed')));
    await create();
    select('Teller');
    const retry = panel()?.querySelector<HTMLButtonElement>('.roles-permissions-failed button');
    expect(retry).toBeTruthy();
    retry?.click();
    harness.detectChanges();
    expect(groups()).toHaveLength(2);
  });

  it('opens the edit page without selecting the role', async () => {
    await create();
    rows()[1].querySelector('button')?.click();
    await harness.fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/roles/2/edit');
    expect(component.selectedId()).toBeNull();
  });

  it('hides the add and edit buttons without the permissions', async () => {
    environment.productionModeEnableRBAC = true;
    permissions = ['READ_ROLE'];
    await create();
    expect(element().querySelector('.roles-summary button')).toBeNull();
    expect(element().querySelector('.roles-row button')).toBeNull();
  });

  it('translates the page again when the language changes', async () => {
    await create();
    select('Loan Officer');
    TestBed.inject(TranslateService).use('fr');
    harness.detectChanges();
    expect(rows()[1].textContent).toContain('Activé');
    expect(groups()[0]).toBe('Portefeuille 2 / 3');
  });

  it.each([
    'showRolesandPermissionPage',
    'showRolesandPermissionList'
  ] as const)('opens the configuration wizard for %s', async (step) => {
    wizard = { [step]: true };
    await create();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(openPopover).toHaveBeenCalledTimes(1);
    expect(openPopover.mock.calls[0].slice(0, 2).every(Boolean)).toBe(true);
  });
});

describe('role presentation', () => {
  it('counts the granted permissions, the groups with the most first', () => {
    expect(grantedPermissions(PERMISSIONS)).toEqual({
      granted: 3,
      total: 5,
      allFunctions: false,
      groups: [
        { grouping: 'portfolio', granted: 2, total: 3 },
        { grouping: 'accounting', granted: 1, total: 1 }
      ]
    });
  });

  it('translates only the default description of the Super user', () => {
    expect(descriptionKey({ id: 1, name: 'a', description: 'This role provides all application permissions.' })).toBe(
      'labels.inputs.This role provides all application permissions'
    );
    expect(descriptionKey({ id: 2, name: 'b', description: 'Creates loans' })).toBeNull();
    expect(descriptionKey({ id: 3, name: 'c' })).toBeNull();
  });
});
