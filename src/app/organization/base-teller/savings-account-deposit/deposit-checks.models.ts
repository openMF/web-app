/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { _ as extract } from '@ngx-translate/core';
import { formatUnits } from '../cash-exchange/cash-exchange.models';
import { Decimal, MultiDepositSession, sessionAmount } from './multi-deposit.models';

/** Savings Plugin `BaseTellerCheckClearingStatus`. */
export type CheckClearingStatus = 'SUBJECT_TO_COLLECTION' | 'CLEARED';

/** Savings Plugin `BaseTellerDepositStatus`. */
export type DepositStatus = 'IN_PROGRESS' | 'PENDING_COLLECTION' | 'DEPOSIT_POSTED' | 'COMPLETED' | 'FAILED';

/** Consolidated `Receipt.receiptStatus` values of `MultiDepositReadService.receipt`. */
export type SessionReceiptStatus =
  'IN_PROGRESS' | 'PENDING_COLLECTION' | 'COMPLETED' | 'CANCELLED' | 'FAILED' | 'RECONCILIATION_REQUIRED';

export const CHECK_CLEARING_PERMISSION = 'AUTHORIZE_BASE_TELLER_CHECK_CLEARING';

/**
 * `POST /v2/base-teller/deposits` checks `CREATE_BASE_TELLER_DEPOSIT` and `CREATE_SAVINGSACCOUNT`; the session
 * deposit command also checks `DEPOSIT_SAVINGSACCOUNT` and `READ_BASE_TELLER_DEPOSIT`.
 */
export const CHECK_DEPOSIT_PERMISSIONS = [
  'CREATE_BASE_TELLER_DEPOSIT',
  'CREATE_SAVINGSACCOUNT',
  'DEPOSIT_SAVINGSACCOUNT',
  'READ_BASE_TELLER_DEPOSIT'
] as const;

/** The issuer bank catalog (`m_base_teller_bank`) is published through the credit-payment context. */
export const BANK_CATALOG_PERMISSION = 'READ_BASE_TELLER_CREDIT_PAYMENT';

/** Column sizes of `m_base_teller_deposit_check_detail` and the session limit of `MultiDepositValidation`. */
export const CHECK_LIMITS = {
  checks: 50,
  checkType: 50,
  bank: 100,
  checkNumber: 100,
  accountNumber: 100,
  routingCode: 100
} as const;

/** Savings Plugin `BaseTellerDepositCheckRequest`. Amounts are exact decimal strings. */
export interface DepositCheckRequest {
  checkType: string;
  bank: string;
  checkNumber: string;
  amount: string;
  clearingStatus: CheckClearingStatus;
  accountNumber?: string;
  routingCode?: string;
}

/** Savings Plugin `BaseTellerDepositCheckData`, as stored for a receipt. */
export interface DepositCheckDetail {
  checkType: string;
  bank: string;
  checkNumber: string;
  amount: Decimal;
  clearingStatus: CheckClearingStatus;
  accountNumber: string | null;
  routingCode: string | null;
  clearingAuthorizedBy: number | null;
  clearingAuthorizedByUsername: string | null;
  clearingAuthorizedOnUtc: string | null;
}

/** Savings Plugin `BaseTellerDenominationData`. */
export interface DepositReceiptDenomination {
  denominationId: string;
  value: Decimal;
  quantity: number | string;
}

/** Savings Plugin `BaseTellerDepositReceiptData`, returned by `POST` and `GET /v2/base-teller/deposits`. */
export interface BaseTellerDepositReceipt {
  receiptNumber: string;
  status: DepositStatus;
  failureMessage: string | null;
  clientId: number;
  customerName: string | null;
  savingsAccountId: number;
  savingsAccountNo: string | null;
  savingsProductId: number | null;
  savingsProductName: string | null;
  savingsTransactionId: number | string | null;
  fundingType: 'CASH' | 'CHECK';
  amount: Decimal;
  currencyCode: string;
  resultingBalance: Decimal | null;
  tellerId: number | null;
  cashierId: number | null;
  operatorId: number | null;
  operatorName: string | null;
  officeId: number | null;
  officeName: string | null;
  createdOnUtc: string | null;
  completedOnUtc: string | null;
  denominations: DepositReceiptDenomination[] | null;
  checks: DepositCheckDetail[] | null;
}

