/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpContext, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import {
  Observable,
  OperatorFunction,
  catchError,
  map,
  of,
  pipe,
  shareReplay,
  switchMap,
  throwError,
  timeout
} from 'rxjs';

import { currentSessionEpoch } from 'app/core/authentication/session-epoch';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';
import { parseExactJson, serializeExactJson } from 'app/products/saving-products/product-editor/interest-rate.model';
import { AuditEntry, AuditOptions, AuditQuery } from './audit/treasury-audit.models';
import {
  CONFIGURATION_DECIMALS,
  ConfigurationVersion,
  TreasuryConfiguration
} from './configuration/treasury-policy.models';
import { IssueQuery, ProcessingIssue, RunQuery } from './processing/processing.models';
import {
  Movement,
  MovementDetail,
  MovementQuery,
  ReconciliationSummary,
  ReviewedVersion,
  StatementDecision,
  StatementDetail,
  StatementQuery,
  StatementRecord
} from './reconciliation/reconciliation.models';
import { reportFile, withReadBody } from './reports/report-file';
import {
  DayReport,
  ReportFile,
  ReportOptions,
  ReportQuery,
  ReportSummary,
  ReportTransaction
} from './reports/treasury-report.models';
import {
  AuthorizationDecision,
  AuthorizationDetail,
  AuthorizationLine,
  AuthorizationQuery,
  AuthorizationRequest,
  BatchDetail,
  BatchOutcome,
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
const DECIMAL_FIELDS: readonly string[] = [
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
/** The backend writes the whole file before it answers. */
const EXPORT_TIMEOUT_MS = 180_000;

/** Treasury API of the savings plugin. Screens show their own errors; an expired session is still renewed or ended. */
@Injectable({ providedIn: 'root' })
export class TreasuryService {
  private readonly http = inject(HttpClient);
  private readonly authorizations = '/v2/treasury/authorizations';
  private readonly reconciliation = '/v2/treasury/reconciliation';
  private readonly reports = '/v2/treasury/reports';
  private readonly audit = '/v2/treasury/audit';
  private readonly exceptions = '/v2/treasury/exceptions';
  private readonly processing = '/v2/treasury/processing';
  private readonly versions = '/v2/treasury/configuration/versions';
  private readonly userNames = new Map<string, Observable<string | null>>();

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

  /** Every version of the configuration, the newest first. */
  getConfigurationVersions(): Observable<ConfigurationVersion[]> {
    return this.read(this.versions, {}, CONFIGURATION_DECIMALS);
  }

  /** Proposes a complete replacement of version `baseVersion`. Another user has to approve it. */
  proposeConfiguration(baseVersion: number, configuration: TreasuryConfiguration): Observable<ConfigurationVersion> {
    return this.http
      .post(this.versions, serializeExactJson(configuration, CONFIGURATION_DECIMALS), {
        params: new HttpParams().set('baseVersion', baseVersion),
        headers: new HttpHeaders({ 'Content-Type': 'application/json' }),
        context: context(),
        responseType: 'text'
      })
      .pipe(answer<ConfigurationVersion>(DECISION_TIMEOUT_MS, CONFIGURATION_DECIMALS));
  }

  decideConfiguration(version: number, approve: boolean, reason: string | null): Observable<ConfigurationVersion> {
    return this.http
      .post(
        `${this.versions}/${version}/${approve ? 'approve' : 'reject'}`,
        { reason },
        { context: context(), responseType: 'text' }
      )
      .pipe(answer<ConfigurationVersion>(DECISION_TIMEOUT_MS, CONFIGURATION_DECIMALS));
  }

  /** Name of a person that the configuration knows by ID only; `null` when it cannot be read. */
  getUserName(id: number): Observable<string | null> {
    // Another sign-in may belong to another tenant, where the same number is another person.
    const key = `${currentSessionEpoch()}:${id}`;
    let name = this.userNames.get(key);
    if (!name) {
      name = this.read<{ username: string; firstname?: string; lastname?: string }>(`/users/${id}`, {
        fields: 'username,firstname,lastname'
      }).pipe(
        map(
          ({ username, firstname, lastname }) =>
            [
              firstname,
              lastname
            ]
              .filter(Boolean)
              .join(' ') || username
        ),
        catchError(() => {
          this.userNames.delete(key);
          return of(null);
        }),
        shareReplay(1)
      );
      this.userNames.set(key, name);
    }
    return name;
  }

  /** Decimal places by currency; empty when this user may not read the currencies. */
  getCurrencyDigits(): Observable<Record<string, number>> {
    return this.read<{ selectedCurrencyOptions: { code: string; decimalPlaces: number }[] }>('/currencies', {
      fields: 'selectedCurrencyOptions'
    }).pipe(
      map(({ selectedCurrencyOptions }) =>
        Object.fromEntries(
          selectedCurrencyOptions.map(({ code, decimalPlaces }) => [
            code,
            decimalPlaces
          ])
        )
      ),
      catchError(() => of({}))
    );
  }

  getProcessingRuns(query: RunQuery, page: PageQuery): Observable<Page<ProcessingRun>> {
    return this.read(`${this.processing}/runs`, { ...query, ...page });
  }

  getRun(id: number): Observable<ProcessingRun> {
    return this.read(`${this.processing}/runs/${id}`);
  }

  getRunOutcomes(id: number, { offset, limit }: PageQuery): Observable<Page<BatchOutcome>> {
    return this.read(`${this.processing}/runs/${id}/outcomes`, { offset, limit });
  }

  getIssues(query: IssueQuery, page: PageQuery): Observable<Page<ProcessingIssue>> {
    return this.read(`${this.processing}/issues`, { ...query, ...page });
  }

  retryIssue(id: number, decision: ReviewedVersion): Observable<ProcessingIssue> {
    return this.post(`${this.processing}/issues/${id}/retry`, decision);
  }

  closeIssue(id: number, decision: ReviewedVersion & { resolution: 'REVIEWED' }): Observable<ProcessingIssue> {
    return this.post(`${this.processing}/issues/${id}/close`, decision);
  }

  getReconciliationSummary(businessDate?: string): Observable<ReconciliationSummary> {
    return this.read(`${this.reconciliation}/summary`, { businessDate });
  }

  getStatements(query: StatementQuery, page: PageQuery): Observable<Page<StatementRecord>> {
    return this.read(`${this.reconciliation}/records`, { ...query, ...page });
  }

  getStatement(id: number): Observable<StatementDetail> {
    return this.read(`${this.reconciliation}/records/${id}`);
  }

  decideStatement(
    id: number,
    { action, ...decision }: StatementDecision & ReviewedVersion
  ): Observable<StatementDetail> {
    return this.post(`${this.reconciliation}/records/${id}/${action}`, decision);
  }

  getMovements(query: MovementQuery, page: PageQuery): Observable<Page<Movement>> {
    return this.read(`${this.reconciliation}/transactions`, { ...query, ...page });
  }

  getMovement(id: number): Observable<MovementDetail> {
    return this.read(`${this.reconciliation}/transactions/${id}`);
  }

  decideMovement(id: number, action: 'discrepancy' | 'resolve', decision: ReviewedVersion): Observable<MovementDetail> {
    return this.post(`${this.reconciliation}/transactions/${id}/${action}`, decision);
  }

  getReconciliationHistory(
    kind: 'records' | 'transactions',
    id: number,
    limit: number,
    afterId?: number
  ): Observable<TreasuryEvent[]> {
    const path = kind === 'records' ? this.reconciliation : '/v2/treasury';
    return this.read(`${path}/${kind}/${id}/history`, { limit, afterId });
  }

  /** Values of the report filters, limits, and what this user may see and take out. */
  getReportOptions(): Observable<ReportOptions> {
    return this.read(`${this.reports}/filters`);
  }

  getReportSummary(query: ReportQuery): Observable<ReportSummary> {
    return this.read(`${this.reports}/summary`, query);
  }

  getReportTransactions(query: ReportQuery, page: PageQuery): Observable<Page<ReportTransaction>> {
    return this.read(`${this.reports}/transactions`, { ...query, ...page });
  }

  /** How a business date stands now. Reading it closes nothing. For head office users only. */
  getDayReport(businessDate: string): Observable<DayReport> {
    return this.read(`${this.reports}/days/${encodeURIComponent(businessDate)}`);
  }

  /** The spreadsheet of the backend with every transaction of the report. Each one leaves an audit event. */
  exportReport(query: ReportQuery, fallbackName: string): Observable<ReportFile> {
    return this.http
      .get(`${this.reports}/export`, {
        params: parameters(query),
        context: context(),
        observe: 'response',
        responseType: 'blob'
      })
      .pipe(
        timeout(EXPORT_TIMEOUT_MS),
        map((response) => reportFile(response, fallbackName)),
        catchError((error: unknown) => withReadBody(error).pipe(switchMap((read) => throwError(() => read))))
      );
  }

  getAuditOptions({ fromDate, toDate }: AuditQuery): Observable<AuditOptions> {
    return this.read(`${this.audit}/filters`, { fromDate, toDate });
  }

  getAuditEntries(query: AuditQuery, page: PageQuery): Observable<Page<AuditEntry>> {
    return this.read(this.audit, { ...query, ...page });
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

  private post<T>(url: string, payload: object): Observable<T> {
    return this.http
      .post(url, payload, { context: context(), responseType: 'text' })
      .pipe(answer<T>(DECISION_TIMEOUT_MS));
  }

  private read<T>(url: string, query: object = {}, decimals = DECIMAL_FIELDS): Observable<T> {
    return this.http
      .get(url, { params: parameters(query), context: context(), responseType: 'text' })
      .pipe(answer<T>(READ_TIMEOUT_MS, decimals));
  }
}

function parameters(query: object): HttpParams {
  return Object.entries(query)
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
}

function context(): HttpContext {
  return new HttpContext()
    .set(BYPASS_HTTP_CACHE, true)
    .set(HANDLE_HTTP_ERROR_LOCALLY, true)
    .set(HANDLE_SESSION_EXPIRY, true);
}

function answer<T>(milliseconds: number, decimals = DECIMAL_FIELDS): OperatorFunction<string, T> {
  return pipe(
    timeout(milliseconds),
    map((text) => parseExactJson<T>(text, decimals)),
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
