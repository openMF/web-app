/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { ActivatedRouteSnapshot, CanDeactivateFn } from '@angular/router';

/** A loan application whose create request may still be waiting for its answer. */
export interface HasPendingSubmission {
  /** True while the create request has been sent and no answer has arrived. */
  isSubmissionPending(): boolean;
}

/**
 * Whether the next page shows the same application page, with the same routes from the root down to it.
 * The router then keeps the page and hands it the next borrower (another member, or another group's member).
 */
function keepsApplicationPage(current: ActivatedRouteSnapshot, nextRoot: ActivatedRouteSnapshot | undefined): boolean {
  let next = nextRoot;
  for (const route of current.pathFromRoot.slice(1)) {
    next = next?.children.find((child) => child.routeConfig === route.routeConfig);
    if (!next) {
      return false;
    }
  }
  return true;
}

/**
 * Keeps the borrower of a loan application while its create request is unanswered.
 * From a group, the member is chosen by the client id in the query string, so going to another member
 * (or another group's member) keeps the same page and would give it the new borrower while the first
 * request still runs. Leaving the application for another page, or the navigation after the answer, is allowed.
 */
export const keepBorrowerWhileSubmittingGuard: CanDeactivateFn<HasPendingSubmission> = (
  component,
  currentRoute,
  _currentState,
  nextState
) => !(component?.isSubmissionPending?.() && keepsApplicationPage(currentRoute, nextState?.root));
