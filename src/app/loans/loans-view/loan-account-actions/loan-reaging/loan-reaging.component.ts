/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { Dates } from 'app/core/utils/dates';
import { RepaymentSchedule } from 'app/loans/models/loan-account.model';
import { OptionData } from 'app/shared/models/option-data.model';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { ReAgePreviewDialogComponent } from './re-age-preview-dialog/re-age-preview-dialog.component';
import { InputAmountComponent } from 'app/shared/input-amount/input-amount.component';
import { LoanTransactionTemplate } from 'app/loans/models/loan-transaction-type.model';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { LoanAccountActionsBaseComponent } from '../loan-account-actions-base.component';
import { InputPositiveIntegerComponent } from 'app/shared/input-positive-integer/input-positive-integer.component';
import { positiveIntegerValidator } from 'app/shared/validators/positive-integer.validator';

@Component({
  selector: 'mifosx-loan-reaging',
  templateUrl: './loan-reaging.component.html',
  styleUrls: ['./loan-reaging.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    InputAmountComponent,
    MatSlideToggle,
    InputPositiveIntegerComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoanReagingComponent extends LoanAccountActionsBaseComponent implements OnInit {
  private formBuilder = inject(UntypedFormBuilder);
  private dateUtils = inject(Dates);
  private dialog = inject(MatDialog);

  /** Repayment Loan Form */
  reagingLoanForm!: UntypedFormGroup;

  reAgeReasonOptions: any[] = [];
  periodFrequencyOptions: OptionData[] = [];
  reAgeInterestHandlingOptions: OptionData[] = [];

  /** Minimum Date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum Date allowed. */
  maxDate = new Date();

  loanTransactionData: LoanTransactionTemplate | null = null;
  addTransactionAmount = false;

  constructor() {
    super();
  }

  ngOnInit(): void {
    this.loanTransactionData = this.dataObject;

    this.maxDate = this.settingsService.maxFutureDate;

    this.reAgeReasonOptions = this.dataObject.reAgeReasonOptions;
    this.reAgeInterestHandlingOptions = this.dataObject.reAgeInterestHandlingOptions;
    this.periodFrequencyOptions = this.dataObject.periodFrequencyOptions;
    this.createReagingLoanForm();
  }

  createReagingLoanForm() {
    this.reagingLoanForm = this.formBuilder.group({
      numberOfInstallments: [
        1,
        [
          Validators.required,
          positiveIntegerValidator()
        ]
      ],
      startDate: [
        this.settingsService.businessDate,
        Validators.required
      ],
      frequencyNumber: [
        1,
        [
          Validators.required,
          positiveIntegerValidator()
        ]
      ],
      frequencyType: [
        ,
        Validators.required
      ],
      reAgeInterestHandling: [
        this.reAgeInterestHandlingOptions[0]?.id
      ],
      transactionAmount: [
        ,
        [
          Validators.min(0)
        ]
      ],
      note: '',
      externalId: '',
      reasonCodeValueId: null
    });
  }

  private prepareReagingData() {
    const reagingLoanFormData = { ...this.reagingLoanForm.value };
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const startDate: Date = this.reagingLoanForm.value.startDate;
    if (reagingLoanFormData.startDate instanceof Date) {
      reagingLoanFormData.startDate = this.dateUtils.formatDate(startDate, dateFormat);
    }
    if (reagingLoanFormData.reAgeInterestHandling && typeof reagingLoanFormData.reAgeInterestHandling === 'object') {
      reagingLoanFormData.reAgeInterestHandling = reagingLoanFormData.reAgeInterestHandling.id;
    }
    // The amount input gives the typed text. Fineract reads text with the user's locale, so in German
    // "250.75" was read as 25075. A number is read as it is.
    const transactionAmount = reagingLoanFormData.transactionAmount;
    if (typeof transactionAmount === 'string' && transactionAmount.trim() !== '') {
      reagingLoanFormData.transactionAmount = Number(transactionAmount);
    }
    return {
      ...reagingLoanFormData,
      dateFormat,
      locale
    };
  }

  preview(): void {
    if (this.reagingLoanForm.invalid) {
      return;
    }
    const data = this.prepareReagingData();

    this.loanService.getReAgePreview(this.loanId, data).subscribe({
      next: (response: RepaymentSchedule) => {
        const currencyCode = response.currency?.code || this.loanTransactionData?.currency?.code;

        if (!currencyCode) {
          console.error('Currency code is not available in API response or loan details');
          return;
        }

        this.dialog.open(ReAgePreviewDialogComponent, {
          data: {
            repaymentSchedule: response,
            currencyCode: currencyCode
          },
          width: '95%',
          maxWidth: '1400px',
          height: '90vh'
        });
      },
      error: (error) => {
        console.error('Error loading re-age preview:', error);
      }
    });
  }

  displayTransactionAmount(): void {
    this.addTransactionAmount = !this.addTransactionAmount;
    this.reagingLoanForm.patchValue({
      transactionAmount: null
    });
  }

  submit(): void {
    const data = this.prepareReagingData();
    if (data['transactionAmount'] === null) {
      delete data['transactionAmount'];
    }
    this.loanService.submitLoanActionButton(this.loanId, data, 'reAge').subscribe({
      next: (response: any) => {
        this.gotoLoanView('transactions', response);
      },
      error: (error) => {
        console.error('Error submitting re-age:', error);
      }
    });
  }
}
