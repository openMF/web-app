/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpContext, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';
import { environment } from 'environments/environment';
import { Observable, catchError, map, of } from 'rxjs';
import { MxIvaAssociation, MxIvaBreakdown, MxIvaViewState } from './mx-iva.model';

/** Result of a breakdown request: the data when available, otherwise why it is not shown. */
export interface MxIvaResult {
  state: MxIvaViewState;
  breakdown?: MxIvaBreakdown;
}

/**
 * Reads the VAT breakdown of a loan from the MX IVA plugin. The plugin is optional: when the
 * feature flag is off nothing is requested, and a missing or failing plugin leaves the native view.
 */
@Injectable({ providedIn: 'root' })
export class MxIvaService {
  private http = inject(HttpClient);

  get enabled(): boolean {
    return environment.enableMxIva === true;
  }

  getBreakdown(loanId: number, associations: MxIvaAssociation[]): Observable<MxIvaResult> {
    if (!this.enabled || !loanId) {
      return of({ state: 'idle' });
    }
    const context = new HttpContext()
      .set(HANDLE_HTTP_ERROR_LOCALLY, true)
      .set(HANDLE_SESSION_EXPIRY, true)
      .set(BYPASS_HTTP_CACHE, true);
    const params = new HttpParams().set('associations', associations.join(','));
    return this.http.get<MxIvaBreakdown>(`/iva/calculation/loans/${loanId}/iva-summary`, { params, context }).pipe(
      map((breakdown): MxIvaResult => {
        if (!breakdown?.configured || breakdown.taxState === 'NOT_CONFIGURED' || breakdown.taxState === 'EXEMPT') {
          return { state: 'notApplicable', breakdown };
        }
        return { state: 'ready', breakdown };
      }),
      catchError((error: HttpErrorResponse) =>
        of<MxIvaResult>({ state: error?.status === 403 ? 'forbidden' : 'unavailable' })
      )
    );
  }
}
