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
  OnInit,
  inject,
  ViewChild
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormGroup, FormBuilder, Validators, FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router, ActivatedRoute, RouterLink } from '@angular/router';
import { MatStepper, MatStepperModule } from '@angular/material/stepper';
import { TranslateService } from '@ngx-translate/core';
import { HttpErrorResponse } from '@angular/common/http';

/** rxjs Imports */
import { Observable } from 'rxjs';

/** Custom Services */
import { financialRestrictionError } from '../../shared/financial-restriction-error';
import { smallestTransactionAmount } from '../../shared/smallest-transaction-amount';
import { SavingsService } from '../../savings.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { Currency } from 'app/shared/models/general.model';
import { InputAmountComponent } from '../../../shared/input-amount/input-amount.component';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { MatCardTitle } from '@angular/material/card';
import { PendingApprovalService } from 'app/core/maker-checker/pending-approval.service';
import { ForceWithdrawalSetting } from '../../models/force-withdrawal-setting.model';
import { WithdrawableAccount, currencyDigits, forceWithdrawableBalance } from '../../shared/withdrawable-balance';
import { ForceWithdrawalSummaryComponent } from './force-withdrawal-summary/force-withdrawal-summary.component';

/** Statuses that say for sure that the server did not carry out the transaction. */
const REFUSED_STATUSES = [
  400,
  401,
  403,
  404
];

/** Code of the server for a withdrawal that takes more than the account allows. */
const INSUFFICIENT_BALANCE = 'error.msg.savingsaccount.transaction.insufficient.account.balance';

/**
 * Create savings account transactions component.
 */
