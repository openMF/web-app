/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpParams, HttpHeaders } from '@angular/common/http';

/** rxjs Imports */
import { EMPTY, Observable, from, of, throwError } from 'rxjs';
import { catchError, expand, map, mergeMap, reduce, switchMap } from 'rxjs/operators';

import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';

import { GuaranteedLoan, GuaranteedLoanAccount, ObligeeDetails } from './models/guaranteed-loan.model';

/** How many loans of a guarantor are looked up at the same time. */
const PARALLEL_LOAN_LOOKUPS = 4;

/** A savings account in the client's account overview. Fineract leaves out zero balances. */
export interface ClientSavingsAccount {
  id: number;
  accountNo: string;
  productName?: string;
  currency?: { code?: string };
  accountBalance?: number;
  availableBalance?: number;
  status?: { active?: boolean };
  subStatus?: { block?: boolean; blockDebit?: boolean };
  depositType?: { id?: number };
}

/** The most client transactions that Fineract returns at a time. */
const CLIENT_TRANSACTIONS_PAGE_SIZE = 100;

interface ClientTransactionsPage {
  totalFilteredRecords: number;
  pageItems: { clientChargeId?: number; savingsTransactionId?: number }[];
}

export interface ClientIdentifierPayload {
  documentTypeId: number | string;
  documentKey: string;
  description?: string;
  dateFormat: string;
  locale: string;
  issuanceDate: string | null;
  expiryDate: string | null;
  status?: 'Active' | 'Inactive';
}

/**
 * Clients service.
 */
export type ClientSearchStatus =
  'PENDING' | 'ACTIVE' | 'TRANSFER_IN_PROGRESS' | 'TRANSFER_ON_HOLD' | 'CLOSED' | 'REJECTED' | 'WITHDRAWN';

@Injectable({
  providedIn: 'root'
})
export class ClientsService {
  private http = inject(HttpClient);

  private isValidDocumentId(documentId: string | number | null | undefined): boolean {
    const parsedDocumentId = Number(documentId);
    return Number.isFinite(parsedDocumentId) && parsedDocumentId > 0;
  }

  private invalidDocumentIdError(): Observable<never> {
    return throwError(() => new Error('Invalid client document id.'));
  }

  getFilteredClients(
    orderBy: string,
    sortOrder: string,
    orphansOnly: boolean,
    displayName: string,
    officeId?: any
  ): Observable<any> {
    let httpParams = new HttpParams()
      .set('displayName', displayName)
      .set('orphansOnly', orphansOnly.toString())
      .set('sortOrder', sortOrder)
      .set('orderBy', orderBy);
    if (officeId) {
      httpParams = httpParams.set('officeId', officeId);
    }
    return this.http.get('/clients', { params: httpParams });
  }

  getClients(orderBy: string, sortOrder: string, offset: number, limit: number): Observable<any> {
    const httpParams = new HttpParams()
      .set('offset', offset.toString())
      .set('limit', limit.toString())
      .set('sortOrder', sortOrder)
      .set('orderBy', orderBy);
    return this.http.get('/clients', { params: httpParams });
  }

  getClientTemplate(): Observable<any> {
    return this.http.get('/clients/template');
  }

  getClientWithOfficeTemplate(officeId: number): Observable<any> {
    return this.http.get(`/clients/template?officeId=${officeId}&staffInSelectedOfficeOnly=true`);
  }

  getClientData(clientId: string) {
    return this.http.get(`/clients/${clientId}`);
  }

  /**
   * Reads only a client's ID and legal form. A denied or failed read is reported to the
   * caller instead of raising a global alert, so callers can show the value as unavailable.
   */
  getClientLegalForm(clientId: number): Observable<{ id?: number; legalForm?: { id?: number } }> {
    return this.http.get<{ id?: number; legalForm?: { id?: number } }>(`/clients/${clientId}`, {
      params: new HttpParams().set('fields', 'id,legalForm'),
      context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
    });
  }

  createClient(client: any, idempotencyKey?: string) {
    let headers = new HttpHeaders();
    if (idempotencyKey) {
      headers = headers.set('Idempotency-Key', idempotencyKey);
    }
    return this.http.post(`/clients`, client, { headers });
  }

  updateClient(clientId: string, client: any) {
    return this.http.put(`/clients/${clientId}`, client);
  }

  deleteClient(clientId: string) {
    return this.http.delete(`/clients/${clientId}`);
  }

