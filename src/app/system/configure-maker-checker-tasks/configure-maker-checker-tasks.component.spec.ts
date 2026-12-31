/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';

import { AlertService } from 'app/core/alert/alert.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ConfigurationWizardService } from '../../configuration-wizard/configuration-wizard.service';
import { PopoverService } from '../../configuration-wizard/popover/popover.service';
import { SystemService } from '../system.service';
import { ConfigureMakerCheckerTasksComponent, MakerCheckerPermission } from './configure-maker-checker-tasks.component';

describe('ConfigureMakerCheckerTasksComponent', () => {
  /**
   * Account transfer: Create Standing instruction (one kind of record, so listed flat)
   * Portfolio
   *   Client: Activate, Create
   *   Loan: Approve, Disburse
   */
  const permissions: MakerCheckerPermission[] = [
    {
      grouping: 'account_transfer',
      code: 'CREATE_STANDINGINSTRUCTION',
      entityName: 'STANDINGINSTRUCTION',
      actionName: 'CREATE',
      selected: true
    },
    { grouping: 'portfolio', code: 'CREATE_CLIENT', entityName: 'CLIENT', actionName: 'CREATE', selected: false },
    { grouping: 'portfolio', code: 'ACTIVATE_CLIENT', entityName: 'CLIENT', actionName: 'ACTIVATE', selected: true },
    { grouping: 'portfolio', code: 'APPROVE_LOAN', entityName: 'LOAN', actionName: 'APPROVE', selected: false },
    { grouping: 'portfolio', code: 'DISBURSE_LOAN', entityName: 'LOAN', actionName: 'DISBURSE', selected: false }
  ];

  function setup(options: { makerChecker?: unknown } = {}) {
    const systemService = {
      updateMakerCheckerPermission: jest.fn().mockReturnValue(of({ resourceId: 1 })),
      getConfigurationByName: jest
        .fn()
        .mockReturnValue(
          'makerChecker' in options ? options.makerChecker : of({ name: 'maker-checker', enabled: true })
        )
    };
    const alertService = { alert: jest.fn() };
    const pendingApproval = { handle: jest.fn().mockReturnValue(false) };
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
        {
          provide: ActivatedRoute,
          useValue: { data: of({ permissions: permissions.map((permission) => ({ ...permission })) }) }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: ChangeDetectorRef, useValue: { markForCheck: jest.fn() } },
        { provide: SystemService, useValue: systemService },
        { provide: TranslateService, useValue: translateService },
        { provide: AlertService, useValue: alertService },
        { provide: PendingApprovalService, useValue: pendingApproval },
        { provide: ConfigurationWizardService, useValue: {} },
        { provide: PopoverService, useValue: { open: jest.fn() } }
      ]
    });
    const component = TestBed.runInInjectionContext(() => new ConfigureMakerCheckerTasksComponent());
    return { component, systemService, alertService, pendingApproval, translateService };
  }

  /** Names of the rows shown in the tree. */
  const rowNames = (component: ConfigureMakerCheckerTasksComponent) => component.rows.map((row) => row.label);

  /** Row of the tree with the given name. */
  const row = (component: ConfigureMakerCheckerTasksComponent, label: string) =>
    component.rows.find((r) => r.label === label);

  afterEach(() => jest.useRealTimers());

  it('shows the groups closed, with how many of their tasks need approval', () => {
    const { component } = setup();

    expect(rowNames(component)).toEqual([
      'Account transfer',
      'Portfolio'
    ]);
    expect(row(component, 'Portfolio')).toMatchObject({ enabled: 1, total: 4, expanded: false, partlySelected: true });
    expect(component.selected.size).toBe(2);
    expect(component.totalCount).toBe(5);
  });

  it('lists the tasks of each kind of record, and those of a group with one kind of record right under it', () => {
    const { component } = setup();

    component.expandAll();

    expect(rowNames(component)).toEqual([
      'Account transfer',
      'Create Standinginstruction',
      'Portfolio',
      'Client',
      'Activate',
      'Create',
      'Loan',
      'Approve',
      'Disburse'
    ]);
    expect(row(component, 'Activate')).toMatchObject({ code: 'ACTIVATE_CLIENT', checked: true, level: 2 });
    expect(row(component, 'Approve')).toMatchObject({ code: 'APPROVE_LOAN', checked: false });
  });

  it('ties each check box to its own task, whatever group it is in', () => {
    const { component, systemService } = setup();
    component.expandAll();
    component.startEditing();

    component.toggleTasks(row(component, 'Approve'));
    component.saveTasks();

    expect(systemService.updateMakerCheckerPermission).toHaveBeenCalledWith({ permissions: { APPROVE_LOAN: true } });
  });

  it('turns every task of a kind of record on, or off when they all need approval', () => {
    const { component } = setup();
    component.expandAll();
    component.startEditing();

    component.toggleTasks(row(component, 'Client'));
    expect(row(component, 'Client')).toMatchObject({ checked: true, partlySelected: false, enabled: 2 });

    component.toggleTasks(row(component, 'Client'));
    expect(row(component, 'Client')).toMatchObject({ checked: false, enabled: 0 });
    expect(component.changedCount).toBe(1);
  });

  it("doesn't change anything until editing starts", () => {
    const { component } = setup();
    component.expandAll();

    component.toggleTasks(row(component, 'Approve'));

    expect(row(component, 'Approve').checked).toBe(false);
    expect(component.hasUnsavedChanges()).toBe(false);
  });

  it('finds tasks by name or code and opens the rows that contain them', () => {
    jest.useFakeTimers();
    const { component } = setup();

    component.searchControl.setValue('disburse');
    jest.advanceTimersByTime(200);

    expect(rowNames(component)).toEqual([
      'Portfolio',
      'Loan',
      'Disburse'
    ]);

    component.searchControl.setValue('');
    jest.advanceTimersByTime(200);

    expect(rowNames(component)).toEqual([
      'Account transfer',
      'Portfolio'
    ]);
  });

  it('shows only the tasks that need approval, or only those that do not', () => {
    const { component } = setup();

    component.statusFilter.setValue('selected');
    expect(rowNames(component)).toEqual([
      'Account transfer',
      'Create Standinginstruction',
      'Portfolio',
      'Client',
      'Activate'
    ]);

    component.statusFilter.setValue('notSelected');
    expect(rowNames(component)).toEqual([
      'Portfolio',
      'Client',
      'Create',
      'Loan',
      'Approve',
      'Disburse'
    ]);
  });

  it('selects and clears only the tasks that match the search', () => {
    jest.useFakeTimers();
    const { component } = setup();
    component.startEditing();
    component.searchControl.setValue('loan');
    jest.advanceTimersByTime(200);

    component.selectAllMatching();

    expect(component.selected).toEqual(
      new Set([
        'CREATE_STANDINGINSTRUCTION',
        'ACTIVATE_CLIENT',
        'APPROVE_LOAN',
        'DISBURSE_LOAN'
      ])
    );

    component.clearMatching();

    expect(component.selected).toEqual(
      new Set([
        'CREATE_STANDINGINSTRUCTION',
        'ACTIVATE_CLIENT'
      ])
    );
  });

  it('selects and clears the tasks that match the search as typed, before the list catches up', () => {
    jest.useFakeTimers();
    const { component } = setup();
    component.startEditing();
    component.searchControl.setValue('loan');

    component.selectAllMatching();

    expect(component.selected).toEqual(
      new Set([
        'CREATE_STANDINGINSTRUCTION',
        'ACTIVATE_CLIENT',
        'APPROVE_LOAN',
        'DISBURSE_LOAN'
      ])
    );

    component.searchControl.setValue('approve');
    component.clearMatching();

    expect(component.selected).toEqual(
      new Set([
        'CREATE_STANDINGINSTRUCTION',
        'ACTIVATE_CLIENT',
        'DISBURSE_LOAN'
      ])
    );
  });

  it('ignores changes while saving, so only what was sent is marked as saved', () => {
    const { component, systemService } = setup();
    const response = new Subject<unknown>();
    systemService.updateMakerCheckerPermission.mockReturnValue(response);
    component.expandAll();
    component.startEditing();
    component.toggleTasks(row(component, 'Approve'));

    component.saveTasks();
    component.toggleTasks(row(component, 'Disburse'));
    component.selectAllMatching();
    response.next({ resourceId: 1 });
    response.complete();

    expect(systemService.updateMakerCheckerPermission).toHaveBeenCalledWith({ permissions: { APPROVE_LOAN: true } });
    expect(component.selected).toEqual(
      new Set([
        'CREATE_STANDINGINSTRUCTION',
        'ACTIVATE_CLIENT',
        'APPROVE_LOAN'
      ])
    );
    expect(component.saving).toBe(false);
  });

  it('discards the changes on cancel', () => {
    const { component, systemService } = setup();
    component.startEditing();
    component.selectAllMatching();
    expect(component.hasUnsavedChanges()).toBe(true);

    component.cancelEditing();

    expect(component.editing).toBe(false);
    expect(component.selected.size).toBe(2);
    expect(component.changedCount).toBe(0);
    expect(systemService.updateMakerCheckerPermission).not.toHaveBeenCalled();
  });

  it('saves only the changed tasks and confirms it', () => {
    const { component, systemService, alertService } = setup();
    component.expandAll();
    component.startEditing();
    component.toggleTasks(row(component, 'Activate'));
    component.toggleTasks(row(component, 'Disburse'));

    component.saveTasks();

    expect(systemService.updateMakerCheckerPermission).toHaveBeenCalledWith({
      permissions: { ACTIVATE_CLIENT: false, DISBURSE_LOAN: true }
    });
    expect(alertService.alert).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'success', message: 'labels.text.Maker checker tasks saved' })
    );
    expect(component.editing).toBe(false);
    expect(component.changedCount).toBe(0);
    expect(row(component, 'Disburse').checked).toBe(true);
  });

  it('stays in edit mode and keeps the changes when the save fails', () => {
    const { component, systemService, alertService } = setup();
    systemService.updateMakerCheckerPermission.mockReturnValue(throwError(() => new Error('Save failed')));
    component.expandAll();
    component.startEditing();
    component.toggleTasks(row(component, 'Approve'));

    component.saveTasks();

    expect(alertService.alert).not.toHaveBeenCalled();
    expect(component.saving).toBe(false);
    expect(component.editing).toBe(true);
    expect(component.selected.has('APPROVE_LOAN')).toBe(true);
    expect(component.changedCount).toBe(1);
    expect(component.hasUnsavedChanges()).toBe(true);

    // The changes can still be made and saved again.
    component.toggleTasks(row(component, 'Disburse'));
    expect(component.changedCount).toBe(2);

    systemService.updateMakerCheckerPermission.mockReturnValue(of({ resourceId: 1 }));
    component.saveTasks();

    expect(systemService.updateMakerCheckerPermission).toHaveBeenLastCalledWith({
      permissions: { APPROVE_LOAN: true, DISBURSE_LOAN: true }
    });
    expect(component.editing).toBe(false);
    expect(component.changedCount).toBe(0);
  });

  it('keeps the saved tasks when the change is sent for approval', () => {
    const { component, alertService, pendingApproval } = setup();
    pendingApproval.handle.mockReturnValue(true);
    component.startEditing();
    component.selectAllMatching();

    component.saveTasks();

    expect(component.selected.size).toBe(2);
    expect(alertService.alert).not.toHaveBeenCalled();
  });

  it('shows the names in the new language when the language changes, keeping the changes and the open rows', () => {
    jest.useFakeTimers();
    const { component, translateService } = setup();
    component.expandAll();
    component.startEditing();
    component.toggleTasks(row(component, 'Approve'));

    translateService.currentLang = 'de-DE';
    translateService.onLangChange.next({ lang: 'de-DE' });

    expect(rowNames(component)).toContain('Portfolio DE');
    expect(rowNames(component)).toContain('Kunde');
    expect(row(component, 'Portfolio DE').expanded).toBe(true);
    expect(row(component, 'Kunde').expanded).toBe(true);
    expect(component.selected.has('APPROVE_LOAN')).toBe(true);
    expect(component.changedCount).toBe(1);

    component.searchControl.setValue('kunde');
    jest.advanceTimersByTime(200);

    expect(component.rows.filter((r) => r.type === 'task').map((r) => r.code)).toEqual([
      'ACTIVATE_CLIENT',
      'CREATE_CLIENT'
    ]);
  });

  it('leaves the Changed filter when editing stops', () => {
    const { component } = setup();
    component.startEditing();
    component.selectAllMatching();
    component.statusFilter.setValue('changed');
    expect(rowNames(component)).toContain('Loan');

    component.cancelEditing();

    expect(component.statusFilter.value).toBe('all');
  });

  it('tells whether maker-checker is turned off', () => {
    expect(setup({ makerChecker: of({ name: 'maker-checker', enabled: false }) }).component.makerCheckerEnabled).toBe(
      false
    );
    TestBed.resetTestingModule();
    expect(setup({ makerChecker: throwError(() => new Error('forbidden')) }).component.makerCheckerEnabled).toBeNull();
  });
});
