/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpHeaders, HttpParams } from '@angular/common/http';
import { BYPASS_HTTP_CACHE, READ_ONLY_REQUEST } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';

/** rxjs Imports */
import { Observable, catchError, map, of, switchMap } from 'rxjs';

import { SystemService } from 'app/system/system.service';
import { AcquisitionBoard, AcquisitionFileIndex } from './models/acquisition-board.model';
import { ForceWithdrawalSetting } from './models/force-withdrawal-setting.model';
import { OnHoldFundsPage } from './models/on-hold-fund.model';
import { SavingsTransactionsPage, SavingsTransactionsSearch } from './models/savings-transactions-search.model';

export interface SinpeSubscriptionPayload {
  clientId: string | number;
  phoneNumber: string;
  iban: string;
  otp: string;
}

export interface SinpeDeleteSubscriptionPayload {
  clientId: string | number;
  otp: string;
}

export interface SinpeLinkedPhone {
  savingsAccountId: string | number;
  iban?: string | null;
  maskedIban?: string | null;
  mobileNumber?: string | null;
  status?: string | null;
}

/**
 * Savings Service.
 */
@Injectable({
  providedIn: 'root'
})
export class SavingsService {
  private http = inject(HttpClient);
  private systemService = inject(SystemService);

  /**
   * @param {string} savingAccountId is saving account's Id.
   * @returns {Observable<any>}
   */
  getSavingsTransactionTemplateResource(savingAccountId: string): Observable<any> {
    return this.http.get(`/savingsaccounts/${savingAccountId}/transactions/template`);
  }

  /**
   * @param {string} savingAccountId saving account id.
   * @returns {Observable<any>}
   */
  getSavingsChargeTemplateResource(savingAccountId: string): Observable<any> {
    return this.http.get(`/savingsaccounts/${savingAccountId}/charges/template`);
  }

  /**
   * @param {any} savingsCharge to apply on a savings Account.
   * @returns {Observable<any>}
   */
  createSavingsCharge(savingAccountId: string, resourceType: string, savingsCharge: any): Observable<any> {
    return this.http.post(`/savingsaccounts/${savingAccountId}/${resourceType}`, savingsCharge);
  }

  /**
   * @param {string} chargeId Charge ID of charge.
   * @returns {Observable<any>} Charge.
   */
  getChargeTemplate(chargeId: string): Observable<any> {
    const params = { template: 'true' };
    return this.http.get(`/charges/${chargeId}`, { params: params });
  }

  /**
   * Returns the account with its charges, but without its transactions: that list grows with every
   * transaction, so read it one page at a time with `searchSavingsTransactions`.
   * @param accountId Savings Account Id of account to get data for.
   * @returns {Observable<any>} Savings data.
   */
  getSavingsAccountData(accountId: string): Observable<any> {
    const httpParams = new HttpParams().set('associations', 'charges');
    return this.http.get(`/savingsaccounts/${accountId}`, { params: httpParams });
  }

  /**
   * Returns one page of the transactions that match the filters.
   * @param {string | number} accountId Savings account id.
   * @param {SavingsTransactionsSearch} search Page, sort order and filters.
   * @returns {Observable<SavingsTransactionsPage>}
   */
  searchSavingsTransactions(
    accountId: string | number,
    search: SavingsTransactionsSearch
  ): Observable<SavingsTransactionsPage> {
    // Fineract reads offset as a page number here, not as a number of rows to skip.
    let params = new HttpParams()
      .set('offset', search.pageIndex)
      .set('limit', search.pageSize)
      .set('locale', 'en')
      .set('dateFormat', 'yyyy-MM-dd');
    if (search.sortOrder === 'asc') {
      // The default order is newest first. Transactions of the same day need the id to keep a fixed order.
      params = params.set('orderBy', 'transactionDate,id').set('sortOrder', 'ASC');
    }
    if (search.fromDate) {
      params = params.set('fromDate', search.fromDate);
    }
    if (search.toDate) {
      params = params.set('toDate', search.toDate);
    }
    if (search.fromAmount != null) {
      params = params.set('fromAmount', search.fromAmount);
    }
    if (search.toAmount != null) {
      params = params.set('toAmount', search.toAmount);
    }
    if (search.types?.length) {
      params = params.set('types', search.types.join(','));
    }
    if (search.entryType) {
      params = params.set(search.entryType, true);
    }
    return this.http.get<SavingsTransactionsPage>(`/savingsaccounts/${accountId}/transactions/search`, { params });
  }

