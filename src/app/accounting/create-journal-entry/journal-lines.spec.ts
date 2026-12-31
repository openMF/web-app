/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { FormArray } from '@angular/forms';
import { describe, expect, it } from '@jest/globals';
import {
  JournalAccount,
  JournalLine,
  JournalRule,
  balanceLines,
  balancedValidator,
  closedThrough,
  createLineForm,
  decimalsOf,
  emptyLine,
  increases,
  isBlank,
  linesOfRule,
  postingsOf,
  totalsOf
} from './journal-lines';

const CASH: JournalAccount = { id: 1, name: 'Cash', glCode: '10100', type: { id: 1, value: 'ASSET' } };
const DEPOSITS: JournalAccount = { id: 2, name: 'Deposits', glCode: '20100', type: { id: 2, value: 'LIABILITY' } };
const SALARIES: JournalAccount = { id: 5, name: 'Salaries', glCode: '50100', type: { id: 5, value: 'EXPENSE' } };
const ACCOUNTS = new Map(
  [
    CASH,
    DEPOSITS,
    SALARIES
  ].map((account) => [
    account.id,
    account
  ])
);

const line = (values: Partial<JournalLine>): JournalLine => ({ ...emptyLine(), ...values });

describe('Journal lines', () => {
  describe('totals', () => {
    it('adds up decimals exactly', () => {
      const totals = totalsOf([
        line({ debit: 0.1 }),
        line({ debit: 0.2 }),
        line({ credit: 0.3 })
      ]);
      expect(totals).toEqual({ debit: 0.3, credit: 0.3, difference: 0, shortSide: null, isBalanced: true });
    });

    it('keeps the cents of very high amounts', () => {
      const totals = totalsOf([
        line({ debit: 10000000000000.1 }),
        line({ debit: 0.2 }),
        line({ credit: 10000000000000.3 })
      ]);
      expect(totals.isBalanced).toBe(true);
    });

    it('adds up amounts that JavaScript writes with an exponent', () => {
      expect(totalsOf([line({ debit: 1e21 })]).debit).toBe(1e21);
      expect(totalsOf([line({ debit: 0.000001 })]).debit).toBe(0.000001);
      expect(totalsOf([line({ debit: 0.0000005 })]).debit).toBeLessThanOrEqual(0.000001);
      expect(decimalsOf([1e21])).toBe(0);
    });

    it('names the side that is short', () => {
      expect(
        totalsOf([
          line({ debit: 100 }),
          line({ credit: 40 })
        ])
      ).toMatchObject({ difference: 60, shortSide: 'credit' });
      expect(totalsOf([line({ credit: 40 })])).toMatchObject({ difference: 40, shortSide: 'debit' });
    });

    it('does not call an entry without amounts balanced', () => {
      expect(totalsOf([emptyLine()]).isBalanced).toBe(false);
    });
  });

  it('counts the decimals that amounts need', () => {
    expect(decimalsOf([])).toBe(0);
    expect(
      decimalsOf([
        100,
        null,
        2.5,
        0.125
      ])
    ).toBe(3);
  });

  it('knows which side makes an account grow', () => {
    expect(increases(CASH, 'debit')).toBe(true);
    expect(increases(SALARIES, 'credit')).toBe(false);
    expect(increases(DEPOSITS, 'credit')).toBe(true);
    expect(increases(DEPOSITS, 'debit')).toBe(false);
  });

  it('adds up the lines of each account', () => {
    const postings = postingsOf(
      [
        line({ glAccountId: 1, debit: 100 }),
        line({ glAccountId: 2, credit: 70 }),
        line({ glAccountId: 1, credit: 30 }),
        line({ debit: 5 }),
        line({ glAccountId: 99, debit: 5 })
      ],
      ACCOUNTS
    );
    expect(postings).toEqual([
      { account: CASH, debits: [100], credits: [30], netSide: 'debit', net: 70, increases: true },
      { account: DEPOSITS, debits: [], credits: [70], netSide: 'credit', net: 70, increases: true }
    ]);
  });

  describe('balancing', () => {
    it('fills in very high amounts exactly', () => {
      const lines = balanceLines([line({ glAccountId: 1, debit: 10000000000000.3 })]);
      expect(lines.at(-1)!.credit).toBe(10000000000000.3);
      expect(totalsOf(lines).isBalanced).toBe(true);
      expect(decimalsOf([10000000000000.3])).toBe(1);
    });

    it('does not fill in a pasted row that could not be read', () => {
      const unread = line({ glAccountId: 2, unreadText: '20100 x' });
      expect(
        balanceLines([
          line({ glAccountId: 1, debit: 5 }),
          unread
        ])
      ).toEqual([
        line({ glAccountId: 1, debit: 5 }),
        unread,
        line({ credit: 5 })
      ]);
    });

    it('fills in the first line that waits for an amount', () => {
      const lines = balanceLines([
        line({ glAccountId: 1, debit: 100 }),
        line({ glAccountId: 2 }),
        emptyLine()
      ]);
      expect(lines).toEqual([
        line({ glAccountId: 1, debit: 100 }),
        line({ glAccountId: 2, credit: 100 })
      ]);
    });

    it('does not use a line that a rule wants on the other side', () => {
      const lines = balanceLines([
        line({ glAccountId: 1, debit: 100 }),
        line({ glAccountId: 5, side: 'debit' })
      ]);
      expect(lines.at(-1)).toEqual(line({ credit: 100 }));
      expect(lines).toHaveLength(3);
    });

    it('adds a line when each one has an amount', () => {
      expect(balanceLines([line({ glAccountId: 2, credit: 12.5 })])).toEqual([
        line({ glAccountId: 2, credit: 12.5 }),
        line({ debit: 12.5 })
      ]);
    });
  });

  describe('accounting rules', () => {
    it('fills in the accounts of a rule', () => {
      const rule: JournalRule = { id: 1, name: 'Salary', debitAccounts: [SALARIES], creditAccounts: [CASH] };
      expect(linesOfRule(rule, ACCOUNTS)).toEqual([
        line({ glAccountId: 5, side: 'debit', suggestedIds: [5] }),
        line({ glAccountId: 1, side: 'credit', suggestedIds: [1] })
      ]);
    });

    it('offers the accounts when there is a choice, without those that take no manual entries', () => {
      const closed = { id: 42, name: 'Closed', glCode: '9' };
      const rule: JournalRule = {
        id: 1,
        name: 'Any',
        debitAccounts: [
          CASH,
          SALARIES,
          closed
        ],
        creditAccounts: [closed]
      };
      expect(linesOfRule(rule, ACCOUNTS)).toEqual([
        line({ side: 'debit', suggestedIds: [
            1,
            5
          ] }),
        line({ side: 'credit' })
      ]);
    });
  });

  describe('closures', () => {
    it('finds the last closing date of the office', () => {
      const closures = [
        { officeId: 1, closingDate: '2026-11-30' },
        { officeId: 1, closingDate: [
            2026,
            12,
            5
          ] },
        { officeId: 1, closingDate: '2026-12-20', deleted: true },
        { officeId: 2, closingDate: '2026-12-31' }
      ];
      expect(closedThrough(closures, 1)).toBe('2026-12-05');
      expect(closedThrough(closures, 3)).toBeNull();
      expect(closedThrough(closures, null)).toBeNull();
    });
  });

  describe('validation', () => {
    it('accepts a blank line and names what is missing on others', () => {
      expect(isBlank(emptyLine())).toBe(true);
      expect(createLineForm().valid).toBe(true);
      expect(createLineForm(line({ debit: 5 })).errors).toEqual({ accountRequired: true });
      expect(createLineForm(line({ glAccountId: 1 })).errors).toEqual({ amountRequired: true });
      expect(createLineForm(line({ glAccountId: 1, credit: 5 })).valid).toBe(true);
    });

    it('refuses an amount of zero', () => {
      expect(createLineForm(line({ glAccountId: 1, debit: 0 })).valid).toBe(false);
    });

    it('refuses an amount that Fineract cannot store', () => {
      expect(createLineForm(line({ glAccountId: 1, credit: 1.000001 })).valid).toBe(true);
      for (const credit of [
        1.0000009,
        1e-7,
        1e21
      ]) {
        expect(createLineForm(line({ glAccountId: 1, credit })).controls.credit.errors).toEqual({
          highAmountValue: true
        });
      }
    });

    it('refuses a pasted row that could not be read until it is corrected', () => {
      const form = createLineForm(line({ unreadText: '777 x' }));
      expect(isBlank(form.getRawValue())).toBe(false);
      expect(form.valid).toBe(false);
      form.patchValue({ glAccountId: 1, debit: 5 });
      expect(form.valid).toBe(true);
    });

    it('refuses an entry that is not balanced', () => {
      const lines = new FormArray(
        [
          createLineForm(line({ glAccountId: 1, debit: 5 }))
        ],
        balancedValidator
      );
      expect(lines.errors).toEqual({ unbalanced: true });
      lines.push(createLineForm(line({ glAccountId: 2, credit: 5 })));
      expect(lines.valid).toBe(true);
    });
  });
});
