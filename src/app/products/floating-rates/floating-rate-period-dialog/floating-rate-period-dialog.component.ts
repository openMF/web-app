/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import {
  MAT_DIALOG_DATA,
  MatDialogRef,
  MatDialogTitle,
  MatDialogContent,
  MatDialogActions,
  MatDialogClose
} from '@angular/material/dialog';
import { UntypedFormGroup, UntypedFormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { SettingsService } from 'app/settings/settings.service';
import { CdkScrollable } from '@angular/cdk/scrolling';
import { MatCheckbox } from '@angular/material/checkbox';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

import { Dates } from 'app/core/utils/dates';
/**
 * Floating Rate Period Dialog Component.
 */
@Component({
  selector: 'mifosx-floating-rate-period-dialog',
  templateUrl: './floating-rate-period-dialog.component.html',
  styleUrls: ['./floating-rate-period-dialog.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatDialogTitle,
    CdkScrollable,
    MatDialogContent,
    MatCheckbox,
    MatDialogActions,
    MatDialogClose
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class FloatingRatePeriodDialogComponent implements OnInit {
  dialogRef = inject<MatDialogRef<FloatingRatePeriodDialogComponent>>(MatDialogRef);
  formBuilder = inject(UntypedFormBuilder);
  private settingsService = inject(SettingsService);
  private dateUtils = inject(Dates);
  data = inject(MAT_DIALOG_DATA);

  /** Floating Rate Period Form. */
  floatingRatePeriodForm: UntypedFormGroup;
  /** Minimum floating rate period date allowed. */
  minDate = new Date();

  /**
   * Creates the floating rate period form.
   */
  ngOnInit() {
    // Set minDate to tomorrow based on server business date (floating rates must always be in the future)
    const tomorrow = new Date(this.settingsService.businessDate);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(0, 0, 0, 0);
    this.minDate = tomorrow;

    let rowDisabled = false;
    if (this.data?.fromDate && this.dateUtils.parseDate(this.data.fromDate) < this.minDate) {
      rowDisabled = true;
    }
    if (this.data?.isNew) {
      rowDisabled = false;
    }
    this.floatingRatePeriodForm = this.formBuilder.group({
      fromDate: [
        { value: this.data?.fromDate ? this.dateUtils.parseDate(this.data.fromDate) : '', disabled: rowDisabled },
        Validators.required
      ],
      interestRate: [
        { value: this.data?.interestRate ?? '', disabled: rowDisabled },
        [
          Validators.required,
          Validators.min(0)
        ]
      ],
      isDifferentialToBaseLendingRate: [
        { value: this.data?.isDifferentialToBaseLendingRate ?? false, disabled: rowDisabled }
      ]
    });
    // An already ticked box stays enabled so that it can be unticked.
    const differential = this.floatingRatePeriodForm.controls.isDifferentialToBaseLendingRate;
    if (!this.data?.canBeDifferential && !differential.value) {
      differential.disable();
    }
  }

  /**
   * Closes the dialog and returns value of the form.
   */
  submit() {
    this.dialogRef.close(this.floatingRatePeriodForm.getRawValue());
  }
}
