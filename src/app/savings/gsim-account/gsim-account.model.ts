/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Currency } from 'app/shared/models/general.model';

/**
 * The commands of `POST /savingsaccounts/gsimcommands/{gsimId}?command=` that the page offers, plus the group
 * deposit (`POST /savingsaccounts/{id}/transactions?command=gsimDeposit`).
 *
 * `withdrawnByApplicant` and `postInterest` are left out: Fineract runs them on the savings account whose id is the
 * GSIM id, not on the member accounts.
 */
export type GsimCommand = 'approve' | 'reject' | 'undoapproval' | 'activate' | 'gsimDeposit' | 'close';

/** A date as Fineract sends it: `[year, month, day]`. */
export type FineractDate = number[];

/** The parts of a Fineract savings status the GSIM page reads. */
export interface GsimSavingsStatus {
  id: number;
  code: string;
  value: string;
  submittedAndPendingApproval?: boolean;
  approved?: boolean;
  active?: boolean;
  closed?: boolean;
}

/** A member account of `GET /groups/{groupId}/gsimaccounts`. */
export interface GsimChildResponse {
  id: number;
  displayName: string;
  accountNo: string;
  productName?: string;
  status: GsimSavingsStatus;
  currency?: Currency;
}

/** A GSIM account of `GET /groups/{groupId}/gsimaccounts`. */
export interface GsimSummaryResponse {
  gsimId: number;
  groupId: number;
  accountNumber: string;
  childGSIMAccounts: GsimChildResponse[];
}

/** The parts of `GET /savingsaccounts/{id}` the GSIM page reads. */
export interface GsimSavingsAccountResponse {
  id: number;
  clientId?: number;
  clientName?: string;
  status: GsimSavingsStatus;
  summary?: { accountBalance?: number };
  timeline?: {
    submittedOnDate?: FineractDate;
    approvedOnDate?: FineractDate;
    activatedOnDate?: FineractDate;
  };
}

/** One member savings account of a GSIM account. */
export interface GsimMember {
  savingsId: number;
  clientId?: number;
  clientName: string;
  accountNo: string;
  status: GsimSavingsStatus;
  /** Unknown when the account itself could not be read. */
  balance?: number;
  timeline: NonNullable<GsimSavingsAccountResponse['timeline']>;
}

/** A GSIM account with its member accounts. */
export interface GsimAccount {
  gsimId: number;
  groupId: number;
  groupName?: string;
  accountNo: string;
  productName?: string;
  currency?: Currency;
  members: GsimMember[];
  /** True when a member account could not be read, so its balance and dates are unknown. */
  incomplete: boolean;
}

/** How a group action ended. */
export type GsimActionOutcome =
  | 'done'
  /** Maker-checker holds the command for a checker. */
  | 'queued'
  /** The request failed without a clear answer, so Fineract may have run the command. */
  | 'unknown';

/** Whether a savings account is approved and not yet active. */
export const isApprovedOnly = (member: GsimMember): boolean => !!member.status.approved && !member.status.active;

/**
 * The member accounts a command would act on, or an empty list when it can't run.
 *
 * Fineract runs every `gsimcommands` command on all the member accounts in one transaction, and refuses it when one
 * of them is in another state, so those need all of them. The deposit names its accounts, so it acts on the active
 * ones.
 */
export function membersFor(command: GsimCommand, members: GsimMember[]): GsimMember[] {
  const all = (ready: GsimMember[]) => (ready.length > 0 && ready.length === members.length ? ready : []);
  switch (command) {
    case 'approve':
    case 'reject':
      return all(members.filter((member) => member.status.submittedAndPendingApproval));
    case 'undoapproval':
    case 'activate':
      return all(members.filter(isApprovedOnly));
    case 'gsimDeposit':
      return members.filter((member) => member.status.active);
    case 'close':
      return all(members.filter((member) => member.status.active));
  }
}

/**
 * Member accounts that a command did not change, read after it ran.
 * @param {GsimCommand} command Command that ran.
 * @param {GsimMember[]} before Member accounts before the command.
 * @param {GsimMember[]} after Member accounts read after the command.
 * @param {Map<number, number>} deposits Amount deposited per member savings account, for a deposit.
 */
export function membersNotChanged(
  command: GsimCommand,
  before: GsimMember[],
  after: GsimMember[],
  deposits: Map<number, number>
): GsimMember[] {
  if (command === 'gsimDeposit') {
    const previous = new Map(
      before.map((member) => [
        member.savingsId,
        member.balance
      ])
    );
    return after.filter((member) => {
      const amount = deposits.get(member.savingsId);
      const old = previous.get(member.savingsId);
      // Only an unmoved balance shows the deposit is missing: other transactions may have moved it meanwhile.
      return amount !== undefined && old !== undefined && Math.abs((member.balance ?? 0) - old) < 0.000001;
    });
  }
  const reached: Record<Exclude<GsimCommand, 'gsimDeposit'>, (member: GsimMember) => boolean> = {
    approve: isApprovedOnly,
    reject: (member) => !member.status.submittedAndPendingApproval && !member.status.approved,
    undoapproval: (member) => !!member.status.submittedAndPendingApproval,
    activate: (member) => !!member.status.active,
    close: (member) => !!member.status.closed
  };
  return after.filter((member) => !reached[command](member));
}
