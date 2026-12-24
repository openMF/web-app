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
import { Observable } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { BYPASS_HTTP_CACHE } from 'app/core/http/cache.interceptor';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { RemittancesService } from './remittances.service';

describe('RemittancesService', () => {
  let service: RemittancesService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ] });
    service = TestBed.inject(RemittancesService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  const recipient = { givenName: 'A', lastName: 'B', primaryDocument: { documentType: 'ID', documentNumber: '1' } };
  const calls: [
    string,
    string,
    unknown,
    (s: RemittancesService) => Observable<unknown>
  ][] = [
    [
      'GET',
      '/remittances/vendors',
      null,
      (s) => s.getVendors()
    ],
    [
      'GET',
      '/remittances/acme/transactions/T1',
      null,
      (s) => s.findRemittance('acme', 'T1')
    ],
    [
      'POST',
      '/remittances/acme/transactions/T1/recipient',
      recipient,
      (s) => s.validateRecipient('acme', 'T1', recipient)
    ],
    [
      'POST',
      '/remittances/acme/transactions/T1/payout-assignment',
      {},
      (s) => s.assignPayout('acme', 'T1')
    ],
    [
      'POST',
      '/remittances/acme/transactions/T1/payout-confirmation/7',
      {},
      (s) => s.confirmPayout('acme', 'T1', 7)
    ],
    [
      'DELETE',
      '/remittances/acme/transactions/T1/payout-assignment',
      { reason: 'x' },
      (s) => s.unassignPayout('acme', 'T1', 'x')
    ],
    [
      'DELETE',
      '/remittances/acme/transactions/T1/payout-confirmation',
      { reason: 'x' },
      (s) => s.reversePayoutConfirmation('acme', 'T1', 'x')
    ]
  ];

  it.each(calls)('should send %s %s to the backend', (method, url, body, call) => {
    call(service).subscribe();

    const { request } = httpMock.expectOne({ method, url });
    expect(request.body).toEqual(body);
    expect(request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    expect(request.context.get(BYPASS_HTTP_CACHE)).toBe(true);
  });
});
