/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { _ as extract } from '@ngx-translate/core';

/**
 * Backend pickup codes (error.msg.base.teller.pickup.<code>) mapped to safe localized messages. Codes are matched
 * whole, so generic Fineract codes such as error.msg.resource.not.found are never read as a pickup source error.
 */
const PICKUP_ERRORS: Record<string, string> = {
  'authorization.invalid': extract('cashPickup.invalidAuthorization'),
  'inventory.insufficient': extract('cashPickup.insufficient'),
  'check.ineligible': extract('cashPickup.staleChecks'),
  'check.duplicate': extract('cashPickup.staleChecks'),
  'destination.invalid': extract('cashPickup.invalidDestination'),
  'source.forbidden': extract('cashPickup.invalidSource'),
  'idempotency.conflict': extract('cashPickup.duplicate'),
  'idempotency.invalid': extract('cashPickup.duplicate'),
  'catalog.invalid': extract('cashPickup.invalidCatalog'),
  'denomination.invalid': extract('cashPickup.invalidCatalog'),
  'quantity.invalid': extract('cashPickup.invalidQuantity'),
  'selection.empty': extract('cashPickup.emptySelection')
};

export function pickupError(error: { status?: number; error?: unknown }): string {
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
    ...(Array.isArray(data?.errors) ? data.errors.map((e) => e?.userMessageGlobalisationCode) : [])
  ].filter((code): code is string => typeof code === 'string');
  for (const code of codes) {
    const key = Object.keys(PICKUP_ERRORS).find((known) => code === known || code.endsWith('.pickup.' + known));
    if (key) return PICKUP_ERRORS[key];
  }
  if (error.status === 0) return extract('cashPickup.network');
  if (error.status === 403) return extract('cashPickup.forbidden');
  if (error.status === 409) return extract('cashPickup.conflict');
  return extract('cashPickup.unavailable');
}
