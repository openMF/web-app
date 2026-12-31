/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable, Injector, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';

/** rxjs Imports */
import { defer, EMPTY, expand, map, Observable, reduce, tap } from 'rxjs';
import type { EnrollmentDashboard, EnrollmentFileIndex } from './enrollment-dashboard.models';
import type { MakerCheckerRecord } from './checker-inbox-and-tasks-tabs/checker-inbox/checker-inbox-audit';
import { parseExactJson } from 'app/products/saving-products/product-editor/interest-rate.model';
import { CheckerInboxCountService } from './checker-inbox-count.service';

/**
 * `/makercheckers` and `/audits/{id}` return the `AuditData` DTO straight from the
 * resource, so Jackson serialises its `ZonedDateTime` as epoch seconds
 * (`1789064261.492617`). The `/audits` list goes through Gson's `JodaDateTimeAdapter`
 * and sends epoch milliseconds. The date pipes read a bare number as milliseconds, so
 * the seconds form renders as a 1970 date.
 *
 * Converted here, where the endpoint fixes the unit, rather than in the shared pipe:
 * a millisecond value from before September 2001 is numerically indistinguishable from
 * a seconds value, so no magnitude check further down can tell them apart.
 */
function madeOnDateToMillis(record: any): any {
  if (typeof record?.madeOnDate !== 'number') {
    return record;
  }
  return { ...record, madeOnDate: Math.round(record.madeOnDate * 1000) };
}

/** Maker-checker reads decide what a checker may approve, so they always reach Fineract. */
function freshMakerCheckerRead(): HttpContext {
  return new HttpContext().set(BYPASS_HTTP_CACHE, true);
}

/** `/makercheckers` answered with something other than a list of requests. */
export class InvalidMakerCheckerResponse extends Error {
  constructor() {
    super('Invalid maker-checker response');
    this.name = 'InvalidMakerCheckerResponse';
  }
}

/** Why a maker-checker list read failed: denied by Fineract, unreadable, or not completed. */
export type MakerCheckerReadFailure = 'load' | 'forbidden' | 'invalid';

/** Classifies an error from {@link TasksService.getMakerCheckerData}. */
export function makerCheckerReadFailure(error: unknown): MakerCheckerReadFailure {
  if (error instanceof InvalidMakerCheckerResponse) return 'invalid';
  return (error as { status?: unknown } | null)?.status === 403 ? 'forbidden' : 'load';
}

/**
 * Validates a `/makercheckers` response and converts its dates.
 * @throws {InvalidMakerCheckerResponse} when the response is not a list.
 */
export function toMakerCheckerRecords(response: unknown): MakerCheckerRecord[] {
  if (!Array.isArray(response)) throw new InvalidMakerCheckerResponse();
  return response.map(madeOnDateToMillis);
}

/**
 * Returns true when a loan or savings account status is pending approval (100) or approved/awaiting disbursal (200).
 * Used to filter Fineract responses client-side where the API lacks a multi-status or status query filter.
 */
export function isPendingOrApprovedAccountStatus(status?: {
  id?: number;
  submittedAndPendingApproval?: boolean;
  approved?: boolean;
}): boolean {
  return status?.id === 100 || status?.id === 200 || Boolean(status?.submittedAndPendingApproval || status?.approved);
}

const TASK_QUEUE_PAGE_SIZE = 1000;

interface PagedTaskResponse<T = any> {
  totalFilteredRecords?: number;
  pageItems?: T[];
}

export interface CheckerSearchTemplate {
  appUsers?: { id: number; username: string }[];
  actionNames?: string[];
  entityNames?: string[];
}

export interface EnrollmentCasesSearchParams {
  view: 'enrollment';
  clientId?: number | string;
  offset?: number;
  limit?: number;
}

export interface EnrollmentCasesResponse {
  totalFilteredRecords?: number;
  pageItems?: EnrollmentCase[];
}

