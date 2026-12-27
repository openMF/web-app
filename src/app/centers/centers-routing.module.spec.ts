/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Component, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, provideRouter, Route, RouterModule, RouterOutlet, ROUTES } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { CentersRoutingModule } from './centers-routing.module';

@Component({ selector: 'mifosx-center-stub', template: '<router-outlet />', imports: [RouterOutlet] })
class CenterStubComponent {
  centerViewData: any;

  constructor() {
    inject(ActivatedRoute).data.subscribe((data) => (this.centerViewData = data['centerViewData']));
  }
}

@Component({ selector: 'mifosx-page-stub', template: '' })
class PageStubComponent {}

function flatten(routes: Route[]): Route[] {
  return routes.flatMap((route) => [
    route,
    ...flatten(route.children ?? [])
  ]);
}

/** Reads the center route from the routes the module registers, not from a copy of them. */
function centerRoute(): Route {
  TestBed.configureTestingModule({ imports: [
      RouterModule.forRoot([]),
      CentersRoutingModule
    ] });
  return flatten(TestBed.inject(ROUTES).flat()).find((route) => route.path === ':centerId');
}

describe('Centers routing', () => {
  it('shows the new center data after an action', async () => {
    // The setting is read from the real routes, so this test fails if it is taken off the module.
    const runGuardsAndResolvers = centerRoute().runGuardsAndResolvers;
    TestBed.resetTestingModule();
    let staffName = 'Unassigned';
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'centers/:centerId',
            resolve: { centerViewData: () => ({ staffName }) },
            runGuardsAndResolvers,
            children: [
              {
                path: '',
                component: CenterStubComponent,
                children: [{ path: 'general', component: PageStubComponent }]
              },
              { path: 'actions/:action', component: PageStubComponent }
            ]
          }
        ])
      ]
    });
    const harness = await RouterTestingHarness.create();
    const shown = () =>
      harness.fixture.debugElement.query(By.directive(CenterStubComponent)).componentInstance.centerViewData.staffName;

    await harness.navigateByUrl('/centers/7/general');
    expect(shown()).toBe('Unassigned');

    await harness.navigateByUrl('/centers/7/actions/Assign Staff');
    staffName = 'Achieng, Mary';
    await harness.navigateByUrl('/centers/7/general');

    expect(shown()).toBe('Achieng, Mary');
  });
});
