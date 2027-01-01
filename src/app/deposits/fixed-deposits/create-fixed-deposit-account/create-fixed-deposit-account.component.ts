/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ViewChild, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

/** Custom Services */
import { FixedDepositsService } from '../fixed-deposits.service';
import { SettingsService } from 'app/settings/settings.service';

/** Custom Components */
import { FixedDepositAccountDetailsStepComponent } from '../fixed-deposit-account-stepper/fixed-deposit-account-details-step/fixed-deposit-account-details-step.component';
import { FixedDepositAccountTermsStepComponent } from '../fixed-deposit-account-stepper/fixed-deposit-account-terms-step/fixed-deposit-account-terms-step.component';
import { FixedDepositAccountSettingsStepComponent } from '../fixed-deposit-account-stepper/fixed-deposit-account-settings-step/fixed-deposit-account-settings-step.component';
import { FixedDepositAccountChargesStepComponent } from '../fixed-deposit-account-stepper/fixed-deposit-account-charges-step/fixed-deposit-account-charges-step.component';
import { Dates } from 'app/core/utils/dates';
import { depositOwnerPayload } from 'app/deposits/deposit-owner';
import { MatStepper, MatStepperIcon, MatStep, MatStepLabel } from '@angular/material/stepper';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { FixedDepositAccountInterestRateChartStepComponent } from '../fixed-deposit-account-stepper/fixed-deposit-account-interest-rate-chart-step/fixed-deposit-account-interest-rate-chart-step.component';
import { FixedDepositAccountPreviewStepComponent } from '../fixed-deposit-account-stepper/fixed-deposit-account-preview-step/fixed-deposit-account-preview-step.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';

/**
 * Create Fixed Deposit Account Component
 */
