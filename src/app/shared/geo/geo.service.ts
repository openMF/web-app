/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient, HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';

export interface GeoPlace {
  id: string;
  name: string;
}
export interface GeoCountry extends GeoPlace {
  hasCatalog: boolean;
}
export interface GeoMunicipality extends GeoPlace {
  representativePostalCode: string;
}
export interface GeoCity extends GeoPlace {
  postalCodes: string[];
}
export interface GeoSettlement extends GeoPlace {
  type: string;
  postalCode: string;
  cityId: string;
}
export interface GeoPage<T> {
  items: T[];
  total: number;
  matches: number;
}
export interface GeoPostalCode {
  postalCode: string;
  state: GeoPlace;
  municipality: GeoMunicipality;
  cities: GeoCity[];
  settlements: GeoSettlement[];
}

@Injectable({ providedIn: 'root' })
export class GeoService {
  private readonly http = inject(HttpClient);

  getCountries() {
    return this.get<GeoCountry[]>('/countries');
  }

  lookupPostalCode(country: string, postalCode: string) {
    return this.get<GeoPostalCode>(`/postal-codes/${encodeURIComponent(postalCode)}`, { country });
  }

  getStates(country: string) {
    return this.get<GeoPage<GeoPlace>>(`/countries/${encodeURIComponent(country)}/states`);
  }

  searchMunicipalities(state: string, query: string) {
    return this.get<GeoPage<GeoMunicipality>>(`/states/${encodeURIComponent(state)}/municipalities`, {
      q: query,
      limit: '20'
    });
  }

  getCities(municipality: string) {
    return this.get<GeoCity[]>(`/municipalities/${encodeURIComponent(municipality)}/cities`);
  }

  getSettlements(city: string, postalCode: string) {
    return this.get<GeoSettlement[]>(`/cities/${encodeURIComponent(city)}/settlements`, { postalCode });
  }

  private get<T>(path: string, params?: Record<string, string>) {
    return this.http.get<T>(`/geo${path}`, {
      params,
      // The shared URL-only cache does not partition by authenticated tenant.
      context: new HttpContext().set(BYPASS_HTTP_CACHE, true).set(HANDLE_HTTP_ERROR_LOCALLY, true)
    });
  }
}
