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
import { GroupsRoutingModule } from './groups-routing.module';

@Component({ selector: 'mifosx-group-stub', template: '<router-outlet />', imports: [RouterOutlet] })
class GroupStubComponent {
  groupViewData: any;

  constructor() {
    inject(ActivatedRoute).data.subscribe((data) => (this.groupViewData = data['groupViewData']));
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

/** Reads the group route from the routes the module registers, not from a copy of them. */
function groupRoute(): Route {
  TestBed.configureTestingModule({ imports: [
      RouterModule.forRoot([]),
      GroupsRoutingModule
    ] });
  return flatten(TestBed.inject(ROUTES).flat()).find((route) => route.path === ':groupId');
}

describe('Groups routing', () => {
  it('shows the new group data after an action', async () => {
    // The setting is read from the real routes, so this test fails if it is taken off the module.
    const runGuardsAndResolvers = groupRoute().runGuardsAndResolvers;
    TestBed.resetTestingModule();
    let staffName = 'Unassigned';
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'groups/:groupId',
            resolve: { groupViewData: () => ({ staffName }) },
            runGuardsAndResolvers,
            children: [
              {
                path: '',
                component: GroupStubComponent,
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
      harness.fixture.debugElement.query(By.directive(GroupStubComponent)).componentInstance.groupViewData.staffName;

    await harness.navigateByUrl('/groups/7/general');
    expect(shown()).toBe('Unassigned');

    await harness.navigateByUrl('/groups/7/actions/Assign Staff');
    staffName = 'Achieng, Mary';
    await harness.navigateByUrl('/groups/7/general');

    expect(shown()).toBe('Achieng, Mary');
  });

  it('has the pages of fixed and recurring deposits under a group', () => {
    const paths = groupRoute()
      .children.filter((route) => route.loadChildren)
      .map((route) => route.path);

    expect(paths).toEqual(
      expect.arrayContaining([
        'fixed-deposits-accounts',
        'recurring-deposits-accounts'
      ])
    );
  });
});
