/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpContext } from '@angular/common/http';
import { InjectionToken, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';
import { LoansService } from 'app/loans/loans.service';
import {
  CommercialPortfolio,
  PortfolioApplication,
  PortfolioDetail,
  PortfolioQuery,
  isLegacyPortfolio,
  readCommercialPortfolio,
  readPortfolioDetail
} from './commercial-portfolio.model';

/** Frontend view model boundary. Each source declares the scope of its paginated rows. */
export interface CommercialPortfolioSource {
  readonly scope: 'portfolio' | 'overdue';
  list(query: PortfolioQuery): Observable<CommercialPortfolio | 'legacy' | null>;
  detail(row: PortfolioApplication): Observable<PortfolioDetail | null>;
}

export const COMMERCIAL_PORTFOLIO_SOURCE = new InjectionToken<CommercialPortfolioSource>('CommercialPortfolioSource', {
  providedIn: 'root',
  factory: () => {
    const loans = inject(LoansService);
    return {
      scope: 'overdue',
      list: ({ officeId, productId, customerProfile, offset, limit }) => {
        const params = { officeId, productId, customerProfile, offset, limit };
        return loans
          .getCreditOriginationDashboard(params, requestContext())
          .pipe(
            map((response) => (isLegacyPortfolio(response) ? 'legacy' : readCommercialPortfolio(response, params)))
          );
      },
      detail: (row) => {
        const request = row.creditApplicationId
          ? loans.getCreditOriginationBoard(row.creditApplicationId, requestContext())
          : loans.getCreditProspectOriginationBoard(row.applicationId!, requestContext());
        return request.pipe(map((response) => readPortfolioDetail(response, row)));
      }
    };
  }
});

function requestContext(): HttpContext {
  return new HttpContext()
    .set(HANDLE_HTTP_ERROR_LOCALLY, true)
    .set(HANDLE_SESSION_EXPIRY, true)
    .set(BYPASS_HTTP_CACHE, true);
}
