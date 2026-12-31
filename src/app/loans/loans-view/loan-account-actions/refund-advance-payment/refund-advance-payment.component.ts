/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { UntypedFormControl, UntypedFormGroup, Validators } from '@angular/forms';
import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { MatRadioButton, MatRadioGroup } from '@angular/material/radio';
import { TranslateService } from '@ngx-translate/core';

/** rxjs Imports */
import { Observable } from 'rxjs';

/** Environment Configuration */
import { environment } from '../../../../../environments/environment';

/** Custom Services, Components and Models */
import { AccountTransfersService } from 'app/account-transfers/account-transfers.service';
import { newIdempotencyKey } from 'app/clients/clients-view/economic-activity/economic-activity-write';
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import {
  AdvanceRefundData,
  AdvanceRefundLoan,
  AdvanceRefundMethod,
  AdvanceRefundSavingsAccount,
  REFUND_BY_CASH_PERMISSION,
  REFUND_BY_TRANSFER_PERMISSION
} from 'app/loans/models/loan-advance-refund.model';
import { InputAmountComponent } from 'app/shared/input-amount/input-amount.component';
import { Currency } from 'app/shared/models/general.model';
import { NumberRange, withinRangeValidator } from 'app/shared/validators/within-range.validator';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { LoanAccountActionsBaseComponent } from '../loan-account-actions-base.component';
import { earliestRefundDate, refundTargetAccounts, refundableAdvance } from './advance-refund';

/** Fineract account type ids of an account transfer. */
const LOAN_ACCOUNT_TYPE = 1;
const SAVINGS_ACCOUNT_TYPE = 2;

/** Longest description Fineract stores for an account transfer. */
const TRANSFER_DESCRIPTION_MAX_LENGTH = 200;

/** Answers that leave open whether Fineract posted the refund: timeout, still processing, too early. */
const UNKNOWN_OUTCOME_STATUSES: ReadonlySet<number> = new Set([
  408,
  409,
  425
]);

/**
 * Gives back money a client paid ahead of schedule on an active loan, as cash or into one of the
 * client's savings accounts.
 */
