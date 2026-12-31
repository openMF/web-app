/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { CentersService } from 'app/centers/centers.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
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
            getMeetingsTemplate: jest.fn(() => of({ attendanceTypeOptions })),
            assignCenterAttendance: jest.fn(() => of({}))
          }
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
