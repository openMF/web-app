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
import { CentersService } from 'app/centers/centers.service';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { MeetingScheduleFormComponent } from 'app/shared/meeting-schedule/meeting-schedule-form.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Attach Center Meeting Component
 */
@Component({
  selector: 'mifosx-attach-center-meeting',
  templateUrl: './attach-center-meeting.component.html',
  styleUrls: ['./attach-center-meeting.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MeetingScheduleFormComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AttachCenterMeetingComponent {
  private centersService = inject(CentersService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private pendingApproval = inject(PendingApprovalService);

  /** Form with the schedule of the meeting. */
  readonly schedule = viewChild.required(MeetingScheduleFormComponent);

  /** Calendar Template Data */
  calendarTemplate: any;
  /** Center Id */
  centerId: any;

  /**
   * Fetches Calendar Template from `resolve`
   */
  constructor() {
    this.route.data.subscribe((data: { centersActionData: any }) => {
      this.calendarTemplate = data.centersActionData;
    });
    this.centerId = this.route.parent.snapshot.params['centerId'];
  }

  /**
   * Submits the form and attaches the meeting.
   */
  submit() {
    const data = {
      ...this.schedule().scheduleData,
      title: `centers_${this.centerId}_CollectionMeeting`,
      typeId: '1'
    };
    this.centersService.createCenterMeeting(this.centerId, data).subscribe((response: any) => {
      this.pendingApproval.handle(response);
      this.router.navigate(['../../general'], { relativeTo: this.route });
    });
  }
}
