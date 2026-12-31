/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { _ as extract } from '@ngx-translate/core';
import { canConfigureDenominationCatalog } from '../denomination-catalog/denomination-catalog.guard';

/** An existing administration screen that can resolve a Base Teller readiness issue. */
export interface ConfigurationLink {
  route: string;
  label: string;
  allowed: (granted: readonly string[]) => boolean;
}

/**
 * Every listed permission is required, so read-only users never receive configuration actions. As with
 * mifosxHasPermission, ALL_FUNCTIONS_READ satisfies READ_ permissions only; write permissions must be granted exactly.
 */
export const requires =
  (...needed: string[]) =>
  (granted: readonly string[]) =>
    granted.includes('ALL_FUNCTIONS') ||
    needed.every(
      (permission) =>
        granted.includes(permission) || (permission.startsWith('READ_') && granted.includes('ALL_FUNCTIONS_READ'))
    );

/** Existing administration screens that can resolve a Base Teller readiness issue. */
export const CONFIGURATION_LINKS: Record<'users' | 'tellers' | 'provisioning' | 'catalog', ConfigurationLink> = {
  users: { route: '/appusers', label: extract('labels.menus.Users'), allowed: requires('READ_USER', 'UPDATE_USER') },
  tellers: {
    route: '/organization/tellers',
    label: extract('labels.heading.Teller / Cashier Management'),
    // Assigning a cashier uses New Cashier (CREATE_CASHIERS_FOR_TELLER) and its Submit (UPDATECASHIERALLOCATION_TELLER).
    allowed: requires('READ_TELLER', 'CREATE_CASHIERS_FOR_TELLER', 'UPDATECASHIERALLOCATION_TELLER')
  },
  provisioning: {
    route: '/organization/base-teller/cash-allocations',
    label: extract('cashAllocation.title'),
    allowed: requires('READ_BASE_TELLER_CASH_ALLOCATION', 'CREATE_BASE_TELLER_CASH_ALLOCATION')
  },
  catalog: {
    route: '/organization/base-teller/denomination-catalog',
    label: extract('denominationCatalog.title'),
    allowed: canConfigureDenominationCatalog
  }
};
