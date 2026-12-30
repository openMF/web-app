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
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

/** Custom Imports */
import { ProductsService } from 'app/products/products.service';
import { USAGE_KINDS, UsageIndex, UsageKind, UsageSource, buildUsageIndex, recordsOf } from './currency-presentation';

/** What uses each currency, and the kinds that could not be loaded, or not in full. */
export interface CurrencyUsageSnapshot {
  index: UsageIndex;
  failedKinds: UsageKind[];
}

/**
 * The lists to read in one request, by kind. The loan list is the light one that the loan account pages use; it
 * holds the working capital products too, so there is no separate request for those. The share products come a
 * page at a time, so they are read apart.
 */
export const USAGE_ENDPOINTS: { kind: UsageKind; url: string }[] = [
  { kind: 'LOAN', url: '/loanproducts/basic-details' },
  { kind: 'SAVINGS', url: '/savingsproducts' },
  { kind: 'FIXED_DEPOSIT', url: '/fixeddepositproducts' },
  { kind: 'RECURRING_DEPOSIT', url: '/recurringdepositproducts' },
  { kind: 'CHARGE', url: '/charges' }
];

/**
 * Finds the products and charges set up in each currency.
 *
 * Each list is read on its own, so one the user may not read, or one that fails, leaves the others shown.
 */
@Injectable({
  providedIn: 'root'
})
export class CurrencyUsageService {
  private http = inject(HttpClient);
  private productsService = inject(ProductsService);

  /** Reads every list and indexes them by currency code. */
  load(): Observable<CurrencyUsageSnapshot> {
    return forkJoin([
      ...USAGE_ENDPOINTS.map(({ kind, url }) => this.read(kind, this.http.get(url))),
      this.read('SHARE', this.productsService.getShareProducts())
    ]).pipe(
      map((lists) => {
        const failed = new Set(lists.filter((list) => !list.complete).map((list) => list.kind));
        // A failed loan list leaves the working capital products unknown as well.
        if (failed.has('LOAN')) {
          failed.add('WORKING_CAPITAL');
        }
        return { index: buildUsageIndex(lists), failedKinds: USAGE_KINDS.filter((kind) => failed.has(kind)) };
      })
    );
  }

  /** The records of a list, and whether they are all there: a page can hold fewer than the server counts. */
  private read(kind: UsageKind, list$: Observable<unknown>): Observable<UsageSource & { complete: boolean }> {
    return list$.pipe(
      map((response) => {
        const records = recordsOf(response);
        const total = (response as { totalFilteredRecords?: number } | null)?.totalFilteredRecords ?? 0;
        return { kind, records, complete: records.length >= total };
      }),
      catchError(() => of({ kind, records: null, complete: false }))
    );
  }
}
