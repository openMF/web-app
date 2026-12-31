/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, inject, viewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

/** Custom Services */
import { GroupsService } from 'app/groups/groups.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { MeetingScheduleFormComponent } from 'app/shared/meeting-schedule/meeting-schedule-form.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Attach Group Meeting Component
 */
@Component({
  selector: 'mifosx-attach-group-meeting',
  templateUrl: './attach-group-meeting.component.html',
  styleUrls: ['./attach-group-meeting.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MeetingScheduleFormComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AttachGroupMeetingComponent {
  private groupsService = inject(GroupsService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private pendingApproval = inject(PendingApprovalService);

  /** Form with the schedule of the meeting. */
  readonly schedule = viewChild.required(MeetingScheduleFormComponent);

  /** Calendar Template Data */
  calendarTemplate: any;
  /** Group Id */
  groupId: any;

  /**
   * Fetches Calendar Template from `resolve`
   */
  constructor() {
    this.route.data.subscribe((data: { groupActionData: any }) => {
      this.calendarTemplate = data.groupActionData;
    });
    this.groupId = this.route.parent.snapshot.params['groupId'];
  }

  /**
   * Submits the form and attaches the meeting.
   */
  submit() {
    const schedule = this.schedule().scheduleData;
    const data = {
      ...schedule,
      title: `groups_${this.groupId}_CollectionMeeting`,
      // A collection meeting (type 1) always repeats.
      typeId: schedule.repeating ? '1' : '4'
    };
    this.groupsService.createGroupMeeting(this.groupId, data).subscribe((response: any) => {
      this.pendingApproval.handle(response);
      this.router.navigate(['../../'], { relativeTo: this.route });
    });
  }
}
