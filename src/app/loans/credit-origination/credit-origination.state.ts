/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, Injector, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, Validators } from '@angular/forms';
import { ClientsService } from 'app/clients/clients.service';
import { LegalFormId } from 'app/clients/models/legal-form.enum';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import { LoanProductBasicDetails } from 'app/loans/models/loan-product.model';
import { compareDecimal } from 'app/products/investment-products/investment-json';
import {
  AmortizationType,
  CreditLine,
  CreditPolicyVersion,
  CustomerType,
  DownPaymentInputMode,
  FeeTreatment,
  Readiness,
  creditPolicyPermission
} from 'app/products/loan-products/credit-product-policy/credit-product-policy.model';
import { CreditProductPolicyService } from 'app/products/loan-products/credit-product-policy/credit-product-policy.service';
import { LOAN_PRODUCT_TYPE } from 'app/products/loan-products/models/loan-product.model';
import { decimal } from 'app/products/saving-products/product-editor/interest-rate.model';
import { EMPTY, Observable, Subject, catchError, forkJoin, map, of, switchMap, tap, timer } from 'rxjs';
import {
  AccountReference,
  AmortizationPreview,
  AmortizationRequest,
  CostPreview,
  CustomerAccounts,
  FinancialAnalysis,
  FinancialAnalysisRequest,
  FinancingPreview,
  FinancingRequest,
  OriginationReadinessAssessment,
  OriginationReadinessRequest,
  QuotationFailure,
  availableTreatments
} from './credit-quotation.model';
import { reconcileCalendar } from './credit-calendar';
import { CreditQuotationService, quotationFailure } from './credit-quotation.service';

export type CreditStage = 'details' | 'conditions' | 'charges';
const ANALYZE_QUOTATION = 'CALCULATE_CREDIT_FINANCIAL_ANALYSIS';
const ASSESS_ORIGINATION = 'ASSESS_CREDIT_ORIGINATION_READINESS';

interface SummaryEvidence {
  policy: FinancingPreview['policy'];
  currencyCode: string;
  costPreviewHash: string;
  amortizationPreviewHash: string;
  financingPreviewHash: string;
}

type ProductMode = 'native' | 'checking' | 'credit' | 'blocked';
type DownPaymentMode = 'POLICY_DEFAULT' | DownPaymentInputMode | 'PERCENTAGE_AND_AMOUNT';

interface Selection {
  product: LoanProductBasicDetails;
  clientId: number | null;
}

interface PolicyContext {
  version: CreditPolicyVersion;
  readiness: Readiness;
  customerType: CustomerType | null;
  customerFailure: QuotationFailure | null;
  accountFailure: QuotationFailure | null;
  accounts: CustomerAccounts;
}

type Discovery =
  { mode: 'native' } | { mode: 'blocked'; failure: QuotationFailure } | { mode: 'credit'; context: PolicyContext };

export function quotationDecimal(raw: string, scale = 6): string | null {
  const value = raw.trim().replace(',', '.');
  if (!decimal(value, scale) || value.split('.')[0].length > 13) return null;
  return value.replace(/^0+(?=\d)/, '');
}

function inRange(value: string, min: string | null, max: string | null): boolean {
  return (min == null || compareDecimal(value, min) >= 0) && (max == null || compareDecimal(value, max) <= 0);
}

function status(error: unknown, code: number): boolean {
  return error instanceof HttpErrorResponse && error.status === code;
}

function mayBeMissingEndpoint(error: unknown): boolean {
  if (!status(error, 404)) return false;
  const { error: body } = error as HttpErrorResponse;
  return !/error\.msg\.credit\.product\./.test(typeof body === 'string' ? body : (JSON.stringify(body) ?? ''));
}

/** One instance per create-account route. Product selection and quotation requests cancel independently. */
@Injectable()
export class CreditOriginationState {
  private readonly policies = inject(CreditProductPolicyService);
  private readonly quotations = inject(CreditQuotationService);
  private readonly clients = inject(ClientsService);
  private readonly injector = inject(Injector);
  private readonly dates = inject(Dates);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly selections = new Subject<Selection | null>();
  private readonly calculations = new Subject<{ stage: CreditStage; delay: number } | null>();
  private readonly analysisRequests = new Subject<FinancialAnalysisRequest | null>();
  private readonly assessmentRequests = new Subject<OriginationReadinessRequest | null>();
  private reviewedQuotation: AmortizationRequest | null = null;
  private readonly configuredProductIds = new Set<number>();
  private selection: Selection | null = null;

