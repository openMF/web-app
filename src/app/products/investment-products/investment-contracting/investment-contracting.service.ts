/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ClientsService } from 'app/clients/clients.service';
import { investmentRequest } from '../investment-product.service';
import {
  ApplicationAudit,
  ApplicationInput,
  ApplicationReadiness,
  ApplicationTemplate,
  ApprovalRequest,
  BeneficiaryAllocation,
  BeneficiaryInput,
  BeneficiaryRevision,
  ContractPreparation,
  ContractReadiness,
  ContractTemplate,
  ContractVersion,
  CustomerDocument,
  Investment,
  InvestmentApplication,
  InvestmentPage,
  InvestmentQuery
} from './investment-contracting.models';

export const CONTRACTING_PAGE_SIZE = 20;

@Injectable({ providedIn: 'root' })
export class InvestmentContractingService {
  private readonly http = inject(HttpClient);
  private readonly clients = inject(ClientsService);
  private readonly root = '/v1/investment-applications';

  getTemplate() {
    return investmentRequest<ApplicationTemplate>(this.http, 'GET', this.root + '/template');
  }

  create(input: ApplicationInput, requestKey: string) {
    return investmentRequest<InvestmentApplication>(this.http, 'POST', this.root, { ...input, requestKey });
  }

  get(id: string, clientId: number) {
    return investmentRequest<InvestmentApplication>(this.http, 'GET', this.application(id)).pipe(
      map((application) => {
        // Office-level application access does not prove that this URL belongs to the selected customer.
        if (
          application?.applicationId !== id ||
          application.request?.clientId !== clientId ||
          !Number.isSafeInteger(application.revision) ||
          application.revision < 1
        ) {
          throw new Error('Investment.contracting.wrongApplication');
        }
        return application;
      })
    );
  }

  update(id: string, revision: number, input: ApplicationInput) {
    return investmentRequest<InvestmentApplication>(
      this.http,
      'PUT',
      this.application(id),
      input,
      this.revision(revision)
    );
  }

  /** The customer's investments, filtered, sorted and paged by the backend. */
  list({ status, ...query }: InvestmentQuery) {
    const fields = Object.entries(query).filter(
      ([
        ,
        value
      ]) => value !== undefined && value !== ''
    );
    let params = new HttpParams({ fromObject: Object.fromEntries(fields) as Record<string, string | number> });
    if (status?.length) params = params.set('status', status.join(','));
    return investmentRequest<InvestmentPage>(this.http, 'GET', this.root, undefined, params).pipe(
      map((page) => {
        if (
          !Number.isSafeInteger(page?.totalFilteredRecords) ||
          !Array.isArray(page.pageItems) ||
          page.pageItems.some((row) => row.clientId !== query.clientId)
        )
          throw new Error('Investment.invalidResponse');
        return page;
      })
    );
  }

  getInvestment(id: string) {
    return this.verified(id, investmentRequest<Investment>(this.http, 'GET', this.application(id) + '/investment'));
  }

  submit(id: string, expectedRevision: number) {
    return this.lifecycle(id, 'submit', { expectedRevision });
  }

  /** Authorizing opens and funds the native account in one backend transaction. */
  approve(id: string, expectedRevision: number, approval: ApprovalRequest) {
    return this.lifecycle(id, 'approve', { expectedRevision, ...approval });
  }

  sendBack(id: string, expectedRevision: number, reason: string) {
    return this.lifecycle(id, 'return', { expectedRevision, reason });
  }

  private lifecycle(id: string, action: string, body: object) {
    return this.verified(
      id,
      investmentRequest<Investment>(this.http, 'POST', this.application(id) + '/' + action, body)
    );
  }

  private verified(id: string, source: Observable<Investment>) {
    return source.pipe(
      map((investment) => {
        if (investment?.applicationId !== id) throw new Error('Investment.invalidResponse');
        return investment;
      })
    );
  }

