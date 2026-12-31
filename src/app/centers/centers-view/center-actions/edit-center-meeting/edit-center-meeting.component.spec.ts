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
import { FaIconLibrary } from '@fortawesome/angular-fontawesome';
import { faEdit } from '@fortawesome/free-solid-svg-icons';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { CentersService } from 'app/centers/centers.service';
import { SettingsService } from 'app/settings/settings.service';
import { environment } from 'environments/environment';
import { EditCenterMeetingComponent } from './edit-center-meeting.component';

describe('EditCenterMeetingComponent', () => {
  let component: EditCenterMeetingComponent;
  let submitButton: () => HTMLButtonElement;
  const updateCenterMeeting = jest.fn();
  const handle = jest.fn();
  const navigate = jest.fn();
  const response = { resourceId: 5 };

  const rbacEnabled = environment.productionModeEnableRBAC;

  beforeEach(() => {
    environment.productionModeEnableRBAC = true;
    jest.clearAllMocks();
    updateCenterMeeting.mockReturnValue(of(response));
    TestBed.configureTestingModule({
      imports: [
        EditCenterMeetingComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNativeDateAdapter(),
        { provide: CentersService, useValue: { updateCenterMeeting } },
        { provide: PendingApprovalService, useValue: { handle } },
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions: ['UPDATE_CALENDAR'] }) } },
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
            data: of({ centersActionData: { startDate: [
                  2040,
                  1,
                  5
                ], frequency: { id: 3 }, interval: 1, frequencyOptions: [], repeatsOnDayOptions: [] } }),
            snapshot: { queryParams: { calendarId: '5' } },
            parent: { snapshot: { params: { centerId: '31' } } }
          }
        }
      ]
    });
    TestBed.inject(FaIconLibrary).addIcons(faEdit);
    const fixture = TestBed.createComponent(EditCenterMeetingComponent);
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
    const fixture = TestBed.createComponent(EditCenterMeetingComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('mat-card-actions button[color="primary"]')).toBeNull();
  });

  it('updates the picked schedule and goes back to the center', () => {
    expect(submitButton().disabled).toBe(false);
    component.schedule().form.patchValue({ frequency: 2, weekday: 1 });
    expect(submitButton().disabled).toBe(false);
    submitButton().click();

    expect(updateCenterMeeting).toHaveBeenCalledWith(
      '31',
      expect.objectContaining({
        title: 'centers_31_CollectionMeeting',
        typeId: '1',
        repeating: true,
        frequency: 2,
        repeatsOnDay: 1
      }),
      '5'
    );
    expect(handle).toHaveBeenCalledWith(response);
    expect(navigate).toHaveBeenCalledWith(['../../'], expect.anything());
  });
});