export interface EnrollmentCase {
  clientId?: number | string;
  clientName?: string;
  officeId?: number | string;
  clientLifecycleStatus?: string | { code?: string; value?: string; id?: number | string };
  enrollmentStages?: EnrollmentStage[];
  kycEvidence?: KycEvidence | null;
  enrollmentDashboard?: EnrollmentDashboard | null;
}

export interface EnrollmentStage {
  name?: string;
  status?: string | { code?: string; value?: string; id?: number | string };
  startedAt?: string | number[] | null;
  completedAt?: string | number[] | null;
  source?: string;
  aging?: Aging | null;
}

export interface Aging {
  days?: number;
  trafficLight?: string;
  source?: string;
}

export interface KycEvidence {
  /** Source-qualified fields returned by savings-plugin KycEvidenceData. */
  verificationId?: number;
  verificationCreatedAt?: string;
  verificationLastModifiedAt?: string;
  providerDecisionCreatedAt?: string;
  faceMatchEvidencePresent?: boolean;
  faceMatchEvidenceSucceeded?: boolean;
  idVerificationEvidencePresent?: boolean;
  idVerificationEvidenceSucceeded?: boolean;
  amlScreeningEvidencePresent?: boolean;
  amlScreeningEvidenceSucceeded?: boolean;
  verificationSessionId?: string | number;
  sessionId?: string | number;
  providerDecisionStatus?: string;
  providerKycDecision?: string;
  derivedKycStatus?: string;
  faceMatchStatus?: string;
  faceMatch?: { status?: string; decision?: string };
  idVerificationStatus?: string;
  idVerification?: { status?: string; decision?: string };
  amlScreeningStatus?: string;
  amlScreening?: { status?: string; decision?: string };
  faceMatchEvidenceStatus?: string;
  idVerificationEvidenceStatus?: string;
  amlScreeningEvidenceStatus?: string;
}

export interface PendingProspectsSearchParams {
  officeId?: number | string;
  q?: string;
  registrationStatus?: string;
  createdFrom?: string;
  createdTo?: string;
  offset?: number;
  limit?: number;
  orderBy?: string;
  sortOrder?: string;
}

export interface PendingProspectsResponse {
  totalFilteredRecords?: number;
  pageItems?: PendingProspect[];
}

export interface PendingProspect {
  prospectId?: number | string;
  externalRef?: string | null;
  displayName?: string | null;
  officeId?: number | string | null;
  clientId?: number | string | null;
  registrationStatus?: string | null;
  createdAt?: string | number[] | null;
  submittedAt?: string | number[] | null;
  lastUpdatedAt?: string | number[] | null;
  currentStage?: string | null;
  lastCompletedStage?: string | null;
  stoppedAtStage?: string | null;
  pendingCreditCount?: number | null;
}

export class InvalidPendingProspectsResponse extends Error {}

const PROSPECTS_PATH = '/v2/prospects';
const ENROLLMENT_CASES_PATH = '/v2/onboarding/cases';
const UNCACHED_READ = { 'Cache-Control': 'no-cache, no-store' };

function isProspectId(id: unknown): boolean {
  return typeof id === 'number' ? Number.isSafeInteger(id) && id > 0 : typeof id === 'string' && /^[1-9]\d*$/.test(id);
}

function isPendingProspect(row: PendingProspect | null): boolean {
  return (
    !!row &&
    isProspectId(row.prospectId) &&
    (row.officeId == null || isProspectId(row.officeId)) &&
    (row.clientId == null || isProspectId(row.clientId)) &&
    [
      row.externalRef,
      row.displayName,
      row.registrationStatus,
      row.currentStage,
      row.lastCompletedStage,
      row.stoppedAtStage
    ].every((field) => field == null || typeof field === 'string') &&
    [
      row.createdAt,
      row.submittedAt,
      row.lastUpdatedAt
    ].every(
      (date) =>
        date == null ||
        (typeof date === 'string' && Number.isFinite(Date.parse(date))) ||
        (Array.isArray(date) && date.length === 3 && date.every(Number.isInteger))
    ) &&
    (row.pendingCreditCount == null || (Number.isSafeInteger(row.pendingCreditCount) && row.pendingCreditCount >= 0))
  );
}

