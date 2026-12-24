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
import { Observable, catchError, of } from 'rxjs';

/** Custom Services */
import { LoansService } from '../loans.service';
import { PostDatedCheck } from '../models/post-dated-check.model';
import { LOAN_PRODUCT_TYPE } from 'app/products/loan-products/models/loan-product.model';
import { LoanProductService } from 'app/products/loan-products/services/loan-product.service';

/**
 * Post-dated checks of the loan, for the Post-Dated Checks tab.
 */
@Injectable({
  providedIn: 'root'
})
export class LoanPostDatedChecksResolver {
  private loansService = inject(LoansService);

  /**
   * Returns the loan's post-dated checks, or `null` when they can not be read, so the tab can
   * tell a failed read from a loan without checks. Working Capital loans have no post-dated checks:
   * their ids are a separate sequence, so the loan endpoint would read another loan's checks.
   * @param {ActivatedRouteSnapshot} route Route Snapshot
   * @returns {Observable<PostDatedCheck[] | null>}
   */
  resolve(route: ActivatedRouteSnapshot): Observable<PostDatedCheck[] | null> {
    if (LoanProductService.fromQueryParam(route.queryParamMap.get('productType')) !== LOAN_PRODUCT_TYPE.LOAN) {
      return of([]);
    }
    const loanId = route.paramMap.get('loanId') || route.parent.paramMap.get('loanId');
    return this.loansService.getPostDatedChecks(loanId).pipe(catchError(() => of(null)));
  }
}
