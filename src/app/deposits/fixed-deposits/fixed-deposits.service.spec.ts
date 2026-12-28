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
});
