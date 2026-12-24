/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { viewChild } from '@angular/core';
import { BranchBannerComponent } from 'app/organization/offices/branch-banner.component';
import { TELLER_AML_POSTING_AVAILABLE } from '../aml/teller-aml-posting';
import { TellerAmlScreeningComponent } from '../aml/teller-aml-screening.component';
import { TellerAmlTransaction } from '../aml/teller-aml.service';

import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  ViewChild,
  inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, FormBuilder, FormControl, FormGroup, Validators } from '@angular/forms';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatListModule } from '@angular/material/list';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatStepper, MatStepperModule } from '@angular/material/stepper';
import { MatTabsModule } from '@angular/material/tabs';
import { ActivatedRoute, Router } from '@angular/router';
import { FaIconComponent } from '@fortawesome/angular-fontawesome';
import { _ as extract } from '@ngx-translate/core';
import { finalize } from 'rxjs';

import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { environment } from 'environments/environment';
import {
  BaseTellerOption,
  BaseTellerService,
  CreditPaymentBank,
  CreditPaymentCheckClassification,
  CreditPaymentContext,
  CreditPaymentCustomer,
  CreditPaymentDenominationConfiguration,
  CreditPaymentLoan,
  CreditPaymentMethod,
  CreditPaymentPreview,
  CreditPaymentReceipt,
  CreditPaymentRequest,
  CreditPaymentTransaction,
  CreditPaymentTransitionRequest,
  FineractId
} from '../base-teller.service';

type DenominationGroup = FormGroup<{
  denominationId: FormControl<string>;
  value: FormControl<string>;
  quantity: FormControl<number | null>;
}>;

/** Existing administration screens, gated by the same permissions as their navigation entries. */
const CONFIGURATION_ACTIONS = {
  users: { route: '/appusers', label: extract('labels.menus.Users'), permission: 'READ_USER' },
  staff: {
    route: '/organization/employees',
    label: extract('labels.heading.Manage Employees'),
    permission: 'READ_STAFF'
  },
  tellers: {
    route: '/organization/tellers',
    label: extract('labels.heading.Teller / Cashier Management'),
    permission: 'READ_TELLER'
  }
};

type ConfigurationAction = (typeof CONFIGURATION_ACTIONS)[keyof typeof CONFIGURATION_ACTIONS];

/**
 * Why no teller context is available. Issues with administrative actions are configuration problems an
 * administrator can correct; the others are access, transport, and response failures.
 */
export type CreditPaymentContextIssue =
  | 'contextRequired'
  | 'officeRequired'
  | 'contextChanged'
  | 'staffInactive'
  | 'officeMismatch'
  | 'cashierNotAllocated'
  | 'allocationAmbiguous'
  | 'forbidden'
  | 'sessionExpired'
  | 'unavailable'
  | 'invalidResponse'
  | 'unknown';

interface ContextIssueDefinition {
  title: string;
  message: string;
  retry: boolean;
  actions: ConfigurationAction[];
}

const CONTEXT_ISSUES: Record<CreditPaymentContextIssue, ContextIssueDefinition> = {
  contextRequired: {
    title: extract('creditPayment.configuration.contextRequired.title'),
    message: extract('creditPayment.configuration.contextRequired.message'),
    retry: true,
    actions: [
      CONFIGURATION_ACTIONS.users,
      CONFIGURATION_ACTIONS.staff
    ]
  },
  officeRequired: {
    title: extract('creditPayment.configuration.officeRequired.title'),
    message: extract('creditPayment.configuration.officeRequired.message'),
    retry: true,
    actions: [CONFIGURATION_ACTIONS.users]
  },
  contextChanged: {
    title: extract('creditPayment.configuration.contextChanged.title'),
    message: extract('creditPayment.configuration.contextChanged.message'),
    retry: true,
    actions: [CONFIGURATION_ACTIONS.users]
  },
  staffInactive: {
    title: extract('creditPayment.configuration.staffInactive.title'),
    message: extract('creditPayment.configuration.staffInactive.message'),
    retry: true,
    actions: [CONFIGURATION_ACTIONS.staff]
  },
  officeMismatch: {
    title: extract('creditPayment.configuration.officeMismatch.title'),
    message: extract('creditPayment.configuration.officeMismatch.message'),
    retry: true,
    actions: [
      CONFIGURATION_ACTIONS.users,
      CONFIGURATION_ACTIONS.staff
    ]
  },
  cashierNotAllocated: {
    title: extract('creditPayment.configuration.cashierNotAllocated.title'),
    message: extract('creditPayment.configuration.cashierNotAllocated.message'),
    retry: true,
    actions: [CONFIGURATION_ACTIONS.tellers]
  },
  allocationAmbiguous: {
    title: extract('creditPayment.configuration.allocationAmbiguous.title'),
    message: extract('creditPayment.configuration.allocationAmbiguous.message'),
    retry: true,
    actions: [CONFIGURATION_ACTIONS.tellers]
  },
  forbidden: {
    title: extract('creditPayment.configuration.forbidden.title'),
    message: extract('creditPayment.configuration.forbidden.message'),
    retry: false,
    actions: []
  },
  sessionExpired: {
    title: extract('creditPayment.configuration.sessionExpired.title'),
    message: extract('creditPayment.configuration.sessionExpired.message'),
    retry: false,
    actions: []
  },
  unavailable: {
    title: extract('creditPayment.configuration.unavailable.title'),
    message: extract('creditPayment.configuration.unavailable.message'),
    retry: true,
    actions: []
  },
  invalidResponse: {
    title: extract('creditPayment.configuration.invalidResponse.title'),
    message: extract('creditPayment.configuration.invalidResponse.message'),
    retry: true,
    actions: []
  },
  unknown: {
    title: extract('creditPayment.configuration.unknown.title'),
    message: extract('creditPayment.errors.configuration'),
    retry: true,
    actions: []
  }
};

