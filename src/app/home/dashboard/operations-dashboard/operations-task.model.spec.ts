import {
  activationClientId,
  agingSegments,
  isHumanDecision,
  panelTaskKey,
  readHistory,
  readReport,
  readSummary,
  readTasksPage,
  reportCsv,
  validTaskKey
} from './operations-task.model';
import { pageFixture, summaryFixture, taskFixture, transitionFixture as transition } from './financial-panel.fixtures';

describe('financial panel summary', () => {
  it('reads authoritative section counts and the ten-day rule', () => {
    const summary = readSummary(summaryFixture)!;
    expect(
      summary.sections.map((section) => [
        section.section,
        section.pending
      ])
    ).toEqual([
      [
        'PROSPECTS',
        9
      ],
      [
        'CREDITS',
        7
      ],
      [
        'COLLECTIONS',
        5
      ]
    ]);
    expect(summary.prospectTenDayTarget).toEqual({ thresholdDays: 10, target: 0, actual: 3, met: false });
    expect(summary.businessDate).toBe('2026-01-20');
  });

  it('keeps an unauthorized section without counts and its coverage note', () => {
    const summary = readSummary({
      ...summaryFixture,
      sections: [
        ...summaryFixture.sections.slice(0, 2),
        {
          section: 'COLLECTIONS',
          authorized: false,
          population: 5,
          pending: 5,
          aging: null,
          overThreshold: null,
          coverage: ['COLLECTIONS_REQUIRE_READ_AUDIT']
        }
      ]
    })!;
    expect(summary.sections[2]).toEqual(
      expect.objectContaining({
        authorized: false,
        pending: null,
        aging: null,
        coverage: ['COLLECTIONS_REQUIRE_READ_AUDIT']
      })
    );
  });

  it('marks only a section with malformed counts unavailable, and rejects duplicate sections', () => {
    const broken = JSON.parse(JSON.stringify(summaryFixture)) as typeof summaryFixture;
    broken.sections[0].aging!.red = 4;
    const summary = readSummary(broken)!;
    expect(summary.sections[0]).toEqual({
      section: 'PROSPECTS',
      authorized: false,
      unavailable: true,
      population: null,
      pending: null,
      aging: null,
      overThreshold: null,
      coverage: []
    });
    expect(
      summary.sections.slice(1).map((section) => [
        section.section,
        section.pending,
        section.unavailable
      ])
    ).toEqual([
      [
        'CREDITS',
        7,
        false
      ],
      [
        'COLLECTIONS',
        5,
        false
      ]
    ]);
    expect(
      readSummary({ ...summaryFixture, sections: [
          { section: 'OTHER' },
          ...summaryFixture.sections
        ] })!.sections
    ).toHaveLength(3);
    expect(
      readSummary({ ...summaryFixture, sections: [
          summaryFixture.sections[0],
          { section: 'PROSPECTS', authorized: 'yes' }
        ] })
    ).toBeNull();
    expect(
      readSummary({ ...summaryFixture, sections: [
          summaryFixture.sections[0],
          summaryFixture.sections[0]
        ] })
    ).toBeNull();
    expect(readSummary({ sections: [] })).toBeNull();
  });

  it('draws only non-empty yellow, orange, red and unknown segments', () => {
    expect(
      agingSegments({ none: 0, yellow: 3, orange: 3, red: 3, unknown: 0 }, 9).map((segment) => segment.light)
    ).toEqual([
      'yellow',
      'orange',
      'red'
    ]);
    expect(agingSegments(null, null)).toEqual([]);
  });
});

