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
import { catchError, map, of } from 'rxjs';
import { ClientsService } from '../../clients.service';
import { LegalFormId } from '../../models/legal-form.enum';

export type LegalFigurePermission =
  'READ_LEGALFIGURE' | 'CREATE_LEGALFIGURE' | 'UPDATE_LEGALFIGURE' | 'DELETE_LEGALFIGURE' | 'UPDATE_LEGALFIGURECAPITAL';

export function hasLegalFigurePermission(permissions: readonly string[], permission: LegalFigurePermission): boolean {
  return (
    permissions.includes(permission) ||
    permissions.includes('ALL_FUNCTIONS') ||
    (permission === 'READ_LEGALFIGURE' && permissions.includes('ALL_FUNCTIONS_READ'))
  );
}

export function legalFigureCompanyId(client: { id?: number; legalForm?: { id?: number } } | undefined): number | null {
  return client?.legalForm?.id === LegalFormId.ENTITY && client.id && Number.isSafeInteger(client.id) && client.id > 0
    ? client.id
    : null;
}

export const legalFiguresGuard: CanActivateFn = (route) => {
  const clientId = Number(route.parent?.paramMap.get('clientId'));
  const router = inject(Router);
  const auth = inject(AuthenticationService);
  const redirect = router.createUrlTree([
    '/clients',
    clientId,
    'general'
  ]);
  if (!Number.isSafeInteger(clientId) || clientId < 1) return router.createUrlTree(['/clients']);
  if (
    !environment.enableLegalFigures ||
    !hasLegalFigurePermission(auth.getCredentials()?.permissions ?? [], 'READ_LEGALFIGURE')
  )
    return redirect;

  const resolvedClient = route.parent?.data['clientViewData'];
  if (resolvedClient?.id === clientId) return legalFigureCompanyId(resolvedClient) === clientId || redirect;

  return inject(ClientsService)
    .getClientLegalForm(clientId)
    .pipe(
      map((client) => legalFigureCompanyId(client) === clientId || redirect),
      catchError(() => of(redirect))
    );
};
