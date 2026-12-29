/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatTableModule } from '@angular/material/table';
import { TranslatePipe, _ as extract } from '@ngx-translate/core';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';

import type {
  EnrollmentFileAccess,
  EnrollmentFileIndex,
  EnrollmentFileIndexEntry,
  EnrollmentFileIndexSummary
} from 'app/tasks/enrollment-dashboard.models';
import {
  ENROLLMENT_FILE_STATUS_CHIPS,
  ENROLLMENT_NOT_AVAILABLE,
  ENROLLMENT_SYSTEM_LABELS,
  EnrollmentStatusChip
} from './enrollment-labels';

export type EnrollmentFileIndexView =
  { kind: 'closed' | 'loading' } | { kind: 'error'; message: string } | { kind: 'open'; index: EnrollmentFileIndex };

const ENTRY_CHIPS: Record<NonNullable<EnrollmentFileIndexEntry['status']>, EnrollmentStatusChip> = {
  INDEXED: { label: extract('enrollmentStatus.fileIndex.statuses.INDEXED'), tone: 'success', icon: 'check_circle' },
  MISSING: { label: extract('enrollmentStatus.fileIndex.statuses.MISSING'), tone: 'error', icon: 'error_outline' },
  NOT_YET_REQUIRED: {
    label: extract('enrollmentStatus.fileIndex.statuses.NOT_YET_REQUIRED'),
    tone: 'neutral',
    icon: 'schedule'
  }
};

/** Status of the client's file index. Its details are read only on request, because each read is an audited access. */
@Component({
  selector: 'mifosx-enrollment-file-index',
  templateUrl: './enrollment-file-index.component.html',
  styleUrls: [
    './enrollment-panel.scss',
    './enrollment-file-index.component.scss'
  ],
  imports: [
    DatetimeFormatPipe,
    MatButton,
    MatCard,
    MatCardContent,
    MatIcon,
    MatProgressSpinner,
    MatTableModule,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EnrollmentFileIndexComponent {
  readonly summary = input.required<EnrollmentFileIndexSummary | null>();
  readonly view = input.required<EnrollmentFileIndexView>();
  /** True to open the details, false to close them. */
  readonly toggled = output<boolean>();

  readonly open = computed(() => this.view().kind !== 'closed');
  readonly chip = computed(() => ENROLLMENT_FILE_STATUS_CHIPS[this.summary()?.status ?? 'UNKNOWN']);
  readonly systemLabels = ENROLLMENT_SYSTEM_LABELS;
  readonly resourceLabels: Record<EnrollmentFileAccess['resource'], string> = {
    FILE_INDEX: extract('enrollmentStatus.fileIndex.title')
  };
  readonly columns = [
    'document',
    'system',
    'externalId',
    'custodian',
    'status'
  ];

  entryChip(entry: EnrollmentFileIndexEntry): EnrollmentStatusChip {
    return entry.status ? ENTRY_CHIPS[entry.status] : ENROLLMENT_NOT_AVAILABLE;
  }
}
