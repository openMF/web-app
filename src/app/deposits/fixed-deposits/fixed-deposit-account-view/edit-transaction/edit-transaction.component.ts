/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { FormGroup, FormBuilder, Validators, FormControl } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { MatSlideToggle } from '@angular/material/slide-toggle';

/** Custom Services */
import { Dates } from 'app/core/utils/dates';
import { FixedDepositsService } from 'app/deposits/fixed-deposits/fixed-deposits.service';
import { SettingsService } from 'app/settings/settings.service';
import { Currency } from 'app/shared/models/general.model';
import { InputAmountComponent } from 'app/shared/input-amount/input-amount.component';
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
  private fixedDepositsService = inject(FixedDepositsService);
  private settingsService = inject(SettingsService);

  minDate = new Date(2000, 0, 1);
  maxDate = new Date();
  editTransactionForm: FormGroup;
  paymentTypeOptions: {
    id: number;
    name: string;
    description: string;
    isCashPayment: boolean;
    position: number;
  }[];
  /** Shows the payment detail fields when it is on. */
  showPaymentDetails: Boolean = false;
  fixedDepositAccountId: string;
  transactionTemplateData: any;
  currency: Currency | null = null;

  constructor() {
    this.route.data.subscribe((data: { fixedDepositsAccountTransactionTemplate: any }) => {
      this.transactionTemplateData = data.fixedDepositsAccountTransactionTemplate;
      if (this.transactionTemplateData.currency) {
        this.currency = this.transactionTemplateData.currency;
      }
      this.paymentTypeOptions = this.transactionTemplateData.paymentTypeOptions;
    });
    this.fixedDepositAccountId = this.route.parent.parent.snapshot.params['fixedDepositAccountId'];
  }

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
    this.fixedDepositsService
      .executeFixedDepositsAccountTransactionsCommand(
        this.fixedDepositAccountId,
        'modify',
        data,
        this.transactionTemplateData.id
      )
      .subscribe(() => {
        this.router.navigate(['../'], { relativeTo: this.route });
      });
  }
}
