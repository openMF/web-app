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
import { RecurringDepositsService } from '../recurring-deposits.service';

/**
 * Savings Account Template resolver.
 */
@Injectable()
export class RecurringDepositsAccountTemplateResolver {
  private recurringDepositsService = inject(RecurringDepositsService);

  /**
   * Returns the Shares Account Template.
   * @param {ActivatedRouteSnapshot} route Route Snapshot
   * @returns {Observable<any>}
   */
  resolve(route: ActivatedRouteSnapshot): Observable<any> {
    const ownerParams = route.parent.parent.paramMap;
    const groupId = ownerParams.get('groupId');
    return this.recurringDepositsService.getRecurringDepositsAccountTemplate(
      groupId || ownerParams.get('clientId'),
      undefined,
      !!groupId
    );
  }
}
