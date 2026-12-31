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

import { RecurringDepositsService } from './recurring-deposits.service';

describe('RecurringDepositsService', () => {
  it('posts new recurring deposit transactions without a transaction id segment', () => {
    TestBed.configureTestingModule({
      providers: [
        RecurringDepositsService,
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    const httpMock = TestBed.inject(HttpTestingController);
    const payload = { transactionAmount: 100, paymentTypeId: 1 };

    TestBed.inject(RecurringDepositsService)
      .executeRecurringDepositsAccountTransactionsCommand('18', 'deposit', payload)
      .subscribe();

    const request = httpMock.expectOne((req) => req.url === '/recurringdepositaccounts/18/transactions');
    expect(request.request.method).toBe('POST');
    expect(request.request.params.get('command')).toBe('deposit');
    expect(request.request.body).toEqual(payload);
    request.flush({});
    httpMock.verify();
  });

  it('posts existing recurring deposit transaction commands with the transaction id segment', () => {
    TestBed.configureTestingModule({
      providers: [
        RecurringDepositsService,
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    const httpMock = TestBed.inject(HttpTestingController);

    TestBed.inject(RecurringDepositsService)
      .executeRecurringDepositsAccountTransactionsCommand('18', 'undo', {}, '77')
      .subscribe();

    const request = httpMock.expectOne((req) => req.url === '/recurringdepositaccounts/18/transactions/77');
    expect(request.request.method).toBe('POST');
    expect(request.request.params.get('command')).toBe('undo');
    request.flush({});
    httpMock.verify();
  });
});
