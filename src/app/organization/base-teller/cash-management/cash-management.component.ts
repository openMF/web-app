/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { Location } from '@angular/common';
import { Clipboard } from '@angular/cdk/clipboard';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormArray, FormControl, FormGroup, ValidatorFn, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { TranslateService, _ as extract } from '@ngx-translate/core';
import { catchError, finalize, forkJoin, of } from 'rxjs';

import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import { SettingsService } from 'app/settings/settings.service';
import { STANDALONE_SHARED_IMPORTS } from 'app/standalone-shared.module';
import { environment } from 'environments/environment';
import { BaseTellerService, CashAllocationType, FineractId } from '../base-teller.service';
import {
  CashHolding,
  CashManagementStatus,
  CashOperation,
  CashOperationRequest,
  CashOperationType,
  CashierCheck,
  CashierClosingContext,
  CashierClosingReceipt,
  CashierClosingRequest,
  CashierClosingStatus,
  CashierOption,
  CurrencyOption,
  GlobalCashCount,
  TellerOption
} from './cash-management.models';

import { addDecimal, decimalToString, subtractDecimal, toDecimal } from '../workspace/teller-decimal';
import { toUnits } from '../cash-exchange/cash-exchange.models';

const NO_AMOUNT = { units: 0n, scale: 0 };
const SETTLE_CASH_PERMISSION = 'SETTLECASHFROMCASHIER_TELLER';

/** A value the exact arithmetic cannot represent would preview as zero but still be submitted. */
const supportedDecimal: ValidatorFn = ({ value }) =>
  value == null || toDecimal(value) ? null : { unsupportedDecimal: true };

type ClosingIdentity = Pick<
  CashierClosingContext,
  'cashierId' | 'officeId' | 'tellerId' | 'currencyCode' | 'businessDate'
>;

type CashManagementView = 'closing' | 'global' | 'deposit-in-transit' | 'bank-deposit' | 'history' | 'holdings';
type DenominationGroup = FormGroup<{
  value: FormControl<number | null>;
  quantity: FormControl<number | null>;
}>;

const CLOSING_REJECTIONS = new Set([
  'business.date.invalid',
  'business.date.required',
  'cashier.required',
  'closing.context.required',
  'error.msg.office.disabled',
  'cashier.not.found',
  'cashier.not.allocated',
  'cashier.office.forbidden',
  'currency.required',
  'currency.unsupported',
  'denomination.required',
  'denomination.value.invalid',
  'denomination.precision.invalid',
  'denomination.quantity.invalid',
  'denomination.duplicate',
  'check.duplicate',
  'check.id.invalid',
  'check.ineligible',
  'closing.accounting.period.closed',
  'closing.multi.deposit.session.active',
  'closing.balance.negative'
]);

