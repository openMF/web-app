/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { failureReasonsOf } from './import-result';

describe('failureReasonsOf', () => {
  it('groups the failed rows by reason, the most frequent first', () => {
    const rows = [
      [
        'Office Name*',
        'Parent Office*',
        'Parent OfficeId*',
        '',
        'Status'
      ],
      [
        'Head Office',
        '',
        '0',
        '',
        'The parameter `parentId` must be greater than 0.\t'
      ],
      [
        'Pune',
        'Head Office',
        '1',
        '',
        'Imported'
      ],
      [
        'Delhi',
        'Head Office',
        '1',
        '',
        'Name already exists'
      ],
      [
        'Agra',
        'Head Office',
        '1',
        '',
        'Name already  exists'
      ]
    ];

    expect(failureReasonsOf(rows)).toEqual([
      {
        reason: 'Name already exists',
        rows: [
          { number: 4, title: 'Delhi · Head Office · 1' },
          { number: 5, title: 'Agra · Head Office · 1' }
        ]
      },
      { reason: 'The parameter `parentId` must be greater than 0.', rows: [{ number: 2, title: 'Head Office' }] }
    ]);
  });

  it.each([
    'Report',
    'Failure Report'
  ])('adds the reason from the "%s" column to the step that failed', (header) => {
    const rows = [
      [
        'Group Name*',
        'Status',
        'Group ID',
        header
      ],
      [
        'Savers',
        'Creation failed',
        '',
        'Office not found'
      ],
      [
        'Lenders',
        'Imported',
        '7'
      ]
    ];

    expect(failureReasonsOf(rows)).toEqual([
      { reason: 'Creation failed: Office not found', rows: [{ number: 2, title: 'Savers' }] }
    ]);
  });

  it('skips empty rows and rows without a result', () => {
    const rows: string[][] = [
      [
        'Name*',
        'Status'
      ],
      ['A']
    ];
    rows[4] = [
      'B',
      'Failed'
    ];

    expect(failureReasonsOf(rows)).toEqual([{ reason: 'Failed', rows: [{ number: 5, title: 'B' }] }]);
  });

  it('finds nothing in a file without a status column', () => {
    expect(
      failureReasonsOf([
        ['Name*'],
        ['A']
      ])
    ).toEqual([]);
    expect(failureReasonsOf([])).toEqual([]);
  });
});
