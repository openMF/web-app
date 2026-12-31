/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Currency } from 'app/shared/models/general.model';

/** The commands Fineract runs on a whole GLIM account (`POST /loans/glimAccount/{glimId}?command=`). */
export type GlimCommand = 'approve' | 'undoapproval' | 'reject' | 'disburse' | 'undodisbursal' | 'glimrepayment';

/** A date as Fineract sends it: `[year, month, day]`. */
export type FineractDate = number[];

/** The parts of a Fineract loan status the GLIM page reads. */
export interface GlimLoanStatus {
  id: number;
  code: string;
  value: string;
  pendingApproval?: boolean;
  waitingForDisbursal?: boolean;
  active?: boolean;
}

/** A row of `GET /loans/glimAccount/{glimId}`: names the member and the loan, but carries no status. */
export interface GlimMemberResponse {
  glimId: number;
  groupId: number;
  clientId: number;
  clientName: string;
  childLoanId: number;
  childLoanAccountNo: string;
  childPrincipalAmount: number;
  parentAccountNo: string;
  parentPrincipalAmount: number;
}

/** A member loan of `GET /groups/{groupId}/glimaccounts`: carries the status and balances, but no client. */
export interface GlimLoanSummaryResponse {
  id: number;
  accountNo: string;
  productName?: string;
  status?: GlimLoanStatus;
  currency?: Currency;
  loanBalance?: number;
  amountPaid?: number;
  timeline?: {
    submittedOnDate?: FineractDate;
    approvedOnDate?: FineractDate;
    expectedDisbursementDate?: FineractDate;
    actualDisbursementDate?: FineractDate;
  };
}

/** A GLIM account of `GET /groups/{groupId}/glimaccounts`. */
export interface GlimSummaryResponse {
  glimId: number;
  accountNumber: string;
  childGLIMAccounts: GlimLoanSummaryResponse[];
}

/** One member loan of a GLIM account, put together from both responses. */
export interface GlimMember {
  loanId: number;
  clientId: number;
  clientName: string;
  accountNo: string;
  /** Principal applied for, or approved once the loan is approved. */
  principal: number;
  status?: GlimLoanStatus;
  loanBalance?: number;
  amountPaid?: number;
  timeline: NonNullable<GlimLoanSummaryResponse['timeline']>;
}

/** A GLIM account with its member loans. */
export interface GlimAccount {
  glimId: number;
  groupId: number;
  accountNo: string;
  productName?: string;
  currency?: Currency;
  members: GlimMember[];
  /** True when the statuses and balances could not be read, so only the members are known. */
  incomplete: boolean;
}

/** How a group action ended. */
export type GlimActionOutcome =
  | 'done'
  /** Maker-checker holds the command for a checker. */
  | 'queued'
  /** The request failed without a clear answer, so Fineract may have run the command. */
  | 'unknown';

/**
 * The member loans a command would act on, or an empty list when it can't run.
 *
 * Approval and repayment name their loans, so they act on the members that are ready. Fineract runs every other
 * command on all the member loans and refuses it when one of them is in another state, so those need all of them.
 */
export function membersFor(command: GlimCommand, members: GlimMember[]): GlimMember[] {
  const pending = members.filter((member) => member.status?.pendingApproval);
  const approved = members.filter((member) => member.status?.waitingForDisbursal);
  const active = members.filter((member) => member.status?.active);
  const all = (ready: GlimMember[]) => (ready.length === members.length ? ready : []);
  switch (command) {
    case 'approve':
      return pending;
    case 'reject':
      return all(pending);
    case 'disburse':
    case 'undoapproval':
      return all(approved);
    case 'glimrepayment':
      return active;
    case 'undodisbursal':
      return all(active);
  }
}