@Component({
  selector: 'mifosx-refund-advance-payment',
  templateUrl: './refund-advance-payment.component.html',
  styleUrls: ['./refund-advance-payment.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    InputAmountComponent,
    CdkTextareaAutosize,
    MatRadioGroup,
    MatRadioButton
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RefundAdvancePaymentComponent extends LoanAccountActionsBaseComponent implements OnInit {
  private accountTransfersService = inject(AccountTransfersService);
  private alertService = inject(AlertService);
  private authenticationService = inject(AuthenticationService);
  private translateService = inject(TranslateService);
  private dateUtils = inject(Dates);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  readonly noteMaxLength = TRANSFER_DESCRIPTION_MAX_LENGTH;

  loan: AdvanceRefundLoan | null = null;
  currency: Currency | null = null;
  /** Highest amount that can be refunded. */
  refundable = 0;
  /** Ways to pay the refund that this user may use on this loan. */
  methods: AdvanceRefundMethod[] = [];
  /** Accounts the refund can be paid into. */
  savingsAccounts: AdvanceRefundSavingsAccount[] = [];
  /** Whether the accounts request failed, as opposed to returning no usable account. */
  savingsAccountsUnavailable = false;
  minDate: Date | null = null;
  maxDate = new Date();
  isSubmitting = false;
  /** A refund whose outcome is unknown; sending the identical refund again reuses its Idempotency-Key. */
  private refundAttempt: { body: string; key: string } | null = null;

  /** The amount. Its range is read when it is validated, so it always matches `refundable`. */
  amountControl = new UntypedFormControl('', [
    Validators.required,
    withinRangeValidator(() => this.allowedRange)
  ]);
  form = new UntypedFormGroup({
    method: new UntypedFormControl(null, Validators.required),
    toAccountId: new UntypedFormControl(null),
    transactionDate: new UntypedFormControl(null, Validators.required),
    transactionAmount: this.amountControl,
    externalId: new UntypedFormControl(''),
    note: new UntypedFormControl('')
  });

  /** Amounts Fineract accepts: more than zero, and no more than was paid in advance. */
  get allowedRange(): NumberRange {
    return { min: Math.pow(10, -(this.currency?.decimalPlaces ?? 2)), max: this.refundable };
  }

  get isTransfer(): boolean {
    return this.form.value.method === 'transfer';
  }

  get requiredPermission(): string {
    return this.isTransfer ? REFUND_BY_TRANSFER_PERMISSION : REFUND_BY_CASH_PERMISSION;
  }

  /** Digits shown for amounts of the loan currency. */
  get amountDigits(): string {
    const decimals = this.currency?.decimalPlaces ?? 2;
    return `1.${decimals}-${decimals}`;
  }

  /**
   * What is outstanding after the refund, while the amount is valid. Not shown for a loan that
   * recalculates interest: the refund changes its interest too, which only Fineract can work out.
   */
  get outstandingAfterRefund(): number | null {
    const outstanding = this.loan?.summary?.totalOutstanding;
    if (outstanding == null || this.amountControl.invalid || this.loan.isInterestRecalculationEnabled) {
      return null;
    }
    return outstanding + Number(this.amountControl.value);
  }

  ngOnInit(): void {
    this.maxDate = this.settingsService.businessDate;
    const data: AdvanceRefundData | undefined = this.dataObject;
    this.loan = data?.loan ?? null;
    if (!this.loan) {
      return;
    }
    this.currency = this.loan.currency ?? null;
    this.refundable = refundableAdvance(this.loan);
    this.minDate = earliestRefundDate(this.loan, (value) => this.dateUtils.parseDate(value));
    this.savingsAccountsUnavailable = data.savingsAccounts == null;
    this.savingsAccounts = refundTargetAccounts(data.savingsAccounts, this.currency?.code);
    this.methods = this.availableMethods();

    this.form.controls.method.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((method: AdvanceRefundMethod) => this.applyMethod(method));
    this.form.patchValue({
      method: this.methods[0] ?? null,
      transactionDate: this.settingsService.businessDate,
      transactionAmount: this.refundable || ''
    });
  }

  /** Fineract transfers a refund only for a loan of a client, so a group loan is refunded as cash. */
  private availableMethods(): AdvanceRefundMethod[] {
    const methods: AdvanceRefundMethod[] = [];
    if (this.hasPermission(REFUND_BY_CASH_PERMISSION)) {
      methods.push('cash');
    }
    if (this.loan.clientId != null && this.hasPermission(REFUND_BY_TRANSFER_PERMISSION)) {
      methods.push('transfer');
    }
    return methods;
  }

  /** Same rule as the `mifosxHasPermission` directive, which cannot tell which option to preselect. */
  private hasPermission(permission: string): boolean {
    if (!environment.productionModeEnableRBAC) {
      return true;
    }
    const permissions: string[] = this.authenticationService.getCredentials()?.permissions ?? [];
    return permissions.includes('ALL_FUNCTIONS') || permissions.includes(permission);
  }

  /** The savings account is needed only for a transfer, whose description is limited in length. */
  private applyMethod(method: AdvanceRefundMethod): void {
    const { toAccountId, note } = this.form.controls;
    if (method === 'transfer') {
      toAccountId.setValidators(Validators.required);
      toAccountId.setValue(this.savingsAccounts.length === 1 ? this.savingsAccounts[0].id : null);
      note.setValidators(Validators.maxLength(TRANSFER_DESCRIPTION_MAX_LENGTH));
    } else {
      toAccountId.clearValidators();
      toAccountId.setValue(null);
      note.clearValidators();
    }
    toAccountId.updateValueAndValidity();
    note.updateValueAndValidity();
    if (note.invalid) {
      // Switching the method can make a note too long that was fine before: show why Submit is disabled.
      note.markAsTouched();
    }
  }

  submit(): void {
    if (!this.loan || !this.refundable || this.form.invalid || this.isSubmitting) {
      return;
    }
    this.isSubmitting = true;

    // Bound to the page, so a slow answer does not move the user back to this loan after they left.
    this.sendRefund()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          if (!this.pendingApproval.handle(response)) {
            this.alertService.alert({
              type: 'Success',
              message: this.translateService.instant('labels.messages.Advance payment refunded')
            });
          }
          this.gotoLoanView('transactions');
        },
        error: (error: unknown) => {
          // The error interceptor already shows Fineract's message.
          if (!this.isOutcomeUnknown(error)) {
            this.refundAttempt = null;
          }
          this.isSubmitting = false;
          this.cdr.markForCheck();
        }
      });
  }

  /** Whether the refund may have been posted although no answer says so, e.g. after a lost connection. */
  private isOutcomeUnknown(error: unknown): boolean {
    const status = error instanceof HttpErrorResponse ? error.status : 0;
    return status === 0 || status >= 500 || UNKNOWN_OUTCOME_STATUSES.has(status);
  }

  /**
   * Key that lets Fineract recognise a refund it already received, so a retry after a lost answer
   * returns the first result instead of refunding twice.
   */
  private idempotencyKey(refund: object): string {
    const body = JSON.stringify(refund);
    if (this.refundAttempt?.body !== body) {
      this.refundAttempt = { body, key: newIdempotencyKey() };
    }
    return this.refundAttempt.key;
  }

  private sendRefund(): Observable<any> {
    const { toAccountId, transactionDate, transactionAmount, externalId, note } = this.form.value;
    const dateFormat = this.settingsService.dateFormat;
    const locale = this.settingsService.language.code;
    const date = this.dateUtils.formatDate(transactionDate, dateFormat);
    const amount = Number(transactionAmount);
    const noteText = (note ?? '').trim();

    if (!this.isTransfer) {
      const cashRefund = {
        transactionDate: date,
        transactionAmount: amount,
        ...(externalId ? { externalId } : {}),
        ...(noteText ? { note: noteText } : {}),
        dateFormat,
        locale
      };
      return this.loanService.submitLoanActionButton(
        this.loanId,
        cashRefund,
        'refundByCash',
        this.idempotencyKey(cashRefund)
      );
    }
    const transferRefund = {
      fromOfficeId: this.loan.clientOfficeId,
      fromClientId: this.loan.clientId,
      fromAccountType: LOAN_ACCOUNT_TYPE,
      fromAccountId: this.loan.id,
      toOfficeId: this.loan.clientOfficeId,
      toClientId: this.loan.clientId,
      toAccountType: SAVINGS_ACCOUNT_TYPE,
      toAccountId,
      transferDate: date,
      transferAmount: amount,
      // Fineract requires a description for every account transfer.
      transferDescription: noteText || this.translateService.instant('labels.text.Refund of an advance payment'),
      dateFormat,
      locale
    };
    return this.accountTransfersService.refundLoanByTransfer(transferRefund, this.idempotencyKey(transferRefund));
  }
}
