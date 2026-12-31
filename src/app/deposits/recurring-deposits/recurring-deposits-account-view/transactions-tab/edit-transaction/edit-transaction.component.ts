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
  UntypedFormGroup,
  UntypedFormBuilder,
  Validators,
  UntypedFormControl,
  ReactiveFormsModule
} from '@angular/forms';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { Dates } from 'app/core/utils/dates';

/** Custom Services */
import { RecurringDepositsService } from 'app/deposits/recurring-deposits/recurring-deposits.service';
import { SettingsService } from 'app/settings/settings.service';
import { Currency } from 'app/shared/models/general.model';
import { InputAmountComponent } from '../../../../../shared/input-amount/input-amount.component';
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
  private formBuilder = inject(UntypedFormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private dateUtils = inject(Dates);
  private recurringDepositsService = inject(RecurringDepositsService);
  private settingsService = inject(SettingsService);

  /** Minimum Due Date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum Due Date allowed. */
  maxDate = new Date();
  /** Recurring Deposits transaction form. */
  editTransactionForm: UntypedFormGroup;
  /** Recurring Deposits transaction payment options. */
  paymentTypeOptions: {
    id: number;
    name: string;
    description: string;
    isCashPayment: boolean;
    position: number;
  }[];
  /** Flag to enable payment details fields. */
  addPaymentDetailsFlag: Boolean = false;
  /** Recurring deposit account's Id */
  recurringDepositAccountId: string;
  /** Transaction Template */
  transactionTemplateData: any;
  currency: Currency | null = null;

  /**
   * Retrieves the Recurring Deposit Account transaction template data from `resolve`.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {RecurringDepositsService} recurringDepositsService Recurring Deposits Service.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Dates} dateUtils Date Utils.
   * @param {Router} router Router for navigation.
   * @param {SettingsService} settingsService Settings Service
   */
  constructor() {
    this.route.data.subscribe((data: { recurringDepositsAccountTransactionTemplate: any }) => {
      this.transactionTemplateData = data.recurringDepositsAccountTransactionTemplate;
      if (this.transactionTemplateData.currency) {
        this.currency = this.transactionTemplateData.currency;
      }
      this.paymentTypeOptions = this.transactionTemplateData.paymentTypeOptions;
    });
    this.recurringDepositAccountId = this.route.parent.parent.snapshot.params['recurringDepositAccountId'];
  }

  /**
   * Creates the Recurring Deposits account transaction form when component loads.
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
   * Create Edit Recurring Deposit Account Transaction Form.
   */
  createEditTransactionForm() {
    this.editTransactionForm = this.formBuilder.group({
      transactionDate: [
        '',
        Validators.required
      ],
      transactionAmount: [
        '',
        Validators.required
      ],
      paymentTypeId: ['']
    });
  }

  /**
   * Add payment detail fields to the UI.
   */
  addPaymentDetails() {
    this.addPaymentDetailsFlag = !this.addPaymentDetailsFlag;
    // Turning the toggle off only hides the fields, so the saved payment details are not lost.
    // addControl does nothing if the field is already there.
    if (this.addPaymentDetailsFlag) {
      this.editTransactionForm.addControl('accountNumber', new UntypedFormControl(''));
      this.editTransactionForm.addControl('checkNumber', new UntypedFormControl(''));
      this.editTransactionForm.addControl('routingCode', new UntypedFormControl(''));
      this.editTransactionForm.addControl('receiptNumber', new UntypedFormControl(''));
      this.editTransactionForm.addControl('bankNumber', new UntypedFormControl(''));
    }
  }

  /**
   * Submit the transaction details.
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
      dateFormat,
      locale
    };
    data['transactionAmount'] = data['transactionAmount'] * 1;
    this.recurringDepositsService
      .executeRecurringDepositsAccountTransactionsCommand(
        this.recurringDepositAccountId,
        'modify',
        data,
        this.transactionTemplateData.id
      )
      .subscribe((res) => {
        this.router.navigate(['../'], { relativeTo: this.route });
      });
  }
}
