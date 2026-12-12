/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { LoanProductBasicDetails } from '../models/loan-product.model';
import {
  AmortizationPreview,
  AmortizationRequest,
  CostPreview,
  CustomerAccounts,
  FinancingPreview,
  FinancingRequest,
  QuotationBlocker
} from './credit-quotation.model';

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
    renewal: request.renewalLoanId
      ? {
          loanId: request.renewalLoanId,
          settlementAmount: '10000.00',
          asOf: businessDate,
          source: 'NATIVE_PREPAYMENT_TEMPLATE'
        }
      : null,
    collateral: request.collateralSavingsAccountIds.map((savingsAccountId) => ({
      savingsAccountId,
      availableBalance: '50000.00',
      source: 'NATIVE_SAVINGS_AVAILABLE_BALANCE'
    })),
    charges: [
      {
        code: 'OPENING',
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
    previewHash: `financing-${JSON.stringify([
      policyHash,
      request
    ])}`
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
  return {
    loanProductId: financing.loanProductId,
    clientId: financing.clientId,
    currencyCode: 'MXN',
    currencyDigits: 2,
    businessDate,
    policy: financing.policy,
    financing: { ...financing, blockers: [] },
    terms: { ...terms, firstRepaymentDate: terms.firstRepaymentDate ?? '2027-01-11', maturityDate: '2028-12-11' },
    schedule: {
      financedPrincipal: financing.amounts.totalFinancedPrincipal,
      fixedInstallment: '17100.00',
      principalInstallment: '15500.00',
      totals: { otherCharges: '800.00', payments: '450000.00', interest: '40000.00' }
    },
    nativeComparison: { status: 'NOT_EQUIVALENT', reasons: [nativeReason] },
    capabilities: [{ capability: 'FINANCIAL_EXECUTION_SUPPORTED', satisfied: false, reasons: [nativeReason] }],
    complete: true,
    blockers: [blocker],
    previewHash: `schedule-${JSON.stringify([
      financing.previewHash,
      terms
    ])}`
  };
}

export function costPreview(request: AmortizationRequest, policyHash = 'policy-a'): CostPreview {
  const amortization = schedulePreview(request, policyHash);
  amortization.financing.feeAssessments = [
    {
      code: 'OPENING',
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
      code: 'GPS_RENEWAL',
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
    vat: { interestVat: '6400.00', feeVat: '160.00', totalTax: '6560.00' },
    accounting: {
      transactionStrategy: null,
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
    previewHash: `cost-${amortization.previewHash}`
  };
}

/** Fixtures hold decimals as text. Fixtures for the HTTP wire send numeric literals as the plugin does. */
export function pluginJson(value: unknown): string {
  return JSON.stringify(value).replace(/"([\w]+)":"(-?\d+\.\d+)"/g, '"$1":$2');
}
