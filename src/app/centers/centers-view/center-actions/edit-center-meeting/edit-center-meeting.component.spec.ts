/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of } from 'rxjs';
import { CentersService } from 'app/centers/centers.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { EditCenterMeetingComponent } from './edit-center-meeting.component';

describe('EditCenterMeetingComponent', () => {
  let component: EditCenterMeetingComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        EditCenterMeetingComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: CentersService, useValue: {} },
        { provide: PendingApprovalService, useValue: {} },
        { provide: SettingsService, useValue: {} },
        { provide: Dates, useValue: { parseDate: () => new Date(2026, 11, 21) } },
        { provide: Router, useValue: {} },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ centersActionData: { startDate: [
                  2026,
                  12,
                  21
                ], frequency: { id: 3 }, interval: 11 } }),
            snapshot: { queryParams: { calendarId: '5' } },
            parent: { snapshot: { params: { centerId: '31' } } }
          }
        }
      ]
    }).overrideComponent(EditCenterMeetingComponent, { set: { template: '' } });
    const fixture = TestBed.createComponent(EditCenterMeetingComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('keeps the interval of the saved meeting when the form opens', () => {
    expect(component.centerEditMeetingForm.value).toMatchObject({ frequency: 3, interval: '11' });
  });

  it('offers the interval of the saved meeting when its frequency does not list it', () => {
    component.calendarTemplate = { ...component.calendarTemplate, frequency: { id: 2 }, interval: 4 };
    component.ngOnInit();

    expect(component.centerEditMeetingForm.value.interval).toBe('4');
    expect(component.repetitionIntervals).toEqual([
      '1',
      '2',
      '3',
      '4'
    ]);
  });

  it('goes back to an interval of 1 when the new frequency does not offer the saved one', () => {
    component.centerEditMeetingForm.patchValue({ frequency: 1 });

    expect(component.centerEditMeetingForm.value.interval).toBe('1');
  });

  it('asks for the day when a monthly meeting becomes weekly', () => {
    component.centerEditMeetingForm.patchValue({ frequency: 2 });

    expect(component.centerEditMeetingForm.value.interval).toBe('1');
    expect(component.centerEditMeetingForm.get('repeatsOnDay').valid).toBe(false);
  });
});