/** `POST /v2/base-teller/deposits` body for a check deposit outside a cash session. */
export interface CheckDepositRequest {
  clientId: number;
  savingsAccountId: number;
  locale: 'en';
  dateFormat: 'yyyy-MM-dd';
  funding: {
    type: 'CHECK';
    amount: string;
    currencyCode: string;
    paymentTypeId: number;
    denominations: [];
    checks: DepositCheckRequest[];
  };
}

/** `POST /{sessionId}/deposits` body for checks. Checks never draw on the session's cash. */
export interface SessionCheckDeposit {
  savingsAccountId: number;
  fundingType: 'CHECK';
  amount: string;
  transactionDate: string;
  paymentTypeId: number;
  checks: DepositCheckRequest[];
}

/** `MultiDepositData.Summary`. Checks never enter the cash figures. */
export interface SessionSummary {
  currencyCode: string;
  totalCashReceived: Decimal;
  initialTender: Decimal;
  additionalTender: Decimal;
  cashDeposits: Decimal;
  reservedCash: Decimal;
  changeReturned: Decimal;
  remainingCash: Decimal;
  heldCustomerCash: Decimal;
  postedCheckDeposits: Decimal;
  pendingCheckDeposits: Decimal;
  physicalInflows: Decimal;
  physicalOutflows: Decimal;
  netPhysicalCash: Decimal;
  bankCashPosition: Decimal;
  nativeCashierInflows: Decimal;
  nativeDifference: Decimal;
  nativeTransactionIds: number[];
}

/** `MultiDepositData.Receipt` from `GET /{sessionId}/receipt`. Reading it never posts. */
export interface SessionReceipt {
  receiptNumber: string;
  receiptStatus: SessionReceiptStatus;
  partial: boolean;
  businessDate: string;
  customer: MultiDepositSession['customer'];
  cashier: MultiDepositSession['cashier'];
  operatorId: number;
  operatorUsername: string;
  currencyCode: string;
  summary: SessionSummary;
  tenders: MultiDepositSession['tenders'];
  change: MultiDepositSession['change'];
  deposits: Array<{ operationId: string; lineStatus: string; deposit: BaseTellerDepositReceipt | null }>;
  reconciliationStatus: 'RECONCILED' | 'RECONCILIATION_REQUIRED';
  blockers: MultiDepositSession['blockers'];
  createdOnUtc: string | null;
  completedOnUtc: string | null;
}

/**
 * The receipt status alone is not proof of a native posting: the plugin marks a deposit `DEPOSIT_POSTED` once its
 * native command returns, and a maker-checker command returns an ID without a savings transaction.
 */
export type ReceiptOutcome = 'posted' | 'pending' | 'failed' | 'inProgress' | 'unconfirmed';

export function receiptOutcome(receipt: Pick<BaseTellerDepositReceipt, 'status' | 'savingsTransactionId'>) {
  switch (receipt.status) {
    case 'FAILED':
      return 'failed';
    case 'PENDING_COLLECTION':
      return 'pending';
    case 'DEPOSIT_POSTED':
    case 'COMPLETED':
      return /^[1-9]\d*$/.test(String(receipt.savingsTransactionId ?? '')) ? 'posted' : 'unconfirmed';
    default:
      return 'inProgress';
  }
}

/** The plugin derives the receipt number from the idempotency key (`BaseTellerWritePlatformServiceImpl`). */
export function standaloneReceiptNumber(idempotencyKey: string): string {
  const sanitized = idempotencyKey.replace(/[^A-Za-z0-9-]/g, '-');
  return 'BTD-' + (sanitized.length > 96 ? sanitized.slice(0, 93) + '...' : sanitized);
}

