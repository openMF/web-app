/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ROUTES, Route, RouteReuseStrategy, Routes, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { RouteReusableStrategy } from 'app/core/route/route-reusable-strategy';
import { CreateBulkJlgLoansComponent } from './bulk-jlg-loans/create-bulk-jlg-loans/create-bulk-jlg-loans.component';
import { stayWhileSubmittingGuard } from './glim-account/stay-while-submitting.guard';
import { LoansRoutingModule } from './loans-routing.module';

// Published as ES modules only, which Jest does not load; the routes do not need them.
jest.mock('jspdf', () => ({ jsPDF: jest.fn() }));
jest.mock('jspdf-autotable', () => ({ __esModule: true, default: jest.fn() }));

@Component({ template: '' })
class ActionPageStubComponent {}

/** Finds a route by path anywhere in the configuration. */
function findRoute(routes: Routes, path: string): Route | undefined {
  for (const route of routes) {
    const found = route.path === path ? route : findRoute(route.children ?? [], path);
    if (found) {
      return found;
    }
  }
  return undefined;
}

describe('LoansRoutingModule', () => {
  it('opens the bulk JLG loan application and keeps the user there while it is sent', () => {
    TestBed.configureTestingModule({ imports: [LoansRoutingModule] });
    const create = findRoute(TestBed.inject(ROUTES).flat(), 'bulk-jlg-loans')?.children?.[0];

    expect(create?.path).toBe('create');
    expect(create?.component).toBe(CreateBulkJlgLoansComponent);
    expect(create?.canDeactivate).toEqual([stayWhileSubmittingGuard]);
  });

  describe(':loanId/actions/:action', () => {
    let harness: RouterTestingHarness;

    beforeEach(async () => {
      TestBed.configureTestingModule({ imports: [LoansRoutingModule] });
      const action = findRoute(TestBed.inject(ROUTES).flat(), ':loanId/actions/:action');
      expect(action).toBeDefined();

      // The real path and data, with the page, its guard and its resolver left out.
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideRouter([{ path: action!.path, data: action!.data, component: ActionPageStubComponent }]),
          { provide: RouteReuseStrategy, useClass: RouteReusableStrategy }
        ]
      });
      harness = await RouterTestingHarness.create();
    });

    it('rebuilds the page for another loan, so no entry of one loan is sent to the next', async () => {
      const first = await harness.navigateByUrl('/1/actions/Disburse', ActionPageStubComponent);
      const second = await harness.navigateByUrl('/2/actions/Disburse', ActionPageStubComponent);

      expect(second).not.toBe(first);
    });

    it('keeps the page while the loan stays the same', async () => {
      const first = await harness.navigateByUrl('/1/actions/Disburse', ActionPageStubComponent);
      const second = await harness.navigateByUrl('/1/actions/Disburse?productType=loan', ActionPageStubComponent);

      expect(second).toBe(first);
    });
  });

  describe(':loanId/charges/:id/refund', () => {
    let harness: RouterTestingHarness;

    beforeEach(async () => {
      TestBed.configureTestingModule({ imports: [LoansRoutingModule] });
      const refund = findRoute(TestBed.inject(ROUTES).flat(), ':id/refund');
      expect(refund).toBeDefined();

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideRouter([
            {
              path: ':loanId/charges',
              children: [{ path: refund!.path, data: refund!.data, component: ActionPageStubComponent }]
            }
          ]),
          { provide: RouteReuseStrategy, useClass: RouteReusableStrategy }
        ]
      });
      harness = await RouterTestingHarness.create();
    });

    it('rebuilds the form for another loan or charge, so a refund never goes to the previous one', async () => {
      const first = await harness.navigateByUrl('/1/charges/10/refund', ActionPageStubComponent);
      const otherLoan = await harness.navigateByUrl('/2/charges/10/refund', ActionPageStubComponent);
      const otherCharge = await harness.navigateByUrl('/2/charges/11/refund', ActionPageStubComponent);

      expect(otherLoan).not.toBe(first);
      expect(otherCharge).not.toBe(otherLoan);
    });
  });
});
