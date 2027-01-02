/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of, Subject } from 'rxjs';
import { CreateCenterComponent } from './create-center.component';
import { CentersService } from '../centers.service';
import { GroupsService } from 'app/groups/groups.service';
import { SettingsService } from 'app/settings/settings.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { provideNativeDateAdapter } from '@angular/material/core';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';

import { TranslateModule } from '@ngx-translate/core';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

describe('CreateCenterComponent', () => {
  let component: CreateCenterComponent;
  let fixture: ComponentFixture<CreateCenterComponent>;
  let centersService: jest.Mocked<CentersService>;
  let groupsService: jest.Mocked<GroupsService>;

  const offices = [
    { id: 1, name: 'Head Office' },
    { id: 2, name: 'Branch Office' }
  ];
  const oldGroup = { id: 9, name: 'Old Group', officeName: 'Head Office' };

  beforeEach(async () => {
    centersService = {
      getStaff: jest.fn(() => of({ staffOptions: [] })),
      createCenter: jest.fn(() => of({ resourceId: 42 }))
    } as any;
    groupsService = {
      getGroupsByOfficeId: jest.fn(() => of([]))
    } as any;

    await TestBed.configureTestingModule({
      imports: [
        CreateCenterComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ offices }) } },
        { provide: CentersService, useValue: centersService },
        { provide: GroupsService, useValue: groupsService },
        {
          provide: SettingsService,
          useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy', businessDate: new Date(2026, 8, 1) }
        },
        { provide: AuthenticationService, useValue: { getCredentials: jest.fn(() => ({ permissions: [] })) } },
        { provide: Dates, useValue: { formatDate: jest.fn(() => '01 September 2026') } },
        provideNativeDateAdapter(),
        provideAnimationsAsync()
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(CreateCenterComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should load the staff and only the groups without a center of the chosen office', () => {
    component.centerForm.controls['officeId'].setValue(1);

    expect(centersService.getStaff).toHaveBeenCalledWith(1);
    expect(groupsService.getGroupsByOfficeId).toHaveBeenCalledWith(1, true);
  });

  it('should clear the staff and groups when the office changes', () => {
    component.centerForm.controls['officeId'].setValue(1);
    component.centerForm.controls['staffId'].setValue(5);
    component.groupMembers = [oldGroup];
    component.groupChoice.setValue(oldGroup);
    centersService.getStaff.mockReturnValueOnce(new Subject<any>());
    groupsService.getGroupsByOfficeId.mockReturnValueOnce(new Subject<any>());

    component.centerForm.controls['officeId'].setValue(2);

    expect(component.centerForm.controls['staffId'].value).toBe('');
    expect(component.staffData).toBeUndefined();
    expect(component.groupMembers).toEqual([]);
    expect(component.groupsData).toBeUndefined();
    expect(component.groupChoice.value).toBe('');
  });

  it('should ignore lists that arrive late for the previous office', () => {
    const staff$ = new Subject<any>();
    const groups$ = new Subject<any>();
    centersService.getStaff.mockReturnValueOnce(staff$);
    groupsService.getGroupsByOfficeId.mockReturnValueOnce(groups$);
    component.centerForm.controls['officeId'].setValue(1);
    component.centerForm.controls['officeId'].setValue(2);

    staff$.next({ staffOptions: [{ id: 5, displayName: 'Staff, Old' }] });
    groups$.next([oldGroup]);

    expect(component.staffData).toEqual([]);
    expect(component.groupsData).toEqual([]);
  });

  function fillRequiredFields() {
    component.centerForm.controls['name'].setValue('Center A');
    component.centerForm.controls['officeId'].setValue(1);
    component.centerForm.controls['submittedOnDate'].setValue(new Date(2026, 8, 1));
  }

  it('should send active as false when the Active checkbox is left unticked', () => {
    fillRequiredFields();

    component.submit();

    expect(centersService.createCenter).toHaveBeenCalledTimes(1);
    expect((centersService.createCenter.mock.calls[0][0] as any).active).toBe(false);
  });

  it('should send only one create request when Submit is clicked twice', () => {
    const response$ = new Subject<any>();
    centersService.createCenter.mockReturnValueOnce(response$);
    fillRequiredFields();

    component.submit();
    component.submit();

    expect(centersService.createCenter).toHaveBeenCalledTimes(1);
    expect(component.isSubmitting).toBe(true);
  });

  it('should let the user retry after the create request fails', () => {
    const response$ = new Subject<any>();
    centersService.createCenter.mockReturnValueOnce(response$);
    fillRequiredFields();

    component.submit();
    response$.error(new Error('Server error'));
    component.submit();

    expect(component.isSubmitting).toBe(true);
    expect(centersService.createCenter).toHaveBeenCalledTimes(2);
  });
});
