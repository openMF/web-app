/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { EMPTY, Observable, expand, map, reduce } from 'rxjs';
import { ClientsService } from 'app/clients/clients.service';
import { SettingsService } from 'app/settings/settings.service';
import { InvestmentAccessService } from '../investment-access.service';
import { investmentRequest } from '../investment-product.service';
import { ApplicationAudit, InvestmentApplication } from '../investment-contracting/investment-contracting.models';
import { InvestmentContractingService } from '../investment-contracting/investment-contracting.service';
import {
  InterestPeriod,
  InterestReadiness,
  InvestmentObservationSubject,
  InterestSchedule,
  MaturityStatus,
  NativeTransaction,
  NativeTransfer,
  RenewalAssessment,
  ServicingCycle,
  ServicingObservation,
  SettlementPreview
} from './investment-management.models';

import {
  AccountingAssessment,
  CancellationEvent,
  CancellationObservation,
  CancellationPreview,
  ClosureEvidence,
  NativeJournalEntry,
  NonRenewalAssessment,
  ReconciliationReport,
  TaxAssessment
} from './investment-servicing.models';

export const SERVICING_PAGE_SIZE = 20;

/** Backend authorities, checked exactly: the servicing APIs do not honor ALL_FUNCTIONS_READ. */
export const SERVICING_PERMISSIONS = {
  application: 'READ_INVESTMENT_APPLICATION',
  applicationAudit: 'READ_INVESTMENT_APPLICATION_AUDIT',
  createApplication: 'CREATE_INVESTMENT_APPLICATION',
  updateApplication: 'UPDATE_INVESTMENT_APPLICATION',
  interest: 'READ_INVESTMENT_INTEREST',
  interestAudit: 'READ_INVESTMENT_INTEREST_AUDIT',
  renewal: 'READ_INVESTMENT_RENEWAL',
  renewalAudit: 'READ_INVESTMENT_RENEWAL_AUDIT',
  manageRenewal: 'MANAGE_INVESTMENT_RENEWAL',
  maturity: 'READ_INVESTMENT_MATURITY',
  settlementAudit: 'READ_INVESTMENT_SETTLEMENT_AUDIT',
  reconcile: 'RECONCILE_INVESTMENT_SERVICING',
  cancellation: 'READ_INVESTMENT_CANCELLATION',
  cancellationAudit: 'READ_INVESTMENT_CANCELLATION_AUDIT',
  requestCancellation: 'REQUEST_INVESTMENT_CANCELLATION',
  decideCancellation: 'APPROVE_INVESTMENT_CANCELLATION',
  tax: 'READ_INVESTMENT_TAX',
  accounting: 'READ_INVESTMENT_ACCOUNTING',
  financialReconciliation: 'READ_INVESTMENT_FINANCIAL_RECONCILIATION'
} as const;
export type ServicingPermission = keyof typeof SERVICING_PERMISSIONS;

/** Native fixed-deposit account summary from GET /clients/{id}/accounts; never classified as an investment. */
export interface NativeDepositSummary {
  id: number;
  accountNo: string;
  productName: string;
  status: string;
}

/** Same grammar the backend enforces for Idempotency-Key: 1–100 of [A-Za-z0-9._:-]. */
export function servicingRequestKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return 'fe04-' + Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function invalid(): never {
  throw new Error('Investment.invalidResponse');
}

@Injectable({ providedIn: 'root' })
export class InvestmentManagementService {
  private readonly http = inject(HttpClient);
  private readonly access = inject(InvestmentAccessService);
  private readonly contracting = inject(InvestmentContractingService);
  private readonly clients = inject(ClientsService);
  private readonly settings = inject(SettingsService);
  private readonly root = '/v1/investment-applications';

  can(permission: ServicingPermission): boolean {
    return this.access.has(SERVICING_PERMISSIONS[permission], false);
  }

  /** The application must belong to the routed customer before any servicing evidence is requested. */
  application(id: string, clientId: number): Observable<InvestmentApplication> {
    return this.contracting.get(id, clientId);
  }

  applicationAudit(id: string, after = 0): Observable<ApplicationAudit[]> {
    return this.contracting.getApplicationAudit(id, after).pipe(
      map((rows) => {
        const list = this.list(rows);
        for (const row of list as (ApplicationAudit & { applicationId?: string; tenantIdentifier?: string })[]) {
          if ((row.applicationId != null && row.applicationId !== id) || !this.sameTenant(row.tenantIdentifier))
            invalid();
        }
        return list;
      })
    );
  }

  interestReadiness(id: string) {
    return this.get<InterestReadiness>(id, '/interest/readiness').pipe(
      map((value) => this.owned(value, id, Array.isArray(value?.blockers) && !!value.capabilities))
    );
  }

  interestSchedule(id: string) {
    return this.get<InterestSchedule>(id, '/interest/schedule').pipe(
      map((value) => this.owned(value, id, Array.isArray(value?.periods) && Array.isArray(value.blockers)))
    );
  }

