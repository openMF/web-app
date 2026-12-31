/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { viewChild } from '@angular/core';
import { BranchBannerComponent } from 'app/organization/offices/branch-banner.component';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  UntypedFormArray,
  UntypedFormGroup,
  UntypedFormBuilder,
  ValidationErrors,
  Validators,
  UntypedFormControl
} from '@angular/forms';
import { Observable, Subscription, catchError, forkJoin, of, startWith } from 'rxjs';

/** Custom Services */
import { Dates } from 'app/core/utils/dates';
import { Currency } from 'app/shared/models/general.model';
import { InputAmountComponent } from '../../../../shared/input-amount/input-amount.component';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatIconButton } from '@angular/material/button';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { FormatNumberPipe } from '../../../../pipes/format-number.pipe';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { LoanAccountActionsBaseComponent } from '../loan-account-actions-base.component';
import {
  POST_DATED_CHECK_NAME_MAX_LENGTH,
  POST_DATED_CHECK_NUMBER_PATTERN,
  PostDatedCheckInstallment,
  PostDatedCheckRequest,
  notBlankValidator,
  positiveAmountValidator,
  postDatedCheckInstallments
} from 'app/loans/models/post-dated-check.model';

/**
 * Rejects post-dated checks that share an installment or a check number: Fineract keeps
 * one pending check per installment, and check numbers are unique.
 * @param control Form array of post-dated checks
 */
export function uniquePostDatedChecksValidator(control: AbstractControl): ValidationErrors | null {
  const rows: any[] = (control as UntypedFormArray).getRawValue();
  const repeats = (values: unknown[]) => {
    const filled = values.filter((value) => value !== null && value !== undefined && String(value).trim() !== '');
    return new Set(filled.map((value) => String(value).trim())).size !== filled.length;
  };
  const errors: ValidationErrors = {};
  if (repeats(rows.map((row) => row.installmentId))) {
    errors['duplicateInstallment'] = true;
  }
  if (repeats(rows.map((row) => row.checkNo))) {
    errors['duplicateCheckNo'] = true;
  }
  return Object.keys(errors).length ? errors : null;
}

/**
 * Disburse Loan Option
 */
