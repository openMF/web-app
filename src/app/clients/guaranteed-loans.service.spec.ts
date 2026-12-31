/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { HANDLE_HTTP_ERROR_LOCALLY } from 'app/core/http/error-handler.interceptor';
import { ClientsService } from './clients.service';
import { GuaranteedLoan } from './models/guaranteed-loan.model';

describe('ClientsService.getGuaranteedLoans', () => {
  let service: ClientsService;
  let http: HttpTestingController;

  const pledge = (accountNumber: string, guaranteeAmount = 200) => ({
    displayName: 'Asha Borrower',
    accountNumber,
    loanAmount: 1000,
    guaranteeAmount,
    amountReleased: 40,
    amountTransferred: 0
  });
  const loan = (id: number, accountNo: string) => ({
    id,
    accountNo,
    status: { value: 'Active' },
    currency: { code: 'USD' }
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(ClientsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('adds the loan to each pledge and looks a loan up once', () => {
    let result: GuaranteedLoan[] | undefined;
    service.getGuaranteedLoans('14').subscribe((rows) => (result = rows));

    http.expectOne('/clients/14/obligeedetails').flush([
      pledge('0011'),
      pledge('0011', 50),
      pledge('0012')
    ]);
    http.expectOne('/loans?accountNo=0011').flush({ pageItems: [loan(11, '0011')] });
    http.expectOne('/loans?accountNo=0012').flush({ pageItems: [loan(12, '0012')] });

    expect(
      result?.map((row) => [
        row.loan?.id,
        row.guaranteeAmount
      ])
    ).toEqual([
      [
        11,
        200
      ],
      [
        11,
        50
      ],
      [
        12,
        200
      ]
    ]);
  });

  it('keeps a pledge whose loan can not be read', () => {
    let result: GuaranteedLoan[] | undefined;
    service.getGuaranteedLoans('14').subscribe((rows) => (result = rows));

    http.expectOne('/clients/14/obligeedetails').flush([pledge('0011')]);
    const lookup = http.expectOne('/loans?accountNo=0011');
    expect(lookup.request.context.get(HANDLE_HTTP_ERROR_LOCALLY)).toBe(true);
    lookup.flush(null, { status: 403, statusText: 'Forbidden' });

    expect(result).toEqual([{ ...pledge('0011'), loan: undefined }]);
  });

  it('returns no rows without looking up loans when the client guarantees nothing', () => {
    let result: GuaranteedLoan[] | undefined;
    service.getGuaranteedLoans('14').subscribe((rows) => (result = rows));

    http.expectOne('/clients/14/obligeedetails').flush([]);

    expect(result).toEqual([]);
  });

  it('passes the failure of the list to the page', () => {
    let status: number | undefined;
    service.getGuaranteedLoans('14').subscribe({ error: (error: HttpErrorResponse) => (status = error.status) });

    http.expectOne('/clients/14/obligeedetails').flush(null, { status: 500, statusText: 'Server Error' });

    expect(status).toBe(500);
  });
});
