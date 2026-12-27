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
import { Observable, forkJoin, of } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';

/** Custom Services */
import { ClientsService } from '../clients.service';
import { GroupsService } from 'app/groups/groups.service';
import { ProductsService } from 'app/products/products.service';

/**
 * Client Actions data resolver.
 */
@Injectable()
export class ClientActionsResolver {
  private clientsService = inject(ClientsService);
  private productsService = inject(ProductsService);
  private groupsService = inject(GroupsService);

  /**
   * Returns the clients actions data.
   * @param {ActivatedRouteSnapshot} route Route Snapshot
   * @returns {Observable<any>}
   */
  resolve(route: ActivatedRouteSnapshot): Observable<any> {
    const actionName = route.paramMap.get('name');
    const clientId = route.paramMap.get('clientId') || route.parent.parent.paramMap.get('clientId');
    switch (actionName) {
      case 'Survey':
        return this.clientsService.getSurveys(clientId);
      case 'Take Survey':
        return this.clientsService.getAllSurveysType();
      case 'Close':
        return this.clientsService.getClientCommandTemplate('close');
      case 'Reject':
        return this.clientsService.getClientCommandTemplate('reject');
      case 'Withdraw':
        return this.clientsService.getClientCommandTemplate('withdraw');
      case 'Transfer Client':
        return this.clientsService.getOffices();
      case 'Add Charge':
        return this.clientsService.getClientChargeTemplate(clientId);
      case 'Create Collateral':
        return this.productsService.getCollaterals();
      case 'Client Screen Reports':
        return this.clientsService.getClientReportTemplates();
      case 'Assign Staff':
      case 'Update Default Savings':
        return this.clientsService.getClientDataAndTemplate(clientId);
      case 'Accept Transfer':
        return this.getAcceptTransferData(clientId);
      case 'Undo Transfer':
      case 'Reject Transfer':
        return this.clientsService.getClientTransferProposalDate(clientId);
      default:
        return undefined;
    }
  }

  /**
   * Returns the transfer date, and the active groups of the new office if the client is in a group.
   * @param {string} clientId Client Id
   * @returns {Observable<any>}
   */
  private getAcceptTransferData(clientId: string): Observable<any> {
    return forkJoin([
      this.clientsService.getClientTransferProposalDate(clientId),
      this.clientsService.getClientData(clientId)
    ]).pipe(
      switchMap(
        ([
          transferDate,
          client
        ]: any[]) => {
          // Fineract asks for a new group only when the client is in one group
          if (client.groups?.length !== 1) {
            return of({ transferDate, groups: null });
          }
          return this.groupsService
            .getGroupsByOfficeId(client.transferToOfficeId)
            .pipe(map((groups: any[]) => ({ transferDate, groups: groups.filter((group: any) => group.active) })));
        }
      )
    );
  }
}
