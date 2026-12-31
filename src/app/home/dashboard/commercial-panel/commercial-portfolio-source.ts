/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpContext, HttpErrorResponse } from '@angular/common/http';
import { InjectionToken, inject } from '@angular/core';
import { Observable, catchError, map, of, throwError } from 'rxjs';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';
import { isPositiveId, isRecord } from 'app/loans/models/credit-origination-board.model';
import { LoansService } from 'app/loans/loans.service';
import {
  CommercialPortfolio,
  PortfolioApplication,
  PortfolioDetail,
  PortfolioFilterOption,
  PortfolioQuery,
  PortfolioScope,
  isLegacyPortfolio,
  readCommercialPortfolio,
  readFullPortfolio,
  readPortfolioDetail,
  readPortfolioHistory
} from './commercial-portfolio.model';

/**
 * `unsupported` means the endpoint itself is absent from the deployed backend (HTTP 404 or 501 on a collection
 * read); `legacy` is a pre-v1.3 WEB-1669 dashboard response; `null` is a malformed or inconsistent success.
 * Every other failure (401, 403, 400, 5xx, network) is propagated as an error and never triggers a fallback.
 */
export type PortfolioListResult = CommercialPortfolio | 'unsupported' | 'legacy' | null;

/** Frontend view-model boundary. Each list result declares the scope of its paginated rows. */
export interface CommercialPortfolioSource {
  list(query: PortfolioQuery, scope: PortfolioScope): Observable<PortfolioListResult>;
  /** History (full portfolio) or origination board (overdue scope) of the selected application. */
  detail(row: PortfolioApplication, scope: PortfolioScope): Observable<PortfolioDetail | null>;
  /** Authorized staff for the executive filter, or null when they cannot be read. */
  executives(officeId: number | null): Observable<PortfolioFilterOption[] | null>;
}

export const COMMERCIAL_PORTFOLIO_SOURCE = new InjectionToken<CommercialPortfolioSource>('CommercialPortfolioSource', {
  providedIn: 'root',
  factory: () => {
    const loans = inject(LoansService);
    const http = inject(HttpClient);
    return {
      list: (query, scope) => {
        if (scope === 'portfolio') {
          return loans
            .getCreditCommercialPortfolio(
              {
                q: query.search,
                officeId: query.officeId,
                executiveId: query.executiveId,
                productId: query.productId,
                customerProfile: query.customerProfile,
                stage: query.stage,
                aging: query.aging,
                sortOrder: query.agingOrder,
                offset: query.offset,
                limit: query.limit
              },
              requestContext()
            )
            .pipe(
              map((response): PortfolioListResult => readFullPortfolio(response, query)),
              endpointAbsence()
            );
        }
        const { officeId, productId, customerProfile, offset, limit } = query;
        const params = { officeId, productId, customerProfile, offset, limit };
        return loans.getCreditOriginationDashboard(params, requestContext()).pipe(
          map((response): PortfolioListResult =>
            isLegacyPortfolio(response, params) ? 'legacy' : readCommercialPortfolio(response, params)
          ),
          endpointAbsence()
        );
      },
      detail: (row, scope) => {
        if (scope === 'portfolio') {
          const request = row.creditApplicationId
            ? loans.getCreditApplicationHistory(row.creditApplicationId, requestContext())
            : loans.getCreditProspectHistory(row.applicationId!, requestContext());
          return request.pipe(map((response) => readPortfolioHistory(response, row)));
        }
        const request = row.creditApplicationId
          ? loans.getCreditOriginationBoard(row.creditApplicationId, requestContext())
          : loans.getCreditProspectOriginationBoard(row.applicationId!, requestContext());
        return request.pipe(map((response) => readPortfolioDetail(response, row)));
      },
      executives: (officeId) =>
        // Fineract limits the staff list to the user's office hierarchy; inactive staff can still be assigned.
        http
          .get<unknown>('/staff', {
            params: officeId ? { officeId, status: 'all' } : { status: 'all' },
            context: requestContext()
          })
          .pipe(
            map((rows: unknown) =>
              Array.isArray(rows)
                ? rows
                    .flatMap((row) =>
                      isRecord(row) &&
                      isPositiveId(row.id) &&
                      typeof row.displayName === 'string' &&
                      row.displayName.trim()
                        ? [{ id: row.id, name: row.displayName.trim() }]
                        : []
                    )
                    .sort((left, right) => left.name.localeCompare(right.name))
                : null
            ),
            catchError(() => of(null))
          )
    } satisfies CommercialPortfolioSource;
  }
});

function endpointAbsence<T>() {
  return catchError<T, Observable<T | 'unsupported'>>((error: unknown) =>
    error instanceof HttpErrorResponse && (error.status === 404 || error.status === 501)
      ? of('unsupported' as const)
      : throwError(() => error)
  );
}

function requestContext(): HttpContext {
  return new HttpContext()
    .set(HANDLE_HTTP_ERROR_LOCALLY, true)
    .set(HANDLE_SESSION_EXPIRY, true)
    .set(BYPASS_HTTP_CACHE, true);
}
