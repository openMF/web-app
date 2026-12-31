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

import { PayoffSchedulePreviewRequest } from './payoff-calculator.model';
import { PayoffCalculatorService, PayoffCurrency } from './payoff-calculator.service';

describe('PayoffCalculatorService', () => {
  let service: PayoffCalculatorService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(PayoffCalculatorService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('posts the request to the payoff schedule preview endpoint', () => {
    const request = { amount: 100, frequency: 'P1M', term: 'P6M' } as PayoffSchedulePreviewRequest;
    let numberOfInstallments: number | undefined;
    service.previewSchedule(request).subscribe((schedule) => (numberOfInstallments = schedule.numberOfInstallments));

    const call = http.expectOne('/payoff-schedule-preview');
    expect(call.request.method).toBe('POST');
    expect(call.request.body).toBe(request);
    call.flush({ numberOfInstallments: 6 });

    expect(numberOfInstallments).toBe(6);
  });

  it('returns the organisation currencies, or none when the response has no list', () => {
    const usd: PayoffCurrency = { code: 'USD', name: 'US Dollar', decimalPlaces: 2 };
    let currencies: PayoffCurrency[] | undefined;

    service.getCurrencies().subscribe((loaded) => (currencies = loaded));
    http.expectOne('/currencies').flush({ selectedCurrencyOptions: [usd], currencyOptions: [] });
    expect(currencies).toEqual([usd]);

    service.getCurrencies().subscribe((loaded) => (currencies = loaded));
    http.expectOne('/currencies').flush({});
    expect(currencies).toEqual([]);
  });
});
