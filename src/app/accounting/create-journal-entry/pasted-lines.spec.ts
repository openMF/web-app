/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { describe, expect, it } from '@jest/globals';
import { JournalAccount, emptyLine } from './journal-lines';
import { decimalSeparator, findAccount, hasCells, readAmount, readPastedLines, toJournalLines } from './pasted-lines';

const CASH: JournalAccount = { id: 1, name: 'Cash', glCode: '0001' };
const DEPOSITS: JournalAccount = { id: 2, name: 'Deposits', glCode: '20100' };
const ACCOUNTS = [
  CASH,
  DEPOSITS,
  { id: 3, name: 'Fees', glCode: '30100' },
  { id: 4, name: 'Fees', glCode: '30200' }
];
const TITLES = { debit: 'Débito', credit: 'Crédito' };

describe('Lines pasted from a spreadsheet', () => {
  it.each([
    [
      '1234.5',
      1234.5
    ],
    [
      '1,234.50',
      1234.5
    ],
    [
      '1.234,50',
      1234.5
    ],
    [
      '1 234,50',
      1234.5
    ],
    [
      "1'234.50",
      1234.5
    ],
    [
      '$1,234,567',
      1234567
    ],
    [
      '12,5',
      12.5
    ],
    [
      '0,125',
      0.125
    ],
    [
      '.5',
      0.5
    ],
    [
      '0.00',
      0
    ]
  ])('reads %s', (text, amount) => {
    expect(readAmount(text, '.')).toBe(amount);
  });

  it('reads a single separator before three digits as the user writes numbers', () => {
    expect(readAmount('1,234', '.')).toBe(1234);
    expect(readAmount('1,234', ',')).toBe(1.234);
    expect(readAmount('1.234', '.')).toBe(1.234);
    expect(readAmount('1.234', ',')).toBe(1234);
  });

  it('leaves an empty cell empty and refuses what is not a positive amount', () => {
    expect(readAmount(' ', '.')).toBeNull();
    expect(readAmount('-', '.')).toBeNull();
    for (const text of [
      'abc',
      '-5',
      '(500)',
      '1,23,4.5',
      '1e5'
    ]) {
      expect(readAmount(text, '.')).toBeNaN();
    }
  });

  it('knows the decimal separator of a language', () => {
    expect(decimalSeparator('en-US')).toBe('.');
    expect(decimalSeparator('de-DE')).toBe(',');
    expect(decimalSeparator('not a language')).toBe('.');
  });

  it('finds an account by code or name', () => {
    expect(findAccount('20100', ACCOUNTS)).toBe(DEPOSITS);
    expect(findAccount(' deposits ', ACCOUNTS)).toBe(DEPOSITS);
    expect(findAccount('(20100) Deposits', ACCOUNTS)).toBe(DEPOSITS);
    // Excel turns 0001 into 1.
    expect(findAccount('1', ACCOUNTS)).toBe(CASH);
    // Two accounts have this name.
    expect(findAccount('Fees', ACCOUNTS)).toBeNull();
    expect(findAccount('', ACCOUNTS)).toBeNull();
  });

  it('tells rows from a single value', () => {
    expect(hasCells('20100')).toBe(false);
    expect(hasCells('20100\n')).toBe(false);
    expect(hasCells('20100\t500')).toBe(true);
  });

  it('reads rows and skips the header and the columns in between', () => {
    const rows = readPastedLines(
      'Code\tName\tDebit\tCredit\r\n1\tCash\t"1,500.00"\t0\r\n\r\n20100\tDeposits\t\t1500\r\n',
      ACCOUNTS,
      '.',
      TITLES
    );
    expect(rows).toEqual([
      {
        text: '1 Cash 1,500.00 0',
        accountText: '1',
        account: CASH,
        debit: 1500,
        credit: null,
        hasAmountProblem: false
      },
      {
        text: '20100 Deposits 1500',
        accountText: '20100',
        account: DEPOSITS,
        debit: null,
        credit: 1500,
        hasAmountProblem: false
      }
    ]);
  });

  it('keeps rows with a problem, so that nothing is lost', () => {
    const rows = readPastedLines('1;5;\n777;;5\n20100;5;5\n20100;x;', ACCOUNTS, '.', TITLES);
    expect(
      rows.map((row) => [
        !!row.account,
        row.hasAmountProblem
      ])
    ).toEqual([
      [
        true,
        false
      ],
      [
        false,
        false
      ],
      [
        true,
        true
      ],
      [
        true,
        true
      ]
    ]);
    expect(toJournalLines(rows)).toEqual([
      { ...emptyLine(), glAccountId: 1, debit: 5 },
      { ...emptyLine(), credit: 5, unreadText: '777 5' },
      { ...emptyLine(), glAccountId: 2, unreadText: '20100 5 5' },
      { ...emptyLine(), glAccountId: 2, unreadText: '20100 x' }
    ]);
  });

  it.each([
    '777\tx\t',
    'Csah\tx\t',
    'Csah\tx',
    '777\tx\ty',
    'Csah\tx\ty'
  ])('does not take the first row %j for a header', (row) => {
    const rows = readPastedLines(`${row}\n20100\t5\t`, ACCOUNTS, '.', TITLES);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ account: null, hasAmountProblem: true });
  });

  it.each([
    'Code\tDebit\tCredit',
    'Code\tName\tDEBIT (USD)\tCREDIT (USD)',
    'Cuenta\tDébito\tCrédito',
    '\tDebit 2026\tCredit 2026'
  ])('skips the header %j', (header) => {
    expect(readPastedLines(`${header}\n20100\t5\t`, ACCOUNTS, '.', TITLES)).toHaveLength(1);
  });

  it('reads quotes inside a cell', () => {
    const account = { id: 6, name: 'Fees "Retail"', glCode: '30300' };
    expect(readPastedLines('"Fees ""Retail"""\t500\t', [account], '.', TITLES)[0]).toMatchObject({
      account,
      debit: 500
    });
  });
});
