/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { MainRelationship, NativeSavings } from 'app/clients/clients-view/account-management/account-management.model';
import { Decimal, InvestmentPolicy, InvestmentType, RateSelection } from '../investment-product.models';

/**
 * Wire models for savings-plugin BE-03 (`/v1/investment-products/simulations`), mirroring
 * InvestmentSimulationData. Response models contain only the fields this feature reads.
 */
export type SimulationStatus =
  'COMPLETE_GROSS_PROJECTION' | 'PARTIAL_PROJECTION' | 'CALCULATION_BLOCKED' | 'NO_APPLICABLE_RATE';
export type FundingMode = 'QUOTE_ONLY' | 'VERIFY_AVAILABLE_FUNDS';
export type InterestPayoutMode = InvestmentPolicy['interestPayoutMode'];

export interface SimulationCapabilities {
  grossCalculation: boolean;
  taxIncluded: boolean;
  netYieldAvailable: boolean;
  financialExecutionSupported: boolean;
  nativeContractRateGuaranteed: boolean;
  customerAssociationSupported: boolean;
  availableFundsVerificationSupported: boolean;
  historicalSnapshotsSupported: boolean;
}
export interface SimulationTemplate {
  maximumReinvestments: number;
  maximumHorizonDays: number;
  restrictions: string[];
  capabilities: SimulationCapabilities;
}
/** The complete strict request grammar. BE-03 rejects unknown fields, so nothing else may be sent. */
export interface SimulationRequest {
  productId: number;
  investmentAmount: Decimal;
  termDays: number;
  startDate: string;
  capitalizationEnabled: boolean;
  interestPayoutMode: InterestPayoutMode;
  automaticReinvestment: boolean;
  requestedReinvestmentCount: number;
  fundingContext: { mode: FundingMode };
  requestKey: string | null;
}
/** Accrual is [start, end); payment and principal return are separate projected events. */
export interface SimulationPeriod {
  periodNumber: number;
  periodStartDate: string;
  periodEndDateExclusive: string;
  nativePostingDate: string;
  grossInterest: Decimal;
}
export interface SimulationPayment {
  paymentNumber: number;
  paymentDate: string;
  interestPayout: Decimal;
  capitalizedOnRenewal: Decimal;
  principalReturned: Decimal;
  status: string;
}
export interface SimulationCycle {
  cycleNumber: number;
  startDate: string;
  maturityDate: string;
  openingPrincipal: Decimal;
  rateSelection: Pick<RateSelection, 'annualRatePercent' | 'version' | 'status'> | null;
  status: SimulationStatus;
  grossInterest: Decimal | null;
  projectedMaturityValue: Decimal | null;
  interestPayoutTotal: Decimal | null;
  capitalizedOnRenewal: Decimal | null;
  accrualSchedule: SimulationPeriod[];
  paymentSchedule: SimulationPayment[];
  blockers: string[];
}
export interface SimulationResult {
  simulationId: string | null;
  status: SimulationStatus;
  request: SimulationRequest;
  investmentType: InvestmentType;
  currencyCode: string;
  policyRevision: number | null;
  nativeProductSnapshot: { name: string } | null;
  calculationConvention: { currencyDigits: number; calculationVersion: string } | null;
  cycles: SimulationCycle[];
  grossInterest: Decimal | null;
  projectedMaturityValue: Decimal | null;
  finalMaturityDate: string | null;
  fundingAssessment: { requestedMode: FundingMode; status: string; balanceVerified: boolean; fundsReserved: boolean };
  warnings: string[];
  blockers: string[];
  capabilities: SimulationCapabilities;
  businessDate: string | null;
  createdAtUtc: string;
}
export interface SimulationHistoryEntry {
  simulationId: string;
  productId: number;
  status: SimulationStatus;
  createdAtUtc: string;
  calculationVersion: string;
}

/** Customer funding context, read from the existing Main Account relationship and native savings readers. */
export type FundingState =
  | { kind: 'NO_CUSTOMER' }
  | { kind: 'LOADING' }
  | { kind: 'PERMISSION_DENIED' }
  | { kind: 'NO_MAIN_ACCOUNT' }
  | { kind: 'BALANCE_FORBIDDEN' }
  | { kind: 'UNAVAILABLE'; error: string }
  | { kind: 'AVAILABLE'; relationship: MainRelationship; account: NativeSavings };
/** Informational comparison only: BE-03 cannot verify or reserve funds, and quotes never depend on it. */
export type FundingAssessment =
  | 'NO_CUSTOMER'
  | 'LOADING'
  | 'PERMISSION_DENIED'
  | 'NO_MAIN_ACCOUNT'
  | 'BALANCE_UNAVAILABLE'
  | 'ACCOUNT_INACTIVE'
  | 'CURRENCY_MISMATCH'
  | 'NOT_ASSESSED'
  | 'INSUFFICIENT_FUNDS'
  | 'COVERED_UNVERIFIED';
export type BalanceType = 'AVAILABLE_NET_OF_HOLDS' | 'ACCOUNT_BALANCE';

export type SimulatorPhase =
  | 'NO_PRODUCT'
  | 'PRODUCT_LOADING'
  | 'PRODUCT_SELECTED'
  | 'AMOUNT_VALID'
  | 'TERM_VALID'
  | 'READY_TO_SIMULATE'
  | 'SIMULATING'
  | 'RESULT_AVAILABLE';
