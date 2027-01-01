/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TransactionHistoryOption } from './transaction-history.models';

/** The coded columns and filters of the history. Each has its own set, so a code is never read as another kind. */
export type HistoryCodeKind = 'operation' | 'concept' | 'type' | 'status';

/** Codes `TransactionHistoryReadPlatformServiceImpl` emits, labelled under `transactionHistory.codes`. */
const OPERATIONS = [
  'SAVINGS_DEPOSIT',
  'CASH_WITHDRAWAL',
  'OPEN_SAVINGS_ACCOUNT',
  'SETTLE_RETURNED_CHECK',
  'PAY_SERVICE',
  'PAY_CREDIT',
  'ALLOCATE_CASH',
  'CASH_TRANSFER_BETWEEN_TELLERS',
  'CASH_DRAWER_PICKUP',
  'ACCOUNT_TRANSFER',
  'CASH_EXCHANGE',
  'CLOSE_CASHIER',
  'DEPOSIT_IN_TRANSIT',
  'BANK_DEPOSIT',
  'CASH_ALLOCATION',
  'CASH_SETTLEMENT',
  'CASH_IN',
  'CASH_OUT',
  'CASHIER_TRANSACTION',
  'REVERSE_TRANSACTION',
  'FOREIGN_CURRENCY_SALE',
  'FOREIGN_CURRENCY_PURCHASE'
] as const;
const CONCEPTS = [
  'SAVINGS_DEPOSIT',
  'SAVINGS_WITHDRAWAL',
  'SAVINGS_ACCOUNT_OPENING',
  'RETURNED_CHECK_PAYMENT',
  'LOAN_REPAYMENT',
  'SAFE_VAULT_OPENING',
  'HEAD_CASHIER_ALLOCATION',
  'OPERATIONAL_TELLER_ALLOCATION',
  'CASH_TRANSFER_BETWEEN_TELLERS',
  'CASH_DRAWER_PICKUP',
  'CASH_EXCHANGE',
  'CASHIER_RECONCILIATION',
  'CASH_OPERATION',
  'NATIVE_CASHIER_TRANSACTION',
  'SERVICE_PAYMENT',
  'CREDIT_PAYMENT',
  'FOREIGN_CURRENCY'
] as const;
const TYPES = [
  'INTERNAL_MOVEMENT',
  'ACCOUNT_TRANSFER',
  'MIXED',
  'REVERSAL'
] as const;
const STATUSES = [
  'PROCESSING',
  'OPEN',
  'DEPOSIT_POSTED',
  'ACCOUNT_CREATED',
  'APPROVED',
  'ACTIVATED',
  'FUNDED',
  'SETTLED',
  'RECONCILIATION_REQUIRED'
] as const;

const own = (codes: readonly string[]): Record<string, string> =>
  Object.fromEntries(
    codes.map((code) => [
      code,
      `transactionHistory.codes.${code}`
    ])
  );

/** Codes with an established label elsewhere in the app keep that label. */
export const HISTORY_CODE_KEYS: Readonly<Record<HistoryCodeKind, Readonly<Record<string, string>>>> = {
  operation: own(OPERATIONS),
  concept: {
    ...own(CONCEPTS),
    BETWEEN_MY_ACCOUNTS: 'accountTransfer.BETWEEN_MY_ACCOUNTS',
    TO_THIRD_PARTY: 'accountTransfer.TO_THIRD_PARTY'
  },
  type: {
    ...own(TYPES),
    CASH: 'cashInventory.types.CASH',
    CHECK: 'cashInventory.types.CHECK'
  },
  status: {
    ...own(STATUSES),
    REVERSED: 'accountTransfer.REVERSED',
    IN_PROGRESS: 'creditPayment.status.IN_PROGRESS',
    PENDING_COLLECTION: 'creditPayment.status.PENDING_COLLECTION',
    COMPLETED: 'creditPayment.status.COMPLETED',
    CLEARED: 'creditPayment.status.CLEARED',
    RETURNED: 'creditPayment.status.RETURNED',
    FAILED: 'creditPayment.status.FAILED'
  }
};

/** Translation key of a system code, or null for tenant data such as the name of a paid service. */
export function historyCodeKey(kind: HistoryCodeKind, code: string | null | undefined): string | null {
  return code && Object.hasOwn(HISTORY_CODE_KEYS[kind], code) ? HISTORY_CODE_KEYS[kind][code] : null;
}

/**
 * Shown for a code this version has no translation for: the backend's own label, or the code itself. The concept of a
 * service payment is the name of the service, which stays as the institution entered it.
 */
export function historyCodeFallback(
  kind: HistoryCodeKind,
  options: TransactionHistoryOption[] | undefined,
  code: string
): string {
  if (kind === 'concept' && !/^[A-Z]+(_[A-Z]+)+$/.test(code)) {
    return code;
  }
  return options?.find((option) => option.code === code)?.label ?? code;
}
