/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  CatalogMetadata,
  IndustryClass,
  Occupation,
  RiskLevel
} from 'app/shared/economic-classification/economic-classification.models';

// Shapes of the savings-plugin client economic activity API (EconomicActivityViews and
// LegacyEconomicActivity, WEB-1571 BE-02).

export type CongruenceStatus = 'NOT_SELECTED' | 'COMPATIBLE' | 'INCOMPATIBLE' | 'NO_RULE';

export interface CongruenceAcknowledgement {
  userId: number;
  acknowledgedOn: string;
  occupationId: number;
  industryClassId: number;
}

export interface Congruence {
  status: CongruenceStatus;
  /** False for an incompatible pair, true for a matching rule, null when nothing can be determined. */
  ok: boolean | null;
  acknowledged: boolean;
  /** A translation key, or null. */
  message: string | null;
  acknowledgement: CongruenceAcknowledgement | null;
}

export type TransactionalRiskStatus = 'AVAILABLE' | 'SOURCE_UNAVAILABLE' | 'MISSING' | 'UNMAPPED';

export interface RiskProfile {
  activityRisk: RiskLevel | null;
  occupationRisk: RiskLevel | null;
  transactionalRisk: RiskLevel | null;
  overallRisk: RiskLevel | null;
  ruleUsed: string | null;
  transactionalRiskStatus: TransactionalRiskStatus | null;
  calculatedOn: string | null;
  calculatedBy: number | null;
  calculationSource: string | null;
}

export interface RiskResult {
  clientId: number;
  preview: boolean;
  version: number;
  risk: RiskProfile | null;
  congruence: Congruence;
}

export interface EconomicActivity {
  clientId: number;
  /** 0 until the first save. */
  version: number;
  occupation: Occupation | null;
  industryClass: IndustryClass | null;
  employerName: string | null;
  seniorityId: number | null;
  workPhone: string | null;
  economicDependents: number | null;
  congruence: Congruence;
  monthlyIncome: number | null;
  sourceOfFunds: string | null;
  lastModifiedBy: number | null;
  lastModifiedByUsername: string | null;
  lastModifiedOn: string | null;
  risk: RiskProfile | null;
}

export interface SeniorityOption {
  id: number;
  name: string;
}

export interface EconomicActivityPermissions {
  read: boolean;
  update: boolean;
  acknowledge: boolean;
}

export interface EconomicActivityCapabilities {
  writeEligible: boolean;
  catalogAvailable: boolean;
  transactionalRiskSourceConfigured: boolean;
  requiresOccupation: boolean;
  requiresIndustryClass: boolean;
  updateRequiresApproval: boolean;
  acknowledgementRequiresApproval: boolean;
}

export interface EconomicActivityTemplate {
  seniorityOptions: SeniorityOption[];
  industryCatalog: CatalogMetadata;
  occupationCatalog: CatalogMetadata;
  congruenceBlocking: boolean;
  riskPolicy: string | null;
  permissions: EconomicActivityPermissions;
  capabilities: EconomicActivityCapabilities;
}

/** PUT body. Optional work fields that are null are cleared. */
export interface EconomicActivityUpdate {
  expectedVersion: number;
  occupationId: number;
  industryClassCode: string;
  employerName: string | null;
  seniorityId: number | null;
  workPhone: string | null;
  economicDependents: number | null;
}

/** POST body of the congruence acknowledgement: the exact pair at the read version. */
export interface CongruenceConfirmation {
  expectedVersion: number;
  occupationId: number;
  industryClassCode: string;
}

export interface CommandChanges {
  version?: number;
  proposed?: boolean;
  riskProfile?: RiskProfile;
  congruence?: Congruence;
}

/** Native Fineract command response. */
export interface CommandResult {
  commandId?: number | null;
  officeId?: number | null;
  clientId?: number | null;
  resourceId?: number | null;
  rollbackTransaction?: boolean;
  changes?: CommandChanges | null;
}

export type CompletionStatus = 'COMPLETE' | 'MISSING' | 'UNAVAILABLE';

export interface RequiredField {
  key: string;
  tab: string | null;
  status: CompletionStatus;
}

export interface Completeness {
  clientId: number;
  personType: 'PERSON' | 'ENTITY' | string;
  /** Null when a required source could not be read. */
  percentage: number | null;
  complete: number;
  required: number;
  fields: RequiredField[];
}

export type LegacyStatus = 'ALREADY_SELECTED' | 'NO_DATA' | 'UNAVAILABLE' | 'UNMAPPED' | 'AMBIGUOUS' | 'MAPPED';

export interface LegacyFieldValue {
  /** Binding key: occupation, industryClass, employerName, workPhone, economicDependents or a tenant key. */
  field: string;
  value: string | null;
  status: LegacyStatus;
  catalogId: number | null;
}

export interface LegacyReconciliation {
  clientId: number;
  version: number;
  readOnly: boolean;
  status: LegacyStatus;
  occupationId: number | null;
  industryClassCode: string | null;
  fields: LegacyFieldValue[];
}
