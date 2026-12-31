/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Counter that changes each time a session starts or ends in this tab.
 *
 * A request records the value when it is sent, so a rejection or token refresh that
 * arrives after the session changed can be told apart from one for the current session.
 * It lives outside the DI graph because the HTTP interceptors read it on every request,
 * including the ones AuthenticationService sends while it is being created.
 */
let sessionEpoch = 0;

/** Returns the current session generation. */
export function currentSessionEpoch(): number {
  return sessionEpoch;
}

/** Starts a new session generation, after a login or logout. */
export function nextSessionEpoch(): number {
  return ++sessionEpoch;
}
