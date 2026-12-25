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
import { GroupsService } from 'app/groups/groups.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { AttachGroupMeetingComponent } from './attach-group-meeting.component';

describe('AttachGroupMeetingComponent', () => {
  let component: AttachGroupMeetingComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        AttachGroupMeetingComponent,
        TranslateModule.forRoot()
      ],
      providers: [
        { provide: GroupsService, useValue: {} },
        { provide: PendingApprovalService, useValue: {} },
        { provide: SettingsService, useValue: {} },
        { provide: Dates, useValue: { parseDate: () => new Date(2026, 11, 21) } },
        { provide: Router, useValue: {} },
        {
          provide: ActivatedRoute,
          useValue: {
            data: of({ groupActionData: {} }),
            snapshot: { queryParams: { calendarId: '5' } },
            parent: { snapshot: { params: { groupId: '31' } } }
          }
        }
      ]
    }).overrideComponent(AttachGroupMeetingComponent, { set: { template: '' } });
    const fixture = TestBed.createComponent(AttachGroupMeetingComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('goes back to an interval of 1 when the new frequency does not offer the picked one', () => {
    component.groupMeetingForm.patchValue({ repeating: true });
    component.groupMeetingForm.patchValue({ frequency: 3, interval: '11' });
    component.groupMeetingForm.patchValue({ frequency: 1 });

    expect(component.groupMeetingForm.value.interval).toBe('1');
  });
});
