/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormControl, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';

import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { ExceededLimitsComponent } from '../exceptions/exceeded-limits.component';
import { AuthorizationRequest, LimitEvaluation } from '../treasury.models';
import { TreasuryDecision, isExecutive, isRejection, needsReason } from './treasury-decision';
import { TreasuryLabelPipe } from './treasury-label.pipe';
import { TreasuryMoneyPipe } from './treasury-money.pipe';
import { TreasuryStatusComponent } from './treasury-status.component';

export interface TreasuryDecisionDialogData {
  action: TreasuryDecision;
  request: AuthorizationRequest;
  limits: LimitEvaluation[];
}

export interface TreasuryDecisionDialogResult {
  reason: string | null;
}

/** Shows what is about to be signed and asks for the reason. Closes without a result when cancelled. */
@Component({
  selector: 'mifosx-treasury-decision-dialog',
  templateUrl: './treasury-decision-dialog.component.html',
  styleUrls: ['./treasury-decision-dialog.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    ExceededLimitsComponent,
    MatDialogModule,
    TreasuryLabelPipe,
    TreasuryMoneyPipe,
    TreasuryStatusComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class TreasuryDecisionDialogComponent {
  readonly data = inject<TreasuryDecisionDialogData>(MAT_DIALOG_DATA);
  private readonly dialog =
    inject<MatDialogRef<TreasuryDecisionDialogComponent, TreasuryDecisionDialogResult>>(MatDialogRef);

  readonly maxLength = 1000;
  readonly rejects = isRejection(this.data.action);
  readonly executive = isExecutive(this.data.action);
  readonly reasonRequired = needsReason(this.data.action, this.data.request);
  readonly reason = new FormControl('', {
    nonNullable: true,
    validators: [
      Validators.maxLength(this.maxLength),
      // Something has to be left of a required reason once `confirm` has taken the control characters out.
      ...(this.reasonRequired ? [
            Validators.required,
            Validators.pattern(/[^\s\p{Cc}]/u)
          ] : [])
    ]
  });

  confirm(): void {
    if (this.reason.invalid) {
      this.reason.markAsTouched();
      return;
    }
    // The backend stores a reason as one line and refuses control characters such as line breaks.
    this.dialog.close({ reason: this.reason.value.replace(/\p{Cc}+/gu, ' ').trim() || null });
  }
}
