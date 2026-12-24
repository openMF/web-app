/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup, FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Dates } from 'app/core/utils/dates';

/** Custom Services */
import { SavingsService } from 'app/savings/savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ChargeAppliesToCode } from 'app/products/charges/models/charge.model';

/**
 * Apply Annual Fees Component
 */
@Component({
  selector: 'mifosx-apply-annual-fees-savings-account',
  templateUrl: './apply-annual-fees-savings-account.component.html',
  styleUrls: ['./apply-annual-fees-savings-account.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ApplyAnnualFeesSavingsAccountComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private savingsService = inject(SavingsService);
  private dateUtils = inject(Dates);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private settingsService = inject(SettingsService);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);
  private pendingApproval = inject(PendingApprovalService);

  /** Minimum date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum date allowed. */
  maxDate = new Date();
  /** Apply annual fees form. */
  applyAnnualFeesForm: FormGroup;
  /** Savings Account Id */
  accountId: any;
  /** Annual Fees charge Id */
  chargeId: any;
  /** Savings Account Data */
  savingsAccountData: any;
  /** Whether the submission request is in flight. */
  isSubmitting = false;

  /**
   * @param {FormBuilder} formBuilder Form Builder
   * @param {SavingsService} savingsService Savings Service
   * @param {Dates} dateUtils Date Utils
   * @param {ActivatedRoute} route Activated Route
   * @param {Router} router Router
   * @param {SettingsService} settingsService Setting service
   */
  constructor() {
    this.accountId = this.route.snapshot.params['savingAccountId'];
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { savingsAccountActionData: any }) => {
      this.savingsAccountData = data.savingsAccountActionData;
    });
  }

  /**
   * Creates the apply annual fees form.
   */
  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.createApplyAnnualFeesForm();
    this.applyCharge();
  }

  /**
   * Creates the apply annual fees form.
   */
  createApplyAnnualFeesForm() {
    this.applyAnnualFeesForm = this.formBuilder.group({
      dueDate: [
        '',
        Validators.required
      ],
      amount: ['']
    });
  }

  /**
   * Retireves apply annual fees charge for ID and amount.
   */
  applyCharge() {
    const charges: any[] = this.savingsAccountData?.charges ?? [];
    const annualFee = charges.find(
      (charge: any) => charge.chargeTimeType?.code === ChargeAppliesToCode.ChargeTimeTypeAnnualFee
    );
    if (annualFee) {
      this.chargeId = annualFee.id;
      this.applyAnnualFeesForm.get('amount').patchValue(annualFee.amount);
    }
  }

  /**
   * Submits the form and applies the annual fees,
   * if successful redirects to the saving account.
   */
  submit() {
    if (this.applyAnnualFeesForm.invalid || this.isSubmitting || !this.chargeId) {
      return;
    }
    this.isSubmitting = true;
    this.cdr.markForCheck();

    const applyAnnualFeesFormData = this.applyAnnualFeesForm.value;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const prevApprovedOnDate: Date = this.applyAnnualFeesForm.value.dueDate;
    if (applyAnnualFeesFormData.dueDate instanceof Date) {
      applyAnnualFeesFormData.dueDate = this.dateUtils.formatDate(prevApprovedOnDate, dateFormat);
    }
    const data = {
      ...applyAnnualFeesFormData,
      dateFormat,
      locale
    };
    this.savingsService
      .executeSavingsAccountChargesCommand(this.accountId, 'paycharge', data, this.chargeId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response: any) => {
          this.pendingApproval.handle(response);
          this.router.navigate(['../../'], { relativeTo: this.route });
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
