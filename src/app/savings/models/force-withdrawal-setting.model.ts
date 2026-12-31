/**
 * Copyright since 2025 Mifos Initiative
 *
 * This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/.
 */

/** Global setting that lets a withdrawal take a savings account below zero. */
export interface ForceWithdrawalSetting {
  enabled: boolean;
  /** How far below zero a forced withdrawal may take an account. */
  limit: number;
  /** The setting could not be read, so it is not known whether forced withdrawals are allowed. */
  lookupFailed?: boolean;
}