  getClientDataAndTemplate(clientId: string) {
    const httpParams = new HttpParams().set('template', 'true').set('staffInSelectedOfficeOnly', 'true');
    return this.http.get(`/clients/${clientId}`, { params: httpParams });
  }

  getClientDatatables() {
    const httpParams = new HttpParams().set('apptable', 'm_client');
    return this.http.get(`/datatables`, { params: httpParams });
  }

  getClientDatatable(clientId: string, datatableName: string) {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.get(`/datatables/${datatableName}/${clientId}`, { params: httpParams });
  }

  addClientDatatableEntry(clientId: string, datatableName: string, data: any) {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.post(`/datatables/${datatableName}/${clientId}`, data, { params: httpParams });
  }

  editClientDatatableEntry(clientId: string, datatableName: string, data: any) {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.put(`/datatables/${datatableName}/${clientId}`, data, { params: httpParams });
  }

  deleteDatatableContent(clientId: string, datatableName: string) {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.delete(`/datatables/${datatableName}/${clientId}`, { params: httpParams });
  }

  getClientAccountData(clientId: string) {
    return this.http.get(`/clients/${clientId}/accounts`);
  }

  /**
   * Reads the client's savings, fixed and recurring deposit accounts with their current balances.
   * A failed read is left to the caller instead of raising a global alert.
   */
  getClientSavingsAccounts(clientId: string | number): Observable<ClientSavingsAccount[]> {
    return this.http
      .get<{ savingsAccounts?: ClientSavingsAccount[] }>(`/clients/${clientId}/accounts`, {
        params: new HttpParams().set('fields', 'savingsAccounts'),
        context: new HttpContext().set(BYPASS_HTTP_CACHE, true).set(HANDLE_HTTP_ERROR_LOCALLY, true)
      })
      .pipe(map((accounts) => accounts?.savingsAccounts ?? []));
  }

  /**
   * Reads which savings withdrawals paid a charge of the client, as charge id per savings transaction id.
   * Fineract returns at most 100 transactions at a time, so every page is read. If one of them fails, the
   * whole read fails, as a part of the list would hide charges. The failure is left to the caller instead
   * of raising a global alert.
   */
  getChargesPaidFromSavings(clientId: string | number): Observable<Map<number, number>> {
    return this.getClientTransactionsPage(clientId, 0).pipe(
      map((page) => ({ page, read: page.pageItems.length })),
      expand(({ page, read }) =>
        // An empty page ends the list even when the total says that there is more.
        page.pageItems.length && read < page.totalFilteredRecords
          ? this.getClientTransactionsPage(clientId, read).pipe(
              map((next) => ({ page: next, read: read + next.pageItems.length }))
            )
          : EMPTY
      ),
      reduce((charges, { page }) => {
        for (const { savingsTransactionId, clientChargeId } of page.pageItems) {
          if (savingsTransactionId != null && clientChargeId != null) {
            charges.set(savingsTransactionId, clientChargeId);
          }
        }
        return charges;
      }, new Map<number, number>())
    );
  }

  private getClientTransactionsPage(clientId: string | number, offset: number): Observable<ClientTransactionsPage> {
    return this.http.get<ClientTransactionsPage>(`/clients/${clientId}/transactions`, {
      params: new HttpParams().set('offset', offset).set('limit', CLIENT_TRANSACTIONS_PAGE_SIZE),
      context: new HttpContext().set(BYPASS_HTTP_CACHE, true).set(HANDLE_HTTP_ERROR_LOCALLY, true)
    });
  }

  getClientChargesData(clientId: string) {
    const httpParams = new HttpParams().set('pendingPayment', 'true');
    return this.http.get(`/clients/${clientId}/charges`, { params: httpParams });
  }

  getSelectedChargeData(clientId: string, chargeId: string) {
    const httpParams = new HttpParams().set('associations', 'all');
    return this.http.get(`/clients/${clientId}/charges/${chargeId}`, { params: httpParams });
  }

  /**
   * @param chargeData Charge Data to be waived.
   */
  waiveClientCharge(chargeData: any) {
    const httpParams = new HttpParams().set('command', 'waive');
    return this.http.post(`/clients/${chargeData.clientId}/charges/${chargeData.resourceType}`, chargeData, {
      params: httpParams
    });
  }

  getAllClientCharges(clientId: string) {
    return this.http.get(`/clients/${clientId}/charges`);
  }

