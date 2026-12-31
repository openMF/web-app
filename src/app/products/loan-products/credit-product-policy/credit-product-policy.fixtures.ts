/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  CreditPolicyAudit,
  CreditPolicyConfiguration,
  CreditPolicyReadiness,
  CreditPolicyTemplate,
  CreditPolicyVersion,
  CreditProductPolicy,
  NativeContext,
  NativeLoanProduct,
  Readiness,
  VersionSummary
} from './credit-product-policy.model';
import { CreditPolicyReferences } from './credit-product-policy.service';

/** Test fixtures shaped like Savings Plugin credit product policy responses; every rule of the policy is satisfied. */
export function creditPolicy(): CreditProductPolicy {
  return {
    productCode: 'CSAF-AUTO',
    displayName: 'CSAF Auto',
    applicability: [
      'CSAF',
      'AUTO'
    ],
    targetCustomerTypes: ['NATURAL_PERSON'],
    currencyCode: 'MXN',
    supportedAmortizationTypes: [
      'PF',
      'PD'
    ],
    defaultAmortizationType: 'PF',
    interestRate: {
      defaultAnnualRate: '20.5',
      minimumAnnualRate: '18',
      maximumAnnualRate: '24.123456',
      interestMethod: 'DECLINING_BALANCE',
      dayCountConvention: 'THIRTY_360'
    },
    term: {
      defaultNumberOfRepayments: 24,
      minimumNumberOfRepayments: 12,
      maximumNumberOfRepayments: 48,
      repaymentEvery: 1,
      repaymentFrequency: 'MONTHS'
    },
    gracePolicies: [
      {
        amortizationType: 'PF',
        graceMode: 'ZERO_PAYMENT',
        principalGracePeriods: 2,
        interestPaymentGracePeriods: 2,
        maximumPrincipalGracePeriods: 3,
        deferredInterestTreatment: 'DISTRIBUTE_EVENLY'
      },
      {
        amortizationType: 'PD',
        graceMode: 'INTEREST_ONLY',
        principalGracePeriods: 1,
        interestPaymentGracePeriods: 0,
        maximumPrincipalGracePeriods: 3,
        deferredInterestTreatment: 'NOT_APPLICABLE'
      }
    ],
    downPayment: {
      required: true,
      defaultPercentage: '20',
      minimumPercentage: '10',
      maximumPercentage: '50',
      minimumAmount: '1000.00',
      maximumAmount: '9999999999999.99',
      inputModes: [
        'PERCENTAGE',
        'AMOUNT'
      ]
    },
    renewal: { allowed: true, eligibleLoanProductIds: [8], maximumShareOfQuotationPercentage: '30' },
    fees: [
      {
        code: 'OPENING',
        category: 'ORIGINATION_COMMISSION',
        chargeId: 11,
        recurrence: 'ONE_TIME',
        defaultTreatment: 'FINANCED',
        allowedTreatments: [
          'FINANCED',
          'PAID_SEPARATELY'
        ],
        annualFinancing: 'NOT_APPLICABLE',
        vatApplicable: true,
        vatAmountMode: 'TAX_EXCLUSIVE'
      },
      {
        code: 'GPS_RENEWAL',
        category: 'GPS_SUBSEQUENT_YEARS',
        chargeId: 12,
        recurrence: 'ANNUAL',
        defaultTreatment: 'PAID_SEPARATELY',
        allowedTreatments: [
          'FINANCED',
          'PAID_SEPARATELY'
        ],
        annualFinancing: 'CUSTOMER_PAYS_FIRST_YEAR_FINANCE_SUBSEQUENT',
        vatApplicable: false,
        vatAmountMode: null
      }
    ],
    vat: { taxGroupId: 3, applyToInterest: true, applyToFees: true },
    collateral: {
      maximumLoanToValuePercentage: '80',
      liquidCollateralPercentage: '10',
      liquidCollateralBasis: 'BASE_AMOUNT_TO_FINANCE',
      eligibleCollateralSavingsProductIds: [21],
      ltvExposureBasis: 'TOTAL_FINANCED_PRINCIPAL'
    },
    bonuses: [{ code: 'LOYALTY', type: 'COMMISSION_DISCOUNT', maximumPercentage: '50', requiresAuthorization: true }],
    accountOverrides: {
      amortizationTypeSelectable: true,
      interestRateOverridable: true,
      numberOfRepaymentsOverridable: true,
      principalGraceOverridable: true,
      downPaymentOverridable: true
    },
    tirConvention: 'DATED_ACTUAL_365_FIXED',
    // Not in classification order, and with exact decimal text, to prove both survive a round trip.
    creditLineLimits: [
      { creditLine: 'AUTO', maximumFinancedPrincipal: '750000.00' },
      { creditLine: 'CSAF', maximumFinancedPrincipal: '1500000.5' }
    ]
  };
}

