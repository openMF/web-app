/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import { TranslatePipe, _ as extract } from '@ngx-translate/core';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';

import type { EnrollmentDashboardStageName, EnrollmentTimelineEvent } from 'app/tasks/enrollment-dashboard.models';
import { ENROLLMENT_STAGES, ENROLLMENT_SYSTEM_LABELS } from './enrollment-labels';

/** Events of the enrollment exactly as the backend reports them, newest first. */
@Component({
  selector: 'mifosx-enrollment-timeline',
  templateUrl: './enrollment-timeline.component.html',
  styleUrls: [
    './enrollment-panel.scss',
    './enrollment-timeline.component.scss'
  ],
  imports: [
    DatetimeFormatPipe,
    MatCard,
    MatCardContent,
    MatIcon,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EnrollmentTimelineComponent {
  readonly events = input.required<EnrollmentTimelineEvent[] | null>();
  readonly systemLabels = ENROLLMENT_SYSTEM_LABELS;
  readonly legend = [
    { color: 'yellow', label: extract('enrollmentStatus.traffic.yellow') },
    { color: 'orange', label: extract('enrollmentStatus.traffic.orange') },
    { color: 'red', label: extract('enrollmentStatus.traffic.red') }
  ];

  stageLabel(name: EnrollmentDashboardStageName): string {
    return ENROLLMENT_STAGES.find((stage) => stage.name === name)?.label ?? 'enrollmentStatus.notAvailable';
  }
}