  /**
   * Returns one page of the holds and releases of savings that guarantee loans, newest first.
   * The page that asks for them shows its own error, so no alert is shown.
   * @param {string | number} accountId Savings account id.
   * @param {number} pageIndex Zero-based page number.
   * @param {number} pageSize Rows per page.
   * @returns {Observable<OnHoldFundsPage>}
   */
  getOnHoldFunds(accountId: string | number, pageIndex: number, pageSize: number): Observable<OnHoldFundsPage> {
    // Without an order the rows come back in any order, so a page could repeat or miss some.
    const params = new HttpParams()
      .set('offset', pageIndex * pageSize)
      .set('limit', pageSize)
      .set('orderBy', 'tr.id')
      .set('sortOrder', 'DESC');
    return this.http.get<OnHoldFundsPage>(`/savingsaccounts/${accountId}/onholdtransactions`, {
      params,
      context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
    });
  }

  /**
   * Returns the external ids of some transactions, by transaction id. The transactions search leaves them out.
   * No alert is shown when the request fails, since the list can be used without them.
   * @param {string | number} accountId Savings account id.
   * @param {number[]} transactionIds Transactions to look up.
   * @returns {Observable<Map<number, string>>}
   */
  getSavingsTransactionExternalIds(
    accountId: string | number,
    transactionIds: number[]
  ): Observable<Map<number, string>> {
    const query = {
      request: {
        baseQuery: {
          columnFilters: [{ column: 'id', filters: [{ operator: 'IN', values: transactionIds.map(String) }] }],
          resultColumns: [
            'id',
            'external_id'
          ]
        }
      },
      page: 0,
      size: transactionIds.length,
      locale: 'en',
      dateFormat: 'yyyy-MM-dd'
    };
    return this.http
      .post<{
        content: { id: number; external_id?: string }[];
      }>(`/savingsaccounts/${accountId}/transactions/query`, query, {
        context: new HttpContext().set(READ_ONLY_REQUEST, true).set(HANDLE_HTTP_ERROR_LOCALLY, true)
      })
      .pipe(
        map(
          (page) =>
            new Map(
              page.content
                .filter((row) => row.external_id)
                .map(
                  (row) => [
                      row.id,
                      row.external_id
                    ] as const
                )
            )
        )
      );
  }

  /**
   * Retrieves the backend-owned acquisition status for a client's savings account.
   * The board tracks a live process, so the read always reaches the server instead of the HTTP cache.
   * @param clientId Client id that owns the savings account.
   * @param savingsAccountId Savings account id.
   * @returns Acquisition board returned by the savings plugin.
   */
  getAcquisitionBoard(clientId: string | number, savingsAccountId: string | number): Observable<AcquisitionBoard> {
    return this.readAcquisition<AcquisitionBoard>(clientId, savingsAccountId, 'acquisition-board');
  }

  /**
   * Every successful call is logged by the backend as an access to the file of the customer, so call it only when
   * the user asks for the index.
   *
   * @param clientId Client id that owns the savings account.
   * @param savingsAccountId Savings account id.
   * @returns System, external ID and custodian of each document, never the documents.
   */
  getAcquisitionFileIndex(
    clientId: string | number,
    savingsAccountId: string | number
  ): Observable<AcquisitionFileIndex> {
    return this.readAcquisition<AcquisitionFileIndex>(clientId, savingsAccountId, 'acquisition-board/file-index');
  }

