/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { of } from 'rxjs';

import { ProductsService } from 'app/products/products.service';
import { SettingsService } from 'app/settings/settings.service';
import { CurrencyUsageService, CurrencyUsageSnapshot, USAGE_ENDPOINTS } from './currency-usage.service';

describe('CurrencyUsageService', () => {
  let service: CurrencyUsageService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SettingsService, useValue: {} }
      ]
    });
    service = TestBed.inject(CurrencyUsageService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function flushAll(responses: Record<string, unknown>, failing: string[] = []): void {
    const urls = [
      ...USAGE_ENDPOINTS.map((endpoint) => endpoint.url),
      '/products/share'
    ];
    for (const url of urls) {
      const request = http.expectOne((candidate) => candidate.url === url);
      if (failing.includes(url)) {
        request.flush({ defaultUserMessage: 'Denied' }, { status: 403, statusText: 'Forbidden' });
      } else {
        request.flush(responses[url] ?? []);
      }
    }
  }

  it('reads one list per kind, with the light loan list', () => {
    service.load().subscribe();
    expect(USAGE_ENDPOINTS.map((endpoint) => endpoint.url)).toContain('/loanproducts/basic-details');
    flushAll({});
  });

  it('indexes every list by currency, including paged share products', () => {
    let snapshot: CurrencyUsageSnapshot | undefined;
    service.load().subscribe((value) => (snapshot = value));

    flushAll({
      '/loanproducts/basic-details': [
        { id: 1, name: 'Personal', productType: 'loan', currency: { code: 'USD' } },
        { id: 2, name: 'Trader', productType: 'working-capital', currency: { code: 'USD' } }
      ],
      '/savingsproducts': [{ id: 3, name: 'Wallet', currency: { code: 'KES' } }],
      '/products/share': { totalFilteredRecords: 1, pageItems: [{ id: 4, name: 'Shares', currency: { code: 'USD' } }] },
      '/charges': [{ id: 5, name: 'Fee', active: true, currency: { code: 'KES' } }]
    });

    expect(snapshot?.failedKinds).toEqual([]);
    expect(snapshot?.index.get('USD')?.total).toBe(3);
    expect(snapshot?.index.get('USD')?.byKind.WORKING_CAPITAL.length).toBe(1);
    expect(snapshot?.index.get('USD')?.byKind.SHARE.length).toBe(1);
    expect(snapshot?.index.get('KES')?.total).toBe(2);
  });

  it('reads every page of the share products', () => {
    let snapshot: CurrencyUsageSnapshot | undefined;
    service.load().subscribe((value) => (snapshot = value));

    flushAll({
      '/products/share': { totalFilteredRecords: 2, pageItems: [{ id: 1, name: 'First', currency: { code: 'USD' } }] }
    });
    const next = http.expectOne((request) => request.url === '/products/share');
    expect(next.request.params.get('offset')).toBe('1');
    next.flush({ totalFilteredRecords: 2, pageItems: [{ id: 2, name: 'Second', currency: { code: 'KES' } }] });

    expect(snapshot?.failedKinds).toEqual([]);
    expect(snapshot?.index.get('USD')?.total).toBe(1);
    expect(snapshot?.index.get('KES')?.total).toBe(1);
  });

  it('keeps the share products that loaded, but marks them incomplete when some are missing', () => {
    const response = { totalFilteredRecords: 2, pageItems: [{ id: 1, name: 'First', currency: { code: 'USD' } }] };
    jest.spyOn(TestBed.inject(ProductsService), 'getShareProducts').mockReturnValue(of(response));
    let snapshot: CurrencyUsageSnapshot | undefined;
    service.load().subscribe((value) => (snapshot = value));

    USAGE_ENDPOINTS.forEach(({ url }) => http.expectOne(url).flush([]));

    expect(snapshot?.failedKinds).toEqual(['SHARE']);
    expect(snapshot?.index.get('USD')?.total).toBe(1);
  });

  it('keeps the lists that loaded when others fail', () => {
    let snapshot: CurrencyUsageSnapshot | undefined;
    service.load().subscribe((value) => (snapshot = value));

    flushAll({ '/savingsproducts': [{ id: 3, name: 'Wallet', currency: { code: 'KES' } }] }, ['/charges']);

    expect(snapshot?.failedKinds).toEqual(['CHARGE']);
    expect(snapshot?.index.get('KES')?.total).toBe(1);
  });

  it('marks working capital products unknown when the loan list fails', () => {
    let snapshot: CurrencyUsageSnapshot | undefined;
    service.load().subscribe((value) => (snapshot = value));

    flushAll({}, [
      '/loanproducts/basic-details',
      '/savingsproducts'
    ]);

    expect(snapshot?.failedKinds).toEqual([
      'LOAN',
      'WORKING_CAPITAL',
      'SAVINGS'
    ]);
  });
});
