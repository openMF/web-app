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
import { SystemRoutingModule } from './system-routing.module';

// Its graph library is published as ES modules only, which Jest does not load; the routes do not need it.
jest.mock('./manage-jobs/manage-jobs.component', () => ({ ManageJobsComponent: class {} }));

@Component({ template: '' })
class SurveyPageStubComponent {
  readonly survey = inject(ActivatedRoute).snapshot.data['survey'];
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

describe('SystemRoutingModule', () => {
  it.each([
    '',
    '/edit'
  ])('opens another survey at surveys/:id%s when only the ID changes', async (page) => {
    TestBed.configureTestingModule({ imports: [SystemRoutingModule] });
    const surveys = findRoute(TestBed.inject(ROUTES).flat(), 'surveys');
    const survey = findRoute(surveys?.children ?? [], ':id');
    expect(survey).toBeDefined();

    // The real data of the route, with stubs for the pages and the resolver.
    const resolve = { survey: (route: { params: Record<string, string> }) => route.params['id'] };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'surveys/:id',
            data: survey!.data,
            children: [
              { path: '', component: SurveyPageStubComponent, resolve },
              { path: 'edit', component: SurveyPageStubComponent, resolve }
            ]
          }
        ]),
        { provide: RouteReuseStrategy, useClass: RouteReusableStrategy }
      ]
    });
    const harness = await RouterTestingHarness.create();

    expect((await harness.navigateByUrl(`/surveys/1${page}`, SurveyPageStubComponent)).survey).toBe('1');
    expect((await harness.navigateByUrl(`/surveys/2${page}`, SurveyPageStubComponent)).survey).toBe('2');
  });
});
