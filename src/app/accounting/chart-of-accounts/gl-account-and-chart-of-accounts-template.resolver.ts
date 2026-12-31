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
import { map } from 'rxjs/operators';

/** Custom Services */
import { AccountingService } from '../accounting.service';

/**
 * GL Account and chart of accounts template data resolver.
 */
@Injectable()
export class GlAccountAndChartOfAccountsTemplateResolver {
  private accountingService = inject(AccountingService);

  /**
   * Returns the gl account and chart of accounts template data.
   * @returns {Observable<any>}
   */
  resolve(route: ActivatedRouteSnapshot): Observable<any> {
    const id = route.paramMap.get('id');

    return this.accountingService.getGlAccount(id, true).pipe(
      map((glAccountData: any) => {
        let accountOptions = [];
        switch (glAccountData.type?.value) {
          case 'ASSET':
            accountOptions = glAccountData.assetHeaderAccountOptions ?? [];
            break;
          case 'EQUITY':
            accountOptions = glAccountData.equityHeaderAccountOptions ?? [];
            break;
          case 'EXPENSE':
            accountOptions = glAccountData.expenseHeaderAccountOptions ?? [];
            break;
          case 'INCOME':
            accountOptions = glAccountData.incomeHeaderAccountOptions ?? [];
            break;
          case 'LIABILITY':
            accountOptions = glAccountData.liabilityHeaderAccountOptions ?? [];
            break;
        }
        if (glAccountData.parentId) {
          glAccountData.parent = accountOptions.find((accountOption: any) => {
            return accountOption.id === glAccountData.parentId;
          });
        }
        return glAccountData;
      })
    );
  }
}
