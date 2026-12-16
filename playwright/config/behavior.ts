/**
 * Copyright since 2026 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Layer 2 — Behavior flags (Angular).
 *
 * Isolates UI differences between Angular and React so specs stay
 * identical and only this file changes per framework.
 *
 * React counterpart lives in
 * `mifos-x-web-app-react/playwright/config/behavior.ts`
 * with inverted values for the routing / snackbar / button flags and a
 * different `authStorageKey`.
 */

export const BEHAVIOR = {
  /**
   * Angular login button is disabled while the reactive form is invalid
   * (empty username/password), not only during the in-flight request.
   */
  loginButtonStartsDisabled: true,

  /**
   * Angular uses hash-based routing — every route is prefixed with `#`.
   */
  usesHashRouting: true,

  /**
   * Angular surfaces authentication errors through a Material snackbar
   * (.mat-mdc-snack-bar-container) rather than inline error text.
   */
  authErrorShowsSnackbar: true,

  /**
   * Angular Material menus render a CDK overlay backdrop that must be
   * dismissed before subsequent clicks register. React shadcn menus do
   * not require an explicit dismiss step.
   */
  overlayDismissNeeded: true,

  /**
   * Angular persists Fineract credentials under this key.
   */
  authStorageKey: 'mifosXCredentials',

  /**
   * Where the app keeps the credentials stored under `authStorageKey`.
   *
   * Angular keeps them in sessionStorage (remember-me is off), which
   * Playwright's `storageState` does not persist. The auth setup mirrors
   * them into localStorage, and `fixtures/auth-session.ts` copies them
   * back into sessionStorage on every page load. React keeps them in
   * localStorage, where `storageState` restores them on its own.
   *
   * Typed as the union, not the literal, so the shared check
   * `BEHAVIOR.authStorage === 'session'` type-checks in both repos.
   */
  authStorage: 'session' as 'session' | 'local',

  /**
   * Whether the login setup writes the Fineract URL under
   * `serverStorageKey` before it saves the session. Angular needs it:
   * without a stored server the app falls back to its build-time
   * `baseApiUrl`. The React suite runs its app behind a same-origin
   * proxy and must not store a server, so its value is `false`.
   */
  seedServerUrlAfterLogin: true,

  /**
   * localStorage key holding the Fineract server URL the app talks to.
   * The auth setup seeds it with `E2E_FINERACT_URL` so browser-side API
   * calls reach the local Fineract instead of the default server.
   */
  serverStorageKey: 'mifosXServerURL',

  /**
   * localStorage key holding the time of the last activity in any tab,
   * which the idle timeout measures from. A restored session keeps that
   * deadline, so the auth setup removes the key before saving the
   * storageState: otherwise every test that starts more than the idle
   * timeout after the setup opens an expired session. Without the key,
   * each test counts from its own page load.
   */
  lastActivityStorageKey: 'mifosXLastActivity',

  /**
   * Angular date inputs format dates as "01 January 2024".
   */
  dateFormat: 'DD MMMM YYYY'
} as const;
