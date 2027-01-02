/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { ChangeDetectionStrategy, Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';

/** Custom Services */
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { LoansService } from 'app/loans/loans.service';
import { SettingsService } from 'app/settings/settings.service';

/** Custom Dialogs */
import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';
import { DeleteDialogComponent } from 'app/shared/delete-dialog/delete-dialog.component';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';

/** Custom Models */
import { FormfieldBase } from 'app/shared/form-dialog/formfield/model/formfield-base';
import { loanChargeAmountField } from '../loan-charge-amount-field';
import { DatepickerBase } from 'app/shared/form-dialog/formfield/model/datepicker-base';
import { Dates } from 'app/core/utils/dates';
import { TranslateService } from '@ngx-translate/core';
import { NgClass } from '@angular/common';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { DateFormatPipe } from '../../../pipes/date-format.pipe';
import { FormatNumberPipe } from '../../../pipes/format-number.pipe';
import { ChargeAmortizationDetailsComponent } from 'app/products/charges/charge-amortization-details/charge-amortization-details.component';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { REFUND_LOAN_CHARGE_PERMISSION } from 'app/loans/models/loan-charge-refund.model';
import { hasChargeAmortization } from 'app/loans/models/loan-charge-amortization.model';
import { isAmortizedCharge } from 'app/products/charges/models/charge-amortization';
import { chargeRefundOptions, loanAllowsChargeRefund } from '../loan-account-actions/refund-loan-charge/charge-refund';
import { LoanAccountTabBaseComponent } from '../loan-account-tab-base.component';

/**
 * View Charge Component.
 */
@Component({
  selector: 'mifosx-view-charge',
  templateUrl: './view-charge.component.html',
  styleUrls: ['./view-charge.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    FaIconComponent,
    NgClass,
    ChargeAmortizationDetailsComponent,
    DateFormatPipe,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ViewChargeComponent extends LoanAccountTabBaseComponent {
  private readonly destroyRef = inject(DestroyRef);
  private loansService = inject(LoansService);
  private route = inject(ActivatedRoute);
  private dateUtils = inject(Dates);
  private translateService = inject(TranslateService);
  private pendingApprovalService = inject(PendingApprovalService);
  dialog = inject(MatDialog);
  private settingsService = inject(SettingsService);

  /** Charge data. */
  chargeData: any;
  /** Loans Account Data */
  loansAccountData: any;
  allowPayCharge = true;
  allowWaive = true;
  /** Whether part of what was paid on the charge can still be refunded. */
  allowRefund = false;
  /** Whether the loan has an amortization schedule this charge can be part of. */
  showAmortizationSchedule = false;
  readonly refundPermission = REFUND_LOAN_CHARGE_PERMISSION;

  /**
   * Retrieves the Charge data from `resolve`.
   * @param {LoansService} loansService Loans Service
   * @param {ActivatedRoute} route Activated Route.
   * @param {Router} router Router for navigation.
   * @param {MatDialog} dialog Dialog reference.
   * @param {Dates} dateUtils Date Utils.
   * @param {SettingsService} settingsService Settings Service
   */
  constructor() {
    super();
    this.route.data
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((data: { loansAccountCharge: any; loanDetailsData: any }) => {
        this.chargeData = data.loansAccountCharge;
        this.allowPayCharge = this.chargeData.chargePayable && !this.chargeData.paid;
        // Working Capital loans do not support the waive charge command.
        this.allowWaive = !this.chargeData.chargeTimeType.waived && !this.loanProductService.isWorkingCapital;
        this.loansAccountData = data.loanDetailsData;
        this.showAmortizationSchedule =
          !this.loanProductService.isWorkingCapital &&
          isAmortizedCharge(this.chargeData) &&
          hasChargeAmortization(this.loansAccountData);
        // Working Capital loans have no charge refund command.
        this.allowRefund =
          !this.loanProductService.isWorkingCapital &&
          loanAllowsChargeRefund(this.loansAccountData) &&
          chargeRefundOptions(this.chargeData, this.loansAccountData).refundable > 0;
      });
  }

  /**
   * Pays the charge.
   */
  payCharge() {
    const formfields: FormfieldBase[] = [
      new DatepickerBase({
        controlName: 'transactionDate',
        label: 'Payment Date',
        value: '',
        type: 'date',
        required: true
      })
    ];
    const data = {
      title: `Pay Charge ${this.chargeData.id}`,
      layout: { addButtonText: 'Confirm' },
      formfields: formfields
    };
    const payChargeDialogRef = this.dialog.open(FormDialogComponent, { data });
    payChargeDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.data) {
        const locale = this.settingsService.language.code;
        const dateFormat = this.settingsService.dateFormat;
        const prevTransactionDate: Date = response.data.value.transactionDate;
        const dataObject = {
          transactionDate: this.dateUtils.formatDate(prevTransactionDate, dateFormat),
          dateFormat,
          locale
        };
        this.loansService
          .executeLoansAccountChargesCommand(
            this.loanProductService.loanAccountPath,
            this.chargeData.loanId,
            'pay',
            dataObject,
            this.chargeData.id
          )
          .subscribe((result: unknown) => this.finishRequest(result));
      }
    });
  }

  /**
   * Waive's the charge
   */
  waiveCharge() {
    const waiveChargeDialogRef = this.dialog.open(ConfirmationDialogComponent, {
      data: {
        heading: this.translateService.instant('labels.heading.Waive Charge'),
        dialogContext: `${this.translateService.instant(
          'labels.dialogContext.Are you sure you want to waive charge with id:'
        )} ${this.chargeData.id}`,
        type: 'Basic'
      }
    });
    waiveChargeDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.confirm) {
        this.loansService
          .executeLoansAccountChargesCommand(
            this.loanProductService.loanAccountPath,
            this.chargeData.loanId,
            'waive',
            {},
            this.chargeData.id
          )
          .subscribe((result: unknown) => this.finishRequest(result));
      }
    });
  }

  /**
   * Edits the charge
   */
  editCharge() {
    const formfields: FormfieldBase[] = [
      loanChargeAmountField(this.chargeData, this.translateService),
      new DatepickerBase({
        controlName: 'dueDate',
        label: 'Due Date',
        value: this.dateUtils.parseDate(this.chargeData.dueDate),
        type: 'date',
        maxDate: this.settingsService.maxAllowedDate,
        required: true
      })
    ];
    const data = {
      title: 'Edit Charge',
      layout: { addButtonText: 'Confirm' },
      formfields: formfields
    };
    const editChargeDialogRef = this.dialog.open(FormDialogComponent, { data });
    editChargeDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.data) {
        const locale = this.settingsService.language.code;
        const dateFormat = this.settingsService.dateFormat;
        const dueDate = this.dateUtils.formatDate(response.data.value.dueDate, dateFormat);
        const amount = response.data.value.amount;
        const dataObject = {
          amount,
          dueDate,
          dateFormat,
          locale
        };
        this.loansService
          .editLoansAccountCharge(
            this.loanProductService.loanAccountPath,
            this.loansAccountData.id,
            dataObject,
            this.chargeData.id
          )
          .subscribe((result: unknown) => this.finishRequest(result));
      }
    });
  }

  /**
   * Deletes the charge
   */
  deleteCharge() {
    const deleteChargeDialogRef = this.dialog.open(DeleteDialogComponent, {
      data: { deleteContext: `charge id:${this.chargeData.id}` }
    });
    deleteChargeDialogRef.afterClosed().subscribe((response: any) => {
      if (response?.delete) {
        this.loansService
          .deleteLoansAccountCharge(
            this.loanProductService.loanAccountPath,
            this.loansAccountData.id,
            this.chargeData.id
          )
          .subscribe((result: unknown) => this.finishRequest(result));
      }
    });
  }

  /** Shows the changed charge, unless a checker has to approve the change first. */
  private finishRequest(result: unknown): void {
    if (!this.pendingApprovalService.handle(result)) {
      this.reload();
    }
  }

  loanChargeColor(): string {
    return this.chargeData.paid ? 'paid' : 'not-paid';
  }

  adjustmentCharge(): void {
    this.openChargeForm('adjustment');
  }

  refundCharge(): void {
    this.openChargeForm('refund');
  }

  private openChargeForm(path: 'adjustment' | 'refund'): void {
    this.router.navigate([path], {
      queryParams: {
        productType: this.loanProductService.productType.value
      },
      relativeTo: this.route
    });
  }
}
