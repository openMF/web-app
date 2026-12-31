/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { ActiveLoan, AssetTransfer, AssetTransferState } from 'app/loans/models/external-asset-owner.model';

/** Why a loan can not be sold from the bulk page. */
export type SaleBlock = 'transfer' | 'intermediary' | 'unknown';

/** Whether a loan can be sold, as far as it is known. */
export interface SaleCheck {
  status: 'checking' | 'sellable' | 'blocked';
  block?: SaleBlock;
  /** The transfer in effect, when it is what blocks the sale. */
  transfer?: AssetTransfer;
}

/**
 * What came of the sale of one loan.
 * - `blocked`: checked right before the sale and not sent.
 * - `failed`: refused by Fineract.
 * - `unknown`: sent, but no answer arrived, so the sale may exist.
 */
export type SaleOutcome = 'waiting' | 'running' | 'sold' | 'approval' | 'failed' | 'blocked' | 'unknown';

export interface SaleResult {
  loan: ActiveLoan;
  outcome: SaleOutcome;
  /** Why the sale was not sent, when it was blocked. */
  check?: SaleCheck;
  /** Reason given by Fineract, when it refused the sale. */
  message?: string;
  transferExternalId?: string;
  /** Request number, when the sale waits for a second user. */
  commandId?: number;
  /** The sale may wait for approval, but this user can not see such requests, so it was not sent again. */
  approvalHidden?: boolean;
}

/** Outcomes after which the loan may be sent again. A loan that was sold or waits for approval never is. */
const RETRYABLE: ReadonlySet<SaleOutcome> = new Set<SaleOutcome>([
  'failed',
  'blocked',
  'unknown'
]);

/** Statuses of a request that reached no answer from Fineract: no connection, or a gateway gave up waiting. */
const UNANSWERED = [
  0,
  408,
  502,
  503,
  504
];

export function canRetry(result: SaleResult): boolean {
  return RETRYABLE.has(result.outcome);
}

/** Users with one of these permissions see every sale that waits for approval. */
const APPROVAL_READERS = [
  'ALL_FUNCTIONS',
  'CHECKER_SUPER_USER',
  'SALE_LOAN_CHECKER'
];

export function canSeePendingSales(permissions: string[] | undefined): boolean {
  return APPROVAL_READERS.some((permission) => permissions?.includes(permission));
}

/** Works out whether a loan can be sold straight to an investor, which is all the bulk page does. */
export function checkSale(state: AssetTransferState): SaleCheck {
  if (state.transfersIncomplete) {
    return { status: 'blocked', block: 'unknown' };
  }
  if (state.current) {
    return { status: 'blocked', block: 'transfer', transfer: state.current };
  }
  if (state.delayedSettlement === null) {
    return { status: 'blocked', block: 'unknown' };
  }
  return state.commands.includes('sale') ? { status: 'sellable' } : { status: 'blocked', block: 'intermediary' };
}

/** The outcome of a sale whose request failed. */
export function failedSale(loan: ActiveLoan, error: unknown): SaleResult {
  if (!(error instanceof HttpErrorResponse) || UNANSWERED.includes(error.status)) {
    return { loan, outcome: 'unknown' };
  }
  const body = error.error;
  return {
    loan,
    outcome: 'failed',
    message: body?.errors?.[0]?.defaultUserMessage || body?.defaultUserMessage
  };
}

/** Name of the client or group that has the loan. */
export function borrowerOf(loan: ActiveLoan): string {
  return loan.clientName || loan.group?.name || '';
}

/** Principal outstanding of the loans in each currency. */
export function totalsByCurrency(loans: ActiveLoan[]): { currency: string; decimals: number; amount: number }[] {
  const totals = new Map<string, { currency: string; decimals: number; amount: number }>();
  for (const loan of loans) {
    const currency = loan.currency?.code ?? '';
    const total = totals.get(currency) ?? { currency, decimals: loan.currency?.decimalPlaces ?? 2, amount: 0 };
    total.amount += Number(loan.summary?.principalOutstanding ?? 0);
    totals.set(currency, total);
  }
  return [...totals.values()];
}