@Component({
  selector: 'mifosx-cash-management',
  templateUrl: './cash-management.component.html',
  styleUrls: ['./cash-management.component.scss'],
  imports: [
    ...STANDALONE_SHARED_IMPORTS,
    MatIconModule,
    MatPaginatorModule,
    MatProgressSpinnerModule,
    MatTableModule,
    MatTabsModule
  ],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CashManagementComponent implements OnInit {
  readonly registerStatusLabels = {
    NOT_OPENED: extract('web1232.closing.registerStatus.NOT_OPENED'),
    OPEN: extract('web1232.closing.registerStatus.OPEN'),
    COMPLETED: extract('web1232.closing.registerStatus.COMPLETED'),
    UNAVAILABLE: extract('web1232.closing.registerStatus.UNAVAILABLE')
  };
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private location = inject(Location);
  private clipboard = inject(Clipboard);
  private alerts = inject(AlertService);
  private service = inject(BaseTellerService);
  private authenticationService = inject(AuthenticationService);
  private settingsService = inject(SettingsService);
  private dialog = inject(MatDialog);
  private translate = inject(TranslateService);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  readonly view = (this.route.snapshot.data['view'] ?? 'closing') as CashManagementView;
  readonly closingColumns = [
    'cashier',
    'expected',
    'cash',
    'checks',
    'actual',
    'difference',
    'status'
  ];
  readonly historyColumns = [
    'reference',
    'businessDate',
    'cashier',
    'type',
    'currency',
    'amount',
    'status'
  ];
  readonly holdingColumns = [
    'cashier',
    'currency',
    'opening',
    'inflows',
    'outflows',
    'settlements',
    'balance',
    'status'
  ];
  readonly pageSize = 25;

  contextForm = new FormGroup({
    businessDate: new FormControl<Date | string | null>(
      this.formatDate(this.settingsService.businessDate),
      Validators.required
    ),
    tellerId: new FormControl<FineractId | null>(null, Validators.required),
    cashierId: new FormControl<FineractId | null>(null, Validators.required),
    currencyCode: new FormControl<string>('', { nonNullable: true, validators: Validators.required })
  });
  assetForm = new FormGroup({
    denominations: new FormArray<DenominationGroup>([]),
    checkIds: new FormControl<FineractId[]>([], { nonNullable: true }),
    description: new FormControl<string>('', { nonNullable: true })
  });
  globalForm = new FormGroup({
    businessDate: new FormControl<Date | string | null>(this.formatDate(this.settingsService.businessDate)),
    currencyCode: new FormControl<string>('', { nonNullable: true })
  });
  historyForm = new FormGroup({
    fromDate: new FormControl<Date | string | null>(null),
    toDate: new FormControl<Date | string | null>(null),
    cashierId: new FormControl<FineractId | null>(null),
    currencyCode: new FormControl<string>('', { nonNullable: true }),
    status: new FormControl<CashManagementStatus | ''>('', { nonNullable: true }),
    transactionType: new FormControl<CashOperationType | ''>('', { nonNullable: true }),
    q: new FormControl<string>('', { nonNullable: true })
  });
  holdingsForm = new FormGroup({
    businessDate: new FormControl<Date | string | null>(this.formatDate(this.settingsService.businessDate)),
    cashierId: new FormControl<FineractId | null>(null),
    currencyCode: new FormControl<string>('', { nonNullable: true })
  });

  tellers: TellerOption[] = [];
  cashiers: CashierOption[] = [];
  currencies: CurrencyOption[] = [];
  closingContext?: CashierClosingContext;
  closingReceipt?: CashierClosingReceipt;
  operationReceipt?: CashOperation;
  globalCount?: GlobalCashCount;
  history: CashOperation[] = [];
  historyTotal = 0;
  historyOffset = 0;
  holdings: CashHolding[] = [];
  errorMessage = '';
  isLoading = false;
  isSubmitting = false;
  hasLoaded = false;
  private idempotencyKey = this.newIdempotencyKey();
  private retryAction?: () => void;
  private contextRequestVersion = 0;
  private hasUnresolvedSubmission = false;
  private unresolvedOperation?: CashOperationRequest;
  isConfirming = false;
  private confirmation?: { close: () => void };
  private pendingClosing?: {
    request: CashierClosingRequest;
    context: CashierClosingContext;
    provisioningOperation?: CashAllocationType;
  };
  private selfAuthorizationRejected = false;
  private closingRejection?: string;
  private linkedOfficeId?: string;
  private provisioningOperation?: CashAllocationType;
  private recoveryChecked = false;

  get hasRetryAction(): boolean {
    return !!this.retryAction;
  }

  get hasClosingPermission(): boolean {
    return [
      'READ_CASHIER_CLOSING',
      'CREATE_CASHIER_CLOSING',
      'AUTHORIZE_CASHIER_CLOSING'
    ].every((permission) => this.hasExplicitPermission(permission));
  }

  /** Native Fineract settlement is invoked only when both declared and ledger cash are positive. */
  get needsSettlementPermission(): boolean {
    const context = this.closingContext;
    if (!context || this.hasExplicitPermission(SETTLE_CASH_PERMISSION)) return false;
    const ledgerCash = subtractDecimal(
      toDecimal(context.expectedAmount) ?? NO_AMOUNT,
      this.checkTotal(context.eligibleChecks)
    );
    return this.cashAmount.units > 0n && ledgerCash.units > 0n;
  }

  get needsSupervisorHandover(): boolean {
    return (
      this.needsDifferentAuthorizer ||
      !this.hasClosingPermission ||
      this.needsSettlementPermission ||
      this.closingRejection === 'error.msg.not.authorized' ||
      this.closingRejection === SETTLE_CASH_PERMISSION
    );
  }

  get closingBlocker(): string | undefined {
    if (this.isLoading) return extract('web1232.states.loading');
    if (this.isSubmitting) return extract('web1232.states.submitting');
    if (this.isConfirming) return undefined;
    if (this.hasUnresolvedSubmission) return extract('web1232.closing.unresolved');
    if (this.contextForm.invalid) return extract('web1232.closing.selectRegister');
    switch (this.registerStatus) {
      case 'UNAVAILABLE':
        return extract('web1232.closing.statusUnavailable');
      case 'NOT_OPENED':
        return extract('web1232.closing.notOpened');
      case 'COMPLETED':
        return extract('web1232.closing.closed');
    }
    if (this.needsDifferentAuthorizer) return extract('web1232.closing.selfAuthorizationRejected');
    if (!this.hasClosingPermission) return extract('web1232.closing.missingClosingPermission');
    if (this.needsSettlementPermission) return extract('web1232.closing.missingSettlementPermission');
    if (this.closingRejection) return this.closingErrorMessage(this.closingRejection);
    if (!this.validClosingInputs()) return extract('web1232.closing.invalidCount');
    return undefined;
  }

  get provisioningReturnQuery() {
    const register = this.closingContext ?? this.closingReceipt;
    if (
      this.registerStatus !== 'COMPLETED' ||
      !register ||
      !this.hasPermission('READ_BASE_TELLER_CASH_ALLOCATION') ||
      String(register.officeId) !== String(this.authenticationService.getCredentials()?.officeId)
    )
      return undefined;
    const { officeId, tellerId, cashierId, currencyCode } = register;
    return { officeId, tellerId, cashierId, currencyCode, operationType: this.provisioningOperation };
  }

  get needsDifferentAuthorizer(): boolean {
    const staffId = this.authenticationService.getCredentials()?.staffId;
    const selected = this.cashiers.find(({ id }) => String(id) === String(this.closingContext?.cashierId));
    return this.selfAuthorizationRejected || (staffId != null && String(selected?.staffId) === String(staffId));
  }

  get registerStatus(): CashierClosingStatus | 'UNAVAILABLE' {
    if (this.completedReceiptMatches()) return 'COMPLETED';
    const context = this.closingContext;
    if (!this.hasLoaded || !context || !this.contextMatches(context) || !this.validPosition(context))
      return 'UNAVAILABLE';
    if (context.registerStatus === 'COMPLETED' && context.status === 'COMPLETED') return 'COMPLETED';
    if (context.status !== 'OPEN') return 'UNAVAILABLE';
    return context.registerStatus === 'OPEN' || context.registerStatus === 'NOT_OPENED'
      ? context.registerStatus
      : 'UNAVAILABLE';
  }

  get closingInputsDisabled(): boolean {
    return (
      this.view === 'closing' &&
      (this.registerStatus !== 'OPEN' ||
        this.isLoading ||
        this.isSubmitting ||
        this.isConfirming ||
        !!this.pendingClosing)
    );
  }

  get closingUnresolved(): boolean {
    return !!this.pendingClosing && !this.isSubmitting;
  }

  get canRetryClosing(): boolean {
    return (
      this.closingUnresolved &&
      this.recoveryChecked &&
      !this.isLoading &&
      this.hasClosingPermission &&
      !this.needsDifferentAuthorizer &&
      !this.needsSettlementPermission &&
      this.registerStatus === 'OPEN' &&
      this.positionSnapshot(this.closingContext) === this.positionSnapshot(this.pendingClosing?.context)
    );
  }

  get denominations(): FormArray<DenominationGroup> {
    return this.assetForm.controls.denominations;
  }

  get isOperation(): boolean {
    return this.view === 'deposit-in-transit' || this.view === 'bank-deposit';
  }

  get operationType(): CashOperationType {
    return this.view === 'bank-deposit' ? 'BANK_DEPOSIT' : 'DEPOSIT_IN_TRANSIT';
  }

  get canFinalizeClosing(): boolean {
    return this.view === 'closing' && !this.isConfirming && !this.closingBlocker;
  }

  get canCreateDeposit(): boolean {
    return this.hasPermission('CREATE_CASH_DEPOSIT');
  }

  get cashPreview(): number {
    return Number(decimalToString(this.cashAmount));
  }

  get selectedChecks(): CashierCheck[] {
    const selected = new Set(this.assetForm.controls.checkIds.value.map(String));
    return (this.closingContext?.eligibleChecks ?? []).filter((check: CashierCheck) => selected.has(String(check.id)));
  }

  get checkPreview(): number {
    return Number(decimalToString(this.checkTotal(this.selectedChecks)));
  }

  get differencePreview(): number {
    const expected = toDecimal(this.closingContext?.expectedAmount) ?? NO_AMOUNT;
    return Number(
      decimalToString(subtractDecimal(addDecimal(this.cashAmount, this.checkTotal(this.selectedChecks)), expected))
    );
  }

  get closingDigits(): string | undefined {
    const precision = this.closingPrecision;
    return precision == null ? undefined : `1.${precision}-${precision}`;
  }

  private get closingPrecision(): number | undefined {
    return this.currencies.find(({ code }) => code === this.closingContext?.currencyCode)?.decimalPlaces;
  }

  private get cashAmount() {
    return this.denominations.controls.reduce((sum, control) => {
      const value = this.lineAmount(control);
      return addDecimal(sum, value);
    }, NO_AMOUNT);
  }

  private checkTotal(checks: CashierCheck[]) {
    return checks.reduce((sum, check) => addDecimal(sum, toDecimal(check.amount) ?? NO_AMOUNT), NO_AMOUNT);
  }

  ngOnInit(): void {
    if (this.view === 'closing' || this.isOperation) {
      this.contextForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.invalidateContext());
      this.assetForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.confirmation?.close());
      this.addDenomination();
      if (this.view === 'closing') {
        this.restorePendingClosing();
        if (!this.hasUnresolvedSubmission) this.selectLinkedRegister();
      }
    }
    this.destroyRef.onDestroy(() => this.confirmation?.close());
    this.loadOptions();
    if (this.view === 'global') {
      this.loadGlobalCount();
    } else if (this.view === 'history') {
      this.loadHistory();
    } else if (this.view === 'holdings') {
      this.loadHoldings();
    }
  }

  loadOptions(): void {
    this.isLoading = true;
    const selection = this.contextForm.getRawValue();
    forkJoin({
      tellers: this.service.getCashManagementTellers({ localErrors: true }).pipe(catchError(() => of(null))),
      currencies: this.service.getCashManagementCurrencies({ localErrors: true }).pipe(catchError(() => of(null))),
      cashiers:
        selection.tellerId == null
          ? of(undefined)
          : this.service
              .getCashManagementCashiers(selection.tellerId, { localErrors: true })
              .pipe(catchError(() => of(null)))
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ tellers, currencies, cashiers }) => {
          this.tellers = Array.isArray(tellers) ? tellers : (tellers?.pageItems ?? []);
          this.currencies = currencies?.selectedCurrencyOptions ?? [];
          if (cashiers) this.cashiers = Array.isArray(cashiers) ? cashiers : (cashiers.cashiers ?? []);
          this.finishLoading();
          if (selection.cashierId != null) this.loadContext();
          else if (!tellers || !currencies) {
            this.errorMessage ||= extract('web1232.errors.options');
            this.retryAction = () => this.loadOptions();
          }
        }
      });
  }

  private selectLinkedRegister(): void {
    const query = this.route.snapshot.queryParamMap;
    const tellerId = Number(query?.get('tellerId'));
    const cashierId = Number(query?.get('cashierId'));
    const currencyCode = query?.get('currencyCode') ?? '';
    const businessDate = query?.get('businessDate') ?? '';
    const officeId = query?.get('officeId');
    const tenant = query?.get('tenant');
    if (tenant && tenant !== this.settingsService.tenantIdentifier) {
      this.errorMessage = extract('web1232.closing.wrongTenant');
      return;
    }
    if (
      Number.isSafeInteger(tellerId) &&
      tellerId > 0 &&
      Number.isSafeInteger(cashierId) &&
      cashierId > 0 &&
      /^[A-Z]{3}$/.test(currencyCode) &&
      /^\d{4}-\d{2}-\d{2}$/.test(businessDate)
    ) {
      this.linkedOfficeId = officeId ?? undefined;
      this.provisioningOperation = this.readProvisioningOperation(query?.get('operationType'));
      this.contextForm.setValue({ tellerId, cashierId, currencyCode, businessDate }, { emitEvent: false });
    }
  }

  private readProvisioningOperation(value: unknown): CashAllocationType | undefined {
    return value === 'HEAD_CASHIER_ALLOCATION' || value === 'OPERATIONAL_TELLER_ALLOCATION' ? value : undefined;
  }

  copyRegisterLink(): void {
    const context = this.closingContext;
    if (!context || this.registerStatus !== 'OPEN') return;
    const { officeId, tellerId, cashierId, currencyCode, businessDate } = context;
    const target = this.router.createUrlTree(['/organization/base-teller/cash-register-closing'], {
      queryParams: {
        officeId,
        tellerId,
        cashierId,
        currencyCode,
        businessDate,
        tenant: this.settingsService.tenantIdentifier,
        operationType: this.provisioningOperation
      }
    });
    const url = this.location.prepareExternalUrl(this.router.serializeUrl(target));
    const copied = this.clipboard.copy(new URL(url, window.location.href).href);
    this.alerts.alert({
      type: this.translate.instant('errors.clipboard.type'),
      message: copied ? 'errors.clipboard.copied' : 'errors.clipboard.copyFailed'
    });
  }

  tellerChanged(tellerId: FineractId | null): void {
    this.prepareRequest();
    this.cashiers = [];
    this.contextForm.controls.cashierId.reset();
    if (tellerId === null) {
      return;
    }
    this.isLoading = true;
    this.service
      .getCashManagementCashiers(tellerId, { localErrors: true })
      .pipe(finalize(() => this.finishLoading()))
      .subscribe({
        next: (response) => (this.cashiers = Array.isArray(response) ? response : (response.cashiers ?? [])),
        error: (error: unknown) => this.setError(error, 'web1232.errors.cashiers', () => this.tellerChanged(tellerId))
      });
  }

  loadContext(preserveReceipt = false): void {
    if (this.isSubmitting || this.isConfirming) return;
    this.prepareRequest(this.hasUnresolvedSubmission);
    this.recoveryChecked = false;
    this.contextForm.markAllAsTouched();
    if (this.contextForm.invalid) {
      return;
    }
    const requestVersion = ++this.contextRequestVersion;
    this.closingContext = undefined;
    this.hasLoaded = false;
    if (!preserveReceipt && !this.completedReceiptMatches()) this.closingReceipt = undefined;
    const value = this.contextForm.getRawValue();
    this.isLoading = true;
    this.service
      .getCashierClosingContext(
        value.cashierId as FineractId,
        value.currencyCode,
        this.formatDate(value.businessDate),
        {
          localErrors: true
        }
      )
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (requestVersion === this.contextRequestVersion) {
            this.finishLoading();
          }
        })
      )
      .subscribe({
        next: (context: CashierClosingContext) => {
          if (requestVersion !== this.contextRequestVersion) {
            return;
          }
          if (!this.contextMatches(context) || !this.validPosition(context)) {
            this.errorMessage = this.contextMatches(context)
              ? extract('web1232.closing.statusUnavailable')
              : extract('web1232.closing.registerMismatch');
            this.retryAction = () => this.loadContext(true);
            return;
          }
          this.closingContext = context;
          if (!this.pendingClosing) {
            const eligible = new Set(context.eligibleChecks.map(({ id }) => String(id)));
            const checks = this.assetForm.controls.checkIds;
            checks.setValue(checks.value.filter((id) => eligible.has(String(id))));
          }
          this.hasLoaded = true;
          this.recoveryChecked = !!this.pendingClosing;
          if (!this.hasUnresolvedSubmission) {
            this.idempotencyKey = this.newIdempotencyKey();
          }
          if (this.view === 'closing' && context.registerStatus === 'COMPLETED' && context.closingId) {
            this.fetchCompletedReceipt(context.closingId, requestVersion);
          }
        },
        error: (error: unknown) => {
          if (requestVersion === this.contextRequestVersion) {
            this.setContextError(error);
          }
        }
      });
  }

  addDenomination(): void {
    if (this.view === 'closing' && (this.pendingClosing || this.isSubmitting || this.isConfirming)) return;
    this.denominations.push(
      new FormGroup({
        value: new FormControl<number | null>(null, [
          Validators.required,
          Validators.min(0.000001),
          supportedDecimal
        ]),
        quantity: new FormControl<number | null>(0, [
          Validators.required,
          Validators.min(0),
          Validators.max(Number.MAX_SAFE_INTEGER),
          Validators.pattern(/^\d+$/)
        ])
      })
    );
  }

  removeDenomination(index: number): void {
    if (this.closingInputsDisabled) return;
    this.denominations.removeAt(index);
  }

  lineTotal(control: AbstractControl): number {
    return Number(decimalToString(this.lineAmount(control)));
  }

  private lineAmount(control: AbstractControl) {
    const value = toDecimal(control.get('value')?.value);
    const quantity = control.get('quantity')?.value;
    return value && Number.isSafeInteger(quantity) ? { ...value, units: value.units * BigInt(quantity) } : NO_AMOUNT;
  }

  reviewAndSubmit(): void {
    this.assetForm.markAllAsTouched();
    if (
      this.isSubmitting ||
      this.isConfirming ||
      this.assetForm.invalid ||
      !this.closingContext ||
      (this.view === 'closing' && !this.canFinalizeClosing) ||
      (this.isOperation && !this.canCreateDeposit)
    ) {
      return;
    }
    this.prepareRequest();
    const snapshot = this.reviewSnapshot();
    const version = this.contextRequestVersion;
    this.isConfirming = true;
    const dialogRef = this.dialog.open(ConfirmationDialogComponent, {
      data: {
        heading: this.translate.instant(
          this.isOperation ? `web1232.views.${this.view}` : 'web1232.closing.confirmTitle'
        ),
        dialogContext: this.translate.instant(
          this.isOperation ? 'web1232.operation.confirmText' : 'web1232.closing.confirmText',
          {
            cashier: this.closingContext.cashierName,
            teller: this.closingContext.tellerName,
            office: this.closingContext.officeName,
            date: this.closingContext.businessDate,
            currency: this.closingContext.currencyCode,
            expected: this.closingContext.expectedAmount,
            cash: this.cashPreview,
            checks: this.checkPreview,
            difference: this.differencePreview
          }
        ),
        type: 'warn'
      }
    });
    this.confirmation = dialogRef;
    dialogRef
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((result: { confirm?: boolean } | undefined) => {
        this.isConfirming = false;
        this.confirmation = undefined;
        if (result?.confirm && version === this.contextRequestVersion && snapshot === this.reviewSnapshot()) {
          this.isOperation ? this.submitOperation() : this.submitClosing(snapshot);
        }
        this.cdr.markForCheck();
      });
  }

  /** Recheck the same authoritative position after confirmation and immediately before dispatch. */
  submitClosing(reviewed = this.reviewSnapshot()): void {
    const context = this.closingContext;
    if (!context || !this.canFinalizeClosing || reviewed !== this.reviewSnapshot()) return;
    const version = this.contextRequestVersion;
    this.prepareRequest();
    this.isSubmitting = true;
    this.service
      .getCashierClosingContext(context.cashierId, context.currencyCode, context.businessDate, { localErrors: true })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated: CashierClosingContext) => {
          if (version !== this.contextRequestVersion) {
            this.finishSubmitting();
            return;
          }
          this.closingContext = this.contextMatches(updated) && this.validPosition(updated) ? updated : undefined;
          this.hasLoaded = !!this.closingContext;
          if (
            !this.hasClosingPermission ||
            this.needsDifferentAuthorizer ||
            this.needsSettlementPermission ||
            this.registerStatus !== 'OPEN' ||
            !this.validClosingInputs() ||
            reviewed !== this.reviewSnapshot()
          ) {
            this.errorMessage = extract('web1232.closing.contextChanged');
            if (this.registerStatus === 'COMPLETED' && updated.closingId) {
              this.fetchCompletedReceipt(updated.closingId, version);
            }
            this.finishSubmitting();
            return;
          }
          const request: CashierClosingRequest = {
            idempotencyKey: this.idempotencyKey,
            cashierId: updated.cashierId,
            businessDate: updated.businessDate,
            currencyCode: updated.currencyCode,
            denominations: this.denominationPayload(),
            checkIds: [...this.assetForm.controls.checkIds.value]
          };
          this.pendingClosing = {
            request,
            context: { ...updated, eligibleChecks: updated.eligibleChecks.map((check) => ({ ...check })) },
            provisioningOperation: this.provisioningOperation
          };
          if (!this.savePendingClosing()) {
            this.pendingClosing = undefined;
            this.errorMessage = extract('web1232.closing.recoveryUnavailable');
            this.finishSubmitting();
            return;
          }
          this.contextForm.disable({ emitEvent: false });
          this.assetForm.disable({ emitEvent: false });
          this.hasUnresolvedSubmission = true;
          this.postClosing(false);
        },
        error: (error: unknown) => {
          if (version === this.contextRequestVersion) {
            this.closingContext = undefined;
            this.hasLoaded = false;
            this.setContextError(error);
          }
          this.finishSubmitting();
        }
      });
  }

  retryPendingClosing(): void {
    if (!this.canRetryClosing) return;
    this.prepareRequest();
    this.isSubmitting = true;
    this.postClosing(true);
  }

  private postClosing(recovery: boolean): void {
    const { request, context } = this.pendingClosing!;
    this.recoveryChecked = false;
    this.service
      .closeCashier(request)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.finishSubmitting())
      )
      .subscribe({
        next: (receipt: CashierClosingReceipt) => {
          if (this.validCompletedReceipt(receipt, context)) this.acceptCompletedReceipt(receipt);
          this.finishSubmitting();
          this.loadContext(true);
        },
        error: (error: unknown) => {
          const code = this.closingRejectionCode(error);
          this.finishSubmitting();
          if (recovery || !code) {
            this.loadContext(true);
            return;
          }
          this.clearPendingClosing();
          if (code === 'closing.not.opened' || code === 'closing.already.completed') {
            this.loadContext(true);
            return;
          }
          this.selfAuthorizationRejected = code === 'closing.self.authorization.forbidden';
          if (
            code === 'error.msg.not.authorized' ||
            code === SETTLE_CASH_PERMISSION ||
            code === 'closing.accounting.period.closed' ||
            code === 'closing.multi.deposit.session.active' ||
            code === 'closing.balance.negative' ||
            code === 'error.msg.office.disabled'
          )
            this.closingRejection = code;
          this.errorMessage = this.closingErrorMessage(code);
          if (this.closingRejection) this.retryAction = () => this.loadContext(true);
        }
      });
  }

  private setContextError(error: unknown): void {
    const code = this.closingRejectionCode(error);
    const response = error as { status?: number };
    this.errorMessage = this.completedReceiptMatches()
      ? extract('web1232.closing.refreshFailed')
      : code === 'error.msg.not.authorized'
        ? extract('web1232.closing.missingReadPermission')
        : code
          ? this.closingErrorMessage(code)
          : response.status === 0 || (response.status ?? 0) >= 500
            ? extract('web1232.closing.apiUnavailable')
            : extract('web1232.closing.statusUnavailable');
    this.retryAction = () => this.loadContext(true);
  }

  private closingErrorMessage(code: string): string {
    switch (code) {
      case 'closing.self.authorization.forbidden':
        return extract('web1232.closing.selfAuthorizationRejected');
      case 'error.msg.not.authorized':
        return extract('web1232.closing.missingClosingPermission');
      case SETTLE_CASH_PERMISSION:
        return extract('web1232.closing.missingSettlementPermission');
      case 'cashier.office.forbidden':
        return extract('web1232.closing.officeForbidden');
      case 'error.msg.office.disabled':
        return extract('branch.disabled');
      case 'closing.accounting.period.closed':
        return extract('web1232.closing.accountingPeriodClosed');
      case 'closing.multi.deposit.session.active':
        return extract('web1232.closing.multiDepositActive');
      case 'closing.balance.negative':
        return extract('web1232.closing.negativeLedger');
      default:
        if (code.startsWith('denomination.') || code.startsWith('check.')) {
          return extract('web1232.closing.invalidCount');
        }
        return extract('web1232.closing.registerMismatch');
    }
  }

  private closingRejectionCode(error: unknown): string | undefined {
    const response = error as {
      status?: number;
      error?: {
        userMessageGlobalisationCode?: string;
        errors?: Array<{ userMessageGlobalisationCode?: string; developerMessage?: string }>;
      };
    };
    if (response.status !== 403 && response.status !== 400) return undefined;
    const prefix = 'error.msg.base.teller.';
    const errors = Array.isArray(response.error?.errors) ? response.error.errors : [];
    if (
      errors.some(
        (item) =>
          item.userMessageGlobalisationCode === 'error.msg.not.authorized' &&
          item.developerMessage?.endsWith(`: ${SETTLE_CASH_PERMISSION}`)
      )
    )
      return SETTLE_CASH_PERMISSION;
    return [
      ...errors.map((item) => item.userMessageGlobalisationCode),
      response.error?.userMessageGlobalisationCode
    ]
      .filter((code): code is string => typeof code === 'string')
      .map((code) => (code.startsWith(prefix) ? code.slice(prefix.length) : code))
      .find(
        (code) =>
          code === 'closing.self.authorization.forbidden' ||
          code === 'error.msg.not.authorized' ||
          code === 'closing.not.opened' ||
          code === 'closing.already.completed' ||
          CLOSING_REJECTIONS.has(code)
      );
  }

  submitOperation(): void {
    const context = this.closingContext;
    if (!context || !this.canCreateDeposit || this.isSubmitting || this.isConfirming) {
      return;
    }
    const request: CashOperationRequest = {
      idempotencyKey: this.idempotencyKey,
      transactionType: this.operationType,
      cashierId: context.cashierId,
      businessDate: context.businessDate,
      currencyCode: context.currencyCode,
      denominations: this.denominationPayload(),
      checkIds: [...this.assetForm.controls.checkIds.value],
      description: this.assetForm.controls.description.value || null
    };
    if (this.unresolvedOperation && JSON.stringify(request) !== JSON.stringify(this.unresolvedOperation)) {
      this.errorMessage = 'web1232.errors.notCompleted';
      return;
    }
    const version = this.contextRequestVersion;
    this.prepareRequest();
    this.unresolvedOperation = request;
    this.hasUnresolvedSubmission = true;
    this.isSubmitting = true;
    this.service
      .createCashOperation(request)
      .pipe(finalize(() => this.finishSubmitting()))
      .subscribe({
        next: (receipt: CashOperation) => {
          if (version === this.contextRequestVersion) this.operationReceipt = receipt;
          if (receipt.status !== 'COMPLETED') {
            this.errorMessage = 'web1232.errors.notCompleted';
            this.retryAction = () => this.reviewAndSubmit();
          } else {
            this.unresolvedOperation = undefined;
            this.hasUnresolvedSubmission = false;
            this.idempotencyKey = this.newIdempotencyKey();
          }
        },
        error: (error: unknown) => this.setError(error, 'web1232.errors.operation', () => this.reviewAndSubmit())
      });
  }

  loadReceipt(): void {
    if (!this.closingReceipt || this.isSubmitting) {
      return;
    }
    const expected = this.closingReceipt;
    const version = this.contextRequestVersion;
    this.prepareRequest();
    this.isLoading = true;
    this.service
      .getCashierClosing(expected.id)
      .pipe(finalize(() => this.finishLoading()))
      .subscribe({
        next: (receipt: CashierClosingReceipt) => {
          if (
            version === this.contextRequestVersion &&
            this.contextMatches(receipt) &&
            this.validCompletedReceipt(receipt, expected) &&
            String(receipt.id) === String(expected.id)
          )
            this.acceptCompletedReceipt(receipt);
        },
        error: (error: unknown) => this.setError(error, 'web1232.errors.receipt', () => this.loadReceipt())
      });
  }

  loadGlobalCount(): void {
    this.prepareRequest();
    const value = this.globalForm.getRawValue();
    this.isLoading = true;
    this.hasLoaded = false;
    this.service
      .getGlobalCashCount(this.formatDate(value.businessDate), value.currencyCode || undefined)
      .pipe(finalize(() => this.finishLoading()))
      .subscribe({
        next: (result: GlobalCashCount) => {
          this.globalCount = result;
          this.hasLoaded = true;
        },
        error: (error: unknown) => this.setError(error, 'web1232.errors.global', () => this.loadGlobalCount())
      });
  }

  loadHistory(event?: PageEvent): void {
    this.prepareRequest();
    if (event) {
      this.historyOffset = event.pageIndex * event.pageSize;
    }
    const value = this.historyForm.getRawValue();
    this.isLoading = true;
    this.hasLoaded = false;
    this.service
      .getCashOperationHistory({
        fromDate: this.formatDate(value.fromDate) || undefined,
        toDate: this.formatDate(value.toDate) || undefined,
        cashierId: value.cashierId ?? undefined,
        currencyCode: value.currencyCode || undefined,
        status: value.status || undefined,
        transactionType: value.transactionType || undefined,
        q: value.q.trim() || undefined,
        offset: this.historyOffset,
        limit: this.pageSize
      })
      .pipe(finalize(() => this.finishLoading()))
      .subscribe({
        next: (result) => {
          this.history = result.pageItems ?? [];
          this.historyTotal = result.totalFilteredRecords ?? 0;
          this.hasLoaded = true;
        },
        error: (error: unknown) => this.setError(error, 'web1232.errors.history', () => this.loadHistory())
      });
  }

  resetHistory(): void {
    this.historyOffset = 0;
    this.loadHistory();
  }

  loadHoldings(): void {
    this.prepareRequest();
    const value = this.holdingsForm.getRawValue();
    this.isLoading = true;
    this.hasLoaded = false;
    this.service
      .getCashHoldings({
        businessDate: this.formatDate(value.businessDate) || undefined,
        cashierId: value.cashierId ?? undefined,
        currencyCode: value.currencyCode || undefined
      })
      .pipe(finalize(() => this.finishLoading()))
      .subscribe({
        next: (result: CashHolding[]) => {
          this.holdings = result;
          this.hasLoaded = true;
        },
        error: (error: unknown) => this.setError(error, 'web1232.errors.holdings', () => this.loadHoldings())
      });
  }

  toggleCheck(checkId: FineractId, selected: boolean): void {
    if (this.closingInputsDisabled) return;
    const values = this.assetForm.controls.checkIds.value.filter((id: FineractId) => String(id) !== String(checkId));
    this.assetForm.controls.checkIds.setValue(
      selected ? [
            ...values,
            checkId
          ] : values
    );
  }

  isCheckSelected(checkId: FineractId): boolean {
    return this.assetForm.controls.checkIds.value.some((id: FineractId) => String(id) === String(checkId));
  }

  printReceipt(): void {
    window.print();
  }

  retry(): void {
    const action = this.retryAction;
    if (!action || this.isSubmitting || this.isLoading || this.isConfirming) return;
    this.prepareRequest();
    action();
  }

  statusKey(status: string): string {
    return `web1232.status.${status}`;
  }

  operationKey(type: string): string {
    return `web1232.operationType.${type}`;
  }

  differenceKey(type: string): string {
    return `web1232.differenceType.${type}`;
  }

  private contextMatches(context: ClosingIdentity): boolean {
    if (!context) return false;
    const value = this.contextForm.getRawValue();
    const officeId =
      this.linkedOfficeId ?? this.tellers.find(({ id }) => String(id) === String(value.tellerId))?.officeId;
    return (
      (officeId == null || String(context.officeId) === String(officeId)) &&
      String(context.cashierId) === String(value.cashierId) &&
      String(context.tellerId) === String(value.tellerId) &&
      context.businessDate === this.formatDate(value.businessDate) &&
      context.currencyCode === value.currencyCode
    );
  }

  private validPosition(context: CashierClosingContext): boolean {
    return !!context && !!context.officeId && !!context.tellerId && !!context.cashierId && [
        context.openingBalance,
        context.cashInflows,
        context.cashOutflows,
        context.previousSettlements,
        context.expectedAmount
      ].every(
        (value) => typeof value === 'number' && Number.isFinite(value)
      ) && Array.isArray(context.eligibleChecks) && context.eligibleChecks.every((check) => !!check.id && typeof check.amount === 'number' && Number.isFinite(check.amount) && check.amount >= 0);
  }

  private validClosingInputs(): boolean {
    const selected = this.assetForm.controls.checkIds.value.map(String);
    const values = this.denominations.controls.map((control) => Number(control.controls.value.value));
    const precision = this.closingPrecision;
    try {
      if (precision != null) values.forEach((value) => toUnits(value, precision));
    } catch {
      return false;
    }
    return (
      this.contextForm.valid &&
      this.assetForm.valid &&
      Number.isFinite(this.cashPreview) &&
      this.denominations.controls.every(({ controls }) => Number.isSafeInteger(controls.quantity.value)) &&
      new Set(values).size === values.length &&
      values.every((value) => Number.isFinite(value) && value > 0) &&
      new Set(selected).size === selected.length &&
      selected.length === this.selectedChecks.length
    );
  }

  /** Includes position, identity, check custody and declared assets, excluding labels and timestamps. */
  private reviewSnapshot(): string {
    return JSON.stringify({
      form: this.contextForm.getRawValue(),
      context: this.positionSnapshot(this.closingContext),
      assets: this.assetForm.getRawValue()
    });
  }

  private positionSnapshot(context?: CashierClosingContext): string {
    return JSON.stringify(
      context
        ? {
            businessDate: context.businessDate,
            officeId: String(context.officeId),
            tellerId: String(context.tellerId),
            cashierId: String(context.cashierId),
            currencyCode: context.currencyCode,
            status: context.status,
            registerStatus: context.registerStatus,
            closingId: context.closingId ?? null,
            openingBalance: context.openingBalance,
            cashInflows: context.cashInflows,
            cashOutflows: context.cashOutflows,
            previousSettlements: context.previousSettlements,
            expectedAmount: context.expectedAmount,
            checks: (Array.isArray(context.eligibleChecks) ? context.eligibleChecks : [])
              .map((check) => [
                String(check.id),
                check.amount
              ])
              .sort()
          }
        : null
    );
  }

  private validCompletedReceipt(receipt: CashierClosingReceipt, context: ClosingIdentity): boolean {
    return (
      !!receipt &&
      receipt.status === 'COMPLETED' &&
      !!receipt.id &&
      !!receipt.reference &&
      String(receipt.cashierId) === String(context.cashierId) &&
      String(receipt.officeId) === String(context.officeId) &&
      String(receipt.tellerId) === String(context.tellerId) &&
      receipt.businessDate === context.businessDate &&
      receipt.currencyCode === context.currencyCode &&
      [
        receipt.cashTotal,
        receipt.checkTotal,
        receipt.expectedAmount,
        receipt.actualAmount,
        receipt.difference
      ].every((value) => typeof value === 'number' && Number.isFinite(value))
    );
  }

  private completedReceiptMatches(): boolean {
    const receipt = this.closingReceipt;
    return !!receipt && this.contextMatches(receipt) && this.validCompletedReceipt(receipt, receipt);
  }

  private acceptCompletedReceipt(receipt: CashierClosingReceipt): void {
    this.closingReceipt = receipt;
    this.clearPendingClosing();
    this.errorMessage = '';
    this.retryAction = undefined;
  }

  private clearPendingClosing(): void {
    this.pendingClosing = undefined;
    this.hasUnresolvedSubmission = false;
    this.contextForm.enable({ emitEvent: false });
    this.assetForm.enable({ emitEvent: false });
    sessionStorage.removeItem(this.pendingStorageKey());
    this.idempotencyKey = this.newIdempotencyKey();
  }

  private fetchCompletedReceipt(id: FineractId, version: number): void {
    const context = this.closingContext;
    if (
      !context ||
      (this.closingReceipt && String(this.closingReceipt.id) === String(id) && this.completedReceiptMatches())
    )
      return;
    this.service
      .getCashierClosing(id, { localErrors: true })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (receipt) => {
          if (version !== this.contextRequestVersion) return;
          if (this.validCompletedReceipt(receipt, context) && String(receipt.id) === String(id)) {
            this.acceptCompletedReceipt(receipt);
          } else this.errorMessage = 'web1232.errors.receipt';
          this.cdr.markForCheck();
        },
        error: () => {
          if (version === this.contextRequestVersion) {
            this.errorMessage = 'web1232.errors.receipt';
            this.cdr.markForCheck();
          }
        }
      });
  }

  private pendingStorageKey(): string {
    return `cashier-closing:${this.settingsService.server}:${this.settingsService.tenantIdentifier}:${this.authenticationService.getCredentials()?.userId}`;
  }

  private savePendingClosing(): boolean {
    try {
      sessionStorage.setItem(this.pendingStorageKey(), JSON.stringify(this.pendingClosing));
      return true;
    } catch {
      return false;
    }
  }

  /** Reloading must retain the original request identity while its outcome is unknown. */
  private restorePendingClosing(): void {
    try {
      const saved = sessionStorage.getItem(this.pendingStorageKey());
      if (!saved) return;
      const { context, request, provisioningOperation } = JSON.parse(saved) as NonNullable<typeof this.pendingClosing>;
      if (!request.idempotencyKey || !this.validPosition(context)) throw new Error('Invalid recovery record');
      this.contextForm.setValue(
        {
          businessDate: context.businessDate,
          tellerId: context.tellerId,
          cashierId: context.cashierId,
          currencyCode: context.currencyCode
        },
        { emitEvent: false }
      );
      this.linkedOfficeId = String(context.officeId);
      this.denominations.clear();
      for (const denomination of request.denominations) {
        this.addDenomination();
        this.denominations.at(-1).patchValue({ value: denomination.value, quantity: denomination.quantity });
      }
      this.assetForm.controls.checkIds.setValue(request.checkIds);
      this.provisioningOperation = this.readProvisioningOperation(provisioningOperation);
      this.pendingClosing = { context, request, provisioningOperation: this.provisioningOperation };
      this.hasUnresolvedSubmission = true;
      this.idempotencyKey = request.idempotencyKey;
      this.contextForm.disable({ emitEvent: false });
      this.assetForm.disable({ emitEvent: false });
    } catch {
      // Corrupt stored financial state cannot authorize another command.
      this.errorMessage = extract('web1232.closing.recoveryUnavailable');
      this.hasUnresolvedSubmission = true;
    }
  }

  private denominationPayload() {
    return this.denominations.controls
      .map((control: DenominationGroup) => ({
        denominationId: String(control.controls.value.value),
        value: Number(control.controls.value.value),
        quantity: Number(control.controls.quantity.value)
      }))
      .filter((item) => item.quantity > 0);
  }

  private hasPermission(permission: string): boolean {
    if (!environment.productionModeEnableRBAC) {
      return true;
    }
    return this.hasExplicitPermission(permission);
  }

  private hasExplicitPermission(permission: string): boolean {
    const permissions = this.authenticationService.getCredentials()?.permissions ?? [];
    return permissions.includes('ALL_FUNCTIONS') || permissions.includes(permission);
  }

  private formatDate(value: Date | string | null): string {
    if (!value) {
      return '';
    }
    if (typeof value === 'string') {
      return value.slice(0, 10);
    }
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private newIdempotencyKey(): string {
    return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  /** Invalidates loaded context and any older in-flight context response. */
  private invalidateContext(): number {
    this.confirmation?.close();
    this.contextRequestVersion += 1;
    this.isLoading = false;
    this.closingContext = undefined;
    this.closingReceipt = undefined;
    this.operationReceipt = undefined;
    this.hasLoaded = false;
    this.selfAuthorizationRejected = false;
    this.closingRejection = undefined;
    this.linkedOfficeId = undefined;
    this.provisioningOperation = undefined;
    this.errorMessage = '';
    this.assetForm.controls.checkIds.setValue([]);
    return this.contextRequestVersion;
  }

  private prepareRequest(preserveRetry = false): void {
    this.errorMessage = '';
    this.closingRejection = undefined;
    if (!preserveRetry) {
      this.retryAction = undefined;
    }
  }

  private finishLoading(): void {
    this.isLoading = false;
    this.cdr.markForCheck();
  }

  private finishSubmitting(): void {
    this.isSubmitting = false;
    this.cdr.markForCheck();
  }

  private setError(error: unknown, fallback: string, retryAction: () => void): void {
    const response = error as {
      error?: {
        defaultUserMessage?: string;
        developerMessage?: string;
        message?: string;
        errors?: Array<{ defaultUserMessage?: string; developerMessage?: string }>;
      };
    };
    this.errorMessage =
      response.error?.errors?.[0]?.defaultUserMessage ||
      response.error?.errors?.[0]?.developerMessage ||
      response.error?.defaultUserMessage ||
      response.error?.developerMessage ||
      response.error?.message ||
      fallback;
    this.retryAction = retryAction;
  }
}
