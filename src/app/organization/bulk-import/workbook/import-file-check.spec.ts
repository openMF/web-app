/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { findBulkImport } from '../view-bulk-import/bulk-imports';
import { PREVIEW_ROWS, checkWorkbook, countDataRows, dataSheetOf } from './import-file-check';

describe('checkWorkbook', () => {
  const offices = findBulkImport('Offices')!;
  const header = [
    'Office Name*',
    'Parent Office*',
    'Parent OfficeId*',
    'Opened On Date*',
    'External Id',
    '',
    'Lookup Offices'
  ];
  const unused = [
    '',
    '',
    '0',
    '',
    '',
    '',
    'Head Office'
  ];

  it('accepts a filled template and shows its first rows', () => {
    const rows = [
      header,
      [
        'Pune',
        'Head Office',
        '1',
        '45000',
        '',
        '',
        'Head Office'
      ],
      unused
    ];

    const check = checkWorkbook({ sheetNames: ['Offices'], rows }, offices);

    expect(check).toMatchObject({ problem: null, blocked: false, rowCount: 1 });
    // The lookup lists and the columns without a value are left out.
    expect(check.columns).toEqual([
      'Office Name',
      'Parent Office',
      'Parent OfficeId',
      'Opened On Date'
    ]);
    expect(check.rows).toEqual([
      {
        number: 2,
        cells: [
          { text: 'Pune' },
          { text: 'Head Office' },
          { text: '1' },
          { text: '45000', day: [
              2023,
              3,
              15
            ] }
        ]
      }
    ]);
  });

  it('blocks a template that was not filled in', () => {
    expect(
      checkWorkbook(
        { sheetNames: ['Offices'], rows: [
            header,
            unused
          ] },
        offices
      )
    ).toMatchObject({
      problem: 'NO_ROWS',
      blocked: true
    });
  });

  it('blocks the template of another import and names it', () => {
    // The centers template has a list of offices, in a sheet with the name of the offices template.
    const check = checkWorkbook(
      { sheetNames: [
          'Centers',
          'Staff',
          'Offices'
        ], rows: [
          ['Center Name*'],
          ['A']
        ] },
      offices
    );

    expect(check).toMatchObject({ problem: 'OTHER_TEMPLATE', blocked: true });
    expect(check.matches.map((match) => match.name)).toEqual(['Centers']);
  });

  it('warns about a workbook that is not a template, but lets it be uploaded', () => {
    expect(checkWorkbook({ sheetNames: ['Sheet1'], rows: [['Candidate']] }, offices)).toMatchObject({
      problem: 'UNKNOWN_TEMPLATE',
      blocked: false
    });
  });

  it('accepts the sheet at another position', () => {
    const sheetNames = [
      'Notes',
      'Offices'
    ];

    expect(dataSheetOf(sheetNames)).toBe(1);
    expect(
      checkWorkbook(
        { sheetNames, rows: [
            header,
            ['Pune']
          ] },
        offices
      )
    ).toMatchObject({ problem: null, sheetName: 'Offices', rowCount: 1 });
    expect(checkWorkbook({ sheetNames, rows: [header] }, offices)).toMatchObject({ problem: 'NO_ROWS', blocked: true });
  });

  it('blocks the template of another import behind other sheets too', () => {
    const sheetNames = [
      'Notes',
      'Centers',
      'Staff',
      'Offices'
    ];

    expect(dataSheetOf(sheetNames)).toBe(1);
    expect(
      checkWorkbook(
        { sheetNames, rows: [
            ['Center Name*'],
            ['A']
          ] },
        offices
      )
    ).toMatchObject({
      problem: 'OTHER_TEMPLATE',
      blocked: true,
      sheetName: 'Centers'
    });
  });

  it('accepts the sheet that savings and recurring deposit transactions share for both', () => {
    const workbook = { sheetNames: ['SavingsTransaction'], rows: [
        ['Office Name*'],
        ['Pune']
      ] };

    expect(checkWorkbook(workbook, findBulkImport('Savings Transactions')!).problem).toBeNull();
    expect(checkWorkbook(workbook, findBulkImport('Recurring Deposit Transactions')!).problem).toBeNull();
  });

  it('shows only the first rows of a long file', () => {
    const rows = [
      header,
      ...Array.from({ length: 30 }, (_, index) => [`Office ${index}`])
    ];

    const check = checkWorkbook({ sheetNames: ['Offices'], rows }, offices);

    expect(check.rowCount).toBe(30);
    expect(check.rows).toHaveLength(PREVIEW_ROWS);
  });
});

describe('countDataRows', () => {
  it('stops at the first empty row', () => {
    expect(
      countDataRows([
        ['Name*'],
        ['A'],
        ['B'],
        [],
        ['C']
      ])
    ).toBe(2);
  });

  it('counts rows whose first cell is empty but have another required value', () => {
    expect(
      countDataRows([
        [
          'Office Name',
          'Transaction Id*'
        ],
        [
          'Pune',
          '7'
        ],
        [
          '',
          '7'
        ]
      ])
    ).toBe(2);
  });

  it('handles a sheet without rows', () => {
    expect(countDataRows([])).toBe(0);
  });
});