export function nativeProduct(): NativeLoanProduct {
  return {
    loanProductId: 7,
    name: 'Auto MXN',
    shortName: 'AMX',
    currencyCode: 'MXN',
    currencyDigits: 2,
    currencyMultiple: null,
    startDate: '2026-01-01',
    closeDate: null,
    defaultPrincipal: '250000.00',
    minimumPrincipal: '50000.00',
    maximumPrincipal: '9999999999999.99',
    annualNominalInterestRate: '20.5',
    nominalInterestRatePerPeriod: '20.5',
    minimumNominalInterestRatePerPeriod: '18',
    maximumNominalInterestRatePerPeriod: '24.123456',
    interestPeriodFrequency: 3,
    interestMethod: 0,
    amortizationMethod: 1,
    equalAmortization: false,
    repaymentEvery: 1,
    repaymentFrequency: 2,
    numberOfRepayments: 24,
    minimumNumberOfRepayments: 12,
    maximumNumberOfRepayments: 48,
    graceOnPrincipalPeriods: null,
    graceOnInterestPeriods: null,
    graceInterestFreePeriods: null,
    daysInMonth: 30,
    daysInYear: 360,
    loanScheduleType: 'CUMULATIVE',
    interestRecalculationEnabled: false,
    floatingInterestRate: false,
    nativeDownPaymentEnabled: false,
    nativeDownPaymentPercentage: null,
    holdGuaranteeFunds: false,
    mandatoryGuaranteePercentage: null,
    multipleDisbursals: false,
    overrides: { amortization: true, interestMethod: false, repaymentEvery: false, moratorium: true },
    productChargeIds: [11]
  };
}

export function nativeContext(): NativeContext {
  return {
    product: nativeProduct(),
    charges: [
      {
        chargeId: 11,
        name: 'Opening commission',
        currencyCode: 'MXN',
        amount: '1234.567891',
        appliesTo: 1,
        chargeTime: 1,
        calculation: 1,
        paymentMode: 0,
        penalty: false,
        active: true,
        minimumCap: null,
        maximumCap: null,
        taxGroupId: 3
      }
    ],
    taxGroup: { taxGroupId: 3, name: 'IVA', activePercentage: '16.000000', activeComponents: 1 },
    renewalLoanProducts: [{ productId: 8, name: 'Auto renewal', currencyCode: 'MXN', closeDate: null }],
    collateralSavingsProducts: [{ productId: 21, name: 'Guarantee savings', currencyCode: 'MXN', closeDate: null }]
  };
}

export function readiness(overrides: Partial<Readiness> = {}): Readiness {
  return {
    policyValid: true,
    configurationReady: true,
    nativeExecutionReady: false,
    nativeConfigurationChanged: false,
    blockers: [
      {
        code: 'PF_PD_SCHEDULE_PARITY_NOT_IMPLEMENTED',
        type: 'EXECUTION',
        field: 'supportedAmortizationTypes',
        detail: null
      },
      {
        code: 'CHARGE_NOT_COLLECTED_AT_DISBURSEMENT:OPENING',
        type: 'EXECUTION',
        field: 'fees[0].chargeId',
        detail: null
      }
    ],
    ...overrides
  };
}

