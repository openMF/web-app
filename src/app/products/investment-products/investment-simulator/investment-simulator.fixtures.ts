/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Synthetic BE-03 contract fixtures for tests only; never loaded by production components.
 * Monetary values are arbitrary display data, not financial results computed by the frontend.
 */
import { CatalogEntry, PolicyConfiguration } from '../investment-product.models';
import { configurationFixture, nativeFixture, policyFixture } from '../investment-product.fixtures';
import {
  SimulationCycle,
  SimulationHistoryEntry,
  SimulationRequest,
  SimulationResult,
  SimulationTemplate
} from './investment-simulator.models';

export const simulationIdFixture = '0b8f8c1e-6a3b-4f61-9d0e-2a4c5b6d7e8f';
export const simulationTemplateFixture: SimulationTemplate = {
  maximumReinvestments: 10,
  maximumHorizonDays: 3650,
  restrictions: [
    'NON_BINDING_GROSS_ESTIMATE',
    'NO_FINANCIAL_EXECUTION',
    'NO_CUSTOMER_ASSOCIATION',
    'FUNDS_VERIFICATION_UNAVAILABLE'
  ],
  capabilities: {
    grossCalculation: true,
    taxIncluded: false,
    netYieldAvailable: false,
    financialExecutionSupported: false,
    nativeContractRateGuaranteed: false,
    customerAssociationSupported: false,
    availableFundsVerificationSupported: false,
    historicalSnapshotsSupported: true
  }
};
/** Promissory Note: 1–1,825 days, maturity payout, no reinvestment (FE-01 fixture). */
export const noteConfigurationFixture: PolicyConfiguration = {
  ...configurationFixture,
  validation: { ...configurationFixture.validation, policyValidated: true }
};
/** CEDE: 60-day minimum, 30-day increments, monthly payout, term-specific renewal limits. */
export const cedeConfigurationFixture: PolicyConfiguration = {
  ...configurationFixture,
  productId: 42,
  nativeProduct: {
    ...nativeFixture,
    name: 'Synthetic CEDE',
    minimumDepositAmount: '1000',
    maximumDepositAmount: '1000000'
  },
  policy: {
    ...policyFixture,
    investmentType: 'CEDE',
    minimumTermDays: 60,
    maximumTermDays: 1800,
    termMultipleDays: 30,
    minimumInvestmentAmount: '1000',
    maximumInvestmentAmount: '1000000',
    automaticReinvestmentEnabled: true,
    maximumReinvestments: 3,
    maximumReinvestmentsByTerm: [{ termDays: 90, maximumReinvestments: 2 }],
    renewalRatePolicy: 'RATE_EFFECTIVE_AT_RENEWAL',
    interestPayoutMode: 'MONTHLY'
  }
};
/** Capitalize-on-renewal Promissory Note used for capitalization display. */
export const capitalizingConfigurationFixture: PolicyConfiguration = {
  ...configurationFixture,
  productId: 44,
  nativeProduct: { ...nativeFixture, name: 'Synthetic capitalizing note' },
  policy: {
    ...policyFixture,
    automaticReinvestmentEnabled: true,
    maximumReinvestments: 2,
    renewalRatePolicy: 'RATE_EFFECTIVE_AT_RENEWAL',
    capitalizationEligible: true,
    capitalizationEnabled: true,
    interestPayoutMode: 'CAPITALIZE_ON_RENEWAL'
  }
};
export const simulatorCatalogFixture: CatalogEntry[] = [
  {
    native: { id: 41, name: 'Synthetic Investment', currency: { code: 'USD' } },
    configuration: noteConfigurationFixture,
    rateStatus: 'APPROVED_EFFECTIVE'
  },
  {
    native: { id: 42, name: 'Synthetic CEDE', currency: { code: 'USD' } },
    configuration: cedeConfigurationFixture,
    rateStatus: 'APPROVED_EFFECTIVE'
  },
  {
    native: { id: 43, name: 'Synthetic unconfigured native product', currency: { code: 'USD' } },
    configuration: { ...configurationFixture, productId: 43, status: 'UNCONFIGURED', policy: null }
  },
  {
    native: { id: 44, name: 'Synthetic capitalizing note', currency: { code: 'USD' } },
    configuration: capitalizingConfigurationFixture,
    rateStatus: 'APPROVED_EFFECTIVE'
  },
  {
    native: { id: 45, name: 'Synthetic unpriced note', currency: { code: 'USD' } },
    configuration: { ...noteConfigurationFixture, productId: 45 },
    rateStatus: 'NO_APPLICABLE_RATE'
  }
];

