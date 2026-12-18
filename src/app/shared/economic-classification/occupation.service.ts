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
import { CatalogMetadata, CatalogSearchResult, Occupation } from './economic-classification.models';
import { SEARCH_MAX_LIMIT } from './economic-classification.utils';

/** Default size of the occupation suggestions. */
export const OCCUPATION_SEARCH_LIMIT = 20;

/** SINCO occupation catalog (`/v1/occupations`). The catalog is searched, never preloaded. */
@Injectable({ providedIn: 'root' })
export class OccupationService {
  private readonly client = inject(ClassificationCatalogClient);
  private readonly root = '/occupations';

  getMetadata(): Observable<CatalogMetadata> {
    return this.client.get<CatalogMetadata>(`${this.root}/metadata`);
  }

  /** Occupations by name (accent- and case-insensitive) or four-digit code prefix. */
  search(query: string, limit = OCCUPATION_SEARCH_LIMIT): Observable<CatalogSearchResult<Occupation>> {
    return this.client.get<CatalogSearchResult<Occupation>>(`${this.root}/search`, {
      q: query.trim(),
      limit: Math.min(Math.max(1, Math.trunc(limit)), SEARCH_MAX_LIMIT)
    });
  }

  /** An occupation by its internal id, in whichever imported version it belongs to. */
  getById(id: number): Observable<Occupation> {
    return this.client.get<Occupation>(`${this.root}/id/${encodeURIComponent(String(id))}`);
  }
}