  interestPeriod(id: string, period: number) {
    if (!Number.isSafeInteger(period) || period < 1) return this.fail<InterestPeriod>();
    return this.get<InterestPeriod>(id, '/interest/periods/' + period).pipe(
      map((value) => (value?.periodNumber === period ? value : invalid()))
    );
  }

  interestHistory(id: string, after = 0) {
    return this.observations(id, '/interest/history', 'INTEREST', after);
  }

  interestPostings(id: string, after = 0) {
    return this.page<NativeTransaction>(id, '/interest/postings', after);
  }

  interestPayouts(id: string, after = 0) {
    return this.page<NativeTransfer>(id, '/interest/payouts', after);
  }

  renewal(id: string) {
    return this.get<RenewalAssessment>(id, '/renewals/current').pipe(
      map((value) => this.owned(value, id, Array.isArray(value?.blockers)))
    );
  }

  renewalHistory(id: string, after = 0) {
    return this.observations(id, '/renewals/history', 'RENEWAL', after);
  }

  /** Cycle cursors start at -1 so the original contract (cycle 0) is included. */
  renewalCycles(id: string, after = -1) {
    return this.page<ServicingCycle>(id, '/renewals/cycles', after);
  }

  /** Records a renewal assessment snapshot. It never renews, closes or transfers anything. */
  prepareRenewal(id: string, key: string) {
    return this.record(id, '/renewals/prepare', 'RENEWAL', key);
  }

  maturityStatus(id: string) {
    return this.get<MaturityStatus>(id, '/maturity/status').pipe(
      map((value) => this.owned(value, id, Array.isArray(value?.blockers)))
    );
  }

  settlementPreview(id: string) {
    return this.get<SettlementPreview>(id, '/maturity/settlement-preview').pipe(
      map((value) => {
        this.owned(value?.status, id, Array.isArray(value?.status?.blockers));
        return value;
      })
    );
  }

  maturityHistory(id: string, after = 0) {
    return this.observations(id, '/maturity/history', 'MATURITY', after);
  }

  transferEvidence(id: string, after = 0) {
    return this.page<NativeTransfer>(id, '/maturity/transfer-evidence', after);
  }

  /** Records reconciliation evidence against the native ledger. It never settles or moves funds. */
  reconcile(id: string, key: string) {
    return this.record(id, '/maturity/reconcile', 'MATURITY', key);
  }

  cancellationPreview(id: string) {
    return this.get<CancellationPreview>(id, '/cancellation/preview').pipe(
      map((value) =>
        this.owned(
          value,
          id,
          Array.isArray(value?.blockers) &&
            typeof value.requestEligible === 'boolean' &&
            typeof value.financialExecutionSupported === 'boolean'
        )
      )
    );
  }

  nonRenewal(id: string) {
    return this.get<NonRenewalAssessment>(id, '/cancellation/non-renewal').pipe(
      map((value) =>
        this.owned(value, id, Array.isArray(value?.blockers) && typeof value.requestEligible === 'boolean')
      )
    );
  }

  closureEvidence(id: string) {
    return this.get<ClosureEvidence>(id, '/cancellation/closure-evidence').pipe(
      map((value) =>
        Array.isArray(value?.matchingTransfers) && Array.isArray(value.withdrawalCandidates) ? value : invalid()
      )
    );
  }

  /** BE-09 exposes an ascending audit cursor, so a short final page is required before enabling a decision. */
  cancellationHistory(id: string, nonRenewal: boolean) {
    const subject = nonRenewal ? 'NON_RENEWAL' : 'EARLY_CANCELLATION';
    const params = new HttpParams().set('nonRenewal', nonRenewal);
    const fetch = (after: number) =>
      this.page<CancellationObservation>(id, '/cancellation/history', after, params).pipe(
        map((rows) => {
          let cursor = after;
          for (const row of rows) {
            this.observation(row, id, subject);
            if (row.id <= cursor || !/^(REQUEST|(?:APPROVE|REJECT)_[1-9]\d*)$/.test(row.action)) invalid();
            cursor = row.id;
          }
          return rows;
        })
      );
    return fetch(0).pipe(
      expand((rows) => (rows.length === SERVICING_PAGE_SIZE ? fetch(rows.at(-1)!.id) : EMPTY)),
      reduce((history, rows) => history.concat(rows), [] as CancellationObservation[])
    );
  }

  /** These commands record maker/checker decisions. BE-09 exposes no premature-settlement command. */
  cancellationDecision(id: string, nonRenewal: boolean, action: CancellationEvent, key: string) {
    const subject = nonRenewal ? 'NON_RENEWAL' : 'EARLY_CANCELLATION';
    const params = new HttpParams().set('nonRenewal', nonRenewal);
    let suffix = '/cancellation/requests';
    if (action !== 'REQUEST') {
      const match = /^(APPROVE|REJECT)_([1-9]\d*)$/.exec(action);
      if (!match || !Number.isSafeInteger(Number(match[2]))) return this.fail<CancellationObservation>();
      suffix += '/' + match[2] + '/' + match[1].toLowerCase();
    }
    return this.record(id, suffix, subject, key, params).pipe(
      map((row) => (row.action === action ? (row as CancellationObservation) : invalid()))
    );
  }

