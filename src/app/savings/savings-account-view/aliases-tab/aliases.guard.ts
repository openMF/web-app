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
import { environment } from 'environments/environment';

/** Same rule as the `mifosxHasPermission` directive. */
export function hasAliasPermission(
  authentication: AuthenticationService,
  permission: 'READ_INTERID' | 'CREATE_INTERID' | 'DELETE_INTERID'
): boolean {
  const permissions: string[] = authentication.getCredentials()?.permissions ?? [];
  return (
    !environment.productionModeEnableRBAC ||
    permissions.includes('ALL_FUNCTIONS') ||
    permissions.includes(permission) ||
    (permission === 'READ_INTERID' && permissions.includes('ALL_FUNCTIONS_READ'))
  );
}

export const aliasesGuard: CanActivateFn = () =>
  hasAliasPermission(inject(AuthenticationService), 'READ_INTERID') || inject(Router).createUrlTree(['/']);
