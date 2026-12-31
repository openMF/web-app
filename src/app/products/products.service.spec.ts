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
import { SettingsService } from 'app/settings/settings.service';
import { FETCH_ALL_PAGES_ATTEMPTS, FINERACT_MAX_PAGE_SIZE, ProductsService } from './products.service';

describe('ProductsService share products', () => {
  let service: ProductsService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ProductsService,
        { provide: SettingsService, useValue: {} },
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(ProductsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  const products = (from: number, count: number) =>
    Array.from({ length: count }, (_, index) => ({ id: from + index, name: `Product ${from + index}` }));

  /** The request for the page at an offset, from the cache unless fresh. */
  const page = (offset: number, fresh = false) =>
    httpMock.expectOne(
      (request) =>
        request.url === '/products/share' &&
        request.params.get('offset') === String(offset) &&
        request.params.get('limit') === String(FINERACT_MAX_PAGE_SIZE) &&
        request.context.get(BYPASS_HTTP_CACHE) === fresh
    );

  it('loads every page until all the products Fineract counts are loaded', () => {
    let response: { pageItems: { id: number }[]; totalFilteredRecords: number } | undefined;
    service.getShareProducts().subscribe((data) => (response = data));

    page(0).flush({ totalFilteredRecords: 120, pageItems: products(1, 100) });
    expect(response).toBeUndefined();
    page(100).flush({ totalFilteredRecords: 120, pageItems: products(101, 20) });

    expect(response.totalFilteredRecords).toBe(120);
    expect(response.pageItems.map((product) => product.id)).toEqual(products(1, 120).map((product) => product.id));
  });

  it('loads the pages again when a later page repeats a product, and keeps each product once', () => {
    let response: { pageItems: { id: number }[]; totalFilteredRecords: number } | undefined;
    service.getShareProducts().subscribe((data) => (response = data));

    page(0).flush({ totalFilteredRecords: 102, pageItems: products(1, 100) });
    // Without an order, the second page can start with a product from the first, and so skip product 102.
    page(100).flush({ totalFilteredRecords: 102, pageItems: products(100, 2) });
    expect(response).toBeUndefined();

    // A cached page would repeat the same rows, so the pages are loaded from the server again.
    page(0, true).flush({ totalFilteredRecords: 102, pageItems: products(1, 100) });
    page(100, true).flush({ totalFilteredRecords: 102, pageItems: products(101, 2) });

    expect(response.totalFilteredRecords).toBe(102);
    expect(response.pageItems.map((product) => product.id)).toEqual(products(1, 102).map((product) => product.id));
  });

  it('keeps the total Fineract counts when products are still missing after every attempt', () => {
    let response: { pageItems: { id: number }[]; totalFilteredRecords: number } | undefined;
    service.getShareProducts().subscribe((data) => (response = data));

    for (let attempt = 1; attempt <= FETCH_ALL_PAGES_ATTEMPTS; attempt++) {
      expect(response).toBeUndefined();
      page(0, attempt > 1).flush({ totalFilteredRecords: 102, pageItems: products(1, 100) });
      page(100, attempt > 1).flush({ totalFilteredRecords: 102, pageItems: products(100, 2) });
    }

    expect(response.pageItems).toHaveLength(101);
    expect(response.totalFilteredRecords).toBe(102);
  });

  it('asks once when the first page holds every product', () => {
    let response: { pageItems: { id: number }[]; totalFilteredRecords: number } | undefined;
    service.getShareProducts().subscribe((data) => (response = data));

    page(0).flush({ totalFilteredRecords: 3, pageItems: products(1, 3) });

    expect(response.pageItems).toHaveLength(3);
  });
});
