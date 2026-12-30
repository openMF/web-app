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
import {
  MatCell,
  MatCellDef,
  MatColumnDef,
  MatHeaderCell,
  MatHeaderCellDef,
  MatHeaderRow,
  MatHeaderRowDef,
  MatRow,
  MatRowDef,
  MatTable
} from '@angular/material/table';
import { TranslatePipe, _ as extract } from '@ngx-translate/core';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';

import type {
  AcquisitionFileIndex,
  AcquisitionFileIndexEntry,
  AcquisitionFileIndexSummary
} from '../../models/acquisition-board.model';
import {
  Chip,
  DOCUMENT_LABELS,
  FILE_ENTRY_CHIPS,
  FILE_SYSTEM_LABELS,
  NOT_AVAILABLE,
  UNKNOWN_CHIP
} from './acquisition-labels';

export type AcquisitionFileIndexView =
  | { kind: 'closed' }
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'open'; index: AcquisitionFileIndex };

function summaryChip(summary: AcquisitionFileIndexSummary | null): Chip {
  switch (summary?.status) {
    case 'COMPLETE':
      // Nothing is needed yet during the registration, which is not a complete file.
      return summary.requiredCount
        ? { tone: 'completed', icon: 'check', label: extract('acquisition.fileIndex.complete') }
        : { tone: 'pending', icon: 'schedule', label: extract('acquisition.requirementStatuses.NOT_YET_REQUIRED') };
    case 'MISSING_ITEMS':
      return { tone: 'orange', icon: 'warning_amber', label: extract('acquisition.fileIndex.missingItems') };
    default:
      return UNKNOWN_CHIP;
  }
}

function entryView(entry: AcquisitionFileIndexEntry) {
  return {
    documentLabel: DOCUMENT_LABELS[entry.document] ?? NOT_AVAILABLE,
    systemLabel: entry.system ? (FILE_SYSTEM_LABELS[entry.system] ?? NOT_AVAILABLE) : null,
    externalId: entry.externalId,
    custodian: entry.custodian,
    chip: FILE_ENTRY_CHIPS[entry.status] ?? UNKNOWN_CHIP
  };
}

/**
 * Where each document of the file is kept, and who consulted the index in Mifos X. The parent reads it only when
 * the user opens it, because the backend logs every read.
 */
@Component({
  selector: 'mifosx-acquisition-file-index',
  templateUrl: './acquisition-file-index.component.html',
  styleUrls: [
    './acquisition-panel.scss',
    './acquisition-file-index.component.scss'
  ],
  imports: [
    DatetimeFormatPipe,
    MatButton,
    MatCard,
    MatCardContent,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIcon,
    MatProgressSpinner,
    MatRow,
    MatRowDef,
    MatTable,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AcquisitionFileIndexComponent {
  readonly summary = input.required<AcquisitionFileIndexSummary | null>();
  readonly view = input.required<AcquisitionFileIndexView>();
  readonly toggled = output<boolean>();

  protected readonly columns = [
    'document',
    'system',
    'externalId',
    'custodian',
    'status'
  ];
  protected readonly open = computed(() => this.view().kind !== 'closed');
  /** An open index keeps the counts it was read with, so that they match its rows. */
  protected readonly counts = computed((): AcquisitionFileIndexSummary | null => {
    const view = this.view();
    return view.kind === 'open' ? view.index : this.summary();
  });
  protected readonly chip = computed(() => summaryChip(this.counts()));
  protected readonly entries = computed(() => {
    const view = this.view();
    return view.kind === 'open' ? (view.index.entries?.map(entryView) ?? null) : null;
  });
}
