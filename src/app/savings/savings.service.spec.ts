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
import { describe, expect, it, jest } from '@jest/globals';

import { BYPASS_HTTP_CACHE, READ_ONLY_REQUEST } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY, HANDLE_SESSION_EXPIRY } from 'app/core/http/error-handler.interceptor';
import { AcquisitionBoard } from './models/acquisition-board.model';
import { SavingsService } from './savings.service';

describe('SavingsService SINPE enrollment methods', () => {
  let service: SavingsService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        SavingsService,
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });

    service = TestBed.inject(SavingsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it.each([
    [
      403,
      false
    ],
    [
      404,
      false
    ],
    [
      500,
      true
    ],
    [
      0,
      true
    ]
  ])('treats forced withdrawals as off after status %s, marked as a failed read: %s', (status, lookupFailed) => {
    const seen = jest.fn();
    service.getForceWithdrawalSetting().subscribe(seen);

    const request = httpMock.expectOne('/configurations/name/allow-force-withdrawal-on-savings-account');
    if (status === 0) {
      request.error(new ProgressEvent('error'));
    } else {
      request.flush({}, { status, statusText: 'Error' });
    }

    expect(seen).toHaveBeenCalledWith({ enabled: false, limit: 0, lookupFailed });
  });

  it.each([
    [
      -100,
      100
    ],
    [
      100,
      100
    ],
    [
      undefined,
      0
    ]
  ])('reads a forced withdrawal limit of %s as %s, like the server', (value, limit) => {
    const seen = jest.fn();
    service.getForceWithdrawalSetting().subscribe(seen);

    httpMock
      .expectOne('/configurations/name/allow-force-withdrawal-on-savings-account')
      .flush({ enabled: true, value });

    expect(seen).toHaveBeenCalledWith({ enabled: true, limit });
  });

  it('reads the account with its charges and without its transactions', () => {
    service.getSavingsAccountData('87').subscribe();

    httpMock.expectOne('/savingsaccounts/87?associations=charges').flush({});
  });

  it('requests one page of transactions, newest first', () => {
    service.searchSavingsTransactions(87, { pageIndex: 2, pageSize: 50 }).subscribe();

    httpMock
      .expectOne('/savingsaccounts/87/transactions/search?offset=2&limit=50&locale=en&dateFormat=yyyy-MM-dd')
      .flush({ total: 0, content: [] });
  });

  it('requests one page of holds and releases, newest first, and leaves errors to the page', () => {
    service.getOnHoldFunds(87, 2, 25).subscribe();

    const request = httpMock.expectOne(
      '/savingsaccounts/87/onholdtransactions?offset=50&limit=25&orderBy=tr.id&sortOrder=DESC'
    );
    expect(request.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    request.flush({ totalFilteredRecords: 0, pageItems: [] });
  });

  it('sends the transaction filters, including amounts of zero', () => {
    service
      .searchSavingsTransactions(87, {
        pageIndex: 0,
        pageSize: 50,
        sortOrder: 'asc',
        fromDate: '2026-01-01',
        toDate: '2026-01-31',
        fromAmount: 0,
        toAmount: 10.5,
        types: [
          1,
          2
        ],
        entryType: 'debit'
      })
      .subscribe();

    const { params } = httpMock.expectOne(
      (request) => request.url === '/savingsaccounts/87/transactions/search'
    ).request;
    expect(
      Object.fromEntries(
        params.keys().map((key) => [
          key,
          params.get(key)
        ])
      )
    ).toEqual({
      offset: '0',
      limit: '50',
      locale: 'en',
      dateFormat: 'yyyy-MM-dd',
      orderBy: 'transactionDate,id',
      sortOrder: 'ASC',
      fromDate: '2026-01-01',
      toDate: '2026-01-31',
      fromAmount: '0',
      toAmount: '10.5',
      types: '1,2',
      debit: 'true'
    });
  });

  it('looks up the external ids of a page of transactions', async () => {
    const result = firstValueFrom(
      service.getSavingsTransactionExternalIds(
        87,
        [
          5,
          6
        ]
      )
    );

    const request = httpMock.expectOne('/savingsaccounts/87/transactions/query');
    expect(request.request.context.get(READ_ONLY_REQUEST)).toBe(true);
    // The list works without the external ids, so a failure must not alert the user.
    expect(request.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    expect(request.request.body).toMatchObject({
      request: { baseQuery: { columnFilters: [{ column: 'id', filters: [{ operator: 'IN', values: [
                    '5',
                    '6'
                  ] }] }] } },
      page: 0,
      size: 2
    });
    request.flush({ content: [
        { id: 5, external_id: 'EXT-5' },
        { id: 6 }
      ] });

    expect(await result).toEqual(
      new Map([[
          5,
          'EXT-5'
        ]])
    );
  });

  it('gets the acquisition board with the client and savings account identifiers', async () => {
    const board: AcquisitionBoard = {
      clientId: 90,
      accountId: 87,
      prospectId: 12,
      currentStage: 'COMPLIANCE',
      stages: []
    };
    const resultPromise = firstValueFrom(service.getAcquisitionBoard(90, 87));

    const req = httpMock.expectOne(
      (request) => request.url === '/v2/onboarding/cases/90/accounts/87/acquisition-board' && request.method === 'GET'
    );
    expect(req.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    req.flush(board);

    expect(await resultPromise).toEqual(board);
  });

  it('reads the acquisition file index from its own endpoint without using the cache', async () => {
    const index = { applicationId: 'SOL-1', status: 'COMPLETE', entries: [] as unknown[] };
    const resultPromise = firstValueFrom(service.getAcquisitionFileIndex(90, 87));

    const req = httpMock.expectOne(
      (request) =>
        request.url === '/v2/onboarding/cases/90/accounts/87/acquisition-board/file-index' && request.method === 'GET'
    );
    expect(req.request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
    req.flush(index);

    expect(await resultPromise).toEqual(index);
  });

  it('leaves acquisition failures to the tab, except an expired session', () => {
    service.getAcquisitionBoard(90, 87).subscribe();
    service.getAcquisitionFileIndex(90, 87).subscribe();

    const requests = httpMock.match((request) => request.url.includes('/acquisition-board'));
    expect(requests).toHaveLength(2);
    for (const { request } of requests) {
      expect(request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
      expect(request.context.get(HANDLE_SESSION_EXPIRY)).toBe(true);
    }
  });

  it('requests SINPE enrollment OTP using the v2 endpoint', async () => {
    const resultPromise = firstValueFrom(service.requestSinpeEnrollment(90, '88781923'));

    const req = httpMock.expectOne(
      (request) => request.url === '/v2/sinpe/enrollment/request' && request.method === 'POST'
    );
    expect(req.request.body).toEqual({
      clientId: 90,
      mobileNumber: '88781923'
    });
    req.flush({ sent: true });

    expect(await resultPromise).toEqual({ sent: true });
  });

  it('verifies a SINPE phone number without sending a GET body', async () => {
    const resultPromise = firstValueFrom(service.verifySinpeEnrollmentPhone('88781923'));

    const req = httpMock.expectOne(
      (request) => request.url === '/v2/sinpe/enrollment/phone/88781923' && request.method === 'GET'
    );
    expect(req.request.body).toBeNull();
    req.flush({ linked: false });

    expect(await resultPromise).toEqual({ linked: false });
  });

  it('gets linked SINPE phones for a savings account', async () => {
    const resultPromise = firstValueFrom(service.getLinkedSinpePhones(87));

    const req = httpMock.expectOne(
      (request) => request.url === '/v2/sinpe/enrollment/savingsaccounts/87/phones' && request.method === 'GET'
    );
    req.flush([
      {
        savingsAccountId: 87,
        iban: 'CR92037300110010000087',
        mobileNumber: '88781923',
        status: 'LINKED'
      }
    ]);

    expect(await resultPromise).toEqual([
      {
        savingsAccountId: 87,
        iban: 'CR92037300110010000087',
        mobileNumber: '88781923',
        status: 'LINKED'
      }
    ]);
  });

  it('creates a SINPE subscription with clientId, phoneNumber, iban, and otp', async () => {
    const payload = {
      clientId: 90,
      phoneNumber: '88781923',
      iban: 'CR92037300110010000087',
      otp: '048404'
    };
    const resultPromise = firstValueFrom(service.createSinpeSubscription(payload));

    const req = httpMock.expectOne(
      (request) => request.url === '/v2/sinpe/enrollment/subscription' && request.method === 'POST'
    );
    expect(req.request.body).toEqual(payload);
    req.flush({ resourceId: 1 });

    expect(await resultPromise).toEqual({ resourceId: 1 });
  });

  it('deletes a SINPE subscription with phone in the path and clientId plus otp in the body', async () => {
    const resultPromise = firstValueFrom(
      service.deleteSinpeSubscription('88781923', {
        clientId: 90,
        otp: '924892'
      })
    );

    const req = httpMock.expectOne(
      (request) => request.url === '/v2/sinpe/enrollment/subscription/88781923' && request.method === 'DELETE'
    );
    expect(req.request.body).toEqual({
      clientId: 90,
      otp: '924892'
    });
    req.flush({ resourceId: 1 });

    expect(await resultPromise).toEqual({ resourceId: 1 });
  });
});