/**
 * Savings Plugin teller-context rule codes (`error.msg.base.teller.credit.payment.<code>`). The combined
 * `cashier.context.required` code is also sent by older plugins when only the office is missing.
 */
const CONTEXT_ERROR_PREFIX = 'error.msg.base.teller.credit.payment.';
const CONTEXT_ERROR_CODES: Record<string, CreditPaymentContextIssue> = {
  'cashier.context.required': 'contextRequired',
  'cashier.office.required': 'officeRequired',
  'cashier.context.changed': 'contextChanged',
  'cashier.staff.inactive': 'staffInactive',
  'cashier.office.mismatch': 'officeMismatch',
  'cashier.not.allocated': 'cashierNotAllocated',
  'cashier.allocation.ambiguous': 'allocationAmbiguous'
};

/** Reads the globalisation codes of a Fineract error envelope, most specific (nested) first. */
function errorCodes(body: unknown): string[] {
  const envelope = body as { userMessageGlobalisationCode?: unknown; errors?: unknown } | null;
  const nested = Array.isArray(envelope?.errors)
    ? envelope.errors.map(
        (error) => (error as { userMessageGlobalisationCode?: unknown })?.userMessageGlobalisationCode
      )
    : [];
  return [
    ...nested,
    envelope?.userMessageGlobalisationCode
  ].filter((code): code is string => typeof code === 'string');
}

/** A teller configuration rule the backend rejected, or undefined for any other failure. */
function configurationIssue(error: unknown): CreditPaymentContextIssue | undefined {
  return errorCodes((error as { error?: unknown })?.error)
    .filter((code) => code.startsWith(CONTEXT_ERROR_PREFIX))
    .map((code) => CONTEXT_ERROR_CODES[code.slice(CONTEXT_ERROR_PREFIX.length)])
    .find(Boolean);
}

/** Classifies a failed context request by status and error code, never by message text. */
function classifyContextFailure(error: unknown): CreditPaymentContextIssue {
  const status = (error as { status?: number })?.status;
  if (status === 401) {
    return 'sessionExpired';
  }
  if (status === 0 || (status ?? 0) >= 500) {
    return 'unavailable';
  }
  const codes = errorCodes((error as { error?: unknown })?.error);
  if (codes.includes('error.msg.not.authorized')) {
    return 'forbidden';
  }
  return configurationIssue(error) ?? (status === 403 && !codes.length ? 'forbidden' : 'unknown');
}

function isFineractId(id: unknown): boolean {
  return (
    (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) || (typeof id === 'string' && /^[1-9]\d*$/.test(id))
  );
}

/** Payments are enabled only for a context that carries every identifier the backend must assign. */
function isCompleteContext(context: CreditPaymentContext | null | undefined): context is CreditPaymentContext {
  if (!context || typeof context.businessDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(context.businessDate)) {
    return false;
  }
  const identifiers: unknown[] = [
    context.officeId,
    context.tellerId,
    context.cashierId
  ];
  const lists: unknown[] = [
    context.denominations,
    context.banks,
    context.paymentTypes
  ];
  return identifiers.every(isFineractId) && lists.every((list) => Array.isArray(list));
}

