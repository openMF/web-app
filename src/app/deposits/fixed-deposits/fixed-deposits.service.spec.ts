/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { FixedDepositsService } from './fixed-deposits.service';

describe('FixedDepositsService', () => {
  it('asks for the charges and the linked account on Modify Application', () => {
    TestBed.configureTestingModule({
      providers: [
        FixedDepositsService,
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    const httpMock = TestBed.inject(HttpTestingController);

    TestBed.inject(FixedDepositsService).getFixedDepositsAccountAndTemplate('42').subscribe();

    const request = httpMock.expectOne((req) => req.url === '/fixeddepositaccounts/42');
    expect(request.request.params.get('associations')).toBe('charges,linkedAccount');
    expect(request.request.params.get('template')).toBe('true');
    request.flush({});
    httpMock.verify();
  });

  it('posts new fixed deposit transactions without a transaction id segment', () => {
    TestBed.configureTestingModule({
      providers: [
        FixedDepositsService,
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    const httpMock = TestBed.inject(HttpTestingController);
    const payload = { transactionAmount: 250, paymentTypeId: 1 };

    TestBed.inject(FixedDepositsService)
      .executeFixedDepositsAccountTransactionsCommand('42', 'withdrawal', payload)
      .subscribe();

    const request = httpMock.expectOne((req) => req.url === '/fixeddepositaccounts/42/transactions');
    expect(request.request.method).toBe('POST');
    expect(request.request.params.get('command')).toBe('withdrawal');
    expect(request.request.body).toEqual(payload);
    request.flush({});
    httpMock.verify();
  });

  it('posts existing fixed deposit transaction commands with the transaction id segment', () => {
    TestBed.configureTestingModule({
      providers: [
        FixedDepositsService,
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    const httpMock = TestBed.inject(HttpTestingController);

    TestBed.inject(FixedDepositsService)
      .executeFixedDepositsAccountTransactionsCommand('42', 'undo', {}, '99')
      .subscribe();

    const request = httpMock.expectOne((req) => req.url === '/fixeddepositaccounts/42/transactions/99');
    expect(request.request.method).toBe('POST');
    expect(request.request.params.get('command')).toBe('undo');
    request.flush({});
    httpMock.verify();
  });
});
