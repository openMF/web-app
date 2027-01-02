/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpBackend, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, Subject, catchError, map, of, takeUntil, tap, throwError } from 'rxjs';
import { environment } from 'environments/environment';
import {
  KycReadinessResult,
  BureauResponseDTO,
  AuditEntryDTO,
  SubmissionRecord,
  SubmissionRunResponse,
  DisputeCase,
  PagedResult,
  AuditParams,
  CBILD_CREDENTIALS_KEY,
  CBILD_USERNAME_KEY,
  CBILD_LEGACY_ROLE_KEY
} from './credit-bureau.models';

/**
 * Builds an HTTP Basic token, encoding the credential as UTF-8 first.
 * `btoa` only accepts Latin-1, so non-ASCII passwords would otherwise throw.
 */
function basicToken(username: string, password: string): string {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let binary = '';
  bytes.forEach((byte: number) => (binary += String.fromCharCode(byte)));
  return btoa(binary);
}

const LOOPBACK_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '[::1]'
]);

/**
 * Allows HTTPS everywhere and plain HTTP only for exact loopback hosts used in local development.
 * Rejects lookalikes such as http://localhost.example.com.
 */
function isAllowedPluginUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:') {
      return true;
    }
    return parsed.protocol === 'http:' && LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * CB-ILD — Credit Bureau Information Lifecycle Dashboard
 * MSOC 2026 — Mifos Initiative
 *
 * Angular service connecting openMF/web-app to the CB-ILD Spring Boot backend.
 * Backend runs on port 8084 (configured via environment.pluginBaseUrl).
 *
 * Uses HttpBackend to bypass Fineract interceptors — CB-ILD authenticates against
 * its own Spring Security Basic Auth users rather than the Fineract session.
 * Credentials are provided by the user at sign-in, verified against the backend,
 * and held strictly in memory until sign-out, page reload, or Fineract logout.
 *
 * RFC tax ID is never logged, stored, or displayed in the frontend.
 *
 * @see https://github.com/openMF/mifos-x-credit-bureau-plugin/tree/main/cb-ild
 */
@Injectable({ providedIn: 'root' })
export class CreditBureauService {
  private httpBackend = inject(HttpBackend);
  private externalHttp = new HttpClient(this.httpBackend);
  private baseUrl = environment.pluginBaseUrl;

  private readonly credentials = signal<string | null>(null);
  private readonly cbildUsername = signal<string | null>(null);
  private readonly sessionExpiredSignal = signal(false);
  private readonly sessionEndedSubject = new Subject<void>();
  private sessionGeneration = 0;

  /** Emits whenever the CB-ILD session ends (explicit sign-out, 401, or Fineract logout). */
  readonly sessionEnded$: Observable<void> = this.sessionEndedSubject.asObservable();

  /** Whether this tab holds an in-memory verified CB-ILD credential. */
  readonly isSignedIn = computed(() => !!this.credentials());

  /** Whether the previous CB-ILD session ended automatically due to a 401 response. */
  readonly sessionExpired = this.sessionExpiredSignal.asReadonly();

  /** The signed-in CB-ILD username, for display. */
  readonly username = this.cbildUsername.asReadonly();

  /**
   * Verifies a CB-ILD credential against the backend and keeps it in memory only if accepted.
   *
   * CB-ILD runs stateless Spring Security Basic Auth with @PreAuthorize role checks and does not
   * expose a dedicated `/me` endpoint. On `/api/submissions/history`, authentication runs before
   * method security, so:
   * - 200 confirms valid credentials with submissions access (CREDIT_ANALYST / COMPLIANCE)
   * - 403 confirms valid credentials without submissions access (KYC_OFFICER)
   * - 401 and all other errors reject sign-in without persisting credentials
   */
  signIn(username: string, password: string): Observable<void> {
    if (!isAllowedPluginUrl(this.baseUrl)) {
      return throwError(() => this.insecureUrlError());
    }
    const generation = this.sessionGeneration;
    const token = basicToken(username, password);
    const headers = new HttpHeaders({
      Authorization: `Basic ${token}`,
      'Content-Type': 'application/json'
    });
    const params = new HttpParams().set('page', '0').set('size', '1');

    return this.externalHttp
      .get<PagedResult<SubmissionRecord>>(`${this.baseUrl}/api/submissions/history`, { headers, params })
      .pipe(
        takeUntil(this.sessionEnded$),
        map((): void => undefined),
        catchError((error: HttpErrorResponse): Observable<void> => {
          if (error.status === 403) {
            return of(undefined);
          }
          return throwError(() => error);
        }),
        tap(() => this.storeSession(username, token, generation))
      );
  }

  /**
   * Drops the in-memory CB-ILD credential, clears any legacy storage keys,
   * invalidates in-flight requests, and notifies mounted CB-ILD views.
   */
  signOut(): void {
    this.endSession(false);
  }

  private endSession(expired: boolean): void {
    this.sessionGeneration++;
    sessionStorage.removeItem(CBILD_CREDENTIALS_KEY);
    sessionStorage.removeItem(CBILD_USERNAME_KEY);
    sessionStorage.removeItem(CBILD_LEGACY_ROLE_KEY);
    this.credentials.set(null);
    this.cbildUsername.set(null);
    this.sessionExpiredSignal.set(expired);
    this.sessionEndedSubject.next();
  }

  getHeaders(): HttpHeaders {
    const token = this.credentials();
    if (!token) {
      return new HttpHeaders({ 'Content-Type': 'application/json' });
    }
    return new HttpHeaders({
      Authorization: `Basic ${token}`,
      'Content-Type': 'application/json'
    });
  }

