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
  ReactiveFormsModule,
  UntypedFormControl
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

/** Custom Services */
import { RecurringDepositsService } from '../../recurring-deposits.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { depositClosureOptions } from 'app/deposits/deposit-owner';
import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

/**
 * Close Recurring Deposits Account Component
 */
@Component({
  selector: 'mifosx-close-recurring-deposits-account',
  templateUrl: './close-recurring-deposits-account.component.html',
  styleUrls: ['./close-recurring-deposits-account.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    CdkTextareaAutosize
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CloseRecurringDepositsAccountComponent implements OnInit {
  private formBuilder = inject(UntypedFormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private dateUtils = inject(Dates);
  private recurringDepositsService = inject(RecurringDepositsService);
  private settingsService = inject(SettingsService);
  private pendingApproval = inject(PendingApprovalService);

  /** Maturity Amount */
  maturityAmount: any;
  /** On Account Closure Options */
  onAccountClosureOptions: any;
  /** Payment Types */
  paymentTypes: any;
  /** Title */
  title: string;
  /** Account Id */
  accountId: string;
  /** Show payment details */
  showPaymentDetails = false;
  /** Savings Account Data */
  savingsAccountsData: any;
  /** Minimum Date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum Date allowed. */
  maxDate = new Date();
  /** Close Recurring Deposit Account form. */
  closeRecurringDepositForm: UntypedFormGroup;

  /**
   * Retrieves action details template data from `resolve`
   * @param {FormBuilder} formBuilder Form Builder
   * @param {ActivatedRoute} route Activated Route
   * @param {Router} router Router
   * @param {Dates} dateUtils Date Utils
   * @param {SettingsService} settingsService Settings Service
   */
  constructor() {
    this.route.data.subscribe((data: { recurringDepositsAccountActionData: any }) => {
      this.savingsAccountsData = data.recurringDepositsAccountActionData.savingsAccounts;
      this.maturityAmount = data.recurringDepositsAccountActionData.maturityAmount;
      this.onAccountClosureOptions = depositClosureOptions(
        data.recurringDepositsAccountActionData.onAccountClosureOptions,
        !!this.route.parent.snapshot.params['groupId']
      );
      this.paymentTypes = data.recurringDepositsAccountActionData.paymentTypeOptions;
      if (data.recurringDepositsAccountActionData.maturityAmount) {
        this.title = 'Recurring Deposit Closure on Maturity';
      } else {
        this.title = 'Recurring Deposit Closure';
      }
    });
    this.accountId = this.route.parent.snapshot.params['recurringDepositAccountId'];
  }

  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.createcloseRecurringDepositForm();
    this.addTransferDetails();
  }

  /**
   * Creates the close form.
   */
  createcloseRecurringDepositForm() {
    this.closeRecurringDepositForm = this.formBuilder.group({
      closedOnDate: [
        this.settingsService.businessDate,
        Validators.required
      ],
      maturityAmount: [{ value: this.maturityAmount, disabled: true }],
      onAccountClosureId: [
        '',
        Validators.required
      ],
      paymentTypeId: [
        '',
        Validators.required
      ],
      accountNumber: '',
      checkNumber: '',
      routingCode: '',
      receiptNumber: '',
      bankNumber: '',
      note: ''
    });
  }

  /**
   * Toggles the display of payment details
   */
  toggleDisplay() {
    this.showPaymentDetails = !this.showPaymentDetails;
  }
  addTransferDetails() {
    this.closeRecurringDepositForm.get('onAccountClosureId').valueChanges.subscribe((id: any) => {
      if (id === 200) {
        this.closeRecurringDepositForm.addControl(
          'toSavingsAccountId',
          new UntypedFormControl('', Validators.required)
        );
        this.closeRecurringDepositForm.addControl('transferDescription', new UntypedFormControl(''));
      } else {
        this.closeRecurringDepositForm.removeControl('toSavingsAccountId');
        this.closeRecurringDepositForm.removeControl('transferDescription');
      }
    });
  }

  /**
   * Submits the close recurring deposit form
   */
  submit() {
    if (this.closeRecurringDepositForm.invalid) {
      return;
    }
    const closeRecurringDepositFormData = this.closeRecurringDepositForm.value;
    const closedOnDate = this.closeRecurringDepositForm.value.closedOnDate;
    const dateFormat = this.settingsService.dateFormat;
    const locale = this.settingsService.language.code;
    if (closeRecurringDepositFormData.closedOnDate instanceof Date) {
      closeRecurringDepositFormData.closedOnDate = this.dateUtils.formatDate(closedOnDate, dateFormat);
    }
    const data = {
      ...closeRecurringDepositFormData,
      dateFormat,
      locale
    };
    this.recurringDepositsService
      .executeRecurringDepositsAccountCommand(this.accountId, 'close', data)
      .subscribe((response: any) => {
        this.pendingApproval.handle(response);
        this.router.navigate(['../../'], { relativeTo: this.route });
      });
  }
}
