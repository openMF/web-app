/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { FormGroup, FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

/** Custom Services */
import { Dates } from 'app/core/utils/dates';
import { RecurringDepositsService } from '../../recurring-deposits.service';
import { SettingsService } from 'app/settings/settings.service';
import { Currency } from 'app/shared/models/general.model';
import { InputAmountComponent } from 'app/shared/input-amount/input-amount.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

/**
 * Update Deposit Amount Recurring Deposits Account Component
 */
@Component({
  selector: 'mifosx-update-deposit-amount-recurring-deposits-account',
  templateUrl: './update-deposit-amount-recurring-deposits-account.component.html',
  styleUrls: ['./update-deposit-amount-recurring-deposits-account.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    InputAmountComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class UpdateDepositAmountRecurringDepositsAccountComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private dateUtils = inject(Dates);
  private recurringDepositsService = inject(RecurringDepositsService);
  private settingsService = inject(SettingsService);
  private pendingApproval = inject(PendingApprovalService);

  minDate = new Date(2000, 0, 1);
  maxDate = new Date();
  updateDepositAmountForm: FormGroup;
  accountId: string;
  currency: Currency | null = null;
  /** Deposit amount the account has now. */
  depositAmount: number;
  /** Fineract only takes an amount above zero. */
  minDepositAmount = 0.000001;

  constructor() {
    this.route.data.subscribe((data: { recurringDepositsAccountActionData: any }) => {
      const accountData = data.recurringDepositsAccountActionData;
      this.currency = accountData?.currency;
      this.depositAmount = accountData?.mandatoryRecommendedDepositAmount;
    });
    this.accountId = this.route.parent.snapshot.params['recurringDepositAccountId'];
  }

  ngOnInit() {
    this.maxDate = this.settingsService.maxFutureDate;
    this.createUpdateDepositAmountForm();
  }

  createUpdateDepositAmountForm() {
    this.updateDepositAmountForm = this.formBuilder.group({
      mandatoryRecommendedDepositAmount: [
        this.depositAmount,
        [
          Validators.required,
          Validators.min(this.minDepositAmount)
        ]
      ],
      effectiveDate: [
        this.settingsService.businessDate,
        Validators.required
      ]
    });
  }

  submit() {
    const updateDepositAmountFormData = this.updateDepositAmountForm.value;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const effectiveDate: Date = this.updateDepositAmountForm.value.effectiveDate;
    if (updateDepositAmountFormData.effectiveDate instanceof Date) {
      updateDepositAmountFormData.effectiveDate = this.dateUtils.formatDate(effectiveDate, dateFormat);
    }
    const data = {
      ...updateDepositAmountFormData,
      dateFormat,
      locale
    };
    // send the amount as a number, so the backend does not read it with the locale
    data['mandatoryRecommendedDepositAmount'] = data['mandatoryRecommendedDepositAmount'] * 1;
    this.recurringDepositsService
      .executeRecurringDepositsAccountCommand(this.accountId, 'updateDepositAmount', data)
      .subscribe((response: any) => {
        this.pendingApproval.handle(response);
        this.router.navigate(['../../'], { relativeTo: this.route });
      });
  }
}
