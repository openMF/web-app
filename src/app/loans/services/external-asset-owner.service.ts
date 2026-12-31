/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpContext, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, forkJoin, of, throwError } from 'rxjs';
import { catchError, expand, map, reduce, switchMap } from 'rxjs/operators';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';
import { LoansService } from '../loans.service';
import {
  ActiveLoansPage,
  AssetOwnerAttribute,
  AssetOwnerAttributeOption,
  AssetTransfer,
  AssetTransferPage,
  AssetTransferState,
  DELAYED_SETTLEMENT,
  LoanAssetOwnerAttributes,
  SETTLEMENT_MODEL_ATTRIBUTE
} from '../models/external-asset-owner.model';
import { ExternalAssetOwner } from './external-asset-owner';

/** Status of an active loan, the only one Fineract sells and that staff can pick here. */
const ACTIVE_LOAN_STATUS = 300;

/** Which active loans to read. Fineract finds them by client or by the exact account number. */
export interface ActiveLoansQuery {
  offset: number;
  limit: number;
  clientId?: number;
  accountNo?: string;
}

@Injectable({
  providedIn: 'root'
})
export class ExternalAssetOwnerService {
  private http = inject(HttpClient);
  private loansService = inject(LoansService);
  private externalAssetOwner = inject(ExternalAssetOwner);

  basePath = '/external-asset-owners';

  /**
   * @param {string} loanId Loan Id
   * @param {string} command Command
   * @param {any} data Data
   * @param {boolean} handleErrorLocally Whether the caller shows a failed request itself
   * @returns {Observable<any>}
   */
  executeExternalAssetOwnerLoanCommand(
    loanId: string,
    data: any,
    command: string,
    handleErrorLocally = false
  ): Observable<any> {
    const httpParams = new HttpParams().set('command', command);
    return this.http.post(`${this.basePath}/transfers/loans/${loanId}`, data, {
      params: httpParams,
      context: this.callerErrors(handleErrorLocally)
    });
  }

  /**
   * Request number of the sale of a loan that waits for approval, or null when there is none. Fineract lists
   * only the requests that the user may approve, so for other users null does not mean that there is none.
   */
  retrievePendingSale(loanId: string): Observable<number | null> {
    // Fineract spells this filter `loanid` and ignores `loanId`.
    const params = new HttpParams().set('actionName', 'SALE').set('entityName', 'LOAN').set('loanid', loanId);
    return this.http
      .get<{ id: number }[]>('/makercheckers', { params, context: this.callerErrors(true) })
      .pipe(map((requests) => requests[0]?.id ?? null));
  }

  /** One page of active loans, newest first. The caller shows a failed request itself. */
  retrieveActiveLoans({ offset, limit, clientId, accountNo }: ActiveLoansQuery): Observable<ActiveLoansPage> {
    let params = new HttpParams()
      .set('status', ACTIVE_LOAN_STATUS)
      .set('orderBy', 'id')
      .set('sortOrder', 'desc')
      .set('offset', offset)
      .set('limit', limit);
    if (clientId != null) {
      params = params.set('clientId', clientId);
    }
    if (accountNo) {
      params = params.set('accountNo', accountNo);
    }
    return this.http.get<ActiveLoansPage>('/loans', { params, context: this.callerErrors(true) });
  }

  /**
   * @param {string} transferId Transfer Id
   * @param {string} command Command
   * @param {any} data Data
   * @returns {Observable<any>}
   */
  executeExternalAssetOwnerTransferCommand(transferId: string | number, data: any, command: string): Observable<any> {
    const httpParams = new HttpParams().set('command', command);
    return this.http.post(`${this.basePath}/transfers/${transferId}`, data, { params: httpParams });
  }

  /**
   * All transfers of a loan, oldest first. Fineract returns them in pages, so the transfer in
   * effect is on the last one. It reads `offset` as the number of the page, not of the record.
   * When a later page fails, the transfers read so far are returned as incomplete.
   */
  retrieveExternalAssetOwnerTransfers(
    loanId: string,
    handleErrorLocally = false
  ): Observable<{ transfers: AssetTransfer[]; complete: boolean }> {
    const params = new HttpParams().set('loanId', loanId);
    const load = (pageParams: HttpParams) =>
      this.http.get<AssetTransferPage>(`${this.basePath}/transfers`, {
        params: pageParams,
        context: this.callerErrors(handleErrorLocally)
      });
    return load(params).pipe(
      expand((page) =>
        page?.last === false && page.content?.length
          ? load(params.set('offset', page.number + 1).set('limit', page.size)).pipe(catchError(() => of(null)))
          : EMPTY
      ),
      reduce(
        ({ transfers, complete }, page) => ({
          transfers: transfers.concat(page?.content ?? []),
          complete: complete && page !== null
        }),
        { transfers: [] as AssetTransfer[], complete: true }
      )
    );
  }

  /**
   * @param {string} loanId Loan Id
   * @returns {Observable<any>}
   */
  retrieveExternalAssetOwnerActiveTransfer(loanId: string): Observable<any> {
    const httpParams = new HttpParams().set('loanId', loanId);
    return this.http.get(`${this.basePath}/transfers/active-transfer`, { params: httpParams });
  }