const OPTIONS: CreditPolicyTemplate['options'] = {
  CreditLine: [
    'CSAF',
    'C_SIMPLE',
    'AUTO'
  ],
  CustomerType: [
    'NATURAL_PERSON',
    'LEGAL_ENTITY'
  ],
  AmortizationType: [
    'PF',
    'PD'
  ],
  InterestMethod: [
    'DECLINING_BALANCE',
    'FLAT'
  ],
  DayCountConvention: [
    'THIRTY_360',
    'ACTUAL_360',
    'ACTUAL_365',
    'ACTUAL_ACTUAL'
  ],
  RepaymentFrequency: [
    'DAYS',
    'WEEKS',
    'MONTHS',
    'SEMI_MONTHLY'
  ],
  GraceMode: [
    'NONE',
    'INTEREST_ONLY',
    'ZERO_PAYMENT'
  ],
  DeferredInterestTreatment: [
    'NOT_APPLICABLE',
    'COLLECT_AT_FIRST_INSTALLMENT',
    'DISTRIBUTE_EVENLY',
    'CAPITALIZE',
    'WAIVE'
  ],
  DownPaymentInputMode: [
    'PERCENTAGE',
    'AMOUNT'
  ],
  FeeCategory: [
    'ORIGINATION_COMMISSION',
    'GPS_SUBSEQUENT_YEARS',
    'OTHER'
  ],
  FeeTreatment: [
    'FINANCED',
    'DEDUCTED_FROM_DISBURSEMENT',
    'PAID_SEPARATELY'
  ],
  FeeRecurrence: [
    'ONE_TIME',
    'ANNUAL'
  ],
  AnnualFeeFinancing: [
    'NOT_APPLICABLE',
    'FINANCE_FULL_TERM',
    'CUSTOMER_PAYS_FIRST_YEAR_FINANCE_SUBSEQUENT',
    'FINANCE_FIRST_YEAR_ONLY',
    'EXCLUDE_FUTURE_YEARS'
  ],
  LiquidCollateralBasis: [
    'BASE_AMOUNT_TO_FINANCE',
    'TOTAL_FINANCED_PRINCIPAL'
  ],
  BonusType: [
    'COMMISSION_DISCOUNT',
    'LIFE_INSURANCE_BONUS'
  ]
};

export function template(): CreditPolicyTemplate {
  return {
    capabilities: [
      { feature: 'PRODUCT_CLASSIFICATION', configurationSupported: true, nativeExecutionSupported: true, detail: null },
      {
        feature: 'PD_DECREASING_PAYMENTS',
        configurationSupported: true,
        nativeExecutionSupported: false,
        detail: null
      },
      { feature: 'FINANCIAL_EXECUTION', configurationSupported: false, nativeExecutionSupported: false, detail: null }
    ],
    options: OPTIONS,
    readPermission: 'READ_CREDIT_PRODUCT_POLICY',
    updatePermission: 'UPDATE_CREDIT_PRODUCT_POLICY',
    publishPermission: 'PUBLISH_CREDIT_PRODUCT_POLICY',
    restrictions: [
      'CONFIGURATION_ONLY_NO_FINANCIAL_EXECUTION',
      'PUBLISHED_VERSIONS_ARE_IMMUTABLE'
    ]
  };
}

export function versionSummary(overrides: Partial<VersionSummary> = {}): VersionSummary {
  return {
    version: 1,
    draftRevision: 2,
    effectiveFrom: '2026-02-01',
    effectiveTo: null,
    status: 'EFFECTIVE',
    policyHash: 'a1b2c3d4e5f6a7b8c9d0',
    publishedAtUtc: '2026-01-31T10:15:30Z',
    ...overrides
  };
}

