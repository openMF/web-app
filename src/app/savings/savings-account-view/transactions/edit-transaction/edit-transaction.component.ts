/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup, FormBuilder, Validators, FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { Dates } from 'app/core/utils/dates';

/** Custom Services */
import { SavingsService } from 'app/savings/savings.service';
import { smallestTransactionAmount } from 'app/savings/shared/smallest-transaction-amount';
import { SettingsService } from 'app/settings/settings.service';
import { Currency } from 'app/shared/models/general.model';
import { InputAmountComponent } from '../../../../shared/input-amount/input-amount.component';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';

/**
 * Edit Transaction component.
 */
@Component({
  selector: 'mifosx-edit-transaction',
  templateUrl: './edit-transaction.component.html',
  styleUrls: ['./edit-transaction.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    InputAmountComponent,
    MatSlideToggle
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EditTransactionComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private dateUtils = inject(Dates);
  private savingsService = inject(SavingsService);
  private settingsService = inject(SettingsService);
  private destroyRef = inject(DestroyRef);

  /** Minimum Due Date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum Due Date allowed. */
  maxDate = new Date();
  /** Savings account transaction form. */
  editTransactionForm: FormGroup;
  /** savings account transaction payment options. */
  paymentTypeOptions: {
    id: number;
    name: string;
    description: string;
    isCashPayment: boolean;
    position: number;
  }[];
  /** Flag to enable payment details fields. */
  showPaymentDetails: Boolean = false;
  /** saving account's Id */
  savingAccountId: string;
  /** Transaction Template */
  transactionTemplateData: any;
  currency: Currency;

  get minimumTransactionAmount(): number {
    return smallestTransactionAmount(this.currency);
  }

  /**
   * Retrieves the Saving Account transaction template data from `resolve`.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {SavingsService} savingsService Savings Service.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Dates} dateUtils Date Utils.
   * @param {Router} router Router for navigation.
   * @param {SettingsService} settingsService Setting service
   */
  constructor() {
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { savingsAccountTransactionTemplate: any }) => {
        this.transactionTemplateData = data.savingsAccountTransactionTemplate;
        if (data.savingsAccountTransactionTemplate.currency) {
          this.currency = data.savingsAccountTransactionTemplate.currency;
        }
        this.paymentTypeOptions = this.transactionTemplateData.paymentTypeOptions;
      });
    this.savingAccountId = this.route.snapshot.params['savingAccountId'];
  }

  /**
   * Creates the Saving account transaction form when component loads.
   */
  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.createEditTransactionForm();
    this.editTransactionForm.patchValue({
      transactionDate: this.transactionTemplateData.date && this.dateUtils.parseDate(this.transactionTemplateData.date),
      transactionAmount: this.transactionTemplateData.amount,
      paymentTypeId: this.transactionTemplateData.paymentDetailData?.paymentType?.id ?? ''
    });
    // Show the saved payment details, so editing only the amount does not remove them.
    const paymentDetail = this.transactionTemplateData.paymentDetailData;
    const paymentFields = [
      'accountNumber',
      'checkNumber',
      'routingCode',
      'receiptNumber',
      'bankNumber'
    ];
    if (paymentFields.some((field) => paymentDetail?.[field])) {
      this.addPaymentDetails();
      paymentFields.forEach((field) => this.editTransactionForm.get(field).setValue(paymentDetail[field] ?? ''));
    }
  }

  /**
   * Method to create the Saving Account Transaction Form.
   */
  createEditTransactionForm() {
    this.editTransactionForm = this.formBuilder.group({
      transactionDate: [
        '',
        Validators.required
      ],
      transactionAmount: [
        '',
        [
          Validators.required,
          Validators.min(this.minimumTransactionAmount)
        ]
      ],
      paymentTypeId: ['']
    });
  }

  /**
   * Method to add payment detail fields to the UI.
   */
  addPaymentDetails() {
    this.showPaymentDetails = !this.showPaymentDetails;
    // Turning the toggle off only hides the fields, so the saved payment details are not lost.
    // addControl does nothing if the field is already there.
    if (this.showPaymentDetails) {
      this.editTransactionForm.addControl('accountNumber', new FormControl(''));
      this.editTransactionForm.addControl('checkNumber', new FormControl(''));
      this.editTransactionForm.addControl('routingCode', new FormControl(''));
      this.editTransactionForm.addControl('receiptNumber', new FormControl(''));
      this.editTransactionForm.addControl('bankNumber', new FormControl(''));
    }
  }

  /**
   * Method to submit the transaction details.
   */
  submit() {
    const editTransactionFormData = this.editTransactionForm.value;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const prevTransactionDate: Date = this.editTransactionForm.value.transactionDate;
    if (editTransactionFormData.transactionDate instanceof Date) {
      editTransactionFormData.transactionDate = this.dateUtils.formatDate(prevTransactionDate, dateFormat);
    }
    const data = {
      ...editTransactionFormData,
      // The amount input gives text with a dot for the cents. Fineract reads text with the request locale,
      // so in German "60.5" is read as 605. A number is read as it is, as in the fixed deposit edit.
      transactionAmount: Number(editTransactionFormData.transactionAmount),
      dateFormat,
      locale
    };
    this.savingsService
      .executeSavingsAccountTransactionsCommand(this.savingAccountId, 'modify', data, this.transactionTemplateData.id)
      .subscribe((res) => {
        this.router.navigate(['../'], { relativeTo: this.route });
      });
  }
}
