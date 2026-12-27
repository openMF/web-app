/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';

/** rxjs Imports */
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

/** Custom Imports */
import { PayoffSchedulePreview, PayoffSchedulePreviewRequest } from './payoff-calculator.model';

/** A currency the organisation uses, as `GET /currencies` lists it. */
export interface PayoffCurrency {
  code: string;
  name: string;
  decimalPlaces: number;
  displaySymbol?: string;
  displayLabel?: string;
}

/**
 * Previews repayment schedules without creating a loan.
 */
@Injectable({ providedIn: 'root' })
export class PayoffCalculatorService {
  private http = inject(HttpClient);

  /**
   * Computes a declining-balance, equal-installment schedule with the progressive loan engine.
   * Nothing is created or saved.
   * @param {PayoffSchedulePreviewRequest} request Schedule inputs.
   */
  previewSchedule(request: PayoffSchedulePreviewRequest): Observable<PayoffSchedulePreview> {
    return this.http.post<PayoffSchedulePreview>('/payoff-schedule-preview', request);
  }

  /**
   * Retrieves the currencies the organisation uses; a schedule can be previewed in any of them.
   */
  getCurrencies(): Observable<PayoffCurrency[]> {
    return this.http
      .get<{ selectedCurrencyOptions?: PayoffCurrency[] }>('/currencies')
      .pipe(map((response) => response?.selectedCurrencyOptions ?? []));
  }
}
