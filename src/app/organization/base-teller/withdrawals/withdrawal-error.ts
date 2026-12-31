/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { financialRestrictionError } from 'app/savings/shared/financial-restriction-error';
import { _ as extract } from '@ngx-translate/core';

const withdrawalCodePrefix = 'error.msg.base.teller.withdrawal.';
const withdrawalErrorKeys = new Map(
  Object.entries({
    'source.forbidden': extract('withdrawal.staffRequired'),
    'source.assignment': extract('withdrawal.drawerRequired'),
    'office.forbidden': extract('withdrawal.officeRequired'),
    'not.found': extract('withdrawal.notFound'),
    'reconciliation.required': extract('withdrawal.reconciliationRequired'),
    'funds.insufficient': extract('withdrawal.insufficientFunds'),
    'inventory.insufficient': extract('withdrawal.insufficientCash'),
    'identification.invalid': extract('withdrawal.invalidIdentification'),
    'check.unsupported': extract('withdrawal.checkUnavailable'),
    'denomination.configuration': extract('withdrawal.invalidCash'),
    'denomination.required': extract('withdrawal.invalidCash'),
    'denomination.invalid': extract('withdrawal.invalidCash'),
    'denomination.total': extract('withdrawal.invalidCash'),
    'quantity.invalid': extract('withdrawal.invalidCash'),
    'account.not.found': extract('withdrawal.ineligible'),
    'account.owner': extract('withdrawal.ineligible'),
    'account.ineligible': extract('withdrawal.ineligible'),
    'customer.not.found': extract('withdrawal.ineligible'),
    'idempotency.conflict': extract('withdrawal.keyConflict'),
    'idempotency.invalid': extract('withdrawal.keyConflict'),
    'amount.multiple': extract('withdrawal.invalidAmount'),
    'amount.precision': extract('withdrawal.invalidAmount'),
    'payment.type': extract('withdrawal.paymentRequired'),
    'maker.checker.unsupported': extract('withdrawal.postingUnavailable'),
    'posting.incomplete': extract('withdrawal.postingUnavailable'),
    'posting.invalid': extract('withdrawal.postingUnavailable')
  })
);

export function withdrawalError(error: { status?: number; error?: unknown }, action?: 'lookup' | 'print'): string {
  const restriction = financialRestrictionError(error);
  if (restriction) return restriction;
  let body = error.error;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      body = undefined;
    }
  }
  const data = body as
    { userMessageGlobalisationCode?: string; errors?: { userMessageGlobalisationCode?: string }[] } | undefined;
  const codes = [
    data?.userMessageGlobalisationCode,
    ...(Array.isArray(data?.errors) ? data.errors.map((item) => item?.userMessageGlobalisationCode) : [])
  ];
  for (const code of codes) {
    if (typeof code !== 'string' || !code.startsWith(withdrawalCodePrefix)) continue;
    const mapped = withdrawalErrorKeys.get(code.slice(withdrawalCodePrefix.length));
    if (mapped) return mapped;
  }
  if (error.status === 401) return extract('errors.error.auth.sessionExpired.message');
  if (error.status === 403) {
    return action === 'print' ? extract('transactionHistory.errors.receiptForbidden') : extract('withdrawal.forbidden');
  }
  if (error.status === 0) return extract('withdrawal.offline');
  if (action === 'print') return extract('transactionHistory.errors.receiptLoad');
  if (action === 'lookup') return extract('withdrawal.lookupUnavailable');
  if (error.status === 409) return extract('withdrawal.conflict');
  return extract('withdrawal.unavailable');
}
