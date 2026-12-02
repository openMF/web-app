/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs';
import { investmentRequest } from '../investment-product.service';
import {
  ApplicationAudit,
  ApplicationInput,
  ApplicationReadiness,
  ApplicationTemplate,
  BeneficiaryAllocation,
  BeneficiaryInput,
  BeneficiaryRevision,
  ContractPreparation,
  ContractReadiness,
  ContractTemplate,
  ContractVersion,
  InvestmentApplication
} from './investment-contracting.models';

export const CONTRACTING_PAGE_SIZE = 20;

@Injectable({ providedIn: 'root' })
export class InvestmentContractingService {
  private readonly http = inject(HttpClient);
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