  /**
   * The tab shows every failure itself, also those of its automatic refresh, so none may raise a global alert.
   * `skipErrorHandler` leaves out only one of the two registrations of the error handler; the context silences the
   * other. An expired session is still handled as usual.
   */
  private readAcquisition<T>(clientId: string | number, savingsAccountId: string | number, resource: string) {
    const configurableHttp = this.http as HttpClient & { skipErrorHandler?: () => HttpClient };
    const http = configurableHttp.skipErrorHandler ? configurableHttp.skipErrorHandler() : this.http;
    return http.get<T>(`/v2/onboarding/cases/${clientId}/accounts/${savingsAccountId}/${resource}`, {
      context: new HttpContext()
        .set(BYPASS_HTTP_CACHE, true)
        .set(HANDLE_HTTP_ERROR_LOCALLY, true)
        .set(HANDLE_SESSION_EXPIRY, true)
    });
  }

  /**
   * @param accountId Savings Account Id of account to get data for.
   * @returns {Observable<any>} Savings account and template.
   */
  getSavingsAccountAndTemplate(accountId: string, template: boolean): Observable<any> {
    if (!template) {
      return this.getSavingsAccountData(accountId);
    }

    return this.getSavingsAccountData(accountId).pipe(
      switchMap((savingsAccountData: any) => {
        const entityId = savingsAccountData.groupId || savingsAccountData.clientId;
        const isGroup = !!savingsAccountData.groupId;

        return this.getSavingsAccountTemplate(entityId, savingsAccountData.savingsProductId, isGroup).pipe(
          map((savingsAccountTemplate: any) => ({
            ...savingsAccountData,
            productOptions: savingsAccountTemplate.productOptions
          }))
        );
      })
    );
  }

  /**
   * @param {string | number} clientId Client id that owns the savings account.
   * @param {string} mobileNumber Normalized 8 digit phone number.
   * @returns {Observable<any>}
   */
  requestSinpeEnrollment(clientId: string | number, mobileNumber: string): Observable<any> {
    return this.http.post('/v2/sinpe/enrollment/request', {
      clientId: clientId,
      mobileNumber: mobileNumber
    });
  }

  /**
   * @param {string} phoneNumber Normalized 8 digit phone number.
   * @returns {Observable<any>}
   */
  verifySinpeEnrollmentPhone(phoneNumber: string): Observable<any> {
    return this.http.get(`/v2/sinpe/enrollment/phone/${phoneNumber}`);
  }

  /**
   * @param {string | number} savingsAccountId Savings account id.
   * @returns {Observable<SinpeLinkedPhone[]>}
   */
  getLinkedSinpePhones(savingsAccountId: string | number): Observable<SinpeLinkedPhone[]> {
    return this.http.get<SinpeLinkedPhone[]>(`/v2/sinpe/enrollment/savingsaccounts/${savingsAccountId}/phones`);
  }

  /**
   * @param {SinpeSubscriptionPayload} payload Fast payment subscription payload.
   * @returns {Observable<any>}
   */
  createSinpeSubscription(payload: SinpeSubscriptionPayload): Observable<any> {
    return this.http.post('/v2/sinpe/enrollment/subscription', payload);
  }

  /**
   * @param {string} phoneNumber Normalized 8 digit phone number.
   * @param {SinpeDeleteSubscriptionPayload} payload Delete subscription payload.
   * @returns {Observable<any>}
   */
  deleteSinpeSubscription(phoneNumber: string, payload: SinpeDeleteSubscriptionPayload): Observable<any> {
    return this.http.delete(`/v2/sinpe/enrollment/subscription/${phoneNumber}`, { body: payload });
  }