  taxAssessment(id: string, from: string, through: string) {
    const params = new HttpParams().set('from', from).set('through', through);
    return this.get<TaxAssessment>(id, '/tax', params).pipe(
      map((value) =>
        this.owned(
          value,
          id,
          value?.periodFrom === from &&
            value.periodThrough === through &&
            Array.isArray(value.blockers) &&
            Array.isArray(value.amounts) &&
            Array.isArray(value.accounts) &&
            Array.isArray(value.observedLedgerTotals)
        )
      )
    );
  }

  accountingAssessment(id: string) {
    return this.get<AccountingAssessment>(id, '/accounting').pipe(
      map((value) => this.owned(value, id, Array.isArray(value?.blockers) && Array.isArray(value.mappings)))
    );
  }

  financialReconciliation(id: string) {
    return this.get<ReconciliationReport>(id, '/reconciliation').pipe(
      map((value) =>
        this.owned(
          value,
          id,
          Array.isArray(value?.blockers) &&
            Array.isArray(value.discrepancies) &&
            value.discrepancies.every((row) => Array.isArray(row?.nativeReferences))
        )
      )
    );
  }

  nativeJournalEntry(id: number) {
    if (!Number.isSafeInteger(id) || id < 1) return this.fail<NativeJournalEntry>();
    const params = new HttpParams().set(
      'fields',
      'id,transactionId,transactionDate,entryType,glAccountId,amount,currency,reversed'
    );
    return investmentRequest<NativeJournalEntry>(this.http, 'GET', '/v1/journalentries/' + id, undefined, params).pipe(
      map((row) => (row?.id === id && typeof row.amount === 'string' && !!row.currency?.code ? row : invalid()))
    );
  }

  financialReconciliationHistory(id: string, after = 0) {
    return this.observations(id, '/reconciliation/history', 'FINANCIAL_RECONCILIATION', after);
  }

  /** Native fixed-deposit accounts for the customer, used only to cross-check linked accounts. */
  nativeDeposits(clientId: number): Observable<NativeDepositSummary[]> {
    return this.clients.getClientAccountData(String(clientId)).pipe(
      map((data: { fixedDepositAccounts?: unknown[] } | null) =>
        (data?.fixedDepositAccounts ?? []).flatMap((entry) => {
          const row = entry as {
            id?: unknown;
            accountNo?: unknown;
            productName?: unknown;
            status?: { code?: unknown; value?: unknown };
          };
          return Number.isSafeInteger(row.id)
            ? [
                {
                  id: row.id as number,
                  accountNo: String(row.accountNo ?? ''),
                  productName: String(row.productName ?? ''),
                  status: String(row.status?.value ?? row.status?.code ?? '')
                }
              ]
            : [];
        })
      )
    );
  }

  private url(id: string, suffix: string): string {
    return this.root + '/' + encodeURIComponent(id) + suffix;
  }

  private get<T>(id: string, suffix: string, params?: HttpParams): Observable<T> {
    return investmentRequest<T>(this.http, 'GET', this.url(id, suffix), undefined, params);
  }

  private page<T>(id: string, suffix: string, after: number, query = new HttpParams()): Observable<T[]> {
    const params = query.set('after', after).set('limit', SERVICING_PAGE_SIZE);
    return investmentRequest<T[]>(this.http, 'GET', this.url(id, suffix), undefined, params).pipe(
      map((rows) => this.list(rows))
    );
  }

  private observations<T extends InvestmentObservationSubject>(id: string, suffix: string, subject: T, after: number) {
    return this.page<ServicingObservation<T>>(id, suffix, after).pipe(
      map((rows) => {
        for (const row of rows) this.observation(row, id, subject);
        return rows;
      })
    );
  }

  private record<T extends InvestmentObservationSubject>(
    id: string,
    suffix: string,
    subject: T,
    key: string,
    params?: HttpParams
  ) {
    return investmentRequest<ServicingObservation<T>>(this.http, 'POST', this.url(id, suffix), undefined, params, {
      'Idempotency-Key': key
    }).pipe(map((row) => this.observation(row, id, subject)));
  }

  private observation<T extends InvestmentObservationSubject>(
    row: ServicingObservation<T>,
    id: string,
    subject: T
  ): ServicingObservation<T> {
    if (
      row?.applicationId !== id ||
      row.subject !== subject ||
      !Number.isSafeInteger(row.id) ||
      !this.sameTenant(row.tenant)
    )
      invalid();
    return row;
  }

  private owned<T extends { applicationId: string }>(value: T, id: string, shaped: boolean): T {
    return value?.applicationId === id && shaped ? value : invalid();
  }

  private list<T>(rows: T[] | null): T[] {
    return Array.isArray(rows) ? rows : invalid();
  }

  /** Defense in depth: the backend scopes by tenant; a record from another tenant is never shown. */
  private sameTenant(tenant: string | null | undefined): boolean {
    const current = this.settings.tenantIdentifier;
    return !tenant || !current || tenant === current;
  }

  private fail<T>(): Observable<T> {
    return new Observable<T>((subscriber) => subscriber.error(new Error('Investment.invalidResponse')));
  }
}