@Component({
  selector: 'mifosx-create-fixed-deposit-account',
  templateUrl: './create-fixed-deposit-account.component.html',
  styleUrls: ['./create-fixed-deposit-account.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatStepper,
    MatStepperIcon,
    FaIconComponent,
    MatStep,
    MatStepLabel,
    FixedDepositAccountDetailsStepComponent,
    FixedDepositAccountTermsStepComponent,
    FixedDepositAccountSettingsStepComponent,
    FixedDepositAccountInterestRateChartStepComponent,
    FixedDepositAccountChargesStepComponent,
    FixedDepositAccountPreviewStepComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreateFixedDepositAccountComponent {
  private pendingApproval = inject(PendingApprovalService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private dateUtils = inject(Dates);
  private fixedDepositsService = inject(FixedDepositsService);
  private settingsService = inject(SettingsService);
  private cdr = inject(ChangeDetectorRef);

  /** True from Submit until the request fails, so a second click sends nothing. */
  isSubmitting = false;

  /** Fixed Deposits Account Details Step */
  @ViewChild(FixedDepositAccountDetailsStepComponent, { static: true })
  fixedDepositsAccountDetailsStep: FixedDepositAccountDetailsStepComponent;
  /** Fixed Deposits Account Terms Step */
  @ViewChild(FixedDepositAccountTermsStepComponent, { static: true })
  fixedDepositAccountTermsStep: FixedDepositAccountTermsStepComponent;
  /** Fixed Deposits Account Settings Step */
  @ViewChild(FixedDepositAccountSettingsStepComponent, { static: true })
  fixedDepositAccountSettingsStep: FixedDepositAccountSettingsStepComponent;
  /** Fixed Deposits Account Interest Rate Chart Step */
  @ViewChild(FixedDepositAccountInterestRateChartStepComponent, { static: true })
  fixedDepositAccountInterestRateChartStep: FixedDepositAccountInterestRateChartStepComponent;
  /** Fixed Deposits Account Charges Step */
  @ViewChild(FixedDepositAccountChargesStepComponent, { static: true })
  fixedDepositAccountChargesStep: FixedDepositAccountChargesStepComponent;

  /** Fixed Deposits Account Template */
  fixedDepositsAccountTemplate: any;
  /** Fixed Deposit Account Product Template */
  fixedDepositsAccountProductTemplate: any;

  /**
   * Fetches FD account template from `resolve`
   * @param {ActivatedRoute} route Activated Route
   * @param {Router} router Router
   * @param {Dates} dateUtils Date Utils
   * @param {FixedDepositsService} fixedDepositsService Fixed Deposits Service
   * @param {SettingsService} settingsService Settings Service
   */
  constructor() {
    this.route.data.subscribe((data: { fixedDepositsAccountTemplate: any }) => {
      this.fixedDepositsAccountTemplate = data.fixedDepositsAccountTemplate;
    });
  }

  /**
   * Sets fixed deposits account product template.
   * @param {any} $event API response
   */
  setTemplate($event: any) {
    this.fixedDepositsAccountProductTemplate = $event;
  }

  /**
   * Retrieves Fixed Deposit Account Details Form Data
   */
  get fixedDepositAccountDetailsForm() {
    return this.fixedDepositsAccountDetailsStep.fixedDepositAccountDetailsForm;
  }

  /**
   * Retrieves Fixed Deposit Account Terms Form Data
   */
  get fixedDepositAccountTermsForm() {
    return this.fixedDepositAccountTermsStep.fixedDepositAccountTermsForm;
  }

  /**
   * Retrieves Fixed Deposit Account Settings Form Data
   */
  get fixedDepositAccountSettingsForm() {
    return this.fixedDepositAccountSettingsStep.fixedDepositAccountSettingsForm;
  }

  /**
   * Retrieves Fixed Deposit Account Interest Rate Chart Form Data
   */
  get fixedDepositAccountInterestRateChartForm() {
    return this.fixedDepositAccountInterestRateChartStep?.interestRateChartForm;
  }

  /**
   * Checks stepper validity.
   */
  get fixedDepositAccountFormValid() {
    return (
      this.fixedDepositAccountDetailsForm.valid &&
      // The settings belong to the selected product only after its template is loaded
      this.fixedDepositsAccountProductTemplate?.depositProductId ===
        this.fixedDepositAccountDetailsForm.value.productId &&
      this.fixedDepositAccountTermsForm.valid &&
      this.fixedDepositAccountSettingsForm.valid &&
      (!this.fixedDepositAccountInterestRateChartForm || this.fixedDepositAccountInterestRateChartForm.valid)
    );
  }

  /**
   * Creates the fixed deposit account object.
   */
  get fixedDepositAccount() {
    return {
      ...this.fixedDepositsAccountDetailsStep.fixedDepositAccountDetails,
      ...this.fixedDepositAccountTermsStep.fixedDepositAccountTerms,
      ...this.fixedDepositAccountSettingsStep.fixedDepositAccountSettings,
      ...this.fixedDepositAccountInterestRateChartStep?.interestRateChart,
      ...this.fixedDepositAccountChargesStep.fixedDepositAccountCharges
    };
  }

  /**
   * Submits the fixed deposit form and creates a new fixed deposit account
   */
  submit() {
    if (this.isSubmitting) {
      return;
    }
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const monthDayFormat = 'dd MMMM';
    const fixedDepositAccount = {
      ...this.fixedDepositAccount,
      ...depositOwnerPayload(this.fixedDepositsAccountTemplate),
      ...(this.fixedDepositsAccountProductTemplate.accountChart?.id && {
        chartId: this.fixedDepositsAccountProductTemplate.accountChart.id
      }),
      charges: this.fixedDepositAccount.charges.map((charge: any) => ({
        chargeId: charge.id,
        amount: charge.amount,
        dueDate: charge.dueDate && this.dateUtils.formatDate(charge.dueDate, dateFormat),
        feeOnMonthDay: this.dateUtils.formatMonthDay(charge.feeOnMonthDay, monthDayFormat, dateFormat),
        feeInterval: charge.feeInterval
      })),
      submittedOnDate: this.dateUtils.formatDate(this.fixedDepositAccount.submittedOnDate, dateFormat),
      dateFormat,
      monthDayFormat,
      locale
    };
    this.isSubmitting = true;
    this.fixedDepositsService.createFixedDepositAccount(fixedDepositAccount).subscribe({
      next: (response: any) => {
        if (this.pendingApproval.handle(response, ['../../'], { relativeTo: this.route })) {
          return;
        }
        this.router.navigate(
          [
            '../',
            response.resourceId
          ],
          { relativeTo: this.route }
        );
      },
      error: () => {
        // The request failed, so the officer can fix it and send it again.
        this.isSubmitting = false;
        this.cdr.markForCheck();
      }
    });
  }
}
