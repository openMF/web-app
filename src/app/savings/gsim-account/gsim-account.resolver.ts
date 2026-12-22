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
import { Observable } from 'rxjs';

/** Custom Imports */
import { GsimAccount } from './gsim-account.model';
import { GsimAccountService } from './gsim-account.service';

/**
 * GSIM Account data resolver.
 */
@Injectable()
export class GSIMViewResolver {
  private gsimAccountService = inject(GsimAccountService);

  /**
   * Returns the GSIM account with its member accounts.
   * @param {ActivatedRouteSnapshot} route Route Snapshot
   * @returns {Observable<GsimAccount>}
   */
  resolve(route: ActivatedRouteSnapshot): Observable<GsimAccount> {
    const groupId = route.paramMap.get('groupId');
    const accountNumber = route.paramMap.get('savingAccountId');
    return this.gsimAccountService.getAccount(accountNumber, groupId);
  }
}
