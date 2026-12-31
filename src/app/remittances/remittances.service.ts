/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { Observable } from 'rxjs';

import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import {
  RemittanceTransaction,
  RemittanceVendor,
  PayoutAssignmentRequest,
  PayoutAssignmentResponse,
  PayoutConfirmationRequest,
  PayoutConfirmationResponse
} from './models/remittance.model';
import { ValidateRecipientRequest, ValidatedRecipient } from './models/beneficiary.model';

/**
 * Remittances Service
 *
 * Talks to the Mifos Remittance Microservice through the Fineract backend, which adds the
 * API key and the tenant of the signed-in user.
 */
@Injectable({
  providedIn: 'root'
})
export class RemittancesService {
  private http = inject(HttpClient);

  /** The steps show failures themselves, and a transaction status must never come from the cache. */
  private readonly context = new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true).set(BYPASS_HTTP_CACHE, true);

  /**
   * Endpoint 0: Get available remittance vendors for the tenant.
   * GET /remittances/vendors
   */
  getVendors(): Observable<{ vendors: RemittanceVendor[] }> {
    return this.http.get<{ vendors: RemittanceVendor[] }>('/remittances/vendors', {
      context: this.context
    });
  }

  /**
   * Endpoint 1: Find remittance by external ID / PIN.
   * GET /remittances/:vendor/transactions/:id
   */
  findRemittance(vendor: string, externalId: string): Observable<RemittanceTransaction> {
    return this.http.get<RemittanceTransaction>(`/remittances/${vendor}/transactions/${externalId}`, {
      context: this.context
    });
  }

  /**
   * Endpoint 2: Validate recipient for a transaction.
   * POST /remittances/:vendor/transactions/:id/recipient
   */
  validateRecipient(
    vendor: string,
    transactionId: string,
    data: ValidateRecipientRequest
  ): Observable<ValidatedRecipient> {
    return this.http.post<ValidatedRecipient>(`/remittances/${vendor}/transactions/${transactionId}/recipient`, data, {
      context: this.context
    });
  }

  /**
   * Endpoint 3: Assign transaction ready to payout (lock for payout).
   * POST /remittances/:vendor/transactions/:id/payout-assignment
   */
  assignPayout(
    vendor: string,
    transactionId: string,
    body?: PayoutAssignmentRequest
  ): Observable<PayoutAssignmentResponse> {
    return this.http.post<PayoutAssignmentResponse>(
      `/remittances/${vendor}/transactions/${transactionId}/payout-assignment`,
      body || {},
      { context: this.context }
    );
  }

  /**
   * Endpoint 4: Confirm transaction payout.
   * POST /remittances/:vendor/transactions/:id/payout-confirmation/:clientId
   */
  confirmPayout(
    vendor: string,
    transactionId: string,
    clientId: number,
    body?: PayoutConfirmationRequest
  ): Observable<PayoutConfirmationResponse> {
    return this.http.post<PayoutConfirmationResponse>(
      `/remittances/${vendor}/transactions/${transactionId}/payout-confirmation/${clientId}`,
      body || {},
      { context: this.context }
    );
  }

  /**
   * Unassign transaction from payout (state management).
   * DELETE /remittances/:vendor/transactions/:id/payout-assignment
   */
  unassignPayout(vendor: string, transactionId: string, reason: string): Observable<any> {
    return this.http.request('DELETE', `/remittances/${vendor}/transactions/${transactionId}/payout-assignment`, {
      context: this.context,
      body: { reason }
    });
  }

  /**
   * Reverse payout confirmation (state management).
   * DELETE /remittances/:vendor/transactions/:id/payout-confirmation
   */
  reversePayoutConfirmation(vendor: string, transactionId: string, reason: string): Observable<any> {
    return this.http.request('DELETE', `/remittances/${vendor}/transactions/${transactionId}/payout-confirmation`, {
      context: this.context,
      body: { reason }
    });
  }
}
