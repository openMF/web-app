/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Decimal } from '../investment-product.models';
import { NativeTransaction, NativeTransfer, ServicingObservation } from './investment-management.models';

export interface PenaltyBand {
  firstDay: number;
  lastDay: number;
  interestPercent: Decimal;
  principalPercent: Decimal;
}

export interface CancellationPolicy {
  code: string;
  version: number;
  definition: {
    effectiveFrom: string;
    effectiveThrough?: string;
    convention: string;
    basis?: string;
    termDays?: number;
    bands?: PenaltyBand[];
    noticeDays?: number;
    approvalReference: string;
  };
}

export interface CancellationEligibility {
  applicationId: string;
  maturityDate?: string;
  businessDate?: string;
  requestEligible: boolean;
  blockers: string[];
}

/** All monetary values are returned by the backend. Gson may omit unknown fields. */
export interface CancellationPreview extends CancellationEligibility {
  nativeAccountId?: number;
  currency: string;
  originalPrincipal?: Decimal;
  currentCyclePrincipal?: Decimal;
  elapsedDays?: number;
  mode?: 'NONE' | 'NATIVE' | 'VERSIONED_REFERENCE';
  policy?: CancellationPolicy;
  estimatedEarnedInterest?: Decimal;
  previouslyPostedInterest?: Decimal;
  interestPenalty?: Decimal;
  principalPenalty?: Decimal;
  observedPreviouslyWithheldTax?: Decimal;
  estimatedGrossSettlement?: Decimal;
  verifiedSettlementWithholding?: Decimal;
  estimatedNetSettlement?: Decimal;
  nativePrematureAmountEstimate?: Decimal;
  linkedMainAccountId?: number;
  mainAccountStatus?: string;
  financialExecutionSupported: boolean;
}

export interface NonRenewalAssessment extends CancellationEligibility {
  cycle?: number;
  windowOpensOn?: string;
  cutoffDate?: string;
  noticePolicy?: CancellationPolicy;
}

export interface ClosureEvidence {
  accountId?: number;
  status?: string;
  closedDate?: string;
  matchingTransfers: NativeTransfer[];
  withdrawalCandidates: NativeTransaction[];
  truncated: boolean;
  attribution: 'NO_NATIVE_PREMATURE_CLOSURE_OBSERVED' | 'NATIVE_CLOSURE_OBSERVED_ATTRIBUTION_REQUIRED';
}

export type CancellationEvent = 'REQUEST' | `APPROVE_${number}` | `REJECT_${number}`;

export interface CancellationObservation extends ServicingObservation<'EARLY_CANCELLATION' | 'NON_RENEWAL'> {
  action: CancellationEvent;
}

export function cancellationStatus(
  row: CancellationObservation
): 'REQUEST_PENDING' | 'REQUEST_APPROVED' | 'REQUEST_REJECTED' {
  if (row.action === 'REQUEST') return 'REQUEST_PENDING';
  return row.action.startsWith('APPROVE_') ? 'REQUEST_APPROVED' : 'REQUEST_REJECTED';
}

export interface TaxAssessment {
  applicationId: string;
  periodFrom: string;
  periodThrough: string;
  businessDate: string;
  profileStatus: string;
  taxPolicyId?: string;
  taxPolicyVersion?: number;
  sourcePopulationComplete: boolean;
  accounts: {
    accountId: number;
    productId: number;
    policyVersion?: number;
    classification: string;
    eligible: boolean;
    reasons: string[];
  }[];
  observedLedgerTotals: {
    currency: string;
    currencyDigits: number;
    accountCount: number;
    observedLedgerBalance: Decimal;
  }[];
  approvedConsolidatedBalance?: Decimal;
  approvedTaxableBasis?: Decimal;
  amounts: { kind: string; amount?: Decimal; currency: string; nativeReferences: number[] }[];
  withholdingExecutionSupported: boolean;
  blockers: string[];
}

export interface AccountingAssessment {
  applicationId: string;
  productId: number;
  currency: string;
  accountingRule?: number;
  mappings: {
    mappingId: number;
    financialAccountType?: number;
    glAccountId?: number;
    disabled: boolean;
    classification?: number;
    usage?: number;
    paymentType?: number;
    chargeId?: number;
  }[];
  fixedDepositMappingsValid: boolean;
  clearingAccountValid: boolean;
  financialExecutionSupported: boolean;
  blockers: string[];
}

export interface FinancialDiscrepancy {
  code: string;
  severity: 'HIGH' | 'REVIEW';
  accountId?: number;
  nativeReferences: { type: string; id: number }[];
  observedAt: string;
  resolution: 'OPEN';
}

export interface ReconciliationReport {
  applicationId: string;
  cycle?: number;
  accountId?: number;
  observedAt: string;
  complete: boolean;
  discrepancies: FinancialDiscrepancy[];
  blockers: string[];
}

/** Core Fineract journal record, requested only for a reference in the reconciliation report. */
export interface NativeJournalEntry {
  id: number;
  transactionId: string;
  transactionDate: number[] | string;
  entryType: { code: string; value: string };
  glAccountId: number;
  amount: Decimal;
  currency: { code: string; decimalPlaces?: number };
  reversed: boolean;
}

export function latestCancellation(
  rows: CancellationObservation[] | null,
  revision: number | undefined,
  scope: { cycle: number } | { account: number } | null
): CancellationObservation | undefined {
  if (!scope) return undefined;
  return rows
    ?.filter(
      (row) =>
        row.applicationRevision === revision &&
        ('cycle' in scope ? row.cycleNumber === scope.cycle : row.nativeAccountId === scope.account)
    )
    .at(-1);
}