  /**
   * @param transactionData Transaction Data to be undone.
   */
  undoTransaction(transactionData: any) {
    const httpParams = new HttpParams().set('command', 'undo');
    return this.http.post(
      `/clients/${transactionData.clientId}/transactions/${transactionData.transactionId}`,
      transactionData,
      { params: httpParams }
    );
  }

  /**
   * @param clientId Client Id of the relevant charge.
   * @param chargeId Charge Id to be deleted.
   */
  deleteCharge(clientId: string, chargeId: string) {
    return this.http.delete(`/clients/${clientId}/charges/${chargeId}?associations=all`);
  }

  /*
   * @param clientId Client Id of payer.
   * @param chargeId Charge Id of the charge to be paid.
   */
  getClientTransactionPay(clientId: string, chargeId: string) {
    return this.http.get(`/clients/${clientId}/charges/${chargeId}`);
  }

  /**
   * @param clientId Client Id of the payment.
   * @param chargeId Charge Id of the payment.
   * @param payment  Client Payment data.
   */
  payClientCharge(clientId: string, chargeId: string, payment: any) {
    const httpParams = new HttpParams().set('command', 'paycharge');
    return this.http.post(`/clients/${clientId}/charges/${chargeId}`, payment, {
      params: httpParams
    });
  }

  getClientSummary(clientId: string) {
    const httpParams = new HttpParams().set('R_clientId', clientId).set('genericResultSet', 'false');
    return this.http.get(`/runreports/ClientSummary`, { params: httpParams });
  }

  getClientProfileImage(clientId: string) {
    const httpParams = new HttpParams().set('maxHeight', '150');
    // Keep it simple since our interceptor will handle the 404 errors
    return this.http
      .get(`/clients/${clientId}/images`, {
        params: httpParams,
        responseType: 'text'
      })
      .pipe(
        // Handle the error here and return null when no image is found (404)
        catchError((error) => {
          if (error.status === 404) {
            // Client has no profile image - return null without propagating error
            return of(null);
          }
          // For other errors, rethrow the error
          return throwError(() => error);
        })
      );
  }

  uploadClientProfileImage(clientId: string, image: File) {
    const formData = new FormData();
    formData.append('file', image);
    formData.append('filename', 'file');
    return this.http.post(`/clients/${clientId}/images`, formData);
  }

  uploadCapturedClientProfileImage(clientId: string, imageURL: string) {
    return this.http.post(`/clients/${clientId}/images`, imageURL);
  }

  deleteClientProfileImage(clientId: string) {
    return this.http.delete(`/clients/${clientId}/images`);
  }

  uploadClientSignatureImage(clientId: string, signature: File) {
    const formData = new FormData();
    formData.append('file', signature);
    formData.append('name', 'clientSignature');
    formData.append('description', 'Client signature');
    return this.http.post(`/clients/${clientId}/documents`, formData);
  }

  getClientSignatureImage(clientId: string, documentId: string | number | null | undefined) {
    if (!this.isValidDocumentId(documentId)) {
      return this.invalidDocumentIdError();
    }
    return this.http.get(`/clients/${clientId}/documents/${documentId}/attachment`, { responseType: 'blob' });
  }

  getClientFamilyMembers(clientId: string) {
    return this.http.get(`/clients/${clientId}/familymembers`);
  }

  getClientFamilyMember(clientId: string, familyMemberId: string) {
    return this.http.get(`/clients/${clientId}/familymembers/${familyMemberId}`);
  }

  addFamilyMember(clientId: string, familyMemberData: any) {
    return this.http.post(`/clients/${clientId}/familymembers`, familyMemberData);
  }

  editFamilyMember(clientId: string, familyMemberId: any, familyMemberData: any) {
    return this.http.put(`/clients/${clientId}/familymembers/${familyMemberId}`, familyMemberData);
  }

  deleteFamilyMember(clientId: string, familyMemberId: string) {
    return this.http.delete(`/clients/${clientId}/familymembers/${familyMemberId}`);
  }

  getClientIdentifiers(clientId: string) {
    return this.http.get(`/clients/${clientId}/identifiers`);
  }

  getClientIdentifierTemplate(clientId: string) {
    return this.http.get(`/clients/${clientId}/identifiers/template`);
  }

  addClientIdentifier(clientId: string, identifierData: ClientIdentifierPayload) {
    return this.http.post(`/clients/${clientId}/identifiers`, identifierData);
  }