/**
 * Tasks Service
 */
@Injectable({
  providedIn: 'root'
})
export class TasksService {
  private http = inject(HttpClient);
  private injector = inject(Injector);

  // Other task queues do not depend on authenticated maker-checker state.
  private get checkerCount(): CheckerInboxCountService {
    return this.injector.get(CheckerInboxCountService);
  }

  private buildHttpParams(paramsData?: any): HttpParams {
    let httpParams = new HttpParams();
    if (paramsData) {
      const propNames = Object.getOwnPropertyNames(paramsData);
      for (let i = 0; i < propNames.length; i++) {
        const propName = propNames[i];
        if (!(paramsData[propName] === '' || paramsData[propName] === undefined || paramsData[propName] === null)) {
          httpParams = httpParams.set(propName, paramsData[propName]);
        }
      }
    }
    return httpParams;
  }

  /**
   * Get Maker Checker Data
   * @param {searchData} SearchData search the maker checker data.
   */
  getMakerCheckerData(searchData?: any): Observable<any> {
    const scope = this.checkerCount.scope();
    const params = this.buildHttpParams(searchData);
    const unfiltered = params.keys().length === 0;
    const version = unfiltered ? this.checkerCount.begin(scope) : undefined;
    // Another user's new request, or a decision taken elsewhere, never clears this browser's
    // HTTP cache, so a cached list could hide pending requests or offer processed ones.
    return this.http.get('/makercheckers', { params, context: freshMakerCheckerRead() }).pipe(
      map(toMakerCheckerRecords),
      tap({
        next: (records) => {
          if (unfiltered) this.checkerCount.update(records.length, scope, version);
        },
        error: () => {
          if (unfiltered) this.checkerCount.update(null, scope, version);
        }
      })
    );
  }

  /** Fineract scopes this pending list by the record's checker permission.
   * The endpoint has no audit-ID parameter, so match the exact ID locally.
   */
  getPendingCheckerRecord(record: MakerCheckerRecord, includeJson = false): Observable<MakerCheckerRecord | undefined> {
    return this.getMakerCheckerData({
      actionName: record.actionName,
      entityName: record.entityName,
      resourceId: record.resourceId,
      includeJson: includeJson || undefined
    }).pipe(map((records: MakerCheckerRecord[]) => records.find((row) => row.id === record.id)));
  }

  /**
   * Get Credit Applications Data.
   * @param {any} searchData Credit applications search and paging parameters.
   * @param {boolean} handleErrorsLocally Whether the caller renders the load error.
   */
  getCreditApplications(searchData?: any, handleErrorsLocally = true): Observable<any> {
    return this.http
      .get('/v2/credit-applications', {
        params: this.buildHttpParams(searchData),
        // Queue contents and totals must reflect changes made by this user or another checker.
        context: this.errorContext(handleErrorsLocally).set(BYPASS_HTTP_CACHE, true),
        responseType: 'text'
      })
      .pipe(map((text) => parseExactJson(text, ['amount'])));
  }

  /**
   * Get enrollment status cases.
   * Every caller renders its own error state (e.g. a 404 when the plugin is absent), so the global alert is skipped
   * unless a caller opts back in.
   * @param {EnrollmentCasesSearchParams} searchData Enrollment case search and paging parameters.
   * @param {boolean} handleErrorsLocally Whether the caller handles HTTP errors itself.
   */
  getEnrollmentCases(
    searchData: EnrollmentCasesSearchParams,
    handleErrorsLocally = true
  ): Observable<EnrollmentCasesResponse> {
    const profileRead = searchData.clientId != null && searchData.clientId !== '';
    return this.http.get<EnrollmentCasesResponse>(ENROLLMENT_CASES_PATH, {
      params: this.buildHttpParams(searchData),
      context: this.errorContext(handleErrorsLocally).set(BYPASS_HTTP_CACHE, profileRead),
      headers: profileRead ? UNCACHED_READ : undefined
    });
  }

