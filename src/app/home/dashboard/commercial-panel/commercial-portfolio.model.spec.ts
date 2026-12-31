/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CREDIT_ORIGINATION_STAGE_CODES } from 'app/loans/models/credit-origination-board.model';
import {
  PortfolioQuery,
  readCommercialPortfolio,
  readFullPortfolio,
  readPortfolioDetail,
  readPortfolioHistory
} from './commercial-portfolio.model';

const query = { offset: 0, limit: 10 };
const row = {
  applicationId: 'CRM-1',
  currentStage: 'COMPLIANCE',
  daysSinceLastAction: 14,
  trafficLight: 'RED',
  lastActionOn: '2026-11-01T00:00:00Z'
};
const response = {
  inactiveThresholdDays: 10,
  summary: {
    activeApplications: 3,
    stalledRedApplications: 1,
    inactivityRule: { thresholdDays: 10, withinThreshold: 1, measured: 2 },
    scoreDistribution: { preApproved: 0, humanReview: 1, rejected: 1, notFinalized: 1 }
  },
  stages: CREDIT_ORIGINATION_STAGE_CODES.map((code) => ({ code, applicationCount: 0 })),
  stalledApplications: { totalFilteredRecords: 1, pageItems: [row] }
};

describe('commercial portfolio source contract', () => {
  it('uses the measured ten-day cohort and aggregate scores for a paginated response', () => {
    const result = readCommercialPortfolio(response, query);
    expect(result).toMatchObject({
      activeApplications: 3,
      overdue: 1,
      tenDayCompliance: 0.5,
      scores: response.summary.scoreDistribution,
      total: 1
    });
    expect(result.rows[0]).toMatchObject({ key: 'crm:CRM-1', daysInactive: 14, creditApplicationId: null });
  });

  it.each([
    null,
    'unreadable'
  ])('keeps inactivity unknown with a %s timestamp', (lastActionOn) => {
    const page = { totalFilteredRecords: 1, pageItems: [{ ...row, lastActionOn }] };
    const result = readCommercialPortfolio({ ...response, stalledApplications: page }, query);
    expect(result.rows[0].daysInactive).toBeNull();
  });

  it('keeps every WEB-1669 row overdue or unknown, never a computed category', () => {
    const result = readCommercialPortfolio(response, query);
    expect(result.scope).toBe('overdue');
    expect(result.rows[0].aging).toBe('RED');
    const unknown = { totalFilteredRecords: 1, pageItems: [{ ...row, daysSinceLastAction: 4 }] };
    expect(readCommercialPortfolio({ ...response, stalledApplications: unknown }, query).rows[0].aging).toBe('UNKNOWN');
  });

  it('excludes recovery from the origination KPI using the complete stage aggregate', () => {
    const stages = response.stages.map((stage) =>
      stage.code === 'RECOVERY' ? { ...stage, applicationCount: 1 } : stage
    );
    expect(readCommercialPortfolio({ ...response, stages }, query)).toMatchObject({
      activeApplications: 2,
      scores: response.summary.scoreDistribution,
      overdue: 1
    });
  });

  it('rejects a response scoped to different filters', () => {
    expect(readCommercialPortfolio(response, { ...query, customerProfile: 'LEGAL_ENTITY' })).toBeNull();
  });

  it('rejects contradictory empty pages and accepts empty pages beyond the last page', () => {
    const empty = { ...response, stalledApplications: { totalFilteredRecords: 1, pageItems: [] as unknown[] } };
    expect(readCommercialPortfolio(empty, query)).toBeNull();
    expect(readCommercialPortfolio(empty, { ...query, offset: 10 }).rows).toEqual([]);
  });

  it('uses a finalized score and recorded decision without deriving either value', () => {
    const selected = readCommercialPortfolio(response, query).rows[0];
    const board = {
      applicationId: 'CRM-1',
      stages: [{ code: 'COMPLIANCE', status: 'CURRENT' }],
      parametricScore: { state: 'FINALIZED', finalScore: 72, outcome: 'HUMAN_REVIEW' },
      humanDecisions: [
        { type: 'HUMAN_REVIEW', decision: 'APPROVED', responsibleUser: 'Staff', decidedAt: '2026-11-05T00:00:00Z' }
      ]
    };
    expect(readPortfolioDetail(board, selected)).toMatchObject({
      finalScore: 72,
      outcome: 'HUMAN_REVIEW',
      timeline: [{ actor: 'Staff', timestamp: '2026-11-05T00:00:00Z' }]
    });
    expect(readPortfolioDetail({ ...board, applicationId: 'CRM-2' }, selected)).toBeNull();
    expect(
      readPortfolioDetail({ ...board, parametricScore: { ...board.parametricScore, state: 'IN_PROGRESS' } }, selected)
        .finalScore
    ).toBeNull();
  });
});

