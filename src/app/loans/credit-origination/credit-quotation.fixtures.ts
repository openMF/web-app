/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { createHash } from 'node:crypto';
import { LoanProductBasicDetails } from '../models/loan-product.model';
import {
  AmortizationPreview,
  AmortizationRequest,
  CostPreview,
  CustomerAccounts,
  FeeAssessment,
  FinancialAnalysis,
  FinancialAnalysisRequest,
  FinancingPreview,
  FinancingRequest,
  OriginationReadinessAssessment,
  OriginationReadinessRequest,
  QuotationRate,
  ResolvedTerms,
  SchedulePeriod,
  QuotationBlocker
} from './credit-quotation.model';

function fixtureHash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export const businessDate = '2026-12-11';
const currency = {
  code: 'MXN',
  name: 'Mexican Peso',
  decimalPlaces: 2,
  displaySymbol: '$',
  displayLabel: 'Mexican Peso',
  nameCode: 'currency.MXN'
};
export const loanProduct: LoanProductBasicDetails = {
  id: 7,
  name: 'Auto MXN',
  shortName: 'AMX',
  productType: 'loan',
  description: '',
  currency
};
export const accounts: CustomerAccounts = {
  loanAccounts: [
    { id: 91, productId: 8, productName: 'Auto renewal', accountNo: 'L-091', currency, status: { active: true } }
  ],
  savingsAccounts: [
    { id: 81, productId: 21, productName: 'TCG savings', accountNo: 'S-081', currency, status: { active: true } }
  ]
};

export function financingRequest(overrides: Partial<FinancingRequest> = {}): FinancingRequest {
  return {
    loanProductId: 7,
    clientId: 42,
    currencyCode: 'MXN',
    policyVersion: 1,
    quotationAmount: '9007199254740.91',
    downPaymentAmount: null,
    downPaymentPercentage: null,
    renewalLoanId: null,
    collateralSavingsAccountIds: [81],
    fees: [
      { code: 'OPENING', treatment: 'FINANCED' },
      { code: 'GPS_RENEWAL', treatment: 'PAID_SEPARATELY' }
    ],
    ...overrides
  };
}

