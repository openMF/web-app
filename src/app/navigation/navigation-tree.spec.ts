/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import {
  filterSections,
  memberStatus,
  parsePathParam,
  statusTone,
  toMemberNodes,
  toOfficeNodes,
  toPathParam
} from './navigation-tree';
import { toAccountSections } from './navigation-details/navigation-accounts';

describe('navigation tree', () => {
  it('writes the open rows in the address and reads them back', () => {
    const param = toPathParam([
      { kind: 'office', id: 1, name: 'Head Office' },
      { kind: 'unassigned', id: 1, name: '' },
      { kind: 'center', id: 7, name: 'Birch' }
    ]);

    expect(param).toBe('office-1,unassigned-1,center-7');
    expect(parsePathParam(param)).toEqual([
      'office-1',
      'unassigned-1',
      'center-7'
    ]);
  });

  it('ignores what is not a row in the address', () => {
    expect(parsePathParam(null)).toEqual([]);
    expect(parsePathParam('office-1,<b>,staff-x')).toEqual(['office-1']);
  });

  it('gives the depth of the offices from the first one the user can see', () => {
    const offices = toOfficeNodes([
      { id: 7, name: 'Region', hierarchy: '.7.' },
      { id: 13, name: 'District', hierarchy: '.7.13.' },
      { id: 14, name: 'Branch', hierarchy: '.7.13.14.' }
    ]);

    expect(offices.map(({ depth }) => depth)).toEqual([
      0,
      1,
      2
    ]);
  });

  it('labels centers with the statuses of clients', () => {
    expect(memberStatus({ id: 300, code: 'groupingStatusType.active', value: 'Active' })).toEqual({
      label: 'labels.status.Active',
      tone: 'active'
    });
    expect(memberStatus({ id: 600, code: 'groupingStatusType.closed', value: 'Closed' })).toEqual({
      label: 'labels.status.Closed',
      tone: 'closed'
    });
    expect(statusTone('loanStatusType.submitted.and.pending.approval')).toBe('pending');
  });

  it('finds rows by name or account number', () => {
    const sections = [
      {
        nodes: toMemberNodes('client', [
          { id: 1, displayName: 'Ana Silva', accountNo: '0001' },
          { id: 2, displayName: 'Bola Musa', accountNo: '0042' }
        ])
      }
    ];

    expect(filterSections(sections, ' ana ')[0].nodes.map(({ id }) => id)).toEqual([1]);
    expect(filterSections(sections, '42')[0].nodes.map(({ id }) => id)).toEqual([2]);
    expect(filterSections(sections, 'x')).toEqual([]);
  });
});

describe('navigation accounts', () => {
  const accounts = {
    loanAccounts: [
      { id: 1, loanBalance: 50, inArrears: true, status: { code: 'loanStatusType.active' } },
      { id: 2, status: { code: 'loanStatusType.closed.obligations.met' } }
    ],
    savingsAccounts: [
      { id: 3, status: { code: 'savingsAccountStatusType.active' }, depositType: { id: 100 } },
      { id: 4, status: { code: 'savingsAccountStatusType.active' }, depositType: { id: 200 } },
      { id: 5, status: { code: 'savingsAccountStatusType.active' }, depositType: { id: 300 } }
    ],
    shareAccounts: [{ id: 6, totalApprovedShares: 9, status: { code: 'shareAccountStatusType.active' } }]
  };

  it('marks late and closed loans', () => {
    const [loans] = toAccountSections('client', 8, accounts);

    expect(loans.accounts[0]).toMatchObject({ closed: false, balance: 50, status: { tone: 'overdue' } });
    expect(loans.accounts[1]).toMatchObject({ closed: true, status: { tone: 'closed' } });
  });

  it('links each account of a client to its page', () => {
    const links = toAccountSections('client', 8, accounts).flatMap((section) =>
      section.accounts.map((account) => account.link.join('/'))
    );

    expect(links).toEqual([
      '/clients/8/loans-accounts/1/general',
      '/clients/8/loans-accounts/2/general',
      '/clients/8/savings-accounts/3/general',
      '/clients/8/fixed-deposits-accounts/4/general',
      '/clients/8/recurring-deposits-accounts/5/general',
      '/clients/8/shares-accounts/6/general'
    ]);
  });

  it('labels share accounts, and leaves out the types without accounts', () => {
    const sections = toAccountSections('client', 8, { shareAccounts: accounts.shareAccounts, loanAccounts: [] });

    expect(sections).toHaveLength(1);
    expect(sections[0].accounts[0]).toMatchObject({ balance: 9, status: { label: 'labels.status.Active' } });
  });
});
