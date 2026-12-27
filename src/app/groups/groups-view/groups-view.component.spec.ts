/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { BehaviorSubject, EMPTY } from 'rxjs';
import { GroupsViewComponent } from './groups-view.component';
import { GroupsService } from '../groups.service';
import { DataReloadService } from 'app/core/services/data-reload.service';

import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest } from '@jest/globals';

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
});
