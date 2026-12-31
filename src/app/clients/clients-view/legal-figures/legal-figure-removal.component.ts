/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { _ as extract } from '@ngx-translate/core';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  OnInit,
  output,
  signal
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder } from '@angular/forms';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { Subject, TimeoutError, catchError, map, of, startWith, switchMap, timeout } from 'rxjs';
import { figureErrorCodes, figureReadError, removalOutcome, removalReasonLabel } from './legal-figure-labels';
import { CodeOption, RemovalImpactView, RemovalRequest } from './legal-figures.models';
import { LegalFigureRolesComponent } from './legal-figure-indicators.component';
import { LegalFiguresService } from './legal-figures.service';
import { idempotencyKey, uncertainWrite, writeDeadline } from './legal-figure-write';

const stale = 'error.msg.legal.figure.version.stale';
const confirmationRequired = 'error.msg.legal.figure.last.representative.confirmation.required';
const noteRequired = 'error.msg.legal.figure.removal.note.required';
const removalErrors = new Map([
  [
    stale,
    extract('errors.error.msg.legal.figure.version.stale')
  ],
  [
    confirmationRequired,
    extract('errors.error.msg.legal.figure.last.representative.confirmation.required')
  ],
  [
    noteRequired,
    extract('errors.error.msg.legal.figure.removal.note.required')
  ]
]);

interface ImpactState {
  value?: RemovalImpactView;
  error?: string;
}

export interface RemovalAttempt {
  body: RemovalRequest;
  key: string;
}

@Component({
  selector: 'mifosx-figure-removal',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIcon,
    MatProgressBar,
    LegalFigureRolesComponent
  ],
  templateUrl: './legal-figure-removal.component.html',
  styleUrls: [
    './legal-figures.shared.scss',
    './legal-figure-removal.component.scss'
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LegalFigureRemovalComponent implements OnInit {
  readonly companyId = input.required<number>();
  readonly figureId = input.required<number>();
  readonly name = input.required<string>();
  readonly gender = input<CodeOption | null>();
  readonly reasons = input.required<readonly CodeOption[]>();
  readonly previousAttempt = input<RemovalAttempt>();
  readonly canceled = output<void>();
  readonly busyChange = output<boolean>();
  readonly attemptChange = output<RemovalAttempt | undefined>();
  readonly completed = output<'committed' | 'pending'>();

  private readonly api = inject(LegalFiguresService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly refresh = new Subject<void>();
  readonly busy = signal(false);
  readonly uncertain = signal<RemovalAttempt | undefined>(undefined);
  readonly error = signal<string | null>(null);
  readonly removalReasonLabel = removalReasonLabel;
  readonly form = this.formBuilder.group({
    reasonId: this.formBuilder.control<number | null>(null),
    note: this.formBuilder.nonNullable.control(''),
    confirmLastRepresentative: this.formBuilder.nonNullable.control(false)
  });
  private readonly values = toSignal(this.form.valueChanges, { initialValue: this.form.value });
  readonly reason = computed(() => this.reasons().find((reason) => reason.id === this.values().reasonId));
  readonly needsNote = computed(() => this.reason()?.requiresText === true);
  readonly impact = toSignal(
    this.refresh.pipe(
      switchMap(() =>
        this.api.removalImpact(this.companyId(), this.figureId()).pipe(
          map((value): ImpactState => ({ value })),
          catchError((error) => of<ImpactState>({ error: figureReadError(error) })),
          startWith<ImpactState>({})
        )
      )
    ),
    { initialValue: {} as ImpactState }
  );

  readonly canSubmit = computed(() => {
    const impact = this.impact().value;
    const value = this.values();
    return (
      !!impact &&
      !this.busy() &&
      !this.uncertain() &&
      !!this.reason() &&
      (!this.needsNote() || !!value.note?.trim()) &&
      (value.note?.length ?? 0) <= 500 &&
      (!impact.confirmationRequired || value.confirmLastRepresentative === true)
    );
  });

  ngOnInit() {
    const previous = this.previousAttempt();
    if (previous) this.recordUncertain(previous);
    this.reloadImpact();
  }

  reloadImpact() {
    this.refresh.next();
  }

  submit() {
    const impact = this.impact().value;
    const reason = this.reason();
    if (!impact || !reason || !this.canSubmit()) return;
    const value = this.form.getRawValue();
    this.send({
      key: idempotencyKey(),
      body: {
        version: impact.version,
        reasonId: reason.id,
        note: value.note.trim() || undefined,
        confirmLastRepresentative: impact.confirmationRequired && value.confirmLastRepresentative
      }
    });
  }

  retryAttempt() {
    const attempt = this.uncertain();
    if (attempt && !this.busy()) this.send(attempt);
  }

  private send(attempt: RemovalAttempt) {
    this.busy.set(true);
    this.busyChange.emit(true);
    this.form.disable({ emitEvent: false });
    this.error.set(null);
    // Retained before sending, so a drawer or workspace torn down mid-request can still reconcile it.
    this.attemptChange.emit(attempt);
    this.api
      .remove(this.companyId(), this.figureId(), attempt.body, attempt.key)
      .pipe(timeout(writeDeadline), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          const outcome = removalOutcome(response, this.figureId());
          this.finish();
          if (outcome === 'uncertain') {
            this.recordUncertain(attempt);
          } else {
            this.attemptChange.emit(undefined);
            this.completed.emit(outcome);
          }
        },
        error: (error: HttpErrorResponse | TimeoutError) => {
          if (error instanceof TimeoutError || uncertainWrite(error, !!this.uncertain())) {
            this.finish();
            this.recordUncertain(attempt);
            if (error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403))
              this.error.set('errors.legalFigures.forbidden');
            return;
          }
          // The backend rejected the command, so it can no longer commit: drop the attempt and edit again.
          this.uncertain.set(undefined);
          this.attemptChange.emit(undefined);
          this.finish();
          const codes = figureErrorCodes(error);
          const freshImpact = codes.find((code) => code === stale || code === confirmationRequired);
          if (freshImpact) {
            this.error.set(removalErrors.get(freshImpact));
            this.form.controls.confirmLastRepresentative.reset(false);
            this.reloadImpact();
          } else if (error.status === 401 || error.status === 403 || error.status === 404) {
            this.error.set(figureReadError(error));
          } else {
            this.error.set(
              codes.includes(noteRequired) ? removalErrors.get(noteRequired) : extract('errors.legalFigures.validation')
            );
          }
        }
      });
  }

  private finish() {
    this.busy.set(false);
    this.busyChange.emit(false);
    if (!this.uncertain()) this.form.enable({ emitEvent: false });
  }

  private recordUncertain(attempt: RemovalAttempt) {
    this.uncertain.set(attempt);
    this.attemptChange.emit(attempt);
    this.form.disable({ emitEvent: false });
    this.error.set(extract('errors.legalFigures.uncertain'));
  }
}
