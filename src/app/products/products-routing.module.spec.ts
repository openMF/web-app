/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, ROUTES, Route, RouteReuseStrategy, Routes, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { RouteReusableStrategy } from 'app/core/route/route-reusable-strategy';
import { ProductsRoutingModule } from './products-routing.module';

// Published as ES modules only, which Jest does not load; the routes do not need them.
jest.mock('jspdf', () => ({ jsPDF: jest.fn() }));
jest.mock('jspdf-autotable', () => ({ __esModule: true, default: jest.fn() }));

@Component({ template: '' })
class EditPageStubComponent {}

@Component({ template: '' })
class DetailsPageStubComponent {
  readonly bucket = inject(ActivatedRoute).snapshot.data['delinquencyBucket'];
}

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

describe('ProductsRoutingModule', () => {
  describe(':bucketId', () => {
    let harness: RouterTestingHarness;
    let loads: number;

    beforeEach(async () => {
      TestBed.configureTestingModule({ imports: [ProductsRoutingModule] });
      const bucket = findRoute(TestBed.inject(ROUTES).flat(), ':bucketId');
      const edit = findRoute(bucket?.children ?? [], 'edit');
      expect(edit).toBeDefined();

      // The real paths, data and reload rule, with stubs for the pages and the resolver.
      loads = 0;
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideRouter([
            {
              path: bucket!.path,
              data: bucket!.data,
              runGuardsAndResolvers: bucket!.runGuardsAndResolvers,
              resolve: { delinquencyBucket: () => ({ load: ++loads }) },
              children: [
                { path: '', component: DetailsPageStubComponent },
                { path: edit!.path, data: edit!.data, component: EditPageStubComponent }
              ]
            }
          ]),
          { provide: RouteReuseStrategy, useClass: RouteReusableStrategy }
        ]
      });
      harness = await RouterTestingHarness.create();
    });

    it('rebuilds the editor for another bucket, so no edit of one bucket is sent to the other', async () => {
      const first = await harness.navigateByUrl('/1/edit', EditPageStubComponent);
      const second = await harness.navigateByUrl('/2/edit', EditPageStubComponent);

      expect(second).not.toBe(first);
    });

    it('keeps the editor while the bucket stays the same', async () => {
      const first = await harness.navigateByUrl('/1/edit', EditPageStubComponent);
      const second = await harness.navigateByUrl('/1/edit?bucketType=regular', EditPageStubComponent);

      expect(second).toBe(first);
    });

    it('loads the bucket again on the way back from the editor, so the details show the saved ranges', async () => {
      const before = await harness.navigateByUrl('/1', DetailsPageStubComponent);
      await harness.navigateByUrl('/1/edit', EditPageStubComponent);
      const loadsBeforeReturn = loads;
      const after = await harness.navigateByUrl('/1', DetailsPageStubComponent);

      expect(loads).toBe(loadsBeforeReturn + 1);
      expect(after.bucket).toEqual({ load: loads });
      expect(after.bucket).not.toEqual(before.bucket);
    });
  });

  it('loads the floating rate again on the way back from the editor, so a cancelled edit is not shown', async () => {
    TestBed.configureTestingModule({ imports: [ProductsRoutingModule] });
    const rates = findRoute(TestBed.inject(ROUTES).flat(), 'floating-rates');
    const rate = findRoute(rates?.children ?? [], ':id');
    expect(findRoute(rate?.children ?? [], 'edit')).toBeDefined();

    // The real reload rule, with stubs for the pages and the resolver.
    let loads = 0;
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: ':id',
            runGuardsAndResolvers: rate!.runGuardsAndResolvers,
            resolve: { floatingRate: () => ({ load: ++loads }) },
            children: [
              { path: '', component: DetailsPageStubComponent },
              { path: 'edit', component: EditPageStubComponent }
            ]
          }
        ]),
        { provide: RouteReuseStrategy, useClass: RouteReusableStrategy }
      ]
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/1/edit', EditPageStubComponent);
    const loadsBeforeReturn = loads;
    await harness.navigateByUrl('/1', DetailsPageStubComponent);

    expect(loads).toBe(loadsBeforeReturn + 1);
  });
});
