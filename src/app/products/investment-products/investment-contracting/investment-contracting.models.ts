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

export interface InvestmentApplication {
  applicationId: string;
  request: ApplicationInput & { simulationId?: string | null; requestKey?: string | null };
  investmentType: InvestmentType;
  currencyCode: string;
  revision: number;
  applicationStatus: 'DRAFT';
  nativeFixedDepositAccountId?: number | null;
  nativeAccountStatus?: string | null;
  policyRevision: number;
  rateVersion?: number | null;
  fundingStatus: 'NOT_STARTED';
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
  status: InvestmentApplication['applicationStatus'];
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

export interface ContractReadiness {
  applicationId: string;
  applicationRevision: number;
  beneficiaryRevision: number;
  contractStatus: ContractStatus;
  contractVersion?: number | null;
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
}