  readonly mode = signal<ProductMode>('native');
  readonly context = signal<PolicyContext | null>(null);
  readonly discoveryFailure = signal<QuotationFailure | null>(null);
  readonly failure = signal<QuotationFailure | null>(null);
  readonly calculating = signal(false);
  readonly businessDate = signal<string | null>(null);
  readonly financing = signal<FinancingPreview | null>(null);
  readonly schedule = signal<AmortizationPreview | null>(null);
  readonly cost = signal<CostPreview | null>(null);
  readonly analysis = signal<FinancialAnalysis | null>(null);
  readonly assessment = signal<OriginationReadinessAssessment | null>(null);
  readonly loadingAnalysis = signal(false);
  readonly loadingAssessment = signal(false);
  readonly assessmentAvailable = signal(false);
  readonly analysisFailure = signal<QuotationFailure | null>(null);
  readonly assessmentFailure = signal<QuotationFailure | null>(null);
  readonly calendar = computed(() => {
    const schedule = this.schedule();
    const cost = this.cost();
    return schedule && cost ? reconcileCalendar(schedule, cost) : null;
  });
  readonly product = computed(() => (this.context() ? this.selection?.product : null));
  readonly policy = computed(() => this.context()?.version.policy);
  readonly eligible = computed(() => {
    const context = this.context();
    return !!context?.customerType && context.version.policy.targetCustomerTypes.includes(context.customerType);
  });
  readonly renewalLoans = computed(() =>
    this.references('loanAccounts', this.policy()?.renewal.eligibleLoanProductIds)
  );
  readonly collateralAccounts = computed(() =>
    this.references('savingsAccounts', this.policy()?.collateral?.eligibleCollateralSavingsProductIds)
  );
  readonly collateralRequired = computed(() => {
    const percentage = this.policy()?.collateral?.liquidCollateralPercentage;
    return !!percentage && compareDecimal(percentage, '0') > 0;
  });

  readonly detailsGate = new FormControl(false, { nonNullable: true, validators: Validators.requiredTrue });
  readonly conditionsGate = new FormControl(false, { nonNullable: true, validators: Validators.requiredTrue });

