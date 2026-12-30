/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, RouterModule, ROUTES } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AcquisitionStatusComponent } from 'app/savings/savings-account-view/acquisition-status/acquisition-status.component';
import {
  ACQUISITION_BOARD_PERMISSIONS,
  acquisitionStatusGuard
} from 'app/savings/savings-account-view/acquisition-status/acquisition-status.guard';
import { FixedDepositsRoutingModule } from './fixed-deposits-routing.module';
import { FixedDepositsAccountViewResolver } from './common-resolvers/fixed-deposit-account-view.resolver';

@Component({ selector: 'mifosx-transactions-tab-stub', template: '' })
class TransactionsTabStubComponent {}

@Component({ selector: 'mifosx-edit-transaction-stub', template: '' })
class EditTransactionStubComponent {}

function flatten(routes: Route[]): Route[] {
  return routes.flatMap((route) => [
    route,
    ...flatten(route.children ?? [])
  ]);
}

/** Reads the account route from the routes the module registers, not from a copy of them. */
function accountRoute(): Route {
  TestBed.configureTestingModule({ imports: [
      RouterModule.forRoot([]),
      FixedDepositsRoutingModule
    ] });
  return flatten(TestBed.inject(ROUTES).flat()).find((route) => route.path === ':fixedDepositAccountId');
}

describe('Fixed deposits account routing', () => {
  it('runs the account resolver on every navigation inside the account', () => {
    const route = accountRoute();

    expect(route.resolve['fixedDepositsAccountData']).toBe(FixedDepositsAccountViewResolver);
    expect(route.runGuardsAndResolvers).toBe('always');
  });

  it('guards the acquisition status tab like the one of the savings accounts', () => {
    const route = flatten(accountRoute().children).find((child) => child.path === 'acquisition-status');

    expect(route.component).toBe(AcquisitionStatusComponent);
    expect(route.canActivate).toEqual([acquisitionStatusGuard]);
    expect(route.data['permissions']).toEqual(ACQUISITION_BOARD_PERMISSIONS);
  });

  it('loads the account again after a transaction edit, so the transactions tab has the new data', async () => {
    // The setting is read from the real routes, so this test fails if it is taken off the module.
    const runGuardsAndResolvers = accountRoute().runGuardsAndResolvers;
    TestBed.resetTestingModule();
    let accountLoads = 0;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'fixed-deposits-accounts/:fixedDepositAccountId',
            resolve: { fixedDepositsAccountData: () => ({ loads: ++accountLoads }) },
            runGuardsAndResolvers,
            children: [
              { path: 'transactions', component: TransactionsTabStubComponent },
              { path: 'transactions/:id/edit', component: EditTransactionStubComponent }
            ]
          }
        ])
      ]
    });
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/fixed-deposits-accounts/21/transactions', TransactionsTabStubComponent);
    await harness.navigateByUrl('/fixed-deposits-accounts/21/transactions/5/edit', EditTransactionStubComponent);
    await harness.navigateByUrl('/fixed-deposits-accounts/21/transactions', TransactionsTabStubComponent);

    expect(accountLoads).toBe(3);
  });
});
