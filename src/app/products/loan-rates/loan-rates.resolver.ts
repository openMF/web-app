/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Angular Imports */
import { Injectable, inject } from '@angular/core';

/** rxjs Imports */
import { Observable } from 'rxjs';

/** Custom Imports */
import { LoanRate } from 'app/shared/loan/loan-rates/loan-rate';
import { ProductsService } from '../products.service';

/**
 * Loan rates data resolver.
 */
@Injectable()
export class LoanRatesResolver {
  private productsService = inject(ProductsService);

  /**
   * Returns all loan rates.
   */
  resolve(): Observable<LoanRate[]> {
    return this.productsService.getLoanRates();
  }
}
