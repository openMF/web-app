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

export const SESSION_RESOURCE = 'BASE_TELLER_DEPOSIT_SESSION';

export function hasTellerPermission(permissions: readonly string[], permission: string): boolean {
  return (
    permissions.includes('ALL_FUNCTIONS') ||
    (permission.startsWith('READ_') && permissions.includes('ALL_FUNCTIONS_READ')) ||
    permissions.includes(permission)
  );
}

export function canReadDepositSessions(permissions: readonly string[]): boolean {
  return [
    'READ_' + SESSION_RESOURCE,
    'READ_CLIENT',
    'READ_SAVINGSACCOUNT'
  ].every((permission) => hasTellerPermission(permissions, permission));
}

export const multiDepositGuard: CanActivateFn = () =>
  canReadDepositSessions(inject(AuthenticationService).getCredentials()?.permissions ?? []) ||
  inject(Router).createUrlTree(['/organization/base-teller']);
