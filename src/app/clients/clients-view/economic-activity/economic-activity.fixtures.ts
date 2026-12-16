/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  industryClass,
  industryMetadata,
  occupation,
  occupationMetadata
} from 'app/shared/economic-classification/testing/economic-classification.fixtures';
import {
  Congruence,
  EconomicActivity,
  EconomicActivityTemplate,
  LegacyReconciliation,
  RiskProfile
} from './economic-activity.models';

// Bodies shaped like the savings-plugin economic activity API (WEB-1571 BE-02), for specs.

export const CLIENT_ID = 7;

export function congruence(overrides: Partial<Congruence> = {}): Congruence {
  return { status: 'COMPATIBLE', ok: true, acknowledged: false, message: null, acknowledgement: null, ...overrides };
}

export function riskProfile(overrides: Partial<RiskProfile> = {}): RiskProfile {
  return {
    activityRisk: 'HIGH',
    occupationRisk: 'LOW',
    transactionalRisk: 'MEDIUM',
    overallRisk: 'HIGH',
    ruleUsed: 'MAX',
    transactionalRiskStatus: 'AVAILABLE',
    calculatedOn: '2026-12-01T10:00:00Z',
    calculatedBy: 1,
    calculationSource: 'ECONOMIC_ACTIVITY',
    ...overrides
  };
}

export function activityTemplate(overrides: Partial<EconomicActivityTemplate> = {}): EconomicActivityTemplate {
  return {
    seniorityOptions: [
      { id: 31, name: 'Menos de 1 año' },
      { id: 32, name: 'De 1 a 10 años' },
      { id: 33, name: 'Más de 10 años' }
    ],
    industryCatalog: industryMetadata(),
    occupationCatalog: occupationMetadata(),
    congruenceBlocking: false,
    riskPolicy: 'MAX',
    permissions: { read: true, update: true, acknowledge: true },
    capabilities: {
      writeEligible: true,
      catalogAvailable: true,
      transactionalRiskSourceConfigured: true,
      requiresOccupation: true,
      requiresIndustryClass: true,
      updateRequiresApproval: false,
      acknowledgementRequiresApproval: false
    },
    ...overrides
  };
}

export function savedActivity(overrides: Partial<EconomicActivity> = {}): EconomicActivity {
  return {
    clientId: CLIENT_ID,
    version: 3,
    occupation: occupation(),
    industryClass: industryClass(),
    employerName: 'Petróleos del Golfo',
    seniorityId: 32,
    workPhone: '5512345678',
    economicDependents: 2,
    congruence: congruence(),
    monthlyIncome: 25000,
    sourceOfFunds: 'Salario',
    lastModifiedBy: 1,
    lastModifiedByUsername: 'mifos',
    lastModifiedOn: '2026-12-01T10:00:00Z',
    risk: riskProfile(),
    ...overrides
  };
}

/** A client without an activity yet (version 0). */
export function newActivity(overrides: Partial<EconomicActivity> = {}): EconomicActivity {
  return savedActivity({
    version: 0,
    occupation: null,
    industryClass: null,
    employerName: null,
    seniorityId: null,
    workPhone: null,
    economicDependents: null,
    congruence: congruence({ status: 'NOT_SELECTED', ok: null }),
    lastModifiedBy: null,
    lastModifiedByUsername: null,
    lastModifiedOn: null,
    risk: null,
    ...overrides
  });
}

export function legacyValues(overrides: Partial<LegacyReconciliation> = {}): LegacyReconciliation {
  return {
    clientId: CLIENT_ID,
    version: 0,
    readOnly: true,
    status: 'UNMAPPED',
    occupationId: null,
    industryClassCode: null,
    fields: [
      { field: 'occupation', value: 'Ingeniero', status: 'UNMAPPED', catalogId: null },
      { field: 'industryClass', value: 'Minería', status: 'UNMAPPED', catalogId: null },
      { field: 'workPhone', value: '55 1234 5678', status: 'UNMAPPED', catalogId: null }
    ],
    ...overrides
  };
}

/** Fineract's body for a request that failed validation: the specific codes sit in `errors[]`. */
export function validationError(...codes: string[]) {
  return {
    developerMessage: 'The request caused a data integrity issue to be fired by the JPA layer.',
    httpStatusCode: '400',
    defaultUserMessage: 'Validation errors exist.',
    userMessageGlobalisationCode: 'validation.msg.validation.errors.exist',
    errors: codes.map((code) => ({
      developerMessage: code,
      defaultUserMessage: code,
      userMessageGlobalisationCode: code,
      parameterName: 'id'
    }))
  };
}

/** The plugin's body for a refused write: the specific code is at the top level. */
export function failureBody(code: string, status: number) {
  return {
    developerMessage: code,
    httpStatusCode: String(status),
    defaultUserMessage: code,
    userMessageGlobalisationCode: code,
    errors: [] as unknown[]
  };
}