@Component({
  selector: 'mifosx-disburse',
  templateUrl: './disburse.component.html',
  styleUrls: ['./disburse.component.scss'],
  imports: [
    BranchBannerComponent,
    ...STANDALONE_SHARED_IMPORTS,
    InputAmountComponent,
    MatSlideToggle,
    MatIconButton,
    FaIconComponent,
    CdkTextareaAutosize,
    FormatNumberPipe
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DisburseComponent extends LoanAccountActionsBaseComponent implements OnInit {
  private readonly branchStatus = viewChild(BranchBannerComponent);
  private formBuilder = inject(UntypedFormBuilder);
  private dateUtils = inject(Dates);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  /** Payment Type Options */
  paymentTypes: any;
  /** Show payment details */
  showPaymentDetails = false;
  /** Prevents multiple form submissions */
  isSubmitting = false;
  /** Minimum Date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum Date allowed. */
  maxDate = new Date();
  /** Disbursement Loan Form */
  disbursementLoanForm!: UntypedFormGroup;
  currency!: Currency;
  readonly maxExternalIdLength = 100;
  readonly postDatedCheckNameMaxLength = POST_DATED_CHECK_NAME_MAX_LENGTH;
  /** Whether post-dated checks are recorded with this disbursement. */
  showPostDatedChecks = false;
  /** Installments a check can be written for, read from the repayment schedule when first needed. */
  postDatedCheckInstallments: PostDatedCheckInstallment[] | null = null;
  /** Set when the repayment schedule could not be read. */
  postDatedChecksLoadFailed = false;
  /** The schedule lookup in flight, cancelled when the checks are switched off or on again. */
  private scheduleRequest?: Subscription;
  /**
   * `null` while the down payment lookup is pending; submission waits for it. A failed lookup offers
   * the option: Fineract ignores `skipDownPaymentFee` on a disbursement without a down payment fee.
   */
  readonly showSkipDownPaymentFee$: Observable<boolean | null> = (this.isLoanProduct
    ? this.loanService.isDownPaymentEnabled(this.loanId).pipe(catchError(() => of(true)))
    : of(false)
  ).pipe(startWith(null));

  constructor() {
    super();
  }

  /**
   * Creates the disbursement loan form
   * and initialize with the required values
   */
  ngOnInit() {
    this.maxDate = this.settingsService.maxFutureDate;
    this.createDisbursementLoanForm();
    this.setDisbursementLoanDetails();
    if (this.dataObject.currency) {
      this.currency = this.dataObject.currency;
    }
  }

  /**
   * Creates the disbursement loan form.
   */
  createDisbursementLoanForm() {
    this.disbursementLoanForm = this.formBuilder.group({
      actualDisbursementDate: [
        this.settingsService.businessDate,
        Validators.required
      ],
      transactionAmount: [
        '',
        Validators.required
      ],
      externalId: '',
      paymentTypeId: '',
      note: '',
      skipDownPaymentFee: [false]
    });
    if (this.isWorkingCapital) {
      this.disbursementLoanForm.addControl(
        'discountAmount',
        new UntypedFormControl({
          value: this.dataObject.discountAmount,
          disabled: this.dataObject.overrideDiscountDisabled
        })
      );
      this.disbursementLoanForm.addControl(
        'discountExternalId',
        new UntypedFormControl('', Validators.maxLength(this.maxExternalIdLength))
      );
      this.disbursementLoanForm.setValidators((group) => {
        const a = group.get('externalId')?.value;
        const b = group.get('discountExternalId')?.value;
        return a && b && a === b ? { discountExternalIdEqualsExternalId: true } : null;
      });
      this.disbursementLoanForm
        .get('discountAmount')!
        .valueChanges.pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((value) => {
          if (value == null || value === '' || Number(value) <= 0) {
            this.disbursementLoanForm.get('discountExternalId')!.setValue('');
          }
        });
    }
  }

  setDisbursementLoanDetails() {
    this.paymentTypes = this.dataObject.paymentTypeOptions;
    this.disbursementLoanForm.patchValue({
      transactionAmount: this.dataObject.amount || this.dataObject.expectedAmount
      // actualDisbursementDate: new Date(this.dataObject.date)
    });
  }

  /**
   * Add payment detail fields to the UI.
   */
  addPaymentDetails() {
    this.showPaymentDetails = !this.showPaymentDetails;
    if (this.showPaymentDetails) {
      this.disbursementLoanForm.addControl('accountNumber', new UntypedFormControl(''));
      this.disbursementLoanForm.addControl('checkNumber', new UntypedFormControl(''));
      this.disbursementLoanForm.addControl('routingCode', new UntypedFormControl(''));
      this.disbursementLoanForm.addControl('receiptNumber', new UntypedFormControl(''));
      this.disbursementLoanForm.addControl('bankNumber', new UntypedFormControl(''));
    } else {
      this.disbursementLoanForm.removeControl('accountNumber');
      this.disbursementLoanForm.removeControl('checkNumber');
      this.disbursementLoanForm.removeControl('routingCode');
      this.disbursementLoanForm.removeControl('receiptNumber');
      this.disbursementLoanForm.removeControl('bankNumber');
    }
  }

  get postDatedChecks(): UntypedFormArray | null {
    return (this.disbursementLoanForm.get('postDatedChecks') as UntypedFormArray) ?? null;
  }

  /**
   * Shows or hides the post-dated checks. The repayment schedule and the checks already recorded
   * (from an earlier tranche) are read the first time, to offer the installments still without
   * a check and their amounts.
   */
  togglePostDatedChecks(): void {
    this.showPostDatedChecks = !this.showPostDatedChecks;
    // Only the latest lookup may report a failure or add the first check.
    this.scheduleRequest?.unsubscribe();
    this.scheduleRequest = undefined;
    if (!this.showPostDatedChecks) {
      this.disbursementLoanForm.removeControl('postDatedChecks');
      return;
    }
    this.disbursementLoanForm.addControl('postDatedChecks', this.formBuilder.array([], uniquePostDatedChecksValidator));
    this.postDatedChecksLoadFailed = false;
    if (this.postDatedCheckInstallments) {
      this.addPostDatedCheck();
      return;
    }
    this.scheduleRequest = forkJoin({
      loan: this.loanService.getLoanAccountResource(this.loanId, 'repaymentSchedule'),
      checks: this.loanService.getPostDatedChecks(this.loanId)
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ loan, checks }) => {
          // Fineract keeps one pending check per installment, and leaves bounced checks out of the list.
          const taken = new Set((checks || []).map((check) => check.installmentId));
          this.postDatedCheckInstallments = postDatedCheckInstallments(loan?.repaymentSchedule?.periods).filter(
            (installment) => !taken.has(installment.installmentId)
          );
          if (this.showPostDatedChecks && this.postDatedChecks?.length === 0) {
            this.addPostDatedCheck();
          }
          this.cdr.markForCheck();
        },
        error: () => {
          this.postDatedChecksLoadFailed = true;
          this.cdr.markForCheck();
        }
      });
  }

  /**
   * Adds a check for the next installment that has none. The bank name and account number
   * are copied from the last check, and its check number is counted on by one.
   */
  addPostDatedCheck(): void {
    const checks = this.postDatedChecks;
    if (!checks) {
      return;
    }
    const used = new Set(checks.getRawValue().map((row: any) => row.installmentId));
    const installment = (this.postDatedCheckInstallments || []).find((item) => !used.has(item.installmentId));
    if (!installment) {
      return;
    }
    const last = checks.length ? checks.at(checks.length - 1).value : null;
    const lastCheckNo = String(last?.checkNo ?? '').trim();
    const nextCheckNo = POST_DATED_CHECK_NUMBER_PATTERN.test(lastCheckNo) ? String(Number(lastCheckNo) + 1) : '';
    checks.push(
      this.formBuilder.group({
        installmentId: [
          installment.installmentId,
          Validators.required
        ],
        name: [
          last?.name ?? '',
          [
            Validators.required,
            notBlankValidator,
            Validators.maxLength(POST_DATED_CHECK_NAME_MAX_LENGTH)
          ]
        ],
        accountNo: [
          last?.accountNo ?? '',
          [
            Validators.required,
            Validators.pattern(POST_DATED_CHECK_NUMBER_PATTERN)
          ]
        ],
        checkNo: [
          POST_DATED_CHECK_NUMBER_PATTERN.test(nextCheckNo) ? nextCheckNo : '',
          [
            Validators.required,
            Validators.pattern(POST_DATED_CHECK_NUMBER_PATTERN)
          ]
        ],
        amount: [
          installment.amount,
          [
            Validators.required,
            positiveAmountValidator
          ]
        ]
      })
    );
  }

  removePostDatedCheck(index: number): void {
    this.postDatedChecks?.removeAt(index);
  }

  /** Offers the installment's amount as the check amount. */
  onPostDatedCheckInstallmentChange(index: number): void {
    const row = this.postDatedChecks?.at(index);
    const installment = (this.postDatedCheckInstallments || []).find(
      (item) => item.installmentId === row?.get('installmentId')?.value
    );
    if (row && installment) {
      row.get('amount')?.setValue(installment.amount);
    }
  }

  /**
   * Whether the post-dated checks are switched on but can not be offered yet: the schedule is
   * still loading or could not be read. The disbursement waits, so it is not sent without the
   * checks the user asked for; switching the checks off again allows it.
   */
  get postDatedChecksNotReady(): boolean {
    return this.showPostDatedChecks && (this.postDatedChecksLoadFailed || this.postDatedCheckInstallments === null);
  }

  /** Whether every installment already has a check. */
  get allInstallmentsHaveChecks(): boolean {
    return (this.postDatedChecks?.length ?? 0) >= (this.postDatedCheckInstallments?.length ?? 0);
  }

  /** Submits the disbursement form */
  submit() {
    if (this.branchStatus()?.blocked() || this.postDatedChecksNotReady) return;
    const disbursementLoanFormData = this.disbursementLoanForm.value;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const prevActualDisbursementDate: Date = this.disbursementLoanForm.value.actualDisbursementDate;
    if (disbursementLoanFormData.actualDisbursementDate instanceof Date) {
      disbursementLoanFormData.actualDisbursementDate = this.dateUtils.formatDate(
        prevActualDisbursementDate,
        dateFormat
      );
    }
    const payload = {
      ...disbursementLoanFormData,
      dateFormat,
      locale
    };
    payload['transactionAmount'] = payload['transactionAmount'] * 1;
    // The discount input gives the typed text. Fineract reads text with the user's locale, so in German
    // "120.75" was read as 12075. A number is read as it is.
    if (typeof payload['discountAmount'] === 'string' && payload['discountAmount'].trim() !== '') {
      payload['discountAmount'] = Number(payload['discountAmount']);
    }
    if (payload['postDatedChecks']?.length) {
      payload['postDatedChecks'] = payload['postDatedChecks'].map((check: any): PostDatedCheckRequest => ({
        installmentId: Number(check.installmentId),
        name: String(check.name).trim(),
        accountNo: Number(check.accountNo),
        checkNo: Number(check.checkNo),
        amount: Number(check.amount)
      }));
    } else {
      delete payload['postDatedChecks'];
    }
    if (!payload['skipDownPaymentFee']) {
      delete payload['skipDownPaymentFee'];
    }
    if (this.isWorkingCapital) {
      const paymentDetails: Record<string, any> = {};
      if (payload['paymentTypeId']) {
        paymentDetails['paymentTypeId'] = payload['paymentTypeId'];
      }
      if (this.showPaymentDetails) {
        if (payload['accountNumber']) paymentDetails['accountNumber'] = payload['accountNumber'];
        if (payload['checkNumber']) paymentDetails['checkNumber'] = payload['checkNumber'];
        if (payload['routingCode']) paymentDetails['routingCode'] = payload['routingCode'];
        if (payload['receiptNumber']) paymentDetails['receiptNumber'] = payload['receiptNumber'];
        if (payload['bankNumber']) paymentDetails['bankNumber'] = payload['bankNumber'];
      }
      if (Object.keys(paymentDetails).length > 0) {
        payload['paymentDetails'] = paymentDetails;
      }
      delete payload['paymentTypeId'];
      delete payload['accountNumber'];
      delete payload['checkNumber'];
      delete payload['routingCode'];
      delete payload['receiptNumber'];
      delete payload['bankNumber'];
    }

    const loanCommand: string = 'disburse';
    const request$ = this.isLoanProduct
      ? this.loanService.loanActionButtons(this.loanId, loanCommand, payload)
      : this.isWorkingCapital
        ? this.loanService.applyWorkingCapitalLoanAccountCommand(this.loanId, loanCommand, payload)
        : undefined;

    if (!request$) {
      this.disbursementLoanForm.setErrors({ unsupportedProductType: true });
      return;
    }

    this.isSubmitting = true;
    request$.subscribe({
      next: (response) => this.gotoLoanDefaultView(response),
      error: () => {
        this.disbursementLoanForm.setErrors({ submitFailed: true });
        this.isSubmitting = false;
      }
    });
  }
}