export function financingPreview(request = financingRequest(), policyHash = 'policy-a'): FinancingPreview {
  const openingFinanced = request.fees.find((fee) => fee.code === 'OPENING')?.treatment === 'FINANCED';
  return {
    loanProductId: request.loanProductId,
    clientId: request.clientId,
    currencyCode: 'MXN',
    currencyDigits: 2,
    roundingMode: 'HALF_EVEN',
    businessDate,
    policy: {
      loanProductId: request.loanProductId,
      version: request.policyVersion,
      policyHash,
      effectiveFrom: '2026-02-01',
      productCode: 'CSAF-AUTO'
    },
    amounts: {
      quotationAmount: request.quotationAmount,
      downPaymentAmount: request.quotationAmount === '512500' ? '102500.00' : '100000.00',
      downPaymentPercentage: '20.000000',
      renewalSettlementAmount: request.renewalLoanId ? '10000.00' : '0.00',
      approvedAdjustmentsNet: '0.00',
      baseAmountToFinance: '400000.00',
      financedCharges: openingFinanced ? '1160.00' : '0.00',
      totalFinancedPrincipal: openingFinanced ? '401160.00' : '400000.00',
      grossDisbursement: openingFinanced ? '401160.00' : '400000.00',
      customerPaidDeductions: '0.00',
      netCustomerProceeds: '400000.00',
      separatelyPaidCosts: openingFinanced ? '800.00' : '1960.00',
      requiredLiquidCollateral: '40000.00',
      verifiedLiquidCollateral: request.collateralSavingsAccountIds.length ? '50000.00' : '0.00',
      liquidCollateralShortfall: request.collateralSavingsAccountIds.length ? '0.00' : '40000.00'
    },
    downPaymentSource: 'POLICY_DEFAULT',
    adjustments: [],
    renewal: request.renewalLoanId
      ? {
          loanId: request.renewalLoanId,
          loanProductId: 8,
          settlementAmount: '10000.00',
          asOf: businessDate,
          source: 'NATIVE_PREPAYMENT_TEMPLATE'
        }
      : null,
    collateral: request.collateralSavingsAccountIds.map((savingsAccountId) => ({
      savingsAccountId,
      savingsProductId: 21,
      availableBalance: '50000.00',
      source: 'NATIVE_SAVINGS_AVAILABLE_BALANCE'
    })),
    charges: [
      {
        code: 'OPENING',
        chargeId: 51,
        nativeCalculationType: 1,
        calculationBase: 'NOT_APPLICABLE',
        baseAmount: null,
        name: 'Opening commission',
        category: 'ORIGINATION_COMMISSION',
        recurrence: 'ONE_TIME',
        treatment: openingFinanced ? 'FINANCED' : 'PAID_SEPARATELY',
        rate: '1.000000',
        amount: '1160.00',
        vatApplicable: true
      },
      {
        code: 'GPS_RENEWAL',
        chargeId: 52,
        nativeCalculationType: 1,
        calculationBase: 'NOT_APPLICABLE',
        baseAmount: null,
        name: 'GPS annual fee',
        category: 'GPS_SUBSEQUENT_YEARS',
        recurrence: 'ANNUAL',
        treatment: 'PAID_SEPARATELY',
        rate: null,
        amount: '800.00',
        vatApplicable: false
      }
    ],
    feeAssessments: [],
    reconciliation: [
      {
        step: 'FINANCED_CHARGE:OPENING',
        operation: '+',
        amount: '1160.00',
        result: openingFinanced ? '401160.00' : '400000.00'
      },
      { step: 'NET_CUSTOMER_PROCEEDS', operation: '=', amount: '400000.00', result: '400000.00' }
    ],
    readyForOrigination: false,
    complete: true,
    blockers: request.collateralSavingsAccountIds.length
      ? [
          {
            code: 'ANNUAL_FEE_FUTURE_YEARS_NOT_PREVIEWED:GPS_RENEWAL',
            type: 'EXECUTION',
            field: 'fees[1].annualFinancing',
            detail: 'Future assessments require amortization terms.',
            amount: null
          }
        ]
      : [
          {
            code: 'LIQUID_COLLATERAL_EVIDENCE_MISSING',
            type: 'EVIDENCE',
            field: 'collateralSavingsAccountIds',
            detail: 'Select a verified collateral account.',
            amount: '40000.00'
          }
        ],
    previewHash: fixtureHash([
      policyHash,
      request
    ])
  };
}