@Component({
  selector: 'mifosx-credit-payment',
  templateUrl: './credit-payment.component.html',
  styleUrls: ['./credit-payment.component.scss'],
  imports: [
    BranchBannerComponent,
    ...STANDALONE_SHARED_IMPORTS,
    MatButtonToggleModule,
    MatListModule,
    MatProgressSpinnerModule,
    MatStepperModule,
    MatTabsModule,
    FaIconComponent,
    TellerAmlScreeningComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CreditPaymentComponent implements OnInit {
  private readonly branchStatus = viewChild(BranchBannerComponent);
  private formBuilder = inject(FormBuilder);
  private baseTellerService = inject(BaseTellerService);
  private authenticationService = inject(AuthenticationService);
  private cdr = inject(ChangeDetectorRef);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  @ViewChild(MatStepper) stepper?: MatStepper;

  customerForm = this.formBuilder.group({
    search: new FormControl('', { nonNullable: true, validators: Validators.required })
  });
  paymentForm = this.formBuilder.group({
    paymentMethod: new FormControl<CreditPaymentMethod>('CASH', { nonNullable: true }),
    amount: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.min(0.000001),
        Validators.pattern(/^\d+(\.\d{1,6})?$/)
      ]
    }),
    paymentTypeId: new FormControl<FineractId | null>(null, Validators.required),
    note: new FormControl('', { nonNullable: true, validators: Validators.maxLength(500) })
  });
  cashForm = this.formBuilder.group({
    denominations: new FormArray<DenominationGroup>([])
  });
  checkForm = this.formBuilder.group({
    bankId: new FormControl<FineractId | null>(null, Validators.required),
    checkType: new FormControl('', { nonNullable: true, validators: Validators.required }),
    checkNumber: new FormControl('', { nonNullable: true, validators: Validators.required }),
    accountNumber: new FormControl('', { nonNullable: true }),
    routingCode: new FormControl('', { nonNullable: true }),
    classification: new FormControl<CreditPaymentCheckClassification>('SUBJECT_TO_COLLECTION', {
      nonNullable: true,
      validators: Validators.required
    })
  });
  returnForm = this.formBuilder.group({
    reason: new FormControl('', { nonNullable: true, validators: Validators.required })
  });

  context?: CreditPaymentContext;
  contextIssue?: CreditPaymentContextIssue;
  configurationActions: ConfigurationAction[] = [];
  customers: CreditPaymentCustomer[] = [];
  loans: CreditPaymentLoan[] = [];
  selectedCustomer?: CreditPaymentCustomer;
  selectedLoan?: CreditPaymentLoan;
  preview?: CreditPaymentPreview;
  receipt?: CreditPaymentReceipt;
  selectedStepIndex = 0;
  errorMessage = '';
  isLoading = false;
  isSearching = false;
  isLoadingLoans = false;
  isLoadingLoan = false;
  isPreviewing = false;
  isSubmitting = false;
  isLoadingReceipt = false;
  isTransitioning = false;
  hasSearched = false;
  canRead = false;
  canCreate = false;
  canReprint = false;
  canClear = false;
  canReturn = false;
  private createIdempotencyKey = this.newIdempotencyKey('credit-payment');
  private clearIdempotencyKey?: string;
  private previewRevision = 0;
  amlTransaction: TellerAmlTransaction | null = null;
  clearCheckScreening: TellerAmlTransaction | null = null;
  readonly amlPostingAvailable = TELLER_AML_POSTING_AVAILABLE;
  private returnIdempotencyKey?: string;

  get denominations(): FormArray<DenominationGroup> {
    return this.cashForm.controls.denominations;
  }

  get paymentMethod(): CreditPaymentMethod {
    return this.paymentForm.controls.paymentMethod.value;
  }

  get banks(): CreditPaymentBank[] {
    return this.context?.banks ?? [];
  }

  get selectedBank(): CreditPaymentBank | undefined {
    return this.banks.find((bank) => String(bank.id) === String(this.checkForm.controls.bankId.value));
  }

  get paymentTypes(): BaseTellerOption[] {
    return this.paymentTypesFor(this.paymentMethod);
  }

  /** Cash needs a cash payment type; denominations are checked per loan currency once a loan is selected. */
  get cashAvailable(): boolean {
    return this.methodAvailable('CASH');
  }

  get checkAvailable(): boolean {
    return this.methodAvailable('CHECK');
  }

  get contextIssueText(): { title: string; message: string } | undefined {
    return this.contextIssue ? CONTEXT_ISSUES[this.contextIssue] : undefined;
  }

  /** Configuration problems an administrator can correct, as opposed to access or transport failures. */
  get isConfigurationIssue(): boolean {
    return !!this.contextIssue && CONTEXT_ISSUES[this.contextIssue].actions.length > 0;
  }

  /** Retrying cannot grant permissions or restore an expired session, so it is offered only where it can help. */
  get canRetryContext(): boolean {
    return !!this.contextIssue && CONTEXT_ISSUES[this.contextIssue].retry;
  }

  get totalCashUnits(): bigint {
    return this.denominations.controls.reduce(
      (sum, denomination) =>
        sum + this.toUnits(denomination.controls.value.value) * this.toQuantity(denomination.controls.quantity.value),
      0n
    );
  }

  get totalCash(): string {
    return this.fromUnits(this.totalCashUnits);
  }

  get changeAmount(): string {
    return this.fromUnits(this.totalCashUnits - this.toUnits(this.paymentForm.controls.amount.value));
  }

  get cashIsSufficient(): boolean {
    return this.totalCashUnits >= this.toUnits(this.paymentForm.controls.amount.value);
  }

  get paymentDetailsValid(): boolean {
    if (this.paymentForm.invalid || !this.selectedLoan) {
      return false;
    }
    return this.paymentMethod === 'CASH'
      ? this.denominations.length > 0 && this.cashForm.valid && this.cashIsSufficient
      : this.checkForm.valid;
  }

  get schedulePeriods() {
    return this.selectedLoan?.repaymentSchedule?.periods ?? [];
  }

  get transactions(): CreditPaymentTransaction[] {
    return this.selectedLoan?.transactions ?? [];
  }

  ngOnInit(): void {
    this.canRead = this.hasPermission('READ_BASE_TELLER_CREDIT_PAYMENT');
    this.canCreate = this.hasPermission('CREATE_BASE_TELLER_CREDIT_PAYMENT') && this.hasPermission('REPAYMENT_LOAN');
    this.canReprint = this.hasPermission('REPRINT_BASE_TELLER_CREDIT_PAYMENT');
    this.canClear = this.hasPermission('AUTHORIZE_BASE_TELLER_CHECK_CLEARING') && this.hasPermission('REPAYMENT_LOAN');
    this.canReturn = this.hasPermission('RETURN_BASE_TELLER_CREDIT_PAYMENT_CHECK');
    if (!this.canRead) {
      this.errorMessage = 'creditPayment.errors.noReadPermission';
      return;
    }
    this.paymentForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.invalidatePreview());
    this.cashForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.invalidatePreview());
    this.checkForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.invalidatePreview());
    this.loadContext();
    // An issued receipt needs only read and reprint access, not a cashier assignment for new payments.
    this.loadReceiptFromUrl();
  }

  /** Loads the authoritative teller context; a request already in flight is never duplicated. */
  loadContext(): void {
    if (this.isLoading) {
      return;
    }
    this.isLoading = true;
    this.errorMessage = '';
    this.baseTellerService
      .getCreditPaymentContext({ localErrors: true })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.isLoading = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (context) =>
          isCompleteContext(context) ? this.applyContext(context) : this.rejectContext('invalidResponse'),
        error: (error: unknown) => this.rejectContext(classifyContextFailure(error))
      });
  }

  searchCustomers(): void {
    const search = this.customerForm.controls.search.value.trim();
    if (!search || this.isSearching) {
      this.customerForm.markAllAsTouched();
      return;
    }
    this.resetCustomerSelection();
    this.isSearching = true;
    this.hasSearched = false;
    this.errorMessage = '';
    this.baseTellerService
      .searchCreditPaymentCustomers(search)
      .pipe(
        finalize(() => {
          this.isSearching = false;
          this.hasSearched = true;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (customers) => (this.customers = customers),
        error: (error: unknown) => {
          this.errorMessage = this.extractErrorMessage(error) || 'creditPayment.errors.customerSearch';
        }
      });
  }

  selectCustomer(customer: CreditPaymentCustomer): void {
    if (this.isLoadingLoans) {
      return;
    }
    this.selectedCustomer = customer;
    this.selectedLoan = undefined;
    this.loans = [];
    this.customers = [];
    this.customerForm.controls.search.setValue(customer.displayName, { emitEvent: false });
    this.isLoadingLoans = true;
    this.errorMessage = '';
    this.baseTellerService
      .getCreditPaymentLoans(customer.clientId)
      .pipe(
        finalize(() => {
          this.isLoadingLoans = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (loans) => {
          if (String(this.selectedCustomer?.clientId) !== String(customer.clientId)) {
            return;
          }
          this.loans = loans.filter((loan) => loan.payable);
        },
        error: (error: unknown) => {
          this.errorMessage = this.extractErrorMessage(error) || 'creditPayment.errors.loanList';
        }
      });
  }

  selectLoan(loan: CreditPaymentLoan): void {
    if (this.isLoadingLoan) {
      return;
    }
    const customerId = this.selectedCustomer?.clientId;
    this.isLoadingLoan = true;
    this.errorMessage = '';
    this.baseTellerService
      .getCreditPaymentLoan(loan.id)
      .pipe(
        finalize(() => {
          this.isLoadingLoan = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (details) => {
          if (
            customerId === undefined ||
            String(this.selectedCustomer?.clientId) !== String(customerId) ||
            String(details.clientId) !== String(customerId) ||
            String(details.id) !== String(loan.id)
          ) {
            return;
          }
          this.selectedLoan = details;
          this.setDenominations();
          this.methodChanged();
        },
        error: (error: unknown) => {
          this.errorMessage = this.extractErrorMessage(error) || 'creditPayment.errors.loanDetails';
        }
      });
  }

  methodChanged(): void {
    this.paymentForm.controls.paymentTypeId.setValue(this.paymentTypes.length === 1 ? this.paymentTypes[0].id : null, {
      emitEvent: false
    });
    this.invalidatePreview();
  }

  lineTotal(denomination: DenominationGroup): string {
    return this.fromUnits(
      this.toUnits(denomination.controls.value.value) * this.toQuantity(denomination.controls.quantity.value)
    );
  }

  requestPreview(): void {
    this.paymentForm.markAllAsTouched();
    this.cashForm.markAllAsTouched();
    this.checkForm.markAllAsTouched();
    if (!this.context || !this.paymentDetailsValid || this.isPreviewing) {
      return;
    }
    this.isPreviewing = true;
    this.errorMessage = '';
    const request = this.buildRequest(false);
    const revision = this.previewRevision;
    this.baseTellerService
      .previewCreditPayment(request)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.isPreviewing = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (preview) => {
          if (revision !== this.previewRevision) return;
          if (
            !preview ||
            String(preview.loanId) !== String(request.loanId) ||
            preview.currencyCode !== request.currencyCode ||
            preview.paymentMethod !== request.paymentMethod ||
            Number(preview.paymentAmount) !== Number(request.amount)
          ) {
            this.errorMessage = 'creditPayment.errors.preview';
            return;
          }
          this.amlTransaction = {
            operation: 'CREDIT_PAYMENT',
            clientId: Number(request.clientId),
            accountId: Number(request.loanId),
            amount: String(request.amount),
            method: request.paymentMethod,
            paymentTypeId: Number(request.paymentTypeId),
            currency: request.currencyCode,
            transactionDate: request.transactionDate
          };
          this.createIdempotencyKey = this.newIdempotencyKey('credit-payment');
          this.preview = preview;
          this.selectedStepIndex = 3;
          this.stepper?.next();
        },
        error: (error: unknown) => {
          if (!this.rejectStaleConfiguration(error)) {
            this.errorMessage = this.extractErrorMessage(error) || 'creditPayment.errors.preview';
          }
        }
      });
  }

  private uncertainPayment?: string;

  // The server replays an existing receipt before enforcing the active-office rule.
  canReplayPayment(): boolean {
    return !!this.uncertainPayment && this.uncertainPayment === JSON.stringify(this.buildRequest(true));
  }

  submitPayment(): void {
    if (this.branchStatus()?.blocked() && !this.canReplayPayment()) return;
    if (!this.amlPostingAvailable || !this.preview || !this.context || !this.canCreate || this.isSubmitting) {
      return;
    }
    this.isSubmitting = true;
    this.errorMessage = '';
    const request = this.buildRequest(true);
    const submitted = JSON.stringify(request);
    this.uncertainPayment = undefined;
    this.baseTellerService
      .createCreditPayment(request)
      .pipe(
        finalize(() => {
          this.isSubmitting = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (receipt) => this.showReceipt(receipt),
        error: (error: unknown) => {
          const status = (error as { status?: number } | null)?.status;
          if (!status || status === 408 || status >= 500) this.uncertainPayment = submitted;
          // Other failures keep the preview and idempotency key so a retry cannot post twice.
          if (!this.rejectStaleConfiguration(error)) {
            this.errorMessage = this.extractErrorMessage(error) || 'creditPayment.errors.submit';
          }
        }
      });
  }

  retrieveReceipt(printAfterLoad = false): void {
    if (!this.receipt || this.isLoadingReceipt) {
      return;
    }
    this.isLoadingReceipt = true;
    this.errorMessage = '';
    this.baseTellerService
      .getCreditPaymentReceipt(this.receipt.receiptNumber)
      .pipe(
        finalize(() => {
          this.isLoadingReceipt = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (receipt) => {
          this.receipt = receipt;
          if (printAfterLoad) {
            setTimeout(() => window.print());
          }
        },
        error: (error: unknown) => {
          this.errorMessage = this.extractErrorMessage(error) || 'creditPayment.errors.receipt';
        }
      });
  }

  screenCheckClearance(): void {
    if (!this.receipt || !this.canClear || !this.canCreate || !this.canTransitionCheck()) return;
    this.clearCheckScreening = {
      operation: 'CREDIT_PAYMENT',
      clientId: Number(this.receipt.clientId),
      accountId: Number(this.receipt.loanId),
      amount: String(this.receipt.amount),
      method: 'CHECK',
      paymentTypeId: Number(this.receipt.paymentTypeId),
      currency: this.receipt.currencyCode,
      transactionDate: this.context?.businessDate ?? this.receipt.businessDate
    };
  }

  clearCheck(): void {
    // The backend decides settlement of an existing check. New payments remain gated.
    if (!this.amlPostingAvailable || !this.canClear || !this.canTransitionCheck() || this.isTransitioning) {
      return;
    }
    this.clearIdempotencyKey ??= this.newIdempotencyKey('credit-check-clear');
    this.transitionCheck(
      this.baseTellerService.clearCreditPaymentCheck(
        this.receipt?.check?.id as FineractId,
        this.transitionRequest(this.clearIdempotencyKey)
      )
    );
  }

  returnCheck(): void {
    this.returnForm.markAllAsTouched();
    if (!this.canReturn || !this.canTransitionCheck() || this.returnForm.invalid || this.isTransitioning) {
      return;
    }
    this.returnIdempotencyKey ??= this.newIdempotencyKey('credit-check-return');
    this.transitionCheck(
      this.baseTellerService.returnCreditPaymentCheck(
        this.receipt?.check?.id as FineractId,
        this.transitionRequest(this.returnIdempotencyKey, this.returnForm.controls.reason.value.trim())
      )
    );
  }

  printReceipt(): void {
    window.print();
  }

  newPayment(): void {
    this.stepper?.reset();
    this.selectedStepIndex = 0;
    this.customerForm.reset({ search: '' });
    this.paymentForm.reset({ paymentMethod: this.availableMethod('CASH'), amount: '', paymentTypeId: null, note: '' });
    this.checkForm.reset({
      bankId: null,
      checkType: '',
      checkNumber: '',
      accountNumber: '',
      routingCode: '',
      classification: 'SUBJECT_TO_COLLECTION'
    });
    this.returnForm.reset({ reason: '' });
    this.customers = [];
    this.loans = [];
    this.selectedCustomer = undefined;
    this.selectedLoan = undefined;
    this.preview = undefined;
    this.receipt = undefined;
    this.denominations.clear();
    this.createIdempotencyKey = this.newIdempotencyKey('credit-payment');
    this.clearIdempotencyKey = undefined;
    this.amlTransaction = null;
    this.clearCheckScreening = null;
    this.returnIdempotencyKey = undefined;
    this.methodChanged();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { receiptNumber: null },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }

  displayDate(value: string | number[] | undefined): string {
    return Array.isArray(value) ? value.join('-') : (value ?? '');
  }

  transactionType(transaction: CreditPaymentTransaction): string {
    return typeof transaction.type === 'string'
      ? transaction.type
      : (transaction.type?.value ?? transaction.type?.code ?? '');
  }

  private buildRequest(includeIdempotencyKey: boolean): CreditPaymentRequest {
    const payment = this.paymentForm.getRawValue();
    const request: CreditPaymentRequest = {
      clientId: this.selectedCustomer?.clientId as FineractId,
      loanId: this.selectedLoan?.id as FineractId,
      paymentMethod: payment.paymentMethod,
      amount: payment.amount,
      currencyCode: this.selectedLoan?.currencyCode ?? '',
      paymentTypeId: payment.paymentTypeId as FineractId,
      transactionDate: this.context?.businessDate ?? '',
      dateFormat: 'yyyy-MM-dd',
      locale: 'en',
      note: payment.note.trim() || undefined
    };
    if (includeIdempotencyKey) {
      request.idempotencyKey = this.createIdempotencyKey;
    }
    if (payment.paymentMethod === 'CASH') {
      request.denominations = this.denominations.controls.map((denomination) => ({
        denominationId: denomination.controls.denominationId.value,
        value: denomination.controls.value.value,
        quantity: Number(this.toQuantity(denomination.controls.quantity.value))
      }));
    } else {
      const check = this.checkForm.getRawValue();
      request.check = {
        bankId: check.bankId as FineractId,
        checkType: check.checkType.trim(),
        checkNumber: check.checkNumber.trim(),
        accountNumber: check.accountNumber.trim() || undefined,
        routingCode: check.routingCode.trim() || undefined,
        classification: check.classification
      };
    }
    return request;
  }

  private transitionRequest(idempotencyKey: string, reason?: string): CreditPaymentTransitionRequest {
    return {
      idempotencyKey,
      transactionDate: this.context?.businessDate ?? this.receipt?.businessDate ?? '',
      dateFormat: 'yyyy-MM-dd',
      locale: 'en',
      reason
    };
  }

  private transitionCheck(request: ReturnType<BaseTellerService['clearCreditPaymentCheck']>): void {
    this.isTransitioning = true;
    this.errorMessage = '';
    request
      .pipe(
        finalize(() => {
          this.isTransitioning = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (receipt) => {
          this.receipt = receipt;
          if (receipt.status === 'CLEARED') {
            this.refreshSelectedLoan();
          }
        },
        error: (error: unknown) => {
          this.errorMessage = this.extractErrorMessage(error) || 'creditPayment.errors.transition';
        }
      });
  }

  private showReceipt(receipt: CreditPaymentReceipt): void {
    this.receipt = receipt;
    this.clearCheckScreening = null;
    this.selectedStepIndex = 4;
    this.stepper?.next();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { receiptNumber: receipt.receiptNumber },
      replaceUrl: true
    });
  }

  private loadReceiptFromUrl(): void {
    const receiptNumber = this.route.snapshot.queryParamMap.get('receiptNumber');
    if (!receiptNumber || !this.canReprint) {
      return;
    }
    this.isLoadingReceipt = true;
    this.baseTellerService
      .getCreditPaymentReceipt(receiptNumber)
      .pipe(
        finalize(() => {
          this.isLoadingReceipt = false;
          this.cdr.markForCheck();
        })
      )
      .subscribe({
        next: (receipt) => this.showReceipt(receipt),
        error: (error: unknown) => {
          this.errorMessage = this.extractErrorMessage(error) || 'creditPayment.errors.receipt';
        }
      });
  }

  /** Re-reads the selected loan; a response for a selection the operator has since changed is discarded. */
  private refreshSelectedLoan(): void {
    const customerId = this.selectedCustomer?.clientId;
    const loanId = this.selectedLoan?.id;
    if (customerId === undefined || loanId === undefined) {
      return;
    }
    this.baseTellerService.getCreditPaymentLoan(loanId).subscribe({
      next: (loan) => {
        if (
          String(this.selectedCustomer?.clientId) !== String(customerId) ||
          String(this.selectedLoan?.id) !== String(loanId) ||
          String(loan.clientId) !== String(customerId) ||
          String(loan.id) !== String(loanId)
        ) {
          return;
        }
        this.selectedLoan = loan;
        this.cdr.markForCheck();
      }
    });
  }

  private canTransitionCheck(): boolean {
    return this.receipt?.status === 'PENDING_COLLECTION' && this.receipt.check?.status === 'PENDING_COLLECTION';
  }

  private applyContext(context: CreditPaymentContext): void {
    this.context = context;
    this.contextIssue = undefined;
    this.configurationActions = [];
    const method = this.availableMethod(this.paymentMethod);
    if (method !== this.paymentMethod) {
      this.paymentForm.controls.paymentMethod.setValue(method, { emitEvent: false });
    }
    this.reconcilePaymentDetails();
  }

  /** No context is kept after a failure, so nothing can be previewed or submitted until a reload succeeds. */
  private rejectContext(issue: CreditPaymentContextIssue): void {
    this.context = undefined;
    this.contextIssue = issue;
    this.configurationActions = CONTEXT_ISSUES[issue].actions.filter((action) => this.hasPermission(action.permission));
    this.invalidatePreview();
  }

  /** A teller-configuration rejection of a preview or payment means the loaded context is stale. */
  private rejectStaleConfiguration(error: unknown): boolean {
    const issue = configurationIssue(error);
    if (issue) {
      this.rejectContext(issue);
    }
    return !!issue;
  }

  /**
   * Keeps only the selections the authoritative configuration still offers. An in-progress payment
   * returns to the payment details step, because any earlier preview no longer applies.
   */
  private reconcilePaymentDetails(): void {
    const paymentTypeId = this.paymentForm.controls.paymentTypeId;
    if (!this.paymentTypes.some((type) => String(type.id) === String(paymentTypeId.value))) {
      paymentTypeId.setValue(this.paymentTypes.length === 1 ? this.paymentTypes[0].id : null, { emitEvent: false });
    }
    if (!this.selectedBank) {
      this.checkForm.controls.bankId.setValue(null, { emitEvent: false });
    }
    if (this.selectedLoan && !this.receipt) {
      const configured = this.loanDenominations().map(
        (denomination) => `${denomination.identifier}:${denomination.value}`
      );
      const current = this.denominations.controls.map(
        (denomination) => `${denomination.controls.denominationId.value}:${denomination.controls.value.value}`
      );
      if (configured.join() !== current.join()) {
        this.setDenominations();
      }
      this.refreshSelectedLoan();
      this.selectedStepIndex = Math.min(this.selectedStepIndex, 2);
    }
    this.invalidatePreview();
  }

  private paymentTypesFor(method: CreditPaymentMethod): BaseTellerOption[] {
    const isCash = method === 'CASH';
    return (this.context?.paymentTypes ?? []).filter((type) => type.isCashPayment === isCash);
  }

  private methodAvailable(method: CreditPaymentMethod): boolean {
    return this.paymentTypesFor(method).length > 0 && (method === 'CASH' || this.banks.length > 0);
  }

  /** Cash and check are configured independently: keep the preferred method unless only the other works. */
  private availableMethod(preferred: CreditPaymentMethod): CreditPaymentMethod {
    const alternative: CreditPaymentMethod = preferred === 'CASH' ? 'CHECK' : 'CASH';
    return !this.methodAvailable(preferred) && this.methodAvailable(alternative) ? alternative : preferred;
  }

  private loanDenominations(): CreditPaymentDenominationConfiguration[] {
    const currency = this.selectedLoan?.currencyCode;
    return (this.context?.denominations ?? []).filter((denomination) => denomination.currencyCode === currency);
  }

  private setDenominations(): void {
    this.denominations.clear();
    this.loanDenominations().forEach((denomination) => this.denominations.push(this.denominationControl(denomination)));
  }

  private denominationControl(denomination: CreditPaymentDenominationConfiguration): DenominationGroup {
    return this.formBuilder.group({
      denominationId: new FormControl(denomination.identifier, { nonNullable: true }),
      value: new FormControl(String(denomination.value), { nonNullable: true }),
      quantity: new FormControl<number | null>(0, [
        Validators.required,
        Validators.min(0),
        Validators.pattern(/^\d+$/)
      ])
    });
  }

  private resetCustomerSelection(): void {
    this.customers = [];
    this.loans = [];
    this.selectedCustomer = undefined;
    this.selectedLoan = undefined;
    this.denominations.clear();
    this.invalidatePreview();
  }

  private invalidatePreview(): void {
    this.previewRevision++;
    this.amlTransaction = null;
    if (this.receipt) {
      return;
    }
    this.preview = undefined;
  }

  private hasPermission(permission: string): boolean {
    if (!environment.productionModeEnableRBAC) {
      return true;
    }
    const permissions = this.authenticationService.getCredentials()?.permissions ?? [];
    return (
      permissions.includes('ALL_FUNCTIONS') ||
      (permission.startsWith('READ_') && permissions.includes('ALL_FUNCTIONS_READ')) ||
      permissions.includes(permission)
    );
  }

  private extractErrorMessage(error: unknown): string {
    const response = error as {
      error?: {
        defaultUserMessage?: string;
        developerMessage?: string;
        message?: string;
        errors?: Array<{ defaultUserMessage?: string; developerMessage?: string }>;
      };
    };
    return (
      response?.error?.errors?.[0]?.defaultUserMessage ||
      response?.error?.errors?.[0]?.developerMessage ||
      response?.error?.defaultUserMessage ||
      response?.error?.developerMessage ||
      response?.error?.message ||
      ''
    );
  }

  private toUnits(value: unknown): bigint {
    const match = String(value ?? '0')
      .trim()
      .match(/^(-?)(\d+)(?:\.(\d{1,6}))?$/);
    if (!match) {
      return 0n;
    }
    const units = BigInt(match[2]) * 1_000_000n + BigInt((match[3] ?? '').padEnd(6, '0'));
    return match[1] ? -units : units;
  }

  private fromUnits(units: bigint): string {
    const negative = units < 0n;
    const absolute = negative ? -units : units;
    const fraction = String(absolute % 1_000_000n)
      .padStart(6, '0')
      .replace(/0+$/, '');
    return `${negative ? '-' : ''}${absolute / 1_000_000n}${fraction ? `.${fraction}` : ''}`;
  }

  private toQuantity(value: unknown): bigint {
    const normalized = String(value ?? '0').trim();
    return /^\d+$/.test(normalized) ? BigInt(normalized) : 0n;
  }

  private newIdempotencyKey(prefix: string): string {
    return globalThis.crypto?.randomUUID?.() ?? `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
}
