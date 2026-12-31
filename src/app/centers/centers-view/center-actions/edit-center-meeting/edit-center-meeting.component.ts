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
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MeetingScheduleFormComponent } from 'app/shared/meeting-schedule/meeting-schedule-form.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Edit Center Meeting Component
 */
@Component({
  selector: 'mifosx-edit-center-meeting',
  templateUrl: './edit-center-meeting.component.html',
  styleUrls: ['./edit-center-meeting.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    MeetingScheduleFormComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EditCenterMeetingComponent {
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
  /** Calendar Id */
  calendarId: any;

  /**
   * Fetches Calendar Template from `resolve`
   */
  constructor() {
    this.route.data.subscribe((data: { centersActionData: any }) => {
      this.calendarTemplate = data.centersActionData;
    });
    this.calendarId = this.route.snapshot.queryParams['calendarId'];
    this.centerId = this.route.parent.snapshot.params['centerId'];
  }

  /**
   * Navigate to edit meeting schedule form.
   */
  editSchedule() {
    const queryParams: any = { calendarId: this.calendarId };
    this.router.navigate([`../Edit Meeting Schedule`], { relativeTo: this.route, queryParams: queryParams });
  }

  /**
   * Submits the form and updates the meeting.
   */
  submit() {
    const data = {
      ...this.schedule().scheduleData,
      title: `centers_${this.centerId}_CollectionMeeting`,
      typeId: '1'
    };
    this.centersService.updateCenterMeeting(this.centerId, data, this.calendarId).subscribe((response: any) => {
      this.pendingApproval.handle(response);
      this.router.navigate(['../../'], { relativeTo: this.route });
    });
  }
}
