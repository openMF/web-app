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
import {
  CapitalWrite,
  ClientIdentity,
  ClientSearchResult,
  CommandProcessingResult,
  FigurePersonType,
  FigureWrite,
  FigureDetail,
  FigurePage,
  FigureQuery,
  HistoryPage,
  RemovalImpactView,
  RemovalRequest,
  Summary,
  Template
} from './legal-figures.models';

@Injectable({ providedIn: 'root' })
export class LegalFiguresService {
  private readonly http = inject(HttpClient);

  list(companyId: number, query: FigureQuery) {
    let params = this.pageParams(query.offset, query.limit);
    if (query.role) params = params.set('role', query.role);
    if (query.q) params = params.set('q', query.q);
    return this.get<FigurePage>(this.path(companyId), params);
  }

  summary(companyId: number) {
    return this.get<Summary>(this.path(companyId) + '/summary');
  }

  template(companyId: number) {
    return this.get<Template>(this.path(companyId) + '/template');
  }

  detail(companyId: number, figureId: number) {
    return this.get<FigureDetail>(this.path(companyId, figureId));
  }

  history(companyId: number, figureId: number, offset: number, limit: number) {
    return this.get<HistoryPage>(this.path(companyId, figureId) + '/history', this.pageParams(offset, limit));
  }

  removalImpact(companyId: number, figureId: number) {
    return this.get<RemovalImpactView>(this.path(companyId, figureId) + '/removal-impact');
  }

  remove(companyId: number, figureId: number, request: RemovalRequest, idempotencyKey: string) {
    return this.http.delete<CommandProcessingResult>(this.path(companyId, figureId), {
      body: request,
      headers: { 'Idempotency-Key': idempotencyKey },
      context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
    });
  }

  searchClients(companyId: number, q: string, personType: FigurePersonType) {
    const params = new HttpParams().set('q', q).set('personType', personType).set('limit', 10);
    return this.get<ClientSearchResult>(this.path(companyId) + '/client-search', params);
  }

  clientIdentity(companyId: number, clientId: number) {
    return this.get<ClientIdentity>(this.path(companyId) + '/client-search/' + clientId);
  }

  write(companyId: number, figureId: number | undefined, request: FigureWrite, key: string) {
    return this.mutate(figureId === undefined ? 'POST' : 'PUT', this.path(companyId, figureId), request, key);
  }

  updateCapital(companyId: number, request: CapitalWrite, key: string) {
    return this.mutate('PUT', this.path(companyId) + '/capital', request, key);
  }

  private mutate(method: 'POST' | 'PUT', url: string, body: FigureWrite | CapitalWrite, key: string) {
    return this.http.request<CommandProcessingResult>(method, url, {
      body,
      headers: { 'Idempotency-Key': key },
      context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
    });
  }

  private path(companyId: number, figureId?: number) {
    const root = `/clients/${companyId}/legal-figures`;
    return figureId === undefined ? root : `${root}/${figureId}`;
  }

  private pageParams(offset: number, limit: number) {
    return new HttpParams().set('offset', offset).set('limit', limit);
  }

  private get<T>(url: string, params?: HttpParams) {
    return this.http.get<T>(url, {
      params,
      context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true).set(BYPASS_HTTP_CACHE, true)
    });
  }
}
