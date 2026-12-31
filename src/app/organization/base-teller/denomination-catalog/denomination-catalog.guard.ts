/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { AuthenticationService } from 'app/core/authentication/authentication.service';

export const READ_DENOMINATION_CATALOG = 'READ_BASE_TELLER_DENOMINATION_CATALOG';
export const CREATE_DENOMINATION_CATALOG = 'CREATE_BASE_TELLER_DENOMINATION_CATALOG';
export const ACTIVATE_DENOMINATION_CATALOG = 'ACTIVATE_BASE_TELLER_DENOMINATION_CATALOG';

/**
 * Mirrors the plugin's read check, even when the legacy UI RBAC flag is off: `ALL_FUNCTIONS`, `ALL_FUNCTIONS_READ`
 * or the explicit read permission.
 */
export function canReadDenominationCatalog(permissions: readonly string[]): boolean {
  return [
    'ALL_FUNCTIONS',
    'ALL_FUNCTIONS_READ',
    READ_DENOMINATION_CATALOG
  ].some((permission) => permissions.includes(permission));
}

/** Catalog writes need `ALL_FUNCTIONS` or the exact permission; `ALL_FUNCTIONS_READ` never grants them. */
export function canChangeDenominationCatalog(
  permissions: readonly string[],
  permission: typeof CREATE_DENOMINATION_CATALOG | typeof ACTIVATE_DENOMINATION_CATALOG
): boolean {
  return permissions.includes('ALL_FUNCTIONS') || permissions.includes(permission);
}

/** True for catalog administrators who can register or activate denominations, never for ordinary tellers. */
export function canConfigureDenominationCatalog(permissions: readonly string[]): boolean {
  return (
    canReadDenominationCatalog(permissions) &&
    (canChangeDenominationCatalog(permissions, CREATE_DENOMINATION_CATALOG) ||
      canChangeDenominationCatalog(permissions, ACTIVATE_DENOMINATION_CATALOG))
  );
}

export const denominationCatalogGuard: CanActivateFn = () =>
  canReadDenominationCatalog(inject(AuthenticationService).getCredentials()?.permissions ?? []) ||
  inject(Router).createUrlTree(['/organization/base-teller']);
