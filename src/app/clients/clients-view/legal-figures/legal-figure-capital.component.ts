/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogContent, MatDialogRef, MatDialogTitle } from '@angular/material/dialog';
import { TranslateService } from '@ngx-translate/core';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { TimeoutError, finalize, timeout } from 'rxjs';
import { positiveInteger } from './legal-figure-form';
import { figureErrorCodes } from './legal-figure-labels';
import {
  errorPrefix,
  idempotencyKey,
  uncertainWrite,
  writeDeadline,
  writeErrorKey,
  writeOutcome
} from './legal-figure-write';
import { CapitalWrite, Template } from './legal-figures.models';
import { LegalFiguresService } from './legal-figures.service';
import { LegalFigureDrawerResult } from './legal-figure-detail-drawer.component';
import { AttemptSlot, WriteAttempt } from './legal-figures-scope';

export interface FigureCapitalData {
  companyId: number;
  template: () => Template | undefined;
  refreshTemplate: () => void;
  attempt: AttemptSlot<WriteAttempt<CapitalWrite>>;
}

@Component({
  selector: 'mifosx-legal-figure-capital',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDialogTitle,
    MatDialogContent
  ],
  template: `
    <h2 mat-dialog-title>{{ 'labels.legalFigures.configureCapital' | translate }}</h2>
    <mat-dialog-content>
      <form [formGroup]="form" (ngSubmit)="save()">
        <p>
          {{ 'labels.legalFigures.assignedShares' | translate: { count: data.template()?.capital?.assignedShares } }}
        </p>
        <mat-form-field appearance="outline">
          <mat-label>{{ 'labels.inputs.Total Shares' | translate }}</mat-label>
          <input matInput type="number" min="1" step="1" [formControl]="total" [readonly]="busy() || uncertain()" />
          @if (total.invalid) {
            <mat-error>{{
              (total.hasError('min') ? 'errors.legalFigures.belowAssigned' : 'errors.legalFigures.integer') | translate
            }}</mat-error>
          }
        </mat-form-field>
        @if (error(); as issue) {
          <p role="alert">{{ issue | translate }}</p>
        }
        @if (uncertain()) {
          <p role="alert">{{ 'errors.legalFigures.uncertainWrite' | translate }}</p>
        }
        @if (stale()) {
          <button mat-button type="button" (click)="review()">
            {{ 'labels.legalFigures.reloadLatest' | translate }}
          </button>
        }
        <mat-card-actions align="end">
          <button mat-button type="button" [disabled]="busy()" (click)="close()">
            {{ 'labels.buttons.Cancel' | translate }}
          </button>
          <button mat-flat-button color="primary" type="submit" [disabled]="!canSave()">
            {{ (uncertain() ? 'labels.legalFigures.retryWrite' : 'labels.buttons.Save') | translate }}
          </button>
        </mat-card-actions>
      </form>
    </mat-dialog-content>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LegalFigureCapitalComponent {
  readonly data = inject<FigureCapitalData>(MAT_DIALOG_DATA);
  private readonly dialog = inject<MatDialogRef<LegalFigureCapitalComponent, LegalFigureDrawerResult>>(MatDialogRef);
  private readonly api = inject(LegalFiguresService);
  private readonly translate = inject(TranslateService);
  private readonly destroy = inject(DestroyRef);
  // An unconfirmed update survives closing the dialog and is retried with the same body and key.
  private attempt = this.data.attempt.get();
  private staleTemplate?: Template;
  private expected = this.attempt
    ? this.attempt.payload.expectedTotalShares
    : (this.data.template()?.capital.totalShares ?? null);

  readonly total = new FormControl<number | null>(this.attempt?.payload.totalShares ?? this.expected, [
    positiveInteger,
    Validators.min(this.data.template()?.capital.assignedShares ?? 0)
  ]);
  readonly form = new FormGroup({ total: this.total });
  readonly busy = signal(false);
  readonly uncertain = signal(!!this.attempt);
  readonly stale = signal(false);
  readonly error = signal<string | null>(null);

  constructor() {
    this.dialog
      .backdropClick()
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe(() => this.close());
    this.dialog
      .keydownEvents()
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe((event) => {
        if (event.key === 'Escape') this.close();
      });
  }

  canSave() {
    // Reconciling a retained update is left to the backend; only a new update needs the permission.
    return (
      !this.busy() &&
      !this.stale() &&
      (this.uncertain() ||
        (this.data.template()?.permissions.canUpdateCapital && this.total.valid && this.total.value !== this.expected))
    );
  }

  review() {
    const latest = this.data.template();
    if (!latest || latest === this.staleTemplate) {
      this.data.refreshTemplate();
      return;
    }
    const capital = latest.capital;
    this.expected = capital.totalShares;
    this.total.setValidators([
      positiveInteger,
      Validators.min(capital.assignedShares)
    ]);
    this.total.reset(this.expected);
    this.error.set(null);
    this.stale.set(false);
  }

  save() {
    if (!this.canSave()) return;
    const reconciling = this.uncertain();
    const attempt = this.attempt ?? {
      payload: { totalShares: this.total.value!, expectedTotalShares: this.expected },
      key: idempotencyKey()
    };
    this.attempt = attempt;
    this.data.attempt.set(attempt);
    this.busy.set(true);
    this.error.set(null);
    this.api
      .updateCapital(this.data.companyId, attempt.payload, attempt.key)
      .pipe(
        timeout(writeDeadline),
        finalize(() => this.busy.set(false)),
        takeUntilDestroyed(this.destroy)
      )
      .subscribe({
        next: (result) => {
          const outcome = writeOutcome(result, this.data.companyId, attempt.payload);
          if (outcome === 'uncertain') {
            this.uncertain.set(true);
            return;
          }
          this.data.attempt.set(undefined);
          this.dialog.close(outcome);
        },
        error: (error: HttpErrorResponse | TimeoutError) => {
          if (error instanceof TimeoutError || uncertainWrite(error, reconciling)) {
            this.uncertain.set(true);
            return;
          }
          this.attempt = undefined;
          this.data.attempt.set(undefined);
          this.uncertain.set(false);
          const code = figureErrorCodes(error).find((value) => value.startsWith(errorPrefix));
          this.error.set(
            error.status === 401 || error.status === 403 ? 'errors.legalFigures.forbidden' : writeErrorKey(code)
          );
          if (code === errorPrefix + 'capital.stale' || code === errorPrefix + 'capital.below.assigned') {
            this.staleTemplate = this.data.template();
            this.stale.set(true);
            this.data.refreshTemplate();
          }
        }
      });
  }

  canLeave() {
    // While the outcome is uncertain the attempt is already retained for reconciliation.
    return (
      !this.busy() &&
      (this.uncertain() ||
        !this.total.dirty ||
        window.confirm(this.translate.instant('labels.legalFigures.discardDraft')))
    );
  }

  @HostListener('window:beforeunload', ['$event'])
  beforeUnload(event: BeforeUnloadEvent) {
    if (this.total.dirty || this.busy() || this.uncertain()) event.preventDefault();
  }

  close() {
    if (this.canLeave()) this.dialog.close();
  }
}
