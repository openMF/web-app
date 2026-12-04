/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { _ as extract } from '@ngx-translate/core';

const INVENTORY_ERROR_NAMESPACE = 'error.msg.base.teller.cash.inventory.';
const NOT_AUTHORIZED = 'error.msg.not.authorized';

/**
 * Filter rejections the API returns as HTTP 403 domain-rule violations. They share the status of a
 * missing permission, so only the globalisation code tells them apart.
 */
const FILTER_ERRORS: Record<string, string> = {
  'custodian.forbidden': extract('cashInventory.errors.custodianUnavailable'),
  'currency.unsupported': extract('cashInventory.errors.currencyUnsupported'),
  'transaction.type.invalid': extract('cashInventory.errors.transactionTypeInvalid')
};

/** Angular has already parsed a JSON error body; any other body carries no codes. */
function errorCodes(body: unknown): string[] {
  const payload = body as
    | { userMessageGlobalisationCode?: unknown; errors?: { userMessageGlobalisationCode?: unknown }[] }
    | null
    | undefined;
  return [
    payload?.userMessageGlobalisationCode,
    ...(Array.isArray(payload?.errors) ? payload.errors.map((item) => item?.userMessageGlobalisationCode) : [])
  ].filter((code): code is string => typeof code === 'string');
}

/**
 * Translation key for a failed cash inventory request.
 * @param error Error raised by the request
 * @param fallback Key shown when the failure is not a rejected filter, a missing permission or an expired session
 */
export function cashInventoryError(error: unknown, fallback: string): string {
  if (!(error instanceof HttpErrorResponse)) {
    return fallback;
  }
  if (error.status === 401) {
    return extract('errors.error.auth.sessionExpired.message');
  }
  const codes = errorCodes(error.error);
  if (codes.includes(NOT_AUTHORIZED)) {
    return extract('cashInventory.errors.forbidden');
  }
  const filterCode = codes.find((code) => code.startsWith(INVENTORY_ERROR_NAMESPACE));
  if (filterCode) {
    return (
      FILTER_ERRORS[filterCode.slice(INVENTORY_ERROR_NAMESPACE.length)] ??
      extract('cashInventory.errors.invalidFilters')
    );
  }
  // A 403 without a Fineract error body cannot be a filter rejection: keep reporting it as access denied.
  if (error.status === 403 && !codes.length) {
    return extract('cashInventory.errors.forbidden');
  }
  return fallback;
}
