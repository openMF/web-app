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

export type TreasuryPermission =
  | 'READ_TREASURY'
  | 'CREATE_TREASURY_BATCH'
  | 'APPROVE_TREASURY_BATCH'
  | 'APPROVE_TREASURY_EXCEPTION'
  | 'PROCESS_TREASURY_BATCH'
  | 'RECOVER_TREASURY_PROCESSING'
  | 'RECONCILE_TREASURY_TRANSACTION'
  | 'UPDATE_TREASURY_CONFIGURATION'
  | 'APPROVE_TREASURY_CONFIGURATION'
  | 'EXPORT_TREASURY_REPORT'
  | 'READ_USER';

/**
 * Same rules as the backend. Unlike `mifosxHasPermission`, this also holds where the app does not
 * enforce permissions (`productionModeEnableRBAC`), because these screens sign for money.
 */
export function canUseTreasury(permissions: readonly string[], permission: TreasuryPermission): boolean {
  return (
    permissions.includes('ALL_FUNCTIONS') ||
    (permission.startsWith('READ_') && permissions.includes('ALL_FUNCTIONS_READ')) ||
    permissions.includes(permission)
  );
}

/** Opens the page only for users who hold every listed permission. */
export function treasuryGuard(...required: TreasuryPermission[]): CanActivateFn {
  return () => {
    const permissions = inject(AuthenticationService).getCredentials()?.permissions ?? [];
    return (
      required.every((permission) => canUseTreasury(permissions, permission)) ||
      inject(Router).createUrlTree(['/organization'])
    );
  };
}
