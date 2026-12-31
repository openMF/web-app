/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ClientsService } from 'app/clients/clients.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { Dates } from 'app/core/utils/dates';
import {
  configuration,
  creditPolicy,
  publicationReadiness,
  publishedVersion,
  template
} from 'app/products/loan-products/credit-product-policy/credit-product-policy.fixtures';
import { CreditProductPolicyService } from 'app/products/loan-products/credit-product-policy/credit-product-policy.service';
import { Subject, of, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { CreditOriginationState } from './credit-origination.state';
import {
  accounts,
  analysisPreview,
  readinessPreview,
  businessDate,
  costPreview,
  financingPreview,
  financingRequest,
  loanProduct,
  schedulePreview
} from './credit-quotation.fixtures';
import {
  AmortizationRequest,
  FinancialAnalysis,
  FinancialAnalysisRequest,
  FinancingPreview,
  FinancingRequest,
  OriginationReadinessRequest,
  availableTreatments
} from './credit-quotation.model';
import { CreditQuotationService } from './credit-quotation.service';

describe('Credit origination quotation state', () => {
  const version = publishedVersion({
    version: 1,
    status: 'EFFECTIVE',
    policyHash: 'policy-a',
    effectiveFrom: '2026-02-01'
  });
  let state: CreditOriginationState;
  let policies: { configuration: jest.Mock; effective: jest.Mock; readiness: jest.Mock; template: jest.Mock };
  let quotes: {
    financing: jest.Mock;
    amortization: jest.Mock;
    cost: jest.Mock;
    accounts: jest.Mock;
    financialAnalysis: jest.Mock;
    originationReadiness: jest.Mock;
  };
  let permissions: string[];
  let getClientLegalForm: jest.Mock;

  beforeEach(() => {
    jest.useFakeTimers();
    permissions = ['ALL_FUNCTIONS'];
    policies = {
      configuration: jest.fn().mockReturnValue(of(configuration())),
      effective: jest.fn().mockReturnValue(of(version)),
      readiness: jest.fn().mockReturnValue(of(publicationReadiness())),
      template: jest.fn().mockReturnValue(of(template()))
    };
    quotes = {
      financing: jest.fn((request: FinancingRequest) => of(financingPreview(request))),
      amortization: jest.fn((request: AmortizationRequest) => of(schedulePreview(request))),
      cost: jest.fn((request: AmortizationRequest) => of(costPreview(request))),
      accounts: jest.fn().mockReturnValue(of(accounts)),
      financialAnalysis: jest.fn((request: FinancialAnalysisRequest) => of(analysisPreview(request))),
      originationReadiness: jest.fn((request: OriginationReadinessRequest) => of(readinessPreview(request)))
    };
    getClientLegalForm = jest.fn((id: number) => of({ id, legalForm: { id: 1 } }));
    TestBed.configureTestingModule({ providers: [
        CreditOriginationState,
        { provide: AuthenticationService, useValue: { getCredentials: () => ({ permissions }) } },
        { provide: CreditProductPolicyService, useValue: policies },
        { provide: CreditQuotationService, useValue: quotes },
        { provide: ClientsService, useValue: { getClientLegalForm } },
        { provide: Dates, useValue: { getDate: (date: Date) => date.toISOString().slice(0, 10) } }
      ] });
    state = TestBed.inject(CreditOriginationState);
  });

  afterEach(() => jest.useRealTimers());

  function selectCredit() {
    state.select(loanProduct, 42);
    state.financingForm.patchValue({ quotationAmount: '9007199254740.91', collateralSavingsAccountIds: [81] });
    jest.advanceTimersByTime(350);
  }

  function calculateConditions() {
    state.recalculate('conditions');
    jest.runOnlyPendingTimers();
  }

  it('uses native for working capital, unconfigured products and servers without the policy resource', () => {
    state.select({ ...loanProduct, productType: 'working-capital' }, 42);
    expect(state.mode()).toBe('native');
    expect(policies.configuration).not.toHaveBeenCalled();
    policies.configuration.mockReturnValueOnce(
      of(
        configuration({
          status: 'UNCONFIGURED',
          policy: null,
          latestVersion: null,
          effectiveVersion: null
        })
      )
    );
    state.select(loanProduct, 42);
    expect(state.mode()).toBe('native');
    expect(policies.effective).not.toHaveBeenCalled();

    const noRoute = throwError(() => new HttpErrorResponse({ status: 404 }));
    policies.configuration.mockReturnValueOnce(noRoute);
    policies.template.mockReturnValueOnce(noRoute);
    state.select(loanProduct, 42);
    expect(state.mode()).toBe('native');
  });

  it('blocks native fallback on a permission failure or a configured product lacking a published policy', () => {
    policies.configuration.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403 })));
    state.select(loanProduct, 42);
    expect(state.mode()).toBe('blocked');
    expect(state.discoveryFailure()?.kind).toBe('permission');

    policies.effective.mockReturnValueOnce(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 404,
            error: JSON.stringify({ userMessageGlobalisationCode: 'error.msg.credit.product.policy.version.not.found' })
          })
      )
    );
    state.select(loanProduct, 42);
    expect(state.mode()).toBe('blocked');
    expect(state.discoveryFailure()?.kind).toBe('notPublished');
  });

  it('keeps a previously discovered policy product blocked if its policy endpoint disappears', () => {
    selectCredit();
    policies.configuration.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404 })));
    state.reload();
    expect(state.mode()).toBe('blocked');
    expect(state.financing()).toBeNull();
    expect(state.detailsGate.invalid).toBe(true);
  });

  it('requires the selected customer, target legal form, product currency and configuration readiness', () => {
    state.select(loanProduct, null);
    expect(state.inputReady).toBe(false);
    getClientLegalForm.mockReturnValueOnce(of({ id: 42, legalForm: { id: 2 } }));
    selectCredit();
    expect(state.eligible()).toBe(false);
    expect(quotes.financing).not.toHaveBeenCalled();

    state.select({ ...loanProduct, currency: { code: 'USD', name: 'USD' } }, 42);
    expect(state.inputReady).toBe(false);

    policies.effective.mockReturnValueOnce(
      of({
        ...version,
        readinessAtPublication: { ...version.readinessAtPublication, configurationReady: false }
      })
    );
    state.select(loanProduct, 42);
    expect(state.inputReady).toBe(false);
  });

  it('preserves exact amounts, applies down payment modes and sends only verified reference IDs', () => {
    selectCredit();
    expect(quotes.financing).toHaveBeenLastCalledWith(financingRequest());
    expect(state.financing()?.amounts).toMatchObject({
      quotationAmount: '9007199254740.91',
      totalFinancedPrincipal: '401160.00',
      netCustomerProceeds: '400000.00'
    });
    expect(state.detailsGate.valid).toBe(true);
    state.financingForm.patchValue({ downPaymentMode: 'AMOUNT', downPaymentAmount: '2499,99', renewalLoanId: 91 });
    expect(state.financing()).toBeNull();
    expect(state.detailsGate.invalid).toBe(true);
    jest.advanceTimersByTime(350);
    expect(quotes.financing).toHaveBeenLastCalledWith(
      financingRequest({ downPaymentAmount: '2499.99', renewalLoanId: 91 })
    );
    expect(state.financing()?.renewal?.settlementAmount).toBe('10000.00');

    state.financingForm.patchValue({ downPaymentMode: 'PERCENTAGE', downPaymentPercentage: '9' });
    expect(state.financingRequest()).toBeNull();
    state.financingForm.patchValue({ downPaymentMode: 'PERCENTAGE_AND_AMOUNT', downPaymentPercentage: '20.123456' });
    quotes.financing.mockReturnValueOnce(
      throwError(
        () =>
          new HttpErrorResponse({
            status: 400,
            error: JSON.stringify({
              errors: [
                {
                  parameterName: 'downPaymentAmount',
                  defaultUserMessage: 'The amount is inconsistent with the percentage.'
                }
              ]
            })
          })
      )
    );
    jest.advanceTimersByTime(350);
    expect(quotes.financing).toHaveBeenLastCalledWith(
      financingRequest({
        downPaymentAmount: '2499.99',
        downPaymentPercentage: '20.123456',
        renewalLoanId: 91
      })
    );
    expect(state.failure()).toMatchObject({ kind: 'invalid', details: [{ field: 'downPaymentAmount' }] });
    expect(state.detailsGate.invalid).toBe(true);

    state.financingForm.patchValue({ renewalLoanId: 999 });
    expect(state.financingRequest()).toBeNull();
    state.financingForm.patchValue({ renewalLoanId: null, collateralSavingsAccountIds: [
        81,
        999
      ] });
    expect(state.financingRequest()).toBeNull();
  });

  it('shows backend collateral and payoff blockers and prevents advancement with missing evidence', () => {
    selectCredit();
    state.financingForm.patchValue({ collateralSavingsAccountIds: [] });
    jest.runOnlyPendingTimers();
    expect(state.detailsGate.invalid).toBe(true);
    expect(state.financing()?.blockers[0].code).toBe('LIQUID_COLLATERAL_EVIDENCE_MISSING');
    quotes.financing.mockImplementationOnce((request) => {
      const preview = financingPreview(request);
      preview.renewal.settlementAmount = null;
      preview.amounts.renewalSettlementAmount = null;
      return of(preview);
    });
    state.financingForm.patchValue({ renewalLoanId: 91, collateralSavingsAccountIds: [81] });
    jest.runOnlyPendingTimers();
    expect(state.financing()?.amounts.renewalSettlementAmount).toBeNull();
    expect(state.detailsGate.invalid).toBe(true);
  });

  it('applies policy defaults and validates mutually exclusive PF and PD terms against the same financing hash', () => {
    selectCredit();
    calculateConditions();
    expect(quotes.amortization).toHaveBeenLastCalledWith({
      financing: financingRequest(),
      financingPreviewHash: state.financing()?.previewHash,
      amortizationType: 'PF',
      annualInterestRate: '20.5',
      numberOfRepayments: 24,
      repaymentEvery: 1,
      repaymentFrequency: 'MONTHS',
      principalGracePeriods: 2,
      graceMode: 'ZERO_PAYMENT',
      deferredInterestTreatment: 'DISTRIBUTE_EVENLY',
      expectedDisbursementDate: businessDate,
      firstRepaymentDate: null
    });

    state.termsForm.patchValue({ amortizationType: 'PD' });
    expect(state.conditionsGate.invalid).toBe(true);
    jest.runOnlyPendingTimers();
    expect(quotes.amortization).toHaveBeenLastCalledWith(
      expect.objectContaining({
        amortizationType: 'PD',
        principalGracePeriods: 1,
        graceMode: 'INTEREST_ONLY',
        deferredInterestTreatment: 'NOT_APPLICABLE'
      })
    );
    expect(state.conditionsGate.valid).toBe(true);

    for (const patch of [
      { annualInterestRate: '25' },
      { numberOfRepayments: 5 },
      { principalGracePeriods: 4 }
    ]) {
      const saved = state.termsForm.getRawValue();
      state.termsForm.patchValue(patch);
      expect(state.amortizationRequest(state.financingRequest(), state.financing())).toBeNull();
      state.termsForm.patchValue(saved);
    }
  });

  it('enforces locked overrides and rejects incompatible PD zero-payment grace', () => {
    const restricted = creditPolicy();
    restricted.accountOverrides.amortizationTypeSelectable = false;
    restricted.accountOverrides.interestRateOverridable = false;
    restricted.defaultAmortizationType = 'PD';
    restricted.gracePolicies.find((grace) => grace.amortizationType === 'PD')!.graceMode = 'ZERO_PAYMENT';
    policies.effective.mockReturnValueOnce(of({ ...version, policy: restricted }));
    selectCredit();
    calculateConditions();
    expect(quotes.amortization).not.toHaveBeenCalled();
    state.termsForm.patchValue({ principalGracePeriods: 0, annualInterestRate: '21' });
    jest.runOnlyPendingTimers();
    expect(quotes.amortization).not.toHaveBeenCalled();
    state.termsForm.patchValue({ annualInterestRate: '20.5' });
    jest.runOnlyPendingTimers();
    expect(quotes.amortization).toHaveBeenLastCalledWith(expect.objectContaining({ graceMode: 'NONE' }));
  });

  it('reprices one selection per policy fee and shows authoritative recurring cost, VAT and execution status', () => {
    selectCredit();
    calculateConditions();
    state.recalculate('charges');
    jest.runOnlyPendingTimers();
    expect(quotes.cost).toHaveBeenCalledWith(quotes.amortization.mock.calls[0][0]);
    expect(state.cost()?.vat.feeVat).toBe('160.00');
    expect(state.cost()?.amortization.financing.feeAssessments[1].collection).toBe('REPAYMENT_INSTALLMENT');
    expect(state.costReadyForExecution).toBe(false);
    expect(availableTreatments(creditPolicy().fees[1])).toEqual(['PAID_SEPARATELY']);
    state.fees.controls['OPENING'].setValue('PAID_SEPARATELY');
    expect(state.cost()).toBeNull();
    expect(state.detailsGate.invalid).toBe(true);
    jest.runOnlyPendingTimers();
    const sent = quotes.cost.mock.lastCall[0];
    expect(sent.financing.fees).toEqual([
      { code: 'OPENING', treatment: 'PAID_SEPARATELY' },
      { code: 'GPS_RENEWAL', treatment: 'PAID_SEPARATELY' }
    ]);
    expect(sent.financingPreviewHash).toBe(state.financing()?.previewHash);
    expect(state.cost()?.amortization.financing.amounts).toMatchObject({
      financedCharges: '0.00',
      separatelyPaidCosts: '1960.00',
      totalFinancedPrincipal: '400000.00'
    });
  });

  it('clears outdated financial evidence on a 409 and rereads the effective version before recalculating', () => {
    selectCredit();
    quotes.amortization.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409 })));
    calculateConditions();
    expect(state.failure()?.kind).toBe('conflict');
    expect(state.financing()).toBeNull();
    expect(state.conditionsGate.invalid).toBe(true);
    policies.effective.mockReturnValueOnce(of({ ...version, version: 2, policyHash: 'policy-b' }));
    quotes.financing.mockImplementationOnce((request) => of(financingPreview(request, 'policy-b')));
    state.recalculate('conditions');
    jest.runOnlyPendingTimers();
    expect(policies.effective).toHaveBeenCalledTimes(2);
    expect(quotes.financing).toHaveBeenLastCalledWith(expect.objectContaining({ policyVersion: 2 }));
    expect(state.financing()?.policy.version).toBe(2);
  });

  it('accepts costs for current PF terms and rejects costs for the previous terms', () => {
    selectCredit();
    calculateConditions();
    const previousTerms: AmortizationRequest = quotes.amortization.mock.lastCall[0];
    expect(previousTerms.amortizationType).toBe('PF');
    state.termsForm.patchValue({
      annualInterestRate: '21',
      firstRepaymentDate: new Date('2027-01-15T12:00:00Z')
    });
    jest.advanceTimersByTime(350);
    const currentSchedule = state.schedule();
    expect(currentSchedule?.terms).toMatchObject({ annualInterestRate: '21', firstRepaymentDate: '2027-01-15' });

    state.recalculate('charges');
    jest.runOnlyPendingTimers();
    expect(state.cost()?.amortization.previewHash).toBe(currentSchedule.previewHash);

    quotes.cost.mockReturnValueOnce(of(costPreview(previousTerms)));
    state.recalculate('charges');
    jest.runOnlyPendingTimers();
    expect(state.failure()?.kind).toBe('conflict');
    expect(state.cost()).toBeNull();
    expect(state.schedule()).toBeNull();
    expect(state.financing()).toBeNull();
  });

  it('reports quotation permission errors without switching to a native loan', () => {
    quotes.financing.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403 })));
    selectCredit();
    expect(state.failure()?.kind).toBe('permission');
    expect(state.detailsGate.invalid).toBe(true);
    expect(state.mode()).toBe('credit');
  });

  it('cancels stale policy and financing responses when the amount, product or customer changes', () => {
    const delayedPolicy = new Subject<ReturnType<typeof configuration>>();
    policies.configuration.mockReturnValueOnce(delayedPolicy);
    state.select({ ...loanProduct, id: 8 }, 42);
    expect(state.mode()).toBe('checking');
    const delayedFinancing = new Subject<FinancingPreview>();
    quotes.financing.mockReturnValueOnce(delayedFinancing);
    selectCredit();
    delayedPolicy.next(configuration());
    expect(policies.effective).toHaveBeenCalledTimes(1);
    state.financingForm.patchValue({ quotationAmount: '500000.00' });
    delayedFinancing.next(financingPreview());
    expect(state.financing()).toBeNull();
    jest.runOnlyPendingTimers();
    expect(state.financing()?.amounts.quotationAmount).toBe('500000.00');

    state.select(loanProduct, 43);
    expect(state.financing()).toBeNull();
    expect(state.detailsGate.invalid).toBe(true);
    expect(getClientLegalForm).toHaveBeenLastCalledWith(43);
    expect(state.financingForm.controls.quotationAmount.value).toBe('');
  });
  function reviewQuotation() {
    selectCredit();
    state.recalculate('charges');
    jest.runOnlyPendingTimers();
    expect(state.reviewCharges()).toBe(true);
    expect(state.reviewCalendar()).toBe(true);
    state.assessmentForm.controls.creditLine.setValue('AUTO');
  }

  it('uses the exact reviewed request and hash for analysis and rechecks the same assessment evidence', () => {
    reviewQuotation();
    state.openSummary();
    const request = { quotation: quotes.cost.mock.calls.at(-1)[0], costPreviewHash: state.cost()?.previewHash };
    expect(quotes.financialAnalysis).toHaveBeenCalledWith(request);
    expect(quotes.originationReadiness).toHaveBeenLastCalledWith({
      ...request,
      creditLine: 'AUTO',
      valuationReference: null,
      previousAssessmentHash: null
    });
    expect(state.assessment()?.readyForOrigination).toBe(false);
    const assessmentHash = state.assessment()?.assessmentHash;

    state.loadAssessment();
    expect(quotes.originationReadiness).toHaveBeenLastCalledWith(
      expect.objectContaining({ previousAssessmentHash: assessmentHash })
    );
    state.assessmentForm.controls.valuationReference.setValue('APP-99');
    expect(state.assessment()).toBeNull();
    expect(state.analysis()).not.toBeNull();
    state.loadAssessment();
    expect(quotes.originationReadiness).toHaveBeenLastCalledWith(
      expect.objectContaining({
        previousAssessmentHash: null,
        valuationReference: 'APP-99'
      })
    );
  });

  it('drops late analysis after PF/PD changes and requires a fresh review', () => {
    reviewQuotation();
    const pending = new Subject<FinancialAnalysis>();
    quotes.financialAnalysis.mockReturnValueOnce(pending);
    state.openSummary();
    expect(state.loadingAnalysis()).toBe(true);
    expect(state.assessment()).not.toBeNull();
    const request = quotes.financialAnalysis.mock.calls[0][0];
    state.termsForm.controls.amortizationType.setValue('PD');
    pending.next(analysisPreview(request));
    expect(state.analysis()).toBeNull();
    expect(state.assessment()).toBeNull();
    expect(state.cost()).toBeNull();
    expect(state.calendarGate.invalid).toBe(true);
    state.openSummary();
    expect(quotes.financialAnalysis).toHaveBeenCalledTimes(1);
  });

  it.each([
    true,
    false
  ])('reopens quotation review on HTTP or evidence hash conflicts (%s)', (httpConflict) => {
    reviewQuotation();
    if (httpConflict) {
      quotes.financialAnalysis.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409 })));
    } else {
      quotes.financialAnalysis.mockImplementationOnce((request) =>
        of({
          ...analysisPreview(request),
          amortizationPreviewHash: 'different'
        })
      );
    }
    state.openSummary();
    expect(state.failure()?.kind).toBe('conflict');
    expect(state.analysis()).toBeNull();
    expect(state.assessment()).toBeNull();
    expect(state.chargesGate.invalid).toBe(true);
    expect(state.calendarGate.invalid).toBe(true);
    expect(quotes.originationReadiness).not.toHaveBeenCalled();
  });

  it('keeps the reviewed quotation when the backend denies analysis and has no assessment route', () => {
    reviewQuotation();
    quotes.financialAnalysis.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403 })));
    quotes.originationReadiness.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404 })));
    state.openSummary();
    expect(state.analysisFailure()?.kind).toBe('permission');
    expect(state.assessmentFailure()?.kind).toBe('unavailable');
    expect(state.assessmentAvailable()).toBe(false);
    expect(state.calendarGate.valid).toBe(true);
    expect(state.cost()).not.toBeNull();
  });
  it('requires the exact analysis and assessment permissions when RBAC is enabled', () => {
    const before = environment.productionModeEnableRBAC;
    environment.productionModeEnableRBAC = true;
    try {
      permissions = ['ALL_FUNCTIONS_READ'];
      reviewQuotation();
      state.openSummary();
      expect(quotes.financialAnalysis).not.toHaveBeenCalled();
      expect(quotes.originationReadiness).not.toHaveBeenCalled();

      permissions = ['CALCULATE_CREDIT_FINANCIAL_ANALYSIS'];
      state.loadAnalysis();
      state.loadAssessment();
      expect(quotes.financialAnalysis).toHaveBeenCalledTimes(1);
      expect(quotes.originationReadiness).not.toHaveBeenCalled();

      permissions.push('ASSESS_CREDIT_ORIGINATION_READINESS');
      state.loadAssessment();
      expect(quotes.originationReadiness).toHaveBeenCalledTimes(1);
    } finally {
      environment.productionModeEnableRBAC = before;
    }
  });
});