describe('financial panel tasks', () => {
  const query = { section: 'PROSPECTS' as const, offset: 0, limit: 10 };

  it('shows an eleven-day prospect as red, from the last recorded action', () => {
    const task = readTasksPage(pageFixture([taskFixture()]), query)!.items[0];
    expect(task).toEqual(
      expect.objectContaining({
        taskKey: 'REGISTRATION-7',
        days: 11,
        trafficLight: 'RED',
        stageCode: 'ACTION_REQUIRED'
      })
    );
    expect(task.lastAction).toEqual(
      expect.objectContaining({ description: 'Human review requested', precision: 'INSTANT' })
    );
  });

  it('uses the latest document upload as the aging basis instead of older registration dates', () => {
    const task = readTasksPage(
      pageFixture([
        taskFixture({
          stage: { code: 'DOCUMENTATION_IN_PROGRESS', displayName: 'Documentation' },
          lastAction: {
            type: 'STAGE_EVENT',
            description: 'Documents uploaded',
            occurredOn: '2026-01-18T09:00:00Z',
            timestampPrecision: 'INSTANT',
            responsible: 'Prospect',
            responsibleType: 'CRM_USER'
          },
          aging: { daysSinceLastAction: 2, trafficLight: 'YELLOW' },
          registeredOn: '2025-12-01'
        })
      ]),
      query
    )!.items[0];
    expect(task.days).toBe(2);
    expect(task.trafficLight).toBe('YELLOW');
  });

  it('keeps aging unknown when no action is recorded, whatever days the row carries', () => {
    const task = readTasksPage(
      pageFixture([
        taskFixture({ lastAction: null, aging: { daysSinceLastAction: 30, trafficLight: 'RED', unknownReason: null } })
      ]),
      query
    )!.items[0];
    expect(task).toEqual(
      expect.objectContaining({ days: null, trafficLight: 'UNKNOWN', unknownReason: 'NO_RECORDED_ACTION' })
    );
  });

  it('shows unknown, not days, for a current loan with no recorded action, and keeps NOT_APPLICABLE otherwise', () => {
    const collections = { section: 'COLLECTIONS' as const, offset: 0, limit: 10 };
    const current = (lastAction: unknown) =>
      readTasksPage(
        pageFixture(
          [
            taskFixture({
              taskKey: 'LOAN-5',
              section: 'COLLECTIONS',
              stage: { code: 'CURRENT' },
              lastAction,
              aging: { daysSinceLastAction: 40, trafficLight: 'NOT_APPLICABLE', unknownReason: null }
            })
          ],
          { section: 'COLLECTIONS' }
        ),
        collections
      )!.items[0];
    expect(current(null)).toEqual(expect.objectContaining({ days: null, trafficLight: 'UNKNOWN' }));
    expect(current({ description: 'Repayment', occurredOn: '2025-12-11T10:00:00Z' })).toEqual(
      expect.objectContaining({ days: 40, trafficLight: 'NOT_APPLICABLE' })
    );
  });

  it('never shows a parametric score for deposit or investment prospects', () => {
    const page = readTasksPage(
      pageFixture([
        taskFixture({ taskKey: 'CRM-D1', product: { productName: 'Term deposit', productType: 'DEPOSIT' } }),
        taskFixture({ taskKey: 'CRM-I1', product: { productName: 'Fund', productType: 'INVESTMENT' } }),
        taskFixture({ taskKey: 'LOAN-1' })
      ]),
      query
    )!;
    expect(page.items.map((item) => item.score)).toEqual([
      null,
      null,
      { finalScore: 72, outcome: 'HUMAN_REVIEW' }
    ]);
  });

  it('reads collections from Mifos X with their arrears evidence', () => {
    const task = readTasksPage(
      pageFixture(
        [
          taskFixture({
            taskKey: 'LOAN-300',
            section: 'COLLECTIONS',
            stage: { code: 'IN_ARREARS', displayName: 'In arrears' },
            references: { clientId: 30, loanId: 300, loanAccountNo: '000000300' },
            aging: { daysSinceLastAction: 8, trafficLight: 'ORANGE' },
            collection: {
              status: 'IN_ARREARS',
              delinquencyClassification: 'RANGE_1',
              classifiedOn: [
                2026,
                1,
                16
              ],
              overdueSince: '2026-01-15',
              overdueAmount: 150,
              currencyCode: 'USD',
              delinquencyPaused: false,
              disbursedOn: '2026-01-05'
            },
            sync: { source: 'MIFOS_X', status: 'LIVE', observedAt: null }
          })
        ],
        { section: 'COLLECTIONS' }
      ),
      { ...query, section: 'COLLECTIONS' }
    )!.items[0];
    expect(task.sync).toEqual({ source: 'MIFOS_X', status: 'LIVE', observedAt: null });
    expect(task.collection).toEqual(
      expect.objectContaining({ overdueAmount: 150, classifiedOn: '2026-01-16', overdueSince: '2026-01-15' })
    );
  });

  it('keeps not-applicable aging for current collection loans', () => {
    const task = readTasksPage(
      pageFixture(
        [taskFixture({ section: 'COLLECTIONS', aging: { daysSinceLastAction: 3, trafficLight: 'NOT_APPLICABLE' } })],
        {
          section: 'COLLECTIONS'
        }
      ),
      { ...query, section: 'COLLECTIONS' }
    )!.items[0];
    expect(task).toEqual(expect.objectContaining({ days: 3, trafficLight: 'NOT_APPLICABLE' }));
  });

  it('reads stage facets for the requested section only', () => {
    expect(readTasksPage(pageFixture([taskFixture()]), query)!.stageCounts).toEqual([
      { code: 'ACTION_REQUIRED', count: 1 }
    ]);
  });

  it('rejects pages that belong to another query or disagree with their total', () => {
    expect(readTasksPage(pageFixture([taskFixture()], { section: 'CREDITS' }), query)).toBeNull();
    expect(readTasksPage(pageFixture([taskFixture()], {}, 25), query)).toBeNull();
    expect(
      readTasksPage(
        pageFixture([
          taskFixture(),
          taskFixture()
        ]),
        query
      )
    ).toBeNull();
    expect(readTasksPage(pageFixture([taskFixture({ section: 'CREDITS' })]), query)).toBeNull();
    expect(readTasksPage(pageFixture([taskFixture({ stage: null })]), query)).toBeNull();
  });
});

