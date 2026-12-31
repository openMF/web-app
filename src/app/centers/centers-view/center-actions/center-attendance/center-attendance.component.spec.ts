/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faExclamationCircle, faPen } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of, Subject, throwError } from 'rxjs';
import { CentersService } from 'app/centers/centers.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { GroupsService } from 'app/groups/groups.service';
import { SettingsService } from 'app/settings/settings.service';
import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';
import { CenterAttendanceComponent } from './center-attendance.component';

interface MemberAttendanceRow {
  clientId: number;
  attendanceType: number;
}

describe('CenterAttendanceComponent', () => {
  let component: CenterAttendanceComponent;
  let dialogOpenMock: jest.Mock;

  const attendanceTypeOptions = [
    { id: 1, value: 'Present' },
    { id: 2, value: 'Absent' }
  ];

  const centersActionData = {
    id: 10,
    clients: [
      { id: 101, displayName: 'Client One' },
      { id: 102, displayName: 'Client Two' }
    ],
    collectionMeetingCalendar: {
      id: 20,
      recurringDates: [
        [
          2026,
          12,
          15
        ]
      ]
    }
  };

  beforeEach(() => {
    jest.useFakeTimers();
    dialogOpenMock = jest.fn();

    TestBed.configureTestingModule({
      imports: [
        CenterAttendanceComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        {
          provide: CentersService,
          useValue: {
            assignCenterAttendance: jest.fn(() => of({}))
          }
        },
        {
          provide: GroupsService,
          useValue: { getMeetingsTemplate: jest.fn(() => of({ attendanceTypeOptions })) }
        },
        { provide: PendingApprovalService, useValue: { handle: jest.fn() } },
        {
          provide: SettingsService,
          useValue: {
            businessDate: new Date(2026, 11, 20),
            language: { code: 'en' },
            dateFormat: 'dd MMMM yyyy'
          }
        },
        {
          provide: Dates,
          useValue: {
            parseDate: jest.fn(() => new Date(2026, 11, 15)),
            isAfter: jest.fn(() => false),
            formatDate: jest.fn(() => '15 December 2026')
          }
        },
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: MatDialog, useValue: { open: dialogOpenMock } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ centersActionData })
          }
        }
      ]
    }).overrideComponent(CenterAttendanceComponent, { set: { template: '' } });

    const fixture = TestBed.createComponent(CenterAttendanceComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it.each<[
      string,
      unknown
    ]>([
    [
      'undefined (Escape or backdrop dismiss)',
      undefined
    ],
    [
      'null',
      null
    ],
    [
      'empty string (Cancel button)',
      ''
    ],
    [
      'object without data',
      {}
    ]
  ])('does not throw or mutate dataSource when dialog closes with %s', (_label, dialogResult) => {
    dialogOpenMock.mockReturnValue({
      afterClosed: () => of(dialogResult)
    } as unknown as MatDialogRef<FormDialogComponent>);

    const initialDataSource = [...(component.dataSource as MemberAttendanceRow[])];
    const targetMember = component.dataSource[0];

    expect(() => {
      component.editAttendance(targetMember);
      jest.runAllTimers();
    }).not.toThrow();
    expect(dialogOpenMock).toHaveBeenCalledTimes(1);
    expect(component.dataSource).toEqual(initialDataSource);
  });

  it('updates the selected member attendance when dialog submits valid data', () => {
    dialogOpenMock.mockReturnValue({
      afterClosed: () => of({ data: { value: { attendanceType: 2 } } })
    } as unknown as MatDialogRef<FormDialogComponent>);

    const previousReference = component.dataSource;
    const targetMember = component.dataSource[0];

    component.editAttendance(targetMember);

    expect(dialogOpenMock).toHaveBeenCalledWith(
      FormDialogComponent,
      expect.objectContaining({ data: expect.any(Object) })
    );
    expect(component.dataSource).not.toBe(previousReference);
    expect(component.dataSource).toEqual([
      { clientId: 101, attendanceType: 2 },
      { clientId: 102, attendanceType: 1 }
    ]);
  });
});

