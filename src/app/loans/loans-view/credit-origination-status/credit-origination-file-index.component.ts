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
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { TranslatePipe, _ as extract } from '@ngx-translate/core';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { Subscription, timeout } from 'rxjs';

import {
  CREDIT_FILE_CONSULTATION_CATEGORIES,
  CreditFileConsultation,
  CreditFileIndex,
  CreditFileIndexSummary,
  CreditOriginationBoard,
  normalizeCreditFileIndex
} from '../../models/credit-origination-board.model';
import { LoansService } from '../../loans.service';
import {
  certificationBadge,
  consultationLabel,
  fileDocumentLabel,
  fileIndexBadge,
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
    MatChipListbox,
    MatChipOption,
    MatError,
    MatFormField,
    MatHint,
    MatIcon,
    MatInput,
    MatLabel,
    MatOption,
    MatProgressSpinner,
    MatSelect,
    MatTableModule,
    ReactiveFormsModule,
    TranslatePipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreditOriginationFileIndexComponent {
  private readonly loansService = inject(LoansService);
  private readonly destroyRef = inject(DestroyRef);
  private request: Subscription | null = null;

  readonly board =
    input.required<Pick<CreditOriginationBoard, 'creditApplicationId' | 'applicationId' | 'fileIndexSummary'>>();
  /** Offers to declare who the file is consulted for before opening it (WEB-1841). */
  readonly declareConsultation = input(false);

  protected readonly fileDocumentLabel = fileDocumentLabel;
  protected readonly fileSystemLabel = fileSystemLabel;
  protected readonly fileStatusBadge = fileStatusBadge;
  protected readonly stageLabel = stageLabel;
  protected readonly certificationBadge = certificationBadge;
  protected readonly consultationLabel = consultationLabel;
  protected readonly categories = CREDIT_FILE_CONSULTATION_CATEGORIES;
  protected readonly consultation = inject(FormBuilder).nonNullable.group({
    consultationCategory: '',
    consultationReason: '',
    requestReference: ''
  });
  protected readonly view = signal<FileIndexView>({ kind: 'closed' });
  protected readonly category = signal<string | null>(null);
  /** An older server reports no NOM-151 certificates. */
  protected readonly columns = computed(() => {
    const view = this.view();
    const certified = view.kind === 'open' && !!view.index.entries?.some((entry) => entry.certification);
    return [
      'document',
      'system',
      'externalId',
      'custodian',
      'status',
      ...(certified ? ['certification'] : [])
    ];
  });
  private readonly accessLog = computed(() => {
    const view = this.view();
    return view.kind === 'open' ? view.index.accessLog : null;
  });
  /** How many consultations declared each category. Null while none did, so there is nothing to filter by. */
  protected readonly categoryCounts = computed(() => {
    const log = this.accessLog() ?? [];
    return log.some((access) => access.category)
      ? this.categories.map((code) => ({ code, count: log.filter((access) => access.category === code).length }))
      : null;
  });
  protected readonly consultations = computed(
    () => this.accessLog()?.filter((access) => !this.category() || access.category === this.category()) ?? null
  );
  protected readonly open = computed(() => this.view().kind !== 'closed');
  /** An open index keeps the counts it was read with, so that they match its rows. */
  protected readonly counts = computed((): CreditFileIndexSummary | null => {
    const view = this.view();
    return view.kind === 'open' ? view.index : (this.board().fileIndexSummary ?? null);
  });
  protected readonly badge = computed(() => fileIndexBadge(this.counts()?.status));

  constructor() {
    const { consultationCategory, requestReference } = this.consultation.controls;
    consultationCategory.valueChanges.pipe(takeUntilDestroyed()).subscribe((category) => {
      requestReference.setValidators(
        category === 'CNBV' ? [
              Validators.required,
              Validators.pattern(/\S/)
            ] : []
      );
      requestReference.updateValueAndValidity();
    });
  }

  toggle(): void {
    this.request?.unsubscribe();
    if (this.open()) {
      this.view.set({ kind: 'closed' });
      return;
    }
    if (this.consultation.invalid) {
      this.consultation.markAllAsTouched();
      return;
    }
    const board = this.board();
    const declared: [CreditFileConsultation?] = this.declareConsultation() ? [this.declared()] : [];
    this.category.set(null);
    this.view.set({ kind: 'loading' });
    this.request = (
      board.creditApplicationId
        ? this.loansService.getCreditOriginationFileIndex(board.creditApplicationId, ...declared)
        : this.loansService.getCreditProspectFileIndex(board.applicationId ?? '', ...declared)
    )
      .pipe(timeout(CREDIT_ORIGINATION_REQUEST_TIMEOUT_MS), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          const index = normalizeCreditFileIndex(response, board);
          // The next consultation is another one, with its own purpose. Without entries nothing was consulted or logged.
          if (index?.entries) this.consultation.reset();
          this.view.set(
            index ? { kind: 'open', index } : { kind: 'error', message: extract('creditOrigination.fileIndex.error') }
          );
        },
        error: (error: unknown) => this.view.set({ kind: 'error', message: errorMessage(error) })
      });
  }
  private declared(): CreditFileConsultation {
    return Object.fromEntries(
      Object.entries(this.consultation.getRawValue())
        .map(
          ([
            name,
            value
          ]) => [
            name,
            value.trim()
          ]
        )
        .filter(
          ([
            ,
            value
          ]) => value
        )
    );
  }
}
