/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { Observable, map, of, switchMap } from 'rxjs';
import {
  CommandResult,
  Completeness,
  CongruenceConfirmation,
  EconomicActivity,
  EconomicActivityTemplate,
  EconomicActivityUpdate,
  LegacyReconciliation,
  RiskResult,
  SeniorityOption
} from './economic-activity.models';

/** Code holding the seniority values the economic activity API accepts as `seniorityId`. */
export const SENIORITY_CODE = 'EMPLOYMENT_SENIORITY';

/**
 * Client data is sensitive and changes with every save, so no request may be answered from the app's
 * URL-keyed HTTP cache; the plugin also answers with `Cache-Control: no-store`. Errors are shown by the
 * pages next to the data they concern.
 */
function clientContext(): HttpContext {
  return new HttpContext().set(BYPASS_HTTP_CACHE, true).set(HANDLE_HTTP_ERROR_LOCALLY, true);
}

function activityPath(clientId: number): string {
  return `/clients/${clientId}/economic-activity`;
}

/** Reads and writes a client's economic activity (savings-plugin, WEB-1571 BE-02). */
@Injectable({ providedIn: 'root' })
export class ClientEconomicActivityService {
  private readonly http = inject(HttpClient);

  get(clientId: number): Observable<EconomicActivity> {
    return this.http.get<EconomicActivity>(activityPath(clientId), { context: clientContext() });
  }

  template(clientId: number): Observable<EconomicActivityTemplate> {
    return this.http.get<EconomicActivityTemplate>(`${activityPath(clientId)}/template`, { context: clientContext() });
  }

  legacy(clientId: number): Observable<LegacyReconciliation> {
    return this.http.get<LegacyReconciliation>(`${activityPath(clientId)}/legacy`, { context: clientContext() });
  }

  completeness(clientId: number): Observable<Completeness> {
    return this.http.get<Completeness>(`/clients/${clientId}/completeness`, { context: clientContext() });
  }

  /**
   * Active seniority values for a client that does not exist yet, when the activity template cannot
   * be read. Errors reach the caller, which hides the field.
   */
  seniorityOptions(): Observable<SeniorityOption[]> {
    return this.http.get<{ id: number; name: string }[]>('/codes', { context: clientContext() }).pipe(
      map((codes) => (Array.isArray(codes) ? codes.find((code) => code?.name === SENIORITY_CODE) : undefined)),
      switchMap((code) =>
        code
          ? this.http.get<{ id: number; name: string; active?: boolean; position?: number }[]>(
              `/codes/${code.id}/codevalues`,
              { context: clientContext() }
            )
          : of([])
      ),
      map((values) =>
        (Array.isArray(values) ? values : [])
          .filter((value) => value.active !== false)
          .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
          .map(({ id, name }) => ({ id, name }))
      )
    );
  }

  /** Replaces the activity. Reuse `idempotencyKey` only to retry this exact request. */
  update(clientId: number, body: EconomicActivityUpdate, idempotencyKey: string): Observable<CommandResult> {
    return this.http.put<CommandResult>(activityPath(clientId), body, {
      headers: { 'Idempotency-Key': idempotencyKey },
      context: clientContext()
    });
  }

  /** Confirms an incompatible pair. Reuse `idempotencyKey` only to retry this exact request. */
  acknowledgeCongruence(
    clientId: number,
    body: CongruenceConfirmation,
    idempotencyKey: string
  ): Observable<CommandResult> {
    return this.http.post<CommandResult>(`${activityPath(clientId)}/congruence-acknowledgement`, body, {
      headers: { 'Idempotency-Key': idempotencyKey },
      context: clientContext()
    });
  }
}

/** Reads a client's committed AML risk or previews it for a proposed occupation and class. */
@Injectable({ providedIn: 'root' })
export class ClientRiskService {
  private readonly http = inject(HttpClient);

  current(clientId: number): Observable<RiskResult> {
    return this.http.get<RiskResult>(`/clients/${clientId}/risk-profile`, { context: clientContext() });
  }

  /** Calculates without saving. The backend owns the rule; the page only shows its result. */
  preview(clientId: number, occupationId: number, industryClassCode: string): Observable<RiskResult> {
    const params = new HttpParams()
      .set('preview', 'true')
      .set('occupationId', occupationId)
      .set('industryClassCode', industryClassCode);
    return this.http.get<RiskResult>(`/clients/${clientId}/risk-profile`, { params, context: clientContext() });
  }
}
