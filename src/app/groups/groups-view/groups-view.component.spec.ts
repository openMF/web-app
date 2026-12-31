/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { DatePipe } from '@angular/common';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatMenu } from '@angular/material/menu';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { IconsModule } from 'app/shared/icons.module';
import { environment } from 'environments/environment';
import { MatDialog } from '@angular/material/dialog';
import { BehaviorSubject, EMPTY, of, Subject } from 'rxjs';
import { GroupsViewComponent } from './groups-view.component';
import { GroupsService } from '../groups.service';
import { DataReloadService } from 'app/core/services/data-reload.service';

import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, afterEach } from '@jest/globals';

/** Shows the page the way the router does, so an OnPush page that is not marked stays unchanged. */
@Component({ template: '<mifosx-groups-view></mifosx-groups-view>', imports: [GroupsViewComponent] })
class HostComponent {}

describe('GroupsViewComponent', () => {
  it('should take the new data on a tab change without listening for reloads a second time', () => {
    const routeData = new BehaviorSubject<any>({ groupViewData: { id: 7 }, groupDatatables: [] });
    const getReloadObservable = jest.fn(() => EMPTY);
    TestBed.configureTestingModule({
      imports: [
        GroupsViewComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: ActivatedRoute, useValue: { data: routeData } },
        { provide: MatDialog, useValue: {} },
        { provide: GroupsService, useValue: {} },
        { provide: DataReloadService, useValue: { getReloadObservable, cleanup: jest.fn() } }
      ]
    }).overrideComponent(GroupsViewComponent, { set: { template: '' } });
    const fixture = TestBed.createComponent(GroupsViewComponent);
    fixture.detectChanges();

    routeData.next({ groupViewData: { id: 7, staffName: 'Mary' }, groupDatatables: [] });

    expect(fixture.componentInstance.groupViewData.staffName).toBe('Mary');
    expect(getReloadObservable).toHaveBeenCalledTimes(1);
  });

  it('should stop showing the staff after Unassign Staff', () => {
    const reload = new Subject<void>();
    const refreshed = new Subject<any>();
    const executeGroupCommand = jest.fn(() => of({}));
    TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { data: of({ groupViewData: { id: 7, staffId: 3, staffName: 'Mary' }, groupDatatables: [] }) }
        },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ confirm: true }) }) } },
        { provide: GroupsService, useValue: { executeGroupCommand, getGroupData: () => refreshed } },
        {
          provide: DataReloadService,
          useValue: { getReloadObservable: () => reload, triggerReload: () => reload.next(), cleanup: jest.fn() }
        }
      ]
    }).overrideComponent(GroupsViewComponent, {
      set: { template: `{{ groupViewData.staffName || 'Unassigned' }}` }
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Mary');

    fixture.debugElement.children[0].componentInstance.doAction('Unassign Staff');
    refreshed.next({ id: 7 });
    fixture.detectChanges();

    expect(executeGroupCommand).toHaveBeenCalledWith(7, 'unassignStaff', { staffId: 3 });
    expect(fixture.nativeElement.textContent).toContain('Unassigned');
  });
});

describe('GroupsViewComponent permissions', () => {
  const rbacEnabled = environment.productionModeEnableRBAC;
  const calendar = { id: 1, entityType: { value: 'GROUPS' }, nextTenRecurringDates: [[
        2027,
        1,
        4
      ]], meetingTime: '10:00:00' };

  /** Opens the group for a user who has only this permission. */
  const open = (permission: string, group: object) => {
    environment.productionModeEnableRBAC = true;
    TestBed.configureTestingModule({
      imports: [
        GroupsViewComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ groupViewData: { id: 7, hierarchy: '.7.', timeline: {}, ...group }, groupDatatables: [] }),
            snapshot: {}
          }
        },
        { provide: MatDialog, useValue: {} },
        { provide: GroupsService, useValue: {} },
        { provide: DataReloadService, useValue: { getReloadObservable: () => EMPTY, cleanup: jest.fn() } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [permission] }) } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        Dates,
        DatePipe
      ]
    });
    const fixture = TestBed.createComponent(GroupsViewComponent);
    fixture.detectChanges();
    return fixture;
  };

  /** Names of the menu items that do something. The items that only open a menu are always shown. */
  const actions = (permission: string, group: object) => {
    const menus = open(permission, group).debugElement.queryAll(By.directive(MatMenu));
    const items = menus.flatMap((menu) => (menu.componentInstance as MatMenu)._allItems.toArray());
    return [...new Set(items)]
      .map((item) => item._getHostElement())
      .filter((item) => !item.hasAttribute('aria-haspopup'))
      .map((item) => item.textContent.trim().replace('labels.buttons.', ''));
  };

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacEnabled;
  });

  it.each([
    [
      'ACTIVATE_GROUP',
      ['Activate']
    ],
    [
      'UPDATE_GROUP',
      ['Edit']
    ],
    [
      'TRANSFERCLIENTS_GROUP',
      ['Transfer Clients']
    ],
    [
      'ASSOCIATECLIENTS_GROUP',
      ['Manage Members']
    ],
    [
      'DISASSOCIATECLIENTS_GROUP',
      ['Manage Members']
    ]
  ])('should show for %s only %j on a pending group', (permission, expected) => {
    expect(actions(permission, { status: { value: 'Pending' } })).toEqual(expected);
  });

  it('should show Attach Meeting to a user who can create a calendar', () => {
    expect(actions('CREATE_CALENDAR', { status: { value: 'Active' } })).toEqual(['Attach Meeting']);
  });

  it('should not show Attach Meeting to a user who can only create a meeting', () => {
    expect(actions('CREATE_MEETING', { status: { value: 'Active' } })).toEqual([]);
  });

  it.each([
    [
      'UPDATE_CALENDAR',
      true
    ],
    [
      'UPDATE_MEETING',
      false
    ]
  ])('should show Edit Meeting for %s: %s', (permission, shown) => {
    const fixture = open(permission, { status: { value: 'Active' }, collectionMeetingCalendar: calendar });

    expect(!!fixture.nativeElement.querySelector('.edit-meeting-button')).toBe(shown);
  });
});