  /**
   * Get the file index of a client's enrollment. The backend logs every call as an access to the file, so call it only
   * when the user asks to see the index. The caller renders its own error state.
   * @param {string} clientId Client ID
   */
  getEnrollmentFileIndex(clientId: string): Observable<EnrollmentFileIndex> {
    return this.http.get<EnrollmentFileIndex>(`${ENROLLMENT_CASES_PATH}/${encodeURIComponent(clientId)}/file-index`, {
      context: this.errorContext(true).set(BYPASS_HTTP_CACHE, true),
      headers: UNCACHED_READ
    });
  }

  /** Callers that render their own error state skip the global alert (e.g. a 404 when the plugin is absent). */
  private errorContext(handleErrorsLocally: boolean): HttpContext {
    return new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, handleErrorsLocally);
  }

  /**
   * Get pending prospects.
   * @param {PendingProspectsSearchParams} searchData Pending prospects search, paging, and sorting parameters.
   */
  getPendingProspects(searchData?: PendingProspectsSearchParams): Observable<PendingProspectsResponse> {
    const configurableHttp = this.http as HttpClient & { skipErrorHandler?: () => HttpClient };
    const http = configurableHttp.skipErrorHandler ? configurableHttp.skipErrorHandler() : this.http;
    return http.get<PendingProspectsResponse>(PROSPECTS_PATH, { params: this.buildHttpParams(searchData) });
  }

  /** The task tray requires a fresh page with authoritative pagination metadata. */
  getPendingProspectsPage(searchData: PendingProspectsSearchParams): Observable<Required<PendingProspectsResponse>> {
    return this.http
      .get<Required<PendingProspectsResponse>>(PROSPECTS_PATH, {
        params: this.buildHttpParams(searchData),
        context: this.errorContext(true).set(HANDLE_SESSION_EXPIRY, true).set(BYPASS_HTTP_CACHE, true),
        headers: { 'Cache-Control': 'no-cache, no-store' }
      })
      .pipe(
        map((page) => {
          const offset = searchData.offset ?? 0;
          if (
            !page ||
            !Number.isSafeInteger(page.totalFilteredRecords) ||
            page.totalFilteredRecords < 0 ||
            !Array.isArray(page.pageItems) ||
            !page.pageItems.every(isPendingProspect)
          ) {
            throw new InvalidPendingProspectsResponse();
          }

          const remaining = Math.max(0, page.totalFilteredRecords - offset);
          const rowCount = page.pageItems.length;
          if (rowCount > Math.min(remaining, searchData.limit ?? 50) || (rowCount === 0 && remaining > 0)) {
            throw new InvalidPendingProspectsResponse();
          }
          return page;
        })
      );
  }

  /**
   * Financial panel (WEB-1671 BE-01) reads. All are read-only GETs from the plugin. Each caller renders its own error
   * state and reads fresh data, because the panel refreshes within the one-minute synchronization window.
   */
  getFinancialPanelSummary(params: { officeId?: number | null } = {}): Observable<unknown> {
    return this.http.get('/v2/financial-panel/summary', {
      params: this.buildHttpParams(params),
      context: this.financialPanelContext()
    });
  }

  getFinancialPanelTasks(params: Record<string, string | number | null | undefined>): Observable<unknown> {
    return this.http.get('/v2/financial-panel/tasks', {
      params: this.buildHttpParams(params),
      context: this.financialPanelContext()
    });
  }

  getFinancialPanelTaskHistory(taskKey: string): Observable<unknown> {
    return this.http.get(`/v2/financial-panel/tasks/${encodeURIComponent(taskKey)}/history`, {
      context: this.financialPanelContext()
    });
  }

  getTimeAndMotionReport(params: Record<string, string | number | null | undefined>): Observable<unknown> {
    return this.http.get('/v2/financial-panel/time-and-motion-report', {
      params: this.buildHttpParams(params),
      context: this.financialPanelContext()
    });
  }

  /** Regulatory totals of the credit files. They are not part of the operational totals of the panel. */
  getFinancialPanelRegulatorySummary(params: Record<string, string | number | null>): Observable<unknown> {
    return this.http.get('/v2/financial-panel/regulatory/summary', {
      params: this.buildHttpParams(params),
      context: this.financialPanelContext()
    });
  }

  getFinancialPanelRegulatoryFiles(params: Record<string, string | number | null>): Observable<unknown> {
    return this.http.get('/v2/financial-panel/regulatory/files', {
      params: this.buildHttpParams(params),
      context: this.financialPanelContext()
    });
  }

  /** The regulatory state of one file. It does not open the index, so nothing is written to the access history. */
  getFinancialPanelRegulatoryFile(fileKey: string): Observable<unknown> {
    return this.http.get(`/v2/financial-panel/regulatory/files/${encodeURIComponent(fileKey)}`, {
      context: this.financialPanelContext()
    });
  }

  private financialPanelContext(): HttpContext {
    return this.errorContext(true).set(HANDLE_SESSION_EXPIRY, true).set(BYPASS_HTTP_CACHE, true);
  }

  /**
   * Get Maker Checker Template
   */
  getMakerCheckerTemplate(): Observable<CheckerSearchTemplate> {
    return this.http.get<CheckerSearchTemplate>('/makercheckers/searchtemplate');
  }

  /**
   * Get Grouped Clients Data
   */
  getGroupedClientsData(): Observable<any> {
    return this.getPendingClients({ limit: 1000, offset: 0 });
  }

  /** Bounded pending-client listing; retain the server's authoritative total. */
  getPendingClients(params: {
    limit: number;
    offset: number;
    officeId?: number;
    staffId?: number;
    displayName?: string;
  }): Observable<any> {
    return this.http.get('/clients', {
      params: this.buildHttpParams({ ...params, status: 'pending', orderBy: 'id', sortOrder: 'ASC' })
    });
  }

  /**
   * Get all Offices Data
   */
  getAllOffices(): Observable<any> {
    return this.http.get('/offices');
  }

  /**
   * Get all loans to be approved by council (awaiting disbursal, status 200).
   * Council Approval only displays `waitingForDisbursal` loans, and Fineract `GET /loans` ignores `sqlSearch`.
   */
  getAllLoansToBeApproved(): Observable<any> {
    return this.fetchLoansByStatus('200');
  }

  /**
   * Get all loans to be disbursed (status 200).
   */
  getAllLoansToBeDisbursed(): Observable<any> {
    return this.fetchLoansByStatus('200');
  }

  /**
   * Get all savings accounts to be approved (statuses 100 and 200).
   * Fineract `GET /savingsaccounts` currently supports neither `sqlSearch` nor `status`,
   * so pages are fetched in descending ID order and filtered client-side until Fineract adds a `status` filter.
   */
  getAllSavingsToBeApproved(): Observable<any> {
    return this.fetchAllPages((offset, limit) => {
      const httpParams = new HttpParams()
        .set('offset', offset)
        .set('limit', limit)
        .set('orderBy', 'id')
        .set('sortOrder', 'DESC');
      return this.http.get<PagedTaskResponse>('/savingsaccounts', { params: httpParams });
    }).pipe(
      map((response) => {
        const pageItems = response.pageItems.filter((account) => isPendingOrApprovedAccountStatus(account?.status));
        return {
          pageItems,
          totalFilteredRecords: pageItems.length
        };
      })
    );
  }

  private fetchLoansByStatus(status: string): Observable<{ pageItems: any[]; totalFilteredRecords: number }> {
    return this.fetchAllPages((offset, limit) => {
      const httpParams = new HttpParams()
        .set('status', status)
        .set('offset', offset)
        .set('limit', limit)
        .set('orderBy', 'id')
        .set('sortOrder', 'ASC');
      return this.http.get<PagedTaskResponse>('/loans', { params: httpParams });
    });
  }

  private fetchAllPages<T extends { id?: number | string }>(
    fetchPage: (offset: number, limit: number) => Observable<PagedTaskResponse<T>>,
    pageSize = TASK_QUEUE_PAGE_SIZE
  ): Observable<{ pageItems: T[]; totalFilteredRecords: number }> {
    return defer(() => {
      const loadPage = (offset: number) => fetchPage(offset, pageSize).pipe(map((response) => ({ offset, response })));

      return loadPage(0).pipe(
        expand(({ offset, response }) => {
          const items = Array.isArray(response?.pageItems) ? response.pageItems : [];
          const total = typeof response?.totalFilteredRecords === 'number' ? response.totalFilteredRecords : null;
          const nextOffset = offset + items.length;
          const hasMore = items.length > 0 && (total !== null ? nextOffset < total : items.length >= pageSize);
          return hasMore ? loadPage(nextOffset) : EMPTY;
        }),
        reduce(
          (acc, { response }) => {
            const items = Array.isArray(response?.pageItems) ? response.pageItems : [];
            const seenIds = new Set(acc.seenIds);
            const merged = [...acc.pageItems];
            for (const item of items) {
              if (item?.id != null) {
                if (seenIds.has(item.id)) continue;
                seenIds.add(item.id);
              }
              merged.push(item);
            }
            const totalFilteredRecords =
              typeof response?.totalFilteredRecords === 'number'
                ? Math.max(acc.totalFilteredRecords, response.totalFilteredRecords)
                : merged.length;
            return { pageItems: merged, totalFilteredRecords, seenIds };
          },
          { pageItems: [] as T[], totalFilteredRecords: 0, seenIds: new Set<number | string>() }
        ),
        map(({ pageItems, totalFilteredRecords }) => ({ pageItems, totalFilteredRecords }))
      );
    });
  }

  /**
   * Get Loans Locked Data using pages and limit
   */
  getAllLoansLocked(page: number, limit: number): Observable<any> {
    const httpParams = new HttpParams().set('page', page).set('limit', limit);
    return this.http.get('/loans/locked', { params: httpParams });
  }

  /**
   * Get Pending Rescheduled Loans
   */
  getPendingRescheduleLoans(): Observable<any> {
    const httpParams = new HttpParams().set('command', 'pending');
    return this.http.get('/rescheduleloans', { params: httpParams });
  }

  /**
   * Submit data in batches.
   * @param {data} Data to be submitted
   */
  submitBatchData(data: any): Observable<any> {
    return this.http.post('/batches', data);
  }

  /**
   * Execute Maker Checker Approve and Reject Action.
   * @param {makerCheckerId} MakerCheckerId
   * @param {command} Command
   */
  executeMakerCheckerAction(makerCheckerId: any, command: any): Observable<any> {
    const httpParams = new HttpParams().set('command', command);
    return this.http.post(`/makercheckers/${makerCheckerId}`, {}, { params: httpParams });
  }

  /**
   * Execute Maker Checker Delete Action
   * @param {makerCheckerId} MakerCheckerId
   */
  deleteMakerChecker(makerCheckerId: any): Observable<any> {
    return this.http.delete(`/makercheckers/${makerCheckerId}`);
  }

  /**
   * Get Maker Checker Details.
   * @param {makerCheckerId} MakerCheckerId
   */
  getCheckerInboxDetail(makerCheckerId: any): Observable<any> {
    // The detail decides whether the request is still pending, so it is never served from the cache.
    return this.http
      .get(`/audits/${makerCheckerId}`, { context: freshMakerCheckerRead() })
      .pipe(map(madeOnDateToMillis));
  }
}