  /**
   * @param {string} transferId Transfer Id
   * @returns {Observable<any>}
   */
  retrieveExternalAssetOwnerTransferJournalEntries(transferId: string): Observable<any> {
    return this.http.get(`${this.basePath}/transfers/${transferId}/journal-entries`);
  }

  /**
   * @param {any} request Transfer Id
   * @returns {Observable<any>}
   */
  searchExternalAssetOwnerTransfer(request: any): Observable<any> {
    return this.http.post(`${this.basePath}/search`, request);
  }

  /** Asset owner settings that loan products can have, with the values each one takes. */
  retrieveLoanProductAttributeOptions(): Observable<AssetOwnerAttributeOption[]> {
    return this.http.get<AssetOwnerAttributeOption[]>(`${this.basePath}/loan-product/template`, {
      context: this.localErrors()
    });
  }

  /** Asset owner settings saved on a loan product. */
  retrieveLoanProductAttributes(
    loanProductId: string | number,
    bypassCache = false
  ): Observable<AssetOwnerAttribute[]> {
    return this.http
      .get<{ pageItems?: AssetOwnerAttribute[] }>(`${this.basePath}/loan-product/${loanProductId}/attributes`, {
        context: this.localErrors(bypassCache)
      })
      .pipe(map((page) => page?.pageItems ?? []));
  }

  createLoanProductAttribute(loanProductId: string | number, attribute: AssetOwnerAttribute): Observable<unknown> {
    return this.http.post(`${this.basePath}/loan-product/${loanProductId}/attributes`, attribute);
  }

  updateLoanProductAttribute(
    loanProductId: string | number,
    attributeId: number,
    attribute: AssetOwnerAttribute
  ): Observable<unknown> {
    return this.http.put(`${this.basePath}/loan-product/${loanProductId}/attributes/${attributeId}`, attribute);
  }

  deleteLoanProductAttribute(loanProductId: string | number, attributeId: number): Observable<unknown> {
    return this.http.delete(`${this.basePath}/loan-product/${loanProductId}/attributes/${attributeId}`);
  }

  /**
   * Works out which asset transfers Fineract accepts next for a loan.
   * @param loanId Loan Id
   * @param handleErrorLocally Whether the caller shows a failed request itself. Nothing is read from the cache then.
   */
  retrieveTransferState(loanId: string, handleErrorLocally = false): Observable<AssetTransferState> {
    return forkJoin({
      history: this.retrieveExternalAssetOwnerTransfers(loanId, handleErrorLocally),
      delayedSettlement: this.usesDelayedSettlement(loanId, handleErrorLocally)
    }).pipe(
      map(({ history: { transfers, complete }, delayedSettlement }) =>
        complete
          ? this.externalAssetOwner.transferState(transfers, delayedSettlement)
          : {
              transfers,
              delayedSettlement,
              current: null,
              commands: [],
              waitingWithoutCancel: false,
              transfersIncomplete: true
            }
      )
    );
  }

  /**
   * Whether a loan is sold through an intermediary. The settings copied to the loan at its first
   * sale win over those of its product. A Fineract without these settings only sells directly.
   * Null when the settings could not be read, so no sale is offered on a guess.
   */
  private usesDelayedSettlement(loanId: string, bypassCache: boolean): Observable<boolean | null> {
    return this.http
      .get<LoanAssetOwnerAttributes>(`${this.basePath}/loans/${loanId}/attributes`, {
        context: this.localErrors(bypassCache)
      })
      .pipe(
        // Older Fineract versions have product settings but no copy on the loan.
        catchError((error: unknown) => this.whenNotFound<LoanAssetOwnerAttributes | null>(error, null)),
        switchMap((copy) =>
          copy?.hasLoanLevelCopy
            ? of(copy.attributes)
            : this.loansService.getLoanAccountResource(loanId, '', true, bypassCache).pipe(
                switchMap((loan) => this.retrieveLoanProductAttributes(loan.loanProductId, bypassCache)),
                catchError((error: unknown) => this.whenNotFound<AssetOwnerAttribute[]>(error, []))
              )
        ),
        map((attributes) =>
          attributes.some(
            (attribute) =>
              attribute.attributeKey === SETTLEMENT_MODEL_ATTRIBUTE &&
              attribute.attributeValue?.toUpperCase() === DELAYED_SETTLEMENT
          )
        ),
        catchError(() => of(null))
      );
  }

  /** Uses `fallback` when Fineract does not have the endpoint, and passes on every other error. */
  private whenNotFound<T>(error: unknown, fallback: T): Observable<T> {
    return error instanceof HttpErrorResponse && error.status === 404 ? of(fallback) : throwError(() => error);
  }

  /**
   * Leaves errors to the caller when it shows them, except an ended session, which still opens the login page.
   * Such a caller decides on the answer whether a loan is sold, so it is always read from the server.
   */
  private callerErrors(handleErrorLocally: boolean): HttpContext {
    return new HttpContext()
      .set(HANDLE_HTTP_ERROR_LOCALLY, handleErrorLocally)
      .set(HANDLE_SESSION_EXPIRY, handleErrorLocally)
      .set(BYPASS_HTTP_CACHE, handleErrorLocally);
  }

  private localErrors(bypassCache = false): HttpContext {
    return new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true).set(BYPASS_HTTP_CACHE, bypassCache);
  }
}