const STAGES = CREDIT_ORIGINATION_STAGE_CODES.filter((code) => code !== 'RECOVERY');
const fullQuery: PortfolioQuery = {
  search: '',
  officeId: null,
  productId: null,
  customerProfile: null,
  executiveId: null,
  stage: null,
  aging: null,
  agingOrder: 'DESC',
  offset: 0,
  limit: 10
};

function fullApplication(
  days: number | null,
  trafficLight: string,
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    applicationId: `SOL-${days}-${trafficLight}`,
    references: { clientId: 9, loanId: null, loanAccountNo: null },
    customerName: 'Applicant',
    currentStage: 'COMPLIANCE',
    stageStatus: 'CURRENT',
    progress: { stages: STAGES.map((code) => ({ code, status: code === 'ONBOARDING' ? 'COMPLETED' : 'PENDING' })) },
    score: { state: 'IN_PROGRESS', finalScore: 90, outcome: 'PRE_APPROVED' },
    aging: { lastActionOn: '2026-12-01T00:00:00Z', daysSinceLastAction: days, trafficLight },
    pendingItems: [{ code: 'DOC', status: 'CURRENT', reason: 'Recorded reason' }],
    crmSync: { status: 'AVAILABLE' },
    ...overrides
  };
}

function fullResponse(items: unknown[], overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    filters: { q: null, sortOrder: 'DESC' },
    inactiveThresholdDays: 10,
    period: { from: [
        2026,
        12,
        1
      ], to: '2026-12-20' },
    metrics: {
      totalApplications: items.length,
      inOrigination: items.length,
      disbursedInPeriod: 0,
      aging: { none: 0, yellow: 0, orange: 0, red: 0, unknown: items.length },
      tenDayRule: { compliancePercent: null },
      cycleTime: { averageDays: null },
      actionRequired: { percent: 0 },
      scoreDistribution: { preApproved: 0, humanReview: 0, rejected: 0, notScored: items.length },
      businessHourSlaCompliance: null
    },
    stages: STAGES.map((code) => ({ code, applications: 0, completed: 0, yellow: 0, orange: 0, red: 0 })),
    applications: { totalFilteredRecords: items.length, pageItems: items },
    crmSync: { status: 'AVAILABLE', staleCount: 0 },
    ...overrides
  };
}