export function schedulePreview(request: AmortizationRequest, policyHash = 'policy-a'): AmortizationPreview {
  const financing = financingPreview(request.financing, policyHash);
  const { financing: _inputs, financingPreviewHash: _hash, ...terms } = request;
  const nativeReason = 'Native Fineract cannot reproduce this schedule.';
  const blocker: QuotationBlocker = {
    code: 'NATIVE_SCHEDULE_NOT_EQUIVALENT',
    type: 'EXECUTION' as const,
    field: 'amortizationType',
    detail: nativeReason,
    amount: null
  };
  const resolved: ResolvedTerms = {
    ...terms,
    dayCountConvention: 'THIRTY_360',
    firstRepaymentDate: terms.firstRepaymentDate ?? '2027-01-11',
    maturityDate: '2028-12-11'
  };
  const pf = terms.amortizationType === 'PF';
  const zero = '0.00';
  const first = resolved.firstRepaymentDate;
  const opening = financing.amounts.totalFinancedPrincipal;
  const fixtureRow: SchedulePeriod = {
    period: 1,
    fromDate: terms.expectedDisbursementDate,
    dueDate: first,
    days: 30,
    grace: true,
    openingPrincipal: opening,
    principal: zero,
    interestAccrued: '6800.00',
    interest: pf ? zero : '6800.00',
    deferredInterest: zero,
    interestVat: pf ? zero : '1088.00',
    otherCharges: zero,
    totalPayment: pf ? zero : '7888.00',
    capitalizedInterest: zero,
    waivedInterest: zero,
    closingPrincipal: opening,
    deferredInterestBalance: pf ? '6800.00' : zero
  };
  const periods: SchedulePeriod[] = [
    fixtureRow,
    {
      ...fixtureRow,
      period: 2,
      fromDate: first,
      dueDate: '2027-02-11',
      grace: false,
      principal: '15500.00',
      interest: '6800.00',
      deferredInterest: pf ? '6800.00' : zero,
      interestVat: pf ? '2176.00' : '1088.00',
      totalPayment: pf ? '31276.00' : '23388.00',
      closingPrincipal: '385660.00',
      deferredInterestBalance: zero
    },
    {
      ...fixtureRow,
      period: 3,
      fromDate: '2027-02-11',
      dueDate: '2027-03-11',
      grace: false,
      openingPrincipal: '385660.00',
      principal: '15500.00',
      interestAccrued: '6500.00',
      interest: '6500.00',
      interestVat: '1040.00',
      otherCharges: '800.00',
      totalPayment: '23840.00',
      closingPrincipal: '370160.00',
      deferredInterestBalance: zero
    }
  ];
  return {
    loanProductId: financing.loanProductId,
    clientId: financing.clientId,
    currencyCode: 'MXN',
    currencyDigits: 2,
    roundingMode: 'HALF_EVEN',
    businessDate,
    policy: financing.policy,
    financing: { ...financing, blockers: [] },
    terms: resolved,
    schedule: {
      terms: resolved,
      financedPrincipal: financing.amounts.totalFinancedPrincipal,
      amortizedPrincipal: opening,
      installmentBasis: pf ? 'PRINCIPAL_INTEREST_AND_VAT' : null,
      levelInstallment: pf ? '17100.00' : null,
      fixedInstallment: pf ? '17100.00' : null,
      principalInstallment: pf ? null : '15500.00',
      finalInstallmentCorrection: zero,
      interestVat: { status: 'APPLIED', rate: '16.00', source: 'NATIVE_TAX_GROUP:31', detail: null },
      otherCharges: { status: 'APPLIED', rate: null, source: null, detail: null },
      periods,
      totals: {
        principal: opening,
        interestAccrued: pf ? '46800.00' : '40000.00',
        interest: '40000.00',
        deferredInterest: pf ? '6800.00' : zero,
        capitalizedInterest: zero,
        waivedInterest: zero,
        interestVat: '6400.00',
        otherCharges: '800.00',
        payments: '450000.00',
        finalOutstandingPrincipal: zero,
        finalDeferredInterestBalance: zero
      }
    },
    nativeComparison: {
      status: 'NOT_EQUIVALENT',
      reasons: [nativeReason],
      nativeAmortizationMethod: 1,
      comparedPeriods: 0,
      differenceCount: 0,
      differences: []
    },
    capabilities: [{ capability: 'FINANCIAL_EXECUTION_SUPPORTED', satisfied: false, reasons: [nativeReason] }],
    complete: true,
    blockers: [blocker],
    previewHash: fixtureHash([
      financing.previewHash,
      terms
    ])
  };
}