  getBureauReadiness(clientId: number): Observable<KycReadinessResult> {
    return this.handleAuthErrors(
      this.externalHttp.get<KycReadinessResult>(`${this.baseUrl}/api/clients/${clientId}/bureau-readiness`, {
        headers: this.getHeaders()
      })
    );
  }

  getSubmissionHistory(page = 0, size = 20, clientId?: number): Observable<PagedResult<SubmissionRecord>> {
    let params = new HttpParams().set('page', page.toString()).set('size', size.toString());
    if (clientId !== undefined && clientId !== null) {
      params = params.set('clientId', clientId.toString());
    }
    return this.handleAuthErrors(
      this.externalHttp.get<PagedResult<SubmissionRecord>>(`${this.baseUrl}/api/submissions/history`, {
        headers: this.getHeaders(),
        params
      })
    );
  }

  runSubmissions(clientIds?: number[]): Observable<SubmissionRunResponse> {
    return this.handleAuthErrors(
      this.externalHttp.post<SubmissionRunResponse>(
        `${this.baseUrl}/api/submissions/run`,
        clientIds && clientIds.length > 0 ? { clientIds } : null,
        { headers: this.getHeaders() }
      )
    );
  }

  getRetrySchedule(): Observable<SubmissionRecord[]> {
    return this.handleAuthErrors(
      this.externalHttp.get<SubmissionRecord[]>(`${this.baseUrl}/api/submissions/schedule`, {
        headers: this.getHeaders()
      })
    );
  }

  reportScreening(clientId: number, loanId: number | null, inquiryType: 'HARD' | 'SOFT'): Observable<SubmissionRecord> {
    return this.handleAuthErrors(
      this.externalHttp.post<SubmissionRecord>(
        `${this.baseUrl}/api/submissions/report-screening`,
        { clientId, loanId, inquiryType },
        { headers: this.getHeaders() }
      )
    );
  }

  reportApproval(clientId: number, loanId: number): Observable<SubmissionRecord> {
    return this.handleAuthErrors(
      this.externalHttp.post<SubmissionRecord>(
        `${this.baseUrl}/api/submissions/report-approval`,
        { clientId, loanId },
        { headers: this.getHeaders() }
      )
    );
  }

  getBureauResponse(clientId: number): Observable<BureauResponseDTO> {
    return this.handleAuthErrors(
      this.externalHttp.get<BureauResponseDTO>(`${this.baseUrl}/api/clients/${clientId}/bureau-response`, {
        headers: this.getHeaders()
      })
    );
  }

  createDispute(submissionRecordId: number, disputeDetails: string): Observable<DisputeCase> {
    return this.handleAuthErrors(
      this.externalHttp.post<DisputeCase>(
        `${this.baseUrl}/api/disputes`,
        { submissionRecordId, disputeDetails },
        { headers: this.getHeaders() }
      )
    );
  }

  updateDisputeStatus(disputeId: number, newStatus: string, resolutionNotes?: string): Observable<DisputeCase> {
    return this.handleAuthErrors(
      this.externalHttp.put<DisputeCase>(
        `${this.baseUrl}/api/disputes/${disputeId}/status`,
        { newStatus, ...(resolutionNotes ? { resolutionNotes } : {}) },
        { headers: this.getHeaders() }
      )
    );
  }

  getDispute(disputeId: number): Observable<DisputeCase> {
    return this.handleAuthErrors(
      this.externalHttp.get<DisputeCase>(`${this.baseUrl}/api/disputes/${disputeId}`, {
        headers: this.getHeaders()
      })
    );
  }

  getAuditTrail(clientId: number, params: AuditParams = {}): Observable<PagedResult<AuditEntryDTO>> {
    let httpParams = new HttpParams()
      .set('page', (params.page ?? 0).toString())
      .set('size', (params.size ?? 20).toString());
    if (params.startDate) {
      httpParams = httpParams.set('startDate', params.startDate);
    }
    if (params.endDate) {
      httpParams = httpParams.set('endDate', params.endDate);
    }
    return this.handleAuthErrors(
      this.externalHttp.get<PagedResult<AuditEntryDTO>>(`${this.baseUrl}/api/clients/${clientId}/audit-trail`, {
        headers: this.getHeaders(),
        params: httpParams
      })
    );
  }

  private storeSession(username: string, token: string, generation: number): void {
    if (generation !== this.sessionGeneration) {
      return;
    }
    sessionStorage.removeItem(CBILD_CREDENTIALS_KEY);
    sessionStorage.removeItem(CBILD_USERNAME_KEY);
    sessionStorage.removeItem(CBILD_LEGACY_ROLE_KEY);
    this.credentials.set(token);
    this.cbildUsername.set(username);
    this.sessionExpiredSignal.set(false);
  }

  private handleAuthErrors<T>(request$: Observable<T>): Observable<T> {
    if (!isAllowedPluginUrl(this.baseUrl)) {
      return throwError(() => this.insecureUrlError());
    }
    const generation = this.sessionGeneration;
    return request$.pipe(
      takeUntil(this.sessionEnded$),
      catchError((error: HttpErrorResponse) => {
        if (error.status === 401 && generation === this.sessionGeneration) {
          this.endSession(true);
        }
        return throwError(() => error);
      })
    );
  }

  private insecureUrlError(): HttpErrorResponse {
    return new HttpErrorResponse({
      status: 400,
      statusText: 'Insecure Plugin URL',
      error: {
        message: 'CB-ILD: pluginBaseUrl must use HTTPS (plain HTTP is only allowed for loopback hosts).'
      }
    });
  }
}
