/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { DatePipe } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { GroupsService } from 'app/groups/groups.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from 'environments/environment';
import { AttachGroupMeetingComponent } from './attach-group-meeting.component';

describe('AttachGroupMeetingComponent', () => {
  let component: AttachGroupMeetingComponent;
  let submitButton: () => HTMLButtonElement;
  const createGroupMeeting = jest.fn();
  const handle = jest.fn();
  const navigate = jest.fn();
  const response = { resourceId: 5 };

  const rbacEnabled = environment.productionModeEnableRBAC;

  beforeEach(() => {
    environment.productionModeEnableRBAC = true;
    jest.clearAllMocks();
    createGroupMeeting.mockReturnValue(of(response));
    TestBed.configureTestingModule({
      imports: [
        AttachGroupMeetingComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNativeDateAdapter(),
        { provide: GroupsService, useValue: { createGroupMeeting } },
        { provide: PendingApprovalService, useValue: { handle } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['CREATE_CALENDAR'] }) } },
        {
          provide: SettingsService,
          useValue: { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy', maxFutureDate: new Date(2100, 0, 1) }
        },
        Dates,
        DatePipe,
        {
          provide: Router,
          useValue: { navigate, events: of(), createUrlTree: jest.fn(), serializeUrl: jest.fn(() => '') }
        },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ groupActionData: { frequencyOptions: [], repeatsOnDayOptions: [] } }),
            snapshot: { queryParams: { calendarId: '5' } },
            parent: { snapshot: { params: { groupId: '31' } } }
          }
        }
      ]
    });
    const fixture = TestBed.createComponent(AttachGroupMeetingComponent);
    component = fixture.componentInstance;
    submitButton = () => {
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();
      return fixture.nativeElement.querySelector('mat-card-actions button[color="primary"]');
    };
    fixture.detectChanges();
  });

  afterEach(() => {
    environment.productionModeEnableRBAC = rbacEnabled;
  });

  it('does not show Submit to a user who can only create a meeting', () => {
    jest
      .spyOn(TestBed.inject(AuthenticationService), 'getCredentials')
      .mockReturnValue({ permissions: ['CREATE_MEETING'] } as any);
    const fixture = TestBed.createComponent(AttachGroupMeetingComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('mat-card-actions button[color="primary"]')).toBeNull();
  });

  it('attaches the picked schedule and goes back to the group', () => {
    expect(submitButton().disabled).toBe(true);
    component
      .schedule()
      .form.patchValue({ startDate: new Date(2040, 0, 5), repeating: true, frequency: 2, weekday: 1 });
    expect(submitButton().disabled).toBe(false);
    submitButton().click();

    expect(createGroupMeeting).toHaveBeenCalledWith(
      '31',
      expect.objectContaining({
        title: 'groups_31_CollectionMeeting',
        typeId: '1',
        repeating: true,
        frequency: 2,
        repeatsOnDay: 1
      })
    );
    expect(handle).toHaveBeenCalledWith(response);
    expect(navigate).toHaveBeenCalledWith(['../../'], expect.anything());
  });

  it('attaches a meeting that takes place once as a general meeting', () => {
    component.schedule().form.patchValue({ startDate: new Date(2040, 0, 5) });
    component.submit();

    expect(createGroupMeeting).toHaveBeenCalledWith('31', expect.objectContaining({ typeId: '4', repeating: false }));
  });
});
