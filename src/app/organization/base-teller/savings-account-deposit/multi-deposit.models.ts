/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { _ as extract } from '@ngx-translate/core';
import { toUnits } from '../cash-exchange/cash-exchange.models';
import { DenominationCatalogEntry } from '../base-teller.service';
import { MXN_DEPOSIT_DENOMINATIONS } from './deposit-denominations.config';
import type { BaseTellerDepositReceipt, CheckDepositRequest, SessionCheckDeposit } from './deposit-checks.models';

export type Decimal = string | number;
export type SessionStatus = 'OPEN' | 'AWAITING_ADDITIONAL_CASH' | 'RECONCILIATION_REQUIRED' | 'COMPLETED' | 'CANCELLED';
export type SessionAction =
  'MAKE_ANOTHER_DEPOSIT' | 'ADD_CASH' | 'FINISH_AND_DELIVER_CHANGE' | 'COMPLETE' | 'CANCEL' | 'RECONCILE';
export type AllocationStatus = 'RESERVED' | 'UNCERTAIN' | 'POSTED' | 'PENDING_COLLECTION' | 'FAILED' | 'REVERSED';

export interface DepositCustomer {
  clientId: number;
  accountNo: string;
  externalId: string | null;
  displayName: string;
  officeId: number;
  officeName: string;
  status: string;
}

export interface DepositPositionAccount {
  accountId: number;
  accountNo: string;
  productId: number;
  productName: string;
  currencyCode: string;
  status: string;
  balance: Decimal | null;
  accountType: string;
  depositEligible: boolean;
  depositRestrictions: string[];
}

export interface DepositPosition {
  customer: DepositCustomer;
  savingsAccounts: DepositPositionAccount[];
  loanAccounts: DepositPositionAccount[];
}

export interface CashLine {
  denominationId: string;
  quantity: number;
}

type Denomination = CashLine & { denominationType: string; value: Decimal; lineTotal: Decimal };

export interface OpenTender {
  clientId: number;
  currencyCode: string;
  paymentTypeId: number;
  amount: string;
  denominations: CashLine[];
}

export type AdditionalTender = Pick<OpenTender, 'amount' | 'denominations'>;
export type CashDeposit = { savingsAccountId: number; fundingType: 'CASH'; amount: string; transactionDate: string };
export type ChangeDelivery = AdditionalTender & { confirmed: true };
export type Closing = { confirmed?: true };

export type SessionMutation =
  | { kind: 'open'; body: OpenTender }
  | { kind: 'cash-tenders'; body: AdditionalTender }
  | { kind: 'deposits'; body: CashDeposit | SessionCheckDeposit }
  | { kind: 'change-delivery'; body: ChangeDelivery }
  | { kind: 'complete'; body: Closing }
  | { kind: 'check-deposit'; body: CheckDepositRequest };

export type OperationState =
  'submitting' | 'posted' | 'pending' | 'uncertain' | 'failed' | 'reconciliation' | 'unconfirmed';

export interface SessionBlocker {
  code: string;
  message: string;
}

export interface Allocation {
  id: number;
  sequence: number;
  operationId: string;
  fundingType: 'CASH' | 'CHECK';
  savingsAccountId: number;
  savingsAccountNo: string;
  productName: string;
  amount: Decimal;
  status: AllocationStatus;
  depositId?: number | null;
  receiptNumber: string | null;
  savingsTransactionId?: number | string | null;
  failureMessage: string | null;
}

export interface Shortfall {
  savingsAccountId: number;
  requestedAmount: Decimal;
  availableAmount: Decimal;
  requiredAdditionalCash: Decimal;
  currencyCode: string;
  actions: SessionAction[];
}

export interface MultiDepositSession {
  id: number;
  reference: string;
  status: SessionStatus;
  version: number;
  businessDate: string;
  customer: Pick<DepositCustomer, 'clientId' | 'accountNo' | 'displayName' | 'officeId' | 'officeName'> & {
    legalForm: string;
  };
  cashier: {
    cashierId: number;
    staffId: number;
    cashierName: string;
    tellerId: number;
    tellerName: string;
    officeId: number;
    officeName: string;
  };
  operatorId: number;
  operatorUsername: string;
  currencyCode: string;
  decimalPlaces: number;
  paymentTypeId: number;
  balance: {
    cashReceived: Decimal;
    allocated: Decimal;
    reserved: Decimal;
    changeDelivered: Decimal;
    available: Decimal;
    remaining: Decimal;
  };
  pendingShortfall: Shortfall | null;
  tenders: Array<{ id: number; sequence: number; type: string; amount: Decimal; denominations: Denomination[] }>;
  deposits: Allocation[];
  change: { amount: Decimal; denominations: Denomination[]; confirmedByUsername: string } | null;
  availableActions: SessionAction[];
  blockers: SessionBlocker[];
}

