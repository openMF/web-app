/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { NgClass } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatChip } from '@angular/material/chips';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { _ as extract, TranslateService } from '@ngx-translate/core';
import { DatetimeFormatPipe } from '@pipes/datetime-format.pipe';
import { EMPTY, Subject, catchError, map, of, startWith, switchMap } from 'rxjs';

import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  CREDIT_ORIGINATION_SCORE_DISPLAY_ORDER,
  CREDIT_ORIGINATION_TERMINAL_STATUSES,
  CreditOriginationBoard,
  CreditOriginationScoreComponent,
  CreditOriginationStage,
  normalizeCreditOriginationBoard
} from '../../models/credit-origination-board.model';
import { LoansService } from '../../loans.service';
import {
  AGING_LABELS,
  COMPONENT_LABELS,
  COMPONENT_STATUS_LABELS,
  ENTRY_SOURCE_LABELS,
  evidenceSourceLabel,
  loanStatusLabel,
  sourceStatusLabel,
  stageLabel,
  stageStatusLabel,
  statusClass
} from './credit-origination-labels';

export type CreditOriginationError = 'unauthorized' | 'forbidden' | 'not-found' | 'network' | 'invalid' | 'generic';

export function creditOriginationError(error: unknown): CreditOriginationError {
  const status = error instanceof HttpErrorResponse ? error.status : -1;
  return status === 401
    ? 'unauthorized'
    : status === 403
      ? 'forbidden'
      : status === 404
        ? 'not-found'
        : status === 0
          ? 'network'
          : 'generic';
}

interface TimelineEntry {
  on: string;
  kind: string;
  stage: string;
  source?: string | null;
}

@Component({
  selector: 'mifosx-credit-origination-status',
  templateUrl: './credit-origination-status.component.html',
  styleUrls: ['./credit-origination-status.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    DatetimeFormatPipe,
    MatButton,
    MatCard,
    MatCardContent,
    MatChip,
    MatIcon,
    MatProgressBar,
    MatProgressSpinner,
    NgClass,
    RouterLink
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreditOriginationStatusComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly loansService = inject(LoansService);
  private readonly translateService = inject(TranslateService);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reload = new Subject<void>();
  private readonly numberFormat = toSignal(
    this.translateService.onLangChange.pipe(map(({ lang }) => new Intl.NumberFormat(lang))),
    { initialValue: new Intl.NumberFormat(this.translateService.currentLang || 'en-US') }
  );

  readonly evidenceSourceLabel = evidenceSourceLabel;
  readonly loanStatusLabel = loanStatusLabel;
  readonly sourceStatusLabel = sourceStatusLabel;
  readonly stageLabel = stageLabel;
  readonly stageStatusLabel = stageStatusLabel;
  readonly statusClass = statusClass;

  board: CreditOriginationBoard | null = null;
  isLoading = true;
  isUnavailable = false;
  error: CreditOriginationError | null = null;
  selectedCode: string | null = null;

  scoreComponents: CreditOriginationScoreComponent[] | null = null;
  timeline: TimelineEntry[] = [];
  completedCount = 0;

  ngOnInit(): void {
    const parent = this.route.parent;
    if (!parent) {
      this.showUnavailable();
      return;
    }
    // A new loan id cancels the previous request so another application's board is never shown.
    parent.paramMap
      .pipe(
        map((params) => params.get('loanId')),
        switchMap((id) => {
          if (!id || !/^[1-9]\d*$/.test(id)) {
            this.showUnavailable();
            return EMPTY;
          }
          return this.reload.pipe(
            startWith(undefined),
            switchMap(() => {
              this.isLoading = true;
              this.isUnavailable = false;
              this.error = null;
              this.setBoard(null);
              this.changeDetectorRef.markForCheck();
              return this.loansService.getCreditOriginationBoard(id).pipe(
                map((response) => normalizeCreditOriginationBoard(response) ?? ('invalid' as const)),
                catchError((error: unknown) => of(creditOriginationError(error)))
              );
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => {
        if (typeof result === 'string') {
          this.error = result;
        } else {
          this.setBoard(result);
        }
        this.isLoading = false;
        this.changeDetectorRef.markForCheck();
      });
  }

  loadBoard(): void {
    this.reload.next();
  }

  formatCount(value: number): string {
    return this.numberFormat().format(value);
  }

  get selectedStage(): CreditOriginationStage | null {
    return this.board?.stages.find((stage) => stage.code === this.selectedCode) ?? null;
  }

  get currentStage(): CreditOriginationStage | null {
    return this.board?.stages.find((stage) => stage.code === this.board?.currentStage) ?? null;
  }

  selectStage(code: string): void {
    this.selectedCode = code;
  }

  isTerminal(status: string): boolean {
    return CREDIT_ORIGINATION_TERMINAL_STATUSES.includes(status);
  }

  componentLabel(code: string): string {
    return COMPONENT_LABELS[code] ?? extract('creditOrigination.scoring.unknownComponent');
  }

  componentStatusLabel(status: string): string {
    return COMPONENT_STATUS_LABELS[status] ?? extract('creditOrigination.statuses.UNKNOWN');
  }

  agingLabel(status: string): string {
    return AGING_LABELS[status] ?? AGING_LABELS['UNKNOWN'];
  }

  entrySourceLabel(source: string): string {
    return ENTRY_SOURCE_LABELS[source] ?? extract('creditOrigination.aging.sources.OTHER');
  }

  /** Mandatory components the backend reports as missing, so they can be named in the card. */
  isMissing(component: CreditOriginationScoreComponent): boolean {
    const scoring = this.board?.stages.find((stage) => stage.code === 'PARAMETRIC_SCORE');
    return !!scoring?.pendingRequirements?.includes(component.code);
  }

  private setBoard(board: CreditOriginationBoard | null): void {
    this.board = board;
    const stages = board?.stages ?? [];
    this.completedCount = stages.filter((stage) => stage.status === 'COMPLETED').length;
    this.selectedCode = board?.currentStage ?? stages[0]?.code ?? null;
    const scoring = stages.find((stage) => stage.code === 'PARAMETRIC_SCORE')?.scoreComponents ?? null;
    this.scoreComponents = scoring
      ? [...scoring].sort((left, right) => this.componentRank(left.code) - this.componentRank(right.code))
      : null;
    this.timeline = stages
      .flatMap((stage) =>
        (<{ on?: string | null; kind: string }[]>[
          { on: stage.enteredOn, kind: extract('creditOrigination.timeline.entered') },
          { on: stage.completedOn, kind: extract('creditOrigination.timeline.completed') },
          // Only list an update that is distinct from the completion it records.
          {
            on: stage.lastUpdatedOn !== stage.completedOn ? stage.lastUpdatedOn : null,
            kind: extract('creditOrigination.timeline.updated')
          }
        ])
          .filter((entry): entry is { on: string; kind: string } => !!entry.on)
          .map((entry) => ({ ...entry, stage: stage.code, source: stage.details?.source }))
      )
      .sort((left, right) => Date.parse(right.on) - Date.parse(left.on));
  }

  private componentRank(code: string): number {
    const index = CREDIT_ORIGINATION_SCORE_DISPLAY_ORDER.indexOf(code as never);
    return index < 0 ? CREDIT_ORIGINATION_SCORE_DISPLAY_ORDER.length : index;
  }

  private showUnavailable(): void {
    this.isLoading = false;
    this.isUnavailable = true;
    this.error = null;
    this.setBoard(null);
    this.changeDetectorRef.markForCheck();
  }
}
