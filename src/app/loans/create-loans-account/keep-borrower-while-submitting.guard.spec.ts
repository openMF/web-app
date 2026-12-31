/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ActivatedRouteSnapshot, Route, RouterStateSnapshot } from '@angular/router';
import { HasPendingSubmission, keepBorrowerWhileSubmittingGuard } from './keep-borrower-while-submitting.guard';

describe('keepBorrowerWhileSubmittingGuard', () => {
  const groups: Route = { path: 'groups' };
  const group: Route = { path: ':groupId' };
  const loans: Route = { path: 'loans-accounts' };
  const create: Route = { path: 'create' };
  const loanView: Route = { path: ':loanId' };
  const general: Route = { path: 'general' };

  /** Builds the snapshot chain for the given route configs and returns its root. */
  const tree = (...configs: Route[]): ActivatedRouteSnapshot => {
    const root = { routeConfig: null, children: [] } as unknown as ActivatedRouteSnapshot;
    const chain: ActivatedRouteSnapshot[] = [root];
    configs.forEach((routeConfig) => {
      const route = { routeConfig, children: [] } as unknown as ActivatedRouteSnapshot;
      (chain[chain.length - 1].children as ActivatedRouteSnapshot[]).push(route);
      chain.push(route);
    });
    chain.forEach((route, index) => Object.assign(route, { pathFromRoot: chain.slice(0, index + 1) }));
    return root;
  };
  const leaf = (root: ActivatedRouteSnapshot): ActivatedRouteSnapshot => {
    let route = root;
    while (route.children.length) {
      route = route.children[0];
    }
    return route;
  };

  const check = (pending: boolean, next: ActivatedRouteSnapshot) =>
    keepBorrowerWhileSubmittingGuard(
      { isSubmissionPending: () => pending } as HasPendingSubmission,
      leaf(tree(groups, group, loans, create)),
      {} as RouterStateSnapshot,
      { root: next } as RouterStateSnapshot
    );

  it('keeps the borrower while the create request is unanswered, in this group or another one', () => {
    // Another member, or another group's member, opens the same application page.
    expect(check(true, tree(groups, group, loans, create))).toBe(false);
  });

  it('lets the borrower change once no request is waiting', () => {
    expect(check(false, tree(groups, group, loans, create))).toBe(true);
  });

  it('lets the application be left for another page while the request runs', () => {
    expect(check(true, tree(groups, group, general))).toBe(true);
    expect(check(true, tree(groups, group, loans, loanView))).toBe(true);
  });
});
