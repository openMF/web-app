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

import { TreasuryService } from '../treasury.service';

describe('TreasuryService', () => {
  let api: TreasuryService;
  let http: HttpTestingController;
  const decision = { contentHash: 'hash', reason: 'Agreed', idempotencyKey: 'key-1' };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    api = TestBed.inject(TreasuryService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('decides an exception with the three fields that the backend accepts', () => {
    api.approveException(5, { ...decision, amount: '1' } as typeof decision).subscribe();
    api.rejectException(5, decision).subscribe();
    const [approve] = http.match('/v2/treasury/exceptions/5/approve');
    const [reject] = http.match('/v2/treasury/exceptions/5/reject');
    expect(approve.request.method).toBe('POST');
    expect(approve.request.body).toEqual(decision);
    expect(reject.request.body).toEqual(decision);
  });

  it('asks for one page of exceptions', () => {
    api.getExceptions({ status: 'PENDING_EXCEPTION', reference: '' }, { offset: 25, limit: 25 }).subscribe();
    http.expectOne('/v2/treasury/exceptions?status=PENDING_EXCEPTION&offset=25&limit=25');
  });
});
