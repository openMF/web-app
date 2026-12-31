/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Custom Imports */
import { AccountsFilterPipe } from 'app/pipes/accounts-filter.pipe';
import { statusLabelKey } from 'app/pipes/status-label.pipe';
import { NavigationKind, NavigationStatus, statusTone } from '../navigation-tree';

export interface NavigationAccount {
  id: number;
  accountNo: string;
  product: string;
  /** Money for loans and savings, a number of shares for share accounts. */
  balance?: number;
  currency?: string;
  status: NavigationStatus;
  closed: boolean;
  link?: (string | number)[];
}

export interface AccountSection {
  label: string;
  accounts: NavigationAccount[];
}

const FIXED_DEPOSIT = 200;
const RECURRING_DEPOSIT = 300;

const accountsFilter = new AccountsFilterPipe();

/** The loan, savings and share accounts of a center, group or client, as Fineract sends them. */
export function toAccountSections(kind: NavigationKind, ownerId: number, accounts: any): AccountSection[] {
  const owner = kind === 'client' ? '/clients' : kind === 'group' ? '/groups' : '/centers';

  const closedOf = (type: string, list: any[]) => new Set(accountsFilter.transform(list, type, 'closed', ''));
  const build = (label: string, type: string, list: any[] | undefined, toAccount: (account: any) => any) => {
    const closed = closedOf(type, list ?? []);
    return {
      label,
      accounts: (list ?? []).map((account) => ({
        id: account.id,
        accountNo: account.accountNo,
        product: account.productName,
        closed: closed.has(account),
        ...toAccount(account)
      }))
    };
  };

  return [
    build('labels.heading.Loan Accounts', 'loan', accounts?.loanAccounts, (loan) => ({
      balance: loan.loanBalance,
      currency: loan.currency?.code,
      status: loan.inArrears
        ? { label: 'labels.inputs.In Arrears', tone: 'overdue' }
        : { label: statusLabelKey('loan', loan.status), tone: statusTone(loan.status?.code) },
      // Centers have no page for a loan.
      link: kind === 'center' ? undefined : [
              owner,
              ownerId,
              'loans-accounts',
              loan.id,
              'general'
            ]
    })),
    build('labels.heading.Savings Accounts', 'saving', accounts?.savingsAccounts, (savings) => ({
      balance: savings.accountBalance,
      currency: savings.currency?.code,
      status: { label: statusLabelKey('savings', savings.status), tone: statusTone(savings.status?.code) },
      link: kind === 'client' ? [
              owner,
              ownerId,
              depositPath(savings.depositType?.id),
              savings.id,
              'general'
            ] : [
              owner,
              ownerId,
              'savings-accounts',
              savings.id,
              'transactions'
            ]
    })),
    build('labels.heading.Share Accounts', 'share', accounts?.shareAccounts, (shares) => {
      // Share accounts have the same statuses as savings accounts, under a code of their own.
      const code = shares.status?.code?.replace('shareAccountStatusType', 'savingsAccountStatusType');
      return {
        balance: shares.totalApprovedShares,
        status: { label: statusLabelKey('savings', { ...shares.status, code }), tone: statusTone(code) },
        link: [
          owner,
          ownerId,
          'shares-accounts',
          shares.id,
          'general'
        ]
      };
    })
  ].filter((section) => section.accounts.length);
}

function depositPath(depositType: number | undefined): string {
  switch (depositType) {
    case FIXED_DEPOSIT:
      return 'fixed-deposits-accounts';
    case RECURRING_DEPOSIT:
      return 'recurring-deposits-accounts';
    default:
      return 'savings-accounts';
  }
}
