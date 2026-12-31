/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import { TranslatePipe, _ as extract } from '@ngx-translate/core';
import { DateFormatPipe } from '@pipes/date-format.pipe';

import type { EnrollmentDashboard, EnrollmentRetention } from 'app/tasks/enrollment-dashboard.models';
import { ENROLLMENT_FILE_STATUS_CHIPS, ENROLLMENT_NOT_AVAILABLE, EnrollmentStatusChip } from './enrollment-labels';

const NOT_APPLICABLE: EnrollmentStatusChip = {
  label: extract('enrollmentStatus.regulatory.notApplicable'),
  tone: 'neutral',
  icon: 'remove_circle_outline'
};

const RETENTION_CHIPS: Record<EnrollmentRetention['status'], EnrollmentStatusChip> = {
  NOT_STARTED: { label: extract('enrollmentStatus.statuses.NOT_STARTED'), tone: 'neutral', icon: 'schedule' },
  ACTIVE: { label: extract('enrollmentStatus.regulatory.retainedUntil'), tone: 'success', icon: 'check_circle' },
  NOT_APPLICABLE,
  UNKNOWN: ENROLLMENT_NOT_AVAILABLE
};

/** An active retention whose date was not received. */
const RETENTION_DATE_NOT_AVAILABLE: EnrollmentStatusChip = {
  ...ENROLLMENT_NOT_AVAILABLE,
  label: RETENTION_CHIPS.ACTIVE.label
};

const C0441_CHIPS: Record<NonNullable<EnrollmentDashboard['c0441']>['status'], EnrollmentStatusChip> = {
  COMPLETE: { label: extract('enrollmentStatus.fileIndex.complete'), tone: 'success', icon: 'check_circle' },
  INCOMPLETE: { label: extract('enrollmentStatus.regulatory.incomplete'), tone: 'error', icon: 'error_outline' },
  NOT_APPLICABLE,
  UNKNOWN: ENROLLMENT_NOT_AVAILABLE
};

const EXTENSION_LABELS: Record<NonNullable<EnrollmentRetention['extensionReason']>, string> = {
  AUDIT: extract('enrollmentStatus.regulatory.extensions.AUDIT'),
  LITIGATION: extract('enrollmentStatus.regulatory.extensions.LITIGATION'),
  PROCEEDING: extract('enrollmentStatus.regulatory.extensions.PROCEEDING')
};

/** Regulatory facts reported by the orchestrator. An undefined input is not supported by the backend and is hidden. */
@Component({
  selector: 'mifosx-enrollment-regulatory',
  templateUrl: './enrollment-regulatory.component.html',
  styleUrls: [
    './enrollment-panel.scss',
    './enrollment-regulatory.component.scss'
  ],
  imports: [
    DateFormatPipe,
    MatCard,
    MatCardContent,
    MatIcon,
    NgTemplateOutlet,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EnrollmentRegulatoryComponent {
  readonly fileIndex = input<EnrollmentDashboard['fileIndexSummary']>();
  readonly retention = input<EnrollmentDashboard['retention']>();
  readonly c0441 = input<EnrollmentDashboard['c0441']>();

  readonly fileIndexChip = computed(() => ENROLLMENT_FILE_STATUS_CHIPS[this.fileIndex()?.status ?? 'UNKNOWN']);
  readonly retentionDateMissing = computed(() => {
    const retention = this.retention();
    return retention?.status === 'ACTIVE' && !retention.retainUntil;
  });
  readonly retentionChip = computed(() =>
    this.retentionDateMissing() ? RETENTION_DATE_NOT_AVAILABLE : RETENTION_CHIPS[this.retention()?.status ?? 'UNKNOWN']
  );
  readonly c0441Chip = computed(() => C0441_CHIPS[this.c0441()?.status ?? 'UNKNOWN']);
  readonly extensionLabel = computed(() => {
    const retention = this.retention();
    if (!retention?.extended) return null;
    return retention.extensionReason
      ? EXTENSION_LABELS[retention.extensionReason]
      : extract('enrollmentStatus.regulatory.extended');
  });
}
