/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  applicationFixture,
  c0441Fixture,
  fileFixture,
  filesFixture,
  regulatorySummaryFixture
} from './regulatory.fixtures';
import {
  RegulatoryFilesQuery,
  periodBetween,
  periodProgress,
  quarterOptions,
  readRegulatoryFile,
  readRegulatoryFiles,
  readRegulatorySummary,
  share,
  validFileKey
} from './regulatory-file.model';

const query: RegulatoryFilesQuery = {
  q: '',
  officeId: null,
  quarter: '',
  creditStatus: '',
  completeness: '',
  certification: '',
  retentionStatus: '',
  legalHold: '',
  c0441: '',
  orderBy: 'retainUntil',
  sortOrder: 'ASC',
  offset: 0,
  limit: 10
};
const anywhere: Pick<RegulatoryFilesQuery, 'officeId' | 'quarter'> = { officeId: null, quarter: '' };

describe('Regulatory files contract', () => {
  it('keeps what no source reported as null, never as zero', () => {
    const summary = readRegulatorySummary(
      regulatorySummaryFixture({
        completeness: { total: 21, unknown: 21 },
        certification: { filesWithoutIndex: 21 },
        cnbv: { authorized: true, status: 'UNAVAILABLE' }
      }),
      anywhere
    )!;

    expect(summary.completeness).toEqual({ complete: null, incomplete: null, missingItems: null, unknown: 21 });
    expect(summary.certification.certified).toBeNull();
    expect(summary.cnbv).toMatchObject({ authorized: true, available: false, recorded: null, overdue: null });
    expect(share(summary.completeness.complete, summary.files)).toBeNull();
  });

  it('refuses a summary of another branch or quarter', () => {
    expect(readRegulatorySummary(regulatorySummaryFixture(), { officeId: 2, quarter: '' })).toBeNull();
    expect(readRegulatorySummary(regulatorySummaryFixture(), { officeId: null, quarter: '2028-Q2' })).toBeNull();
    expect(readRegulatorySummary(regulatorySummaryFixture({ officeId: 2 }), { officeId: 2, quarter: '' })).toBeTruthy();
    expect(readRegulatorySummary(regulatorySummaryFixture({ c0441: undefined }), anywhere)).toBeNull();
  });

  it('reads R1 to R6 as undefined and the evidence of each recipient', () => {
    const summary = readRegulatorySummary(
      regulatorySummaryFixture({
        c0441: c0441Fixture({
          submission: {
            status: 'SUBMISSION_PENDING',
            dueOn: '2028-04-30',
            recipients: [
              { recipient: 'CNBV', submittedOn: '2028-04-20', onTime: true },
              { recipient: 'FEDERATION_SUPERVISORY_COMMITTEE' }
            ]
          }
        })
      }),
      anywhere
    )!;

    expect(summary.deadlines).toHaveLength(6);
    expect(summary.deadlines[0]).toMatchObject({ code: 'R1', status: 'UNKNOWN', dueOn: null, obligation: null });
    expect(summary.c0441.submission.recipients).toEqual([
      { recipient: 'CNBV', submittedOn: '2028-04-20' },
      { recipient: 'FEDERATION_SUPERVISORY_COMMITTEE', submittedOn: null }
    ]);
  });

  it('reads a page only when it answers the query and agrees with its total', () => {
    const items = [
      fileFixture(),
      applicationFixture()
    ];
    const page = readRegulatoryFiles(filesFixture(items), query)!;
    expect(page.items.map((file) => file.fileKey)).toEqual([
      'LOAN-877',
      'CRM-SOL-26-00900'
    ]);
    expect(page.items[1]).toMatchObject({ loanId: null, officeName: null, retention: { legalHold: null } });
    expect(page.facets.creditStatus).toContainEqual({ code: 'SETTLED', count: 3 });
    expect(page.facets.c0441).toEqual([]);

    expect(readRegulatoryFiles(filesFixture(items, {}, 9), query)).toBeNull();
    expect(readRegulatoryFiles(filesFixture(items, { offset: 10 }), query)).toBeNull();
    expect(readRegulatoryFiles(filesFixture(items, { legalHold: 'YES' }), query)).toBeNull();
    expect(readRegulatoryFiles(filesFixture(items, { officeId: 2 }), query)).toBeNull();
    expect(
      readRegulatoryFiles(
        filesFixture([
          items[0],
          items[0]
        ]),
        query
      )
    ).toBeNull();
  });

  it('refuses a row whose key names another credit', () => {
    expect(readRegulatoryFile(fileFixture({ fileKey: 'LOAN-878' }))).toBeNull();
    expect(readRegulatoryFile(applicationFixture({ fileKey: 'CRM-SOL-26-00901' }))).toBeNull();
    expect(readRegulatoryFile(fileFixture({ retention: undefined }))).toBeNull();
  });

  it.each([
    [
      'LOAN-877',
      true
    ],
    [
      'CRM-SOL-26-00900',
      true
    ],
    [
      'LOAN-0',
      false
    ],
    [
      'CRM-',
      false
    ],
    [
      'CRM-../../clients',
      false
    ],
    [
      'REGISTRATION-7',
      false
    ]
  ])('accepts %s as a file key: %s', (key, valid) => expect(validFileKey(key)).toBe(valid));

  it('offers the quarters between the first reporting one and today', () => {
    expect(quarterOptions('2026-12-18', '2028-01-01', '2028-Q1')).toEqual([
      '2028-Q1',
      '2027-Q4',
      '2027-Q3',
      '2027-Q2',
      '2027-Q1',
      '2026-Q4'
    ]);
    expect(quarterOptions('2029-01-02', '2028-01-01', '2028-Q4')).toEqual([
      '2029-Q1',
      '2028-Q4',
      '2028-Q3',
      '2028-Q2',
      '2028-Q1'
    ]);
    expect(quarterOptions('2028-03-31', '2028-01-01', '2028-Q2')).toEqual([
      '2028-Q2',
      '2028-Q1'
    ]);
  });

  it.each([
    [
      '2026-12-15',
      '2036-12-15',
      { years: 10, months: 0, days: 0 }
    ],
    [
      '2026-12-18',
      '2036-12-15',
      { years: 9, months: 11, days: 27 }
    ],
    // Ten years after a leap day end on 28 February.
    [
      '2028-02-29',
      '2038-02-28',
      { years: 10, months: 0, days: 0 }
    ],
    [
      '2028-01-31',
      '2028-03-01',
      { years: 0, months: 1, days: 1 }
    ],
    [
      '2036-12-14',
      '2036-12-15',
      { years: 0, months: 0, days: 1 }
    ],
    [
      '2036-12-15',
      '2036-12-15',
      null
    ],
    [
      '2036-12-16',
      '2036-12-15',
      null
    ]
  ])('counts the calendar time from %s to %s', (from, to, expected) =>
    expect(periodBetween(from, to)).toEqual(expected)
  );

  it('keeps the mark of today inside the period', () => {
    expect(periodProgress('2026-12-15', '2036-12-15', '2026-12-15')).toBe(0);
    expect(periodProgress('2026-12-15', '2036-12-15', '2031-12-15')).toBeCloseTo(50, 0);
    expect(periodProgress('2026-12-15', '2036-12-15', '2040-01-01')).toBe(100);
  });

  it('never rounds an incomplete share up to one hundred', () => {
    expect(share(999, 1000)).toBe(99);
    expect(share(0, 0)).toBeNull();
    expect(share(5, 5)).toBe(100);
  });
});
