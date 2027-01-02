/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

type Json = Record<string, unknown>;

/**
 * Test-only WEB-1841 responses with synthetic data. As the plugin does, they leave out what is null. Nothing in the
 * application imports this file.
 */

/** A settled credit in retention, as `FinancialPanelRegulatoryFilesData` lists it. */
export const fileFixture = (overrides: Json = {}): Json => ({
  fileKey: 'LOAN-877',
  applicationId: 'SOL-26-00877',
  applicationType: 'NEW',
  loanId: 877,
  clientId: 77,
  loanAccountNo: '000000877',
  customerName: 'Synthetic Settled',
  customerProfile: 'NATURAL_PERSON',
  maskedIdHash: 'b7e4…2c90',
  officeId: 2,
  officeName: 'South',
  productId: 3,
  productName: 'Simple credit',
  opportunityStatus: 'WON',
  opportunityStatusOn: '2026-01-15T18:10:00Z',
  creditStatus: 'SETTLED',
  loanStatus: 'CLOSED_OBLIGATIONS_MET',
  disbursedOn: '2026-01-15',
  fileIndex: { status: 'COMPLETE', indexedCount: 10, requiredCount: 10, missingCount: 0, missingDocuments: [] },
  certification: { status: 'MISSING', certified: 8, missing: 1, notApplicable: 1, unknown: 0 },
  retention: {
    status: 'ACTIVE',
    periodYears: 10,
    terminatedOn: '2026-12-15',
    terminationSource: 'm_loan.closedon_date',
    retainUntil: '2036-12-15',
    legalHold: false,
    extended: false,
    deletionBlock: 'RETENTION_ACTIVE'
  },
  creditEvent: {
    applicationId: 'SOL-26-00877',
    type: 'NEW',
    occurredOn: '2026-01-15',
    status: 'NOT_APPLICABLE',
    applicable: false,
    reason: 'CUSTOMER_PROFILE'
  },
  crmStatus: 'AVAILABLE',
  ...overrides
});

/** An application of Twenty CRM without a loan, with nothing reported about its file. */
export const applicationFixture = (overrides: Json = {}): Json => ({
  fileKey: 'CRM-SOL-26-00900',
  applicationId: 'SOL-26-00900',
  customerName: 'Synthetic Applicant',
  opportunityStatus: 'PROPOSAL',
  creditStatus: 'IN_ORIGINATION',
  fileIndex: { status: 'UNKNOWN' },
  certification: { status: 'UNKNOWN' },
  retention: { status: 'NOT_STARTED', reason: 'NO_LOAN', periodYears: 10 },
  creditEvent: { status: 'UNKNOWN', reason: 'CUSTOMER_PROFILE_UNKNOWN' },
  crmStatus: 'AVAILABLE',
  ...overrides
});

export const filesFixture = (items: Json[], filters: Json = {}, total = items.length): Json => ({
  businessDate: '2026-12-18',
  generatedAt: '2026-12-18T17:00:00Z',
  filters: { orderBy: 'retainUntil', sortOrder: 'ASC', offset: 0, limit: 10, ...filters },
  populationComplete: true,
  totalFilteredRecords: total,
  facets: {
    creditStatus: [
      { code: 'SETTLED', count: 3 },
      { code: 'ACTIVE', count: 0 }
    ],
    legalHold: [{ code: 'YES', count: 1 }]
  },
  pageItems: items,
  sources: []
});

export const deadlinesFixture: Json[] = [
  'R1',
  'R2',
  'R3',
  'R4',
  'R5',
  'R6'
].map((code) => ({ code, status: 'UNKNOWN', reason: 'NOT_DEFINED', evidenceAvailable: false }));

export const c0441Fixture = (overrides: Json = {}): Json => ({
  quarter: '2028-Q1',
  from: '2028-01-01',
  to: '2028-03-31',
  effectiveFrom: '2028-01-01',
  applicable: 4,
  complete: 3,
  incomplete: 1,
  dataUnknown: 0,
  applicabilityUnknown: 2,
  eventDateUnknown: 1,
  submission: {
    status: 'NOT_YET_APPLICABLE',
    reason: 'PERIOD_NOT_STARTED',
    dueOn: '2028-04-30',
    recipients: [
      { recipient: 'CNBV' },
      { recipient: 'FEDERATION_SUPERVISORY_COMMITTEE' }
    ]
  },
  submissions: { dueQuarters: 0, onTime: 0, nextQuarter: '2028-Q1', nextDueOn: '2028-04-30' },
  ...overrides
});

export const regulatorySummaryFixture = (overrides: Json = {}): Json => ({
  businessDate: '2026-12-18',
  generatedAt: '2026-12-18T17:00:00Z',
  populationComplete: true,
  files: 21,
  filesByCreditStatus: [{ code: 'SETTLED', count: 3 }],
  completeness: { total: 21, complete: 18, incomplete: 2, missingItems: 3, unknown: 1 },
  retention: {
    active: 64,
    periodEnded: 1,
    notStarted: 5,
    unknown: 2,
    legalHold: 1,
    extended: 1,
    legalHoldUnknown: 4
  },
  certification: { certified: 142, missing: 6, notApplicable: 9, unknown: 2, filesWithoutIndex: 1 },
  cnbv: {
    authorized: true,
    status: 'AVAILABLE',
    recorded: 2,
    fulfilled: 1,
    fulfilledOnTime: 1,
    pending: 1,
    overdue: 0,
    withoutDeadline: 0,
    loggedConsultations: 7
  },
  deadlines: deadlinesFixture,
  c0441: c0441Fixture(),
  sources: [],
  ...overrides
});