  readonly chargesGate = new FormControl(false, { nonNullable: true, validators: Validators.requiredTrue });
  readonly calendarGate = new FormControl(false, { nonNullable: true, validators: Validators.requiredTrue });
  // The lazy review steps stay mounted when the user goes back. Notify their OnPush templates on every review.
  readonly chargesReviewed = toSignal(this.chargesGate.valueChanges, { initialValue: false });
  readonly calendarReviewed = toSignal(this.calendarGate.valueChanges, { initialValue: false });
  readonly assessmentForm = this.fb.group({
    creditLine: this.fb.control<CreditLine | null>(null, Validators.required),
    valuationReference: this.fb.nonNullable.control('', Validators.pattern(/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,79}$/))
  });

  readonly financingForm = this.fb.group({
    quotationAmount: this.fb.nonNullable.control('', Validators.required),
    downPaymentMode: this.fb.nonNullable.control<DownPaymentMode>('POLICY_DEFAULT'),
    downPaymentAmount: this.fb.nonNullable.control(''),
    downPaymentPercentage: this.fb.nonNullable.control(''),
    renewalLoanId: this.fb.control<number | null>(null),
    collateralSavingsAccountIds: this.fb.nonNullable.control<number[]>([])
  });

  readonly termsForm = this.fb.group({
    amortizationType: this.fb.nonNullable.control<AmortizationType>('PF'),
    annualInterestRate: this.fb.nonNullable.control('', Validators.required),
    numberOfRepayments: this.fb.control<number | null>(null, Validators.required),
    principalGracePeriods: this.fb.control<number | null>(null, Validators.required),
    expectedDisbursementDate: this.fb.control<Date | null>(null),
    firstRepaymentDate: this.fb.control<Date | null>(null)
  });
  readonly fees = this.fb.record<FormControl<FeeTreatment>>({});

  constructor() {
    this.selections
      .pipe(
        switchMap((selection) => (selection ? this.discover(selection) : EMPTY)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((result) => this.applyDiscovery(result));

    this.calculations
      .pipe(
        switchMap((job) =>
          job
            ? timer(job.delay).pipe(
                switchMap(() => this.calculate(job.stage)),
                catchError((error) => {
                  const failure = quotationFailure(error);
                  if (failure.kind === 'conflict') this.invalidate('details');
                  this.failure.set(failure);
                  return of(null);
                }),
                tap(() => this.calculating.set(false))
              )
            : EMPTY
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();

    this.analysisRequests
      .pipe(
        switchMap((request) =>
          request
            ? this.quotations.financialAnalysis(request).pipe(
                tap((analysis) => {
                  this.verifySummary(analysis);
                  const financing = request.quotation.financing;
                  if (analysis.clientId !== financing.clientId || analysis.loanProductId !== financing.loanProductId)
                    throw new HttpErrorResponse({ status: 409 });
                  this.analysis.set(analysis);
                }),
                catchError((error) => {
                  this.loadingAnalysis.set(false);
                  this.handleSummaryFailure(error, this.analysisFailure);
                  return EMPTY;
                }),
                tap(() => this.loadingAnalysis.set(false))
              )
            : EMPTY
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();

    this.assessmentRequests
      .pipe(
        switchMap((request) =>
          request
            ? this.quotations.originationReadiness(request).pipe(
                tap((assessment) => {
                  this.verifySummary(assessment);
                  if (
                    assessment.customer?.clientId !== request.quotation.financing.clientId ||
                    assessment.creditLine !== request.creditLine ||
                    assessment.businessDate !== this.schedule()?.businessDate ||
                    !assessment.assessmentHash
                  )
                    throw new HttpErrorResponse({ status: 409 });
                  this.assessmentAvailable.set(true);
                  this.assessment.set(assessment);
                }),
                catchError((error) => {
                  this.loadingAssessment.set(false);
                  if (status(error, 404) || status(error, 501)) this.assessmentAvailable.set(false);
                  this.handleSummaryFailure(error, this.assessmentFailure);
                  return EMPTY;
                }),
                tap(() => this.loadingAssessment.set(false))
              )
            : EMPTY
        ),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe();

    this.assessmentForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.resetAssessment();
    });

    this.financingForm.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.queue('details', 350));
    this.termsForm.controls.amortizationType.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((type) => {
        this.termsForm.controls.principalGracePeriods.setValue(this.graceFor(type)?.principalGracePeriods ?? 0, {
          emitEvent: false
        });
      });
    this.termsForm.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.queue('conditions', 350));
    this.fees.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.queue('charges', 350, 'details'));
  }

  select(product: LoanProductBasicDetails | null, clientId: number | null) {
    this.context.set(null);
    this.assessmentForm.reset({}, { emitEvent: false });
    this.selection = product?.productType === LOAN_PRODUCT_TYPE.LOAN ? { product, clientId } : null;
    this.financingForm.reset({}, { emitEvent: false });
    this.termsForm.reset({}, { emitEvent: false });
    this.reload();
  }

  reload() {
    this.invalidate('details');
    this.calculations.next(null);
    this.calculating.set(false);
    this.failure.set(null);
    this.discoveryFailure.set(null);
    this.businessDate.set(null);
    this.mode.set(this.selection ? 'checking' : 'native');
    this.selections.next(this.selection);
    if (!this.selection) this.context.set(null);
  }

  recalculate(stage: CreditStage) {
    if (this.failure()?.kind === 'conflict') {
      this.reload();
      return;
    }
    this.queue(stage, 0);
  }

  reviewCharges(): boolean {
    const reviewed = !!this.cost() && !this.calculating() && !this.failure();
    this.chargesGate.setValue(reviewed);
    return reviewed;
  }

  reviewCalendar(): boolean {
    const reviewed = this.chargesGate.valid && !!this.calendar()?.length && !this.calculating() && !this.failure();
    this.calendarGate.setValue(reviewed);
    return reviewed;
  }

  openSummary() {
    if (!this.analysis() && !this.loadingAnalysis() && !this.analysisFailure()) this.loadAnalysis();
    if (!this.assessment() && !this.loadingAssessment() && !this.assessmentFailure()) this.loadAssessment();
  }

  get canAnalyze(): boolean {
    return this.hasPermission(ANALYZE_QUOTATION);
  }

  get canAssess(): boolean {
    return this.canAnalyze && this.hasPermission(ASSESS_ORIGINATION);
  }

  loadAnalysis() {
    const request = this.summaryRequest();
    if (!request || this.loadingAnalysis()) return;
    this.analysis.set(null);
    this.analysisFailure.set(null);
    if (!this.canAnalyze) {
      this.analysisFailure.set({ kind: 'permission', details: [] });
      return;
    }
    this.loadingAnalysis.set(true);
    this.analysisRequests.next(request);
  }

  loadAssessment() {
    const request = this.summaryRequest();
    const { creditLine, valuationReference } = this.assessmentForm.getRawValue();
    if (!request || this.loadingAssessment()) return;
    if (!this.canAssess) {
      this.resetAssessment();
      this.assessmentFailure.set({ kind: 'permission', details: [] });
      return;
    }
    if (!creditLine || !this.policy()?.applicability.includes(creditLine) || this.assessmentForm.invalid) return;
    const previousAssessmentHash = this.assessment()?.assessmentHash ?? null;
    this.resetAssessment();
    this.loadingAssessment.set(true);
    this.assessmentRequests.next({
      ...request,
      creditLine,
      valuationReference: valuationReference || null,
      previousAssessmentHash
    });
  }

  private hasPermission(permission: string): boolean {
    return creditPolicyPermission(this.injector.get(AuthenticationService).getCredentials()?.permissions, permission);
  }

  private summaryRequest(): FinancialAnalysisRequest | null {
    const cost = this.cost();
    return this.calendarGate.valid && cost && this.reviewedQuotation
      ? { quotation: this.reviewedQuotation, costPreviewHash: cost.previewHash }
      : null;
  }

  private verifySummary(evidence: SummaryEvidence) {
    const cost = this.cost();
    const quote = cost?.amortization;
    if (
      !quote ||
      evidence?.costPreviewHash !== cost.previewHash ||
      evidence.amortizationPreviewHash !== quote.previewHash ||
      evidence.financingPreviewHash !== quote.financing.previewHash ||
      evidence.currencyCode !== quote.currencyCode ||
      evidence.policy?.loanProductId !== quote.loanProductId ||
      evidence.policy?.version !== quote.policy.version ||
      evidence.policy?.policyHash !== quote.policy.policyHash
    )
      throw new HttpErrorResponse({ status: 409 });
  }

  private handleSummaryFailure(error: unknown, target: { set(value: QuotationFailure): void }) {
    const failure = quotationFailure(error);
    if (failure.kind === 'conflict') {
      this.invalidate('details');
      this.failure.set(failure);
    } else {
      target.set(failure);
    }
  }

  private resetAssessment() {
    this.assessmentRequests.next(null);
    this.assessment.set(null);
    this.assessmentFailure.set(null);
    this.loadingAssessment.set(false);
  }

  get downPaymentModes(): DownPaymentMode[] {
    const policy = this.policy();
    if (!policy) return [];
    const downPayment = policy.downPayment;
    const modes: DownPaymentMode[] = [];
    if (downPayment.defaultPercentage != null || !downPayment.required) modes.push('POLICY_DEFAULT');
    if (policy.accountOverrides.downPaymentOverridable) {
      modes.push(...downPayment.inputModes);
      if (downPayment.inputModes.includes('AMOUNT') && downPayment.inputModes.includes('PERCENTAGE'))
        modes.push('PERCENTAGE_AND_AMOUNT');
    }
    return modes;
  }

  get graceMode() {
    const fields = this.termsForm.getRawValue();
    return fields.principalGracePeriods ? (this.graceFor(fields.amortizationType)?.graceMode ?? 'NONE') : 'NONE';
  }

  get deferredTreatment() {
    const type = this.termsForm.controls.amortizationType.value;
    return this.graceMode === 'ZERO_PAYMENT'
      ? (this.graceFor(type)?.deferredInterestTreatment ?? 'NOT_APPLICABLE')
      : 'NOT_APPLICABLE';
  }

  get inputReady(): boolean {
    const context = this.context();
    return (
      this.mode() === 'credit' &&
      !!context?.version.readinessAtPublication.configurationReady &&
      context.readiness.configurationReady &&
      !!this.selection?.clientId &&
      this.eligible() &&
      this.selection.product.currency?.code === context.version.policy.currencyCode &&
      context.version.nativeContext.product.currencyCode === context.version.policy.currencyCode
    );
  }

  get costReadyForExecution(): boolean {
    const cost = this.cost();
    return (
      !!cost?.complete &&
      cost.accounting.executionVerified &&
      cost.amortization.financing.readyForOrigination &&
      cost.amortization.capabilities.some(
        (capability) => capability.capability === 'FINANCIAL_EXECUTION_SUPPORTED' && capability.satisfied
      )
    );
  }

  graceFor(type: AmortizationType) {
    return this.policy()?.gracePolicies.find((grace) => grace.amortizationType === type);
  }

  financingRequest(): FinancingRequest | null {
    const selection = this.selection;
    const context = this.context();
    if (!selection?.clientId || !context || !this.inputReady) return null;
    const { version } = context;
    const policy = version.policy;
    const fields = this.financingForm.getRawValue();
    const digits = version.nativeContext.product.currencyDigits;
    const quotationAmount = quotationDecimal(fields.quotationAmount, Math.min(digits, 6));
    if (
      quotationAmount == null ||
      compareDecimal(quotationAmount, '0') <= 0 ||
      !this.downPaymentModes.includes(fields.downPaymentMode)
    )
      return null;

    const needsAmount = fields.downPaymentMode === 'AMOUNT' || fields.downPaymentMode === 'PERCENTAGE_AND_AMOUNT';
    const needsPercentage =
      fields.downPaymentMode === 'PERCENTAGE' || fields.downPaymentMode === 'PERCENTAGE_AND_AMOUNT';
    const amount = needsAmount ? quotationDecimal(fields.downPaymentAmount, Math.min(digits, 6)) : null;
    const percentage = needsPercentage ? quotationDecimal(fields.downPaymentPercentage) : null;
    const bounds = policy.downPayment;
    if (
      needsAmount &&
      (amount == null ||
        compareDecimal(amount, quotationAmount) >= 0 ||
        !inRange(amount, bounds.minimumAmount, bounds.maximumAmount))
    )
      return null;
    if (
      needsPercentage &&
      (percentage == null ||
        compareDecimal(percentage, '100') >= 0 ||
        !inRange(percentage, bounds.minimumPercentage, bounds.maximumPercentage))
    )
      return null;

    if (
      fields.renewalLoanId != null &&
      (!policy.renewal.allowed || !this.renewalLoans().some((account) => account.id === fields.renewalLoanId))
    )
      return null;
    const collateralIds = this.collateralRequired() ? fields.collateralSavingsAccountIds : [];
    if (
      collateralIds.length > 10 ||
      new Set(collateralIds).size !== collateralIds.length ||
      collateralIds.some((id) => !this.collateralAccounts().some((account) => account.id === id))
    )
      return null;

    const feeValues = this.fees.getRawValue();
    if (policy.fees.some((fee) => !availableTreatments(fee).includes(feeValues[fee.code]))) return null;
    return {
      loanProductId: selection.product.id,
      clientId: selection.clientId,
      policyVersion: version.version,
      currencyCode: policy.currencyCode,
      quotationAmount,
      downPaymentAmount: amount,
      downPaymentPercentage: percentage,
      renewalLoanId: fields.renewalLoanId,
      collateralSavingsAccountIds: collateralIds,
      fees: policy.fees.map((fee) => ({ code: fee.code, treatment: feeValues[fee.code] }))
    };
  }

  amortizationRequest(financing: FinancingRequest, preview: FinancingPreview): AmortizationRequest | null {
    const policy = this.policy();
    const fields = this.termsForm.getRawValue();
    if (
      !policy ||
      this.termsForm.invalid ||
      !policy.supportedAmortizationTypes.includes(fields.amortizationType) ||
      (!policy.accountOverrides.amortizationTypeSelectable &&
        fields.amortizationType !== policy.defaultAmortizationType)
    )
      return null;
    const annualInterestRate = quotationDecimal(fields.annualInterestRate);
    const { numberOfRepayments, principalGracePeriods } = fields;
    const grace = this.graceFor(fields.amortizationType);
    const { minimumAnnualRate, maximumAnnualRate, defaultAnnualRate } = policy.interestRate;
    const term = policy.term;
    const override = policy.accountOverrides;
    if (
      annualInterestRate == null ||
      !inRange(annualInterestRate, minimumAnnualRate, maximumAnnualRate) ||
      (!override.interestRateOverridable && compareDecimal(annualInterestRate, defaultAnnualRate) !== 0) ||
      numberOfRepayments == null ||
      !Number.isInteger(numberOfRepayments) ||
      numberOfRepayments < term.minimumNumberOfRepayments ||
      numberOfRepayments > term.maximumNumberOfRepayments ||
      (!override.numberOfRepaymentsOverridable && numberOfRepayments !== term.defaultNumberOfRepayments) ||
      principalGracePeriods == null ||
      !Number.isInteger(principalGracePeriods) ||
      !grace ||
      principalGracePeriods < 0 ||
      principalGracePeriods > grace.maximumPrincipalGracePeriods ||
      principalGracePeriods >= numberOfRepayments ||
      (!override.principalGraceOverridable && principalGracePeriods !== grace.principalGracePeriods) ||
      (fields.amortizationType === 'PD' && this.graceMode === 'ZERO_PAYMENT')
    )
      return null;

    const expectedDisbursementDate = fields.expectedDisbursementDate
      ? this.dates.getDate(fields.expectedDisbursementDate)
      : preview.businessDate;
    const firstRepaymentDate = fields.firstRepaymentDate ? this.dates.getDate(fields.firstRepaymentDate) : null;
    if (
      expectedDisbursementDate < preview.businessDate ||
      (firstRepaymentDate != null && firstRepaymentDate <= expectedDisbursementDate)
    )
      return null;
    return {
      financing,
      financingPreviewHash: preview.previewHash,
      amortizationType: fields.amortizationType,
      annualInterestRate,
      numberOfRepayments,
      repaymentEvery: term.repaymentEvery,
      repaymentFrequency: term.repaymentFrequency,
      principalGracePeriods,
      graceMode: this.graceMode,
      deferredInterestTreatment: this.deferredTreatment,
      expectedDisbursementDate,
      firstRepaymentDate
    };
  }

  private discover({ product, clientId }: Selection): Observable<Discovery> {
    return this.policies.configuration(product.id).pipe(
      switchMap((configuration) => {
        if (
          configuration.status === 'UNCONFIGURED' &&
          !configuration.policy &&
          !configuration.latestVersion &&
          !configuration.effectiveVersion
        )
          return of({ mode: 'native' } as const);
        this.configuredProductIds.add(product.id);
        return forkJoin({
          version: this.policies.effective(product.id),
          readiness: this.policies.readiness(product.id),
          template: this.policies.template()
        }).pipe(
          switchMap(({ version, readiness, template }) => {
            if (
              version.loanProductId !== product.id ||
              !version.policy.applicability.length ||
              version.policy.applicability.some((line) => !template.options.CreditLine?.includes(line))
            ) {
              return of({ mode: 'blocked', failure: { kind: 'unavailable', details: [] } } as const);
            }
            const readAccounts =
              !!clientId &&
              (version.policy.renewal.allowed ||
                !!version.policy.collateral?.eligibleCollateralSavingsProductIds?.length);
            return forkJoin({
              customer: clientId
                ? this.clients.getClientLegalForm(clientId).pipe(
                    map((client) => ({ client, failure: null as QuotationFailure | null })),
                    catchError((error) => of({ client: null, failure: quotationFailure(error) }))
                  )
                : of({ client: null, failure: null }),
              accounts: readAccounts
                ? this.quotations.accounts(clientId).pipe(
                    map((accounts) => ({ accounts, failure: null as QuotationFailure | null })),
                    catchError((error) => of({ accounts: {}, failure: quotationFailure(error) }))
                  )
                : of({ accounts: {}, failure: null })
            }).pipe(
              map(({ customer, accounts }) => {
                const legalForm = customer.client?.id === clientId ? customer.client?.legalForm?.id : undefined;
                const customerType =
                  legalForm === LegalFormId.PERSON
                    ? 'NATURAL_PERSON'
                    : legalForm === LegalFormId.ENTITY
                      ? 'LEGAL_ENTITY'
                      : null;
                return {
                  mode: 'credit',
                  context: {
                    version,
                    readiness:
                      readiness.revision === version.draftRevision
                        ? readiness.readiness
                        : version.readinessAtPublication,
                    customerType,
                    customerFailure: customer.failure,
                    accountFailure: accounts.failure,
                    accounts: accounts.accounts
                  }
                } as const;
              })
            );
          }),
          catchError((error) => of({ mode: 'blocked', failure: quotationFailure(error) } as const))
        );
      }),
      catchError((error) =>
        !this.configuredProductIds.has(product.id) && mayBeMissingEndpoint(error)
          ? this.policies.template().pipe(
              map(() => ({ mode: 'blocked', failure: quotationFailure(error) }) as const),
              catchError((templateError) =>
                of(
                  mayBeMissingEndpoint(templateError)
                    ? ({ mode: 'native' } as const)
                    : ({ mode: 'blocked', failure: quotationFailure(templateError) } as const)
                )
              )
            )
          : of({ mode: 'blocked', failure: quotationFailure(error) } as const)
      )
    );
  }

  private applyDiscovery(result: Discovery) {
    if (result.mode === 'blocked') this.discoveryFailure.set(result.failure);
    if (result.mode !== 'credit') {
      this.context.set(null);
      this.mode.set(result.mode);
      return;
    }

    const previous = this.context()?.version;
    const { version } = result.context;
    const policy = version.policy;
    const keepInputs = previous?.loanProductId === version.loanProductId && previous.policyHash === version.policyHash;
    this.context.set(result.context);
    const selectedLine = this.assessmentForm.controls.creditLine.value;
    const defaultLine = policy.applicability.length === 1 ? policy.applicability[0] : null;
    if (!selectedLine || !policy.applicability.includes(selectedLine)) {
      this.assessmentForm.controls.creditLine.setValue(defaultLine, { emitEvent: false });
    }
    if (!keepInputs) this.assessmentForm.controls.valuationReference.reset('', { emitEvent: false });
    this.businessDate.set(version.businessDate);
    if (!keepInputs || !this.termsForm.controls.annualInterestRate.value) {
      this.financingForm.patchValue(
        {
          downPaymentMode: this.downPaymentModes[0] ?? 'POLICY_DEFAULT',
          downPaymentAmount: '',
          downPaymentPercentage: policy.downPayment.defaultPercentage ?? '',
          renewalLoanId: null,
          collateralSavingsAccountIds: []
        },
        { emitEvent: false }
      );
      this.termsForm.reset(
        {
          amortizationType: policy.defaultAmortizationType,
          annualInterestRate: policy.interestRate.defaultAnnualRate,
          numberOfRepayments: policy.term.defaultNumberOfRepayments,
          principalGracePeriods: this.graceFor(policy.defaultAmortizationType)?.principalGracePeriods ?? 0
        },
        { emitEvent: false }
      );
    }
    const previousFees = keepInputs ? this.fees.getRawValue() : {};
    for (const code of Object.keys(this.fees.controls)) this.fees.removeControl(code, { emitEvent: false });
    for (const fee of policy.fees) {
      const treatment = availableTreatments(fee).includes(previousFees[fee.code])
        ? previousFees[fee.code]
        : fee.defaultTreatment;
      this.fees.addControl(fee.code, this.fb.nonNullable.control(treatment), { emitEvent: false });
    }
    this.mode.set('credit');
    if (this.financingForm.controls.quotationAmount.value) this.queue('details', 0);
  }

  private references(accounts: keyof CustomerAccounts, products?: number[] | null): AccountReference[] {
    return (this.context()?.accounts[accounts] ?? []).filter(
      (account) =>
        account.status?.active &&
        products?.includes(account.productId) &&
        account.currency?.code === this.policy()?.currencyCode
    );
  }

  private invalidate(stage: CreditStage) {
    if (stage === 'details') {
      this.financing.set(null);
      this.detailsGate.setValue(false);
    }
    if (stage !== 'charges') {
      this.schedule.set(null);
      this.conditionsGate.setValue(false);
    }
    this.cost.set(null);
    this.reviewedQuotation = null;
    this.chargesGate.setValue(false);
    this.calendarGate.setValue(false);
    this.analysisRequests.next(null);
    this.analysis.set(null);
    this.analysisFailure.set(null);
    this.loadingAnalysis.set(false);
    this.resetAssessment();
    this.assessmentAvailable.set(false);
  }

  private queue(stage: CreditStage, delay: number, invalidateFrom = stage) {
    if (this.mode() !== 'credit' || this.failure()?.kind === 'conflict') return;
    this.invalidate(invalidateFrom);
    this.failure.set(null);
    this.calculating.set(!!this.financingRequest());
    this.calculations.next(this.calculating() ? { stage, delay } : null);
  }

  private calculate(stage: CreditStage): Observable<unknown> {
    const request = this.financingRequest();
    if (!request) return of(null);
    const current = this.financing();
    const financing = current ? of(current) : this.quotations.financing(request);
    return financing.pipe(
      switchMap((preview) => {
        this.verifyEvidence(preview, request);
        this.financing.set(preview);
        this.businessDate.set(preview.businessDate);
        const ready = this.financingValid(preview, request);
        this.detailsGate.setValue(ready);
        if (stage === 'details' || !ready) return of(null);
        const terms = this.amortizationRequest(request, preview);
        if (!terms) return of(null);
        const currentSchedule = this.schedule();
        const amortization = currentSchedule ? of(currentSchedule) : this.quotations.amortization(terms);
        return amortization.pipe(
          switchMap((schedule) => {
            this.verifyEvidence(schedule, request);
            this.verifyEvidence(schedule.financing, request);
            if (
              schedule.businessDate !== preview.businessDate ||
              schedule.financing.businessDate !== preview.businessDate ||
              schedule.terms.amortizationType !== terms.amortizationType ||
              (schedule.schedule && schedule.schedule.terms.amortizationType !== terms.amortizationType)
            )
              throw new HttpErrorResponse({ status: 409 });
            this.schedule.set(schedule);
            const valid = !!schedule.schedule && this.financingValid(schedule.financing, request);
            this.conditionsGate.setValue(valid);
            if (stage !== 'charges' || !valid) return of(null);
            return this.quotations.cost(terms).pipe(
              tap((cost) => {
                this.verifyEvidence(cost.amortization, request);
                this.verifyEvidence(cost.amortization.financing, request);
                if (!cost.previewHash || cost.amortization.previewHash !== schedule.previewHash)
                  throw new HttpErrorResponse({ status: 409 });
                this.reviewedQuotation = terms;
                this.cost.set(cost);
              })
            );
          })
        );
      })
    );
  }

  private verifyEvidence(preview: FinancingPreview | AmortizationPreview, request: FinancingRequest) {
    if (
      preview?.clientId !== request.clientId ||
      preview.loanProductId !== request.loanProductId ||
      preview.currencyCode !== request.currencyCode ||
      preview.policy?.version !== request.policyVersion ||
      preview.policy.policyHash !== this.context()?.version.policyHash ||
      !preview.previewHash ||
      !preview.businessDate
    )
      throw new HttpErrorResponse({ status: 409 });
  }

  private financingValid(preview: FinancingPreview, request: FinancingRequest): boolean {
    const termDependent = preview.blockers.some((blocker) =>
      blocker.code.startsWith('ANNUAL_FEE_FUTURE_YEARS_NOT_PREVIEWED:')
    );
    return (
      (preview.complete || termDependent) &&
      preview.amounts.baseAmountToFinance != null &&
      (request.renewalLoanId == null ||
        (preview.renewal?.loanId === request.renewalLoanId && preview.renewal.settlementAmount != null)) &&
      request.collateralSavingsAccountIds.every((id) =>
        preview.collateral.some((account) => account.savingsAccountId === id && account.availableBalance != null)
      ) &&
      (!this.collateralRequired() || request.collateralSavingsAccountIds.length > 0) &&
      !preview.blockers.some(
        (blocker) =>
          blocker.field === 'collateralSavingsAccountIds' ||
          blocker.type === 'EVIDENCE' ||
          blocker.code === 'NATIVE_PRODUCT_CLOSED' ||
          blocker.code === 'PRINCIPAL_OUTSIDE_NATIVE_BOUNDS'
      )
    );
  }
}