  editClientIdentifier(clientId: string, identifierId: string, identifierData: ClientIdentifierPayload) {
    return this.http.put(`/clients/${clientId}/identifiers/${identifierId}`, identifierData);
  }

  deleteClientIdentifier(clientId: string, identifierId: string) {
    return this.http.delete(`/clients/${clientId}/identifiers/${identifierId}`);
  }

  getClientIdentificationDocuments(documentId: string) {
    return this.http.get(`/client_identifiers/${documentId}/documents`);
  }

  downloadClientIdentificationDocument(parentEntityId: string, documentId: string) {
    return this.http.get(`/client_identifiers/${parentEntityId}/documents/${documentId}/attachment`, {
      responseType: 'blob'
    });
  }

  uploadClientIdentifierDocument(identifierId: string, documentData: any) {
    return this.http.post(`/client_identifiers/${identifierId}/documents`, documentData);
  }

  getClientDocuments(clientId: string) {
    return this.http.get(`/clients/${clientId}/documents`);
  }

  downloadClientDocument(parentEntityId: string, documentId: string | number | null | undefined) {
    if (!this.isValidDocumentId(documentId)) {
      return this.invalidDocumentIdError();
    }
    return this.http.get(`/clients/${parentEntityId}/documents/${documentId}/attachment`, { responseType: 'blob' });
  }

  uploadClientDocument(clientId: string, documentData: any) {
    return this.http.post(`/clients/${clientId}/documents`, documentData);
  }

  deleteClientDocument(parentEntityId: string, documentId: string | number | null | undefined) {
    if (!this.isValidDocumentId(documentId)) {
      return this.invalidDocumentIdError();
    }
    return this.http.delete(`/clients/${parentEntityId}/documents/${documentId}`);
  }

  /**
   * Returns the loans that the client guarantees with savings, with the id, status and currency of each loan.
   * The page that asks for them shows its own error, so no alert is shown.
   * @param {string} clientId Client id of the guarantor.
   * @returns {Observable<GuaranteedLoan[]>}
   */
  getGuaranteedLoans(clientId: string): Observable<GuaranteedLoan[]> {
    return this.http
      .get<ObligeeDetails[]>(`/clients/${clientId}/obligeedetails`, {
        context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
      })
      .pipe(
        switchMap((details) => {
          const rows = details ?? [];
          // A client can pledge savings for the same loan more than once.
          const accountNumbers = [...new Set(rows.map((row) => row.accountNumber))];
          return from(accountNumbers).pipe(
            mergeMap((accountNo) => this.findLoanByAccountNo(accountNo), PARALLEL_LOAN_LOOKUPS),
            reduce(
              (loans, loan) => (loan ? loans.set(loan.accountNo, loan) : loans),
              new Map<string, GuaranteedLoanAccount>()
            ),
            map((loans) => rows.map((row) => ({ ...row, loan: loans.get(row.accountNumber) })))
          );
        })
      );
  }

