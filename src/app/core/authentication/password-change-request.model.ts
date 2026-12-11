/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/**
 * Payload sent to `PUT /users/{userId}` to change a user's password.
 */
export interface PasswordChangeRequest {
  password: string;
  repeatPassword: string;
  /** Sent from View User, which updates the user record alongside the password. */
  firstname?: string;
}