describe('CenterAttendanceComponent saved meetings', () => {
  const firstDate = [
    2026,
    12,
    1
  ];
  const savedDate = [
    2026,
    12,
    15
  ];
  // Fineract sends the date as text here and as an array in the calendar
  const savedMeeting = {
    id: 9,
    meetingDate: '2026-12-15',
    clientsAttendance: [
      { clientId: 101, attendanceType: { id: 2 } },
      { clientId: 102, attendanceType: { id: 1 } }
    ]
  };
  const clients = [
    { id: 101, displayName: 'Client One' },
    { id: 102, displayName: 'Client Two' }
  ];
  const getMeetings = jest.fn();
  const getMeeting = jest.fn();
  const getMeetingsTemplate = jest.fn();
  const assignCenterAttendance = jest.fn();
  const updateCenterAttendance = jest.fn();

  /** Opens the page of a center with these clients. */
  const open = (centerClients: any[], permissions = ['ALL_FUNCTIONS']) => {
    TestBed.configureTestingModule({
      imports: [
        CenterAttendanceComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: CentersService, useValue: { assignCenterAttendance, updateCenterAttendance } },
        {
          provide: GroupsService,
          useValue: { getMeetingsTemplate, getMeetings, getMeeting }
        },
        { provide: PendingApprovalService, useValue: { handle: jest.fn() } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        {
          provide: SettingsService,
          useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy', businessDate: new Date(2026, 11, 20) }
        },
        Dates,
        DatePipe,
        { provide: Router, useValue: { navigate: jest.fn() } },
        { provide: MatDialog, useValue: { open: jest.fn() } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              centersActionData: {
                id: 10,
                groupMembers: [{ id: 4 }],
                clients: centerClients,
                collectionMeetingCalendar: { id: 20, nextTenRecurringDates: [savedDate], recurringDates: [
                    firstDate,
                    savedDate
                  ] }
              }
            })
          }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faPen, faExclamationCircle);
    const fixture = TestBed.createComponent(CenterAttendanceComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    return {
      component,
      confirm: () => fixture.nativeElement.querySelector('mat-card-actions button[color="primary"]'),
      table: () => fixture.nativeElement.querySelector('table').textContent,
      message: () => fixture.nativeElement.querySelector('[role="alert"]')?.textContent,
      select: (date: number[]) => {
        component.meetingDate.setValue(date);
        fixture.detectChanges();
      }
    };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    getMeetingsTemplate.mockReturnValue(of({ attendanceTypeOptions: [] }));
    getMeetings.mockReturnValue(
      of([
        { id: 8, meetingDate: '2026-11-01' },
        savedMeeting
      ])
    );
    getMeeting.mockReturnValue(of(savedMeeting));
    assignCenterAttendance.mockReturnValue(of({}));
    updateCenterAttendance.mockReturnValue(of({}));
  });

  it('lists the clients and creates the meeting of a date that is not saved', () => {
    const { confirm, table, select } = open(clients);
    expect(table()).toContain('Client One');
    expect(table()).toContain('Client Two');
    expect(confirm().disabled).toBe(true);

    select(firstDate);
    confirm().click();

    expect(getMeetings).toHaveBeenCalledWith('centers', 10);
    expect(assignCenterAttendance).toHaveBeenCalledWith(
      10,
      20,
      expect.objectContaining({
        meetingDate: '01 December 2026',
        clientsAttendance: [
          { clientId: 101, attendanceType: { id: 1 } },
          { clientId: 102, attendanceType: { id: 1 } }
        ]
      })
    );
    expect(updateCenterAttendance).not.toHaveBeenCalled();
  });

  it('shows the saved attendance and sends only the changed client', () => {
    const { component, confirm, table, select } = open(clients);
    select(savedDate);
    expect(table()).toContain('Absent');

    component.dataSource = component.dataSource.map((member: any) =>
      member.clientId === 102 ? { ...member, attendanceType: 5 } : member
    );
    confirm().click();

    expect(updateCenterAttendance).toHaveBeenCalledWith(
      10,
      9,
      expect.objectContaining({ clientsAttendance: [{ clientId: 102, attendanceType: { id: 5 } }] })
    );
    expect(assignCenterAttendance).not.toHaveBeenCalled();
  });

  it('does not allow Confirm for a center without clients', () => {
    const { confirm, select } = open([]);
    select(firstDate);

    expect(confirm().disabled).toBe(true);
  });

  it('ignores a late reply of the date selected before', () => {
    const lateReply = new Subject<any>();
    getMeetings.mockReturnValueOnce(lateReply);
    const { component, select } = open(clients);
    select(savedDate);
    select(firstDate);
    lateReply.next([savedMeeting]);

    expect(component.meetingId).toBeNull();
    expect(component.attendanceLoaded).toBe(true);
  });

  it('clears the date when loading fails, so the same date can be selected again', () => {
    getMeetings.mockReturnValueOnce(throwError(() => new Error('failed')));
    const { component, confirm, select } = open(clients);
    select(savedDate);
    expect(component.meetingDate.value).toBeNull();
    expect(confirm().disabled).toBe(true);

    select(savedDate);
    expect(component.meetingId).toBe(9);
    expect(confirm().disabled).toBe(false);
  });

  it.each([
    { name: 'without attendance', clientsAttendance: [] },
    { name: 'without an attendance type', clientsAttendance: [{ clientId: 102 }] }
  ])('fills a meeting that was saved $name', ({ clientsAttendance }) => {
    getMeeting.mockReturnValue(of({ ...savedMeeting, clientsAttendance }));
    const { confirm, select } = open(clients);
    select(savedDate);
    confirm().click();

    expect(updateCenterAttendance).toHaveBeenCalledWith(
      10,
      9,
      expect.objectContaining({
        clientsAttendance: [
          { clientId: 101, attendanceType: { id: 1 } },
          { clientId: 102, attendanceType: { id: 1 } }
        ]
      })
    );
    expect(assignCenterAttendance).not.toHaveBeenCalled();
  });

  it('does not allow Confirm for a date that is older than the 100 newest meetings', () => {
    getMeetings.mockReturnValue(of(Array.from({ length: 100 }, () => savedMeeting)));
    const { component, confirm, message, select } = open(clients);

    select(firstDate);
    expect(message()).toContain('Meeting too old to check');
    expect(component.dataSource).toEqual([]);
    expect(confirm().disabled).toBe(true);

    select(savedDate);
    expect(message()).toBeUndefined();
    expect(confirm().disabled).toBe(false);
  });

  it('allows a new meeting on an old date when the list has all meetings', () => {
    getMeetings.mockReturnValue(of(Array.from({ length: 99 }, () => savedMeeting)));
    const { confirm, message, select } = open(clients);
    select(firstDate);

    expect(message()).toBeUndefined();
    expect(confirm().disabled).toBe(false);
  });
});
