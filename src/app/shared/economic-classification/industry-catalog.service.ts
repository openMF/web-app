/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { ClassificationCatalogClient } from './classification-catalog.client';
import {
  CatalogMetadata,
  CatalogSearchResult,
  IndustryChildren,
  IndustryClass,
  IndustrySector,
  PopularIndustryClasses
} from './economic-classification.models';
import { SEARCH_MAX_LIMIT } from './economic-classification.utils';

/** Default search size of the class picker; the backend accepts 1 to 50. */
export const INDUSTRY_SEARCH_LIMIT = 25;

/** SCIAN México economic activity catalog (`/v1/industry-catalog`). */
@Injectable({ providedIn: 'root' })
export class IndustryCatalogService {
  private readonly client = inject(ClassificationCatalogClient);
  private readonly root = '/industry-catalog';

  /** Versions and the authoritative active class count. Never cached. */
  getMetadata(): Observable<CatalogMetadata> {
    return this.client.get<CatalogMetadata>(`${this.root}/metadata`);
  }

  /** Active sectors ordered by code; group them by `economicGroup`. */
  getSectors(metadata: CatalogMetadata): Observable<IndustrySector[]> {
    return this.client.cached<IndustrySector[]>(metadata, `${this.root}/sectors`);
  }

  /**
   * Active children of a sector, subsector, rama or subrama. A rama answers with its classes
   * grouped by subrama. Use the sector `code` (31), not its display range.
   */
  getChildren(code: string, metadata: CatalogMetadata): Observable<IndustryChildren> {
    return this.client.cached<IndustryChildren>(metadata, `${this.root}/nodes/${encodeURIComponent(code)}/children`);
  }

  /** Classes by name (accent- and case-insensitive) or by code prefix, in the server's order. */
  searchClasses(query: string, limit = INDUSTRY_SEARCH_LIMIT): Observable<CatalogSearchResult<IndustryClass>> {
    return this.client.get<CatalogSearchResult<IndustryClass>>(`${this.root}/classes/search`, {
      q: query.trim(),
      limit: Math.min(Math.max(1, Math.trunc(limit)), SEARCH_MAX_LIMIT)
    });
  }

  /** A class of the active version by its six-digit code; inactive classes come back with `active: false`. */
  getClassByCode(code: string): Observable<IndustryClass> {
    return this.client.get<IndustryClass>(`${this.root}/classes/${encodeURIComponent(code)}`);
  }

  /** A class by its internal id, in whichever imported version it belongs to. */
  getClassById(id: number): Observable<IndustryClass> {
    return this.client.get<IndustryClass>(`${this.root}/classes/id/${encodeURIComponent(String(id))}`);
  }

  /**
   * The classes saved most often in the signed-in user's office (BE-02). The office is left to the
   * server, which uses the caller's own office and falls back to the institution.
   */
  getPopularClasses(limit = 3): Observable<PopularIndustryClasses> {
    return this.client.get<PopularIndustryClasses>(`${this.root}/classes/popular`, { limit });
  }
}
