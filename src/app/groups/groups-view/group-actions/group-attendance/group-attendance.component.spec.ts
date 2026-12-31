/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DatePipe, registerLocaleData } from '@angular/common';
import localeEN from '@angular/common/locales/en';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faExclamationCircle, faPen } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { GroupAttendanceComponent } from './group-attendance.component';
import { GroupsService } from 'app/groups/groups.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { AuthenticationService } from 'app/core/authentication/authentication.service';

registerLocaleData(localeEN);

describe('GroupAttendanceComponent', () => {
  let component: GroupAttendanceComponent;
  let fixture: ComponentFixture<GroupAttendanceComponent>;
  let mockGroupsService: jest.Mocked<GroupsService>;

  const groupActionData = {
    id: 2,
    clientMembers: [{ id: 5, displayName: 'Asha Attendance' }],
    collectionMeetingCalendar: {
      id: 3,
      recurringDates: [
        [
          2026,
          9,
          7
        ],
        [
          2026,
          9,
          14
        ],
        [
          2026,
          9,
          21
        ],
        [
          2026,
          9,
          28
        ]
      ],
      nextTenRecurringDates: [[
          2026,
          9,
          21
        ]]
    }
  };

  // Fineract sends the date as text here and as an array in the calendar
  const savedMeeting = {
    id: 9,
    meetingDate: '2026-09-14',
    clientsAttendance: [{ clientId: 5, attendanceType: { id: 2, value: 'Absent' } }]
  };
  const firstDate = [
    2026,
    9,
    7
  ];
  const savedDate = [
    2026,
    9,
    14
  ];

  beforeEach(async () => {
    mockGroupsService = {
      getMeetingsTemplate: jest.fn(() => of({ attendanceTypeOptions: [] })),
      assignGroupAttendance: jest.fn(() => of({ resourceId: 1 })),
      updateGroupAttendance: jest.fn(() => of({ resourceId: 1 })),
      getMeetings: jest.fn(() => of([])),
      getMeeting: jest.fn(() => of(savedMeeting))
    } as unknown as jest.Mocked<GroupsService>;

    await TestBed.configureTestingModule({
      imports: [
        GroupAttendanceComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: ActivatedRoute, useValue: { data: of({ groupActionData }) } },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: GroupsService, useValue: mockGroupsService },
        { provide: MatDialog, useValue: { open: jest.fn() } },
        {
          provide: AuthenticationService,
          useValue: { getCredentials: jest.fn(() => ({ permissions: ['ALL_FUNCTIONS'] })) }
        },
        {
          provide: SettingsService,
          useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy', businessDate: new Date(2026, 8, 14) }
        },
        Dates,
        DatePipe
      ]
    }).compileComponents();

    TestBed.inject(FaIconLibrary).addIcons(faPen, faExclamationCircle);
    fixture = TestBed.createComponent(GroupAttendanceComponent);
    component = fixture.componentInstance;
    component.ngOnInit();
  });

  it('should list the meeting dates up to the business date', () => {
    expect(component.meetingDates).toEqual([
      [
        2026,
        9,
        7
      ],
      [
        2026,
        9,
        14
      ]
    ]);
  });

  it('should send the attendance type as an object with an id', () => {
    const formatDate = jest.spyOn(TestBed.inject(Dates), 'formatDate').mockReturnValue('14 September 2026');
    component.meetingDate.setValue([
      2026,
      9,
      14
    ]);
    component.dataSource = [{ clientId: 5, attendanceType: 2 }];

    component.submit();

    expect(formatDate).toHaveBeenCalledWith(new Date(2026, 8, 14), 'dd MMMM yyyy');
    expect(mockGroupsService.assignGroupAttendance).toHaveBeenCalledWith(
      2,
      3,
      expect.objectContaining({
        meetingDate: '14 September 2026',
        calendarId: 3,
        clientsAttendance: [{ clientId: 5, attendanceType: { id: 2 } }],
        dateFormat: 'dd MMMM yyyy',
        locale: 'en'
      })
    );
  });

  it('should show the saved attendance and update that meeting', () => {
    mockGroupsService.getMeetings.mockReturnValue(
      of([
        { id: 8, meetingDate: '2026-09-01' },
        savedMeeting
      ])
    );

    component.meetingDate.setValue(savedDate);
    expect(mockGroupsService.getMeetings).toHaveBeenCalledWith('groups', 2);
    expect(mockGroupsService.getMeeting).toHaveBeenCalledWith('groups', 2, 9);
    expect(component.dataSource).toEqual([{ clientId: 5, attendanceType: 2, savedType: 2 }]);

    component.dataSource = [{ clientId: 5, attendanceType: 5, savedType: 2 }];
    component.submit();
    expect(mockGroupsService.updateGroupAttendance).toHaveBeenCalledWith(
      2,
      9,
      expect.objectContaining({ clientsAttendance: [{ clientId: 5, attendanceType: { id: 5 } }] })
    );
    expect(mockGroupsService.assignGroupAttendance).not.toHaveBeenCalled();
  });

  it('should start with Present and create a meeting on a date that is not saved', () => {
    mockGroupsService.getMeetings.mockReturnValue(of([savedMeeting]));
    component.meetingDate.setValue(savedDate);
    component.meetingDate.setValue(firstDate);

    expect(component.dataSource).toEqual([{ clientId: 5, attendanceType: 1 }]);
    component.submit();
    expect(mockGroupsService.assignGroupAttendance).toHaveBeenCalled();
    expect(mockGroupsService.updateGroupAttendance).not.toHaveBeenCalled();
  });

  it('should use the meeting of the center when another group has already saved it', () => {
    component.groupData = { ...groupActionData, centerId: 4 };
    const otherGroup = { ...savedMeeting, clientsAttendance: [{ clientId: 6, attendanceType: { id: 2 } }] };
    mockGroupsService.getMeetings.mockReturnValue(of([savedMeeting]));
    mockGroupsService.getMeeting.mockReturnValue(of(otherGroup));

    component.meetingDate.setValue(savedDate);
    expect(mockGroupsService.getMeetings).toHaveBeenCalledWith('centers', 4);
    expect(component.dataSource).toEqual([{ clientId: 5, attendanceType: 1 }]);

    component.submit();
    expect(mockGroupsService.updateGroupAttendance).toHaveBeenCalledWith(2, 9, expect.anything());
  });

  it('should ignore a late reply of the date selected before', () => {
    const lateReply = new Subject<any>();
    mockGroupsService.getMeetings.mockReturnValueOnce(lateReply);
    component.meetingDate.setValue(savedDate);
    expect(component.attendanceLoaded).toBe(false);

    component.meetingDate.setValue(firstDate);
    lateReply.next([savedMeeting]);

    expect(component.meetingId).toBeNull();
    expect(component.attendanceLoaded).toBe(true);
  });

  it('should keep Confirm disabled when loading fails and work again for the next date', () => {
    fixture.detectChanges();
    const confirm = () => fixture.nativeElement.querySelector('mat-card-actions button[color="primary"]');
    expect(confirm().disabled).toBe(true);

    mockGroupsService.getMeetings.mockReturnValue(throwError(() => new Error('failed')));
    component.meetingDate.setValue(savedDate);
    fixture.detectChanges();
    expect(confirm().disabled).toBe(true);

    mockGroupsService.getMeetings.mockReturnValue(of([]));
    component.meetingDate.setValue(firstDate);
    fixture.detectChanges();
    expect(confirm().disabled).toBe(false);
  });

  it('should send only the changed and the new members of a saved meeting', () => {
    component.membersData = [
      { id: 5 },
      { id: 6 },
      { id: 7 }
    ];
    const clientsAttendance = [
      { clientId: 5, attendanceType: { id: 2 } },
      { clientId: 6, attendanceType: { id: 1 } }
    ];
    mockGroupsService.getMeetings.mockReturnValue(of([savedMeeting]));
    mockGroupsService.getMeeting.mockReturnValue(of({ ...savedMeeting, clientsAttendance }));
    component.meetingDate.setValue(savedDate);

    // 5 is not changed, 6 is changed to Late and 7 has no saved attendance
    component.dataSource = component.dataSource.map((member: any) =>
      member.clientId === 6 ? { ...member, attendanceType: 5 } : member
    );
    component.submit();

    expect(mockGroupsService.updateGroupAttendance).toHaveBeenCalledWith(
      2,
      9,
      expect.objectContaining({
        clientsAttendance: [
          { clientId: 6, attendanceType: { id: 5 } },
          { clientId: 7, attendanceType: { id: 1 } }
        ]
      })
    );
  });

  it('should keep the attendance when the edit dialog is cancelled', () => {
    jest.useFakeTimers();
    jest.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({ afterClosed: () => of(undefined) } as any);
    const before = component.dataSource;

    component.editAttendance(component.dataSource[0]);
    // an error inside subscribe is thrown later by rxjs
    expect(() => jest.runAllTimers()).not.toThrow();
    expect(component.dataSource).toBe(before);
    jest.useRealTimers();
  });

  it('should clear the date when loading fails so the same date can be selected again', () => {
    mockGroupsService.getMeetings.mockReturnValueOnce(throwError(() => new Error('failed')));
    component.meetingDate.setValue(savedDate);
    expect(component.meetingDate.value).toBeNull();
    expect(component.attendanceLoaded).toBe(false);

    mockGroupsService.getMeetings.mockReturnValue(of([savedMeeting]));
    component.meetingDate.setValue(savedDate);
    expect(component.attendanceLoaded).toBe(true);
    expect(component.meetingId).toBe(9);
    expect(mockGroupsService.getMeetings).toHaveBeenCalledTimes(2);
  });

  it('should show the new attendance in the table after it is changed', () => {
    fixture.detectChanges();
    const dialog = TestBed.inject(MatDialog);
    jest
      .spyOn(dialog, 'open')
      .mockReturnValue({ afterClosed: () => of({ data: { value: { attendanceType: 2 } } }) } as any);

    component.editAttendance(component.dataSource[0]);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('table').textContent).toContain('Absent');
  });

  it('should not allow Confirm for a date that is older than the 100 newest meetings', () => {
    mockGroupsService.getMeetings.mockReturnValue(of(Array.from({ length: 100 }, () => savedMeeting)));
    const page = fixture.nativeElement;
    fixture.detectChanges();

    component.meetingDate.setValue(firstDate);
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]').textContent).toContain('Meeting too old to check');
    expect(page.querySelector('mat-card-actions button[color="primary"]').disabled).toBe(true);
    expect(component.dataSource).toEqual([]);

    component.meetingDate.setValue(savedDate);
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expect(page.querySelector('mat-card-actions button[color="primary"]').disabled).toBe(false);
  });
});
