/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Synthetic BE-06/07/08 servicing fixtures for tests; never loaded by production components. */
import { Investment, InvestmentApplication } from '../investment-contracting/investment-contracting.models';
import {
  InterestReadiness,
  InterestSchedule,
  MaturityStatus,
  NativeTransaction,
  NativeTransfer,
  RenewalAssessment,
  ServicingAccount,
  ServicingCycle,
  ServicingObservation,
  SettlementPreview
} from './investment-management.models';

export const servicingId = '0b8f8c1e-6a3b-4f61-9d0e-2a4c5b6d7e8f';
export const otherServicingId = '4c1d2e3f-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
export const servicingClientId = 7;

export const servicingApplication: InvestmentApplication = {
  applicationId: servicingId,
  revision: 3,
  request: {
    clientId: servicingClientId,
    productId: 41,
    investmentAmount: '10000.015',
    termDays: 90,
    requestedStartDate: '2026-11-19',
    fundingAccountId: 18,
    interestPayoutMode: 'AT_MATURITY',
    capitalizationEnabled: false,
    automaticReinvestment: true,
    requestedReinvestmentCount: 2
  },
  investmentType: 'PROMISSORY_NOTE',
  currencyCode: 'USD',
  applicationStatus: 'DRAFT',
  fundingStatus: 'NOT_STARTED',
  nativeFixedDepositAccountId: 55,
  nativeAccountStatus: 'ACTIVE',
  policyRevision: 2,
  rateVersion: 4,
  createdAtUtc: '2026-11-19T15:00:00Z',
  updatedAtUtc: '2026-11-20T09:30:00Z'
};

export const servicingAccount: ServicingAccount = {
  id: 55,
  status: 'ACTIVE',
  activationDate: '2026-11-19',
  interestStartDate: '2026-11-19',
  maturityDate: '2027-02-17',
  closedDate: null,
  currency: 'USD',
  principal: '10000.015',
  nominalRate: '7.125',
  rateChartOverridden: false,
  term: 90,
  termUnit: 0,
  postingPeriod: 4,
  compoundingPeriod: 1,
  calculationType: 1,
  daysInYear: 365,
  closureInstruction: 'WITHDRAW_DEPOSIT',
  transfersInterest: false,
  maturityDestination: null,
  initialFundingObserved: true,
  withholdTax: false,
  taxGroupId: null,
  interestPostedToDate: '12.340000',
  withholdingPostedToDate: '0'
};

export const servicingReadiness: InterestReadiness = {
  applicationId: servicingId,
  businessDate: '2026-12-02',
  payoutMode: 'AT_MATURITY',
  rateVersion: 4,
  configuredRate: '7.125',
  nativeAccount: servicingAccount,
  capabilities: {
    grossProjectionSupported: true,
    nativeLedgerReadSupported: true,
    postingSupported: false,
    periodicPayoutSupported: false,
    capitalizationSupported: false,
    taxIntegrationSupported: false,
    accountingSupported: false,
    financialExecutionSupported: false
  },
  blockers: [
    'TAX_INTEGRATION_UNVERIFIED',
    'ACCOUNTING_INTEGRATION_UNVERIFIED'
  ]
};

export const servicingSchedule: InterestSchedule = {
  applicationId: servicingId,
  applicationRevision: 3,
  projectedCycleNumber: 0,
  basis: 'APPLICATION_TERMS_GROSS_PROJECTION',
  convention: {
    currencyDigits: 2,
    currencyMultiple: null,
    rateInterpretation: 'NOMINAL_ANNUAL',
    accrualInterval: 'DAILY',
    maturityRule: 'TERM_DAYS',
    paymentCalendar: 'CALENDAR_DAYS',
    roundingStage: 'PER_PERIOD',
    renewalTreatment: 'NONE',
    calculationVersion: 'be06-v1'
  },
  periods: [
    {
      periodNumber: 1,
      periodStartDate: '2026-11-19',
      periodEndDateExclusive: '2027-02-17',
      expectedPostingDate: '2027-02-17',
      expectedPaymentDate: '2027-02-17',
      openingPrincipal: '10000.015',
      annualRatePercent: '7.125',
      projectedGrossInterest: '175.684193',
      rateVersion: 4,
      calculationVersion: 'be06-v1',
      postingStatus: 'PROJECTED',
      paymentStatus: 'PROJECTED'
    }
  ],
  blockers: []
};

