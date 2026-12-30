/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';

import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { REASON_LENGTH, oneLine, reasonControl } from '../../shared/treasury-reason';
import { PolicyChangesComponent } from '../policy-changes/policy-changes.component';
import { TreasuryConfiguration } from '../treasury-policy.models';

export interface ConfigurationDecisionDialogData {
  approve: boolean;
  version: number;
  previous: TreasuryConfiguration | null;
  proposed: TreasuryConfiguration;
}

export interface ConfigurationDecisionDialogResult {
  reason: string | null;
}

/** Shows what a decision about a proposal does and asks for the reason. Closes without a result when cancelled. */
@Component({
  selector: 'mifosx-configuration-decision-dialog',
  templateUrl: './configuration-decision-dialog.component.html',
  styleUrls: ['./configuration-decision-dialog.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDialogModule,
    MatIcon,
    PolicyChangesComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ConfigurationDecisionDialogComponent {
  readonly data = inject<ConfigurationDecisionDialogData>(MAT_DIALOG_DATA);
  private readonly dialog =
    inject<MatDialogRef<ConfigurationDecisionDialogComponent, ConfigurationDecisionDialogResult>>(MatDialogRef);

  readonly maxLength = REASON_LENGTH;
  readonly action = this.data.approve ? 'approve' : 'reject';
  readonly reason = reasonControl(!this.data.approve);

  confirm(): void {
    if (this.reason.invalid) {
      this.reason.markAsTouched();
      return;
    }
    this.dialog.close({ reason: oneLine(this.reason.value) });
  }
}
