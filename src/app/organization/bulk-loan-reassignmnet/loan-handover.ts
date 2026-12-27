/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** A loan officer that Fineract offers for an office. */
export interface LoanOfficer {
  id: number;
  displayName: string;
}

/** The loan fields of the reassignment template that the page uses. */
export interface TemplateLoan {
  id: number;
  accountNo: string;
  productName: string;
  status?: { value?: string; active?: boolean; closed?: boolean };
  currency?: { code: string; decimalPlaces?: number };
  timeline?: { submittedOnDate?: number[] };
  loanBalance?: number;
  inArrears?: boolean;
}

/** A client or a group with its loans. */
export interface Borrower {
  displayName: string;
  loans?: TemplateLoan[];
}

/** The reassignment template of a loan officer. */
export interface OfficerTemplate {
  accountSummaryCollection?: { clients?: Borrower[]; groups?: Borrower[] };
}

/** A loan with what the board shows and filters by. */
export interface LoanRow {
  id: number;
  borrower: string;
  isGroup: boolean;
  productName: string;
  accountNo: string;
  status: string;
  active: boolean;
  closed: boolean;
  inArrears: boolean;
  currency: string;
  decimals: number;
  balance: number;
  submittedOn: Date | null;
  searchText: string;
}

/** Filters of the loan list, with their translation keys. */
export const LOAN_FILTERS = {
  ALL: 'labels.buttons.All',
  ACTIVE: 'labels.catalogs.Active',
  ARREARS: 'labels.catalogs.In Arrears'
} as const;

export type LoanFilter = keyof typeof LOAN_FILTERS;

/** One figure of a loan officer's workload, now and after the reassignment. */
export interface WorkloadFigure {
  label: string;
  /** Currency code of an amount. Counts have none. */
  currency: string;
  decimals: number;
  before: number;
  after: number;
}

/** Lists the loans of an officer by borrower. A loan that is under both a client and a group is listed once. */
export function toLoanRows(template: OfficerTemplate): LoanRow[] {
  const rows = new Map<number, LoanRow>();
  const add = (borrowers: Borrower[] | undefined, isGroup: boolean) =>
    borrowers?.forEach((borrower) =>
      borrower.loans?.forEach((loan) => {
        if (!rows.has(loan.id)) {
          rows.set(loan.id, toLoanRow(loan, borrower.displayName, isGroup));
        }
      })
    );
  add(template.accountSummaryCollection?.clients, false);
  add(template.accountSummaryCollection?.groups, true);
  return [...rows.values()].sort(
    (a, b) => a.borrower.localeCompare(b.borrower) || a.accountNo.localeCompare(b.accountNo)
  );
}

function toLoanRow(loan: TemplateLoan, borrower: string, isGroup: boolean): LoanRow {
  const submitted = loan.timeline?.submittedOnDate;
  return {
    id: loan.id,
    borrower,
    isGroup,
    productName: loan.productName,
    accountNo: loan.accountNo,
    status: loan.status?.value ?? '',
    active: !!loan.status?.active,
    closed: !!loan.status?.closed,
    inArrears: !!loan.inArrears,
    currency: loan.currency?.code ?? '',
    decimals: loan.currency?.decimalPlaces ?? 2,
    balance: loan.loanBalance ?? 0,
    submittedOn: submitted ? new Date(submitted[0], submitted[1] - 1, submitted[2]) : null,
    searchText: `${borrower} ${loan.productName} ${loan.accountNo}`.toLowerCase()
  };
}

export function matchesFilter(loan: LoanRow, filter: LoanFilter): boolean {
  return filter === 'ALL' || (filter === 'ACTIVE' ? loan.active : loan.inArrears);
}

/**
 * Whether the loan was submitted after the assignment date. Fineract refuses to assign such a loan,
 * and refuses every other loan of the batch with it.
 */
export function isSubmittedAfter(loan: LoanRow, assignmentDate: Date | null): boolean {
  if (!loan.submittedOn || !assignmentDate) {
    return false;
  }
  const day = new Date(assignmentDate.getFullYear(), assignmentDate.getMonth(), assignmentDate.getDate());
  return loan.submittedOn > day;
}

/** Compares a loan officer's workload now with the one after the reassignment. Balances are per currency. */
export function compareWorkload(before: LoanRow[], after: LoanRow[]): WorkloadFigure[] {
  const count = (label: string, matches: (loan: LoanRow) => boolean): WorkloadFigure => ({
    label,
    currency: '',
    decimals: 0,
    before: before.filter(matches).length,
    after: after.filter(matches).length
  });
  const figures = [
    count('labels.catalogs.Loans', () => true),
    count('labels.text.Active Loans', (loan) => loan.active),
    count('labels.catalogs.In Arrears', (loan) => loan.inArrears)
  ];

  const balances = new Map<string, WorkloadFigure>();
  const addBalances = (loans: LoanRow[], side: 'before' | 'after') =>
    loans
      .filter((loan) => loan.balance)
      .forEach((loan) => {
        const figure = balances.get(loan.currency) ?? {
          label: 'labels.inputs.Outstanding Balance',
          currency: loan.currency,
          decimals: loan.decimals,
          before: 0,
          after: 0
        };
        figure[side] += loan.balance;
        balances.set(loan.currency, figure);
      });
  addBalances(before, 'before');
  addBalances(after, 'after');
  return [
    ...figures,
    ...[...balances.values()].sort((a, b) => a.currency.localeCompare(b.currency))
  ];
}
