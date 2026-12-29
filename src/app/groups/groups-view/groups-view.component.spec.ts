/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { BehaviorSubject, EMPTY, of, Subject } from 'rxjs';
import { GroupsViewComponent } from './groups-view.component';
import { GroupsService } from '../groups.service';
import { DataReloadService } from 'app/core/services/data-reload.service';

import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest } from '@jest/globals';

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
