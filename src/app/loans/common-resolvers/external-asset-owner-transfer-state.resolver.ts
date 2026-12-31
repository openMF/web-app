/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { ActivatedRouteSnapshot } from '@angular/router';
import { Observable } from 'rxjs';
import { AssetTransferState } from '../models/external-asset-owner.model';
import { ExternalAssetOwnerService } from '../services/external-asset-owner.service';

/** Resolves which asset transfers Fineract accepts next for the loan. */
@Injectable({
  providedIn: 'root'
})
export class ExternalAssetOwnerTransferStateResolver {
  private externalAssetOwnerService = inject(ExternalAssetOwnerService);

  resolve(route: ActivatedRouteSnapshot): Observable<AssetTransferState> {
    const loanId = route.paramMap.get('loanId') || route.parent.paramMap.get('loanId');
    return this.externalAssetOwnerService.retrieveTransferState(loanId);
  }
}
