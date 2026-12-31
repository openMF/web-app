/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Test-only WEB-1671 BE-01 responses. Nothing in the application imports this file, so production never serves
 * fixture data.
 */
type Json = Record<string, unknown>;

/** `GET /v2/financial-panel/tasks` (`FinancialPanelTasksPageData`). */
export interface TasksPageResponse {
  businessDate: string;
  generatedAt: string;
  filters: Json;
  agingUnit: string;
  totalFilteredRecords: number;
  facets: { sections: Json[]; stages: Json[]; aging: Json[] };
  pageItems: Json[];
  sources: Json[];
}

/** One `sections[]` entry of `GET /v2/financial-panel/summary`. */
export interface SectionSummaryResponse {
  section: string;
  authorized: boolean;
  population: number | null;
  pending: number | null;
  aging: { none: number; yellow: number; orange: number; red: number; unknown: number } | null;
  overThreshold: number | null;
  coverage: string[];
}

/** `GET /v2/financial-panel/summary` (`FinancialPanelSummaryData`). */
export interface SummaryResponse {
  businessDate: string;
  generatedAt: string;
  officeId: number | null;
  agingUnit: string;
  inactiveThresholdDays: number;
  sections: SectionSummaryResponse[];
  totals: { pending: number; yellow: number; orange: number; red: number; unknown: number };
  prospectTenDayTarget: { thresholdDays: number; target: number; actual: number | null; met: boolean | null };
  deduplication: { registrationsFoldedIntoApplications: number; rules: string[] };
  sources: Json[];
}

/** One transition of a task history or of the time-and-motion report (`FinancialPanelTransitionData`). */
export interface TransitionResponse extends Json {
  taskKey: string;
  applicationId: string | null;
  section: string | null;
  stage: string | null;
  type: string;
  previousStatus: string | null;
  previousStatusEvidence: string | null;
  newStatus: string | null;
  actionDescription: string | null;
  responsible: string | null;
  responsibleType: string | null;
  occurredOn: string | null;
  timestampPrecision: string | null;
  source: string | null;
  sourceReference: string | null;
}

/** Shapes follow the BE-01 records (`FinancialPanelTaskData`, `FinancialPanelSummaryData`, ...). */
export function taskFixture(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    taskKey: 'REGISTRATION-7',
    section: 'PROSPECTS',
    applicationId: 'SOL-26-0481212',
    references: { prospectId: 7, prospectExternalRef: 'P-7', clientId: 70, loanId: null, loanAccountNo: null },
    customerName: 'Synthetic Prospect',
    product: { productId: 3, productName: 'Simple credit', productType: 'CREDIT' },
    stage: {
      code: 'ACTION_REQUIRED',
      sourceStage: null,
      status: null,
      crmStatus: 'Pending documents',
      displayName: 'Action required'
    },
    officeId: 1,
    officeName: 'Head Office',
    responsible: { name: 'Assigned Officer', staffId: 7, userId: null, department: null, source: 'crm' },
    pendingTask: {
      code: 'HUMAN_REVIEW',
      description: 'Human review requested',
      status: null,
      source: 'crm',
      recordedOn: null
    },
    pendingRequirements: [
      { code: 'DOC', description: 'Proof of address', status: null, source: 'crm', recordedOn: null }
    ],
    lastAction: {
      type: 'STAGE_EVENT',
      description: 'Human review requested',
      occurredOn: '2026-01-09T10:00:00Z',
      timestampPrecision: 'INSTANT',
      responsible: 'Officer',
      responsibleType: 'USER',
      source: 'm_prospect_stage_event',
      sourceReference: '1'
    },
    aging: {
      daysSinceLastAction: 11,
      trafficLight: 'RED',
      basis: 'LAST_RECORDED_ACTION',
      unit: 'CALENDAR_DAYS',
      unknownReason: null
    },
    score: { state: 'FINALIZED', finalScore: 72, outcome: 'HUMAN_REVIEW' },
    collection: null,
    record: { type: 'PROSPECT', key: '7', path: null, historyPath: '/v2/financial-panel/tasks/REGISTRATION-7/history' },
    sync: { source: 'TWENTY_CRM', status: 'AVAILABLE', observedAt: '2026-01-20T11:59:40Z' },
    ...overrides
  };
}

export function pageFixture(
  items: Record<string, unknown>[],
  filters: Record<string, unknown> = {},
  total = items.length
): TasksPageResponse {
  return {
    businessDate: '2026-01-20',
    generatedAt: '2026-01-20T12:00:01Z',
    filters: { section: 'PROSPECTS', offset: 0, limit: 10, ...filters },
    agingUnit: 'CALENDAR_DAYS',
    totalFilteredRecords: total,
    facets: {
      sections: [{ code: 'PROSPECTS', count: total }],
      stages: [
        { section: 'PROSPECTS', code: 'ACTION_REQUIRED', count: total },
        { section: 'CREDITS', code: 'APPROVAL', count: 4 }
      ],
      aging: [{ code: 'RED', count: total }]
    },
    pageItems: items,
    sources: []
  };
}

export const summaryFixture: SummaryResponse = {
  businessDate: '2026-01-20',
  generatedAt: '2026-01-20T12:00:01Z',
  officeId: null,
  agingUnit: 'CALENDAR_DAYS',
  inactiveThresholdDays: 10,
  sections: [
    {
      section: 'PROSPECTS',
      authorized: true,
      population: 9,
      pending: 9,
      aging: { none: 0, yellow: 3, orange: 3, red: 3, unknown: 0 },
      overThreshold: 3,
      coverage: []
    },
    {
      section: 'CREDITS',
      authorized: true,
      population: 7,
      pending: 7,
      aging: { none: 0, yellow: 3, orange: 2, red: 2, unknown: 0 },
      overThreshold: 2,
      coverage: []
    },
    {
      section: 'COLLECTIONS',
      authorized: true,
      population: 8,
      pending: 5,
      aging: { none: 0, yellow: 2, orange: 2, red: 1, unknown: 0 },
      overThreshold: 1,
      coverage: []
    }
  ],
  totals: { pending: 21, yellow: 8, orange: 7, red: 6, unknown: 0 },
  prospectTenDayTarget: { thresholdDays: 10, target: 0, actual: 3, met: false },
  deduplication: { registrationsFoldedIntoApplications: 1, rules: [] },
  sources: [
    {
      source: 'TWENTY_CRM',
      scope: 'CREDIT_PIPELINE',
      status: 'AVAILABLE',
      observedAt: '2026-01-20T11:59:40Z',
      maxAgeSeconds: 60,
      staleCount: 0
    },
    { source: 'MIFOS_X', scope: 'MIFOS_X', status: 'LIVE' }
  ]
};

export const transitionFixture = (overrides: Json = {}): TransitionResponse => ({
  taskKey: 'LOAN-110',
  applicationId: 'SOL-W',
  section: 'CREDITS',
  stage: 'PARAMETRIC_SCORE',
  type: 'CRM_HUMAN_DECISION',
  previousStatus: null,
  previousStatusEvidence: 'NOT_RECORDED',
  newStatus: 'AUTHORIZED',
  actionDescription: '=Credit Bureau authorization: AUTHORIZED',
  responsible: 'Laura Buro',
  responsibleType: 'CRM_USER',
  occurredOn: '2026-01-13T10:00:00Z',
  timestampPrecision: 'INSTANT',
  source: 'TWENTY_CRM',
  sourceReference: 'SOL-W',
  ...overrides
});
