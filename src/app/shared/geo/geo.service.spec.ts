/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { GeoService } from './geo.service';

describe('GeoService', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    })
  );

  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('preserves postal codes and leaves geographic errors to the drawer', () => {
    const service = TestBed.inject(GeoService);
    const http = TestBed.inject(HttpTestingController);
    const error = jest.fn();

    service.lookupPostalCode('MX', '00123').subscribe({ error });
    const request = http.expectOne('/geo/postal-codes/00123?country=MX');
    expect(request.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    expect(request.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    request.flush({}, { status: 404, statusText: 'Not Found' });
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ status: 404 }));
  });

  it('scopes a bounded municipality search and never shares the app URL-only cache', () => {
    const service = TestBed.inject(GeoService);
    const http = TestBed.inject(HttpTestingController);
    const received = jest.fn();

    service.searchMunicipalities('01', 'Ál').subscribe(received);
    const request = http.expectOne((value) => value.url === '/geo/states/01/municipalities');
    expect(request.request.params.get('q')).toBe('Ál');
    expect(request.request.params.get('limit')).toBe('20');
    expect(request.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    request.flush({
      total: 2,
      matches: 1,
      items: [{ id: '01001', name: 'Álamos', representativePostalCode: '00123' }]
    });
    expect(received).toHaveBeenCalledWith(expect.objectContaining({ matches: 1, total: 2 }));
  });
});
