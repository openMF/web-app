/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, defer, map, of, timeout } from 'rxjs';
import { TasksService } from 'app/tasks/tasks.service';
import { OrganizationService } from 'app/organization/organization.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';
import { SettingsService } from 'app/settings/settings.service';
import { isPositiveId, isRecord } from 'app/loans/models/credit-origination-board.model';
import {
  PanelHistory,
  PanelSection,
  PanelReport,
  PanelSummary,
  PanelTask,
  PanelTasksPage,
  ReportScope,
  TasksQuery,
  readHistory,
  readReport,
  readSummary,
  readTasksPage
} from './operations-task.model';

export type Failure = 'forbidden' | 'unavailable' | 'error' | 'tooLarge';
export type Loaded<T> = { state: 'ready'; data: T } | { state: Failure };

export const REQUEST_TIMEOUT_MS = 30000;
/** The panel's synchronization requirement: data is never older than one minute while it is visible. */
export const REFRESH_INTERVAL_MS = 60000;

@Injectable({ providedIn: 'root' })
export class OperationsDataService {
  private readonly tasks = inject(TasksService);
  private readonly organization = inject(OrganizationService);
  private readonly auth = inject(AuthenticationService);
  private readonly settings = inject(SettingsService);

  hasPermission(permission: string): boolean {
    const permissions = this.auth.getCredentials()?.permissions ?? [];
    return (
      permissions.includes('ALL_FUNCTIONS') ||
      (permission.startsWith('READ_') && permissions.includes('ALL_FUNCTIONS_READ')) ||
      permissions.includes(permission)
    );
  }
  /** Every panel endpoint requires READ_FINANCIAL_PANEL; the server enforces section permissions on top. */
  canRead(): boolean {
    return this.hasPermission('READ_FINANCIAL_PANEL');
  }
  /** Who and where the data belongs to: server, tenant and user. Changing it invalidates any selection. */
  identity(): string {
    const user = this.auth.getCredentials();
    return JSON.stringify([
      this.settings.serverHost,
      this.settings.tenantIdentifier,
      user?.userId,
      user?.staffId,
      user?.officeId,
      user?.permissions
    ]);
  }
  /** Identity plus the business date used for aging. A date-only change refreshes ages but keeps selection. */
  scope(): string {
    const date = this.settings.businessDate;
    return JSON.stringify([
      date instanceof Date && Number.isFinite(date.getTime()) ? [
            date.getFullYear(),
            date.getMonth() + 1,
            date.getDate()
          ] : null,
      this.identity()
    ]);
  }
  staffId(): number | null {
    const staffId = this.auth.getCredentials()?.staffId;
    return isPositiveId(staffId) ? staffId : null;
  }

  summary(): Observable<Loaded<PanelSummary>> {
    return this.read(
      () => this.tasks.getFinancialPanelSummary(),
      (response) => readSummary(response)
    );
  }

  list(query: TasksQuery): Observable<Loaded<PanelTasksPage>> {
    return this.read(
      () =>
        this.tasks.getFinancialPanelTasks({
          section: query.section,
          q: query.q.trim() || null,
          stage: query.stage,
          aging: query.aging,
          responsibleStaffId: query.responsibleStaffId,
          orderBy: 'daysSinceLastAction',
          sortOrder: query.sortOrder,
          offset: query.offset,
          limit: query.limit
        }),
      (response) => readTasksPage(response, query)
    );
  }