describe('WEB-1670 commercial portfolio contract', () => {
  it.each([
    [
      0,
      'NONE'
    ],
    [
      1,
      'YELLOW'
    ],
    [
      5,
      'YELLOW'
    ],
    [
      6,
      'ORANGE'
    ],
    [
      10,
      'ORANGE'
    ],
    [
      11,
      'RED'
    ],
    [
      null,
      'UNKNOWN'
    ],
    [
      3,
      'NOT_APPLICABLE'
    ]
  ])('keeps %s days with the backend traffic light %s', (days, light) => {
    const result = readFullPortfolio(fullResponse([fullApplication(days, light)]), fullQuery);
    expect(result.rows[0]).toMatchObject({ aging: light, daysInactive: days });
  });

  it('uses the backend light even where the day count would suggest another category', () => {
    const result = readFullPortfolio(fullResponse([fullApplication(2, 'RED')]), fullQuery);
    expect(result.rows[0].aging).toBe('RED');
  });

  it('keeps a CRM-only application, a finalized score only, and recorded pending items', () => {
    const result = readFullPortfolio(fullResponse([fullApplication(4, 'YELLOW')]), fullQuery);
    expect(result).toMatchObject({ scope: 'portfolio', period: { from: '2026-12-01', to: '2026-12-20' } });
    expect(result.rows[0]).toMatchObject({
      key: 'crm:SOL-4-YELLOW',
      creditApplicationId: null,
      clientId: 9,
      finalScore: null,
      outcome: null,
      pendingReason: 'Recorded reason',
      progress: { ONBOARDING: 'COMPLETED', COMPLIANCE: 'PENDING' }
    });
  });

  it('keys a linked application by its loan and keeps valid zero and unavailable metrics apart', () => {
    const linked = fullApplication(2, 'YELLOW', {
      references: { clientId: 9, loanId: 41, loanAccountNo: '000000041' },
      score: { state: 'FINALIZED', finalScore: 84, outcome: 'PRE_APPROVED' }
    });
    const result = readFullPortfolio(fullResponse([linked]), fullQuery);
    expect(result.rows[0]).toMatchObject({ key: 'loan:41', creditApplicationId: 41, finalScore: 84 });
    expect(result).toMatchObject({
      actionRequiredRate: 0,
      tenDayCompliance: null,
      cycleTimeDays: null,
      slaCompliance: null
    });
  });

  it.each([
    [
      'other filters',
      { filters: { q: null, aging: 'RED', sortOrder: 'DESC' } }
    ],
    [
      'another sort order',
      { filters: { q: null, sortOrder: 'ASC' } }
    ],
    [
      'a page longer than the total',
      { applications: { totalFilteredRecords: 0, pageItems: [fullApplication(1, 'YELLOW')] } }
    ],
    [
      'aging counts that do not add up',
      {
        metrics: {
          totalApplications: 1,
          inOrigination: 1,
          disbursedInPeriod: 0,
          aging: { none: 0, yellow: 0, orange: 0, red: 0, unknown: 0 }
        }
      }
    ],
    [
      'seven stages',
      { stages: STAGES.slice(1).map((code) => ({ code, applications: 0, completed: 0, yellow: 0, orange: 0, red: 0 })) }
    ]
  ])('rejects a response with %s', (_case, overrides) => {
    expect(readFullPortfolio(fullResponse([fullApplication(1, 'YELLOW')], overrides), fullQuery)).toBeNull();
  });

  it.each([
    [
      'no identity',
      { applicationId: null }
    ],
    [
      'an unknown traffic light',
      { aging: { daysSinceLastAction: 1, trafficLight: 'GREEN' } }
    ],
    [
      'a Recovery stage',
      { currentStage: 'RECOVERY' }
    ]
  ])('rejects an application with %s', (_case, overrides) => {
    expect(readFullPortfolio(fullResponse([fullApplication(1, 'YELLOW', overrides)]), fullQuery)).toBeNull();
  });

  it('reads the regulatory information of an application, and leaves unreported fields empty', () => {
    const { rows } = readFullPortfolio(
      fullResponse([
        fullApplication(1, 'YELLOW', {
          score: {
            state: 'PAUSED',
            accumulatedPoints: 35,
            projectedOutcome: 'REJECTED',
            progressionPaused: true,
            pauseReason: 'COMMITMENTS_AT_OR_ABOVE_30_PERCENT_OF_INCOME',
            depositOfferEvent: { occurredOn: '2026-12-02T10:00:00Z' }
          },
          application: { type: 'RENEWAL', maskedIdHash: '••••9f3a', previousLoan: { reference: '90' } },
          regulatory: { updatedBureau: { status: 'MISSING_CONSULTATION', blocks: 'PROPOSAL' } },
          fileIndexSummary: { status: 'MISSING_ITEMS', missingCount: 1, missingDocuments: ['PROOF_OF_ADDRESS'] }
        }),
        fullApplication(2, 'YELLOW')
      ]),
      fullQuery
    );
    expect(rows[0]).toMatchObject({
      finalScore: null,
      outcome: null,
      provisional: { points: 35, outcome: 'REJECTED' },
      paused: true,
      application: { type: 'RENEWAL', maskedIdHash: '••••9f3a', previousLoan: { loanId: null, reference: '90' } },
      regulatory: { updatedBureau: { status: 'MISSING_CONSULTATION', blocks: 'PROPOSAL' }, c0441: null },
      fileIndexSummary: { status: 'MISSING_ITEMS', missingCount: 1 },
      missingDocuments: ['PROOF_OF_ADDRESS']
    });
    expect(rows[0].offeredOn).not.toBeNull();
    expect(rows[1]).toMatchObject({
      paused: false,
      application: null,
      regulatory: null,
      fileIndexSummary: null,
      missingDocuments: []
    });
  });

  describe('regulatory totals', () => {
    const totals = {
      fileIndex: { total: 2, complete: 1, missingItems: 0, unknown: 1, missingDocuments: 0 },
      updatedBureau: {
        total: 1,
        renewals: 1,
        restructurings: 0,
        satisfied: 0,
        missingConsultation: 1,
        missingAuthorization: 0,
        unknown: 0,
        blockedBeforeProposal: 1,
        typeUnknown: 1
      },
      c0441: {
        effectiveFrom: [
          2028,
          1,
          1
        ],
        legalEntities: 1,
        applicable: 0,
        complete: 0,
        incomplete: 0,
        dataUnknown: 0,
        beforeEffectiveDate: 1,
        otherCreditClass: 0,
        applicabilityUnknown: 0,
        profileUnknown: 0
      }
    };
    const read = (regulatory?: unknown) =>
      readFullPortfolio(
        fullResponse(
          [
            fullApplication(1, 'YELLOW'),
            fullApplication(2, 'YELLOW')
          ],
          { regulatory }
        ),
        fullQuery
      ).regulatory;

    it('keeps the totals of the backend', () => {
      expect(read(totals)).toEqual({ ...totals, c0441: { ...totals.c0441, effectiveFrom: '2028-01-01' } });
    });

    it('is empty for a plugin that does not report them', () => {
      expect(read()).toBeNull();
    });

    it.each([
      [
        'fileIndex',
        { total: 3 }
      ],
      [
        'fileIndex',
        { unknown: 0 }
      ],
      [
        'updatedBureau',
        { restructurings: 1 }
      ],
      [
        'updatedBureau',
        { satisfied: 1 }
      ],
      [
        'c0441',
        { applicable: 1 }
      ],
      [
        'c0441',
        { complete: 1 }
      ],
      [
        'c0441',
        { legalEntities: undefined }
      ]
    ])('drops only the %s card when its parts do not add up (%o)', (card, change) => {
      const key = card as keyof typeof totals;
      const result = read({ ...totals, [key]: { ...totals[key], ...change } });
      expect(result[key]).toBeNull();
      expect(Object.values(result).filter((value) => value === null)).toHaveLength(1);
    });
  });

  it('reads history for the selected application only, newest first', () => {
    const row = readFullPortfolio(fullResponse([fullApplication(1, 'YELLOW')]), fullQuery).rows[0];
    const value = {
      applicationId: row.applicationId,
      events: [
        { type: 'CRM_STAGE_ENTERED', occurredOn: '2026-11-01T00:00:00Z', stage: 'ONBOARDING', actorName: 'CRM' },
        { type: 'CRM_STAGE_ACTION', occurredOn: '2026-12-01T00:00:00Z', reason: 'Called customer' }
      ],
      humanDecisions: [
        { type: 'BUREAU', decision: 'Authorized', responsibleUser: 'Staff', decidedAt: '2026-11-15T00:00:00Z' }
      ],
      crmSync: { status: 'AVAILABLE' }
    };
    expect(readPortfolioHistory(value, row).timeline.map((entry) => entry.type)).toEqual([
      'CRM_STAGE_ACTION',
      'BUREAU',
      'CRM_STAGE_ENTERED'
    ]);
    expect(readPortfolioHistory({ ...value, applicationId: 'OTHER' }, row)).toBeNull();
    expect(readPortfolioHistory({ ...value, events: [{ occurredOn: 'no type' }] }, row)).toBeNull();
  });

  it('shows a CRM human decision once although the backend also lists it in humanDecisions', () => {
    const row = readFullPortfolio(fullResponse([fullApplication(1, 'YELLOW')]), fullQuery).rows[0];
    // Shape of the live savings-plugin response: the decision is an event and a summary entry.
    const decision = {
      type: 'ONBOARDING_APPROVAL',
      decision: 'APPROVED',
      responsibleUser: 'Synthetic Reviewer',
      decidedAt: '2026-12-15T17:53:33.933Z',
      source: 'TWENTY_CRM'
    };
    const value = {
      applicationId: row.applicationId,
      events: [
        {
          type: 'CRM_HUMAN_DECISION',
          occurredOn: '2026-12-15T17:53:33.933Z',
          subject: 'ONBOARDING_APPROVAL',
          status: 'APPROVED',
          actorName: 'Synthetic Reviewer'
        }
      ],
      humanDecisions: [decision],
      truncated: false
    };
    expect(readPortfolioHistory(value, row).timeline.map((entry) => entry.type)).toEqual(['CRM_HUMAN_DECISION']);
    expect(readPortfolioHistory(value, row).timeline[0].humanDecision).toBe(true);
    // A bounded event list may leave the decision out: the summary entry then keeps it visible.
    expect(
      readPortfolioHistory({ ...value, events: [], truncated: true }, row).timeline.map((entry) => entry.type)
    ).toEqual(['ONBOARDING_APPROVAL']);
  });
});
