/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatDialogTitle, MatDialogContent, MatDialogActions, MatDialogClose } from '@angular/material/dialog';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Asks whether to leave a page that has unsaved input.
 *
 * Closes with `true` when the user chooses to leave and discard the input, and with `false`
 * (or `undefined` on Escape or a backdrop click) when they stay on the page.
 */
@Component({
  selector: 'mifosx-unsaved-changes-dialog',
  templateUrl: './unsaved-changes-dialog.component.html',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDialogTitle,
    MatDialogContent,
    MatDialogActions,
    MatDialogClose
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class UnsavedChangesDialogComponent {}
