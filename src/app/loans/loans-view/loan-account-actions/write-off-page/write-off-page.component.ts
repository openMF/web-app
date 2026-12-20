/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports. */
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  Input,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { UntypedFormGroup, UntypedFormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Dates } from 'app/core/utils/dates';

/** Custom Services. */
import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { LoanAccountActionsBaseComponent } from '../loan-account-actions-base.component';

/**
 * Write Off component.
 */
@Component({
  selector: 'mifosx-write-off-page',
  templateUrl: './write-off-page.component.html',
  styleUrls: ['./write-off-page.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CdkTextareaAutosize
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class WriteOffPageComponent extends LoanAccountActionsBaseComponent implements OnInit {
  private formBuilder = inject(UntypedFormBuilder);
  private dateUtils = inject(Dates);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  /** Minimum Date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum Date allowed. */
  maxDate = new Date();

  /** Write Off form. */
  writeOffForm: UntypedFormGroup;
  writeOffReasonOptions: any[] = [];
  /** Whether the submission request is in flight. */
  isSubmitting = false;

  constructor() {
    super();
  }

  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.setWriteOffForm();
    this.writeOffReasonOptions = this.dataObject.writeOffReasonOptions;
  }

  /**
   * Set Write Off form.
   */
  setWriteOffForm() {
    this.writeOffForm = this.formBuilder.group({
      transactionDate: [
        this.dataObject.date && this.dateUtils.parseDate(this.dataObject.date),
        Validators.required
      ],
      amount: [{ value: this.dataObject.amount, disabled: true }],
      writeoffReasonId: [''],
      note: ['']
    });
  }

  /**
   * Submits write off form.
   */
  submit() {
    if (this.writeOffForm.invalid || this.isSubmitting) {
      return;
    }
    this.isSubmitting = true;
    this.cdr.markForCheck();

    const writeOffFormData = this.writeOffForm.value;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const prevTransactionDate = this.writeOffForm.value.transactionDate;
    if (writeOffFormData.transactionDate instanceof Date) {
      writeOffFormData.transactionDate = this.dateUtils.formatDate(prevTransactionDate, dateFormat);
    }
    if (writeOffFormData.writeoffReasonId === null || writeOffFormData.writeoffReasonId === '') {
      delete writeOffFormData.writeoffReasonId;
    }
    const data = {
      ...writeOffFormData,
      dateFormat,
      locale
    };
    delete data.amount;
    this.loanService
      .submitLoanActionButton(this.loanId, data, 'writeoff')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response: any) => {
          this.gotoLoanDefaultView(response);
        },
        error: () => {
          // ErrorHandlerInterceptor already alerts the user about the failed request. Reset the
          // submitting state only on error so the user can retry, while keeping the button
          // disabled after success until navigation completes.
          this.isSubmitting = false;
          this.cdr.markForCheck();
        }
      });
  }
}
