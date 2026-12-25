/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  Input,
  OnInit,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { UntypedFormControl, UntypedFormGroup, Validators } from '@angular/forms';
import {
  MatCell,
  MatCellDef,
  MatColumnDef,
  MatHeaderCell,
  MatHeaderCellDef,
  MatHeaderRow,
  MatHeaderRowDef,
  MatRow,
  MatRowDef,
  MatTable
} from '@angular/material/table';
import { TranslateService } from '@ngx-translate/core';

/** Custom Services, Components and Models */
import { AlertService } from 'app/core/alert/alert.service';
import { DatetimeFormatPipe } from 'app/pipes/datetime-format.pipe';
import { InputAmountComponent } from 'app/shared/input-amount/input-amount.component';
import { Currency } from 'app/shared/models/general.model';
import { NumberRange, withinRangeValidator } from 'app/shared/validators/within-range.validator';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import {
  LoanAmountLimits,
  LoanAmountLimitsLoan,
  LoanAmountLimitsProduct,
  LoanAmountModification,
  LoanApprovedAmountHistory
} from 'app/loans/models/loan-approved-amount.model';
import { LoanAccountActionsBaseComponent } from '../loan-account-actions-base.component';
import { computeLoanAmountLimits, roundAmount } from './loan-amount-limits';

/** Data the action resolver loads for this page. */
export interface ModifyLoanAmountData {
  loan: LoanAmountLimitsLoan & { currency?: Currency };
  product: LoanAmountLimitsProduct | null;
  /**
   * Whether the product could not be read. The limits then fall back to the applied amount as the
   * maximum, which may be lower than what the product allows.
   */
  productUnavailable?: boolean;
  /** `null` when the history could not be read, so the page does not claim it is empty. */
  history: LoanApprovedAmountHistory[] | null;
}

/**
 * Changes the approved amount, or the amount still available to disburse, of an approved or
 * active loan, and lists the earlier changes of its approved amount.
 */
