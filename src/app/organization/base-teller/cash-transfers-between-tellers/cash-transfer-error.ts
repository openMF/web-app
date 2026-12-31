/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { _ as extract } from '@ngx-translate/core';
const TRANSFER_ERROR_NAMESPACE = 'error.msg.base.teller.cash.transfer.';
/**
 * Refusals raised outside the transfer endpoint. Fineract answers a broken business rule with 403 too, so only
 * `error.msg.not.authorized` means that a permission is missing.
 */
const OTHER_REFUSALS: Record<string, string> = {
  'error.msg.not.authorized': extract('cashTellerTransfer.forbidden'),
  'cashier.insufficient.amount.exception': extract('cashTellerTransfer.cashierBalance'),
  'error.msg.office.disabled': extract('branch.disabled'),
  'error.msg.base.teller.cash.exchange.inventory.unknown': extract('cashTellerTransfer.unknownInventory'),
  'error.msg.base.teller.cash.exchange.multi.deposit.session.active': extract('cashTellerTransfer.depositSession'),
  'error.msg.base.teller.cash.exchange.drawer.closed': extract('cashTellerTransfer.stale')
};

function errorCodes(error: { error?: unknown }): string[] {
  let body = error.error;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return [];
    }
  }
  const data = body as
    | { userMessageGlobalisationCode?: unknown; errors?: { userMessageGlobalisationCode?: unknown }[] }
    | null
    | undefined;
  return [
    data?.userMessageGlobalisationCode,
    ...(Array.isArray(data?.errors) ? data.errors.map((item) => item?.userMessageGlobalisationCode) : [])
  ].filter((code): code is string => typeof code === 'string');
}

function transferErrorCodes(error: { error?: unknown }): string[] {
  return errorCodes(error)
    .filter((code) => code.startsWith(TRANSFER_ERROR_NAMESPACE))
    .map((code) => code.slice(TRANSFER_ERROR_NAMESPACE.length));
}

/** The server answered and declined. Timeouts, lost connections and server failures leave the outcome unknown. */
export function isRefusal(status: number): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

export function hasCashTransferError(error: { error?: unknown }, code: string): boolean {
  return transferErrorCodes(error).includes(code);
}

export function cashTransferError(error: { status?: number; error?: unknown }): string {
  const codes = transferErrorCodes(error);
  const hasFamily = (family: string) => codes.some((code) => code.startsWith(family + '.'));
  if (codes.includes('source.assignment')) return extract('cashTellerTransfer.sourceAssignmentRequired');
  if (codes.includes('source.forbidden')) return extract('cashTellerTransfer.staffAssignmentRequired');
  if (hasFamily('source')) return extract('cashTellerTransfer.invalidSource');
  if (hasFamily('destination')) return extract('cashTellerTransfer.invalidDestination');
  if (codes.includes('inventory.insufficient')) return extract('cashTellerTransfer.insufficient');
  if (hasFamily('inventory')) return extract('cashTellerTransfer.stale');
  if (hasFamily('idempotency')) return extract('cashTellerTransfer.duplicate');
  if (hasFamily('denomination') || hasFamily('currency')) return extract('cashTellerTransfer.configuration');
  if ([
      'quantity',
      'request',
      'selection',
      'amount'
    ].some(hasFamily)) return extract('cashTellerTransfer.invalidQuantity');
  if (codes.includes('not.found')) return extract('transactionHistory.errors.receiptNotFound');
  const refusal = errorCodes(error).find((code) => code in OTHER_REFUSALS);
  if (refusal) return OTHER_REFUSALS[refusal];
  if (error.status === 401) return extract('cashTellerTransfer.forbidden');
  if (error.status === 403) return extract('cashTellerTransfer.refused');
  if (error.status === 409) return extract('cashTellerTransfer.stale');
  return extract('cashTellerTransfer.unavailable');
}
