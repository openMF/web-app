/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** The steps of a migration. The templates of a step list records that the steps before it created. */
export type BulkImportStage = 'ORGANIZATION' | 'PEOPLE' | 'ACCOUNTS' | 'TRANSACTIONS';

/** What a bulk import page needs to know about its kind of record. */
export interface BulkImport {
  /** Name in the page's address and, below `labels.heading`, its label. */
  name: string;
  /** Name the server lists the earlier imports under. */
  entityType: string;
  /** Path that the template is downloaded from and uploaded to. */
  urlSuffix: string;
  /** Permission needed to download the template. */
  permission: string;
  /** Permission needed to see the import on the overview. */
  viewPermission: string;
  /** Template options: 1 is the office, 2 adds the staff member and 3 adds the legal form. */
  formFields: number;
  stage: BulkImportStage;
  icon: string;
  /** Names of the first sheet of the template. */
  sheets: string[];
}

/** TODO: Refactor Permissions */
export const BulkImports: BulkImport[] = [
  {
    name: 'Offices',
    entityType: 'offices',
    urlSuffix: '/offices',
    permission: 'READ_OFFICE',
    viewPermission: 'CREATE_OFFICE',
    formFields: 0,
    stage: 'ORGANIZATION',
    icon: 'building',
    sheets: ['Offices']
  },
  {
    name: 'Employees',
    entityType: 'staff',
    urlSuffix: '/staff',
    permission: 'READ_CLIENT',
    viewPermission: 'READ_STAFF',
    formFields: 1,
    stage: 'ORGANIZATION',
    icon: 'user-tie',
    sheets: ['Employee']
  },
  {
    name: 'Users',
    entityType: 'users',
    urlSuffix: '/users',
    permission: 'READ_CLIENT',
    viewPermission: 'READ_USER',
    formFields: 2,
    stage: 'ORGANIZATION',
    icon: 'user-shield',
    sheets: ['Users']
  },
  {
    name: 'Chart of Accounts',
    entityType: 'chartofaccounts',
    urlSuffix: '/glaccounts',
    permission: 'READ_CLIENT',
    viewPermission: 'READ_GLACCOUNT',
    formFields: 2,
    stage: 'ORGANIZATION',
    icon: 'sitemap',
    sheets: ['ChartOfAccounts']
  },
  {
    name: 'Clients',
    entityType: 'client',
    urlSuffix: '/clients',
    permission: 'READ_CLIENT',
    viewPermission: 'READ_CLIENT',
    formFields: 3,
    stage: 'PEOPLE',
    icon: 'user',
    sheets: [
      'ClientPerson',
      'ClientEntity'
    ]
  },
  {
    name: 'Groups',
    entityType: 'groups',
    urlSuffix: '/groups',
    permission: 'READ_GROUP',
    viewPermission: 'READ_GROUP',
    formFields: 2,
    stage: 'PEOPLE',
    icon: 'users',
    sheets: ['Groups']
  },
  {
    name: 'Centers',
    entityType: 'centers',
    urlSuffix: '/centers',
    permission: 'READ_CENTER',
    viewPermission: 'READ_CENTER',
    formFields: 2,
    stage: 'PEOPLE',
    icon: 'university',
    sheets: ['Centers']
  },
  {
    name: 'Loan Accounts',
    entityType: 'loans',
    urlSuffix: '/loans',
    permission: 'READ_CLIENT',
    viewPermission: 'READ_LOAN',
    formFields: 2,
    stage: 'ACCOUNTS',
    icon: 'money-bill-alt',
    sheets: ['Loans']
  },
  {
    name: 'Savings Accounts',
    entityType: 'savingsaccount',
    urlSuffix: '/savingsaccounts',
    permission: 'READ_CLIENT',
    viewPermission: 'READ_SAVINGSACCOUNT',
    formFields: 2,
    stage: 'ACCOUNTS',
    icon: 'piggy-bank',
    sheets: ['SavingsAccounts']
  },
  {
    name: 'Fixed Deposit Accounts',
    entityType: 'fixeddepositaccounts',
    urlSuffix: '/fixeddepositaccounts',
    permission: 'READ_CLIENT',
    viewPermission: 'READ_FIXEDDEPOSITACCOUNT',
    formFields: 2,
    stage: 'ACCOUNTS',
    icon: 'lock',
    sheets: ['FixedDeposit']
  },
  {
    name: 'Recurring Deposit Accounts',
    entityType: 'recurringdeposits',
    urlSuffix: '/recurringdepositaccounts',
    permission: 'READ_CLIENT',
    viewPermission: 'READ_RECURRINGDEPOSITACCOUNT',
    formFields: 2,
    stage: 'ACCOUNTS',
    icon: 'sync',
    sheets: ['RecurringDeposit']
  },
  {
    name: 'Share Accounts',
    entityType: 'shareaccounts',
    urlSuffix: '/accounts/share',
    permission: 'READ_CLIENT',
    viewPermission: 'READ_SHAREACCOUNT',
    formFields: 1,
    stage: 'ACCOUNTS',
    icon: 'chart-pie',
    sheets: ['SharedAccounts']
  },
  {
    name: 'Loan Repayments',
    entityType: 'loantransactions',
    urlSuffix: '/loans/repayments',
    permission: 'READ_CLIENT',
    viewPermission: 'READ_LOAN',
    formFields: 1,
    stage: 'TRANSACTIONS',
    icon: 'hand-holding-usd',
    sheets: ['LoanRepayment']
  },
  {
    name: 'Savings Transactions',
    entityType: 'savingstransactions',
    urlSuffix: '/savingsaccounts/transactions',
    permission: 'READ_CLIENT',
    viewPermission: 'READ_SAVINGSACCOUNT',
    formFields: 1,
    stage: 'TRANSACTIONS',
    icon: 'exchange-alt',
    sheets: ['SavingsTransaction']
  },
  {
    name: 'Fixed Deposit Transactions',
    entityType: 'fixeddeposittransactions',
    urlSuffix: '/fixeddepositaccounts/transaction',
    permission: 'READ_CLIENT',
    viewPermission: 'READ_FIXEDDEPOSITACCOUNT',
    formFields: 1,
    stage: 'TRANSACTIONS',
    icon: 'money-check',
    sheets: ['FixedDepositTransactions']
  },
  {
    name: 'Recurring Deposit Transactions',
    entityType: 'recurringdepositstransactions',
    urlSuffix: '/recurringdepositaccounts/transactions',
    permission: 'READ_CLIENT',
    viewPermission: 'READ_RECURRINGDEPOSITACCOUNT',
    formFields: 1,
    stage: 'TRANSACTIONS',
    icon: 'calendar-check',
    sheets: ['SavingsTransaction']
  },
  {
    name: 'Guarantors',
    entityType: 'guarantors',
    urlSuffix: '/loans/1/guarantors',
    permission: 'READ_CLIENT',
    viewPermission: 'READ_GUARANTOR',
    formFields: 1,
    stage: 'TRANSACTIONS',
    icon: 'shield-alt',
    sheets: ['guarantor']
  },
  {
    name: 'Journal Entries',
    entityType: 'gljournalentries',
    urlSuffix: '/journalentries',
    permission: 'READ_CLIENT',
    viewPermission: 'READ_JOURNALENTRY',
    formFields: 1,
    stage: 'TRANSACTIONS',
    icon: 'book',
    sheets: ['AddJournalEntries']
  }
];

export function findBulkImport(name: string): BulkImport | undefined {
  return BulkImports.find((entry) => entry.name === name);
}

/** Finds the imports whose template starts with the given sheet. Two kinds of transactions share one. */
export function bulkImportsOfSheet(sheetName: string | undefined): BulkImport[] {
  const wanted = (sheetName ?? '').trim().toLowerCase();
  return BulkImports.filter((entry) => entry.sheets.some((sheet) => sheet.toLowerCase() === wanted));
}
