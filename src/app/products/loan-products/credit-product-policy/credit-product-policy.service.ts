/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, catchError, defer, forkJoin, map, of } from 'rxjs';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import {
  CreditPolicyAudit,
  CreditPolicyConfiguration,
  CreditPolicyReadiness,
  CreditPolicyTemplate,
  CreditPolicyValidation,
  CreditPolicyVersion,
  CreditProductPolicy,
  VersionSummary,
  parseCreditPolicyJson,
  serializeWriteRequest
} from './credit-product-policy.model';

/** Native catalog entries a policy may reference; the backend re-validates every reference. */
export interface ChargeReference {
  id: number;
  name: string;
  active: boolean;
  penalty: boolean;
  currency?: { code: string };
  chargeAppliesTo?: { id: number };
  chargeTimeType?: { id: number; value?: string };
}
export interface TaxGroupReference {
  id: number;
  name: string;
}
export interface ProductReference {
  id: number;
  name: string;
  currency?: { code: string };
}
/** Each catalog is null when it could not be read, so the editor can say which one is unavailable. */
export interface CreditPolicyReferences {
  charges: ChargeReference[] | null;
  taxGroups: TaxGroupReference[] | null;
  loanProducts: ProductReference[] | null;
  savingsProducts: ProductReference[] | null;
}

/** Native ChargeAppliesTo.LOAN: the plugin only accepts non-penalty loan charges. */
const CHARGE_APPLIES_TO_LOAN = 1;

function hasNamedId(row: TaxGroupReference): boolean {
  return Number.isSafeInteger(row?.id) && row.id > 0 && typeof row.name === 'string' && !!row.name.trim();
}

function hasValidCurrency(row: ProductReference): boolean {
  return row.currency == null || (typeof row.currency.code === 'string' && !!row.currency.code.trim());
}

function isValidProduct(row: ProductReference): boolean {
  return hasNamedId(row) && hasValidCurrency(row);
}

function isValidCharge(row: ChargeReference): boolean {
  return (
    isValidProduct(row) &&
    typeof row.active === 'boolean' &&
    typeof row.penalty === 'boolean' &&
    (row.chargeAppliesTo == null || Number.isSafeInteger(row.chargeAppliesTo.id)) &&
    (row.chargeTimeType == null ||
      (Number.isSafeInteger(row.chargeTimeType.id) &&
        (row.chargeTimeType.value == null || typeof row.chargeTimeType.value === 'string')))
  );
}

/**
 * Savings Plugin unified credit product policy API. Policy reads bypass the HTTP cache, because revisions drive
 * optimistic concurrency, and the editor shows every failure inline instead of through global alerts.
 */
@Injectable({ providedIn: 'root' })
export class CreditProductPolicyService {
  private http = inject(HttpClient);
  private root = '/credit-product-policies';
  private json = new HttpHeaders({ 'Content-Type': 'application/json' });

  private context() {
    return new HttpContext().set(HANDLE_HTTP_ERROR_LOCALLY, true).set(BYPASS_HTTP_CACHE, true);
  }
  private get<T>(path: string, params?: HttpParams): Observable<T> {
    return this.http
      .get(this.root + path, { params, responseType: 'text', context: this.context() })
      .pipe(map((text) => parseCreditPolicyJson<T>(text)));
  }
  private send<T>(method: 'PUT' | 'POST', path: string, body: string): Observable<T> {
    return this.http
      .request(method, this.root + path, { body, headers: this.json, responseType: 'text', context: this.context() })
      .pipe(map((text) => parseCreditPolicyJson<T>(text)));
  }

  /** Options, permission names, restrictions and the native capability matrix. */
  template(): Observable<CreditPolicyTemplate> {
    return this.get('/template');
  }
  /** Current draft, native snapshot, readiness and version summaries for a native loan product. */
  configuration(loanProductId: number): Observable<CreditPolicyConfiguration> {
    return this.get(`/${loanProductId}`);
  }
  /**
   * Creates (expected revision 0) or updates the draft; a stale revision returns 409 and changes nothing. The body is
   * built on subscription, so a policy that cannot be serialized fails through the Observable and sends nothing.
   */
  save(
    loanProductId: number,
    expectedRevision: number,
    policy: CreditProductPolicy
  ): Observable<CreditPolicyConfiguration> {
    return defer(() =>
      this.send<CreditPolicyConfiguration>('PUT', `/${loanProductId}`, serializeWriteRequest(expectedRevision, policy))
    );
  }
  /** Validates a policy against the native product without saving it. */
  validate(
    loanProductId: number,
    expectedRevision: number,
    policy: CreditProductPolicy
  ): Observable<CreditPolicyValidation> {
    return defer(() =>
      this.send<CreditPolicyValidation>(
        'POST',
        `/${loanProductId}/validate`,
        serializeWriteRequest(expectedRevision, policy)
      )
    );
  }
  readiness(loanProductId: number): Observable<CreditPolicyReadiness> {
    return this.get(`/${loanProductId}/readiness`);
  }
  /** Publishes the saved draft revision as an immutable version. */
  publish(loanProductId: number, expectedRevision: number, effectiveFrom: string): Observable<CreditPolicyVersion> {
    return this.send('POST', `/${loanProductId}/publish`, JSON.stringify({ expectedRevision, effectiveFrom }));
  }
  versions(loanProductId: number): Observable<VersionSummary[]> {
    return this.get(`/${loanProductId}/versions`);
  }
  version(loanProductId: number, version: number): Observable<CreditPolicyVersion> {
    return this.get(`/${loanProductId}/versions/${version}`);
  }
  /** The version in force on `asOf` (default: the business date); 404 when none is in force. */
  effective(loanProductId: number, asOf?: string): Observable<CreditPolicyVersion> {
    return this.get(`/${loanProductId}/effective`, asOf ? new HttpParams().set('asOf', asOf) : undefined);
  }
  /** Append-only audit history, newest first. */
  history(loanProductId: number, offset = 0, limit = 20): Observable<CreditPolicyAudit[]> {
    return this.get(`/${loanProductId}/history`, new HttpParams().set('offset', offset).set('limit', limit));
  }

  /** Native catalogs the editor offers as references; each one, including its row filter, fails independently. */
  references(): Observable<CreditPolicyReferences> {
    const read = <T>(url: string, valid: (row: T) => boolean, keep: (row: T) => boolean = () => true) =>
      this.http.get<T[]>(url, { context: this.context() }).pipe(
        map((rows) => (Array.isArray(rows) && rows.every(valid) ? rows.filter(keep) : null)),
        catchError(() => of(null))
      );
    return forkJoin({
      charges: read<ChargeReference>(
        '/charges',
        isValidCharge,
        (charge) => charge.chargeAppliesTo?.id === CHARGE_APPLIES_TO_LOAN && !charge.penalty
      ),
      taxGroups: read('/taxes/group', hasNamedId),
      loanProducts: read('/loanproducts', isValidProduct),
      savingsProducts: read('/savingsproducts', isValidProduct)
    });
  }
}
