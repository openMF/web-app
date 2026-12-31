/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { OrganizationService } from '../../organization.service';
import { branchError, Profile, reasonLabel, branchReasons } from '../branch';

@Component({
  selector: 'mifosx-branch-dialog',
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDialogModule
  ],
  templateUrl: './branch-dialog.component.html'
})
export class BranchDialogComponent {
  readonly reasonLabel = reasonLabel;
  profile = inject<Profile>(MAT_DIALOG_DATA);
  enable = this.profile.status === 'DISABLED';
  ref = inject(MatDialogRef);
  api = inject(OrganizationService);
  private readonly approval = inject(PendingApprovalService);
  busy = signal(false);
  error = signal('');
  readonly reasons = branchReasons;
  form;
  constructor() {
    const builder = inject(FormBuilder);
    this.form = builder.nonNullable.group(
      { reason: [
          '',
          Validators.required
        ], note: '', effectiveFrom: [
          '',
          Validators.required
        ], plannedReenableOn: '' },
      {
        validators: (group) => {
          const { reason, note, effectiveFrom, plannedReenableOn } = group.value;
          if (reason === 'Other' && !note.trim()) return { note: true };
          return plannedReenableOn && plannedReenableOn <= effectiveFrom ? { dates: true } : null;
        }
      }
    );
  }

  save() {
    if (this.busy() || (!this.enable && this.form.invalid)) return;
    this.busy.set(true);
    this.ref.disableClose = true;
    const { reason, note, effectiveFrom, plannedReenableOn } = this.form.getRawValue();
    (this.enable
      ? this.api.enableOffice(this.profile.officeId)
      : this.api.disableOffice(this.profile.officeId, {
          reason,
          note: note.trim() || undefined,
          effectiveFrom,
          plannedReenableOn: plannedReenableOn || undefined
        })
    ).subscribe({
      next: (response) => this.ref.close(!this.approval.handle(response)),
      error: (e) => {
        this.error.set(branchError(e));
        this.busy.set(false);
        this.ref.disableClose = false;
      }
    });
  }
}
