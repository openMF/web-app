/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { WithdrawalComponent } from './base-teller/withdrawals/withdrawal.component';
import { withdrawalGuard } from './base-teller/withdrawals/withdrawal.guard';
import { CashTransfersBetweenTellersComponent } from './base-teller/cash-transfers-between-tellers/cash-transfers-between-tellers.component';
import { cashTransferGuard } from './base-teller/cash-transfers-between-tellers/cash-transfer.guard';

import { TestBed } from '@angular/core/testing';
import { RouteReusableStrategy } from 'app/core/route/route-reusable-strategy';
import { ActivatedRouteSnapshot, convertToParamMap, RouterModule, ROUTES, Route } from '@angular/router';
import { OrganizationRoutingModule } from './organization-routing.module';
import { CashDrawerPickupComponent } from './base-teller/cash-drawer-pickup/cash-drawer-pickup.component';
import { cashDrawerPickupGuard } from './base-teller/cash-drawer-pickup/cash-drawer-pickup.guard';
import { denominationCatalogGuard } from './base-teller/denomination-catalog/denomination-catalog.guard';
import { CurrenciesComponent } from './currencies/currencies.component';
import { ManageCurrenciesComponent } from './currencies/manage-currencies/manage-currencies.component';
import { stayWhileSubmittingGuard } from 'app/loans/glim-account/stay-while-submitting.guard';

function flatten(routes: Route[]): Route[] {
  return routes.flatMap((route) => [
    route,
    ...flatten(route.children ?? [])
  ]);
}

describe('Office edit routing', () => {
  it('destroys the editor when switching to a different office', () => {
    TestBed.configureTestingModule({ imports: [
        RouterModule.forRoot([]),
        OrganizationRoutingModule
      ] });
    const routes = flatten(TestBed.inject(ROUTES).flat());
    const routeConfig = routes.find((route) => route.path === ':officeId/edit');
    expect(routeConfig).toBeDefined();
    const snapshot = (officeId: string) =>
      ({ routeConfig, paramMap: convertToParamMap({ officeId }) }) as ActivatedRouteSnapshot;
    const strategy = new RouteReusableStrategy();
    expect(strategy.shouldReuseRoute(snapshot('2'), snapshot('2'))).toBe(true);
    expect(strategy.shouldReuseRoute(snapshot('3'), snapshot('2'))).toBe(false);
  });
});

describe('Bulk loan reassignment routing', () => {
  it('keeps the user on the page while the reassignment is sent', () => {
    TestBed.configureTestingModule({ imports: [
        RouterModule.forRoot([]),
        OrganizationRoutingModule
      ] });
    const routes = flatten(TestBed.inject(ROUTES).flat());
    expect(routes.find((route) => route.path === 'bulkloan')?.canDeactivate).toContain(stayWhileSubmittingGuard);
  });
});

describe('Currencies routing', () => {
  it('keeps the user on the page while a change to the currencies is saved', () => {
    TestBed.configureTestingModule({ imports: [
        RouterModule.forRoot([]),
        OrganizationRoutingModule
      ] });
    const routes = flatten(TestBed.inject(ROUTES).flat());
    for (const component of [
      CurrenciesComponent,
      ManageCurrenciesComponent
    ]) {
      expect(routes.find((route) => route.component === component)?.canDeactivate).toContain(stayWhileSubmittingGuard);
    }
  });
});

describe('Organization pickup routing', () => {
  it('registers the guarded Base Teller pickup screen in the actual organization routes', () => {
    TestBed.configureTestingModule({ imports: [
        RouterModule.forRoot([]),
        OrganizationRoutingModule
      ] });
    const routes = flatten(TestBed.inject(ROUTES).flat());
    const transfer = routes.find((route) => route.path === 'base-teller/cash-transfers-between-tellers');
    expect(transfer?.component).toBe(CashTransfersBetweenTellersComponent);
    expect(transfer?.canActivate).toContain(cashTransferGuard);
    const withdrawal = routes.find((route) => route.path === 'base-teller/withdrawals');
    expect(withdrawal?.component).toBe(WithdrawalComponent);
    expect(withdrawal?.canActivate).toContain(withdrawalGuard);
    const pickup = routes.find((route) => route.path === 'base-teller/cash-drawer-pickup');
    expect(pickup?.component).toBe(CashDrawerPickupComponent);
    expect(pickup?.canActivate).toContain(cashDrawerPickupGuard);
    expect(pickup?.data).toEqual({ title: 'cashPickup.title', breadcrumb: 'cashPickup.title' });
  });

  it('no longer routes the retired Catalog Updates URL, so it falls through to the not-found page (WEB-1567)', () => {
    TestBed.configureTestingModule({ imports: [
        RouterModule.forRoot([]),
        OrganizationRoutingModule
      ] });
    const routes = flatten(TestBed.inject(ROUTES).flat());

    expect(routes.filter((route) => route.path?.includes('catalog-updates'))).toEqual([]);
    expect(routes.filter((route) => String(route.redirectTo ?? '').includes('specials'))).toEqual([]);
  });

  it('keeps the guarded Denomination Catalog route, which is not part of the retired Catalog Updates', () => {
    TestBed.configureTestingModule({ imports: [
        RouterModule.forRoot([]),
        OrganizationRoutingModule
      ] });
    const routes = flatten(TestBed.inject(ROUTES).flat());
    const catalog = routes.find((route) => route.path === 'base-teller/denomination-catalog');

    expect(catalog?.canActivate).toContain(denominationCatalogGuard);
    expect(catalog?.loadComponent).toBeDefined();
  });

  it('uses the labels.heading translation key for Savings Account Opening title and breadcrumb', () => {
    TestBed.configureTestingModule({ imports: [
        RouterModule.forRoot([]),
        OrganizationRoutingModule
      ] });
    const routes = flatten(TestBed.inject(ROUTES).flat());
    const openings = routes.find((route) => route.path === 'base-teller/savings-account-openings');

    expect(openings?.data).toEqual({
      title: 'labels.heading.Savings Account Opening',
      breadcrumb: 'labels.heading.Savings Account Opening'
    });
  });
});
