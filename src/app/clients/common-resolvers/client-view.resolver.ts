/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable, inject } from '@angular/core';
import { ActivatedRouteSnapshot } from '@angular/router';

/** rxjs Imports */
import { Observable, map } from 'rxjs';

/** Custom Services */
import { ClientsService } from '../clients.service';
import { SettingsService } from 'app/settings/settings.service';
import { tagApiTarget } from '../clients-view/legal-figures/legal-figures-scope';

/**
 * Clients data resolver.
 */
@Injectable()
export class ClientViewResolver {
  private clientsService = inject(ClientsService);
  private settings = inject(SettingsService);

  /**
   * Returns the Clients data.
   * @returns {Observable<any>}
   */
  resolve(route: ActivatedRouteSnapshot): Observable<any> {
    const clientId = route.paramMap.get('clientId');
    // Captured when the read starts: settings may switch tenant before the response arrives.
    const target = { serverUrl: this.settings.serverUrl, tenantIdentifier: this.settings.tenantIdentifier };
    return this.clientsService.getClientData(clientId).pipe(map((data) => tagApiTarget(data, target)));
  }
}
