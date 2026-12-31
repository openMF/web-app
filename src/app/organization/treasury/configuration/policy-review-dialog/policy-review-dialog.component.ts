/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';

import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PolicyChangesComponent } from '../policy-changes/policy-changes.component';
import { TreasuryConfiguration } from '../treasury-policy.models';

export interface PolicyReviewDialogData {
  /** Version in force that the proposal replaces. */
  version: number;
  previous: TreasuryConfiguration;
  proposed: TreasuryConfiguration;
}

/** Shows every proposed value before it is submitted. Closes with `true` to submit it. */
@Component({
  selector: 'mifosx-policy-review-dialog',
  templateUrl: './policy-review-dialog.component.html',
  styleUrls: ['./policy-review-dialog.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDialogModule,
    MatIcon,
    PolicyChangesComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PolicyReviewDialogComponent {
  readonly data = inject<PolicyReviewDialogData>(MAT_DIALOG_DATA);
}
