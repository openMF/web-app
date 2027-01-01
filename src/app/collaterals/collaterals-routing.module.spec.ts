/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { HttpClient } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, ActivatedRouteSnapshot, provideRouter, ROUTES } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';

import { CollateralsRoutingModule } from './collaterals-routing.module';

@Component({ selector: 'mifosx-page-stub', template: '{{ route.snapshot.data.clientCollateralData.quantity }}' })
class PageStubComponent {
  route = inject(ActivatedRoute);
}

describe('Collaterals routing', () => {
  let harness: RouterTestingHarness;
  let quantity: number;
  const get = jest.fn((_url: string) => of({ name: 'Gold', quantity }));

  const collateralRoute = (): ActivatedRouteSnapshot => {
    let route = TestBed.inject(ActivatedRoute).snapshot.root;
    while (route.routeConfig?.path !== ':collateralId') route = route.firstChild;
    return route;
  };

  beforeEach(async () => {
    quantity = 5;
    get.mockClear();
    TestBed.configureTestingModule({
      imports: [CollateralsRoutingModule],
      providers: [{ provide: HttpClient, useValue: { get } }]
    });
    const routes = TestBed.inject(ROUTES).flat();
    const collateral = routes[0].children[0];
    const children = collateral.children.map((child) => ({ ...child, component: PageStubComponent }));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [CollateralsRoutingModule],
      providers: [
        { provide: HttpClient, useValue: { get } },
        provideRouter([
          {
            path: 'clients/:clientId/client-collateral',
            children: [{ ...routes[0], children: [{ ...collateral, children }] }]
          }
        ])
      ]
    });
    harness = await RouterTestingHarness.create('/clients/2/client-collateral/1');
  });

  it('uses the collateral name for the breadcrumb', () => {
    const { data } = collateralRoute();
    const label = data['routeResolveBreadcrumb'].reduce((value: any, key: string) => value[key], data);

    expect(label).toBe('Gold');
    expect(get.mock.calls[0][0]).toContain('/clients/2/collaterals/1');
  });

  it('loads the collateral again after an edit', async () => {
    await harness.navigateByUrl('/clients/2/client-collateral/1/edit');
    quantity = 8;
    await harness.navigateByUrl('/clients/2/client-collateral/1');

    expect(harness.routeNativeElement.textContent).toContain('8');
  });
});
