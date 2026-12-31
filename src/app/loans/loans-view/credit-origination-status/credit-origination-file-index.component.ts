/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatTableModule } from '@angular/material/table';
import { TranslatePipe, _ as extract } from '@ngx-translate/core';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { Subscription, timeout } from 'rxjs';

import {
  CreditFileIndex,
  CreditFileIndexSummary,
  CreditOriginationBoard,
  normalizeCreditFileIndex
} from '../../models/credit-origination-board.model';
import { LoansService } from '../../loans.service';
import {
  CreditOriginationBadge,
  fileDocumentLabel,
  fileStatusBadge,
  fileSystemLabel,
  stageLabel
} from './credit-origination-labels';
import { CREDIT_ORIGINATION_REQUEST_TIMEOUT_MS } from './credit-origination-refresh';

type FileIndexView =
  | { kind: 'closed' }
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'open'; index: CreditFileIndex };

function errorMessage(error: unknown): string {
  return error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403)
    ? extract('creditOrigination.fileIndex.forbidden')
    : extract('creditOrigination.fileIndex.error');
}

/**
 * Where each document of the application's file is kept, and who consulted the index in Mifos X. The board refresh
 * only brings its summary. The index itself is read when the user opens it, because the backend logs every read.
 */
@Component({
  selector: 'mifosx-credit-origination-file-index',
  templateUrl: './credit-origination-file-index.component.html',
  styleUrls: [
    './credit-origination-panel.scss',
    './credit-origination-file-index.component.scss'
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
export class CreditOriginationFileIndexComponent {
  private readonly loansService = inject(LoansService);
  private readonly destroyRef = inject(DestroyRef);
  private request: Subscription | null = null;

  readonly board = input.required<CreditOriginationBoard>();

  protected readonly fileDocumentLabel = fileDocumentLabel;
  protected readonly fileSystemLabel = fileSystemLabel;
  protected readonly fileStatusBadge = fileStatusBadge;
  protected readonly stageLabel = stageLabel;
  protected readonly columns = [
    'document',
    'system',
    'externalId',
    'custodian',
    'status'
  ];
  protected readonly view = signal<FileIndexView>({ kind: 'closed' });
  protected readonly open = computed(() => this.view().kind !== 'closed');
  /** An open index keeps the counts it was read with, so that they match its rows. */
  protected readonly counts = computed((): CreditFileIndexSummary | null => {
    const view = this.view();
    return view.kind === 'open' ? view.index : (this.board().fileIndexSummary ?? null);
  });
  protected readonly badge = computed((): CreditOriginationBadge => {
    switch (this.counts()?.status) {
      case 'COMPLETE':
        return { label: extract('creditOrigination.fileIndex.complete'), status: 'completed' };
      case 'MISSING_ITEMS':
        return { label: extract('creditOrigination.fileIndex.missing'), status: 'rejected' };
      default:
        return { label: extract('creditOrigination.guidance.notVerified'), status: 'unknown' };
    }
  });

  toggle(): void {
    this.request?.unsubscribe();
    if (this.open()) {
      this.view.set({ kind: 'closed' });
      return;
    }
    const board = this.board();
    this.view.set({ kind: 'loading' });
    this.request = (
      board.creditApplicationId
        ? this.loansService.getCreditOriginationFileIndex(board.creditApplicationId)
        : this.loansService.getCreditProspectFileIndex(board.applicationId ?? '')
    )
      .pipe(timeout(CREDIT_ORIGINATION_REQUEST_TIMEOUT_MS), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          const index = normalizeCreditFileIndex(response, board);
          this.view.set(
            index ? { kind: 'open', index } : { kind: 'error', message: extract('creditOrigination.fileIndex.error') }
          );
        },
        error: (error: unknown) => this.view.set({ kind: 'error', message: errorMessage(error) })
      });
  }
}
