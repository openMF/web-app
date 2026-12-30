/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule, provideNoopAnimations } from '@angular/platform-browser/animations';
import { MatMenu, MatMenuTrigger } from '@angular/material/menu';
import { MatDialog } from '@angular/material/dialog';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { BehaviorSubject, EMPTY, of, Subject } from 'rxjs';
import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { IconsModule } from 'app/shared/icons.module';
import { environment } from 'environments/environment';
import { DataReloadService } from 'app/core/services/data-reload.service';
import { CentersViewComponent } from './centers-view.component';
import { CentersService } from '../centers.service';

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

describe('CentersViewComponent permissions', () => {
  const rbacEnabled = environment.productionModeEnableRBAC;
  const calendar = {
    id: 1,
    entityType: { value: 'CENTERS' },
    nextTenRecurringDates: [[
        2027,
        1,
        4
      ]],
    meetingTime: '10:00:00'
  };

  /** Opens the center for a user who has only this permission. */
  const open = (permission: string, center: object) => {
    environment.productionModeEnableRBAC = true;
    TestBed.configureTestingModule({
      imports: [
        CentersViewComponent,
        IconsModule,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ centerViewData: { id: 7, hierarchy: '.7.', timeline: {}, ...center }, centerDatatables: [] }),
            snapshot: {}
          }
        },
        { provide: MatDialog, useValue: {} },
        { provide: CentersService, useValue: {} },
        { provide: DataReloadService, useValue: { getReloadObservable: () => EMPTY, cleanup: jest.fn() } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: [permission] }) } },
        { provide: SettingsService, useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } },
        Dates,
        DatePipe
      ]
    });
    const fixture = TestBed.createComponent(CentersViewComponent);
    fixture.detectChanges();
    return fixture;
  };

  /** Names of the menu items that do something. The items that only open a menu are always shown. */
  const actions = (permission: string, center: object) => {
    const menus = open(permission, center).debugElement.queryAll(By.directive(MatMenu));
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
      'ACTIVATE_CENTER',
      ['Activate']
    ],
    [
      'UPDATE_CENTER',
      ['Edit']
    ]
  ])('should show for %s only %j on a pending center', (permission, expected) => {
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

describe('CentersViewComponent Delete menu item', () => {
  const createFixture = async (statusValue: string) => {
    await TestBed.configureTestingModule({
      imports: [
        CentersViewComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        DatePipe,
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              centerViewData: {
                id: 7,
                name: 'Kampala Center',
                accountNo: '000000007',
                status: { value: statusValue, code: `groupingStatusType.${statusValue.toLowerCase()}` },
                active: statusValue === 'Active',
                officeName: 'Head Office'
              },
              centerDatatables: []
            })
          }
        },
        { provide: MatDialog, useValue: { open: jest.fn() } },
        { provide: CentersService, useValue: {} },
        { provide: DataReloadService, useValue: { getReloadObservable: jest.fn(() => EMPTY), cleanup: jest.fn() } },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: () => ({ permissions: ['DELETE_CENTER'] }) }
        }
      ]
    }).compileComponents();
    TestBed.inject(FaIconLibrary).addIconPacks(fas);
    const fixture = TestBed.createComponent(CentersViewComponent);
    fixture.detectChanges();

    // Open the Actions menu, then open any nested submenu (More)
    fixture.debugElement
      .queryAll(By.directive(MatMenuTrigger))
      .forEach((trigger) => trigger.injector.get(MatMenuTrigger).openMenu());
    fixture.detectChanges();

    fixture.debugElement
      .queryAll(By.directive(MatMenuTrigger))
      .forEach((trigger) => trigger.injector.get(MatMenuTrigger).openMenu());
    fixture.detectChanges();

    return fixture;
  };

  it('should show Delete in the menu for a Pending center', async () => {
    await createFixture('Pending');
    expect(document.body.textContent).toContain('labels.buttons.Delete');
  });

  it('should not show Delete in the menu for an Active center', async () => {
    await createFixture('Active');
    expect(document.body.textContent).not.toContain('labels.buttons.Delete');
  });
});
