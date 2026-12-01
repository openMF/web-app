/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Observable, catchError, map, of, startWith, switchMap, throwError } from 'rxjs';
import { AccountRelationshipsService } from 'app/clients/clients-view/account-management/account-relationships.service';
import { AccountManagementAccess } from 'app/clients/clients-view/account-management/account-management-access.service';
import { errorKey, positiveId } from 'app/clients/clients-view/account-management/account-management.state';
import { investmentError, investmentRequest } from '../investment-product.service';
import { isSimulationId } from './investment-simulator-validation';
import {
  FundingState,
  SimulationHistoryEntry,
  SimulationRequest,
  SimulationResult,
  SimulationTemplate
} from './investment-simulator.models';

export const SIMULATION_HISTORY_PAGE = 10;

/** Status-specific BE-03 messages; other failures reuse the FE-01 investment vocabulary. */
export function simulationError(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const keys: Record<number, string> = {
      400: 'Investment.simulator.errors.invalidRequest',
      404: 'Investment.simulator.errors.notFound',
      409: 'Investment.simulator.errors.conflict',
      422: 'Investment.simulator.errors.unsupportedScenario'
    };
    if (keys[error.status]) return keys[error.status];
  }
  return investmentError(error);
}
/** The audited POST may have completed even though this client never received a valid answer. */
export function outcomeUncertain(error: unknown): boolean {
  if (!(error instanceof HttpErrorResponse)) return true;
  return error.status === 0 || error.status === 408 || error.status >= 500;
}

@Injectable({ providedIn: 'root' })
export class InvestmentSimulatorService {
  private http = inject(HttpClient);
  private relationships = inject(AccountRelationshipsService);
  private accountAccess = inject(AccountManagementAccess);
  private root = '/v1/investment-products/simulations';
  getSimulationTemplate() {
    return investmentRequest<SimulationTemplate>(this.http, 'GET', this.root + '/template');
  }
  /** Non-audited projection of the same request; returns no simulation ID. */
  validateSimulation(request: SimulationRequest) {
    return investmentRequest<SimulationResult>(this.http, 'POST', this.root + '/validate', request);
  }
  /** Audited, idempotent per requestKey: resending the same request returns the stored quotation. */
  createSimulation(request: SimulationRequest) {
    return investmentRequest<SimulationResult>(this.http, 'POST', this.root, request);
  }
  getSimulation(id: string) {
    if (!isSimulationId(id)) return throwError(() => new Error('Investment.invalidResponse'));
    return investmentRequest<SimulationResult>(this.http, 'GET', this.root + '/' + id);
  }
  getSimulationHistory(offset = 0, limit = SIMULATION_HISTORY_PAGE, productId?: number) {
    let params = new HttpParams().set('offset', offset).set('limit', Math.max(1, Math.min(100, limit)));
    if (productId) params = params.set('productId', productId);
    return investmentRequest<SimulationHistoryEntry[]>(this.http, 'GET', this.root + '/history', undefined, params);
  }
  /**
   * Customer-scoped Main Account context through the existing relationship and native readers, which
   * verify the relationship and the native account both belong to this customer. Never cached.
   */
  fundingContext(clientId: number): Observable<FundingState> {
    if (!positiveId(clientId))
      return of({ kind: 'UNAVAILABLE', error: 'Investment.simulator.funding.ownershipFailed' });
    if (!this.accountAccess.has('READ_SAVINGS_ACCOUNT_RELATIONSHIP')) return of({ kind: 'PERMISSION_DENIED' });
    return this.relationships.main(clientId).pipe(
      switchMap((data): Observable<FundingState> => {
        const relationship = data.relationships[0];
        if (!relationship) return of({ kind: 'NO_MAIN_ACCOUNT' });
        if (!this.accountAccess.has('READ_SAVINGSACCOUNT')) return of({ kind: 'BALANCE_FORBIDDEN' });
        return this.relationships
          .native(clientId, relationship.savingsAccountId)
          .pipe(map((account): FundingState => ({ kind: 'AVAILABLE', relationship, account })));
      }),
      catchError((error): Observable<FundingState> => {
        if (error instanceof HttpErrorResponse && error.status === 403) return of({ kind: 'PERMISSION_DENIED' });
        return of({
          kind: 'UNAVAILABLE',
          error:
            error instanceof HttpErrorResponse ? errorKey(error, true) : 'Investment.simulator.funding.ownershipFailed'
        });
      }),
      startWith<FundingState>({ kind: 'LOADING' })
    );
  }
}
