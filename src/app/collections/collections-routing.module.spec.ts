/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, Router, RouterModule, ROUTES } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { CollectionsRoutingModule } from './collections-routing.module';

@Component({ selector: 'mifosx-page-stub', template: '' })
class PageStubComponent {}

/** Keeps the real paths and redirects, and replaces the pages with a stub that needs no backend. */
function withStubPages(routes: Route[]): Route[] {
  return routes.map(({ path, pathMatch, redirectTo, children }) => {
    if (redirectTo !== undefined) {
      return { path, pathMatch, redirectTo };
    }
    return children ? { path, children: withStubPages(children) } : { path, component: PageStubComponent };
  });
}

/** Reads the routes the module registers, not a copy of them. */
function collectionsRoutes(): Route[] {
  TestBed.configureTestingModule({ imports: [
      RouterModule.forRoot([]),
      CollectionsRoutingModule
    ] });
  return TestBed.inject(ROUTES).flat();
}

describe('Collections routing', () => {
  it('opens the Collection Sheet page when no page is given', async () => {
    const children = withStubPages(collectionsRoutes());
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: 'collections', children }])] });
    const harness = await RouterTestingHarness.create();

    await harness.navigateByUrl('/collections');

    expect(TestBed.inject(Router).url).toBe('/collections/collection-sheet');
  });
});
