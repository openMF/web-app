/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, timeout } from 'rxjs';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';
import { parseExchangeResponse } from '../base-teller/cash-exchange/cash-exchange.service';
import {
  FxAudit,
  FxCustomerPage,
  FxDenomination,
  FxDraft,
  FxOperation,
  FxPublication,
  FxRateContext,
  FxRatePreview,
  FxRateRequest,
  FxTellerContext,
  fxJson
} from './foreign-currency.models';
import {
  FxClientIdentifier,
  FxQuote,
  FxQuoteRequest,
  FxTrade,
  FxTradePreview,
  FxTradeRequest
} from './fx-trade.models';

/** The largest page the backend accepts. */
export const FX_PAGE_SIZE = 100;

export type FxRevisionQuery = Partial<{
  officeId: number;
  effectiveDate: string;
  status: FxDraft['status'];
  offset: number;
  limit: number;
}>;

@Injectable({ providedIn: 'root' })
export class ForeignCurrencyService {
  private readonly http = inject(HttpClient);
  private readonly rates = '/v2/foreign-currency/rates';
  private readonly teller = '/v2/base-teller/foreign-currency';
  getAdminContext() {
    return this.get<FxRateContext>(this.rates + '/context');
  }
  /** Revisions of the branches the user may see, newest first. At most 100 per page. */
  getRateRevisions(query: FxRevisionQuery = {}) {
    return this.get<FxDraft[]>(this.rates, { offset: 0, limit: FX_PAGE_SIZE, ...query });
  }
  getRateDraft(id: number) {
    return this.get<FxDraft>(this.rates + '/' + id);
  }
  getRateAudit(id: number) {
    return this.get<FxAudit[]>(this.rates + '/' + id + '/audit');
  }
  previewRateDraft(request: FxRateRequest) {
    return this.post<FxRatePreview>(this.rates + '/preview', request);
  }
  createRateDraft(request: FxRateRequest) {
    return this.post<FxDraft[]>(this.rates, request);
  }
  /** Publishes a reviewed request with its preview token, in every branch or in none. */
  publishRates(request: FxRateRequest) {
    return this.post<FxPublication>(this.rates + '/publish', request);
  }
  /** What became of a publication that had to be approved. Needs permission to read audits. */
  getRequestResult(commandId: number) {
    return this.get<{ processingResult: string }>('/audits/' + commandId);
  }
  getTellerContext() {
    return this.get<FxTellerContext>(this.teller + '/context');
  }
  searchCustomers(field: 'name' | 'clientNumber', value: string, offset = 0, limit = 25) {
    return this.get<FxCustomerPage>(this.teller + '/customers', { [field]: value, offset, limit });
  }
  getDenominations(currencyCode: string) {
    return this.get<FxDenomination[]>(this.teller + '/denominations', { currencyCode });
  }
  /** Registered identifications of a customer, from Fineract's own client API. The teller screen reports failures. */
  getCustomerIdentifiers(clientId: number) {
    const context = new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true).set(HANDLE_SESSION_EXPIRY, true);
    return this.get<FxClientIdentifier[]>(`/clients/${clientId}/identifiers`, {}, context);
  }
  /** The backend's conversion at the rate activated in this session. Nothing is converted in the browser. */
  quote(operation: FxOperation, usdAmount: string) {
    return this.post<FxQuote>(this.trades(operation) + '/quote', { usdAmount });
  }
  preview(operation: FxOperation, request: FxTradeRequest) {
    return this.post<FxTradePreview>(this.trades(operation) + '/preview', request);
  }
  /** Registers the trade. The backend replays the original for a repeated idempotency key. */
  execute(operation: FxOperation, request: FxTradeRequest) {
    return this.post<FxTrade>(this.trades(operation), request);
  }
  /** What an execution with this key committed; `transaction.not.found` means that it committed nothing. */
  findTrade(idempotencyKey: string) {
    return this.get<FxTrade>(this.teller + '/transactions', { idempotencyKey });
  }
  /** The persisted receipt, for a reprint. */
  getReceipt(id: number) {
    return this.get<FxTrade>(this.teller + '/transactions/' + id + '/receipt');
  }
  private trades(operation: FxOperation) {
    return this.teller + (operation === 'PURCHASE' ? '/purchases' : '/sales');
  }
  private get<T>(path: string, params: Record<string, string | number> = {}, context = new HttpContext()) {
    return this.http
      .get(path, {
        params,
        responseType: 'text',
        // Rates, sessions, drawers and trades change outside this page, so nothing comes from the optional HTTP cache.
        context: context.set(BYPASS_HTTP_CACHE, true)
      })
      .pipe(timeout(30000), map(parseExchangeResponse<T>));
  }
  private post<T>(path: string, body: FxRateRequest | FxQuoteRequest | FxTradeRequest) {
    return this.http
      .post(path, fxJson(body), { headers: { 'Content-Type': 'application/json' }, responseType: 'text' })
      .pipe(timeout(30000), map(parseExchangeResponse<T>));
  }
}