  /**
   * Resolves one task by its key with a single search read. The server matches a task key exactly; a CRM
   * Opportunity written back with a loan is listed as that loan, so it is found by its Application ID instead.
   */
  lookup(taskKey: string): Observable<Loaded<PanelTask | null>> {
    const applicationId = taskKey.startsWith('CRM-') ? taskKey.slice(4) : null;
    const query: { section: PanelSection | null; offset: number; limit: number } = {
      section: null,
      offset: 0,
      limit: 50
    };
    return this.read(
      () => this.tasks.getFinancialPanelTasks({ q: applicationId ?? taskKey, offset: 0, limit: query.limit }),
      (response) => {
        const page = readTasksPage(response, query);
        if (!page) return null;
        return {
          task:
            page.items.find((task) => task.taskKey === taskKey) ??
            (applicationId ? page.items.find((task) => task.applicationId === applicationId) : undefined) ??
            null
        };
      }
    ).pipe(map((result) => (result.state === 'ready' ? { state: 'ready', data: result.data.task } : result)));
  }

  history(taskKey: string): Observable<Loaded<PanelHistory>> {
    return this.read(
      () => this.tasks.getFinancialPanelTaskHistory(taskKey),
      (response) => readHistory(response, taskKey)
    );
  }

  report(scope: ReportScope): Observable<Loaded<PanelReport>> {
    return this.read(
      () =>
        this.tasks.getTimeAndMotionReport({
          fromDate: scope.fromDate,
          toDate: scope.toDate,
          section: scope.section
        }),
      (response) => readReport(response, scope),
      // The report can be large; it is complete or refused, never cut short by the client.
      REQUEST_TIMEOUT_MS * 4
    );
  }

  /** Staff of the user's own office, for the responsible filter. The server checks the office hierarchy again. */
  staff(): Observable<{ id: number; name: string }[]> {
    const officeId = this.auth.getCredentials()?.officeId;
    if (!this.hasPermission('READ_STAFF') || !isPositiveId(officeId)) return of([]);
    return this.organization.getStaff(officeId).pipe(
      timeout(REQUEST_TIMEOUT_MS),
      map((rows: unknown) =>
        Array.isArray(rows)
          ? rows.flatMap((row) =>
              isRecord(row) && isPositiveId(row.id) && typeof row.displayName === 'string' && row.displayName.trim()
                ? [{ id: row.id, name: row.displayName.trim() }]
                : []
            )
          : []
      ),
      catchError(() => of([]))
    );
  }

  /** The existing Mifos X customer or loan file, only when the user may open it. */
  fileRoute(task: PanelTask): (string | number)[] | null {
    if (!task.clientId || !this.hasPermission('READ_CLIENT')) return null;
    if (task.section === 'PROSPECTS' || !task.loanId) return [
        '/clients',
        task.clientId,
        'general'
      ];
    return this.hasPermission('READ_LOAN') ? [
          '/clients',
          task.clientId,
          'loans-accounts',
          task.loanId
        ] : null;
  }

  private read<T>(
    request: () => Observable<unknown>,
    parse: (response: unknown) => T | null,
    limit = REQUEST_TIMEOUT_MS
  ): Observable<Loaded<T>> {
    if (!this.canRead()) return of({ state: 'forbidden' });
    return defer(request).pipe(
      timeout(limit),
      map((response): Loaded<T> => {
        const data = parse(response);
        return data === null ? { state: 'error' } : { state: 'ready', data };
      }),
      catchError((error: unknown) => of({ state: failure(error) }))
    );
  }
}

export function failure(error: unknown): Failure {
  if (!(error instanceof HttpErrorResponse)) return 'error';
  if (error.status === 401 || error.status === 403) return 'forbidden';
  if (error.status === 404 || error.status === 501) return 'unavailable';
  if (error.status === 503) return 'unavailable';
  // Fineract puts the specific code in errors[]; the top level is generic.
  const body = isRecord(error.error) ? error.error : {};
  const codes = [
    body.userMessageGlobalisationCode,
    ...(Array.isArray(body.errors)
      ? body.errors.map((item) => (isRecord(item) ? item.userMessageGlobalisationCode : null))
      : [])
  ];
  return error.status === 400 && codes.some((code) => typeof code === 'string' && code.includes('scope.too.large'))
    ? 'tooLarge'
    : 'error';
}
