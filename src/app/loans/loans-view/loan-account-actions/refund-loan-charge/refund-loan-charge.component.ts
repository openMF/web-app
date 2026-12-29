/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { HttpErrorResponse } from '@angular/common/http';
import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { UntypedFormControl, UntypedFormGroup, Validators } from '@angular/forms';
import { TranslateService } from '@ngx-translate/core';

/** Custom Services, Components and Models */
import { newIdempotencyKey } from 'app/clients/clients-view/economic-activity/economic-activity-write';
import { AlertService } from 'app/core/alert/alert.service';
import {
  ChargeRefundLoan,
  ChargeRefundOptions,
  REFUND_LOAN_CHARGE_PERMISSION,
  RefundableInstallment,
  RefundableLoanCharge
} from 'app/loans/models/loan-charge-refund.model';
import { OrganizationService } from 'app/organization/organization.service';
import { InputAmountComponent } from 'app/shared/input-amount/input-amount.component';
import { Currency } from 'app/shared/models/general.model';
import { NumberRange, withinRangeValidator } from 'app/shared/validators/within-range.validator';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { LoanAccountActionsBaseComponent } from '../loan-account-actions-base.component';
import { chargeRefundOptions, loanAllowsChargeRefund } from './charge-refund';

/** Answers that leave open whether the refund was posted: timeout, still processing, too early. */
const UNKNOWN_OUTCOME_STATUSES: ReadonlySet<number> = new Set([
  408,
  409,
  425
]);

/**
 * Refunds a fee or penalty the client already paid. The amount is credited to the loan.
 */
@Component({
  selector: 'mifosx-refund-loan-charge',
  templateUrl: './refund-loan-charge.component.html',
  styleUrls: ['./refund-loan-charge.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    InputAmountComponent,
    CdkTextareaAutosize
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RefundLoanChargeComponent extends LoanAccountActionsBaseComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private alertService = inject(AlertService);
  private organizationService = inject(OrganizationService);
  private translateService = inject(TranslateService);
  private cdr = inject(ChangeDetectorRef);

  readonly permission = REFUND_LOAN_CHARGE_PERMISSION;

  charge: RefundableLoanCharge;
  currency: Currency;
  options: ChargeRefundOptions = { refundable: 0, refunded: 0, installments: null };
  /** The refund is always booked on the business date. */
  refundDate: Date;
  paymentTypes: { id: number; name: string }[] = [];
  isSubmitting = false;
  /** A refund whose outcome is unknown; sending the identical refund again reuses its Idempotency-Key. */
  private refundAttempt: { body: string; key: string } | null = null;

  /** The amount. Its range is read when it is validated, so it always matches the picked installment. */
  amountControl = new UntypedFormControl('', [
    Validators.required,
    withinRangeValidator(() => this.allowedRange)
  ]);
  form = new UntypedFormGroup({
    installment: new UntypedFormControl(null),
    transactionAmount: this.amountControl,
    paymentTypeId: new UntypedFormControl(''),
    externalId: new UntypedFormControl(''),
    note: new UntypedFormControl('')
  });

  /** Highest amount that can be refunded for the picked installment, or for the whole charge. */
  get refundable(): number {
    if (!this.options.installments) {
      return this.options.refundable;
    }
    // The validator of the amount runs once before the form exists.
    const installment: RefundableInstallment | null = this.form?.controls.installment.value;
    return installment?.refundable ?? 0;
  }

  get allowedRange(): NumberRange {
    return { min: Math.pow(10, -(this.currency?.decimalPlaces ?? 2)), max: this.refundable };
  }

  /** Whether anything of the charge can be refunded. */
  get canRefund(): boolean {
    return this.options.installments ? this.options.installments.length > 0 : this.options.refundable > 0;
  }

  /** Digits shown for amounts of the loan currency. */
  get amountDigits(): string {
    const decimals = this.currency?.decimalPlaces ?? 2;
    return `1.${decimals}-${decimals}`;
  }

  ngOnInit(): void {
    this.refundDate = this.settingsService.businessDate;
    const { loansAccountCharge, loanDetailsData } = this.route.snapshot.data;
    this.charge = loansAccountCharge;
    this.currency = loanDetailsData?.currency;
    if (loanAllowsChargeRefund(loanDetailsData)) {
      this.options = chargeRefundOptions(this.charge, loanDetailsData as ChargeRefundLoan);
    }
    if (!this.canRefund) {
      return;
    }

    const { installment } = this.form.controls;
    if (this.options.installments) {
      installment.setValidators(Validators.required);
      installment.valueChanges
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(() => this.amountControl.setValue(this.refundable || ''));
      installment.setValue(this.options.installments.length === 1 ? this.options.installments[0] : null);
    } else {
      this.amountControl.setValue(this.refundable);
    }

    this.organizationService
      .getPaymentTypes()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((paymentTypes: { id: number; name: string }[]) => {
        this.paymentTypes = paymentTypes;
        this.cdr.markForCheck();
      });
  }

  submit(): void {
    if (!this.canRefund || this.form.invalid || this.isSubmitting) {
      return;
    }
    this.isSubmitting = true;
    const { installment, transactionAmount, paymentTypeId, externalId, note } = this.form.value;
    const noteText = (note ?? '').trim();
    const refund = {
      loanChargeId: this.charge.id,
      ...(installment ? { installmentNumber: installment.installmentNumber } : {}),
      // A number is read as it is; text would be read with the user's locale, so "2.5" becomes 25 in German.
      transactionAmount: Number(transactionAmount),
      ...(paymentTypeId ? { paymentTypeId } : {}),
      ...(externalId ? { externalId } : {}),
      ...(noteText ? { note: noteText } : {}),
      locale: this.settingsService.language.code
    };

    // Bound to the page, so a slow answer does not move the user back to this loan after they left.
    this.loanService
      .submitLoanActionButton(this.loanId, refund, 'chargeRefund', this.idempotencyKey(refund))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response: unknown) => {
          if (!this.pendingApproval.handle(response)) {
            this.alertService.alert({
              type: 'Success',
              message: this.translateService.instant('labels.messages.Charge refunded')
            });
          }
          this.gotoLoanView('transactions');
        },
        error: (error: unknown) => {
          // The error interceptor already shows the message of the server.
          if (!this.isOutcomeUnknown(error)) {
            this.refundAttempt = null;
          }
          this.isSubmitting = false;
          this.cdr.markForCheck();
        }
      });
  }

  cancel(): void {
    this.gotoLoanView('charges');
  }

  /** Whether the refund may have been posted although no answer says so, e.g. after a lost connection. */
  private isOutcomeUnknown(error: unknown): boolean {
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    return status === 0 || status >= 500 || UNKNOWN_OUTCOME_STATUSES.has(status);
  }

  /** Key that lets the server recognise a refund it already received, so a retry does not refund twice. */
  private idempotencyKey(refund: object): string {
    const body = JSON.stringify(refund);
    if (this.refundAttempt?.body !== body) {
      this.refundAttempt = { body, key: newIdempotencyKey() };
    }
    return this.refundAttempt.key;
  }
}
