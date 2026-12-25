/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNativeDateAdapter } from '@angular/material/core';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { CentersService } from 'app/centers/centers.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { AttachCenterMeetingComponent } from './attach-center-meeting.component';

describe('AttachCenterMeetingComponent', () => {
  let fixture: ComponentFixture<AttachCenterMeetingComponent>;
  let component: AttachCenterMeetingComponent;
  let createCenterMeeting: jest.Mock;

  beforeEach(() => {
    createCenterMeeting = jest.fn(() => of({ resourceId: 5 }));
    TestBed.configureTestingModule({
      imports: [
        AttachCenterMeetingComponent,
        NoopAnimationsModule,
        TranslateModule.forRoot()
      ],
      providers: [
        provideNativeDateAdapter(),
        { provide: CentersService, useValue: { createCenterMeeting } },
        { provide: PendingApprovalService, useValue: { handle: jest.fn() } },
        {
          provide: SettingsService,
          useValue: { businessDate: new Date(2026, 11, 23), language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' }
        },
        { provide: Dates, useValue: { formatDate: () => '21 December 2026' } },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({
              centersActionData: {
                frequencyOptions: [
                  { id: 1, value: 'Daily' },
                  { id: 2, value: 'Weekly' }
                ],
                repeatsOnDayOptions: [{ id: 1, value: 'Monday' }]
              }
            }),
            parent: { snapshot: { params: { centerId: '31' } } }
          }
        },
        {
          provide: Router,
          useValue: { navigate: jest.fn(), events: of(), createUrlTree: jest.fn(), serializeUrl: jest.fn(() => '') }
        }
      ]
    });

    fixture = TestBed.createComponent(AttachCenterMeetingComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.centerMeetingForm.patchValue({ startDate: new Date(2026, 11, 21) });
  });

  it('sends a repeating meeting when only the start date is picked', () => {
    expect(component.centerMeetingForm.valid).toBe(true);

    component.submit();

    // Fineract refuses a collection meeting (type 1) that does not repeat.
    expect(createCenterMeeting).toHaveBeenCalledWith(
      '31',
      expect.objectContaining({ typeId: '1', repeating: true, frequency: 1, interval: '1' })
    );
  });

  it('shows how often the meeting repeats without ticking anything first', () => {
    const element: HTMLElement = fixture.nativeElement;

    expect(element.querySelector('[formControlName="frequency"]')).not.toBeNull();
    expect(element.querySelector('[formControlName="interval"]')).not.toBeNull();
    expect(element.querySelector('mat-checkbox')).toBeNull();
  });

  it('asks for the day of a weekly meeting and sends it', () => {
    component.centerMeetingForm.patchValue({ frequency: 2 });
    expect(component.centerMeetingForm.valid).toBe(false);

    component.centerMeetingForm.patchValue({ repeatsOnDay: 1 });
    expect(component.centerMeetingForm.valid).toBe(true);

    component.submit();

    expect(createCenterMeeting).toHaveBeenCalledWith(
      '31',
      expect.objectContaining({ repeating: true, frequency: 2, repeatsOnDay: 1 })
    );
  });

  it('goes back to an interval of 1 when the new frequency does not offer the picked one', () => {
    component.centerMeetingForm.patchValue({ frequency: 3, interval: '11' });
    component.centerMeetingForm.patchValue({ frequency: 1 });
    expect(component.centerMeetingForm.value.interval).toBe('1');

    component.centerMeetingForm.patchValue({ interval: '3' });
    component.centerMeetingForm.patchValue({ frequency: 4 });
    expect(component.centerMeetingForm.value.interval).toBe('3');
  });
});
