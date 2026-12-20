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

/** Custom Services */
import { GlimAccountService } from './glim-account.service';

/** Custom Models */
import { GlimAccount } from './glim-account.model';

/**
 * GLIM Account data resolver.
 */
@Injectable()
export class GLIMViewResolver {
  private glimAccountService = inject(GlimAccountService);

  /**
   * Returns the GLIM account with its member loans.
   * @param {ActivatedRouteSnapshot} route Route Snapshot
   * @returns {Observable<GlimAccount>}
   */
  resolve(route: ActivatedRouteSnapshot): Observable<GlimAccount> {
    const groupId = route.paramMap.get('groupId');
    const glimId = route.paramMap.get('glimId');
    return this.glimAccountService.getAccount(glimId, groupId);
  }
}
