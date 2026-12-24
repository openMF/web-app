/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { parseTransferResponse } from '../account-transfers/account-transfer.service';
import {
  TransactionHistoryContext,
  TransactionHistoryDenominations,
  TransactionHistoryDetail,
  TransactionHistoryFilters,
  TransactionHistoryReceipt,
  TransactionHistoryReport,
  TransactionHistorySearch
} from './transaction-history.models';

@Injectable({ providedIn: 'root' })
export class TransactionHistoryService {
  private readonly http = inject(HttpClient);
  private readonly path = '/v2/base-teller/transaction-history';

  getContext(): Observable<TransactionHistoryContext> {
    return this.http.get<TransactionHistoryContext>(`${this.path}/context`);
  }

  search(
    filters: TransactionHistoryFilters = {},
    options?: { localErrors?: boolean }
  ): Observable<TransactionHistorySearch> {
    return this.http.get<TransactionHistorySearch>(this.path, {
      params: this.params(filters, true),
      ...(options?.localErrors ? { context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true) } : {})
    });
  }

  getDetail(historyId: string, options?: { localErrors?: boolean }): Observable<TransactionHistoryDetail> {
    const context = options?.localErrors ? new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true) : undefined;
    return this.http.get<TransactionHistoryDetail>(`${this.path}/${encodeURIComponent(historyId)}`, { context });
  }

  getDenominations(
    historyId: string,
    options?: { localErrors?: boolean }
  ): Observable<TransactionHistoryDenominations> {
    const context = options?.localErrors ? new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true) : undefined;
    return this.http.get<TransactionHistoryDenominations>(
      `${this.path}/${encodeURIComponent(historyId)}/denominations`,
      { context }
    );
  }

  /**
   * Receipt amounts are read as exact decimal text (as the source workflows do) so large values are never rounded by
   * `JSON.parse`. Failures are reported by the screen itself, with a message for each failure kind.
   */
  getReceipt(historyId: string): Observable<TransactionHistoryReceipt> {
    return this.http
      .get(`${this.path}/${encodeURIComponent(historyId)}/receipt`, {
        responseType: 'text',
        context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
      })
      .pipe(map((body) => parseTransferResponse<TransactionHistoryReceipt>(body)));
  }

  getReport(filters: TransactionHistoryFilters = {}): Observable<TransactionHistoryReport> {
    return this.http.get<TransactionHistoryReport>(`${this.path}/report`, { params: this.params(filters, false) });
  }

  private params(filters: TransactionHistoryFilters, paged: boolean): HttpParams {
    let params = new HttpParams();
    const values: Record<string, string | number | undefined> = {
      fromDate: filters.fromDate,
      toDate: filters.toDate,
      tellerId: filters.tellerId,
      currencyCode: filters.currencyCode,
      status: filters.status,
      type: filters.type,
      operation: filters.operation,
      concept: filters.concept,
      reference: filters.reference?.trim() || undefined,
      sort: filters.sort,
      order: filters.order
    };
    if (paged) {
      values['offset'] = filters.offset;
      values['limit'] = filters.limit;
    }
    Object.entries(values).forEach(
      ([
        name,
        value
      ]) => {
        if (value !== undefined && value !== null && value !== '') {
          params = params.set(name, String(value));
        }
      }
    );
    return params;
  }
}
