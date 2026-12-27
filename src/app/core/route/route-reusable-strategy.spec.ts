/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ActivatedRouteSnapshot, Route, convertToParamMap } from '@angular/router';
import { RouteReusableStrategy } from './route-reusable-strategy';

describe('RouteReusableStrategy', () => {
  const strategy = new RouteReusableStrategy();
  const snapshot = (routeConfig: Route, params: Record<string, string>) =>
    ({ routeConfig, data: routeConfig.data ?? {}, paramMap: convertToParamMap(params) }) as ActivatedRouteSnapshot;
  const reuses = (route: Route, from: Record<string, string>, to: Record<string, string>) =>
    Boolean(strategy.shouldReuseRoute(snapshot(route, to), snapshot(route, from)));

  it('reuses the page of a route without reuseByParam whatever its parameters', () => {
    expect(reuses({ path: ':id' }, { id: '1' }, { id: '2' })).toBe(true);
  });

  it('rebuilds the page when the one parameter changes', () => {
    const route: Route = { path: ':id/:tab', data: { reuseByParam: 'id' } };

    expect(reuses(route, { id: '1', tab: 'a' }, { id: '2', tab: 'a' })).toBe(false);
    expect(reuses(route, { id: '1', tab: 'a' }, { id: '1', tab: 'b' })).toBe(true);
  });

  it('rebuilds the page when any parameter of the list changes', () => {
    const route: Route = { path: ':loanId/actions/:action', data: { reuseByParam: [
          'loanId',
          'action'
        ] } };
    const sell = { loanId: '1', action: 'Sell to Intermediary' };

    expect(reuses(route, sell, { ...sell, action: 'Buy Back Loan' })).toBe(false);
    expect(reuses(route, sell, { ...sell, loanId: '2' })).toBe(false);
    expect(reuses(route, sell, { ...sell })).toBe(true);
  });
});
