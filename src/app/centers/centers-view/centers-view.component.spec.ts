/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { BehaviorSubject, EMPTY, of, Subject } from 'rxjs';
import { CentersViewComponent } from './centers-view.component';
import { CentersService } from '../centers.service';
import { DataReloadService } from 'app/core/services/data-reload.service';

import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

/** Shows the page the way the router does, so an OnPush page that is not marked stays unchanged. */
@Component({ template: '<mifosx-centers-view></mifosx-centers-view>', imports: [CentersViewComponent] })
class HostComponent {}

describe('CentersViewComponent', () => {
  let component: CentersViewComponent;
  let fixture: ComponentFixture<CentersViewComponent>;
  let router: Router;
  let routeData: BehaviorSubject<any>;

  beforeEach(async () => {
    routeData = new BehaviorSubject({ centerViewData: { id: 7, name: 'Kampala Center' }, centerDatatables: [] });
    await TestBed.configureTestingModule({
      imports: [
        CentersViewComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { data: routeData }
        },
        { provide: MatDialog, useValue: { open: jest.fn() } },
        { provide: CentersService, useValue: {} },
        { provide: DataReloadService, useValue: { getReloadObservable: jest.fn(() => EMPTY), cleanup: jest.fn() } }
      ]
    })
      // Only the component's action handling is under test here.
      .overrideComponent(CentersViewComponent, { set: { template: '' } })
      .compileComponents();

    router = TestBed.inject(Router);
    jest.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(CentersViewComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should open group creation for this center on Add Group', () => {
    component.doAction('Add Group');

    expect(router.navigate).toHaveBeenCalledWith(['/groups/create'], { queryParams: { centerId: 7 } });
  });

  it('should take the new data on a tab change without listening for reloads a second time', () => {
    routeData.next({ centerViewData: { id: 7, name: 'Kampala Center', staffName: 'Mary' }, centerDatatables: [] });

    expect(component.centerViewData.staffName).toBe('Mary');
    expect(TestBed.inject(DataReloadService).getReloadObservable).toHaveBeenCalledTimes(1);
  });
});

describe('CentersViewComponent Unassign Staff', () => {
  it('should stop showing the staff and take the new meeting data', () => {
    const reload = new Subject<void>();
    const refreshed = new Subject<any>();
    const executeGroupActionCommand = jest.fn(() => of({}));
    TestBed.configureTestingModule({
      imports: [
        HostComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: ActivatedRoute,
          useValue: { data: of({ centerViewData: { id: 7, staffId: 3, staffName: 'Mary' }, centerDatatables: [] }) }
        },
        { provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of({ confirm: true }) }) } },
        { provide: CentersService, useValue: { executeGroupActionCommand, getCenterData: () => refreshed } },
        {
          provide: DataReloadService,
          useValue: { getReloadObservable: () => reload, triggerReload: () => reload.next(), cleanup: jest.fn() }
        }
      ]
    }).overrideComponent(CentersViewComponent, {
      set: { template: `{{ centerViewData.staffName || 'Unassigned' }} {{ meetingData ? 'Meeting' : 'No meeting' }}` }
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Mary No meeting');

    fixture.debugElement.children[0].componentInstance.doAction('Unassign Staff');
    refreshed.next({ id: 7, collectionMeetingCalendar: { id: 1 } });
    fixture.detectChanges();

    expect(executeGroupActionCommand).toHaveBeenCalledWith(7, 'unassignStaff', { staffId: 3 });
    expect(fixture.nativeElement.textContent).toContain('Unassigned Meeting');
  });
});
