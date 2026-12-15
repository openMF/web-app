/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import {
  CommandProcessingResult,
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

  private path(companyId: number, figureId?: number) {
    const root = `/clients/${companyId}/legal-figures`;
    return figureId === undefined ? root : `${root}/${figureId}`;
  }

  private pageParams(offset: number, limit: number) {
    return new HttpParams().set('offset', offset).set('limit', limit);
  }

  private get<T>(url: string, params?: HttpParams) {
    return this.http.get<T>(url, { params, context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true) });
  }
}
