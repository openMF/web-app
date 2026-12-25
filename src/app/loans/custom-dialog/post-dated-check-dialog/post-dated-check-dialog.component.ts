/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import {
  AbstractControl,
  UntypedFormBuilder,
  UntypedFormControl,
  UntypedFormGroup,
  ValidationErrors,
  Validators
} from '@angular/forms';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle
} from '@angular/material/dialog';

/** Custom Imports */
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { InputAmountComponent } from 'app/shared/input-amount/input-amount.component';
import { Currency } from 'app/shared/models/general.model';
import {
  POST_DATED_CHECK_NAME_MAX_LENGTH,
  POST_DATED_CHECK_NUMBER_PATTERN,
  PostDatedCheck,
  PostDatedCheckRequest,
  PostDatedCheckUpdate,
  notBlankValidator,
  positiveAmountValidator
} from 'app/loans/models/post-dated-check.model';

/** What the dialog does with the check. */
export type PostDatedCheckDialogMode = 'edit' | 'bounce';

/** Data the dialog opens with. */
export interface PostDatedCheckDialogData {
  mode: PostDatedCheckDialogMode;
  check: PostDatedCheck;
  currency?: Currency;
}

/**
 * Edits a post-dated check, or records the check that replaces a bounced one.
 *
 * Closes with a `PostDatedCheckUpdate` when editing, a `PostDatedCheckRequest` for the
 * replacement when bouncing, and nothing when cancelled.
 */
@Component({
  selector: 'mifosx-post-dated-check-dialog',
  templateUrl: './post-dated-check-dialog.component.html',
  styleUrls: ['./post-dated-check-dialog.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDialogTitle,
    MatDialogContent,
    MatDialogActions,
    MatDialogClose,
    InputAmountComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PostDatedCheckDialogComponent {
  private dialogRef = inject<MatDialogRef<PostDatedCheckDialogComponent>>(MatDialogRef);
  private formBuilder = inject(UntypedFormBuilder);
  readonly data = inject<PostDatedCheckDialogData>(MAT_DIALOG_DATA);

  readonly nameMaxLength = POST_DATED_CHECK_NAME_MAX_LENGTH;
  readonly isBounce = this.data.mode === 'bounce';
  readonly checkForm: UntypedFormGroup = this.createForm();

  get amountControl(): UntypedFormControl {
    return this.checkForm.get('amount') as UntypedFormControl;
  }

  /** Builds the form from the check; a replacement check needs its own number. */
  private createForm(): UntypedFormGroup {
    const check = this.data.check;
    const form = this.formBuilder.group({
      name: [
        check.name ?? '',
        [
          Validators.required,
          notBlankValidator,
          Validators.maxLength(POST_DATED_CHECK_NAME_MAX_LENGTH)
        ]
      ],
      accountNo: [
        check.accountNo != null ? String(check.accountNo) : '',
        [
          Validators.required,
          Validators.pattern(POST_DATED_CHECK_NUMBER_PATTERN)
        ]
      ],
      amount: [
        check.amount ?? '',
        [
          Validators.required,
          positiveAmountValidator
        ]
      ]
    });
    if (this.isBounce) {
      form.addControl(
        'checkNo',
        new UntypedFormControl('', [
          Validators.required,
          Validators.pattern(POST_DATED_CHECK_NUMBER_PATTERN),
          (control: AbstractControl): ValidationErrors | null =>
            control.value !== '' && String(control.value).trim() === String(check.checkNo)
              ? { sameCheckNo: true }
              : null
        ])
      );
    }
    return form;
  }

  submit(): void {
    if (this.checkForm.invalid) {
      this.checkForm.markAllAsTouched();
      return;
    }
    const value = this.checkForm.value;
    const update: PostDatedCheckUpdate = {
      name: String(value.name).trim(),
      accountNo: Number(value.accountNo),
      amount: Number(value.amount)
    };
    if (!this.isBounce) {
      this.dialogRef.close(update);
      return;
    }
    const replacement: PostDatedCheckRequest = {
      ...update,
      installmentId: this.data.check.installmentId,
      checkNo: Number(value.checkNo)
    };
    this.dialogRef.close(replacement);
  }
}