/** Same identity as `BaseTellerDepositValidator`: one physical check may appear only once per deposit. */
export function checkIdentity(
  check: Pick<DepositCheckRequest, 'bank' | 'checkNumber' | 'accountNumber' | 'routingCode'>
) {
  return [
    check.bank,
    check.checkNumber,
    check.accountNumber,
    check.routingCode
  ]
    .map((value) => (value ?? '').trim().toUpperCase())
    .join('|');
}

/** Exact total in minor units, or null when any amount exceeds the currency precision or the stored decimal. */
export function checkTotalUnits(checks: Pick<DepositCheckRequest, 'amount'>[], precision: number): bigint | null {
  let total = 0n;
  for (const check of checks) {
    const units = sessionAmount(check.amount, precision);
    if (units == null || units <= 0n) return null;
    total += units;
  }
  return total;
}

export function clearingStatuses(checks: Pick<DepositCheckRequest, 'clearingStatus'>[]): Set<CheckClearingStatus> {
  return new Set(checks.map((check) => check.clearingStatus));
}

export const clearingLabels: Record<CheckClearingStatus, string> = {
  SUBJECT_TO_COLLECTION: extract('depositChecks.clearing.SUBJECT_TO_COLLECTION'),
  CLEARED: extract('depositChecks.clearing.CLEARED')
};

export const depositStatusLabels: Record<DepositStatus, string> = {
  IN_PROGRESS: extract('depositChecks.status.IN_PROGRESS'),
  PENDING_COLLECTION: extract('depositChecks.status.PENDING_COLLECTION'),
  DEPOSIT_POSTED: extract('depositChecks.status.DEPOSIT_POSTED'),
  COMPLETED: extract('depositChecks.status.COMPLETED'),
  FAILED: extract('depositChecks.status.FAILED')
};

export const receiptOutcomeLabels: Record<ReceiptOutcome, string> = {
  posted: extract('depositChecks.outcome.posted'),
  pending: extract('depositChecks.outcome.pending'),
  failed: extract('depositChecks.outcome.failed'),
  inProgress: extract('depositChecks.outcome.inProgress'),
  unconfirmed: extract('depositChecks.outcome.unconfirmed')
};

export const sessionReceiptStatusLabels: Record<SessionReceiptStatus, string> = {
  IN_PROGRESS: extract('depositChecks.receiptStatus.IN_PROGRESS'),
  PENDING_COLLECTION: extract('depositChecks.receiptStatus.PENDING_COLLECTION'),
  COMPLETED: extract('depositChecks.receiptStatus.COMPLETED'),
  CANCELLED: extract('depositChecks.receiptStatus.CANCELLED'),
  FAILED: extract('depositChecks.receiptStatus.FAILED'),
  RECONCILIATION_REQUIRED: extract('depositChecks.receiptStatus.RECONCILIATION_REQUIRED')
};

/** Standard minor-unit places of a currency, or null when the code is not a valid ISO currency. */
export function currencyPlaces(currency: string, locale = 'en-US'): number | null {
  try {
    return (
      new Intl.NumberFormat(locale, { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? null
    );
  } catch {
    return null;
  }
}

/** Display only: formats a server decimal exactly. Returns null rather than rounding an unexpected value. */
export function formatDecimal(value: unknown, currency: string, locale: string, places?: number | null): string | null {
  const precision = places ?? (currency ? currencyPlaces(currency, locale) : null);
  if (precision == null || !currency || (typeof value !== 'string' && typeof value !== 'number')) return null;
  const text = String(value);
  const negative = text.startsWith('-');
  const units = sessionAmount(negative ? text.slice(1) : text, precision);
  return units == null ? null : (negative && units > 0n ? '−' : '') + formatUnits(units, precision, currency, locale);
}

/** Display only: a server timestamp in the teller's locale, or null when it is not an ISO-8601 instant. */
export function formatInstant(value: unknown, locale: string): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium' }).format(date)
    : null;
}
