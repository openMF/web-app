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
import { LoansService } from '../loans.service';

/**
 * Loan accounts template data resolver.
 */
@Injectable()
export class LoansAccountTemplateResolver {
  private loansService = inject(LoansService);

  /**
   * Returns the loan account template data.
   * @returns {Observable<any>}
   */
  resolve(route: ActivatedRouteSnapshot): Observable<any> {
    const clientId = route.parent.parent.paramMap.get('clientId');
    const groupId = route.parent.parent.paramMap.get('groupId');
    // From a group, a member's client id in the query string asks for a JLG loan to that member.
    const memberId = groupId ? route.queryParamMap.get('clientId') : null;
    if (memberId) {
      return this.loansService.getJlgLoansAccountTemplateResource(groupId, memberId);
    }
    return this.loansService.getLoansAccountTemplateResource(clientId || groupId, !clientId);
  }
}
