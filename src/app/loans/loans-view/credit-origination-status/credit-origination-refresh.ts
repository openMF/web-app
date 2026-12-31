/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

import { Observable, filter, fromEvent, interval, merge } from 'rxjs';

export const CREDIT_ORIGINATION_REFRESH_MS = 30_000;
export const CREDIT_ORIGINATION_REQUEST_TIMEOUT_MS = 25_000;

/** Request fresh data while the dashboard is visible, including when returning to the tab. */
export function creditOriginationRefresh(document: Document): Observable<unknown> {
  return merge(interval(CREDIT_ORIGINATION_REFRESH_MS), fromEvent(document, 'visibilitychange')).pipe(
    filter(() => !document.hidden)
  );
}