  /**
   * @param clientId Client Id
   * @param clientName Client Name
   * @param fromAccountId Account Id
   * @param locale Locale
   * @param dateFormat Date Format
   * @returns {Observable<any>} Standing Instructions
   */
  getStandingInstructions(
    clientId: string,
    clientName: string,
    fromAccountId: string,
    locale: string,
    dateFormat: string
  ): Observable<any> {
    const httpParams = new HttpParams()
      .set('clientId', clientId)
      .set('clientName', clientName)
      .set('fromAccountId', fromAccountId)
      .set('fromAccountType', '2')
      .set('locale', locale)
      .set('dateFormat', dateFormat);
    return this.http.get(`/standinginstructions`, { params: httpParams });
  }

  /**
   * @returns {Observable<any>}
   */
  getSavingsDatatables(): Observable<any> {
    const httpParams = new HttpParams().set('apptable', 'm_savings_account');
    return this.http.get(`/datatables`, { params: httpParams });
  }

  /**
   * @param accountId account Id of savings account to get datatable for.
   * @param datatableName Data table name.
   * @returns {Observable<any>}
   */
  getSavingsDatatable(accountId: string, datatableName: string): Observable<any> {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.get(`/datatables/${datatableName}/${accountId}`, { params: httpParams });
  }

  /**
   * @returns {Observable<any>}
   */
  getSavingsTransactionDatatables(): Observable<any> {
    const httpParams = new HttpParams().set('apptable', 'm_savings_account_transaction');
    return this.http.get(`/datatables`, { params: httpParams });
  }

  /**
   * @param accountId account Id of savings account to get datatable for.
   * @param datatableName Data table name.
   * @returns {Observable<any>}
   */
  getSavingsTransactionDatatable(transactionId: string, datatableName: string): Observable<any> {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.get(`/datatables/${datatableName}/${transactionId}`, { params: httpParams });
  }

  /**
   * @param accountId account Id of savings account to get add datatable entry for.
   * @param datatableName Data Table name.
   * @param data Data.
   * @returns {Observable<any>}
   */
  addSavingsDatatableEntry(accountId: string, datatableName: string, data: any): Observable<any> {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.post(`/datatables/${datatableName}/${accountId}`, data, { params: httpParams });
  }

  /**
   * @param accountId account Id of savings account to get add datatable entry for.
   * @param datatableName Data Table name.
   * @param data Data.
   * @returns {Observable<any>}
   */
  editSavingsDatatableEntry(accountId: string, datatableName: string, data: any): Observable<any> {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.put(`/datatables/${datatableName}/${accountId}`, data, { params: httpParams });
  }

  /**
   * @param accountId account Id of savings account to get add datatable entry for.
   * @param datatableName Data Table name.
   * @returns {Observable<any>}
   */
  deleteDatatableContent(accountId: string, datatableName: string): Observable<any> {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.delete(`/datatables/${datatableName}/${accountId}`, { params: httpParams });
  }

  /**
   * @param entityId Entity Id assosciated with savings account.
   * @returns {Observable<any>} Savings account template.
   */
  getSavingsAccountTemplate(entityId: string, productId?: string, isGroup?: boolean): Observable<any> {
    let httpParams = new HttpParams().set(isGroup ? 'groupId' : 'clientId', entityId);
    httpParams = productId ? httpParams.set('productId', productId) : httpParams;
    return this.http.get('/savingsaccounts/template', { params: httpParams });
  }

  /**
   * @param {any} savingsAccount Savings Account
   * @returns {Observable<any>}
   */
  createSavingsAccount(savingsAccount: any, idempotencyKey?: string): Observable<any> {
    let headers = new HttpHeaders();
    if (idempotencyKey) {
      headers = headers.set('Idempotency-Key', idempotencyKey);
    }
    return this.http.post('/savingsaccounts', savingsAccount, { headers });
  }

  /**
   * @param {any} savingsAccount Savings Account
   * @returns {Observable<any>}
   */
  updateSavingsAccount(accountId: string, savingsAccount: any): Observable<any> {
    return this.http.put(`/savingsaccounts/${accountId}`, savingsAccount);
  }