export function costPreview(request: AmortizationRequest, policyHash = 'policy-a'): CostPreview {
  const amortization = schedulePreview(request, policyHash);
  const feeFields: Pick<
    FeeAssessment,
    'calculationBase' | 'taxGroupId' | 'bonus' | 'originalFeeAmount' | 'originalFeeVat' | 'originalTotal'
  > = {
    calculationBase: null,
    taxGroupId: null,
    bonus: null,
    originalFeeAmount: null,
    originalFeeVat: null,
    originalTotal: null
  };
  amortization.financing.feeAssessments = [
    {
      ...feeFields,
      code: 'OPENING',
      chargeId: 51,
      category: 'ORIGINATION_COMMISSION',
      recurrence: 'ONE_TIME',
      vatAmountMode: 'TAX_EXCLUSIVE',
      coverageYear: 1,
      coverageFrom: businessDate,
      collectionDate: businessDate,
      collection: request.financing.fees[0].treatment === 'FINANCED' ? 'FINANCED_UPFRONT' : 'PAID_SEPARATELY',
      vatRate: '16.000000',
      feeAmount: '1000.00',
      feeVat: '160.00',
      total: '1160.00'
    },
    {
      ...feeFields,
      code: 'GPS_RENEWAL',
      chargeId: 52,
      category: 'GPS_SUBSEQUENT_YEARS',
      recurrence: 'ANNUAL',
      vatAmountMode: null,
      coverageYear: 2,
      coverageFrom: '2027-12-11',
      collectionDate: '2027-12-11',
      collection: 'REPAYMENT_INSTALLMENT',
      vatRate: null,
      feeAmount: '800.00',
      feeVat: '0.00',
      total: '800.00'
    }
  ];
  const amortizationBlockers = amortization.blockers;
  const accountingBlocker: QuotationBlocker = {
    code: 'UNVERIFIED_FEE_MAPPING',
    type: 'EXECUTION' as const,
    field: 'accounting',
    detail: 'A required fee accounting mapping is unverified.',
    amount: null
  };
  return {
    amortization,
    initialNonFinancedFees: amortization.financing.amounts.separatelyPaidCosts,
    payments: (amortization.schedule?.periods ?? []).map((period) => ({
      period: period.period,
      date: period.dueDate,
      principal: period.principal,
      interestAmount: period.interest,
      recoveredGraceInterest: period.deferredInterest,
      interestVat: period.interestVat,
      feeAmount: period.otherCharges,
      feeVat: '0.00',
      totalTax: period.interestVat,
      totalPayment: period.totalPayment
    })),
    vat: { interestVat: '6400.00', feeVat: '160.00', totalTax: '6560.00' },
    accounting: {
      transactionStrategy: null,
      allocationOrder: [],
      accountingRule: 2,
      mappings: [],
      renewalEvidence: null,
      allocationVerified: false,
      requiredMappingsVerified: false,
      executionVerified: false,
      blockers: [accountingBlocker]
    },
    complete: true,
    blockers: [
      ...amortizationBlockers,
      accountingBlocker
    ],
    previewHash: fixtureHash(amortization.previewHash)
  };
}

export function analysisPreview(request: FinancialAnalysisRequest): FinancialAnalysis {
  const cost = costPreview(request.quotation);
  const { amortization: quote } = cost;
  const cat: QuotationRate = {
    status: 'METHODOLOGY_UNAPPROVED',
    annualPercentage: null,
    method: null,
    methodVersion: null,
    annualizationDays: null,
    workingPrecision: null,
    presentationDigits: null,
    relativeResidualTolerance: null,
    relativeResidual: null,
    iterations: null
  };
  return {
    loanProductId: quote.loanProductId,
    clientId: quote.clientId,
    currencyCode: quote.currencyCode,
    policy: quote.policy,
    costPreviewHash: request.costPreviewHash,
    amortizationPreviewHash: quote.previewHash,
    financingPreviewHash: quote.financing.previewHash,
    cashFlowConvention: 'SIMULATOR_CUSTOMER_RECEIPTS_NEGATIVE',
    methodologyVersion: 'CUSTOMER_CASH_FLOW_V1',
    cashFlows: [
      {
        date: quote.terms.expectedDisbursementDate,
        lines: [
          {
            kind: 'GROSS_DISBURSEMENT',
            amount: '-401160.00',
            includedInCashFlow: true,
            repaymentPeriod: null,
            feeCode: null,
            coverageYear: null
          },
          {
            kind: 'FINANCED_FEE_RETAINED',
            amount: '1160.00',
            includedInCashFlow: true,
            repaymentPeriod: null,
            feeCode: 'OPENING',
            coverageYear: 1
          },
          {
            kind: 'DOWN_PAYMENT_APPLIED_TO_FINANCING_BASE',
            amount: '102500.00',
            includedInCashFlow: false,
            repaymentPeriod: null,
            feeCode: null,
            coverageYear: null
          }
        ],
        signedNetAmount: '-400000.00'
      },
      {
        date: '2027-03-11',
        lines: [
          {
            kind: 'INSTALLMENT_FEE',
            amount: '800.00',
            includedInCashFlow: true,
            repaymentPeriod: 3,
            feeCode: 'GPS_RENEWAL',
            coverageYear: 2
          }
        ],
        signedNetAmount: '800.00'
      }
    ],
    summary: {
      initialCustomerCashFlow: '-400000.00',
      totalFinancedPrincipal: quote.financing.amounts.totalFinancedPrincipal,
      netDisbursement: '400000.00',
      totalRepaymentPrincipal: quote.financing.amounts.totalFinancedPrincipal,
      totalInterest: '46800.00',
      totalGraceInterest: '6800.00',
      totalVat: '6560.00',
      totalCommissions: '1160.00',
      totalRecurringCharges: '800.00',
      totalCustomerFinancingCost: '50000.00'
    },
    tir: {
      ...cat,
      status: 'CALCULATED',
      annualPercentage: '22.345678',
      method: 'DATED_NPV_ACTUAL_365_FIXED',
      methodVersion: '1'
    },
    cat,
    cashFlowComplete: true,
    financialReady: false,
    blockers: cost.blockers
  };
}

