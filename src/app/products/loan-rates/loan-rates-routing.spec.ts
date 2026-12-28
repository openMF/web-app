/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { TestBed } from '@angular/core/testing';
import { Route, RouterModule, ROUTES } from '@angular/router';

import { ProductsRoutingModule } from '../products-routing.module';
import { LoanRateResolver } from './loan-rate.resolver';

function flatten(routes: Route[]): Route[] {
  return routes.flatMap((route) => [
    route,
    ...flatten(route.children ?? [])
  ]);
}

describe('Loan rates routing', () => {
  it('loads the rate again on every navigation, so the view shows an edit at once', () => {
    TestBed.configureTestingModule({
      imports: [
        RouterModule.forRoot([]),
        ProductsRoutingModule
      ]
    });
    const route = flatten(TestBed.inject(ROUTES).flat()).find(
      ({ resolve }) => resolve?.['loanRate'] === LoanRateResolver
    );

    expect(route?.runGuardsAndResolvers).toBe('always');
  });
});
