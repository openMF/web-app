/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';

import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';

/** Fineract code list that feeds the category picker. Tenants manage its values in System > Codes. */
export const SERVICE_CATEGORY_CODE = 'Service Category';
/** Fineract code list the backend accepts document types from. */
export const DOCUMENT_TYPE_CODE = 'Customer Identifier';

export const REQUIREMENT_TYPES = [
  'IDENTITY_DOCUMENT',
  'PROOF_OF_ADDRESS',
  'REFERENCE_NUMBER',
  'DOCUMENT',
  'OTHER'
] as const;

/** Other clients may save types this app has no translation for. */
export function isKnownRequirementType(type: string): boolean {
  return (REQUIREMENT_TYPES as readonly string[]).includes(type);
}

export interface CatalogServiceInput {
  code: string;
  name: string;
  description: string | null;
  categoryCvId: number | null;
  customerInstructions: string | null;
  active: boolean;
}

export interface CatalogService extends CatalogServiceInput {
  id: number;
}

export interface ServiceRequirementInput {
  requirementType: string;
  name: string;
  description: string | null;
  mandatory: boolean;
  displayOrder: number;
  documentTypeIds: number[];
}

export interface ServiceRequirement extends ServiceRequirementInput {
  id: number;
}

export interface CodeOption {
  id: number;
  name: string;
  active: boolean;
}

/** `null` means the list could not be read, which is different from a list without values. */
export interface CatalogCodeLists {
  categories: CodeOption[] | null;
  documentTypes: CodeOption[] | null;
}

/** Service catalog API of the savings plugin. Screens render their own errors. */
@Injectable({ providedIn: 'root' })
export class ServiceCatalogService {
  private readonly http = inject(HttpClient);
  private readonly path = '/v2/service-catalog';

  getServices(): Observable<CatalogService[]> {
    return this.http.get<CatalogService[]>(this.path, this.options());
  }

  getService(id: number): Observable<CatalogService> {
    return this.http.get<CatalogService>(`${this.path}/${id}`, this.options());
  }

  createService(data: CatalogServiceInput): Observable<number> {
    return this.http.post<{ resourceId: number }>(this.path, data, this.options()).pipe(map(resourceId));
  }

  updateService(id: number, changes: Partial<CatalogServiceInput>): Observable<unknown> {
    return this.http.put(`${this.path}/${id}`, changes, this.options());
  }

  setActive(id: number, active: boolean): Observable<unknown> {
    const command = active ? 'activate' : 'deactivate';
    return this.http.post(`${this.path}/${id}`, {}, { ...this.options(), params: { command } });
  }

  deleteService(id: number): Observable<unknown> {
    return this.http.delete(`${this.path}/${id}`, this.options());
  }

  getRequirements(serviceId: number): Observable<ServiceRequirement[]> {
    return this.http.get<ServiceRequirement[]>(`${this.path}/${serviceId}/requirements`, this.options());
  }

  createRequirement(serviceId: number, data: ServiceRequirementInput): Observable<number> {
    return this.http
      .post<{ resourceId: number }>(`${this.path}/${serviceId}/requirements`, data, this.options())
      .pipe(map(resourceId));
  }

  updateRequirement(serviceId: number, id: number, changes: Partial<ServiceRequirementInput>): Observable<unknown> {
    return this.http.put(`${this.path}/${serviceId}/requirements/${id}`, changes, this.options());
  }

  deleteRequirement(serviceId: number, id: number): Observable<unknown> {
    return this.http.delete(`${this.path}/${serviceId}/requirements/${id}`, this.options());
  }

  /** The catalog stays usable without the code lists, so a failure here never reaches the caller. */
  getCodeLists(): Observable<CatalogCodeLists> {
    return this.http.get<{ id: number; name: string }[]>('/codes', this.options()).pipe(
      switchMap((codes) =>
        forkJoin({
          categories: this.codeValues(codes, SERVICE_CATEGORY_CODE),
          documentTypes: this.codeValues(codes, DOCUMENT_TYPE_CODE)
        })
      ),
      catchError(() => of({ categories: null, documentTypes: null }))
    );
  }

  private codeValues(codes: { id: number; name: string }[], name: string): Observable<CodeOption[] | null> {
    const code = codes.find((item) => item.name === name);
    if (!code) {
      return of([]);
    }
    return this.http
      .get<{ id: number; name: string; active?: boolean; position?: number }[]>(
        `/codes/${code.id}/codevalues`,
        this.options()
      )
      .pipe(
        map((values) =>
          [...values]
            .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
            .map((value) => ({ id: value.id, name: value.name, active: value.active !== false }))
        ),
        catchError(() => of(null))
      );
  }

  private options() {
    return {
      context: new HttpContext()
        .set(BYPASS_HTTP_CACHE, true)
        .set(HANDLE_HTTP_ERROR_LOCALLY, true)
        .set(HANDLE_SESSION_EXPIRY, true)
    };
  }
}

function resourceId(result: { resourceId: number }): number {
  return result.resourceId;
}
