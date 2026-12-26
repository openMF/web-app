/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Decimal, InvestmentType } from '../investment-product.models';
import { InterestPayoutMode } from '../investment-simulator/investment-simulator.models';

export interface ApplicationInput {
  clientId: number;
  productId: number;
  investmentAmount: Decimal;
  termDays: number;
  requestedStartDate: string;
  fundingAccountId: number;
  interestPayoutMode: InterestPayoutMode;
  capitalizationEnabled: boolean;
  automaticReinvestment: boolean;
  requestedReinvestmentCount: number;
  simulationId?: string;
}

export type ApplicationStatus = 'DRAFT' | 'PENDING_AUTHORIZATION' | 'ACTIVE';
export type FundingStatus = 'NOT_STARTED' | 'FUNDED';

export interface InvestmentApplication {
  applicationId: string;
  request: ApplicationInput & { simulationId?: string | null; requestKey?: string | null };
  investmentType: InvestmentType;
  currencyCode: string;
  revision: number;
  applicationStatus: ApplicationStatus;
  nativeFixedDepositAccountId?: number | null;
  nativeAccountStatus?: string | null;
  policyRevision: number;
  rateVersion?: number | null;
  /** Annual rate the backend selected for this application; opening uses exactly this rate. */
  annualRatePercent?: Decimal | null;
  fundingStatus: FundingStatus;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface ApplicationTemplate {
  investmentTypes: InvestmentType[];
  interestPayoutModes: InterestPayoutMode[];
  nativeSubmissionSupported: boolean;
  approvalSupported: boolean;
  activationSupported: boolean;
}

/** Reviews an authorizer attests; the backend decides which ones each application needs. */
export type ApprovalConfirmation = 'CUSTOMER_COMPLIANCE' | 'BENEFICIARY_REVIEW' | 'CONTRACT_SIGNATURE';

export interface ApplicationReadiness {
  applicationId: string;
  applicationRevision: number;
  readyForSubmission: boolean;
  readyForApproval: boolean;
  readyForActivation: boolean;
  readyForFunding: boolean;
  submissionBlockers: string[];
  approvalBlockers: string[];
  blockers: string[];
  requiredConfirmations?: ApprovalConfirmation[];
}

export interface ApprovalRequest {
  customerComplianceConfirmed?: boolean;
  beneficiaryReviewConfirmed?: boolean;
  contractSignatureConfirmed?: boolean;
  note?: string;
}

export type InvestmentLifecycle = 'DRAFT' | 'PENDING_AUTHORIZATION' | 'ACTIVE' | 'MATURED' | 'CLOSED';

/** One application together with the native account it opened, if any. */
export interface Investment {
  applicationId: string;
  clientId: number;
  productId: number;
  productName: string;
  investmentType: InvestmentType;
  lifecycle: InvestmentLifecycle;
  applicationStatus: ApplicationStatus;
  fundingStatus: FundingStatus;
  revision: number;
  currencyCode: string;
  currencyDigits: number;
  principal: Decimal;
  annualRatePercent?: Decimal | null;
  termDays: number;
  requestedStartDate: string;
  openingDate?: string | null;
  maturityDate?: string | null;
  mainAccountId: number;
  mainAccountNo?: string | null;
  nativeAccountId?: number | null;
  nativeAccountNo?: string | null;
  nativeAccountStatus?: string | null;
  fundingTransferId?: number | null;
  createdAtUtc: string;
  updatedAtUtc: string;
  submittedAtUtc?: string | null;
  authorizedAtUtc?: string | null;
}

export interface InvestmentProductOption {
  productId: number;
  productName: string;
}

export interface InvestmentPage {
  totalFilteredRecords: number;
  pageItems: Investment[];
  /** Products among all investments of the customer, for the product filter. */
  products?: InvestmentProductOption[];
}

export type InvestmentSort = 'createdAtUtc' | 'productName' | 'openingDate' | 'maturityDate';

export interface InvestmentQuery {
  clientId: number;
  search?: string;
  investmentType?: InvestmentType;
  productId?: number;
  status?: InvestmentLifecycle[];
  maturityFrom?: string;
  maturityTo?: string;
  orderBy?: InvestmentSort;
  sortOrder?: 'ASC' | 'DESC';
  offset?: number;
  limit?: number;
}

interface AuditEntry {
  actorId: number;
  recordedAtUtc: string;
  businessDate: string | null;
}

export interface ApplicationAudit extends AuditEntry {
  id: number;
  event: string;
  applicationRevision: number;
  status: ApplicationStatus;
  previousStatus?: ApplicationStatus | null;
  detail?: { reason?: string; note?: string } | null;
  blockers: string[];
}

export interface BeneficiaryInput {
  fullName: string;
  relationship: string;
  identityType: string;
  identityNumber: string;
  contact: string;
  participationPercentage: Decimal;
}

// BE-05 deliberately omits the identity number from current and historical read responses.
export interface InvestmentBeneficiary extends Omit<BeneficiaryInput, 'identityNumber'> {
  beneficiaryId: string;
}

export interface BeneficiaryAllocation {
  applicationId: string;
  revision: number;
  beneficiaries: InvestmentBeneficiary[];
  allocationTotal: Decimal;
  allocationStatus: 'MISSING' | 'INCOMPLETE' | 'COMPLETE';
  internalControlSchemaVerified: boolean;
}

export interface BeneficiaryRevision extends AuditEntry {
  revision: number;
  event: 'BENEFICIARY_ADDED' | 'BENEFICIARY_UPDATED' | 'BENEFICIARY_RETIRED';
  beneficiaryId: string;
  beneficiaryCount: number;
  allocationTotal: Decimal;
}

export type ContractStatus = 'NOT_STARTED' | 'PREPARATION_DRAFT' | 'STALE' | 'SUPERSEDED';

/** Reference to the signed contract among the customer's native documents. */
export interface SignedDocument {
  documentId: number;
  name: string;
  linkedBy: number;
  linkedAtUtc: string;
}

/** Native customer document, as listed by the customer's Documents tab. */
export interface CustomerDocument {
  id: number;
  name: string;
  fileName?: string;
  description?: string;
}

export interface ContractReadiness {
  applicationId: string;
  applicationRevision: number;
  beneficiaryRevision: number;
  contractStatus: ContractStatus;
  contractVersion?: number | null;
  signedDocument?: SignedDocument | null;
  blockers: string[];
}

export interface ContractTemplate {
  contractType: InvestmentType;
  approvedTemplateAvailable: boolean;
  uploadSupported: boolean;
  signatureVerificationSupported: boolean;
  blockers: string[];
}

export interface ContractPreparation {
  expectedApplicationRevision: number;
  expectedBeneficiaryRevision: number;
  expectedContractVersion: number;
}

export interface ContractVersion extends AuditEntry {
  contractVersion: number;
  contractType: InvestmentType;
  applicationRevision: number;
  beneficiaryRevision: number;
  status: ContractStatus;
  supersededBy?: number | null;
  signedDocument?: SignedDocument | null;
}
