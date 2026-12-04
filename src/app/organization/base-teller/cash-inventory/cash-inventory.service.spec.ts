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
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { CashInventoryFilters, CashInventoryService } from './cash-inventory.service';

describe('CashInventoryService', () => {
  let service: CashInventoryService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        CashInventoryService,
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(CashInventoryService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('requests the authoritative context endpoint', async () => {
    const response = firstValueFrom(service.getContext());
    const request = httpMock.expectOne('/v2/base-teller/cash-inventory/context');
    expect(request.request.method).toBe('GET');
    request.flush({ custodians: [], transactionTypes: [], currencies: [] });
    expect((await response).custodians).toEqual([]);
  });

  it.each([
    [
      'no filters',
      {},
      {}
    ],
    [
      'custodian',
      { custodianKey: 'TELLER:10' },
      { custodianKey: 'TELLER:10' }
    ],
    [
      'cash',
      { transactionType: 'CASH' },
      { transactionType: 'CASH' }
    ],
    [
      'check',
      { transactionType: 'CHECK' },
      { transactionType: 'CHECK' }
    ],
    [
      'currency',
      { currencyCode: 'MXN' },
      { currencyCode: 'MXN' }
    ],
    [
      'last cutoff',
      { showLastCutOff: true },
      { showLastCutOff: 'true' }
    ],
    [
      'combined filters',
      {
        custodianKey: 'VAULT:1',
        transactionType: 'CHECK',
        currencyCode: 'USD',
        showLastCutOff: true
      },
      {
        custodianKey: 'VAULT:1',
        transactionType: 'CHECK',
        currencyCode: 'USD',
        showLastCutOff: 'true'
      }
    ],
    [
      'empty optional values',
      { custodianKey: null, transactionType: null, currencyCode: null, showLastCutOff: false },
      {}
    ]
  ])('requests inventory with %s', async (_name, filters, expectedParams) => {
    const response = firstValueFrom(service.getInventory(filters as CashInventoryFilters));
    const request = httpMock.expectOne((candidate) => candidate.url === '/v2/base-teller/cash-inventory');
    expect(request.request.method).toBe('GET');
    expect(
      Object.fromEntries(
        request.request.params.keys().map((key) => [
          key,
          request.request.params.get(key)
        ])
      )
    ).toEqual(expectedParams);
    request.flush([]);
    expect(await response).toEqual([]);
  });

  it('handles inventory errors on the screen instead of the global alert', async () => {
    const response = firstValueFrom(service.getInventory({ currencyCode: 'MXN' }));
    const request = httpMock.expectOne((candidate) => candidate.url === '/v2/base-teller/cash-inventory');
    expect(request.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    request.flush([]);
    await response;

    const context = firstValueFrom(service.getContext());
    const contextRequest = httpMock.expectOne('/v2/base-teller/cash-inventory/context');
    expect(contextRequest.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(false);
    contextRequest.flush({ custodians: [], transactionTypes: [], currencies: [] });
    await context;
  });

  it('turns optional fields the API omits into null and keeps the backend amounts', async () => {
    const response = firstValueFrom(service.getInventory());
    // Fineract leaves out null properties: this row has no app user and no cut-off details.
    httpMock
      .expectOne((candidate) => candidate.url === '/v2/base-teller/cash-inventory')
      .flush([
        {
          custodianKey: 'TELLER:1',
          custodianType: 'TELLER',
          resourceId: 1,
          userCode: '1',
          name: 'Head Cashier',
          inventoryType: 'CASH',
          currencyCode: 'MXN',
          decimalPlaces: 2,
          initialBalance: 3000.0,
          accumulatedInflows: 0.0,
          accumulatedOutflows: 1000.0,
          cutOffs: 0.0,
          balance: '2000.00',
          asOf: '2026-12-04T18:19:42.733518052Z'
        },
        {
          custodianKey: 'TELLER:2',
          custodianType: 'TELLER',
          resourceId: 2,
          userId: 9,
          userCode: '2',
          name: 'Operational Teller',
          inventoryType: 'CASH',
          currencyCode: 'MXN',
          decimalPlaces: 2,
          initialBalance: 1000.0,
          accumulatedInflows: 0.0,
          accumulatedOutflows: 0.0,
          cutOffs: 1000.0,
          balance: 0.0,
          lastCutOffAt: '2026-12-04T18:19:42.551488Z',
          lastCutOffAmount: 1000.0,
          asOf: '2026-12-04T18:19:42.608729968Z'
        }
      ]);
    const [
      omitted,
      present
    ] = await response;

    expect(omitted.userId).toBeNull();
    expect(omitted.lastCutOffAt).toBeNull();
    expect(omitted.lastCutOffAmount).toBeNull();
    expect(omitted.balance).toBe('2000.00');
    expect(omitted.accumulatedOutflows).toBe(1000);
    expect(present.userId).toBe(9);
    expect(present.lastCutOffAt).toBe('2026-12-04T18:19:42.551488Z');
    expect(present.lastCutOffAmount).toBe(1000);
    expect(present.balance).toBe(0);
  });
});