export function simulationRequestFixture(overrides: Partial<SimulationRequest> = {}): SimulationRequest {
  return {
    productId: 41,
    investmentAmount: '10000.00',
    termDays: 90,
    startDate: '2026-11-19',
    capitalizationEnabled: false,
    interestPayoutMode: 'AT_MATURITY',
    automaticReinvestment: false,
    requestedReinvestmentCount: 0,
    fundingContext: { mode: 'QUOTE_ONLY' },
    requestKey: 'fe02-fixture',
    ...overrides
  };
}
const rate = { annualRatePercent: '7.125', version: 3, status: 'SELECTED_CONFIGURATION_ONLY' as const };
function completeCycle(number: number, start: string, maturity: string, principal: string): SimulationCycle {
  return {
    cycleNumber: number,
    startDate: start,
    maturityDate: maturity,
    openingPrincipal: principal,
    rateSelection: rate,
    status: 'COMPLETE_GROSS_PROJECTION',
    grossInterest: '175.68',
    projectedMaturityValue: '10175.68',
    interestPayoutTotal: '175.68',
    capitalizedOnRenewal: '0.00',
    accrualSchedule: [
      {
        periodNumber: 1,
        periodStartDate: start,
        periodEndDateExclusive: '2026-12-01',
        nativePostingDate: '2026-11-30',
        grossInterest: '23.42'
      },
      {
        periodNumber: 2,
        periodStartDate: '2026-12-01',
        periodEndDateExclusive: maturity,
        nativePostingDate: maturity,
        grossInterest: '152.26'
      }
    ],
    paymentSchedule: [
      {
        paymentNumber: 1,
        paymentDate: maturity,
        interestPayout: '175.68',
        capitalizedOnRenewal: '0.00',
        principalReturned: principal,
        status: 'PROJECTED_NO_SETTLEMENT'
      }
    ],
    blockers: []
  };
}
export function simulationResultFixture(
  request: SimulationRequest = simulationRequestFixture(),
  overrides: Partial<SimulationResult> = {}
): SimulationResult {
  return {
    simulationId: simulationIdFixture,
    status: 'COMPLETE_GROSS_PROJECTION',
    request,
    investmentType: 'PROMISSORY_NOTE',
    currencyCode: 'USD',
    policyRevision: 1,
    nativeProductSnapshot: { name: 'Synthetic Investment' },
    calculationConvention: { currencyDigits: 2, calculationVersion: 'BE03-native-periods-v1/fixture' },
    cycles: [completeCycle(1, request.startDate, '2027-02-17', request.investmentAmount)],
    grossInterest: '175.68',
    projectedMaturityValue: '10175.68',
    finalMaturityDate: '2027-02-17',
    fundingAssessment: {
      requestedMode: 'QUOTE_ONLY',
      status: 'NOT_CHECKED_QUOTE_ONLY',
      balanceVerified: false,
      fundsReserved: false
    },
    warnings: [
      'NON_BINDING_ESTIMATE_NOT_A_CONTRACTUAL_RATE_OR_SETTLEMENT_COMMITMENT',
      'DATES_UNADJUSTED_FOR_WEEKENDS_AND_HOLIDAYS'
    ],
    blockers: [],
    capabilities: simulationTemplateFixture.capabilities,
    businessDate: '2026-11-19',
    createdAtUtc: '2026-11-19T15:04:05.123456Z',
    ...overrides
  };
}
/** Renewal priced for cycle 1 only: the future rate is not explicitly published. */
export function partialResultFixture(request: SimulationRequest): SimulationResult {
  const first = completeCycle(1, request.startDate, '2027-02-17', request.investmentAmount);
  return simulationResultFixture(request, {
    status: 'PARTIAL_PROJECTION',
    grossInterest: null,
    projectedMaturityValue: null,
    finalMaturityDate: null,
    blockers: ['FUTURE_RENEWAL_RATE_NOT_EXPLICITLY_PUBLISHED'],
    cycles: [
      first,
      {
        ...first,
        cycleNumber: 2,
        startDate: '2027-02-17',
        maturityDate: '2027-05-18',
        rateSelection: null,
        status: 'CALCULATION_BLOCKED',
        grossInterest: null,
        projectedMaturityValue: null,
        interestPayoutTotal: null,
        capitalizedOnRenewal: null,
        accrualSchedule: [],
        paymentSchedule: [],
        blockers: ['FUTURE_RENEWAL_RATE_NOT_EXPLICITLY_PUBLISHED']
      }
    ]
  });
}
export function blockedResultFixture(request: SimulationRequest): SimulationResult {
  return simulationResultFixture(request, {
    status: 'NO_APPLICABLE_RATE',
    grossInterest: null,
    projectedMaturityValue: null,
    finalMaturityDate: null,
    blockers: ['NO_PUBLISHED_RATE_AT_REQUESTED_INSTANT'],
    cycles: [
      {
        ...completeCycle(1, request.startDate, '2027-02-17', request.investmentAmount),
        rateSelection: null,
        status: 'NO_APPLICABLE_RATE',
        grossInterest: null,
        projectedMaturityValue: null,
        interestPayoutTotal: null,
        capitalizedOnRenewal: null,
        accrualSchedule: [],
        paymentSchedule: [],
        blockers: ['NO_PUBLISHED_RATE_AT_REQUESTED_INSTANT']
      }
    ]
  });
}
export const simulationHistoryFixture: SimulationHistoryEntry[] = [
  {
    simulationId: simulationIdFixture,
    productId: 41,
    status: 'COMPLETE_GROSS_PROJECTION',
    createdAtUtc: '2026-11-19T15:04:05.123456Z',
    calculationVersion: 'BE03-native-periods-v1/fixture'
  }
];
