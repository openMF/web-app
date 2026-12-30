/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports. */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { UntypedFormGroup, UntypedFormBuilder, Validators } from '@angular/forms';

/** Custom Services. */
import { Dates } from 'app/core/utils/dates';
import { Currency } from 'app/shared/models/general.model';
import { InputAmountComponent } from '../../../../shared/input-amount/input-amount.component';
import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { LoanAccountActionsBaseComponent } from '../loan-account-actions-base.component';

/**
 * Waive Interest component.
 */
@Component({
  selector: 'mifosx-waive-interest',
  templateUrl: './waive-interest.component.html',
  styleUrls: ['./waive-interest.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    InputAmountComponent,
    CdkTextareaAutosize
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class WaiveInterestComponent extends LoanAccountActionsBaseComponent implements OnInit {
  private formBuilder = inject(UntypedFormBuilder);
  private dateUtils = inject(Dates);
  private changeDetectorRef = inject(ChangeDetectorRef);

  /** Loan Interest form. */
  loanInterestForm: UntypedFormGroup;
  /** True while the waiver is being sent, so a second click can't waive the interest again. */
  isSubmitting = false;
  /** Minimum Date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum Date allowed. */
  maxDate = new Date();
  currency: Currency;

  constructor() {
    super();
  }

  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.setLoanInterestForm();
    if (this.dataObject.currency) {
      this.currency = this.dataObject.currency;
    }
  }

  /**
   * Set Loan Interest form.
   */
  setLoanInterestForm() {
    this.loanInterestForm = this.formBuilder.group({
      transactionAmount: [
        this.dataObject.amount,
        Validators.required
      ],
      transactionDate: [
        this.dataObject.date && this.dateUtils.parseDate(this.dataObject.date),
        Validators.required
      ],
      note: ['']
    });
  }

  /**
   * Submits loan interest form.
   */
  submit() {
    if (this.isSubmitting) {
      return;
    }
    // A copy, so formatting the date for the request doesn't change the form's own value.
    const loanInterestFormData = { ...this.loanInterestForm.value };
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    if (loanInterestFormData.transactionDate instanceof Date) {
      loanInterestFormData.transactionDate = this.dateUtils.formatDate(
        loanInterestFormData.transactionDate,
        dateFormat
      );
    }
    const data = {
      ...loanInterestFormData,
      dateFormat,
      locale
    };
    data['transactionAmount'] = data['transactionAmount'] * 1;
    // Set only once the request is built, so a failure while building it leaves Submit usable.
    this.isSubmitting = true;
    this.loanService.submitLoanActionButton(this.loanId, data, 'waiveinterest').subscribe({
      next: (response: any) => {
        this.gotoLoanDefaultView(response);
      },
      error: () => {
        this.isSubmitting = false;
        this.changeDetectorRef.markForCheck();
      }
    });
  }
}
