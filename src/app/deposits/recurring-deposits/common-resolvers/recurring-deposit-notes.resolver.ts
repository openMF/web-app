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
import { SavingsService } from 'app/savings/savings.service';

@Injectable({
  providedIn: 'root'
})
export class RecurringDepositNotesResolver {
  private savingsService = inject(SavingsService);

  /**
   * Returns the recurring deposit account notes.
   * @returns {Observable<any>}
   */
  resolve(route: ActivatedRouteSnapshot): Observable<any> {
    const accountId = route.parent.paramMap.get('recurringDepositAccountId');
    return this.savingsService.getSavingsNotes(accountId);
  }
}
