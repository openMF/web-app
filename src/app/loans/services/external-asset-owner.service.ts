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
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { LoansService } from '../loans.service';
import {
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
   * @returns {Observable<any>}
   */
  executeExternalAssetOwnerLoanCommand(loanId: string, data: any, command: string): Observable<any> {
    const httpParams = new HttpParams().set('command', command);
    return this.http.post(`${this.basePath}/transfers/loans/${loanId}`, data, { params: httpParams });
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
  retrieveExternalAssetOwnerTransfers(loanId: string): Observable<{ transfers: AssetTransfer[]; complete: boolean }> {
    const params = new HttpParams().set('loanId', loanId);
    const load = (pageParams: HttpParams) =>
      this.http.get<AssetTransferPage>(`${this.basePath}/transfers`, { params: pageParams });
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
  retrieveLoanProductAttributes(loanProductId: string | number): Observable<AssetOwnerAttribute[]> {
    return this.http
      .get<{ pageItems?: AssetOwnerAttribute[] }>(`${this.basePath}/loan-product/${loanProductId}/attributes`, {
        context: this.localErrors()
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

  /** Works out which asset transfers Fineract accepts next for a loan. */
  retrieveTransferState(loanId: string): Observable<AssetTransferState> {
    return forkJoin({
      history: this.retrieveExternalAssetOwnerTransfers(loanId),
      delayedSettlement: this.usesDelayedSettlement(loanId)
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
  private usesDelayedSettlement(loanId: string): Observable<boolean | null> {
    return this.http
      .get<LoanAssetOwnerAttributes>(`${this.basePath}/loans/${loanId}/attributes`, { context: this.localErrors() })
      .pipe(
        // Older Fineract versions have product settings but no copy on the loan.
        catchError((error: unknown) => this.whenNotFound<LoanAssetOwnerAttributes | null>(error, null)),
        switchMap((copy) =>
          copy?.hasLoanLevelCopy
            ? of(copy.attributes)
            : this.loansService.getLoanAccountResource(loanId, '', true).pipe(
                switchMap((loan) => this.retrieveLoanProductAttributes(loan.loanProductId)),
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

  private localErrors(): HttpContext {
    return new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true);
  }
}
