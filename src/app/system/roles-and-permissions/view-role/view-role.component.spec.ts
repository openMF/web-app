/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';

import { AlertService } from 'app/core/alert/alert.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { AuthService } from 'app/zitadel/auth.service';
import { environment } from '../../../../environments/environment';
import { SystemService } from '../../system.service';
import { RoleDetails, RolePermission, ViewRoleComponent } from './view-role.component';

describe('ViewRoleComponent', () => {
  /**
   * Special: All Functions, All Functions read
   * Portfolio
   *   Client: Create (+ checker), Read
   *   Loan: Approve (+ checker), Create
   * Report: View Active Loans
   */
  const permissions: RolePermission[] = [
    { grouping: 'portfolio', code: 'CREATE_CLIENT', entityName: 'CLIENT', actionName: 'CREATE', selected: false },
    {
      grouping: 'portfolio',
      code: 'CREATE_CLIENT_CHECKER',
      entityName: 'CLIENT',
      actionName: 'CREATE_CHECKER',
      selected: false
    },
    { grouping: 'portfolio', code: 'READ_CLIENT', entityName: 'CLIENT', actionName: 'READ', selected: true },
    { grouping: 'portfolio', code: 'CREATE_LOAN', entityName: 'LOAN', actionName: 'CREATE', selected: false },
    { grouping: 'portfolio', code: 'APPROVE_LOAN', entityName: 'LOAN', actionName: 'APPROVE', selected: false },
    {
      grouping: 'portfolio',
      code: 'APPROVE_LOAN_CHECKER',
      entityName: 'LOAN',
      actionName: 'APPROVE',
      selected: false
    },
    {
      grouping: 'report',
      code: 'READ_Active Loans',
      entityName: 'Active Loans',
      actionName: 'READ',
      selected: false
    },
    { grouping: 'special', code: 'ALL_FUNCTIONS', selected: false },
    { grouping: 'special', code: 'ALL_FUNCTIONS_READ', selected: false }
  ];

  function setup(role: Partial<RoleDetails> = {}) {
    const roleDetails: RoleDetails = {
      id: 5,
      name: 'Loan Officer',
      description: 'Handles loans',
      disabled: false,
      permissionUsageData: permissions.map((permission) => ({ ...permission })),
      ...role
    };
    const systemService = { updateRolePermission: jest.fn().mockReturnValue(of({ resourceId: 5 })) };
    const alertService = { alert: jest.fn() };
    const pendingApproval = { handle: jest.fn().mockReturnValue(false) };
    const dialog = { open: jest.fn() };
    const routeData = new BehaviorSubject<{ roledetails: RoleDetails }>({ roledetails: roleDetails });
    const routeParams = new BehaviorSubject<{ id: string }>({ id: '5' });
    // Names are translated to German only for the group and the kind of record used by the tests.
    const german: Record<string, string> = {
      'labels.catalogs.portfolio': 'Portfolio DE',
      'labels.permissions.entities.CLIENT': 'Kunde'
    };
    const translateService = {
      currentLang: 'en-US',
      onLangChange: new Subject<unknown>(),
      instant: (key: string) => (translateService.currentLang === 'de-DE' && german[key]) || key
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ActivatedRoute, useValue: { data: routeData, params: routeParams } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: SystemService, useValue: systemService },
        { provide: TranslateService, useValue: translateService },
        { provide: AlertService, useValue: alertService },
        { provide: PendingApprovalService, useValue: pendingApproval },
        { provide: AuthService, useValue: { deleteRole: jest.fn() } },
        { provide: MatDialog, useValue: dialog }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new ViewRoleComponent());
    return {
      component,
      systemService,
      alertService,
      pendingApproval,
      dialog,
      translateService,
      routeData,
      routeParams,
      roleDetails
    };
  }

  /** Names of the rows shown in the tree. */
  const rowNames = (component: ViewRoleComponent) => component.rows.map((row) => row.label);

  /** Row of the tree with the given name. */
  const row = (component: ViewRoleComponent, label: string) => component.rows.find((r) => r.label === label);

  afterEach(() => jest.useRealTimers());

  it('shows the groups closed, with the special permissions first', () => {
    const { component } = setup();

    expect(rowNames(component)).toEqual([
      'Special',
      'Portfolio',
      'Report'
    ]);
    expect(row(component, 'Portfolio')).toMatchObject({ granted: 1, total: 6, expandable: true, expanded: false });
    expect(component.totalCount).toBe(9);
  });

  it('lists the actions of each kind of record with their checker permission on the same row', () => {
    const { component } = setup();

    component.expandAll();

    expect(rowNames(component)).toEqual([
      'Special',
      'All Functions',
      'All Functions read',
      'Portfolio',
      'Client',
      'Create',
      'Read',
      'Loan',
      'Approve',
      'Create',
      'Report',
      'View Active Loans'
    ]);
    const createClient = component.rows.find((r) => r.code === 'CREATE_CLIENT');
    expect(createClient.allow.codes).toEqual(['CREATE_CLIENT']);
    expect(createClient.checker.codes).toEqual(['CREATE_CLIENT_CHECKER']);
    expect(component.rows.find((r) => r.code === 'READ_CLIENT').checker.codes).toEqual([]);
    expect(row(component, 'Client').allow).toMatchObject({ checked: false, partlySelected: true });
  });

  it('opens the branches that match the search, and closes them again when the search is cleared', () => {
    jest.useFakeTimers();
    const { component } = setup();

    component.searchControl.setValue('approve');
    jest.advanceTimersByTime(150);

    expect(rowNames(component)).toEqual([
      'Portfolio',
      'Loan',
      'Approve'
    ]);

    component.searchControl.setValue('');
    jest.advanceTimersByTime(150);

    expect(rowNames(component)).toEqual([
      'Special',
      'Portfolio',
      'Report'
    ]);
  });

  it('matches the search against permission codes and the names of kinds of record', () => {
    jest.useFakeTimers();
    const { component } = setup();

    component.searchControl.setValue('create_client_checker');
    jest.advanceTimersByTime(150);
    expect(component.rows.filter((r) => r.type === 'permission').map((r) => r.code)).toEqual(['CREATE_CLIENT']);

    component.searchControl.setValue('client');
    jest.advanceTimersByTime(150);
    expect(component.rows.filter((r) => r.type === 'permission').map((r) => r.code)).toEqual([
      'CREATE_CLIENT',
      'READ_CLIENT'
    ]);
  });

  it('does not change permissions until editing starts', () => {
    const { component } = setup();
    component.expandAll();

    component.toggleColumn(row(component, 'Loan').allow);

    expect(component.changedCount).toBe(0);
  });

  it('grants and revokes every permission of a column under a row', () => {
    const { component } = setup();
    component.expandAll();
    component.startEditing();

    component.toggleColumn(row(component, 'Loan').checker);

    expect(component.selected.has('APPROVE_LOAN_CHECKER')).toBe(true);
    expect(component.selected.has('APPROVE_LOAN')).toBe(false);
    expect(row(component, 'Loan').checker.checked).toBe(true);
    expect(row(component, 'Loan').changed).toBe(true);
    expect(component.changedCount).toBe(1);
    expect(component.hasUnsavedChanges()).toBe(true);

    component.toggleColumn(row(component, 'Loan').checker);

    expect(component.changedCount).toBe(0);
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it('selects and clears only the permissions that match the search', () => {
    jest.useFakeTimers();
    const { component } = setup();
    component.startEditing();
    component.searchControl.setValue('loan');
    jest.advanceTimersByTime(150);

    component.selectAllMatching();

    expect(Array.from(component.selected).sort()).toEqual([
      'APPROVE_LOAN',
      'APPROVE_LOAN_CHECKER',
      'CREATE_LOAN',
      'READ_Active Loans',
      'READ_CLIENT'
    ]);
    expect(component.allMatchingSelected).toBe(true);

    component.clearMatching();

    expect(Array.from(component.selected)).toEqual(['READ_CLIENT']);
  });

  it('selects and clears only the permissions whose code matches the search, not the other column of the row', () => {
    jest.useFakeTimers();
    const { component } = setup();
    component.startEditing();
    component.searchControl.setValue('_checker');
    jest.advanceTimersByTime(150);

    component.selectAllMatching();

    expect(Array.from(component.selected).sort()).toEqual([
      'APPROVE_LOAN_CHECKER',
      'CREATE_CLIENT_CHECKER',
      'READ_CLIENT'
    ]);

    component.clearMatching();

    expect(Array.from(component.selected)).toEqual(['READ_CLIENT']);
  });

  it('selects and clears only the permissions that match the Granted or Not granted filter', () => {
    const { component } = setup({
      permissionUsageData: permissions.map((permission) => ({
        ...permission,
        selected: permission.selected || permission.code === 'CREATE_CLIENT'
      }))
    });
    component.startEditing();

    // Create Client is shown because CREATE_CLIENT is granted; its checker permission is not.
    component.statusFilter.setValue('selected');
    expect(component.allMatchingSelected).toBe(true);
    component.selectAllMatching();
    expect(component.selected.has('CREATE_CLIENT_CHECKER')).toBe(false);
    expect(component.changedCount).toBe(0);

    // Create Client is shown because CREATE_CLIENT_CHECKER is not granted; CREATE_CLIENT is.
    component.statusFilter.setValue('notSelected');
    expect(component.someMatchingSelected).toBe(false);
    component.clearMatching();
    expect(component.selected.has('CREATE_CLIENT')).toBe(true);
    expect(component.selected.has('READ_CLIENT')).toBe(true);
    expect(component.changedCount).toBe(0);
  });

  it('filters by the saved permissions, so rows stay while they are changed', () => {
    const { component } = setup();
    component.startEditing();

    component.statusFilter.setValue('selected');
    expect(component.rows.filter((r) => r.type === 'permission').map((r) => r.code)).toEqual(['READ_CLIENT']);

    component.toggleColumn(component.rows.find((r) => r.code === 'READ_CLIENT').allow);

    expect(component.rows.filter((r) => r.type === 'permission').map((r) => r.code)).toEqual(['READ_CLIENT']);
    expect(component.selected.has('READ_CLIENT')).toBe(false);
  });

  it('shows only the changed permissions with the Changed filter', () => {
    const { component } = setup();
    component.expandAll();
    component.startEditing();
    component.toggleColumn(component.rows.find((r) => r.code === 'CREATE_LOAN').allow);

    component.statusFilter.setValue('changed');

    expect(rowNames(component)).toEqual([
      'Portfolio',
      'Loan',
      'Create'
    ]);
  });

  it('saves only the changed permissions and leaves edit mode', () => {
    const { component, systemService, alertService } = setup();
    component.expandAll();
    component.startEditing();
    component.toggleColumn(component.rows.find((r) => r.code === 'CREATE_LOAN').allow);
    component.toggleColumn(component.rows.find((r) => r.code === 'READ_CLIENT').allow);
    component.statusFilter.setValue('changed');

    component.savePermissions();

    expect(systemService.updateRolePermission).toHaveBeenCalledWith('5', {
      permissions: { CREATE_LOAN: true, READ_CLIENT: false }
    });
    expect(alertService.alert).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
    expect(component.editing).toBe(false);
    expect(component.changedCount).toBe(0);
    expect(component.statusFilter.value).toBe('all');
    expect(component.selected.has('CREATE_LOAN')).toBe(true);
  });

  it('keeps the saved permissions when the change waits for a checker', () => {
    const { component, pendingApproval, alertService } = setup();
    pendingApproval.handle.mockReturnValue(true);
    component.expandAll();
    component.startEditing();
    component.toggleColumn(component.rows.find((r) => r.code === 'CREATE_LOAN').allow);

    component.savePermissions();

    expect(alertService.alert).not.toHaveBeenCalled();
    expect(component.editing).toBe(false);
    expect(component.selected.has('CREATE_LOAN')).toBe(false);
  });

  it('does not let permissions be changed while the save is running, and saves only what was sent', () => {
    const { component, systemService } = setup();
    const response = new Subject<unknown>();
    systemService.updateRolePermission.mockReturnValue(response);
    component.expandAll();
    component.startEditing();
    component.toggleColumn(component.rows.find((r) => r.code === 'CREATE_LOAN').allow);

    component.savePermissions();
    expect(component.saving).toBe(true);

    component.toggleColumn(component.rows.find((r) => r.code === 'READ_CLIENT').allow);
    component.clearMatching();
    component.cancelEditing();

    expect(Array.from(component.selected).sort()).toEqual([
      'CREATE_LOAN',
      'READ_CLIENT'
    ]);
    expect(component.editing).toBe(true);

    response.next({ resourceId: 5 });
    response.complete();

    expect(systemService.updateRolePermission).toHaveBeenCalledWith('5', { permissions: { CREATE_LOAN: true } });
    expect(component.saving).toBe(false);
    expect(component.editing).toBe(false);
    expect(Array.from(component.selected).sort()).toEqual([
      'CREATE_LOAN',
      'READ_CLIENT'
    ]);
    expect(row(component, 'Client').granted).toBe(1);
    expect(component.changedCount).toBe(0);
  });

  it('stays in edit mode and keeps the changes when the save fails', () => {
    const { component, systemService, alertService } = setup();
    systemService.updateRolePermission.mockReturnValue(throwError(() => new Error('Save failed')));
    component.expandAll();
    component.startEditing();
    component.toggleColumn(component.rows.find((r) => r.code === 'CREATE_LOAN').allow);

    component.savePermissions();

    expect(alertService.alert).not.toHaveBeenCalled();
    expect(component.saving).toBe(false);
    expect(component.editing).toBe(true);
    expect(component.selected.has('CREATE_LOAN')).toBe(true);
    expect(component.changedCount).toBe(1);
    expect(component.hasUnsavedChanges()).toBe(true);

    // The changes can still be made and saved again.
    component.toggleColumn(component.rows.find((r) => r.code === 'READ_CLIENT').allow);
    expect(component.changedCount).toBe(2);
  });

  it('discards the changes on cancel', () => {
    const { component, systemService } = setup();
    component.expandAll();
    component.startEditing();
    component.toggleColumn(row(component, 'Portfolio').allow);

    component.cancelEditing();

    expect(Array.from(component.selected)).toEqual(['READ_CLIENT']);
    expect(component.editing).toBe(false);
    expect(component.hasUnsavedChanges()).toBe(false);
    expect(systemService.updateRolePermission).not.toHaveBeenCalled();
  });

  it('does not let the Super user role be changed', () => {
    const { component } = setup({ name: 'Super user' });

    component.startEditing();

    expect(component.isSuperUser).toBe(true);
    expect(component.editing).toBe(false);
  });

  it('grants with a parent check box only the permissions that match the search', () => {
    jest.useFakeTimers();
    const { component } = setup();
    component.startEditing();
    component.searchControl.setValue('_checker');
    jest.advanceTimersByTime(150);

    // CREATE_CLIENT is on a matching row, but does not match the search itself.
    expect(row(component, 'Client').allow.codes).toEqual([]);
    expect(row(component, 'Client').checker.codes).toEqual(['CREATE_CLIENT_CHECKER']);

    component.toggleColumn(row(component, 'Portfolio').checker);
    component.toggleColumn(row(component, 'Portfolio').allow);

    expect(Array.from(component.selected).sort()).toEqual([
      'APPROVE_LOAN_CHECKER',
      'CREATE_CLIENT_CHECKER',
      'READ_CLIENT'
    ]);
  });

  it('selects and clears with the search that is typed, before it is applied', () => {
    jest.useFakeTimers();
    const { component } = setup();
    component.startEditing();

    component.searchControl.setValue('_checker');
    component.selectAllMatching();

    expect(Array.from(component.selected).sort()).toEqual([
      'APPROVE_LOAN_CHECKER',
      'CREATE_CLIENT_CHECKER',
      'READ_CLIENT'
    ]);

    component.searchControl.setValue('read_client');
    component.clearMatching();

    expect(Array.from(component.selected).sort()).toEqual([
      'APPROVE_LOAN_CHECKER',
      'CREATE_CLIENT_CHECKER'
    ]);
  });

  it('shows the names in the new language when the language changes, keeping the changes and the open rows', () => {
    jest.useFakeTimers();
    const { component, translateService } = setup();
    component.expandAll();
    component.startEditing();
    component.toggleColumn(component.rows.find((r) => r.code === 'CREATE_LOAN').allow);

    translateService.currentLang = 'de-DE';
    translateService.onLangChange.next({ lang: 'de-DE' });

    expect(rowNames(component)).toContain('Portfolio DE');
    expect(rowNames(component)).toContain('Kunde');
    expect(row(component, 'Portfolio DE').expanded).toBe(true);
    expect(component.selected.has('CREATE_LOAN')).toBe(true);
    expect(component.changedCount).toBe(1);

    component.searchControl.setValue('kunde');
    jest.advanceTimersByTime(150);

    expect(component.rows.filter((r) => r.type === 'permission').map((r) => r.code)).toEqual([
      'CREATE_CLIENT',
      'READ_CLIENT'
    ]);
  });

  it('goes back to all permissions when another role is opened while the Changed filter is on', () => {
    const { component, routeData, roleDetails } = setup();
    component.expandAll();
    component.startEditing();
    component.toggleColumn(component.rows.find((r) => r.code === 'CREATE_LOAN').allow);
    component.statusFilter.setValue('changed');

    routeData.next({ roledetails: { ...roleDetails, id: 6, name: 'Teller' } });

    expect(component.editing).toBe(false);
    expect(component.statusFilter.value).toBe('all');
    expect(rowNames(component)).toEqual([
      'Special',
      'Portfolio',
      'Report'
    ]);
  });

  it('does not apply a save to another role opened while it was running', () => {
    const { component, systemService, alertService, routeData, routeParams, roleDetails } = setup();
    const response = new Subject<unknown>();
    systemService.updateRolePermission.mockReturnValue(response);
    component.expandAll();
    component.startEditing();
    component.toggleColumn(component.rows.find((r) => r.code === 'CREATE_LOAN').allow);
    component.savePermissions();

    routeData.next({ roledetails: { ...roleDetails, id: 6, name: 'Teller' } });
    routeParams.next({ id: '6' });
    response.next({ resourceId: 5 });
    response.complete();

    expect(component.selected.has('CREATE_LOAN')).toBe(false);
    expect(alertService.alert).not.toHaveBeenCalled();
    expect(component.saving).toBe(false);
    expect(component.changedCount).toBe(0);
  });

  it('does not enable, disable or delete the role while permission changes are unsaved or being saved', () => {
    const { component, dialog, systemService } = setup();
    systemService.updateRolePermission.mockReturnValue(new Subject<unknown>());
    expect(component.roleActionsDisabled).toBe(false);

    component.expandAll();
    component.startEditing();
    component.toggleColumn(component.rows.find((r) => r.code === 'CREATE_LOAN').allow);

    expect(component.roleActionsDisabled).toBe(true);
    component.deleteRole();
    component.enableRolesConfirmation();
    component.disableRolesConfirmation();
    expect(dialog.open).not.toHaveBeenCalled();

    component.savePermissions();
    expect(component.roleActionsDisabled).toBe(true);
  });

  describe('role actions', () => {
    const oidcServerEnabled = environment.OIDC.oidcServerEnabled;

    beforeEach(() => (environment.OIDC.oidcServerEnabled = true));
    afterEach(() => (environment.OIDC.oidcServerEnabled = oidcServerEnabled));

    function run(held: boolean) {
      const { component, dialog, systemService, pendingApproval } = setup();
      const response = held ? { commandId: 42, rollbackTransaction: true } : { resourceId: 5 };
      const request = jest.fn(() => of(response));
      Object.assign(systemService, { deleteRole: request, enableRole: request, disableRole: request });
      pendingApproval.handle.mockReturnValue(held);
      dialog.open.mockReturnValue({ afterClosed: () => of({ delete: true, enable: true, disable: true }) });
      component.deleteRole();
      component.enableRolesConfirmation();
      component.disableRolesConfirmation();
      expect(pendingApproval.handle.mock.calls).toEqual([
        [response],
        [response],
        [response]
      ]);
      return {
        navigate: TestBed.inject(Router).navigate,
        deleteInProvider: TestBed.inject(AuthService).deleteRole
      };
    }

    it('go back to the list when they are done', () => {
      const { navigate, deleteInProvider } = run(false);
      expect(navigate).toHaveBeenCalledTimes(3);
      expect(deleteInProvider).toHaveBeenCalledWith('5');
    });

    it('stay on the role and keep it in the identity provider while they wait for approval', () => {
      const { navigate, deleteInProvider } = run(true);
      expect(navigate).not.toHaveBeenCalled();
      expect(deleteInProvider).not.toHaveBeenCalled();
    });
  });
});