export const servicingCycle: ServicingCycle = {
  number: 0,
  nativeAccountId: 55,
  previousNativeAccountId: null,
  mainAccountId: 18,
  applicationRevision: 3,
  policyRevision: 2,
  rateVersion: 4,
  agreedPrincipal: '10000.015',
  expectedMaturityDate: '2027-02-17',
  pricedAtUtc: '2026-11-19T15:00:00Z'
};

export const servicingRenewal: RenewalAssessment = {
  applicationId: servicingId,
  currentCycle: 0,
  maximumRenewals: 2,
  remainingRenewals: 2,
  nextRenewalDate: '2027-02-17',
  dueStatus: 'NOT_DUE',
  mode: 'PRINCIPAL_AND_INTEREST',
  currentRateVersion: 4,
  ratePreview: null,
  financialExecutionSupported: false,
  penaltyFreeNonRenewalConfigured: false,
  lineage: servicingCycle,
  blockers: [
    'RENEWAL_RATE_APPLICATION_UNVERIFIED',
    'TAX_INTEGRATION_UNVERIFIED'
  ]
};

export const servicingMaturity: MaturityStatus = {
  applicationId: servicingId,
  businessDate: '2026-12-02',
  nativeMaturityDate: '2027-02-17',
  nativeStatus: 'ACTIVE',
  maturityStatus: 'NOT_DUE',
  closureStatus: 'NOT_STARTED',
  proposedPath: 'RENEW',
  decision: 'BLOCKED',
  financialExecutionSupported: false,
  blockers: ['MATURITY_NOT_DUE']
};

export const servicingPreview: SettlementPreview = {
  status: servicingMaturity,
  currency: 'USD',
  approvedDestinationAccountId: 18,
  observedFundedPrincipal: '10000.015',
  observedInterestPosted: '12.340000',
  observedWithholding: '0',
  netEligibleInterest: null,
  netSettlementAmount: null,
  destinationStatus: 'UNVERIFIED'
};

export const servicingPosting: NativeTransaction = {
  id: 901,
  type: 'INTEREST_POSTING',
  date: '2026-11-30',
  amount: '12.340000',
  reversed: false,
  reversal: false,
  originalTransactionId: null
};

export const servicingTransfer: NativeTransfer = {
  id: 77,
  type: 'ACCOUNT_TRANSFER',
  date: '2026-11-30',
  sourceTransactionId: 902,
  destinationTransactionId: 903,
  amount: '12.34',
  effective: true
};

export function servicingObservation(
  subject: ServicingObservation['subject'],
  id = 1,
  assessment: unknown = {}
): ServicingObservation {
  return {
    id,
    applicationId: servicingId,
    subject,
    action: subject === 'RENEWAL' ? 'PREPARE' : subject === 'MATURITY' ? 'RECONCILE' : 'VALIDATE',
    actorId: 1,
    tenant: 'default',
    applicationRevision: 3,
    cycleNumber: 0,
    nativeAccountId: 55,
    policyRevision: 2,
    rateVersion: 4,
    businessDate: '2026-12-02',
    recordedAtUtc: '2026-12-02T10:00:0' + (id % 10) + 'Z',
    assessment
  };
}

export const servicingInvestment: Investment = {
  applicationId: servicingId,
  clientId: servicingClientId,
  productId: 41,
  productName: 'Synthetic Note',
  investmentType: 'PROMISSORY_NOTE',
  lifecycle: 'ACTIVE',
  applicationStatus: 'ACTIVE',
  fundingStatus: 'FUNDED',
  revision: 3,
  currencyCode: 'USD',
  currencyDigits: 2,
  principal: '10000.015',
  annualRatePercent: '7.125',
  termDays: 90,
  requestedStartDate: '2026-11-19',
  openingDate: '2026-11-19',
  maturityDate: '2027-02-17',
  mainAccountId: 18,
  mainAccountNo: '000000018',
  nativeAccountId: 55,
  nativeAccountNo: '000000055',
  nativeAccountStatus: 'ACTIVE',
  fundingTransferId: 77,
  createdAtUtc: '2026-11-19T15:00:00Z',
  updatedAtUtc: '2026-11-20T09:30:00Z'
};
