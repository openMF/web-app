/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * BE-06/07/08 servicing contracts. Every monetary or rate value is exact decimal text; projected values,
 * native evidence and recorded observations are deliberately separate types so they cannot be mixed.
 */

import { Decimal } from '../investment-product.models';
import { InterestPayoutMode } from '../investment-simulator/investment-simulator.models';

/** Native fixed-deposit account evidence read by the plugin; never a projection. */
export interface ServicingAccount {
  id: number;
  status: string;
  activationDate: string | null;
  interestStartDate: string | null;
  maturityDate: string | null;
  closedDate: string | null;
  currency: string;
  principal: Decimal;
  nominalRate: Decimal | null;
  rateChartOverridden: boolean;
  term: number;
  termUnit: number;
  postingPeriod: number;
  compoundingPeriod: number;
  calculationType: number;
  daysInYear: number;
  closureInstruction: string;
  transfersInterest: boolean;
  maturityDestination: number | null;
  initialFundingObserved: boolean;
  withholdTax: boolean;
  taxGroupId: number | null;
  interestPostedToDate: Decimal | null;
  withholdingPostedToDate: Decimal | null;
}

/** Registered servicing cycle lineage (cycle 0 is the original contract). */
export interface ServicingCycle {
  number: number;
  nativeAccountId: number;
  previousNativeAccountId: number | null;
  mainAccountId: number;
  applicationRevision: number;
  policyRevision: number;
  rateVersion: number;
  agreedPrincipal: Decimal;
  expectedMaturityDate: string | null;
  pricedAtUtc: string | null;
}

/** Native INTEREST_POSTING or WITHHOLD_TAX transaction, including reversal flags. */
export interface NativeTransaction {
  id: number;
  type: string;
  date: string;
  amount: Decimal;
  reversed: boolean;
  reversal: boolean;
  originalTransactionId: number | null;
}

/** Matching native transfer legs. Purpose and attribution are not established by this record. */
export interface NativeTransfer {
  id: number;
  type: 'INTEREST_TRANSFER' | 'ACCOUNT_TRANSFER' | string;
  date: string;
  sourceTransactionId: number;
  destinationTransactionId: number;
  amount: Decimal;
  effective: boolean;
}

export type ServicingSubject = 'INTEREST' | 'RENEWAL' | 'MATURITY';
export type InvestmentObservationSubject =
  ServicingSubject | 'EARLY_CANCELLATION' | 'NON_RENEWAL' | 'FINANCIAL_RECONCILIATION';

/** Immutable servicing observation (validation, renewal assessment or reconciliation evidence). */
export interface ServicingObservation<T extends InvestmentObservationSubject = ServicingSubject> {
  id: number;
  applicationId: string;
  subject: T;
  action: string;
  actorId: number;
  tenant: string;
  applicationRevision: number;
  cycleNumber: number | null;
  nativeAccountId: number | null;
  policyRevision: number;
  rateVersion: number | null;
  businessDate: string | null;
  recordedAtUtc: string;
  assessment: unknown;
}

export interface InterestCapabilities {
  grossProjectionSupported: boolean;
  nativeLedgerReadSupported: boolean;
  postingSupported: boolean;
  periodicPayoutSupported: boolean;
  capitalizationSupported: boolean;
  taxIntegrationSupported: boolean;
  accountingSupported: boolean;
  financialExecutionSupported: boolean;
}

export interface InterestReadiness {
  applicationId: string;
  businessDate: string | null;
  payoutMode: InterestPayoutMode;
  rateVersion: number | null;
  configuredRate: Decimal | null;
  nativeAccount: ServicingAccount | null;
  capabilities: InterestCapabilities;
  blockers: string[];
}

export interface InterestPeriod {
  periodNumber: number;
  periodStartDate: string;
  periodEndDateExclusive: string;
  expectedPostingDate: string;
  expectedPaymentDate: string | null;
  openingPrincipal: Decimal | null;
  annualRatePercent: Decimal | null;
  projectedGrossInterest: Decimal;
  rateVersion: number | null;
  calculationVersion: string;
  postingStatus: string;
  paymentStatus: string;
}

export interface InterestConvention {
  currencyDigits: number;
  currencyMultiple: number | null;
  rateInterpretation: string;
  accrualInterval: string;
  maturityRule: string;
  paymentCalendar: string;
  roundingStage: string;
  renewalTreatment: string;
  calculationVersion: string;
}

export interface InterestSchedule {
  applicationId: string;
  applicationRevision: number;
  projectedCycleNumber: number;
  basis: string;
  convention: InterestConvention | null;
  periods: InterestPeriod[];
  blockers: string[];
}

export type RenewalMode = 'NONE' | 'PRINCIPAL_ONLY' | 'PRINCIPAL_AND_INTEREST' | 'UNVERIFIED';

export interface RenewalRate {
  principal: Decimal;
  policyRevision: number;
  rateVersion: number;
  evaluatedAt: string;
  effectiveInstant: string;
  annualRatePercent: Decimal;
  amountBand: { lower: Decimal; upper: Decimal | null; upperInclusive: boolean } | null;
  termBand: { minimumDays: number; maximumDays: number } | null;
}

export interface RenewalAssessment {
  applicationId: string;
  currentCycle: number | null;
  maximumRenewals: number | null;
  remainingRenewals: number | null;
  nextRenewalDate: string | null;
  dueStatus: 'DUE' | 'NOT_DUE' | 'UNVERIFIED';
  mode: RenewalMode;
  currentRateVersion: number | null;
  ratePreview: RenewalRate | null;
  financialExecutionSupported: boolean;
  penaltyFreeNonRenewalConfigured: boolean;
  lineage: ServicingCycle | null;
  blockers: string[];
}

export type MaturityDecision = 'RENEW' | 'SETTLE_TO_MAIN_ACCOUNT' | 'REVIEW_REQUIRED' | 'BLOCKED';

export interface MaturityStatus {
  applicationId: string;
  businessDate: string | null;
  nativeMaturityDate: string | null;
  nativeStatus: string | null;
  maturityStatus: 'DUE' | 'NOT_DUE' | 'UNVERIFIED';
  closureStatus: string;
  proposedPath: MaturityDecision;
  decision: MaturityDecision;
  financialExecutionSupported: boolean;
  blockers: string[];
}

export interface SettlementPreview {
  status: MaturityStatus;
  currency: string;
  approvedDestinationAccountId: number | null;
  observedFundedPrincipal: Decimal | null;
  observedInterestPosted: Decimal | null;
  observedWithholding: Decimal | null;
  /** Always null until BE-08 verifies net settlement; never derived in the browser. */
  netEligibleInterest: Decimal | null;
  netSettlementAmount: Decimal | null;
  destinationStatus: string;
}

/** Load state of one independently authorized evidence source. */
export interface Evidence<T> {
  loading: boolean;
  error: string;
  value: T | null;
  /** The signed-in user lacks the backend permission; no request was made. */
  denied: boolean;
}

export function evidence<T>(patch: Partial<Evidence<T>> = {}): Evidence<T> {
  return { loading: false, error: '', value: null, denied: false, ...patch };
}
