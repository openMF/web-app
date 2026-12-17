/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { CREDIT_ORIGINATION_STAGE_CODES } from 'app/loans/models/credit-origination-board.model';
import { portfolioAging, readCommercialPortfolio, readPortfolioDetail } from './commercial-portfolio.model';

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

  it.each([
    [
      0,
      'recent'
    ],
    [
      1,
      'attention'
    ],
    [
      5,
      'attention'
    ],
    [
      6,
      'atRisk'
    ],
    [
      10,
      'atRisk'
    ],
    [
      11,
      'overdue'
    ]
  ])('maps %i days since a recorded action to %s', (daysInactive, expected) => {
    const application = readCommercialPortfolio(response, query).rows[0];
    expect(portfolioAging({ ...application, daysInactive })).toBe(expected);
    expect(portfolioAging({ ...application, daysInactive, lastActionOn: null })).toBe('unknown');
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
