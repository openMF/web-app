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

export type CatalogAction = 'READ' | 'CREATE' | 'UPDATE' | 'DELETE';

/** Same rules as `mifosxHasPermission`, for checks made outside a template. */
export function canUseCatalog(permissions: readonly string[], action: CatalogAction): boolean {
  return (
    !environment.productionModeEnableRBAC ||
    permissions.includes('ALL_FUNCTIONS') ||
    (action === 'READ' && permissions.includes('ALL_FUNCTIONS_READ')) ||
    permissions.includes(`${action}_SERVICECATALOG`)
  );
}

/** Opens the page only for users who hold every listed permission. */
export function serviceCatalogGuard(...actions: CatalogAction[]): CanActivateFn {
  return () => {
    const permissions = inject(AuthenticationService).getCredentials()?.permissions ?? [];
    return (
      actions.every((action) => canUseCatalog(permissions, action)) ||
      inject(Router).createUrlTree([
        canUseCatalog(permissions, 'READ') ? '/organization/service-management' : '/organization'
      ])
    );
  };
}