describe('financial panel history and report', () => {
  it('reads the recorded timeline and marks human decisions', () => {
    const history = readHistory(
      { taskKey: 'LOAN-110', transitions: [
          transition({ type: 'LOAN_SUBMITTED' }),
          transition()
        ], complete: false, completeness: [{ source: 'm_loan', status: 'PARTIAL' }] },
      'LOAN-110'
    )!;
    expect(history.transitions.map(isHumanDecision)).toEqual([
      false,
      true
    ]);
    expect(history.completeness).toEqual([{ source: 'm_loan', status: 'PARTIAL' }]);
  });

  it('accepts the loan timeline for a CRM opportunity written back with a loan, and nothing else', () => {
    const body = { taskKey: 'LOAN-110', transitions: [] as unknown[], complete: true };
    expect(readHistory(body, 'CRM-SOL-W')?.taskKey).toBe('LOAN-110');
    expect(readHistory(body, 'LOAN-111')).toBeNull();
    // Only an exact string key is accepted, never one coerced from another type.
    expect(readHistory({ ...body, taskKey: ['LOAN-110'] }, 'LOAN-110')).toBeNull();
    expect(readHistory({ ...body, taskKey: { toString: () => 'LOAN-110' } }, 'CRM-SOL-W')).toBeNull();
  });

  const report = {
    generatedAt: '2026-01-20T12:00:00Z',
    scope: { from: '2026-01-01', to: '2026-01-20', section: 'CREDITS', officeId: null as number | null },
    timeZone: 'UTC',
    maxTransitions: 20000,
    totalTransitions: 2,
    transitions: [
      transition({ type: 'LOAN_SUBMITTED', actionDescription: 'Loan application submitted' }),
      transition()
    ],
    complete: false,
    completeness: [{ source: 'm_loan', status: 'PARTIAL', detail: 'dates only' }],
    sources: [] as unknown[]
  };

  it('exports only the report rows, with scope, gaps and a formula guard', () => {
    const parsed = readReport(report, { fromDate: '2026-01-01', toDate: '2026-01-20', section: 'CREDITS' })!;
    const csv = reportCsv(parsed);
    const lines = csv.replace(/^﻿/, '').trim().split('\r\n');
    expect(lines).toContain('"section","CREDITS"');
    expect(lines).toContain('"complete","false"');
    expect(lines).toContain('"completeness","m_loan","PARTIAL"');
    const header = lines.indexOf(lines.find((line) => line.startsWith('"taskKey"'))!);
    expect(lines.length - header - 1).toBe(2);
    expect(csv).toContain(`"'=Credit Bureau authorization: AUTHORIZED"`);
    expect(csv).toContain('"Laura Buro","CRM_USER","2026-01-13T10:00:00Z"');
  });

  it('refuses a report whose rows disagree with its total or scope', () => {
    expect(
      readReport({ ...report, totalTransitions: 3 }, { fromDate: null, toDate: null, section: 'CREDITS' })
    ).toBeNull();
    expect(readReport(report, { fromDate: null, toDate: null, section: null })).toBeNull();
    expect(readReport(report, { fromDate: '2026-01-02', toDate: null, section: 'CREDITS' })).toBeNull();
  });
});

describe('financial panel deep links', () => {
  it.each([
    [
      'loan:5:approval',
      'LOAN-5'
    ],
    [
      'loan:5:disbursement',
      'LOAN-5'
    ],
    [
      'prospect:9',
      'REGISTRATION-9'
    ],
    [
      'LOAN-300',
      'LOAN-300'
    ],
    [
      'CRM-SOL-26-0481212',
      'CRM-SOL-26-0481212'
    ],
    [
      'enrollment:3:ACTIVATION',
      null
    ]
  ])('maps %s to %s', (key, panelKey) => {
    expect(validTaskKey(key)).toBe(true);
    expect(panelTaskKey(key)).toBe(panelKey);
  });

  it('rejects malformed keys and identifies activation clients', () => {
    [
      'loan:0:approval',
      'LOAN-abc',
      'CRM-',
      'CRM-../x',
      'prospect:1:x',
      ''
    ].forEach((key) => expect(validTaskKey(key)).toBe(false));
    expect(activationClientId('enrollment:3:ACTIVATION')).toBe(3);
    expect(activationClientId('loan:3:approval')).toBeNull();
  });
});
