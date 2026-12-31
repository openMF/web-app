/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ReactiveFormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable, finalize } from 'rxjs';

import { isOutcomeUnknown, needsNewReview, treasuryErrorCode } from '../treasury-errors';
import { REASON_LENGTH, oneLine, reasonControl } from './treasury-reason';
import { TreasuryLabelPipe } from './treasury-label.pipe';

interface DecisionPrompt {
  title: string;
  reference: string | number;
  message?: string;
  findings?: readonly string[];
}

interface DecisionInput {
  reason: string;
  finding: string;
}

@Component({
  selector: 'mifosx-treasury-operations-decision',
  imports: [
    ReactiveFormsModule,
    MatButton,
    MatDialogModule,
    MatFormField,
    MatLabel,
    MatInput,
    MatSelectModule,
    TranslatePipe,
    TreasuryLabelPipe
  ],
  template: `
    <h2 mat-dialog-title>{{ data.title | translate }}</h2>
    <mat-dialog-content>
      <p>
        <strong>{{ data.reference }}</strong>
      </p>
      @if (data.message) {
        <p>{{ data.message | translate }}</p>
      }
      @if (data.findings; as findings) {
        <mat-form-field>
          <mat-label>{{ 'treasury.fields.reasonCode' | translate }}</mat-label>
          <mat-select [value]="finding()" (selectionChange)="finding.set($event.value)" required>
            @for (option of findings; track option) {
              <mat-option [value]="option">{{ option | treasuryLabel: 'finding' }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      }
      <mat-form-field>
        <mat-label>{{ 'treasury.fields.reason' | translate }}</mat-label>
        <textarea matInput [formControl]="reason" [maxlength]="maxLength" rows="4" required></textarea>
      </mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>{{ 'labels.buttons.Cancel' | translate }}</button>
      <button
        mat-flat-button
        type="button"
        [disabled]="reason.invalid || (data.findings && !finding())"
        (click)="confirm()"
      >
        {{ data.title | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    mat-form-field {
      display: block;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
class TreasuryOperationsDecisionComponent {
  readonly data = inject<DecisionPrompt>(MAT_DIALOG_DATA);
  private readonly dialog = inject<MatDialogRef<TreasuryOperationsDecisionComponent, DecisionInput>>(MatDialogRef);
  readonly reason = reasonControl(true);
  readonly maxLength = REASON_LENGTH;
  readonly finding = signal('');

  confirm(): void {
    const reason = oneLine(this.reason.value);
    if (reason && this.reason.valid && (!this.data.findings || this.finding())) {
      this.dialog.close({ reason, finding: this.finding() });
    }
  }
}

/** Requires a fresh screen review when a version conflicts or the server outcome is unknown. */
export class TreasuryOperationsDecision {
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  readonly busy = signal(false);
  readonly notice = signal<{ error: boolean; key: string } | null>(null);

  open<T>(prompt: DecisionPrompt, post: (input: DecisionInput) => Observable<T>, refresh: () => void): void {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    this.notice.set(null);
    const dialog = this.dialog.open<TreasuryOperationsDecisionComponent, DecisionPrompt, DecisionInput>(
      TreasuryOperationsDecisionComponent,
      { data: prompt, width: '480px' }
    );
    const unregister = this.destroyRef.onDestroy(() => dialog.close());
    dialog
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((input) => {
        unregister();
        if (!input) {
          this.busy.set(false);
          return;
        }
        post(input)
          .pipe(
            takeUntilDestroyed(this.destroyRef),
            finalize(() => this.busy.set(false))
          )
          .subscribe({
            next: () => {
              refresh();
              this.notice.set({ error: false, key: 'treasury.operations.saved' });
            },
            error: (error: unknown) => {
              const code = treasuryErrorCode(error);
              let key = 'treasury.operations.decisionFailed';
              if (needsNewReview(error)) {
                key = 'treasury.operations.conflict';
              } else if (isOutcomeUnknown(error)) {
                key = 'treasury.operations.unknownDecision';
              } else if (code === 'self.approval') {
                key = 'treasury.decision.refused.self_approval';
              } else if (code === 'match.contradicted') {
                key = 'treasury.operations.contradicted';
              }
              refresh();
              this.notice.set({ error: true, key });
            }
          });
      });
  }
}
