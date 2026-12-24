/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectorRef, Component, DestroyRef, inject, OnDestroy } from '@angular/core';
import { AbstractControl, FormBuilder, ValidationErrors, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, map, Observable, of, switchMap, tap } from 'rxjs';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { ClosingRecord, ClosingRequest } from './end-of-day-closing.models';
import { EndOfDayClosingService } from './end-of-day-closing.service';
import { ClosingSummaryComponent } from './closing-summary.component';
import { closingError } from './end-of-day-closing-error';
@Component({ selector: 'mifosx-closing-confirm', imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDialogModule,
    MatProgressBarModule,
    ClosingSummaryComponent
  ], templateUrl: './closing-confirm-dialog.component.html', styleUrls: ['./closing-confirm-dialog.component.scss'] })
export class ClosingConfirmDialogComponent implements OnDestroy {
  readonly data = inject<{ request: ClosingRequest; preview: ClosingRecord }>(MAT_DIALOG_DATA);
  readonly dialog = inject(MatDialogRef<ClosingConfirmDialogComponent>);
  private readonly service = inject(EndOfDayClosingService);
  private readonly destroyRef = inject(DestroyRef);
  readonly form;
  private readonly cdr = inject(ChangeDetectorRef);
  /** Figures the Primary Cashier is asked to authorize; replaced when the register changes meanwhile. */
  preview = this.data.preview;
  pending = false;
  error = '';
  mustPreview = false;
  /** A completion got no answer, so the closing may be stored. A refused retry does not settle that. */
  unresolved = false;
  constructor() {
    const fb = inject(FormBuilder);
    const signedInUser = inject(AuthenticationService).getCredentials()?.username;
    // The server enforces this too, but answers every refusal alike.
    const anotherUser = (control: AbstractControl<string>): ValidationErrors | null =>
      signedInUser && control.value.trim() === signedInUser ? { selfAuthorization: true } : null;
    this.form = fb.nonNullable.group({ username: [
        '',
        [
          Validators.required,
          anotherUser
        ]
      ], credential: [
        '',
        Validators.required
      ] });
  }
  /** True while it is certain that no closing was recorded. */
  get awaitingAuthorization(): boolean {
    return !this.unresolved && [
        '',
        'eod.invalidAuthorization',
        'eod.balancesChanged'
      ].includes(this.error);
  }
  accept(): void {
    if (this.pending || this.mustPreview || this.form.invalid) return;
    this.pending = true;
    this.dialog.disableClose = true;
    this.error = '';
    const username = this.form.controls.username.value.trim();
    const credential = this.form.controls.credential.value;
    this.form.controls.credential.reset('');
    this.authorize(username, credential)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.pending = false;
          this.cdr.markForCheck();
          this.dialog.disableClose = false;
        })
      )
      .subscribe({
        next: (result) => {
          if (result) this.dialog.close(result);
          else this.error = 'eod.balancesChanged';
        },
        error: (error) => {
          this.error = closingError(error);
          this.mustPreview = ![
            'eod.invalidAuthorization',
            'eod.network'
          ].includes(this.error);
        }
      });
  }
  /**
   * Completes the closing only while the register still matches the figures on screen. Emits null, without sending the
   * authorization, when they changed. A completion with an unknown outcome is resent as is: its idempotency key returns
   * the stored closing, whereas a new preview would be refused because the register is already closed.
   */
  private authorize(username: string, credential: string): Observable<ClosingRecord | null> {
    const unchanged = this.unresolved
      ? of(true)
      : this.service.preview(this.data.request).pipe(
          map((latest) => {
            const same = JSON.stringify(latest.balancesByCurrency) === JSON.stringify(this.preview.balancesByCurrency);
            this.preview = latest;
            return same;
          })
        );
    return unchanged.pipe(
      switchMap((same) => {
        if (!same) return of(null);
        return this.service.complete(this.data.request, username, credential).pipe(
          tap({
            error: (error) => {
              if (closingError(error) === 'eod.network') this.unresolved = true;
            }
          })
        );
      })
    );
  }
  ngOnDestroy(): void {
    this.form.reset();
  }
}