  /**
   * @param {string} accountId savings account Id
   * @returns {Observable<any>}
   */
  deleteSavingsAccount(accountId: string): Observable<any> {
    return this.http.delete(`/savingsaccounts/${accountId}`);
  }

  /**
   * @param {string} accountId Savings Account Id
   * @param {string} command Command
   * @param {any} data Data
   * @returns {Observable<any>}
   */
  executeSavingsAccountCommand(accountId: string, command: string, data: any): Observable<any> {
    const httpParams = new HttpParams().set('command', command);
    return this.http.post(`/savingsaccounts/${accountId}`, data, { params: httpParams });
  }

  /**
   * @param {string} accountId Savings Account Id
   * @param {string} command Command
   * @param {any} data Data
   * @returns {Observable<any>}
   */
  executeSavingsAccountUpdateCommand(accountId: string, command: string, data: any): Observable<any> {
    const httpParams = new HttpParams().set('command', command);
    return this.http.put(`/savingsaccounts/${accountId}`, data, { params: httpParams });
  }

  /**
   * @param {string} accountId Savings Account Id
   * @param {string} transactionId Transaction Id
   * @param {boolean} handleErrorLocally True when the caller deals with a failure, so no alert is shown.
   * @returns {Observable<any>}
   */
  getSavingsAccountTransaction(accountId: string, transactionId: string, handleErrorLocally = false): Observable<any> {
    return this.http.get(`/savingsaccounts/${accountId}/transactions/${transactionId}`, {
      context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, handleErrorLocally)
    });
  }

  /**
   * @param {string} accountId Savings Account Id
   * @param {string} transactionId Transaction Id
   * @returns {Observable<any>}
   */
  getSavingsAccountTransactionTemplate(accountId: string, transactionId: string): Observable<any> {
    const httpParams = new HttpParams().set('template', 'true');
    return this.http.get(`/savingsaccounts/${accountId}/transactions/${transactionId}`, { params: httpParams });
  }

  /**
   * @param {string} accountId Savings Account Id
   * @param {string} command Command
   * @param {any} data Data
   * @param {string} transactionId Transaction Id
   * @returns {Observable<any>}
   */
  executeSavingsAccountTransactionsCommand(
    accountId: string,
    command: string,
    data: any,
    transactionId?: any
  ): Observable<any> {
    const httpParams = new HttpParams().set('command', command);
    if (transactionId) {
      return this.http.post(`/savingsaccounts/${accountId}/transactions/${transactionId}`, data, {
        params: httpParams
      });
    }
    return this.http.post(`/savingsaccounts/${accountId}/transactions`, data, { params: httpParams });
  }

  /**
   * Reads whether withdrawals can be forced, and how far below zero. A user who may not read global
   * configurations, or a server without the setting, gets it as disabled, without an error alert.
   * Any other failure is marked, so that the page can offer to read the setting again. The server reads
   * a negative limit as its absolute value, so -100 and 100 mean the same.
   */
  getForceWithdrawalSetting(): Observable<ForceWithdrawalSetting> {
    return this.systemService.getConfigurationByName('allow-force-withdrawal-on-savings-account', true).pipe(
      map((configuration) => ({
        enabled: configuration?.enabled === true,
        limit: Math.abs(configuration?.value ?? 0)
      })),
      catchError((error) =>
        of({
          enabled: false,
          limit: 0,
          lookupFailed: ![
            401,
            403,
            404
          ].includes(error?.status)
        })
      )
    );
  }

  /**
   * Withdraws money even when that takes the account below zero, up to the limit of the global setting.
   * @param accountId Savings Account Id
   * @param data Transaction data
   * @param idempotencyKey Reuse it only to retry this exact request
   */
  forceWithdrawal(accountId: string, data: Record<string, unknown>, idempotencyKey: string): Observable<any> {
    return this.http.post(`/savingsaccounts/${accountId}/transactions`, data, {
      params: new HttpParams().set('command', 'force-withdrawal'),
      headers: { 'Idempotency-Key': idempotencyKey }
    });
  }

  /**
   * @param {string} accountId savings account Id
   * @param {string} chargeId savings charge Id
   * @returns {Observable<any>}
   */
  getSavingsAccountCharge(accountId: string, chargeId: string): Observable<any> {
    return this.http.get(`/savingsaccounts/${accountId}/charges/${chargeId}`);
  }

  /**
   * @param {string} accountId Savings Account Id
   * @param {string} command Command
   * @param {any} data Data
   * @param {string} chargeId Charge Id
   * @returns {Observable<any>}
   */
  executeSavingsAccountChargesCommand(accountId: string, command: string, data: any, chargeId: any): Observable<any> {
    const httpParams = new HttpParams().set('command', command);
    return this.http.post(`/savingsaccounts/${accountId}/charges/${chargeId}`, data, { params: httpParams });
  }

  /**
   * @param {string} accountId  Savings Account Id
   * @param {any} data Charge Data
   * @param {any} chargeId Charge Id
   * @returns {Observable<any>}
   */
  editSavingsAccountCharge(accountId: string, data: any, chargeId: any): Observable<any> {
    return this.http.put(`/savingsaccounts/${accountId}/charges/${chargeId}`, data);
  }

  /**
   * @param {string} accountId  Savings Account Id
   * @param {any} chargeId Charge Id
   * @returns {Observable<any>}
   */
  deleteSavingsAccountCharge(accountId: string, chargeId: any): Observable<any> {
    return this.http.delete(`/savingsaccounts/${accountId}/charges/${chargeId}`);
  }

  /**
   * @param {any} gsimData GSIM Account Data
   * @returns {Observable<any>}
   */
  createGsimAcccount(gsimData: any): Observable<any> {
    return this.http.post(`/savingsaccounts/gsim`, gsimData);
  }

  /**
   * @param savingAccountId Savings Id
   * @returns The notes for particular loan
   */
  getSavingsNotes(savingAccountId: string): Observable<any> {
    return this.http.get(`/savings/${savingAccountId}/notes`);
  }

  /**
   * Adds a note to the particular Savings Id
   * @param savingAccountId Savings ID
   * @param noteData Note Data to be added
   * @returns {Observable<any>}
   */
  createSavingsNote(savingAccountId: string, noteData: any): Observable<any> {
    return this.http.post(`/savings/${savingAccountId}/notes`, noteData);
  }

  /**
   * Edits the Savings Note
   * @param savingAccountId Savings ID
   * @param noteId Note ID
   * @param noteData Note Data
   */
  editSavingsNote(savingAccountId: string, noteId: string, noteData: any) {
    return this.http.put(`/savings/${savingAccountId}/notes/${noteId}`, noteData);
  }

  /**
   * Deletes the particular Note
   * @param savingAccountId Savings ID
   * @param noteId Note ID
   */
  deleteSavingsNote(savingAccountId: string, noteId: string) {
    return this.http.delete(`/savings/${savingAccountId}/notes/${noteId}`);
  }

  /**
   * @param savingAccountId Savings Account Id of account to get data for.
   * @returns {Observable<any>} Savings data.
   */
  getSavingsDocuments(savingAccountId: any): Observable<any> {
    return this.http.get(`/savings/${savingAccountId}/documents`);
  }

  downloadSavingsDocument(parentEntityId: string, documentId: string) {
    return this.http.get(`/savings/${parentEntityId}/documents/${documentId}/attachment`, { responseType: 'blob' });
  }

  deleteSavingsDocument(savingAccountId: any, documentId: any): Observable<any> {
    return this.http.delete(`/savings/${savingAccountId}/documents/${documentId}`);
  }

  loadSavingsDocument(savingAccountId: any, data: any): Observable<any> {
    return this.http.post(`/savings/${savingAccountId}/documents`, data);
  }
}