export interface ActiveDepositSession {
  id: number;
  reference: string;
  status: SessionStatus;
  version: number;
  businessDate: string;
  clientId: number;
  customerName: string;
  currencyCode: string;
  remaining: Decimal;
}

export interface DepositResult {
  outcome: 'POSTED' | 'PENDING_COLLECTION' | 'SHORTFALL' | 'FAILED' | 'UNCERTAIN';
  deposit: Allocation | null;
  receipt?: BaseTellerDepositReceipt | null;
  shortfall: Shortfall | null;
  failureMessage: string | null;
  session: MultiDepositSession;
}

export interface SessionReconciliation {
  sessionId: number;
  status: SessionStatus;
  reconciliationStatus: 'RECONCILED' | 'RECONCILIATION_REQUIRED';
  summary: {
    physicalInflows: Decimal;
    physicalOutflows: Decimal;
    nativeCashierInflows: Decimal;
    nativeDifference: Decimal;
  };
  blockers: SessionBlocker[];
}

/** The session API stores decimal(19,6). Values stay in minor units until display or serialization. */
export function sessionAmount(value: unknown, precision: number): bigint | null {
  if ((typeof value !== 'string' && typeof value !== 'number') || !/^(?:\d{1,13})(?:\.\d{1,6})?$/.test(String(value)))
    return null;
  try {
    return toUnits(value, precision);
  } catch {
    return null;
  }
}

export function cashCatalog(catalog: DenominationCatalogEntry[], currency: string, precision: number) {
  const ids = new Set<string>();
  const values = new Set<bigint>();
  const rows = catalog
    .filter((entry) => entry.active && entry.currencyCode === currency)
    .map((entry) => {
      const units = sessionAmount(entry.value, precision);
      const kind = entry.denominationType === 'COIN' ? 'coin' : 'banknote';
      const id = entry.identifier?.trim().toLowerCase();
      if (!id || !units || ids.has(id) || values.has(units) || ![
          'COIN',
          'BANKNOTE',
          'BILL',
          'NOTE'
        ].includes(entry.denominationType)) {
        throw new Error('Invalid cash denomination catalog');
      }
      ids.add(id);
      values.add(units);
      const preset =
        currency === 'MXN'
          ? MXN_DEPOSIT_DENOMINATIONS.findIndex(
              (item) => toUnits(item.value, 2) * 10n ** BigInt(precision) === units * 100n && item.kind === kind
            )
          : -1;
      return { id: entry.identifier.trim(), value: entry.value, units, kind, order: preset < 0 ? Infinity : preset };
    });
  return rows.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'banknote' ? -1 : 1;
    if (a.order !== b.order) return a.order - b.order;
    return a.units > b.units ? -1 : 1;
  });
}

export type CashCatalog = ReturnType<typeof cashCatalog>;

export const sessionStatusLabels: Record<SessionStatus, string> = {
  OPEN: extract('multiDeposit.status.OPEN'),
  AWAITING_ADDITIONAL_CASH: extract('multiDeposit.status.AWAITING_ADDITIONAL_CASH'),
  RECONCILIATION_REQUIRED: extract('multiDeposit.status.RECONCILIATION_REQUIRED'),
  COMPLETED: extract('multiDeposit.status.COMPLETED'),
  CANCELLED: extract('multiDeposit.status.CANCELLED')
};

export const depositOperationLabels: Record<OperationState, string> = {
  submitting: extract('multiDeposit.operation.submitting'),
  posted: extract('multiDeposit.operation.posted'),
  pending: extract('multiDeposit.operation.pending'),
  uncertain: extract('multiDeposit.operation.uncertain'),
  failed: extract('multiDeposit.operation.failed'),
  reconciliation: extract('multiDeposit.operation.reconciliation'),
  unconfirmed: extract('multiDeposit.operation.unconfirmed')
};

export const allocationLabels: Record<AllocationStatus, string> = {
  RESERVED: extract('multiDeposit.allocation.RESERVED'),
  UNCERTAIN: extract('multiDeposit.allocation.UNCERTAIN'),
  POSTED: extract('multiDeposit.allocation.POSTED'),
  PENDING_COLLECTION: extract('multiDeposit.allocation.PENDING_COLLECTION'),
  FAILED: extract('multiDeposit.allocation.FAILED'),
  REVERSED: extract('multiDeposit.allocation.REVERSED')
};