@Component({
  selector: 'mifosx-savings-transactions',
  templateUrl: './savings-account-transactions.component.html',
  styleUrls: ['./savings-account-transactions.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    InputAmountComponent,
    MatSlideToggle,
    CdkTextareaAutosize,
    MatStepperModule,
    FaIconComponent,
    MatCardTitle,
    ForceWithdrawalSummaryComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SavingsAccountTransactionsComponent implements OnInit {
  @ViewChild('stepper') stepper: MatStepper;

  private formBuilder = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private dateUtils = inject(Dates);
  private savingsService = inject(SavingsService);
  private settingsService = inject(SettingsService);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  private translateService = inject(TranslateService);
  private pendingApproval = inject(PendingApprovalService);
  financialError: string | null = null;
  /** Reason of the server for refusing a forced withdrawal, as text. */
  refusalMessage: string | null = null;

  /** Minimum Due Date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum Due Date allowed. */
  maxDate = new Date();
  /** Savings account transaction form. */
  savingAccountTransactionForm: FormGroup;
  /** savings account transaction payment options. */
  paymentTypeOptions: {
    id: number;
    name: string;
    description: string;
    isCashPayment: boolean;
    position: number;
  }[];
  /** Flag to enable payment details fields. */
  addPaymentDetailsFlag: Boolean = false;
  /** transaction type flag to render required UI */
  transactionType: { deposit: boolean; withdrawal: boolean; forceWithdrawal: boolean } = {
    deposit: false,
    withdrawal: false,
    forceWithdrawal: false
  };
  /** Account and global setting that decide how much a forced withdrawal can take. */
  forceWithdrawal: { account: WithdrawableAccount; setting: ForceWithdrawalSetting } | null = null;
  /**
   * Key sent with each forced withdrawal, by request, so a retry after a lost response does not withdraw
   * twice. A changed request needs its own key, and one that is changed back gets its first key again.
   */
  private readonly idempotencyKeys = new Map<string, string>();
  /** Forced withdrawals that the server may have carried out although no answer came back. */
  private readonly unconfirmedRequests = new Set<string>();
  /** transaction command for submit request */
  transactionCommand: string;
  /** saving account's Id */
  savingAccountId: string;
  currency: Currency | null = null;
  /** Transaction response after submission */
  transactionResponse: any = null;
  /** What was sent, for the receipt: the form can still be edited after the transaction. */
  submittedValues: any = null;
  /** Flag to track if transaction is being submitted */
  isSubmitting: boolean = false;

  get minimumTransactionAmount(): number {
    return smallestTransactionAmount(this.currency);
  }

  /** As many decimals as the currency has, for the confirmation and the receipt. */
  get amountDigits(): string {
    return currencyDigits(this.currency);
  }

  /** Whether staff have to check the transactions before they send a changed forced withdrawal. */
  get hasUnconfirmedWithdrawal(): boolean {
    return this.unconfirmedRequests.size > 0;
  }

  /**
   * Retrieves the Saving Account transaction template data from `resolve`.
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {SavingsService} savingsService Savings Service.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Dates} dateUtils Date Utils.
   * @param {Router} router Router for navigation.
   * @param {SettingsService} settingsService Settings Service
   */
  constructor() {
    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data: { savingsAccountActionData: any }) => {
      this.paymentTypeOptions = data.savingsAccountActionData.paymentTypeOptions;
      if (data.savingsAccountActionData.currency) {
        this.currency = data.savingsAccountActionData.currency;
      }
      this.forceWithdrawal = data.savingsAccountActionData.forceWithdrawal ?? null;
    });
    this.transactionCommand = this.route.snapshot.params['name'].toLowerCase();
    if (this.transactionCommand === 'force withdrawal') {
      this.transactionType.forceWithdrawal = true;
    } else {
      this.transactionType[this.transactionCommand as 'deposit' | 'withdrawal'] = true;
    }
    this.savingAccountId = this.route.snapshot.params['savingAccountId'];
  }

  /**
   * Creates the Saving account transaction form when component loads.
   */
  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.createSavingAccountTransactionForm();
  }

  /**
   * Method to create the Saving Account Transaction Form.
   */
  createSavingAccountTransactionForm() {
    const mostAllowed = this.forceWithdrawal
      ? forceWithdrawableBalance(this.forceWithdrawal.account, this.forceWithdrawal.setting.limit)
      : undefined;
    this.savingAccountTransactionForm = this.formBuilder.group({
      transactionDate: [
        this.settingsService.businessDate,
        Validators.required
      ],
      transactionAmount: [
        0,
        [
          Validators.required,
          Validators.min(this.minimumTransactionAmount),
          ...(mostAllowed === undefined ? [] : [Validators.max(mostAllowed)])
        ]
      ],
      paymentTypeId: [
        '',
        Validators.required
      ],
      note: ['']
    });
  }

  /**
   * Method to add payment detail fields to the UI.
   */
  addPaymentDetails() {
    this.addPaymentDetailsFlag = !this.addPaymentDetailsFlag;
    if (this.addPaymentDetailsFlag) {
      this.savingAccountTransactionForm.addControl('accountNumber', new FormControl(''));
      this.savingAccountTransactionForm.addControl('checkNumber', new FormControl(''));
      this.savingAccountTransactionForm.addControl('routingCode', new FormControl(''));
      this.savingAccountTransactionForm.addControl('receiptNumber', new FormControl(''));
      this.savingAccountTransactionForm.addControl('bankNumber', new FormControl(''));
    } else {
      this.savingAccountTransactionForm.removeControl('accountNumber');
      this.savingAccountTransactionForm.removeControl('checkNumber');
      this.savingAccountTransactionForm.removeControl('routingCode');
      this.savingAccountTransactionForm.removeControl('receiptNumber');
      this.savingAccountTransactionForm.removeControl('bankNumber');
    }
  }

  /**
   * Method to proceed to confirmation step.
   */
  proceedToConfirmation() {
    if (this.savingAccountTransactionForm.valid) {
      this.financialError = null;
      this.refusalMessage = null;
      this.stepper.next();
    }
  }

  /**
   * Method to go back to previous step.
   */
  goBack() {
    this.stepper.previous();
  }

  /**
   * Method to submit the transaction details after confirmation.
   */
  confirmTransaction() {
    // A finished transaction is not sent again from the confirmation step.
    if (this.isSubmitting || this.transactionResponse) return;
    this.isSubmitting = true;
    this.financialError = null;
    this.refusalMessage = null;
    const submittedValues = this.savingAccountTransactionForm.value;
    // A copy: the confirmation and the receipt still show the date of the form.
    const savingAccountTransactionFormData = { ...submittedValues };
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const prevTransactionDate: Date = this.savingAccountTransactionForm.value.transactionDate;
    if (savingAccountTransactionFormData.transactionDate instanceof Date) {
      savingAccountTransactionFormData.transactionDate = this.dateUtils.formatDate(prevTransactionDate, dateFormat);
    }
    const data = {
      ...savingAccountTransactionFormData,
      dateFormat,
      locale
    };
    data['transactionAmount'] = data['transactionAmount'] * 1;
    const request = JSON.stringify(data);
    this.sendTransaction(data, request).subscribe({
      next: (res) => {
        // Submit stays disabled while the app leaves the page, so a held command is not sent twice.
        if (this.pendingApproval.handle(res, ['../../transactions'], { relativeTo: this.route })) {
          return;
        }
        this.transactionResponse = res;
        this.submittedValues = submittedValues;
        this.unconfirmedRequests.delete(request);
        this.stepper.next();
        this.isSubmitting = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        // The shared interceptor handles unknown failures. Keep known restrictions visible without retrying.
        if (this.transactionType.forceWithdrawal) {
          this.handleForceWithdrawalError(error, request);
        } else {
          this.financialError = financialRestrictionError(error);
        }
        this.isSubmitting = false;
        this.cdr.markForCheck();
      }
    });
  }

  private sendTransaction(data: any, request: string): Observable<any> {
    if (!this.transactionType.forceWithdrawal) {
      return this.savingsService.executeSavingsAccountTransactionsCommand(
        this.savingAccountId,
        this.transactionCommand,
        data
      );
    }
    let idempotencyKey = this.idempotencyKeys.get(request);
    if (!idempotencyKey) {
      // randomUUID() exists only in secure contexts, so plain HTTP from another host uses the fallback.
      idempotencyKey =
        globalThis.crypto?.randomUUID?.() ?? `force-withdrawal-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      this.idempotencyKeys.set(request, idempotencyKey);
    }
    return this.savingsService.forceWithdrawal(this.savingAccountId, data, idempotencyKey);
  }

  /**
   * Shows the reason of a refusal next to Submit, where it stays after the alert is gone. Any other
   * failure, such as a lost answer, leaves open whether the money was withdrawn.
   */
  private handleForceWithdrawalError(error: HttpErrorResponse, request: string) {
    if (!REFUSED_STATUSES.includes(error?.status)) {
      this.unconfirmedRequests.add(request);
      return;
    }
    this.refusalMessage = this.forceWithdrawalRefusal(error);
    if (this.unconfirmedRequests.has(request) && !this.isBusinessRefusal(error)) {
      // An expired login, for example, says nothing about the first try, so that one keeps its key.
      return;
    }
    this.unconfirmedRequests.delete(request);
    // The server repeats its stored answer for a known key, so a new try needs a new one.
    this.idempotencyKeys.delete(request);
  }

  /**
   * Whether the server looked at the withdrawal itself and refused it. For the key of an earlier try that
   * settles that one too: had it gone through, the server would have repeated its success.
   */
  private isBusinessRefusal(error: HttpErrorResponse): boolean {
    const codes = this.refusalReasons(error).map((reason) => reason.userMessageGlobalisationCode);
    const known = codes.filter((code) => typeof code === 'string' && code);
    const notAllowed = /authori[sz]|authenticat|permission\.denied/i;
    return error.status !== 401 && known.length > 0 && !known.some((code) => notAllowed.test(code));
  }

  /** The entries of `errors` say what was wrong, the envelope after them only that something was. */
  private refusalReasons(error: HttpErrorResponse): any[] {
    const body = error.error;
    return [
      ...(Array.isArray(body?.errors) ? body.errors : []),
      body
    ].filter(Boolean);
  }

  private forceWithdrawalRefusal(error: HttpErrorResponse): string {
    const restriction = financialRestrictionError(error);
    if (restriction) {
      return this.translateService.instant(restriction);
    }
    const reasons = this.refusalReasons(error);
    if (reasons.some((reason) => reason.userMessageGlobalisationCode === INSUFFICIENT_BALANCE)) {
      return this.translateService.instant('labels.text.Forced withdrawal refused');
    }
    for (const { userMessageGlobalisationCode: code, args, defaultUserMessage } of reasons) {
      const key = `errors.${code}`;
      // The texts name the values of the server `params[0]`, which the translate parser reads as a plain key.
      const params = Object.fromEntries(
        (Array.isArray(args) ? args : []).map((arg, i) => [
          `params[${i}]`,
          arg
        ])
      );
      const translated = code ? this.translateService.instant(key, params) : key;
      if (translated !== key) {
        return translated;
      }
      if (typeof defaultUserMessage === 'string' && defaultUserMessage) {
        return defaultUserMessage;
      }
    }
    return this.translateService.instant('labels.text.Forced withdrawal refused without reason');
  }

  /**
   * Method to navigate back to transactions list.
   */
  done() {
    this.router.navigate(['../../transactions'], { relativeTo: this.route });
  }

  /**
   * Method to get selected payment type name.
   */
  getPaymentTypeName(paymentTypeId: number): string {
    const paymentType = this.paymentTypeOptions.find((pt) => pt.id === paymentTypeId);
    return paymentType ? paymentType.name : '';
  }

  /**
   * Method to print transaction receipt.
   */
  printReceipt() {
    window.print();
  }

  /**
   * Method to submit the transaction details.
   * @deprecated
   */
  submit() {
    const savingAccountTransactionFormData = this.savingAccountTransactionForm.value;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const prevTransactionDate: Date = this.savingAccountTransactionForm.value.transactionDate;
    if (savingAccountTransactionFormData.transactionDate instanceof Date) {
      savingAccountTransactionFormData.transactionDate = this.dateUtils.formatDate(prevTransactionDate, dateFormat);
    }
    const data = {
      ...savingAccountTransactionFormData,
      dateFormat,
      locale
    };
    data['transactionAmount'] = data['transactionAmount'] * 1;
    this.savingsService
      .executeSavingsAccountTransactionsCommand(this.savingAccountId, this.transactionCommand, data)
      .subscribe((res) => {
        if (this.pendingApproval.handle(res, ['../../transactions'], { relativeTo: this.route })) {
          return;
        }
        this.router.navigate(['../../transactions'], { relativeTo: this.route });
      });
  }
}
