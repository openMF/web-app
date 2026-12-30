/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpContext, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, OperatorFunction, catchError, map, of, pipe, throwError, timeout } from 'rxjs';

import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';
import { parseExactJson } from 'app/products/saving-products/product-editor/interest-rate.model';
import {
  AuthorizationDecision,
  AuthorizationDetail,
  AuthorizationLine,
  AuthorizationQuery,
  AuthorizationRequest,
  BatchDetail,
  BatchProgress,
  BatchQuery,
  DaySummary,
  Page,
  PageQuery,
  ProcessingRun,
  ProcessingStatus,
  TreasuryEvent
} from './treasury.models';

/** Read as text, because a JavaScript number cannot hold every amount the ledger can. */
const DECIMAL_FIELDS = [
  'amount',
  'totalAmount',
  'authorizedAmount',
  'evaluated',
  'warning',
  'maximum',
  'ceiling'
];
const READ_TIMEOUT_MS = 25_000;
const DECISION_TIMEOUT_MS = 60_000;

/** Treasury API of the savings plugin. Screens show their own errors; an expired session is still renewed or ended. */
@Injectable({ providedIn: 'root' })
export class TreasuryService {
  private readonly http = inject(HttpClient);
  private readonly authorizations = '/v2/treasury/authorizations';
  private readonly exceptions = '/v2/treasury/exceptions';
  private readonly processing = '/v2/treasury/processing';

  getAuthorizations(query: AuthorizationQuery, page: PageQuery): Observable<Page<AuthorizationRequest>> {
    return this.read(this.authorizations, { ...query, ...page });
  }

  getAuthorization(id: number): Observable<AuthorizationDetail> {
    return this.read(`${this.authorizations}/${id}`);
  }

  getTransactions(id: number, page: PageQuery): Observable<Page<AuthorizationLine>> {
    return this.read(`${this.authorizations}/${id}/transactions`, { ...page });
  }

  /** Oldest first, `limit` events after the event `afterId`. */
  getHistory(id: number, limit: number, afterId?: number): Observable<TreasuryEvent[]> {
    return this.read(`${this.authorizations}/${id}/history`, { afterId, limit });
  }

  /** Signs as checker. A batch over its limits then waits for an executive. Nothing is sent to a bank. */
  approve(id: number, decision: AuthorizationDecision): Observable<AuthorizationDetail> {
    return this.decide(this.authorizations, id, 'approve', decision);
  }

  reject(id: number, decision: AuthorizationDecision): Observable<AuthorizationDetail> {
    return this.decide(this.authorizations, id, 'reject', decision);
  }

  /** Requests that a checker referred to an executive, whatever became of them. */
  getExceptions(query: AuthorizationQuery, page: PageQuery): Observable<Page<AuthorizationRequest>> {
    return this.read(this.exceptions, { ...query, ...page });
  }

  /** Lets this one batch exceed its limits. No limit changes, and nothing is sent to a bank. */
  approveException(id: number, decision: AuthorizationDecision): Observable<AuthorizationDetail> {
    return this.decide(this.exceptions, id, 'approve', decision);
  }

  rejectException(id: number, decision: AuthorizationDecision): Observable<AuthorizationDetail> {
    return this.decide(this.exceptions, id, 'reject', decision);
  }

  /** Every endpoint under `processing` is for head office users only. */
  getProcessingStatus(): Observable<ProcessingStatus> {
    return this.read(`${this.processing}/status`);
  }

  getBatches(query: BatchQuery, page: PageQuery): Observable<Page<BatchProgress>> {
    return this.read(`${this.processing}/batches`, { ...query, ...page });
  }

  getBatch(id: number): Observable<BatchDetail> {
    return this.read(`${this.processing}/batches/${id}`);
  }

  getRuns(limit: number): Observable<Page<ProcessingRun>> {
    return this.read(`${this.processing}/runs`, { limit });
  }

  /** Summary of the last business date whose end of day ran, or `null` before the first one. */
  getLatestDay(): Observable<DaySummary | null> {
    return this.read<Page<DaySummary>>(`${this.processing}/days`, { limit: 1 }).pipe(
      map((page) => page.pageItems[0] ?? null)
    );
  }

  /** Codes of the tenant's currencies; `null` when this user may not read them. */
  getCurrencyCodes(): Observable<string[] | null> {
    return this.read<{ selectedCurrencyOptions: { code: string }[] }>('/currencies', {
      fields: 'selectedCurrencyOptions'
    }).pipe(
      map((currencies) => currencies.selectedCurrencyOptions.map(({ code }) => code)),
      catchError(() => of(null))
    );
  }

  /** Offices this user can see; `null` when this user may not read them. */
  getOffices(): Observable<{ id: number; name: string }[] | null> {
    return this.read<{ id: number; name: string }[]>('/offices', { orderBy: 'name', sortOrder: 'ASC' }).pipe(
      catchError(() => of(null))
    );
  }

  private decide(
    collection: string,
    id: number,
    action: 'approve' | 'reject',
    { contentHash, reason, idempotencyKey }: AuthorizationDecision
  ): Observable<AuthorizationDetail> {
    return this.http
      .post(
        `${collection}/${id}/${action}`,
        { contentHash, reason, idempotencyKey },
        { context: context(), responseType: 'text' }
      )
      .pipe(answer<AuthorizationDetail>(DECISION_TIMEOUT_MS));
  }

  private read<T>(url: string, query: object = {}): Observable<T> {
    const params = Object.entries(query)
      .filter(
        ([
          ,
          value
        ]) => value !== undefined && value !== null && value !== ''
      )
      .reduce(
        (all, [
            name,
            value
          ]) => all.set(name, String(value)),
        new HttpParams()
      );
    return this.http.get(url, { params, context: context(), responseType: 'text' }).pipe(answer<T>(READ_TIMEOUT_MS));
  }
}

function context(): HttpContext {
  return new HttpContext()
    .set(BYPASS_HTTP_CACHE, true)
    .set(HANDLE_HTTP_ERROR_LOCALLY, true)
    .set(HANDLE_SESSION_EXPIRY, true);
}

function answer<T>(milliseconds: number): OperatorFunction<string, T> {
  return pipe(
    timeout(milliseconds),
    map((text) => parseExactJson<T>(text, DECIMAL_FIELDS)),
    catchError((error: unknown) => throwError(() => withParsedBody(error)))
  );
}

/** Asking for text also leaves the body of an error as text. */
function withParsedBody(error: unknown): unknown {
  if (!(error instanceof HttpErrorResponse) || typeof error.error !== 'string') {
    return error;
  }
  try {
    return new HttpErrorResponse({
      error: JSON.parse(error.error),
      headers: error.headers,
      status: error.status,
      statusText: error.statusText,
      url: error.url ?? undefined
    });
  } catch {
    return error;
  }
}