@Component({
  selector: 'mifosx-modify-loan-amount',
  templateUrl: './modify-loan-amount.component.html',
  styleUrls: ['./modify-loan-amount.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    InputAmountComponent,
    DatetimeFormatPipe,
    MatTable,
    MatColumnDef,
    MatHeaderCellDef,
    MatHeaderCell,
    MatCellDef,
    MatCell,
    MatHeaderRowDef,
    MatHeaderRow,
    MatRowDef,
    MatRow
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ModifyLoanAmountComponent extends LoanAccountActionsBaseComponent implements OnInit {
  private alertService = inject(AlertService);
  private translateService = inject(TranslateService);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  /**
   * Which amount this page changes. Set by the parent for each action, so moving between the two
   * action URLs creates a new page in the right mode instead of keeping the previous one.
   */
  @Input() modification: LoanAmountModification = 'approvedAmount';
  /** Current amounts of the loan and the limits of the new amount. */
  limits: LoanAmountLimits | null = null;
  /** Currency of the loan. */
  currency: Currency | null = null;
  /** Earlier changes of the approved amount, newest first. */
  history: LoanApprovedAmountHistory[] = [];
  /** Whether the history request failed, as opposed to returning no changes. */
  historyUnavailable = false;
  /** Whether the product could not be read, so the limits are a conservative guess. */
  limitsUnavailable = false;
  readonly historyColumns = [
    'dateOfChange',
    'oldApprovedAmount',
    'newApprovedAmount'
  ];

  /** The new amount. Its range is read when it is validated, so it always matches `limits`. */
  amountControl = new UntypedFormControl('', [
    Validators.required,
    withinRangeValidator(() => this.allowedRange)
  ]);
  /** Form of the page, so submitting it runs `submit()` instead of reloading the page. */
  form = new UntypedFormGroup({ amount: this.amountControl });
  /** Approved amount and available disbursement amount after the change, while the amount is valid. */
  preview: { approvedAmount: number; availableDisbursementAmount: number } | null = null;
  isSubmitting = false;

  get isApprovedAmount(): boolean {
    return this.modification === 'approvedAmount';
  }

  /** Amounts Fineract accepts for the field. */
  get allowedRange(): NumberRange | null {
    if (!this.limits) {
      return null;
    }
    return this.isApprovedAmount
      ? { min: this.limits.minApprovedAmount, max: this.limits.maxApprovedAmount }
      : { min: this.limits.minAvailableDisbursementAmount, max: this.limits.maxAvailableDisbursementAmount };
  }

  /** Whether no new amount fits the limits, so the field cannot be submitted at all. */
  get hasNoValidAmount(): boolean {
    const range = this.allowedRange;
    return range != null && range.min != null && range.max != null && range.min > range.max;
  }

  /** Decimal places of the loan currency. */
  private get decimals(): number {
    return this.currency?.decimalPlaces ?? 2;
  }

  /** Digits shown for amounts of the loan currency. */
  get amountDigits(): string {
    return `1.${this.decimals}-${this.decimals}`;
  }

  /** The entered amount rounded to the currency's decimals, as it is shown and sent; `NaN` when it is not a number. */
  private get enteredAmount(): number {
    const value = Number(this.amountControl.value);
    return Number.isFinite(value) ? roundAmount(value, this.decimals) : NaN;
  }

  ngOnInit(): void {
    const data: ModifyLoanAmountData | undefined = this.dataObject;
    if (data?.loan) {
      this.limits = computeLoanAmountLimits(data.loan, data.product ?? null);
      this.currency = data.loan.currency ?? null;
    }
    this.historyUnavailable = data?.loan != null && data.history == null;
    this.limitsUnavailable = data?.loan != null && data.productUnavailable === true;
    this.history = [...(data?.history ?? [])].reverse();

    if (this.limits) {
      this.amountControl.setValue(
        this.isApprovedAmount ? this.limits.approvedAmount : this.limits.availableDisbursementAmount
      );
    }
    this.amountControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.updatePreview());
    this.updatePreview();
  }

  /** Shows what the approved and available amounts become, as Fineract moves them together. */
  private updatePreview(): void {
    const value = this.enteredAmount;
    if (!this.limits || this.amountControl.invalid || !Number.isFinite(value)) {
      this.preview = null;
      return;
    }
    const committed = this.limits.disbursedAmount + this.limits.expectedTrancheAmount;
    this.preview = this.isApprovedAmount
      ? {
          approvedAmount: value,
          availableDisbursementAmount: Math.max(0, roundAmount(value - committed, this.decimals))
        }
      : { approvedAmount: roundAmount(committed + value, this.decimals), availableDisbursementAmount: value };
  }

  /** Whether the entered amount is the current one, so there is nothing to change. */
  get isUnchanged(): boolean {
    if (!this.limits) {
      return true;
    }
    const current = this.isApprovedAmount ? this.limits.approvedAmount : this.limits.availableDisbursementAmount;
    return this.enteredAmount === current;
  }

  submit(): void {
    if (this.amountControl.invalid || this.isSubmitting || this.isUnchanged) {
      return;
    }
    this.isSubmitting = true;
    const amount = this.enteredAmount;
    const locale = this.settingsService.language.code;
    const request = this.isApprovedAmount
      ? this.loanService.modifyLoanApprovedAmount(this.loanId, amount, locale)
      : this.loanService.modifyLoanAvailableDisbursementAmount(this.loanId, amount, locale);

    // Bound to the page, so a slow answer does not move the user back to this loan after they left.
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (response) => {
        if (!this.pendingApproval.handle(response)) {
          this.alertService.alert({
            type: 'Success',
            message: this.translateService.instant(
              this.isApprovedAmount
                ? 'labels.messages.Approved amount changed'
                : 'labels.messages.Available disbursement amount changed'
            )
          });
        }
        this.gotoLoanDefaultView();
      },
      error: () => {
        // The error interceptor already shows Fineract's message.
        this.isSubmitting = false;
        this.cdr.markForCheck();
      }
    });
  }
}