  /** The loan with this account number, or nothing when it can not be read: the pledge is shown without it. */
  private findLoanByAccountNo(accountNo: string): Observable<GuaranteedLoanAccount | undefined> {
    return this.http
      .get<{ pageItems: GuaranteedLoanAccount[] }>('/loans', {
        params: new HttpParams().set('accountNo', accountNo),
        context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true)
      })
      .pipe(
        map((page) => page?.pageItems?.find((loan) => loan.accountNo === accountNo)),
        catchError(() => of(undefined))
      );
  }

  getClientNotes(clientId: string) {
    return this.http.get(`/clients/${clientId}/notes`);
  }

  createClientNote(clientId: string, noteData: any) {
    return this.http.post(`/clients/${clientId}/notes`, noteData);
  }

  editClientNote(clientId: string, noteId: string, noteData: any) {
    return this.http.put(`/clients/${clientId}/notes/${noteId}`, noteData);
  }

  deleteClientNote(clientId: string, noteId: string) {
    return this.http.delete(`/clients/${clientId}/notes/${noteId}`);
  }

  getAddressFieldConfiguration() {
    return this.http.get(`/fieldconfiguration/ADDRESS`);
  }

  getClientAddressData(clientId: string, handleErrorLocally = false) {
    return this.http.get(`/client/${clientId}/addresses`, {
      context: new HttpContext().set(BYPASS_HTTP_CACHE, true).set(HANDLE_HTTP_ERROR_LOCALLY, handleErrorLocally)
    });
  }

  getClientAddressTemplate(clientId?: string) {
    return this.http.get(`/client/addresses/template`, {
      params: clientId ? new HttpParams().set('clientId', clientId) : undefined,
      context: new HttpContext().set(BYPASS_HTTP_CACHE, true)
    });
  }

  createClientAddress(clientId: string, addressTypeId: string, addressData: any, handleErrorLocally = false) {
    return this.http.post(`/client/${clientId}/addresses?type=${addressTypeId}`, addressData, {
      context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, handleErrorLocally)
    });
  }

  editClientAddress(clientId: string, addressTypeId: string, addressData: any, handleErrorLocally = false) {
    return this.http.put(`/client/${clientId}/addresses?type=${addressTypeId}`, addressData, {
      context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, handleErrorLocally)
    });
  }

  executeClientCommand(clientId: string, command: string, data: any): Observable<any> {
    const httpParams = new HttpParams().set('command', command);
    return this.http.post(`/clients/${clientId}`, data, { params: httpParams });
  }

  getClientCommandTemplate(command: string): Observable<any> {
    const httpParams = new HttpParams().set('commandParam', command);
    return this.http.get(`/clients/template`, { params: httpParams });
  }

  getClientTransferProposalDate(clientId: any): Observable<any> {
    return this.http.get(`/clients/${clientId}/transferproposaldate`);
  }

  getClientChargeTemplate(clientId: any): Observable<any> {
    return this.http.get(`/clients/${clientId}/charges/template`);
  }

  getChargeAndTemplate(chargeId: any): Observable<any> {
    const httpParams = new HttpParams().set('template', 'true');
    return this.http.get(`/charges/${chargeId}`, { params: httpParams });
  }

  createClientCharge(clientId: any, charge: any) {
    return this.http.post(`/clients/${clientId}/charges`, charge);
  }

  getClientReportTemplates() {
    const httpParams = new HttpParams().set('entityId', '0').set('typeId', '0');
    return this.http.get('/templates', { params: httpParams });
  }

  retrieveClientReportTemplate(templateId: string, clientId: string) {
    const httpParams = new HttpParams().set('clientId', clientId);
    return this.http.get(`/templates/${templateId}`, { params: httpParams, responseType: 'text' });
  }

  /**
   * @returns {Observable<any>} Offices data
   */
  getOffices(): Observable<any> {
    return this.http.get('/offices');
  }

  /**
   * returns the list of survey data of the particular Client
   * @param clientId
   */
  getSurveys(clientId: string) {
    return this.http.get(`/surveys/scorecards/clients/${clientId}`);
  }

  /**
   * returns the list of survey types and questions
   */
  getAllSurveysType() {
    return this.http.get('/surveys');
  }

  /**
   * returns the response from the post request for that survey
   * @param surveyId
   * @param surveyData Survey Data submitted by client
   */
  createNewSurvey(surveyId: Number, surveyData: any) {
    return this.http.post(`/surveys/scorecards/${surveyId}`, surveyData);
  }

  /**
   * @param userData User Data.
   */
  createSelfServiceUser(userData: any) {
    return this.http.post(`/users`, userData);
  }

  /**
   * @param clientId Client ID.
   * @param collateralData Collateral Data
   */
  createClientCollateral(clientId: any, collateralData: any) {
    return this.http.post(`/clients/${clientId}/collaterals`, collateralData);
  }

  /**
   * @param clientId Client ID.
   */
  getCollateralTemplate(clientId: any) {
    return this.http.get(`/clients/${clientId}/collaterals/template`);
  }

  searchByText(
    text: string,
    page: number,
    pageSize: number,
    sortAttribute: string = '',
    sortDirection: string = '',
    status: ClientSearchStatus[] = []
  ) {
    const request = {
      request: { text, ...(status.length ? { status } : {}) },
      page,
      size: pageSize,
      ...(sortAttribute && sortDirection
        ? {
            sorts: [
              { direction: sortDirection, property: sortAttribute },
              ...(sortAttribute === 'id' ? [] : [{ direction: 'asc', property: 'id' }])
            ]
          }
        : {})
    };
    return this.http.post('/v2/clients/search', request);
  }

  /**
   * Looks up a person by national ID through the Fineract backend, which calls the external system.
   *
   * @param externalId The National ID string (e.g. CURP)
   */
  lookupExternalNationalId(externalId: string): Observable<any> {
    return this.http.post(
      '/nationalid/lookup',
      { externalId },
      { context: new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true) }
    );
  }
}