export function readinessPreview(request: OriginationReadinessRequest): OriginationReadinessAssessment {
  const cost = costPreview(request.quotation);
  const { amortization: quote } = cost;
  const analysis = analysisPreview(request);
  const ltvBlocker: QuotationBlocker = {
    code: 'LTV_LIMIT_EXCEEDED',
    type: 'NATIVE',
    field: 'valuationReference',
    detail: 'The proposed loan-to-value exceeds the permitted limit. Revise the quotation.',
    amount: '51160.00'
  };
  return {
    policy: quote.policy,
    businessDate: quote.businessDate,
    currencyCode: quote.currencyCode,
    creditLine: request.creditLine,
    customer: { clientId: quote.clientId, type: 'NATURAL_PERSON', active: true, eligible: true },
    productEligible: true,
    costPreviewHash: request.costPreviewHash,
    financingPreviewHash: quote.financing.previewHash,
    amortizationPreviewHash: quote.previewHash,
    terms: quote.terms,
    amounts: quote.financing.amounts,
    financingLimits: {
      minimumNativePrincipal: '10000.00',
      maximumNativePrincipal: '800000.00',
      maximumCreditLinePrincipal: '500000.00',
      maximumPermissiblePrincipal: '350000.00',
      blockers: []
    },
    ltv: {
      required: true,
      ready: false,
      exposureBasis: 'TOTAL_FINANCED_PRINCIPAL',
      valuation: request.valuationReference
        ? {
            reference: request.valuationReference,
            appraisedValue: '500000.00',
            currencyCode: quote.currencyCode,
            effectiveFrom: '2026-11-01',
            validThrough: '2026-12-31',
            approvedBy: 3
          }
        : null,
      maximumLtvPercentage: '70.00',
      proposedLtvPercentage: request.valuationReference ? '80.232' : null,
      proposedExposure: '401160.00',
      maximumCollateralBackedExposure: '350000.00',
      maximumPermissibleExposure: '350000.00',
      remainingCapacity: '0.00',
      excessExposure: '51160.00',
      blockers: [ltvBlocker]
    },
    liquidCollateral: {
      required: true,
      ready: false,
      balanceSufficient: false,
      basis: 'BASE_AMOUNT_TO_FINANCE',
      percentage: '15.00',
      requiredAmount: '60000.00',
      verifiedAvailableAmount: '50000.00',
      shortfall: '10000.00',
      evidence: quote.financing.collateral,
      blockers: []
    },
    bonusedFees: [],
    accounting: cost.accounting,
    servicing: [{ operation: 'REPAYMENT', evidenceStatus: 'UNVERIFIED', reason: 'Lifecycle posting not verified.' }],
    nativeComparison: quote.nativeComparison,
    simulatorParity: 'APPROVAL_EVIDENCE_UNAVAILABLE',
    tir: analysis.tir,
    cat: analysis.cat,
    capabilities: quote.capabilities,
    readyForOrigination: false,
    blockers: [
      ...cost.blockers,
      ltvBlocker
    ],
    assessmentHash: 'a'.repeat(64)
  };
}

/** Fixtures hold decimals as text. Fixtures for the HTTP wire send numeric literals as the plugin does. */
export function pluginJson(value: unknown): string {
  return JSON.stringify(value).replace(/"([\w]+)":"(-?\d+\.\d+)"/g, '"$1":$2');
}