  getCustomerDocuments(clientId: number): Observable<CustomerDocument[]> {
    return this.clients.getClientDocuments(String(clientId)) as Observable<CustomerDocument[]>;
  }

  downloadCustomerDocument(clientId: number, documentId: number): Observable<Blob> {
    return this.clients.downloadClientDocument(String(clientId), String(documentId)) as Observable<Blob>;
  }

  uploadCustomerDocument(clientId: number, file: File, name: string): Observable<{ resourceId?: number }> {
    const data = new FormData();
    data.append('name', name);
    data.append('file', file);
    return this.clients.uploadClientDocument(String(clientId), data) as Observable<{ resourceId?: number }>;
  }

  linkSignedDocument(id: string, version: number, documentId: number) {
    return investmentRequest<ContractReadiness>(
      this.http,
      'POST',
      this.application(id) + '/contracts/' + version + '/document',
      { documentId }
    );
  }

  getReadiness(id: string) {
    return investmentRequest<ApplicationReadiness>(this.http, 'GET', this.application(id) + '/readiness');
  }

  validate(id: string) {
    return investmentRequest<ApplicationReadiness>(this.http, 'POST', this.application(id) + '/validate');
  }

  getApplicationAudit(id: string, after = 0) {
    return investmentRequest<ApplicationAudit[]>(
      this.http,
      'GET',
      this.application(id) + '/audit',
      undefined,
      this.page(after)
    );
  }

  getBeneficiaries(id: string) {
    return investmentRequest<BeneficiaryAllocation>(this.http, 'GET', this.application(id) + '/beneficiaries');
  }

  saveBeneficiary(id: string, revision: number, input: BeneficiaryInput, beneficiaryId?: string) {
    const url = this.application(id) + '/beneficiaries';
    return investmentRequest<BeneficiaryRevision>(
      this.http,
      beneficiaryId ? 'PUT' : 'POST',
      beneficiaryId ? url + '/' + encodeURIComponent(beneficiaryId) : url,
      input,
      this.revision(revision)
    );
  }

  retireBeneficiary(id: string, revision: number, beneficiaryId: string) {
    return investmentRequest<BeneficiaryRevision>(
      this.http,
      'DELETE',
      this.application(id) + '/beneficiaries/' + encodeURIComponent(beneficiaryId),
      undefined,
      this.revision(revision)
    );
  }

  getBeneficiaryHistory(id: string, after = 0) {
    return investmentRequest<BeneficiaryRevision[]>(
      this.http,
      'GET',
      this.application(id) + '/beneficiaries/history',
      undefined,
      this.page(after)
    );
  }

  getBeneficiaryRevision(id: string, revision: number) {
    return investmentRequest<BeneficiaryAllocation>(
      this.http,
      'GET',
      this.application(id) + '/beneficiaries/history/' + revision
    );
  }

  getContractTemplate(id: string) {
    return investmentRequest<ContractTemplate>(this.http, 'GET', this.application(id) + '/contracts/template');
  }

  getContractReadiness(id: string) {
    return investmentRequest<ContractReadiness>(this.http, 'GET', this.application(id) + '/contracts');
  }

  prepareContract(id: string, input: ContractPreparation) {
    return investmentRequest<ContractVersion>(this.http, 'POST', this.application(id) + '/contracts', input);
  }

  getContractVersion(id: string, version: number) {
    return investmentRequest<ContractVersion>(this.http, 'GET', this.application(id) + '/contracts/' + version);
  }

  getContractHistory(id: string, after = 0) {
    return investmentRequest<ContractVersion[]>(
      this.http,
      'GET',
      this.application(id) + '/contracts/history',
      undefined,
      this.page(after)
    );
  }

  private application(id: string) {
    return this.root + '/' + encodeURIComponent(id);
  }

  private revision(value: number) {
    return new HttpParams().set('expectedRevision', value);
  }

  private page(after: number) {
    return new HttpParams().set('after', after).set('limit', CONTRACTING_PAGE_SIZE);
  }
}
