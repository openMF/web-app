/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, Component, OnInit, inject, DestroyRef } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators, UntypedFormControl } from '@angular/forms';

/** Custom Services */
import { Dates } from 'app/core/utils/dates';
import { MatCheckbox } from '@angular/material/checkbox';
import { PenaltyManagementService } from 'app/loans/services/penalty-management.service';
import { FormatNumberPipe } from '../../../../pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateService } from '@ngx-translate/core';
import { AlertService } from 'app/core/alert/alert.service';
import { isPendingApproval } from 'app/core/maker-checker/pending-approval.service';
import { RepaymentSchedulePeriod } from 'app/loans/models/loan-account.model';
import { LoanAccountActionsBaseComponent } from '../loan-account-actions-base.component';

@Component({
  selector: 'mifosx-loan-reschedule',
  templateUrl: './loan-reschedule.component.html',
  styleUrls: ['./loan-reschedule.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatCheckbox,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoanRescheduleComponent extends LoanAccountActionsBaseComponent implements OnInit {
  private formBuilder = inject(UntypedFormBuilder);
  private dateUtils = inject(Dates);
  private penaltyManagementService = inject(PenaltyManagementService);
  private destroyRef = inject(DestroyRef);
  private alertService = inject(AlertService);
  private translateService = inject(TranslateService);

  rescheduleLoanForm: UntypedFormGroup;

  /** Minimum Date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum Date allowed. */
  maxDate = new Date();
  codes: any;

  /** Unpaid installments from the repayment schedule */
  unpaidInstallments: RepaymentSchedulePeriod[] = [];

  changeRepaymentDate = new UntypedFormControl(false);
  introduceGracePeriods = new UntypedFormControl(false);
  extendRepaymentPeriod = new UntypedFormControl(false);
  adjustinterestrates = new UntypedFormControl(false);
  waivePenalties = new UntypedFormControl(false);

  /** Penalties list */
  penalties: any[] = [];
  /** Selected penalty IDs */
  selectedPenalties: number[] = [];
  /** Select all penalties checkbox */
  selectAllPenalties = false;

  /**
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {LoansService} systemService Loan Service.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Router} router Router for navigation.
   * @param {SettingsService} settingsService Settings Service
   */
  constructor() {
    super();
  }

  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.codes = this.dataObject.rescheduleReasons;
    this.setRescheduleLoanForm();
    this.loadPenalties();
    this.setupWaivePenaltiesListener();
    this.loadRepaymentSchedule();
  }

  loadRepaymentSchedule() {
    this.loanService.getLoanAccountAssociationDetails(this.loanId).subscribe({
      next: (loanDetails: any) => {
        const periods: RepaymentSchedulePeriod[] = loanDetails?.repaymentSchedule?.periods || [];
        this.unpaidInstallments = periods.filter((period) => period.period != null && !period.complete);
      },
      error: () => {
        this.unpaidInstallments = [];
      }
    });
  }

  setRescheduleLoanForm() {
    this.rescheduleLoanForm = this.formBuilder.group({
      rescheduleFromDate: [
        null,
        Validators.required
      ],
      rescheduleReasonId: [
        '',
        Validators.required
      ],
      submittedOnDate: [
        this.settingsService.businessDate,
        Validators.required
      ],
      rescheduleReasonComment: [''],
      adjustedDueDate: [''],
      graceOnPrincipal: [''],
      graceOnInterest: [''],
      extraTerms: [''],
      newInterestRate: ['']
    });
  }

  /** Convert period dueDate array to a Date object for form binding */
  getInstallmentDueDate(period: RepaymentSchedulePeriod): Date {
    return this.dateUtils.parseDate(period.dueDate);
  }

  /** Returns the currently selected installment matching the form control value */
  get selectedInstallment(): RepaymentSchedulePeriod | null {
    const selectedDate = this.rescheduleLoanForm?.get('rescheduleFromDate')?.value;
    if (!selectedDate || !(selectedDate instanceof Date) || !this.unpaidInstallments.length) {
      return null;
    }
    const selectedTime = selectedDate.getTime();
    return this.unpaidInstallments.find((inst) => this.getInstallmentDueDate(inst).getTime() === selectedTime) ?? null;
  }

  submit() {
    const rescheduleLoanFormData = this.rescheduleLoanForm.value;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const prevRescheduleFromDate = this.rescheduleLoanForm.value.rescheduleFromDate;
    const prevAdjustedDueDate = this.rescheduleLoanForm.value.adjustedDueDate;
    const prevSubmittedOnDate = this.rescheduleLoanForm.value.submittedOnDate;
    if (prevRescheduleFromDate instanceof Date) {
      rescheduleLoanFormData.rescheduleFromDate = this.dateUtils.formatDate(prevRescheduleFromDate, dateFormat);
    }
    if (prevAdjustedDueDate instanceof Date) {
      rescheduleLoanFormData.adjustedDueDate = this.dateUtils.formatDate(prevAdjustedDueDate, dateFormat);
    }
    if (prevSubmittedOnDate instanceof Date) {
      rescheduleLoanFormData.submittedOnDate = this.dateUtils.formatDate(prevSubmittedOnDate, dateFormat);
    }
    // A hidden field keeps what was typed before its box was unchecked, so send it blank like an untouched one.
    // Fineract reads a blank value as not given. Leaving the key out fails when no option is checked.
    if (!this.changeRepaymentDate.value) {
      rescheduleLoanFormData.adjustedDueDate = '';
    }
    if (!this.introduceGracePeriods.value) {
      rescheduleLoanFormData.graceOnPrincipal = '';
      rescheduleLoanFormData.graceOnInterest = '';
    }
    if (!this.extendRepaymentPeriod.value) {
      rescheduleLoanFormData.extraTerms = '';
    }
    if (!this.adjustinterestrates.value) {
      rescheduleLoanFormData.newInterestRate = '';
    }
    // The rate input gives the typed text. Fineract reads text with the user's locale, so in Spanish
    // "12.5" was read as 125. A number is read as it is. "12,5" stays text, which Fineract reads correctly.
    const newInterestRate = rescheduleLoanFormData.newInterestRate;
    if (typeof newInterestRate === 'string' && newInterestRate.trim() !== '' && !isNaN(Number(newInterestRate))) {
      rescheduleLoanFormData.newInterestRate = Number(newInterestRate);
    }
    const data = {
      ...rescheduleLoanFormData,
      dateFormat,
      locale
    };
    data.loanId = this.loanId;

    // The boxes and the loan view stay usable while the request is pending, so keep the values from submit.
    const penaltiesToWaive = this.waivePenalties.value ? this.selectedPenalties : [];
    const loanAccountPath = this.loanProductService.loanAccountPath;
    this.loanService.submitRescheduleData(data).subscribe((response: any) => {
      if (penaltiesToWaive.length === 0) {
        this.gotoLoanDefaultView(response);
        return;
      }
      // A held request has not run, so its penalties must stay until a checker accepts it.
      if (isPendingApproval(response)) {
        this.leaveWithPenaltiesNotWaived();
        return;
      }
      this.penaltyManagementService.waivePenalties(loanAccountPath, this.loanId, penaltiesToWaive).subscribe({
        next: (waivers: any[]) => this.gotoLoanDefaultView(waivers.find(isPendingApproval) ?? response),
        error: () => this.leaveWithPenaltiesNotWaived()
      });
    });
  }

  /** The request already exists, so go back to the loan instead of leaving a form that would send it again. */
  private leaveWithPenaltiesNotWaived() {
    this.alertService.alert({
      type: 'Warning',
      message: this.translateService.instant('labels.text.Reschedule sent but penalties not waived')
    });
    this.gotoLoanDefaultView();
  }

  /**
   * Load penalties for the loan
   * Penalties are charges calculated for installments in the payment schedule.
   * Each penalty charge has a dueDate that corresponds to an installment due date.
   */
  loadPenalties() {
    this.penaltyManagementService.loadPenalties(this.loanId).subscribe({
      next: (penalties: any[]) => {
        this.penalties = penalties;
      },
      error: (error: any) => {
        console.error('Error loading penalties:', error);
        this.penalties = [];
      }
    });
  }

  /**
   * Setup listener for waive penalties checkbox
   * Following the pattern of using valueChanges.subscribe()
   */
  setupWaivePenaltiesListener() {
    this.waivePenalties.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value: boolean) => {
      if (!value) {
        // Reset selections when toggling off
        this.selectedPenalties = [];
        this.selectAllPenalties = false;
      }
    });
  }

  /**
   * Toggle select all penalties
   * Following the toggleSelects() pattern from loans-active-client-members
   */
  toggleSelectAllPenalties() {
    const result = this.penaltyManagementService.toggleSelectAllPenalties(this.selectAllPenalties, this.penalties);
    this.selectAllPenalties = result.selectAllPenalties;
    this.selectedPenalties = result.selectedPenalties;
  }

  /**
   * Toggle individual penalty selection
   * Following the toggleSelect() pattern from loans-active-client-members
   */
  togglePenaltySelection(penaltyId: number) {
    const result = this.penaltyManagementService.togglePenaltySelection(
      penaltyId,
      this.selectedPenalties,
      this.penalties
    );
    this.selectedPenalties = result.selectedPenalties;
    this.selectAllPenalties = result.selectAllPenalties;
  }

  /**
   * Check if penalty is selected
   */
  isPenaltySelected(penaltyId: number): boolean {
    return this.penaltyManagementService.isPenaltySelected(penaltyId, this.selectedPenalties);
  }

  /**
   * Get penalty display key or plain text for translation/output
   * Normalizes common backend values (like MORA / labels.inputs.*) to translation keys
   */
  getPenaltyDisplayKey(penalty: any): string {
    return this.penaltyManagementService.getPenaltyDisplayKey(penalty);
  }
}