export function configuration(overrides: Partial<CreditPolicyConfiguration> = {}): CreditPolicyConfiguration {
  return {
    loanProductId: 7,
    revision: 3,
    status: 'DRAFT',
    policy: creditPolicy(),
    nativeContext: nativeContext(),
    readiness: readiness(),
    latestVersion: versionSummary(),
    effectiveVersion: versionSummary(),
    capabilities: template().capabilities,
    ...overrides
  };
}

export function unconfigured(): CreditPolicyConfiguration {
  return configuration({
    revision: 0,
    status: 'UNCONFIGURED',
    policy: null,
    readiness: null,
    latestVersion: null,
    effectiveVersion: null
  });
}

export function publicationReadiness(overrides: Partial<CreditPolicyReadiness> = {}): CreditPolicyReadiness {
  return {
    loanProductId: 7,
    revision: 3,
    status: 'DRAFT',
    publishable: true,
    readiness: readiness(),
    capabilities: template().capabilities,
    ...overrides
  };
}

export function publishedVersion(overrides: Partial<CreditPolicyVersion> = {}): CreditPolicyVersion {
  return {
    loanProductId: 7,
    version: 2,
    draftRevision: 3,
    effectiveFrom: '2026-12-15',
    effectiveTo: null,
    status: 'SCHEDULED',
    productCode: 'CSAF-AUTO',
    policyHash: 'f0e1d2c3b4a5968778695a4b',
    publishedBy: 1,
    publishedAtUtc: '2026-12-11T09:00:00Z',
    businessDate: '2026-12-11',
    policy: creditPolicy(),
    nativeContext: nativeContext(),
    readinessAtPublication: readiness(),
    ...overrides
  };
}

export function auditEntry(overrides: Partial<CreditPolicyAudit> = {}): CreditPolicyAudit {
  return {
    loanProductId: 7,
    operation: 'UPDATE_DRAFT',
    previousRevision: 2,
    revision: 3,
    publishedVersion: null,
    effectiveFrom: null,
    actorId: 1,
    recordedAtUtc: '2026-12-10T12:00:00Z',
    businessDate: '2026-12-10',
    changedFields: [
      'fees',
      'interestRate'
    ],
    previousPolicy: null,
    newPolicy: null,
    ...overrides
  };
}

export function references(): CreditPolicyReferences {
  return {
    charges: [
      {
        id: 11,
        name: 'Opening commission',
        active: true,
        penalty: false,
        currency: { code: 'MXN' },
        chargeAppliesTo: { id: 1 },
        chargeTimeType: { id: 1, value: 'Disbursement' }
      },
      {
        id: 12,
        name: 'GPS renewal',
        active: true,
        penalty: false,
        currency: { code: 'MXN' },
        chargeAppliesTo: { id: 1 }
      },
      { id: 13, name: 'USD fee', active: true, penalty: false, currency: { code: 'USD' }, chargeAppliesTo: { id: 1 } },
      {
        id: 14,
        name: 'Inactive fee',
        active: false,
        penalty: false,
        currency: { code: 'MXN' },
        chargeAppliesTo: { id: 1 }
      }
    ],
    taxGroups: [
      { id: 3, name: 'IVA' },
      { id: 4, name: 'IVA border' }
    ],
    loanProducts: [
      { id: 7, name: 'Auto MXN', currency: { code: 'MXN' } },
      { id: 8, name: 'Auto renewal', currency: { code: 'MXN' } },
      { id: 9, name: 'Dollar loan', currency: { code: 'USD' } }
    ],
    savingsProducts: [
      { id: 21, name: 'Guarantee savings', currency: { code: 'MXN' } },
      { id: 22, name: 'Dollar savings', currency: { code: 'USD' } }
    ]
  };
}
