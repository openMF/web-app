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

export type EconomicActivityPermission =
  'READ_CLIENTECONOMICACTIVITY' | 'UPDATE_CLIENTECONOMICACTIVITY' | 'ACKNOWLEDGE_ECONOMICACTIVITY_CONGRUENCE';

/**
 * Mirrors Fineract's own checks: ALL_FUNCTIONS grants everything and ALL_FUNCTIONS_READ grants reads.
 * Used only to decide what to show; the backend checks every request, and the template's
 * `permissions` decide what the tab lets the user change.
 */
export function hasEconomicActivityPermission(
  permissions: readonly string[],
  permission: EconomicActivityPermission
): boolean {
  return (
    permissions.includes(permission) ||
    permissions.includes('ALL_FUNCTIONS') ||
    (permission === 'READ_CLIENTECONOMICACTIVITY' && permissions.includes('ALL_FUNCTIONS_READ'))
  );
}

/** Whether this deployment uses the economic activity workflow and the user may read it. */
export function economicActivityReadable(auth: AuthenticationService): boolean {
  return (
    environment.enableEconomicActivity &&
    hasEconomicActivityPermission(auth.getCredentials()?.permissions ?? [], 'READ_CLIENTECONOMICACTIVITY')
  );
}

/** Whether a new client's economic activity can be captured while creating the client. */
export function economicActivityWritable(auth: AuthenticationService): boolean {
  return (
    environment.enableEconomicActivity &&
    hasEconomicActivityPermission(auth.getCredentials()?.permissions ?? [], 'UPDATE_CLIENTECONOMICACTIVITY')
  );
}

/** Sends users who may not read economic activity, or a deployment without it, to the General tab. */
export const economicActivityGuard: CanActivateFn = (route) => {
  const router = inject(Router);
  const clientId = Number(route.parent?.paramMap.get('clientId'));
  if (!Number.isSafeInteger(clientId) || clientId < 1) return router.createUrlTree(['/clients']);
  return (
    economicActivityReadable(inject(AuthenticationService)) ||
    router.createUrlTree([
      '/clients',
      clientId,
      'general'
    ])
  );
};
